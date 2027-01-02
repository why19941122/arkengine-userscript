import assert from 'node:assert/strict';
import {stockHistoricalRequest} from './arkengine-stock-history.fixture.mjs';
export async function stockExitOnlyTests({t,setupStock,reloadStock,evaluate,pulse,drive}){
  const ledger=`JSON.parse(localStorage.getItem('arkengine:auto-stock:ledger:v1'))`,done=`location.pathname==='/activities/expedition'`;
  const settings=`localStorage.setItem('arkengine:auto-stock:config:v1',JSON.stringify({trade:true,predict:true,
    tradeLimit:3000,predictionLimit:500,stake:100,reserve:100}));`;
  const ui=id=>`document.getElementById('ark-auto-expedition').shadowRoot.getElementById('stock-${id}')`;
  const saved=`JSON.parse(localStorage.getItem('arkengine:auto-stock:config:v1'))`;
  const rounds=`km.view.rounds=[{id:42,stockId:1,ruleVersion:2,oddsBp:180,
    lockAt:new Date(clock+240000).toISOString(),closeAt:new Date(clock+900000).toISOString()}];`;
  const autoConfig={trade:true,predict:false,netEfficiency:true,autoBudget:true,tradeLimit:3000,stake:100,
    predictionLimit:500,reserve:1000,observeOnly:false,riskLimit:400000,positionLimit:400000,lossLimit:100000};
  const seedAuto=overrides=>`localStorage.setItem('arkengine:auto-stock:config:v1',JSON.stringify(${JSON.stringify({...autoConfig,...overrides})}));`;
  const permissions=`[${ui('authorize-buy')}.checked,${ui('authorize-predict')}.checked]`;
  await t.test('1.20.50 旧自动资金配置按原预算自动开买入与预测，手动关掉刷新不重开',async()=>{
    await setupStock(seedAuto({})+rounds);
    assert.deepEqual(await evaluate(permissions),[true,true]);
    await drive(`km.calls.length>0&&!${ledger}.pending&&${done}`,'automatic stock',65);
    assert.ok(await evaluate("km.calls.some(c=>c.action==='buy')"));
    await evaluate(`${ui('authorize-buy')}.checked=false;${ui('authorize-predict')}.checked=false;${ui('save')}.click();`);
    await reloadStock();
    assert.deepEqual(await evaluate(permissions),[false,false]);
    for(const key of ['reserve','predictionLimit','stake','tradeLimit','riskLimit','positionLimit','lossLimit'])
      assert.equal(await evaluate(saved+'.'+key),autoConfig[key]);
  });
  await t.test('1.20.50 自动资金保留原单项、暂停、观察和无预测额度设置',async()=>{
    for(const [config,want] of [[{allowBuy:true},[true,false]],[{allowPredict:true,predict:true},[false,true]],
      [{observeOnly:true},[false,false]],[{trade:false},[false,false]],[{stake:0},[true,false]],[{stake:501},[true,false]],
      [{predictionLimit:0,stake:0},[true,false]],[{dailyBuyLimit:0},[false,true]],[{tradeLimit:0,stake:0},[false,false]],
      [{tradeLimit:400000,stake:0,predictionLimit:0},[false,false]],[{allowBuy:false,allowPredict:false},[false,false]]]){
      await setupStock(seedAuto(config));
      assert.deepEqual(await evaluate(permissions),want);
    }
  });
  await t.test('1.20.50 自动资金买入额度为零时独立预测，仅按原每注扣款且不重复',async()=>{
    await setupStock(seedAuto({dailyBuyLimit:0})+rounds);
    await drive(`km.calls.length>0&&!${ledger}.pending&&${done}`,'automatic prediction',65);
    assert.deepEqual(await evaluate('km.calls.map(c=>c.action)'),['predict']);
    const entry=await evaluate(`${ledger}.entries[0]`);
    assert.equal(entry.result,'success');assert.equal(entry.debit,100);
    await reloadStock();await pulse(30000);assert.equal(await evaluate('km.calls.length'),1);
  });
  await t.test('1.20.50 自动授权遇净涨不足、封盘、未决旧单均不新增交易',async()=>{
    await setupStock(seedAuto({})+rounds+`km.view.rounds[0].lockAt=new Date(clock-1000).toISOString();
      km.view.stocks[0].priceCents=1035;km.view.ticks.forEach((t,i)=>t.priceCents=1000+i*7);`);
    await drive(done,'auto below fees and locked');
    assert.deepEqual(await evaluate('km.calls'),[]);
    await setupStock(seedAuto({})+rounds+stockHistoricalRequest({result:null}));
    await drive(done,'auto keep prior order');
    assert.deepEqual(await evaluate('km.calls'),[]);
    assert.equal(await evaluate(`${ledger}.pending.key`),'old-buy-request');
  });
  await t.test('1.20.50 旧仓两小时预约升级后按五分钟复查，未到卖点且行情停滞不发单',async()=>{
    await setupStock(seedAuto({})+`km.view.stocks[0].stale=true;km.view.stocks[0].priceCents=1000;
      km.view.positions=[{stockId:1,shares:100,costBasisTokens:1000,holdUntil:null}];
      const at=clock-301000;
      localStorage.setItem('arkengine:auto-stock:ledger:v1',JSON.stringify({version:1,userId:77,
        nextAt:at+7200000,note:'旧仓',hold:false,idleCheck:{at,delay:7200000,repeats:4,signature:'stale'},
        entries:[],pending:null,owned:{'1':{shares:100,cost:1000,modelName:'模型甲',manual:false}}}));`);
    await drive(`km.reads>0&&${ledger}.idleCheck===null&&${done}`,'due after migration',65);
    assert.deepEqual(await evaluate('km.calls'),[]);
    const delay=await evaluate(`${ledger}.nextAt-clock`);
    assert.ok(delay>270000&&delay<=300000,String(delay));
    assert.equal(await evaluate(`${ledger}.owned['1'].shares`),100);
  });
  await t.test('1.20.50 遗失初始化标记时保留观察、暂停、单项关闭及手动预算',async()=>{
    for(const config of [{observeOnly:true},{trade:false},{allowBuy:false,allowPredict:false},{autoBudget:false}]){
      await setupStock(seedAuto(config)+rounds+`localStorage.removeItem('arkengine:auto-defaults:stock:v1');`);
      await reloadStock();await pulse(10000);
      for(const [key,value] of Object.entries(config))assert.equal(await evaluate(saved+'.'+key),value);
      assert.deepEqual(await evaluate(permissions),[false,false]);
      assert.deepEqual(await evaluate('km.calls'),[]);
    }
  });
  for(const action of ['buy','predict']){
    await t.test('1.20.49 股市单独授权 '+action+'，隔离另一项及历史开关，预设撤权',async()=>{
      await setupStock(settings+rounds);await drive(done,'legacy idle');
      assert.equal(await evaluate('km.calls.length'),0);
      await evaluate(`${ui('authorize-'+action)}.checked=true;${ui('save')}.click();`);
      await drive(`km.calls.length>0&&!${ledger}.pending&&${done}`,'explicit permission '+action);
      assert.deepEqual(await evaluate('km.calls.map(c=>c.action)'),[action]);
      const entry=await evaluate(`${ledger}.entries[0]`);
      assert.equal(entry.result,'success');assert.ok(entry.debit>0&&entry.debit<=1000);
      if(action==='buy')assert.equal(await evaluate(`${saved}.netEfficiency`),true);
      else assert.equal(entry.debit,100);
      await evaluate(`${ui('preset')}.click();`);
      assert.equal(await evaluate(`Boolean(${saved}.allowBuy||${saved}.allowPredict)`),false);
    });
  }
  await t.test('1.20.49 买入倒计时撤回授权，迟到回调不下单',async()=>{
    await setupStock(settings+`localStorage.setItem('arkengine:auto-stock:config:v1',JSON.stringify({...(${saved}),allowBuy:true}));`);
    await drive(`document.getElementById('ark-auto-expedition').shadowRoot.getElementById('status').textContent.includes('买入 模型甲')`,'queued buy');
    await evaluate(`${ui('authorize-buy')}.checked=false;${ui('save')}.click();`);
    await drive(done,'revoke before click');
    assert.equal(await evaluate('km.calls.length'),0);
    assert.equal(await evaluate(`${ledger}.pending`),null);
    assert.equal(await evaluate(`${saved}.allowBuy===true`),false);
  });
  await t.test('1.20.49 自动资金也保留设置的现金下限，双开关均不能花预留金',async()=>{
    await setupStock(settings+rounds+`localStorage.setItem('arkengine:auto-stock:config:v1',
      JSON.stringify({...(${saved}),allowBuy:true,allowPredict:true,autoBudget:true,reserve:10000}));`);
    await drive(done,'account reserve in auto budget');
    assert.equal(await evaluate('km.calls.length'),0);
    assert.equal(await evaluate(`${ledger}.pending`),null);
  });
  await t.test('1.20.49 股市两项已授权仍拒绝净涨不足、临封盘与未核实历史请求',async()=>{
    const enabled=settings+rounds+`localStorage.setItem('arkengine:auto-stock:config:v1',JSON.stringify({...(${saved}),allowBuy:true,allowPredict:true}));`;
    await setupStock(enabled+`km.view.rounds[0].lockAt=new Date(clock+59000).toISOString();
      km.view.stocks[0].priceCents=1050;km.view.ticks.forEach((t,i)=>t.priceCents=1000+i*10);`);
    await drive(done,'fee and closing guards');
    assert.equal(await evaluate('km.calls.length'),0);
    await setupStock(enabled+stockHistoricalRequest({result:null}));
    await drive(done,'unknown historic order after explicit permission');
    assert.equal(await evaluate('km.calls.length'),0);
    assert.equal(await evaluate(`${ledger}.pending.key`),'old-buy-request');
  });
  await t.test('1.20.49 股市授权仍受现金保留、每注上限和观察模式限制',async()=>{
    await setupStock(settings+rounds);await drive(done,'legacy idle');
    await evaluate(`${ui('authorize-buy')}.checked=true;${ui('authorize-predict')}.checked=true;
      ${ui('stake')}.value='501';${ui('save')}.click();`);
    assert.equal(await evaluate(`${saved}.allowPredict===true`),false);
    await evaluate(`${ui('stake')}.value='100';${ui('cash-reserve')}.value='10000';${ui('save')}.click();`);
    assert.equal(await evaluate(`${saved}.allowBuy&&${saved}.allowPredict`),true);
    await drive(`${ledger}.nextAt>clock&&${done}`,'cash fully reserved');
    assert.equal(await evaluate('km.calls.length'),0);
    await evaluate(`${ui('cash-reserve')}.value='';${ui('observe')}.checked=true;${ui('save')}.click();`);
    assert.equal(await evaluate(`Boolean(${saved}.allowBuy||${saved}.allowPredict)`),false);
    await drive(`${ledger}.nextAt>clock&&${done}`,'observe only');
    assert.equal(await evaluate('km.calls.length'),0);
  });
  await t.test('股市空转浏览器：停滞旧仓逐步降频，刷新不提前回访，手动检查恢复后照常兑现盈利',async()=>{
    await setupStock(settings+`km.saleReceipt=true;km.view.stocks[0].stale=true;km.view.stocks[0].priceCents=1000;
      km.view.positions=[{stockId:1,shares:100,costBasisTokens:1000,holdUntil:null}];
      localStorage.setItem('arkengine:auto-stock:ledger:v1',JSON.stringify({version:1,userId:77,nextAt:0,note:'旧仓',hold:false,
        entries:[],pending:null,owned:{'1':{shares:100,cost:1000,modelName:'模型甲',manual:false}}}));`);
    await drive(done,'initial stagnant position');
    for(const delay of [300000,900000,1800000]){
      assert.equal(await evaluate(`${ledger}.idleCheck.delay`),delay);
      const due=await evaluate(`${ledger}.nextAt`);
      await reloadStock();await drive(done,'reload preserves idle appointment');
      assert.equal(await evaluate(`${ledger}.nextAt`),due);
      const reads=await evaluate('km.reads');await pulse(60000);
      assert.equal(await evaluate('km.reads'),reads,'no early stock requests');
      assert.equal(await evaluate('km.calls.length'),0);
      if(delay===1800000)break;
      await pulse(await evaluate(`${ledger}.nextAt-clock+1`));
      await drive(`${ledger}.nextAt>${due}&&${done}`,'next idle appointment');
    }
    await evaluate(`km.view.stocks[0].priceCents=1050;document.getElementById('ark-auto-expedition').shadowRoot.getElementById('stock-check').click();`);
    await drive(`km.calls.length===1&&!${ledger}.pending`,'manual recheck sells profitable old lot');
    assert.equal(await evaluate('km.calls[0].action'),'sell');
    assert.equal(await evaluate(`${ledger}.entries[0].proceeds`),1023);
    assert.equal(await evaluate(`${ledger}.entries[0].releasedCost`),1000);
  });
  await t.test('股市空转浏览器：空仓每小时核对，原单未知仍按原节奏保留核对',async()=>{
    await setupStock(settings);await drive(done,'empty stock account');
    assert.equal(await evaluate(`${ledger}.idleCheck.delay`),3600000);
    const reads=await evaluate('km.reads');await pulse(300000);
    assert.equal(await evaluate('km.reads'),reads);assert.equal(await evaluate('location.pathname'),'/activities/expedition');
    await setupStock(settings+stockHistoricalRequest({result:null}));await drive(done,'unknown original stock request');
    assert.equal(await evaluate(`${ledger}.idleCheck`),null);
    assert.equal(await evaluate(`${ledger}.pending.key`),'old-buy-request');
  });
  await t.test('整合股市浏览器：保存旧买卖及预测开关也只观察，新买与下注均不发送',async()=>{
    await setupStock(settings+`km.view.rounds=[{id:42,stockId:1,ruleVersion:2,oddsBp:180,
      lockAt:new Date(clock+240000).toISOString(),closeAt:new Date(clock+900000).toISOString()}];`);
    await drive(done,'exit-only observation');assert.equal(await evaluate('km.calls.length'),0);
    const events=await evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events`);
    const d=events.find(e=>e.type==='stock-decision')?.data;
    assert.ok(d);assert.equal(d.policy.newBuy,false);assert.equal(d.policy.predict,false);assert.equal(d.selected,null);
    assert.match(JSON.stringify(events.filter(e=>e.type==='stock-decision-detail')),/new-buy-unverified/);
    assert.equal(await evaluate(`${ledger}.pending`),null);
    const panel=`document.getElementById('ark-auto-expedition').shadowRoot`;
    assert.equal(await evaluate(`${panel}.getElementById('stock-predict').disabled`),true);
    assert.equal(await evaluate(`${panel}.getElementById('stock-predict').checked`),false);
    await reloadStock();await drive(done,'exit-only after refresh');assert.equal(await evaluate('km.calls.length'),0);
  });
  await t.test('整合股市浏览器：只出不进仍卖出旧仓，回执与实际到账只记一次',async()=>{
    await setupStock(settings+`km.saleReceipt=true;
      km.view.positions=[{stockId:1,shares:10,costBasisTokens:100,holdUntil:null}];
      localStorage.setItem('arkengine:auto-stock:ledger:v1',JSON.stringify({version:1,userId:77,nextAt:0,note:'旧仓',hold:false,
        entries:[],pending:null,owned:{'1':{shares:10,cost:100,modelName:'模型甲',manual:false}}}));`);
    await drive(done,'old lot sale');
    assert.deepEqual(await evaluate('km.calls.map(c=>c.action)'),['sell']);
    assert.equal(await evaluate(`${ledger}.pending`),null);
    assert.equal(await evaluate(`${ledger}.entries[0].proceeds`),117);
    assert.equal(await evaluate(`${ledger}.entries[0].releasedCost`),100);
    await reloadStock();await drive(done,'no new lot after exit');
    assert.equal(await evaluate('km.calls.length'),1);
  });
  const oldBuy=result=>settings+stockHistoricalRequest({result});
  await t.test('整合股市浏览器：旧买单结果未知不重试、不释放原预算，刷新仍保留',async()=>{
    await setupStock(oldBuy(null));await drive(done,'old unknown buy preserved');
    assert.equal(await evaluate('km.calls.length'),0);
    assert.equal(await evaluate(`${ledger}.pending.key`),'old-buy-request');
    assert.equal(await evaluate(`${ledger}.pending.retries`),0);
    assert.equal(await evaluate(`${ledger}.entries[0].result`),'reserved');
    await reloadStock();await drive(done,'old unknown buy after refresh');
    assert.equal(await evaluate('km.calls.length'),0);assert.equal(await evaluate(`${ledger}.pending.key`),'old-buy-request');
  });
  await t.test('整合股市浏览器：旧买单成功凭据继续核对实际持仓，不因禁止新买而遗失原账',async()=>{
    await setupStock(oldBuy('success')+`km.view.positions=[{stockId:1,shares:10,costBasisTokens:123,
      holdUntil:new Date(clock+3600000).toISOString()}];`);
    await drive(done,'old confirmed buy reconciled');
    assert.equal(await evaluate('km.calls.length'),0);assert.equal(await evaluate(`${ledger}.pending`),null);
    assert.equal(await evaluate(`${ledger}.entries[0].result`),'success');
    assert.equal(await evaluate(`${ledger}.owned['1'].cost`),123);
    await reloadStock();await drive(done,'old confirmed buy no replay');assert.equal(await evaluate('km.calls.length'),0);
  });
  await t.test('整合股市浏览器：旧未知买入和预测跨日恢复信号及额度仍不续发，原键与预算不变',async()=>{
    for(const action of ['buy','predict']){
      await setupStock(settings+stockHistoricalRequest({action}));await drive(done,'historical unknown order');
      const original=await evaluate(`${ledger}.pending`),native=await evaluate(`sessionStorage.getItem('stock:request:77')`);
      await evaluate(`clock+=2*86400000;km.tokens=400000;
        km.view.ticks.forEach((v,i)=>v.createdAt=new Date(clock-(5-i)*300000).toISOString());
        km.view.rounds=[{id:42,stockId:1,ruleVersion:2,oddsBp:180,lockAt:new Date(clock+240000).toISOString(),closeAt:new Date(clock+900000).toISOString()}];`);
      await reloadStock();await drive(done,'restored funding and signal do not permit replay');
      assert.equal(await evaluate('km.calls.length'),0,action);
      assert.deepEqual(await evaluate(`${ledger}.pending`),original,action);
      assert.equal(await evaluate(`${ledger}.entries[0].debit`),original.choice.debit,action);
      assert.equal(await evaluate(`${ledger}.entries[0].result`),'reserved',action);
      assert.equal(await evaluate(`sessionStorage.getItem('stock:request:77')`),native,action);
    }
  });
  await t.test('整合股市浏览器：旧买单只有持仓变化无成功回执，不能把余额或仓位当成交凭据',async()=>{
    await setupStock(oldBuy(null)+`km.tokens-=123;km.view.positions=[{stockId:1,shares:10,costBasisTokens:123,holdUntil:null}];`);
    await drive(done,'holdings alone are not a receipt');await reloadStock();await drive(done,'unproven old fill remains pending');
    assert.equal(await evaluate('km.calls.length'),0);assert.equal(await evaluate(`${ledger}.pending.result`),null);
    assert.equal(await evaluate(`${ledger}.entries[0].result`),'reserved');assert.deepEqual(await evaluate(`${ledger}.owned`),{});
    assert.equal(await evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).totals['股市买入支出']||0`),0);
  });
  await t.test('整合股市浏览器：用户手动确认旧买入或预测后核对原回执，刷新不重复交易或支出',async()=>{
    for(const action of ['buy','predict']){
      await setupStock(settings+stockHistoricalRequest({action}));await drive(done,'unknown old order before manual confirmation');
      const original=await evaluate(`${ledger}.pending`);
      await evaluate(`stockAct(${JSON.stringify(action)},{})`);
      const panel=`document.getElementById('ark-auto-expedition').shadowRoot`;
      await evaluate(`${panel}.getElementById('stock-check').click();`);
      await drive(`${ledger}.pending===null`,'manual original receipt reconciled');await drive(done,'manual original accounted');
      assert.deepEqual(await evaluate('km.calls'),[{...original.input,idempotencyKey:original.key}]);
      assert.equal(await evaluate(`${ledger}.entries[0].result`),'success');
      assert.equal(await evaluate(`${ledger}.entries[0].debit`),original.choice.debit);
      const key=action==='buy'?'股市买入支出':'股市下注支出';
      const total=`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).totals[${JSON.stringify(key)}]`;
      assert.equal(await evaluate(total),original.choice.debit);
      await reloadStock();await drive(done,'manual receipt after refresh');
      assert.equal(await evaluate('km.calls.length'),1);assert.equal(await evaluate(total),original.choice.debit);
    }
  });
  await t.test('整合股市浏览器：旧成功买单实际成本超过预留仍记实账并保留停止原因',async()=>{
    await setupStock(oldBuy('success')+`km.view.positions[0].costBasisTokens=200;km.tokens=9800;`);
    await drive(done,'historical overspend recorded');
    assert.equal(await evaluate(`${ledger}.pending`),null);assert.equal(await evaluate(`${ledger}.entries[0].debit`),200);
    assert.equal(await evaluate(`${ledger}.owned['1'].cost`),200);assert.equal(await evaluate(`${ledger}.hold`),true);
    assert.match(await evaluate(`${ledger}.holdReason`),/超过预留/);
    await reloadStock();await drive(done,'historical overspend survives reload');
    assert.equal(await evaluate('km.calls.length'),0);assert.equal(await evaluate(`${ledger}.hold`),true);
  });
  await t.test('整合股市浏览器：手动确认旧单的错账号回执不入账，也不触发自动补发',async()=>{
    for(const action of ['buy','predict']){
      await setupStock(settings+stockHistoricalRequest({action})+`km.mode='wrong-user';`);
      await drive(done,'old order before wrong-account manual receipt');await evaluate(`stockAct(${JSON.stringify(action)},{})`);
      const panel=`document.getElementById('ark-auto-expedition').shadowRoot`;
      await evaluate(`${panel}.getElementById('stock-check').click();`);
      await drive(`location.pathname==='/stock'`,'read after wrong-account receipt');await drive(done,'wrong-account receipt remains unresolved');
      assert.equal(await evaluate(`${ledger}.pending.result`),null);assert.equal(await evaluate(`${ledger}.pending.retries`),0);
      assert.equal(await evaluate(`${ledger}.entries[0].result`),'reserved');
      assert.equal(await evaluate(`${ledger}.entries[0].debit`),action==='buy'?123:100);
      await reloadStock();await drive(done,'wrong-account receipt across refresh');assert.equal(await evaluate('km.calls.length'),1);
      const totals=await evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).totals`);
      assert.equal(totals['股市买入支出']||0,0);assert.equal(totals['股市下注支出']||0,0);
    }
  });
}
