import assert from 'node:assert/strict';
import {campaignView,levelGateView} from './arkengine-shelter-campaign.fixture.mjs';
import {holdShelterClaimReads as holdClaimReads,recordedAllocation} from './arkengine-shelter.fixture.mjs';
import {stockHistoricalRequest} from './arkengine-stock-history.fixture.mjs';

export async function crossFeatureTests({t,setupFeatures,reloadFeatures,evaluate,pulse,drive,until,withDelayedStockNavigation}) {
  const shelterPending=`localStorage.getItem('arkengine:auto-shelter:pending:v1')`;
  const farmPending=`sessionStorage.getItem('arkengine:auto-farm:pending:v1')`;
  const shelfEnabled=`localStorage.getItem('arkengine:auto-shelter:enabled:v1')`;
  const stock=`JSON.parse(localStorage.getItem('arkengine:auto-stock:ledger:v1'))`;
  const shelterSchedule=`JSON.parse(localStorage.getItem('arkengine:auto-shelter:schedule:v1'))`;
  const done=`location.pathname==='/activities/expedition'&&${stock}?.pending===null&&${stock}?.entries.length===1`;
  const oldFarm=`sessionStorage.setItem('arkengine:auto-farm:pending:v1',JSON.stringify({action:'harvest',plots:[1],at:clock-60000,reloaded:true}));
    fm.crops=[{plot:1,key:fc[0].key,at:clock-1000}];`;
  const raidWatch=`sm.view=${JSON.stringify(campaignView())};sm.view.serverTime=clock;sm.view.state.lastSettledAt=clock;
    sm.fixtureSearch=location.search;
    const shelterLink=document.createElement('a');shelterLink.href='/shelter';shelterLink.textContent='避难所';
    shelterLink.onclick=e=>{e.preventDefault();navFarm('/shelter');};document.body.append(shelterLink);
    localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify({explore:false,quests:false,training:false,medical:false,
      radio:false,combatGear:false,defense:true,tier:0,hours:6,stimpaks:2,reserve:2,chance:70,attempts:1,trainTarget:6}));
    localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:clock+900000,note:'普通复查尚未到期'}));
    sm.view.state.rooms.push({id:90,type:'door',floor:1,col:0,width:1,level:1,builtAt:0,upgradeAt:null,stored:0,
      unpowered:false,incident:{kind:'raiders',hp:80,maxHp:80}});`;
  const worldPatrol=raidWatch+`sm.view.env={...sm.view.env,unlockedTechs:['tech_drone_network']};
    sm.view.state.rooms.at(-1).incident=null;
    localStorage.setItem('arkengine:auto-farm:schedule:v1',JSON.stringify({nextAt:clock+3600000,expeditionAt:clock+2400000}));`;
  const stalled=`km.view.stocks[0].priceCents=1000;km.view.stocks[0].stale=true;`;
  await t.test('大世界救灾：巡检尚未返回时不卖出，确认火灾后先救援',async()=>{
    await setupFeatures(worldPatrol+`sm.view.state.rooms.at(-1).incident={kind:'fire',hp:80,maxHp:80};
      const request=window.fetch;window.fetch=(url,options)=>{
        if(url==='/api/shelter'&&!sm.resumePatrol)return new Promise(resolve=>{sm.resumePatrol=()=>resolve(request(url,options));});
        return request(url,options);
      };`,'/stock');
    await until(()=>evaluate(`typeof sm.resumePatrol==='function'&&km.reads>0`),'stock read overlaps patrol');
    for(let tick=0;tick<9;tick++)await pulse();
    assert.deepEqual(await evaluate('km.calls'),[]);
    await evaluate('sm.resumePatrol()');
    await drive(`sm.calls.some(call=>call.type==='rescue_incident')`,'delayed patrol preempts sale',30);
    assert.deepEqual(await evaluate('km.calls'),[]);
  });
  await t.test('后台股市：停滞旧仓后台核对，不打开交易页、不改持仓',async()=>{
    await setupFeatures(worldPatrol+stalled);
    await drive(`${stock}.nextAt>clock`,'background stock quote');
    assert.equal(await evaluate(`${stock}.valuation.positions[0].status`),'holding');
    assert.equal(await evaluate(`${stock}.owned['1'].shares`),10);
    assert.equal(await evaluate('km.reads'),1);
    assert.deepEqual(await evaluate(`fm.calls.filter(call=>call.path==='/stock')`),[]);
    assert.deepEqual(await evaluate('km.calls'),[]);
  });
  await t.test('后台股市：查到卖出条件后进页重新核价，报价改变不沿用旧信号',async()=>{
    await setupFeatures(worldPatrol+`const navigate=navFarm;window.navFarm=path=>{if(path==='/stock'){${stalled}}navigate(path);};`);
    await drive(`${stock}.nextAt>clock&&location.pathname!=='/stock'`,'stock recheck cancels stale signal');
    assert.ok(await evaluate('km.reads>=2'));
    assert.equal(await evaluate(`fm.calls.filter(call=>call.path==='/stock').length`),1);
    assert.deepEqual(await evaluate('km.calls'),[]);
  });
  await t.test('大世界救灾：股市查完回避难所驻留，未到预约也发现火灾并核对归岗',async()=>{
    await setupFeatures(worldPatrol+stalled+`sm.endRescue=true;`,'/stock');
    await drive(`location.pathname==='/shelter'&&${stock}.nextAt>clock`,'stock leaves for shelter standby',20);
    await evaluate(`sm.view.state.rooms.at(-1).incident={kind:'fire',hp:80,maxHp:80};`);
    await pulse(31000);
    await drive(`sm.calls.some(call=>call.type==='rescue_incident')&&JSON.parse(${shelterPending})===null`,'standby patrol confirms rescue',30);
    assert.deepEqual(await evaluate(`sm.calls.filter(call=>call.type==='rescue_incident').map(call=>call.roomId)`),[90]);
    assert.equal(await evaluate('sm.view.state.residents.some(person=>person.roomId===90)'),false);
    assert.deepEqual(await evaluate('km.calls'),[]);
  });
  await t.test('大世界救灾：来袭抢在股市卖出前，救援没有进展时不连点',async()=>{
    await setupFeatures(worldPatrol+`sm.rescueNoProgress=true;sm.view.state.rooms.at(-1).incident={kind:'raiders',hp:80,maxHp:80};`,'/stock');
    await drive(`sm.calls.length===1&&JSON.parse(${shelterPending})===null`,'world raid preempts sale',35);
    await pulse(35000);await pulse(5000);
    assert.deepEqual(await evaluate('sm.calls.map(call=>call.type)'),['rescue_incident']);
    assert.deepEqual(await evaluate('km.calls'),[]);
  });
  await t.test('大世界救灾：同房新火灾不继承前次停发，解除后恢复后台查价',async()=>{
    await setupFeatures(worldPatrol+stalled+`sm.rescueNoProgress=true;
      sm.view.state.rooms.at(-1).incident={kind:'fire',hp:80,maxHp:80,startedAt:clock-5000};`,'/stock');
    const clear=`JSON.parse(${shelterPending})===null&&!${shelterSchedule}.defenseWaitKey&&!${shelterSchedule}.rescueStops?.length`;
    await drive(`${shelterSchedule}.rescueStops?.length===1&&!!${shelterSchedule}.defenseWaitKey`,'no progress recorded',35);
    await pulse(31000);await pulse();
    assert.equal(await evaluate('sm.calls.length'),1);
    await evaluate(`sm.rescueNoProgress=false;sm.endRescue=true;sm.view.state.rooms.at(-1).incident.startedAt=clock;`);
    const reads=await evaluate('km.reads');
    await pulse(31000);
    await drive(`sm.calls.length===2&&${clear}&&km.reads>${reads}&&${stock}.nextAt>clock`,'new fire handled and quotes resumed',35);
    assert.deepEqual(await evaluate(`sm.calls.map(call=>[call.type,call.roomId])`),[['rescue_incident',90],['rescue_incident',90]]);
    assert.equal(await evaluate('sm.view.state.residents.some(person=>person.roomId===90)'),false);
    assert.deepEqual(await evaluate('km.calls'),[]);
    assert.deepEqual(await evaluate(`fm.calls.filter(call=>call.path==='/stock')`),[]);
  });
  await t.test('大世界救灾：事件未解除时检查股市只排队，解除后再核价卖出',async()=>{
    await setupFeatures(worldPatrol+`sm.rescueNoProgress=true;sm.view.state.rooms.at(-1).incident={kind:'fire',hp:80,maxHp:80};
      const stockLink=document.createElement('a');stockLink.href='/stock';stockLink.textContent='模型股市';
      stockLink.onclick=event=>{event.preventDefault();navFarm('/stock');};document.body.append(stockLink);`,'/stock');
    await drive(`!!${shelterSchedule}.defenseWaitKey&&JSON.parse(${shelterPending})===null`,'fire awaiting verification',35);
    await evaluate(`document.getElementById('ark-auto-expedition').shadowRoot.getElementById('stock-check').click()`);
    for(let tick=0;tick<12;tick++)await pulse();
    assert.deepEqual(await evaluate('km.calls'),[]);
    assert.deepEqual(await evaluate(`fm.calls.filter(call=>call.path==='/stock')`),[]);
    assert.equal(await evaluate('sm.calls.length'),1);
    await evaluate(`sm.view.state.rooms.at(-1).incident=null;`);await pulse(31000);
    await drive(`!${shelterSchedule}.defenseWaitKey&&${stock}.entries[0]?.result==='success'&&location.pathname!=='/stock'`,'queued review after fire',45);
    assert.deepEqual(await evaluate('km.calls.map(call=>call.action)'),['sell']);
    assert.equal(await evaluate(`fm.calls.filter(call=>call.path==='/stock').length`),1);
  });
  await t.test('普通预约公平性：避难所再次到期不能插到久等股市前，股市完成后继续避难所',async()=>{
    await setupFeatures(`localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:clock-1000,note:'刚到期的短间隔接续'}));`);
    await drive(`fm.calls.some(c=>c.type==='navigate')`,'first due feature navigation');
    assert.equal(await evaluate(`fm.calls.find(c=>c.type==='navigate').path`),'/stock','股市原预约0早于刚到期的避难所');
    await drive(`km.calls.length===1&&sm.calls.some(c=>c.type==='collect_all')&&location.pathname==='/activities/expedition'`,'stock then shelter both served',160);
    assert.deepEqual(await evaluate(`km.calls.map(c=>c.action)`),['sell']);
    assert.equal(await evaluate(`sm.calls.filter(c=>c.type==='collect_all').length`),1);
  });
  for(const mode of ['无可用队伍','派遣撤销等待'])await t.test(`普通预约入口：${mode}也先处理久等股市，再接续避难所`,async()=>{
    await setupFeatures(`model.runs=[];
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:clock-1000,note:'刚到期的短间隔接续'}));
      ${mode==='无可用队伍'?`window.preview=()=>({normal:0,burst:0,total:0});`:`
        const open=openDispatch;window.openDispatch=()=>{open();document.querySelector('[role="dialog"] h2').textContent='派遣内容已变化';};
        const close=clearDialog;window.clearDialog=()=>{sm.cancelledDispatchAt=clock;close();};`}`);
    await drive(`fm.calls.some(c=>c.type==='navigate')`,'dispatch fallback chooses the oldest appointment',60);
    if(mode==='派遣撤销等待'){
      assert.equal(await evaluate('model.opens'),1);
      assert.ok(await evaluate('clock>=sm.cancelledDispatchAt&&clock<sm.cancelledDispatchAt+60000'));
    }
    assert.equal(await evaluate(`fm.calls.find(c=>c.type==='navigate').path`),'/stock');
    assert.deepEqual(await evaluate('model.calls'),[],'no expedition request was sent');
    await drive(`km.calls.length===1&&sm.calls.some(c=>c.type==='collect_all')&&location.pathname==='/activities/expedition'`,
      'old stock and newer shelter appointments both complete',160);
    assert.deepEqual(await evaluate(`km.calls.map(c=>c.action)`),['sell']);
    assert.equal(await evaluate(`sm.calls.filter(c=>c.type==='collect_all').length`),1);
  });
  for(const mode of ['额度已满','无可用队伍','派遣撤销等待'])await t.test(`普通预约主动检查：${mode}时点击检查股市仍优先`,async()=>{
    await setupFeatures(`localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:0,note:'同到期的普通预约'}));
      ${mode==='额度已满'?'':`model.runs=[];`}
      ${mode==='无可用队伍'?`window.preview=()=>({normal:0,burst:0,total:0});`:mode==='派遣撤销等待'?`
        const open=openDispatch;window.openDispatch=()=>{open();document.querySelector('[role="dialog"] h2').textContent='派遣内容已变化';};`:''}`);
    await evaluate(`document.getElementById('ark-auto-expedition').shadowRoot.getElementById('stock-check').click();`);
    await drive(`fm.calls.some(c=>c.type==='navigate')`,'explicit stock check takes priority',60);
    assert.equal(await evaluate(`fm.calls.find(c=>c.type==='navigate').path`),'/stock');
    assert.deepEqual(await evaluate('model.calls'),[]);
  });
  await t.test('普通预约归来保护：无可用队伍时等待即将归来的原远征，先领取再访问',async()=>{
    await setupFeatures(`model.runs=model.runs.slice(0,1);window.preview=()=>({normal:0,burst:0,total:0});
      sm.originalArrival=clock+12000;
      const render=renderExp;window.renderExp=()=>{render();
        if(model.runs.length){const p=document.createElement('p'),at=new Date(sm.originalArrival);
          p.textContent='完整到达: '+at.getFullYear()+'/'+(at.getMonth()+1)+'/'+at.getDate()+' '+
            at.getHours()+':'+String(at.getMinutes()).padStart(2,'0')+':'+String(at.getSeconds()).padStart(2,'0');
          document.getElementById('running').append(p);}
      };`);
    for(let i=0;i<7;i++)await pulse();
    assert.deepEqual(await evaluate(`fm.calls.filter(c=>c.type==='navigate')`),[]);
    assert.deepEqual(await evaluate('km.calls'),[]);assert.deepEqual(await evaluate('sm.calls'),[]);
    await evaluate(`clock=sm.originalArrival;model.runs[0].done=true;renderExp();`);
    await drive(`model.calls.some(c=>c.type==='claim')`,'original expedition is claimed before another feature');
    assert.deepEqual(await evaluate(`fm.calls.filter(c=>c.type==='navigate')`),[]);
    await drive(`fm.calls.some(c=>c.type==='navigate')`,'normal appointments resume after the claim');
    assert.equal(await evaluate(`model.calls.filter(c=>c.type==='claim').length`),1);
  });
  await t.test('跨页巡检时限：远征还有四十分钟，新访问不能继承上轮已过期时限而空转',async()=>{
    await setupFeatures(raidWatch+`
      sm.view.state.rooms.at(-1).incident=null;
      sm.view.state.residents.find(person=>person.id===5).roomId=90;
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:clock+900000,note:'等待',
        campaign:{roles:[],trips:[],attempts:[],heals:[],trainingRest:[],defense:[{id:5,room:90,from:4,at:clock-600000}]}}));
      localStorage.setItem('arkengine:auto-farm:schedule:v1',JSON.stringify({nextAt:0,note:'等待',expeditionAt:clock+40*60000}));
      sessionStorage.setItem('arkengine:auto-shelter:handoff:v1',JSON.stringify({vaultNo:sm.view.vaultNo,
        entryAt:clock-10*60000,expeditionAt:clock+40*60000,key:null}));`, '/stock');
    await drive(`sm.calls.some(call=>call.type==='assign'&&call.residentId===5&&call.roomId===4)`,'fresh patrol visit performs the pending assignment',35);
    assert.deepEqual(await evaluate('km.calls'),[]);
    assert.equal(await evaluate(`fm.calls.filter(call=>call.type==='navigate'&&call.path==='/activities/expedition').length`),0);
    const checks=await evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events.filter(event=>event.type==='shelter-check')`);
    assert.ok(checks.every(event=>event.data.visit.limitMs>=0));
  });
  await t.test('跨页防守巡检：股市未提交卖出让位于在家增援，不受十五分钟预约限制',async()=>{
    await setupFeatures(raidWatch,'/stock');
    await drive(`sm.calls.some(c=>c.type==='rescue_incident'&&c.roomId===90)`,'patrol preempts stock sale',35);
    assert.deepEqual(await evaluate('km.calls'),[]);
    assert.ok(await evaluate('sm.reads>=1'));
    await drive(`!JSON.parse(${shelterPending})&&sm.view.state.residents.some(person=>person.roomId===90)`,'native rescue confirmed',30);
    const events=await evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events`);
    const found=events.find(e=>e.type==='shelter-raid-detected'),sent=events.find(e=>e.type==='shelter-defense-submitted'),
      confirmed=events.find(e=>e.type==='shelter-defense-confirmed');
    assert.ok(found&&sent&&confirmed);assert.equal(sent.data.raidId,found.data.id);assert.equal(confirmed.data.raidId,found.data.id);
    assert.ok(sent.data.elapsedMs>=0&&sent.data.elapsedMs<30000);assert.ok(confirmed.data.elapsedMs>=sent.data.elapsedMs);
  });
  await t.test('跨页防守巡检：旧事件过期且重读失败，不阻止远征领取，恢复后重新核对再救援',async()=>{
    const events=`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events`;
    await setupFeatures(raidWatch+`
      const dialog=document.createElement('div');dialog.id='owner-dialog';dialog.setAttribute('role','dialog');
      dialog.textContent='人工确认';document.body.append(dialog);`);
    await drive(`${events}.some(row=>row.type==='shelter-raid-detected')`,'patrol detects raid behind dialog');
    await evaluate('sm.readError=true;');await pulse(31000);
    await drive(`${events}.some(row=>row.type==='shelter-watch-read-wait')`,'next patrol fails');
    await pulse(16000);
    assert.deepEqual(await evaluate('sm.calls'),[]);
    await evaluate(`document.getElementById('owner-dialog').remove();model.runs[0].done=true;renderExp();`);
    await drive(`model.calls.some(call=>call.type==='claim')`,'stale raid must not block a returned team',12);
    assert.deepEqual(await evaluate('sm.calls'),[]);assert.deepEqual(await evaluate('km.calls'),[]);
    const retryAt=await evaluate(`${events}.find(row=>row.type==='shelter-watch-read-wait').data.nextAt`);
    await evaluate(`sm.readError=false;clock=${retryAt};sm.view.state.lastSettledAt=clock;`);await pulse();
    await drive(`sm.calls.some(call=>call.type==='rescue_incident'&&call.roomId===90)`,'fresh raid triggers rescue',40);
    assert.equal(await evaluate(`model.calls.filter(call=>call.type==='claim').length`),1);
  });
  await t.test('跨页防守巡检：人工弹窗阻止切页及卖出，关闭后立即转向防守',async()=>{
    await setupFeatures(raidWatch+`const d=document.createElement('div');d.id='owner-dialog';d.setAttribute('role','dialog');d.textContent='人工确认';document.body.append(d);`,'/stock');
    await pulse(35000);
    assert.equal(await evaluate('location.pathname'),'/stock');
    assert.deepEqual(await evaluate('sm.calls'),[]);assert.deepEqual(await evaluate('km.calls'),[]);
    await evaluate("document.getElementById('owner-dialog').remove();");
    await drive(`sm.calls.some(c=>c.type==='rescue_incident'&&c.roomId===90)`,'raid after manual dialog closed',35);
  });
  await t.test('跨页防守巡检：总暂停阻止迟到读取导航，已返回的未知原交易保留但不拖延增援',async()=>{
    await setupFeatures(raidWatch+'sm.deferRead=true;','/stock');
    await drive('typeof sm.resolveRead==="function"','deferred patrol');
    await evaluate("localStorage.setItem('arkengine:auto-expedition:enabled:v1','false');sm.resolveRead();");
    await pulse(35000);
    assert.equal(await evaluate('location.pathname'),'/stock');
    assert.deepEqual(await evaluate('sm.calls'),[]);assert.deepEqual(await evaluate('km.calls'),[]);
    for(const action of ['sell','buy']){
      await setupFeatures(raidWatch+`sm.view.state.rooms.at(-1).incident=null;km.mode='unknown';`+
        (action==='buy'?`km.view.positions=[];`+stockHistoricalRequest():''),'/stock');
      if(action==='buy'){
        assert.equal(await evaluate('km.calls.length'),0);
        await evaluate(`stockAct('buy',{});`); // User confirmation of the exact old request, never a new automatic buy.
      }
      await drive('km.calls.length===1','original response returned with unknown result');
      const original=await evaluate(`${stock}.pending.id`);
      await evaluate("sm.view.state.rooms.at(-1).incident={kind:'raiders',hp:80,maxHp:80};");
      await drive(`sm.calls.some(c=>c.type==='rescue_incident'&&c.roomId===90)`,'returned unknown stock yields to raid',45);
      assert.equal(await evaluate(`${stock}.pending.id`),original);
      assert.equal(await evaluate('km.calls.length'),1);assert.equal(await evaluate('km.calls[0].action'),action);
      assert.ok(await evaluate(`${stock}.pending.responseAt>=${stock}.pending.at`));
    }
  });
  await t.test('跨页防守巡检：交易仍在传输时不切页，响应返回后保留原单并立即增援',async()=>{
    await setupFeatures(raidWatch+`sm.view.state.rooms.at(-1).incident=null;km.deferPost=true;`,'/stock');
    await drive('typeof km.resolvePost==="function"','stock post in flight');
    const original=await evaluate(`${stock}.pending.id`);
    await evaluate("sm.view.state.rooms.at(-1).incident={kind:'raiders',hp:80,maxHp:80};");
    await pulse(31000);await pulse(1000);
    assert.equal(await evaluate('location.pathname'),'/stock');assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.equal(await evaluate('km.calls.length'),1);
    await evaluate('km.deferPost=false;km.resolvePost();');
    await drive(`sm.calls.some(c=>c.type==='rescue_incident'&&c.roomId===90)`,'finished response permits defense',30);
    assert.equal(await evaluate(`${stock}.pending.id`),original);assert.equal(await evaluate('km.calls.length'),1);
  });
  await t.test('股市救灾交接：同步发送异常保留未知原单，不永久锁住救援',async()=>{
    await setupFeatures(worldPatrol+`const request=window.fetch;km.attempts=0;
      window.fetch=(url,options)=>{
        if(url==='/api/stock'&&options?.method==='POST'){km.attempts++;throw new TypeError('synchronous transport error');}
        return request(url,options);
      };`,'/stock');
    await drive('km.attempts===1&&!km.busy','synchronous stock failure',20);
    const original=await evaluate(`${stock}.pending.id`);
    await evaluate(`sm.view.state.rooms.at(-1).incident={kind:'leak',hp:80,maxHp:80};`);
    await pulse(31000);
    await drive(`sm.calls.some(call=>call.type==='rescue_incident')`,'sync failure yields to rescue',20);
    assert.equal(await evaluate(`${stock}.pending.id`),original);
    assert.ok(await evaluate(`${stock}.pending.responseAt>=${stock}.pending.at`));
    assert.equal(await evaluate(`${stock}.pending.result`),null);
    assert.equal(await evaluate(`${stock}.entries[0].result`),'reserved');
    assert.equal(await evaluate('km.attempts'),1);
  });
  for(const transport of ['JSON','Request'])await t.test(`股市救灾交接：人工${transport}确认原单时不沿用上次回执，长等待只提示一次`,async()=>{
    await setupFeatures(worldPatrol+`km.mode='deferred';`,'/stock');
    await drive(`!!${stock}.pending?.responseAt&&!km.busy`,'first response recorded',20);
    const original=await evaluate(`${stock}.pending.id`);
    await evaluate(`km.deferPost=true;
      ${transport==='Request'?`window.stockTransport=(url,options)=>fetch(new Request(new URL(url,location.href),options));`:''}
      void stockAct('sell',{});sm.view.state.rooms.at(-1).incident={kind:'fire',hp:80,maxHp:80};`);
    await until(()=>evaluate(`typeof km.resolvePost==='function'`),'manual confirmation in flight');
    await pulse(92000);await pulse(3000);await pulse(3000);
    assert.equal(await evaluate('location.pathname'),'/stock');
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.equal(await evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events.filter(event=>event.type==='stock-response-wait').length`),1);
    await evaluate(`km.deferPost=false;km.resolvePost();`);
    await drive(`sm.calls.some(call=>call.type==='rescue_incident')`,'manual response yields to rescue',25);
    assert.equal(await evaluate(`${stock}.pending.id`),original);
    assert.equal(await evaluate('km.calls.length'),2);
    assert.equal(await evaluate('new Set(km.calls.map(call=>call.idempotencyKey)).size'),1);
  });

  const legacyReturn=`sm.mode='success';sm.view.state.residents.find(person=>person.id===5).roomId=90;
    localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({...${shelterSchedule},nextAt:0,
      campaign:{roles:[],trips:[],attempts:[],heals:[],trainingRest:[],defense:[{id:5,room:90,from:4,at:clock-600000}]}}));`;
  await t.test('跨页防守原单：升级快照迟到仍可独立复岗，旧读取不能确认原工程或紧急动作',async()=>{
    await setupFeatures(raidWatch+`const door=sm.view.state.rooms.at(-1);door.incident=null;
      sm.view=${JSON.stringify(levelGateView())};sm.view.serverTime=clock;sm.view.state.lastSettledAt=clock;
      sm.view.state.rooms.push(door);sm.beforeConstructionView=structuredClone(sm.view);sm.staleConstruction=true;
      localStorage.setItem('arkengine:auto-stock:config:v1',JSON.stringify({...JSON.parse(localStorage.getItem('arkengine:auto-stock:config:v1')),trade:false,predict:false}));
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:0,note:'检查原工程'}));
      // 固定旧快照前排除普通生产调岗，确保第一笔为工程，保留防守复岗授权。
      localStorage.setItem('arkengine:auto-shelter:staff:v1','off');
      localStorage.setItem('arkengine:auto-shelter:construction:v1',JSON.stringify({build:true,upgrade:true,dig:true,scrapLimit:10000,partsLimit:100,scrapReserve:0,partsReserve:0}));
      const fixtureFetch=window.fetch;window.fetch=async(url,options)=>{
        const response=await fixtureFetch(url,options);
        if(url==='/api/shelter'&&(sm.staleConstruction===true||sm.staleConstruction==='inside'&&location.pathname==='/shelter'))
          return new Response(JSON.stringify({...structuredClone(sm.beforeConstructionView),serverTime:clock}));
        return response;
      };`,'/shelter');
    await drive(`Boolean(JSON.parse(${shelterPending})?.result?.constructionProof)`,'upgrade receipt before stale snapshots',100);
    const original=await evaluate(`JSON.parse(${shelterPending})`);
    assert.equal(original.kind,'upgrade');
    await drive(`location.pathname==='/activities/expedition'&&JSON.parse(localStorage.getItem('arkengine:auto-shelter:schedule:v1')).pendingReadOnly`,'construction read-only wait',80);
    await evaluate(`${legacyReturn}sm.beforeConstructionView.state.residents.find(person=>person.id===5).roomId=90;`);
    await drive(`sm.calls.some(c=>c.type==='assign'&&c.residentId===5&&c.roomId===4)`,'independent return while construction snapshot is stale',50);
    await until(()=>evaluate(`Boolean(JSON.parse(${shelterPending})?.emergency?.result?.campaignProof)`),'defense receipt belongs to emergency record');
    assert.equal(await evaluate(`JSON.parse(${shelterPending}).id`),original.id);
    await pulse(5000);await pulse(1000);
    assert.equal(await evaluate(`JSON.parse(${shelterPending}).id`),original.id);
    assert.equal(await evaluate(`sm.calls.filter(c=>c.type==='assign').length`),1,'紧急原单尚未确认时不叠加第二笔');
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('arkengine:auto-shelter:schedule:v1')).constructionLedger?.length||0`),0);
    const synchronizedAt=await evaluate('sm.staleConstruction=false;clock');
    await drive(`JSON.parse(localStorage.getItem('arkengine:auto-shelter:schedule:v1')).constructionLedger?.some(e=>e.id===${JSON.stringify(original.id)})`,'both records confirmed only after fresh state arrives',60);
    assert.ok(await evaluate(`clock-${synchronizedAt}<60000`));
    assert.equal(await evaluate(`sm.calls.filter(c=>c.type==='upgrade').length`),1);
    const ledger=await evaluate(`JSON.parse(localStorage.getItem('arkengine:auto-shelter:schedule:v1')).constructionLedger`);
    assert.equal(ledger.filter(e=>e.id===original.id).length,1);
    assert.equal(ledger.find(e=>e.id===original.id).scrap,original.before.construction.project.cost.scrap);
    assert.deepEqual(await evaluate('km.calls'),[]);
  });

  await t.test('跨页防守原单：仍在传输时保留原记录，不并发写入',async()=>{
    for(const mode of ['unknown']){
      await setupFeatures(raidWatch+`sm.view.state.rooms.at(-1).incident=null;sm.view.state.rooms.find(r=>r.type==='scrap').stored=63;
        sm.mode='${mode}';localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:0,note:'等待原领取'}));
        localStorage.setItem('arkengine:auto-stock:config:v1',JSON.stringify({...JSON.parse(localStorage.getItem('arkengine:auto-stock:config:v1')),trade:false}));`,'/shelter');
      await drive(`location.pathname==='/activities/expedition'&&JSON.parse(localStorage.getItem('arkengine:auto-shelter:schedule:v1')).pendingReadOnly`,'original collection waits read-only',90);
      const original=await evaluate(shelterPending);
      if(mode==='unknown')assert.equal(JSON.parse(original).result,undefined);
      else assert.equal(JSON.parse(original).result.status,503);
      await evaluate(`sm.view.state.rooms.at(-1).incident={kind:'raiders',hp:80,maxHp:80};
        if(sm.mode==='unknown'){sm.view.state.stats.collected=63;sm.view.state.rooms.find(r=>r.type==='scrap').stored=0;}`);
      const reads=await evaluate('sm.reads');await pulse(31000);await pulse(1000);
      assert.ok(await evaluate(`sm.reads>${reads}`),'仍巡检来袭');
      assert.equal(await evaluate('location.pathname'),'/activities/expedition');
      assert.equal(await evaluate(shelterPending),original);
      assert.equal(await evaluate('sm.calls.length'),1);
      assert.deepEqual(await evaluate('km.calls'),[]);
    }
  });

  await t.test('隔离防守：原领取已返回但结果未知，不盲派整批，刷新复岗仍保留原单且不重领',async()=>{
    await setupFeatures(raidWatch+`sm.view.state.rooms.at(-1).incident=null;sm.view.state.rooms.find(r=>r.type==='scrap').stored=63;
      sm.mode='error';localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:0,note:'原领取待核对'}));
      localStorage.setItem('arkengine:auto-stock:config:v1',JSON.stringify({...JSON.parse(localStorage.getItem('arkengine:auto-stock:config:v1')),trade:false}));`,'/shelter');
    await drive(`location.pathname==='/activities/expedition'&&JSON.parse(${shelterPending})?.result?.status===503`,'returned original collection retained',90);
    const original=await evaluate(`JSON.parse(${shelterPending})`);
    const posts=await evaluate('sm.view.state.residents.map(p=>({id:p.id,room:p.id===5?4:p.roomId}))');
    await evaluate(`${legacyReturn}sm.view.state.rooms.at(-1).incident={kind:'raiders',hp:80,maxHp:80};`);
    await pulse(31000);await pulse(1000);
    assert.deepEqual(await evaluate('sm.calls.map(call=>call.type)'),['collect_all']);
    assert.deepEqual(await evaluate(`JSON.parse(${shelterPending})`),original);
    await reloadFeatures();
    await evaluate(`sm.view.state.rooms.at(-1).incident=null;`);
    await drive(`JSON.parse(localStorage.getItem('arkengine:auto-shelter:schedule:v1'))?.campaign?.defense?.length===0&&!JSON.parse(${shelterPending}).emergency`,'restore jobs while original remains unknown',160);
    assert.deepEqual(await evaluate('sm.calls.map(call=>call.type)'),['collect_all','assign']);
    for(const post of posts)assert.equal(await evaluate(`sm.view.state.residents.find(p=>p.id===${post.id}).roomId`),post.room);
    assert.deepEqual(await evaluate(`JSON.parse(${shelterPending})`),original);
    assert.equal(await evaluate(`sm.calls.filter(c=>c.type==='collect_all'||c.type==='collect').length`),1);
    assert.deepEqual(await evaluate('km.calls'),[]);
  });

  const isolatedStart=raidWatch+`sm.view.state.rooms.at(-1).incident=null;sm.view.state.rooms.find(r=>r.type==='scrap').stored=63;
    sm.mode='error';localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:0,note:'原领取待核对'}));
    localStorage.setItem('arkengine:auto-stock:config:v1',JSON.stringify({...JSON.parse(localStorage.getItem('arkengine:auto-stock:config:v1')),trade:false}));`;
  const originalReturned=`JSON.parse(${shelterPending})?.result?.responseFinishedAt>0`;
  await t.test('隔离防守：响应头已到但正文仍在传输时不写入，正文结束后才用新快照复岗',async()=>{
    await setupFeatures(isolatedStart+`const fixtureFetch=window.fetch;window.fetch=async(url,options)=>{
      const response=await fixtureFetch(url,options);
      if(url==='/api/shelter/action'&&JSON.parse(options.body).action.type==='collect_all')
        return new Response(new ReadableStream({start(controller){sm.finishOriginalBody=()=>{controller.enqueue(new TextEncoder().encode('{}'));controller.close();};}}),{status:503});
      return response;
    };`,'/shelter');
    await drive(`typeof sm.finishOriginalBody==='function'&&JSON.parse(${shelterPending})?.result?.status===503`,'response headers observed');
    await evaluate(legacyReturn);
    await pulse(31000);await pulse(1000);
    assert.equal(await evaluate('sm.calls.length'),1);
    assert.equal(await evaluate(`JSON.parse(${shelterPending}).result.responseFinishedAt??null`),null);
    await evaluate('sm.finishOriginalBody();');
    await drive(`sm.calls.some(c=>c.type==='assign'&&c.residentId===5&&c.roomId===4)`,'complete response permits independent return',50);
    assert.equal(await evaluate(`sm.calls.filter(c=>c.type==='collect_all').length`),1);
  });
  await t.test('隔离防守：紧急调岗也未知时只保留两份记录，刷新后不重复或继续叠加',async()=>{
    await setupFeatures(isolatedStart,'/shelter');await drive(originalReturned,'original returned');
    await evaluate(`${legacyReturn}sm.assignUnknown=true;`);
    await drive(`Boolean(JSON.parse(${shelterPending})?.emergency)`,'emergency reserved separately',60);
    const original=await evaluate(shelterPending);
    await pulse(31000);await reloadFeatures();await pulse(31000);await pulse(1000);
    assert.equal(await evaluate(shelterPending),original);
    assert.equal(await evaluate(`sm.calls.filter(c=>c.type==='collect_all').length`),1);
    assert.equal(await evaluate(`sm.calls.filter(c=>c.type==='assign').length`),1);
    assert.ok(await evaluate(`JSON.parse(${shelterPending}).emergency.blockedBy===JSON.parse(${shelterPending}).id`));
  });
  await t.test('隔离防守：紧急记录保存失败不发送调岗、不覆盖原领取',async()=>{
    await setupFeatures(isolatedStart,'/shelter');await drive(originalReturned,'original returned before storage failure');
    const original=await evaluate(shelterPending);
    await evaluate(`const originalSet=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){
      if(key==='arkengine:auto-shelter:pending:v1'&&JSON.parse(value)?.emergency)throw Error('fixture emergency storage failure');return originalSet.call(this,key,value);};
      ${legacyReturn}`);
    await drive(`${shelfEnabled}==='false'`,'failed emergency persistence stops before request',60);
    assert.equal(await evaluate(shelterPending),original);assert.equal(await evaluate('sm.calls.length'),1);
  });
  await t.test('隔离防守：未知调岗涉及的居民保留，不能用无法排除本人的一键救援',async()=>{
    await setupFeatures(raidWatch+`localStorage.setItem('arkengine:auto-stock:config:v1',JSON.stringify({...JSON.parse(localStorage.getItem('arkengine:auto-stock:config:v1')),trade:false}));
      localStorage.setItem('arkengine:auto-shelter:pending:v1',JSON.stringify({id:'unknown-assignment',at:clock-60000,kind:'assign',targets:[5,4],vaultNo:77,
        before:{serverTime:clock-60000,collected:0,day:sm.view.state.daily.day,month:sm.view.state.season.month,room:null},
        result:{status:503,outcome:'http-error',responseFinishedAt:clock-1000}}));`);
    await drive(`sm.reads>0`,'read the incident with unknown assignment',45);
    await pulse(31000);await pulse(31000);
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.equal(await evaluate(`JSON.parse(${shelterPending}).emergency??null`),null);
    assert.equal(await evaluate('sm.view.state.residents.find(p=>p.id===5).roomId'),null);
    assert.ok(await evaluate('sm.calls.every(c=>c.residentId!==5)'));
    assert.equal(await evaluate(`JSON.parse(${shelterPending}).id`),'unknown-assignment');
  });
  await t.test('隔离防守医疗：未知用针不重治同一人，另一伤员可救治且继续保留原针数',async()=>{
    await setupFeatures(isolatedStart+`sm.view.state.rooms.find(r=>r.type==='scrap').stored=0;sm.view.state.residents[0].hp=10;
      const cfg=JSON.parse(localStorage.getItem('arkengine:auto-shelter:campaign:v1'));cfg.medical=true;localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify(cfg));`,'/shelter');
    await drive(originalReturned,'original medical response returned');
    const original=await evaluate(`JSON.parse(${shelterPending})`);assert.equal(original.kind,'stimpak');assert.equal(original.targets[0],1);
    await evaluate(`sm.mode='success';sm.view.state.rooms.at(-1).incident={kind:'raiders',hp:80,maxHp:80};
      sm.view.state.residents[0].roomId=90;Object.assign(sm.view.state.residents[1],{roomId:90,hp:40});sm.view.state.resources.stimpak=4;`);
    await drive(`sm.calls.some(c=>c.type==='stimpak'&&c.residentId===2)`,'independent critical patient treated',50);
    await drive(`JSON.parse(localStorage.getItem('arkengine:auto-shelter:schedule:v1'))?.campaign?.heals?.some(h=>h.id===2)&&!JSON.parse(${shelterPending}).emergency`,'independent treatment recorded');
    assert.equal(await evaluate('sm.view.state.resources.stimpak'),3);
    await evaluate('sm.view.state.residents[2].hp=30;');await pulse(31000);await pulse(1000);
    assert.equal(await evaluate(`sm.calls.filter(c=>c.type==='stimpak').length`),2,'原单预留一针，剩余三针不得动用两针保留量');
    assert.equal(await evaluate(`JSON.parse(${shelterPending}).id`),original.id);
    assert.equal(await evaluate(`sm.calls.filter(c=>c.type==='stimpak'&&c.residentId===1).length`),1);
  });
  await t.test('隔离防守：双记录关联损坏时保留原文并暂停，不能当作新操作重放',async()=>{
    await setupFeatures(isolatedStart,'/shelter');await drive(originalReturned,'original returned before corrupt journal');
    await evaluate(`${legacyReturn}sm.assignUnknown=true;`);
    await drive(`Boolean(JSON.parse(${shelterPending})?.emergency)`,'emergency exists before corrupting linkage',60);
    await evaluate(`const record=JSON.parse(${shelterPending});record.emergency.blockedBy='different-original';localStorage.setItem('arkengine:auto-shelter:pending:v1',JSON.stringify(record));`);
    const raw=await evaluate(shelterPending),calls=await evaluate('sm.calls.length');
    await reloadFeatures();await pulse(31000);
    assert.equal(await evaluate(shelterPending),raw);assert.equal(await evaluate('sm.calls.length'),calls);
    assert.match(await evaluate("document.getElementById('ark-auto-expedition').shadowRoot.getElementById('shelter-status').textContent"),/保存记录不可读，已暂停/);
  });
  await t.test('隔离防守：紧急窗口打开后总暂停仍取消发送，保留原单和库存',async()=>{
    await setupFeatures(isolatedStart,'/shelter');await drive(originalReturned,'original returned before owner pause');
    const original=await evaluate(shelterPending),resources=await evaluate('sm.view.state.resources');
    await evaluate(`${legacyReturn}sm.quickAssign=false;`);
    await drive(`!!document.querySelector('[data-staff-dialog]')`,'independent defense window before pause',60);
    await evaluate("localStorage.setItem('arkengine:auto-expedition:enabled:v1','false');");await pulse(31000);
    assert.equal(await evaluate(shelterPending),original);assert.equal(await evaluate('sm.calls.length'),1);
    assert.deepEqual(await evaluate('sm.view.state.resources'),resources);
  });

  await t.test('共享暂停延迟：农场、避难所和股市排队期间保存总暂停后均不继续写入或切页',async()=>{
    const status=`document.getElementById('ark-auto-expedition').shadowRoot.getElementById('status').textContent`;
    for(const path of ['/farm','/shelter','/stock']){
      await setupFeatures(`localStorage.setItem('arkengine:auto-farm:enabled:v1','true');
        fm.crops=[{plot:1,key:fc[0].key,name:fc[0].name,at:clock-1000}];`,path);
      await drive(`${status}.includes('随机等待')`,'feature queued before shared pause');
      const before=await evaluate(`({farm:${farmPending},shelter:${shelterPending},stock:${stock}})`);
      await evaluate(`localStorage.setItem('arkengine:auto-expedition:enabled:v1','false');`);
      await pulse(60000);
      assert.equal(await evaluate('location.pathname'),path);
      assert.equal(await evaluate(status),'已暂停');
      assert.deepEqual(await evaluate('fm.calls.filter(c=>c.type!=="read")'),[]);
      assert.deepEqual(await evaluate('sm.calls'),[]);
      assert.deepEqual(await evaluate('km.calls'),[]);
      assert.deepEqual(await evaluate(`({farm:${farmPending},shelter:${shelterPending},stock:${stock}})`),before);
    }
  });

  await t.test('玩法导航地址：损坏链接不阻断农场、避难所与股市，外站及新窗口链接不接管',async()=>{
    await setupFeatures(`localStorage.setItem('arkengine:auto-farm:enabled:v1','true');window.badNavigationClicks=[];
      for(const [href,target] of [['http://[',''],['https://example.invalid/farm',''],['/farm','_blank']]){
        const a=document.createElement('a');a.setAttribute('href',href);a.target=target;a.textContent='无效导航';
        a.onclick=event=>{event.preventDefault();badNavigationClicks.push(href);};document.body.prepend(a);
      }`);
    await drive(`fm.calls.some(c=>c.type==='plant')&&sm.calls.some(c=>c.type==='collect_all')&&${done}`,'all features skip invalid navigation links',240);
    assert.deepEqual(await evaluate('badNavigationClicks'),[]);
    assert.equal(await evaluate(`fm.calls.filter(c=>c.type==='plant').length`),1);
    assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['collect_all']);
    assert.deepEqual(await evaluate('km.calls.map(c=>c.action)'),['sell']);
  });

  await t.test('玩法隔离人员轮换：避难所到时限先完成已开始的换位，再让股市运行且不重放',async()=>{
    const schedule=`JSON.parse(localStorage.getItem('arkengine:auto-shelter:schedule:v1'))`;
    const moves=`sm.calls.filter(c=>c.type==='assign')`;
    const rotation=[[1,null],[3,2],[2,4],[1,3]];
    await setupFeatures(`localStorage.setItem('arkengine:auto-shelter:staff:v1','production');
      localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');
      const original=sm.view.state.rooms[0],adult=sm.view.state.residents[0];
      sm.view.state.rooms=['scrap','power','diner','water','quarters'].map((type,i)=>({...original,id:i+1,type,width:i===4?3:1,stored:0}));
      sm.view.state.residents=Array.from({length:8},(_,i)=>({...structuredClone(adult),id:i+1,name:'居民'+(i+1),roomId:[2,3,4,1,1,2,3,4][i],
        stats:{str:10,per:10,end:17,cha:3,int:3,agi:10,lck:3},hp:i<3?100:1}));
      Object.assign(sm.view.state.residents[0].stats,{str:5,agi:17,per:0,end:0});
      Object.assign(sm.view.state.residents[1].stats,{str:0,agi:10,per:17,end:0});
      Object.assign(sm.view.state.residents[2].stats,{str:10,agi:0,per:10,end:0});`+recordedAllocation(rotation),'/shelter');
    await drive(`${moves}.length===1&&JSON.parse(${shelterPending})===null`,'allocation first step confirmed').catch(async error=>{
      error.message+=JSON.stringify(await evaluate(`({calls:sm.calls,schedule:${schedule},pending:${shelterPending},staff:document.getElementById('ark-auto-expedition').shadowRoot.getElementById('shelter-staff-status').textContent})`));throw error;
    });
    const first=await evaluate(`${moves}[0]`);
    assert.equal(await evaluate('km.calls.length'),0);
    await pulse(301000);await drive(done,'original swap finishes within the handoff before stock runs');
    assert.deepEqual(await evaluate(`${moves}.map(call=>[call.residentId,call.roomId])`),rotation);
    assert.equal(await evaluate(`${schedule}.swap`),null);
    assert.deepEqual(await evaluate('km.calls.map(c=>c.action)'),['sell']);
    await pulse(61000);await drive(`${schedule}.swap===null&&location.pathname==='/activities/expedition'`,'later visit does not replay the completed swap',240);
    assert.equal(await evaluate(`${moves}.length`),4);assert.deepEqual(await evaluate(`${moves}[0]`),first);
    assert.deepEqual(await evaluate('sm.view.state.residents.slice(0,3).map(p=>p.roomId)'),[3,4,2]);
    assert.equal(await evaluate('km.calls.length'),1);assert.equal(await evaluate(`JSON.parse(${shelterPending})`),null);
  });

  await t.test('玩法隔离探险快照：成功回执后旧探险仍在时只读等待，股市继续运行且不补领',async()=>{
    await setupFeatures(`localStorage.setItem('arkengine:auto-shelter:explore-claim:v1','true');
      const s=sm.view.state;s.rooms[0].stored=0;s.residents[0].away={kind:'explore'};
      s.explorers=[{id:11,residentId:1,startedAt:clock-3600000,returnAt:clock-1,tier:0,abyss:false,
        stimpaks:0,loot:{scrap:50,parts:0,stimpak:0,items:[]}}];sm.beforeClaimView=structuredClone(sm.view);${holdClaimReads}`,'/shelter');
    await drive('sm.calls.length===1','explorer claim before stale cross-feature view');
    await until(()=>evaluate(`Boolean(JSON.parse(${shelterPending})?.result?.proof)`),'explorer receipt before cross-feature wait');
    const original=await evaluate(shelterPending);
    await evaluate(`sm.view=structuredClone(sm.beforeClaimView);sm.mode='unknown';sm.releaseClaimReads();renderShelter();`);
    await drive(done,'stock continues while stale explorer waits');
    assert.equal(await evaluate(shelterPending),original);assert.equal(await evaluate(shelfEnabled),'true');
    assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['explore_claim']);
    assert.deepEqual(await evaluate('km.calls.map(c=>c.action)'),['sell']);
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('arkengine:auto-shelter:schedule:v1')).pendingReadOnly`),JSON.parse(original).id);
  });
  await t.test('玩法隔离：避难所原领取超时只读核对时股市仍运行，保留原记录不补领',async()=>{
    await setupFeatures(`sm.mode='unknown';`,'/shelter');
    await drive('sm.calls.length===1','shelter original sent');
    const original=await evaluate(shelterPending);await pulse(31000);
    await drive(done,'stock proceeds after shelter isolation');
    assert.equal(await evaluate(shelfEnabled),'true');assert.equal(await evaluate(shelterPending),original);
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('arkengine:auto-shelter:schedule:v1')).pendingReadOnly`),JSON.parse(original).id);
    assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['collect_all']);
    assert.deepEqual(await evaluate('km.calls.map(c=>c.action)'),['sell']);
  });
  await t.test('玩法隔离：已暂停农场保留旧收获记录，不阻塞避难所和股市，刷新不重放',async()=>{
    await setupFeatures(oldFarm);const original=await evaluate(farmPending);
    await drive(done,'other features proceed past paused farm');
    assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['collect_all']);
    assert.deepEqual(await evaluate('km.calls.map(c=>c.action)'),['sell']);
    assert.equal(await evaluate(farmPending),original);
    assert.equal(await evaluate(`fm.calls.filter(c=>['plant','harvest'].includes(c.type)).length`),0);
    await reloadFeatures();await pulse(20000);
    assert.equal(await evaluate(farmPending),original);assert.equal(await evaluate('km.calls.length'),1);assert.equal(await evaluate('sm.calls.length'),1);
  });
  await t.test('玩法隔离：其他玩法仍在核对时避难所让出页面，不将自己永久关闭',async()=>{
    await setupFeatures(`${oldFarm}fm.crops[0].at=clock-120000;localStorage.setItem('arkengine:auto-farm:enabled:v1','true');`,'/shelter');
    const original=await evaluate(farmPending);
    await drive(`location.pathname==='/farm'`,'yield to active farm reconciliation');
    assert.equal(await evaluate(shelfEnabled),'true');assert.equal(await evaluate('sm.calls.length'),0);assert.equal(await evaluate('km.calls.length'),0);
    assert.ok(await evaluate(`JSON.parse(localStorage.getItem('arkengine:auto-shelter:schedule:v1')).nextAt<=clock+60000`));
    await drive(`JSON.parse(${farmPending})?.reviewAt>clock`,'farm original reserved for read-only review');
    assert.equal(await evaluate(`localStorage.getItem('arkengine:auto-farm:enabled:v1')`),'true');
    const {reviewAt,reviewCount,...reserved}=JSON.parse(await evaluate(farmPending));
    assert.deepEqual(reserved,JSON.parse(original));assert.equal(reviewCount,1);assert.ok(reviewAt>await evaluate('clock'));
    assert.equal(await evaluate(`fm.calls.filter(c=>['plant','harvest'].includes(c.type)).length`),0);
    await pulse(61000);await drive(`sm.calls.length===1&&${done}`,'remaining features resume without manual restart');
    assert.equal(await evaluate(shelfEnabled),'true');assert.equal(await evaluate('sm.calls.length'),1);assert.equal(await evaluate('km.calls.length'),1);
  });
  await t.test('玩法隔离：股市原交易未知时仍处理避难所，不清交易记录或新建第二笔',async()=>{
    await setupFeatures(`km.mode='unknown';`,'/stock');await drive('km.calls.length===1','stock original submitted');
    await pulse(61000);await drive('sm.calls.length===1','shelter collects during stock wait');
    assert.ok(await evaluate(`${stock}.pending`));assert.equal(await evaluate('km.calls.length'),1);assert.equal(await evaluate(shelfEnabled),'true');
  });
  await t.test('玩法隔离：账号异常和人工总暂停继续停止全部玩法，不能借故障隔离恢复',async()=>{
    for(const code of [`sm.httpStatus=401;`,`localStorage.setItem('arkengine:auto-expedition:enabled:v1','false');`]){
      await setupFeatures(code,'/shelter');await pulse(60000);
      assert.equal(await evaluate(`localStorage.getItem('arkengine:auto-expedition:enabled:v1')`),'false');
      assert.equal(await evaluate('sm.calls.length'),0);assert.equal(await evaluate('km.calls.length'),0);
    }
  });
  await t.test('玩法隔离导航：暂停农场旧记录及隐藏弹窗不阻塞股市切页的有限恢复',async()=>{
    for(const extra of [oldFarm,`const dialog=document.createElement('div');dialog.setAttribute('role','dialog');dialog.hidden=true;document.body.append(dialog);`]){
      await setupFeatures(`localStorage.setItem('arkengine:auto-shelter:enabled:v1','false');${extra}`);
      const original=await evaluate(farmPending);
      await evaluate(`document.querySelector('a[href="/stock"]').remove();`);
      await withDelayedStockNavigation(async(count,stopLoading)=>{
        await Promise.all([pulse(5000),until(()=>count()===1,'first stock navigation').then(stopLoading)]);
        await pulse(15000);assert.equal(count(),1);
        await Promise.all([pulse(16000),until(()=>count()===2,'single stock navigation recovery').then(stopLoading)]);
        await pulse(60000);assert.equal(count(),2);assert.equal(await evaluate('km.calls.length'),0);
        assert.equal(await evaluate(farmPending),original);
      });
    }
  });
  await t.test('玩法隔离导航：可见弹窗和仍启用的农场原记录继续阻止强制切页，解除后仅恢复一次',async()=>{
    for(const mode of ['dialog','active-farm']){
      await setupFeatures(`localStorage.setItem('arkengine:auto-shelter:enabled:v1','false');${mode==='active-farm'?oldFarm:''}`);
      await evaluate(`document.querySelector('a[href="/stock"]').remove();`);
      await withDelayedStockNavigation(async(count,stopLoading)=>{
        await Promise.all([pulse(5000),until(()=>count()===1,'initial navigation before blocker').then(stopLoading)]);
        if(mode==='dialog')await evaluate(`const d=document.createElement('div');d.setAttribute('role','dialog');d.textContent='手动确认';document.body.append(d);`);
        else await evaluate(`localStorage.setItem('arkengine:auto-farm:enabled:v1','true');window.dispatchEvent(new StorageEvent('storage',{key:'arkengine:auto-farm:enabled:v1',newValue:'true'}));`);
        await pulse(31000);assert.equal(count(),1);assert.equal(await evaluate('km.calls.length'),0);
        if(mode==='dialog')await evaluate(`document.querySelector('[role="dialog"]').remove();`);
        else await evaluate(`localStorage.setItem('arkengine:auto-farm:enabled:v1','false');window.dispatchEvent(new StorageEvent('storage',{key:'arkengine:auto-farm:enabled:v1',newValue:'false'}));`);
        await Promise.all([pulse(),until(()=>count()===2,'resume limited navigation after blocker').then(stopLoading)]);
        await pulse(60000);assert.equal(count(),2);assert.equal(await evaluate('km.calls.length'),0);
      });
    }
  });
}
