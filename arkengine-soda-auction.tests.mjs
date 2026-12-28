import assert from 'node:assert/strict';
import {readyCampaignConstructionScene} from './arkengine-shelter-growth-investment.fixture.mjs';

export async function sodaAuctionTests({t,setupAuction,reloadAuction,evaluate,pulse,until,drive,trustedAuctionKey}) {
  const state="JSON.parse(localStorage.getItem('arkengine:auto-soda-auction:state:v1'))";
  const status=()=>evaluate("document.getElementById('ark-auto-expedition').shadowRoot.getElementById('status').textContent");
  const ready=()=>until(()=>evaluate('am.posts.length===1'),'auction first order');
  const fresh=async(code='')=>{await evaluate(`${code};refreshAuction()`);await pulse(0);};
  for(const legacy of [null,'true','false'])await t.test('汽水拍卖：升级默认关闭，不抢占和购买，旧设置 '+legacy,async()=>{
    await setupAuction(`localStorage.removeItem('arkengine:auto-soda-auction:enabled:v2');
      ${legacy===null?"localStorage.removeItem('arkengine:auto-soda-auction:enabled:v1');":`localStorage.setItem('arkengine:auto-soda-auction:enabled:v1','${legacy}');`}`);
    const toggle="document.getElementById('ark-auto-expedition').shadowRoot.getElementById('auction-enabled')";
    await pulse(0);await pulse(3000);await pulse(600000);
    assert.deepEqual(await evaluate(`[${toggle}.checked,sm.tab==='汽水交易',am.posts.length,localStorage.getItem('arkengine:auto-soda-auction:enabled:v1')]`),[false,false,0,'false']);
    await evaluate(toggle+'.click()');await ready();
    assert.equal(await evaluate('am.posts.length'),1);
  });
  await t.test('汽水拍卖：升级后未知原单保留且刷新不重试',async()=>{
    await setupAuction("am.mode='retry';");await ready();
    await until(()=>evaluate(`${state}.pending?.unknown===true`),'unknown order');
    await evaluate("localStorage.removeItem('arkengine:auto-soda-auction:enabled:v2');localStorage.setItem('arkengine:auto-soda-auction:enabled:v1','true')");
    const before=await evaluate(`JSON.stringify(${state}.pending)`);
    await reloadAuction();await pulse(6000);await pulse(60000);await pulse(600000);
    assert.equal(await evaluate('am.posts.length'),1);
    assert.ok(before===await evaluate(`JSON.stringify(${state}.pending)`));
  });
  await t.test('每日拍卖：卡片标题、全角金额与分隔空格，仍只在拍卖内买一瓶',async()=>{
    await setupAuction(`const show=renderAuction;window.renderAuction=()=>{
      show();const panel=document.querySelector('#auction-panel');
      const card=document.createElement('article');card.id=panel.id;
      card.setAttribute('data-slot','card');card.append(...panel.childNodes);panel.replaceWith(card);
      const price=[...card.querySelectorAll('p')].find(el=>el.textContent.startsWith('当前 '));
      if(price)price.textContent='当前价格：３９９，９９９ 代币 ／ 瓶';
      if(card.querySelector('#auction-buy'))card.querySelector('#auction-buy').textContent='买 入';
    };`);
    await ready();
    assert.deepEqual(await evaluate('[am.posts.length,am.posts[0].body.quantity,am.posts[0].body.maxUnitPrice,am.market]'),[1,1,399999,0]);
  });
  await t.test('每日拍卖：页面先降价，仅补读行情，价格一致后才下单',async()=>{
    await setupAuction(`const show=renderAuction;window.renderAuction=()=>{
      if(am.visible?.auction)am.visible.auction.price=390000;
      show();};`);
    await until(()=>evaluate("!!document.querySelector('#auction-buy')"),'updated auction panel');
    await pulse(500);
    const reads=await evaluate('am.reads.length');
    assert.deepEqual(await evaluate('[am.posts.length,am.clicks.length]'),[0,0]);
    await evaluate('am.view.auction.price=390000');await pulse(3000);
    await ready();
    assert.equal(await evaluate('am.reads.length'),reads+2);
    assert.deepEqual(await evaluate('[am.posts.length,am.posts[0].body.maxUnitPrice,am.market]'),[1,390000,0]);
  });
  await t.test('每日拍卖：闭拍时结束守候，主动取消身份读取不报超时',async()=>{
    await setupAuction(`clock=Date.parse('2026-11-20T21:30:00+08:00');const read=window.fetch;
      window.fetch=(path,options)=>path==='/api/shelter'?new Promise((resolve,reject)=>{
        options.signal.addEventListener('abort',()=>reject(new DOMException('cancelled','AbortError')),{once:true});
      }):read(path,options);`);
    const events="(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events";
    await until(()=>evaluate(`${events}.some(e=>e.type==='soda-auction-release')`),'auction closed');
    await pulse(1000);
    assert.equal(await evaluate(`${events}.find(e=>e.type==='soda-auction-release').data.reason`),'今日拍卖已结束');
    assert.equal(await evaluate(`${events}.filter(e=>e.type==='soda-auction-read-wait').length`),0);
    assert.deepEqual(await evaluate('am.posts'),[]);
  });
  await t.test('每日拍卖：持续价差只做有限补读，始终不点击买入',async()=>{
    await setupAuction(`const show=renderAuction;window.renderAuction=()=>{
      if(am.visible?.auction)am.visible.auction.price=390000;
      show();};`);
    await until(()=>evaluate("!!document.querySelector('#auction-buy')"),'fixed stale price');
    const initial=await evaluate('am.reads.length');
    for(let i=0;i<12;i++)await pulse(3000);
    const count=await evaluate('am.reads.length')-initial;
    assert.ok(count>2&&count<=8,'two scheduled reads and at most six extra checks');
    assert.deepEqual(await evaluate('[am.posts.length,am.clicks.length,am.market]'),[0,0,0]);
  });
  await t.test('每日拍卖：多个当前价同时显示时不选择其中一个付款',async()=>{
    await setupAuction(`const show=renderAuction;window.renderAuction=()=>{
      show();document.querySelector('#auction-panel').append('当前价：399,998 代币/瓶');};`);
    await until(()=>evaluate("!!document.querySelector('#auction-buy')"),'auction fixture loaded');
    await pulse(2000);
    assert.deepEqual(await evaluate('[am.clicks.length,am.posts.length,am.market]'),[0,0,0]);
  });
  await t.test('v170拍卖：账号与余额十三秒才返回，保留读取并在当前批次买一次',async()=>{
    await setupAuction(`const read=window.fetch;window.fetch=(path,options)=>{
      if(!['/api/shelter','/api/me/balance'].includes(path))return read(path,options);
      const due=clock+13000;return new Promise((resolve,reject)=>{
        const check=()=>{if(clock<due)return;window.removeEventListener('focus',check);read(path,options).then(resolve,reject);};
        window.addEventListener('focus',check);options?.signal?.addEventListener('abort',()=>{window.removeEventListener('focus',check);reject(new DOMException('aborted','AbortError'));},{once:true});});};`);
    for(let i=0;i<14&&!await evaluate('am.posts.length');i++)await pulse(1000);
    await ready();assert.equal(await evaluate('am.posts.length'),1);
    await until(()=>evaluate(`${state}.pending===null&&am.view.auction.boughtToday===1`),'slow reads single receipt');
  });
  await t.test('十二月交易市场：从避难所新页签只进入每日拍卖，不点玩家买入',async()=>{
    await setupAuction('am.exchangeUI=true;');await ready();
    await until(()=>evaluate(`${state}.pending===null&&am.view.auction.boughtToday===1`),'one settled auction');
    assert.deepEqual(await evaluate('[am.tabs.length,am.posts.length,am.posts[0].body.quantity,am.market]'),[1,1,1,0]);
  });
  for(const mode of ['retry','network','empty','lost-response'])await t.test('拍卖自动恢复：同一原单恢复且只扣一次 '+mode,async()=>{
    await setupAuction(`am.mode=${JSON.stringify(mode)};`);await ready();
    await until(()=>evaluate(`${state}.pending?.unknown===true`),'original response is unknown');
    const original=await evaluate('am.posts[0].body');
    await evaluate(`am.mode='success';`);await pulse(3000);
    await until(()=>evaluate(`${state}.pending===null&&am.posts.length===2`),'automatic original retry resolves');
    assert.deepEqual(await evaluate('am.posts[1].body'),original);
    assert.equal(await evaluate('am.tokens'),2600001);assert.equal(await evaluate('am.view.auction.boughtToday'),1);
    await until(()=>evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events.filter(event=>event.type==='soda-auction-bought').length===1`),'one receipt');
    await fresh();assert.equal(await evaluate('am.posts.length'),2);
  });
  await t.test('拍卖自动恢复：刷新保留原单和退避，换轮恢复后本轮不再新买',async()=>{
    await setupAuction(`am.mode='retry';`);await ready();
    await until(()=>evaluate(`${state}.pending?.unknown===true`),'persisted original');
    const original=await evaluate('am.posts[0].body');
    await reloadAuction();await pulse(0);assert.equal(await evaluate('am.posts.length'),1);
    await fresh(`clock+=600000;am.view.auction.released=6;am.mode='success';`);
    await until(()=>evaluate(`${state}.pending===null&&am.posts.length===2`),'same order after refresh and next round');
    assert.deepEqual(await evaluate('am.posts[1].body'),original);
    for(let index=0;index<3;index++)await fresh();
    assert.equal(await evaluate('am.posts.length'),2);
  });
  await t.test('拍卖调度节流：未知原单离场后DOM变化仍合并，不保留紧急扫描',async testContext=>{
    await setupAuction(`am.mode='retry';`);await ready();
    await until(()=>evaluate(`${state}.pending?.unknown===true`),'unknown original');
    await evaluate(`clock+=60000;`);await pulse(0);
    await drive(`location.pathname==='/activities/expedition'`,'release auction page');
    await evaluate(`window.schedulerProbe={checks:0};window.schedulerChanges=0;
      const marker=document.createElement('span');document.body.append(marker);
      window.mutationTimer=setInterval(()=>{marker.textContent=String(++schedulerChanges);},25);`);
    await new Promise(resolve=>setTimeout(resolve,1200));
    const probe=await evaluate(`clearInterval(mutationTimer);({checks:schedulerProbe.checks,changes:schedulerChanges})`);
    testContext.diagnostic(JSON.stringify(probe));assert.ok(probe.changes>=20);assert.ok(probe.checks<=5);
  });
  await t.test('拍卖自动恢复：持续未知只退避三次，刷新不续次数，保留核对入口并释放页面',async()=>{
    await setupAuction("am.mode='retry';");await ready();
    await until(()=>evaluate(`${state}.pending?.unknown===true`),'first unknown');
    const original=await evaluate('am.posts[0].body');
    for(const [index,wait] of [2000,6000,18000].entries()){
      await pulse(wait-1);assert.equal(await evaluate('am.posts.length'),index+1);
      await pulse(1);await until(()=>evaluate(`am.posts.length===${index+2}`),'retry after backoff');
    }
    await drive(`location.pathname==='/activities/expedition'&&!sessionStorage.getItem('arkengine:auto-expedition:navigation:v1')`,'cap yields page and navigation settles');
    await pulse(60001);await reloadAuction();
    assert.deepEqual(await evaluate('am.posts.map(post=>post.body)'),Array(4).fill(original));
    assert.equal(await evaluate(`${state}.pending.retries`),3);assert.equal(await evaluate('am.tokens'),3000000);
    await until(()=>evaluate(`!document.getElementById('ark-auto-expedition').shadowRoot.getElementById('auction-review').hidden`),'manual review after exhausted retries');
  });
  for(const mode of ['换账号','已闭拍','关闭开关'])await t.test('拍卖自动恢复：'+mode+'不重放旧请求',async()=>{
    await setupAuction("am.mode='retry';");await ready();
    await until(()=>evaluate(`${state}.pending?.unknown===true`),'first unknown');
    const id=await evaluate(`${state}.pending.id`);
    await evaluate(mode==='换账号'?`sm.view.vaultNo=88;`:mode==='已闭拍'?`clock=Date.parse(am.view.auction.endsAt);`:
      `document.getElementById('ark-auto-expedition').shadowRoot.getElementById('auction-enabled').click();`);
    await pulse(3000);await pulse(30000);await pulse(1000);
    assert.equal(await evaluate('am.posts.length'),1);assert.equal(await evaluate(`${state}.pending.id`),id);
  });
  await t.test('v136拍卖：先取消升级二次确认与房间详情，再守候汽水且不发送旧升级',async()=>{
    const fixture=readyCampaignConstructionScene(),timestamp=Date.parse('2026-11-20T19:55:00+08:00');
    fixture.construction.dig=false;
    fixture.view.serverTime=timestamp;fixture.view.state.lastSettledAt=timestamp;
    await setupAuction(`clock=${timestamp};am.view.auction.live=false;sm.view=${JSON.stringify(fixture.view)};
      sm.ui20261121=true;sm.ui20261109=true;sm.tutorial=false;sm.dailyIncomplete=true;sm.achievementIncomplete=true;
      history.replaceState({},'','/shelter');localStorage.setItem('arkengine:auto-shelter:enabled:v1','true');
      localStorage.setItem('arkengine:auto-shelter:staff:v1','production');
      localStorage.setItem('arkengine:auto-shelter:population:v1','14');
      localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');
      localStorage.setItem('arkengine:auto-shelter:level-target:v1','8');
      localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify({combatGear:false,tier:0,hours:6,stimpaks:2,reserve:2,chance:70,attempts:1,trainTarget:6,...${JSON.stringify(fixture.campaign)}}));
      localStorage.setItem('arkengine:auto-shelter:construction:v1',JSON.stringify(${JSON.stringify(fixture.construction)}));
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({...${JSON.stringify(fixture.state)},vaultNo:77,nextAt:0,note:'auction upgrade interruption'}));`);
    await drive(`!!document.querySelector('[role="alertdialog"]')`,'upgrade before auction',120);
    assert.equal(await evaluate(`document.querySelector('[role="alertdialog"] h2').textContent`),'确认升级房间？');
    await evaluate(`clock=Date.parse('2026-11-20T19:58:00+08:00')`);await pulse(0);
    await until(()=>evaluate(`sm.tab==='汽水交易'&&!document.querySelector('[role="dialog"],[role="alertdialog"]')`),'upgrade yields to auction');
    assert.equal(await evaluate('sm.calls.some(call=>call.type==="upgrade")'),false);
    await fresh(`clock=Date.parse('2026-11-20T20:00:00+08:00');am.view.auction.live=true;`);await ready();
    await evaluate(`localStorage.setItem('arkengine:auto-shelter:enabled:v1','false');document.getElementById('ark-auto-expedition').shadowRoot.getElementById('auction-enabled').click()`);
    await pulse(5000);
    assert.equal(await evaluate('sm.calls.some(call=>call.type==="upgrade")'),false);
    assert.equal(await evaluate('am.posts.length'),1);
  });
  await t.test('拍卖补位：网页已显示新一批但响应副本延迟，按钮亮起500毫秒内仍付款',async testContext=>{
    await setupAuction(`am.busy=true;am.view.auction.available=0;
      const fetchOriginal=window.fetch;window.fetch=async(...args)=>{
        const response=await fetchOriginal(...args);
        if(args[0]==='/api/shelter/auction'&&args[1]?.method!=='POST'){
          const clone=response.clone.bind(response);response.clone=()=>{
            const copy=clone(),json=copy.json.bind(copy);copy.json=async()=>{
              const body=await json();if(am.delayQuote)await new Promise(resolve=>(am.quoteGates??=[]).push(resolve));return body;
            };return copy;
          };
        }return response;
      };`);
    await until(()=>evaluate("sm.tab==='汽水交易'&&!!document.getElementById('auction-buy')"),'old sold-out quote');
    await evaluate(`(async()=>{am.delayQuote=true;am.busy=false;am.view.auction.available=3;am.readyWall=performance.now();
      await refreshAuction();setTimeout(()=>{document.getElementById('auction-buy').disabled=true;},500);})()`);
    try{
      await ready();
      const elapsed=await evaluate('am.posts[0].wall-am.readyWall');
      assert.ok(elapsed<500,'native quote to payment: '+elapsed+'ms');
      testContext.diagnostic('native quote to payment: '+elapsed.toFixed(1)+' ms');
    }finally{await evaluate('am.delayQuote=false;for(const finish of am.quoteGates||[])finish();');}
  });
  await t.test('拍卖补位：漏掉首轮后续每轮一瓶，达到网页每日三瓶才停止',async()=>{
    await setupAuction('am.view.auction.available=0;am.view.auction.perUserDaily=3;');
    await until(()=>evaluate("sm.tab==='汽水交易'"),'first sold-out round');
    for(let index=1;index<=3;index++){
      await fresh(`clock=Date.parse('2026-11-20T20:00:00+08:00')+${index}*600000;
        am.view.auction.released=${(index+1)*3};am.view.auction.available=3;`);
      await until(()=>evaluate(`am.posts.length===${index}&&${state}.pending===null`),'next round settled');
      assert.equal(await evaluate(`am.posts[${index-1}].body.quantity`),1);
    }
    await fresh("clock+=600000;am.view.auction.released+=3;am.view.auction.available=3;");
    assert.equal(await evaluate('am.posts.length'),3);
    assert.equal(await evaluate(`${state}.doneDay`),'2026-11-20');
  });
  await t.test('农场阻塞修复：双关闭选种窗口及时给汽水拍卖让路',async()=>{
    await setupAuction(`localStorage.setItem('arkengine:auto-soda-auction:enabled:v2','false');
      localStorage.setItem('arkengine:auto-farm:enabled:v1','true');history.replaceState({},'','/farm');
      const open=openSeeds;window.openSeeds=()=>{open();const dialog=document.querySelector('[role=dialog]');
        const close=document.createElement('button');close.setAttribute('aria-label','关闭');close.onclick=closeSeeds;dialog.prepend(close);
        localStorage.setItem('arkengine:auto-soda-auction:enabled:v2','true');};`);
    await drive('am.posts.length===1','auction clears farm sheet and buys');
    assert.equal(await evaluate("fm.calls.filter(call=>call.type==='plant').length"),0);
    assert.equal(await evaluate('am.posts[0].body.quantity'),1);
  });
  await t.test('拍卖加固：按钮只亮500毫秒，连续12轮亮起到付款请求均在窗口内',async testContext=>{
    await setupAuction(`am.busy=true;am.tokens=10000000;am.view.auction.supply=100;am.view.auction.remaining=100;
      am.view.auction.perUserDaily=30;am.view.auction.endsAt='2026-11-20T23:00:00+08:00';
      localStorage.setItem('arkengine:auto-farm:enabled:v1','true');localStorage.setItem('arkengine:auto-shelter:enabled:v1','true');
      localStorage.setItem('arkengine:auto-encounter:enabled:v1','true');`);
    const timings=[];
    for(let round=0;round<12;round++){
      await fresh(`am.busy=true;am.quantity=3;clock=Date.parse('2026-11-20T20:00:00+08:00')+${round}*600000;
        am.view.auction.released=${(round+1)*3};am.view.auction.available=3;`);
      await until(()=>evaluate('!!document.getElementById("auction-buy")?.disabled'),'disabled auction button');
      const calls=await evaluate('({exp:model.calls.length,farm:fm.calls.length,stock:km.calls.length,shelter:sm.calls.length,cultivate:cm.calls.length})');
      await evaluate(`{am.readyWall=performance.now();am.busy=false;const button=document.getElementById('auction-buy');button.disabled=false;
        setTimeout(()=>{button.disabled=true;},500);}`);
      await until(()=>evaluate(`am.posts.length===${round+1}`),'purchase within fleeting button window');
      const elapsed=await evaluate(`am.posts[${round}].wall-am.readyWall`);timings.push(elapsed);
      assert.ok(elapsed>=0&&elapsed<500,'button enabled to POST: '+elapsed+'ms');
      assert.equal(await evaluate(`am.posts[${round}].body.quantity`),1);
      assert.deepEqual(await evaluate('({exp:model.calls.length,farm:fm.calls.length,stock:km.calls.length,shelter:sm.calls.length,cultivate:cm.calls.length})'),calls);
      await until(()=>evaluate(`${state}.pending===null`),'settled fast purchase');
      await evaluate('am.busy=true;');
    }
    testContext.diagnostic('button enabled -> POST ms: '+timings.map(value=>value.toFixed(1)).join(', '));
    assert.equal(await evaluate('am.market'),0);
  });
  await t.test('拍卖加固：重新开启后定时器和动画帧受限，确认按钮延后变亮仍在500毫秒内付款',async testContext=>{
    await setupAuction(`am.busy=true;am.confirmDisabled=true;am.animationClose=true;globalThis.BASE_UI_ANIMATIONS_DISABLED=false;
      localStorage.setItem('arkengine:auto-expedition:enabled:v1','false');
      window.auctionFixtureTimeout=window.setTimeout.bind(window);
      window.setTimeout=(callback,milliseconds,...args)=>auctionFixtureTimeout(callback,Math.max(milliseconds||0,60000),...args);
      window.requestAnimationFrame=()=>0;`);
    await evaluate("document.getElementById('ark-auto-expedition').shadowRoot.getElementById('toggle').click();");
    await until(()=>evaluate('!!document.getElementById("auction-buy")?.disabled'),'auction entered after enabling');
    await evaluate(`am.readyWall=performance.now();am.busy=false;document.getElementById('auction-buy').disabled=false;`);
    await until(()=>evaluate('!!document.getElementById("auction-confirm")'),'native confirmation rendered');
    await evaluate("auctionFixtureTimeout(()=>{document.getElementById('auction-confirm').disabled=false;},30);");
    await ready();
    const elapsed=await evaluate('am.posts[0].wall-am.readyWall');
    assert.ok(elapsed>=0&&elapsed<500,'throttled timer enabled -> POST: '+elapsed+'ms');
    assert.equal(await evaluate('BASE_UI_ANIMATIONS_DISABLED'),true);
    testContext.diagnostic('throttled timers, button enabled -> POST ms: '+elapsed.toFixed(1));
  });
  for(const page of ['远征','农场','秘境'])await t.test('拍卖加固：接管时尚未渲染的'+page+'窗口迟到后仍可取消',async()=>{
    const config=page==='远征'?`model.runs=[];`:
      page==='农场'?`localStorage.setItem('arkengine:auto-farm:enabled:v1','true');history.replaceState({},'','/farm');`:
      `localStorage.setItem('arkengine:auto-encounter:enabled:v1','true');history.replaceState({},'','/cultivate/dungeon');dm.sweep=false;`;
    await setupAuction(`localStorage.setItem('arkengine:auto-soda-auction:enabled:v2','false');${config}
      const append=document.body.append.bind(document.body);
      document.body.append=(...nodes)=>{
        if(!window.finishLateDialog&&nodes.some(node=>node.matches?.('[role=dialog],[role=alertdialog]'))){
          window.finishLateDialog=()=>append(...nodes);am.deferredPath=location.pathname;
          localStorage.setItem('arkengine:auto-soda-auction:enabled:v2','true');
          queueMicrotask(()=>{game.removeAttribute('inert');game.removeAttribute('aria-hidden');});
          document.body.setAttribute('data-auction-preempt','true');return;
        }
        append(...nodes);
      };`);
    await drive('typeof finishLateDialog==="function"','deferred original dialog');
    assert.equal(await evaluate('location.pathname'),await evaluate('am.deferredPath'));
    await evaluate('finishLateDialog();');
    await until(()=>evaluate("location.pathname==='/shelter'&&sm.tab==='汽水交易'&&!document.querySelector('[role=dialog],[role=alertdialog]')"),'late original dialog yielded');
    assert.equal(await evaluate('model.calls.filter(call=>call.type==="dispatch").length+fm.calls.filter(call=>call.type==="plant").length+dm.calls.filter(call=>call[0]==="enter").length'),0);
    await ready();
  });
  await t.test('拍卖加固：确认后的网页异步回调跨过离场时间不得漏发付款',async()=>{
    await setupAuction('am.holdBeforeRequest=true;');
    await until(()=>evaluate('typeof sendHeldAuction==="function"'),'native delayed POST');
    await evaluate("clock=Date.parse('2026-11-20T20:01:00+08:00');");await pulse(0);
    await drive("location.pathname==='/activities/expedition'",'release while native callback waits');
    await evaluate('sendHeldAuction();');await pulse(0);
    assert.equal(await evaluate('am.posts.length'),0);
    await until(()=>evaluate(`${state}.pending===null`),'cancelled callback cleared');
    await evaluate('am.holdBeforeRequest=false;');
    await fresh("clock=Date.parse('2026-11-20T20:10:00+08:00');am.view.auction.released=6;");await ready();
  });
  await t.test('拍卖加固：确认点击被吞时限次取消，迟到回调不付款且按时让出页面',async()=>{
    await setupAuction('am.holdConfirm=true;');
    await until(()=>evaluate('typeof finishAuctionConfirm==="function"'),'swallowed native confirmation');
    await pulse(5000);
    await until(()=>evaluate('!document.getElementById("auction-confirm")'),'bounded native cancellation');
    assert.equal(await evaluate('am.clicks.filter(click=>click.type==="confirm").length'),1);
    assert.equal(await evaluate('am.clicks.filter(click=>click.type==="cancel").length'),1);
    await evaluate('finishAuctionConfirm();');await pulse(0);
    assert.equal(await evaluate('am.posts.length'),0);
    await evaluate("clock=Date.parse('2026-11-20T20:01:00+08:00');");await pulse(0);
    await drive("location.pathname==='/activities/expedition'",'yield after cancelled confirmation');
  });
  await t.test('汽水拍卖：20:01离场继续奇遇，20:08回来，连续两轮按窗口抢占',async()=>{
    await setupAuction(`localStorage.setItem('arkengine:auto-encounter:enabled:v1','true');
      localStorage.setItem('arkengine:auto-dungeon:enabled:v1','false');
      localStorage.setItem('arkengine:auto-farm:schedule:v1',JSON.stringify({nextAt:clock+3600000,expeditionAt:clock+3600000,expeditionReviewAt:clock+3600000}));`);
    await ready();
    for(const [leave,returnAt,release,orders] of [['20:01:00','20:08:00','20:10:00',2],['20:11:00','20:18:00','20:20:00',3]]){
      const completed=await evaluate("cm.calls.filter(call=>call==='choose').length");
      await evaluate(`clock=Date.parse('2026-11-20T${leave}+08:00');renderFeature();`);await pulse(0);
      try{await drive(`location.pathname==='/cultivate'&&cm.calls.filter(call=>call==='choose').length>${completed}`,'ordinary encounter between auctions');}
      catch(error){throw Error(error.message+' '+JSON.stringify({leave,completed,...await evaluate(`({clock,cm,path:location.pathname,
        schedule:localStorage.getItem('arkengine:auto-encounter:schedule:v1'),
        events:(await window.__arkTestLogs.read('cultivate',undefined,Infinity)).events.slice(-8)})`)}));}
      const reads=await evaluate('am.reads.length');await pulse(15000);
      assert.equal(await evaluate('am.reads.length'),reads,'no auction polling between windows');
      await evaluate(`clock=Date.parse('2026-11-20T${returnAt}+08:00')-1;renderFeature();`);await pulse(0);
      assert.equal(await evaluate('location.pathname'),'/cultivate');
      await pulse(1);
      await until(()=>evaluate("location.pathname==='/shelter'&&sm.tab==='汽水交易'"),'next early auction visit');
      assert.equal(await evaluate('am.posts.length'),orders-1);
      await fresh(`clock=Date.parse('2026-11-20T${release}+08:00');am.view.auction.released=${orders*3};am.view.auction.available=3;`);
      await until(()=>evaluate(`am.posts.length===${orders}`),'next timed auction purchase');
    }
  });
  await t.test('汽水拍卖：超价和售罄都只等到本轮一分钟，刷新不重新占用空档',async()=>{
    await setupAuction('am.view.auction.price=400000;');
    await until(()=>evaluate("sm.tab==='汽水交易'"),'unaffordable auction window');
    await fresh("clock=Date.parse('2026-11-20T20:01:00+08:00');am.view.auction.available=0;");
    await drive("location.pathname==='/activities/expedition'",'leave unsold auction window');
    await reloadAuction();await pulse(0);
    assert.equal(await evaluate('am.posts.length'),0);
    assert.doesNotMatch(await status(),/汽水拍卖优先|驻留汽水交易/);
    await evaluate("clock=Date.parse('2026-11-20T20:08:00+08:00');sm.tab='避难所';renderFeature();");await pulse(0);
    await until(()=>evaluate("sm.tab==='汽水交易'"),'resume next window after reload');
    assert.equal(await evaluate('am.posts.length'),0);
  });
  await t.test('汽水拍卖：一分钟到期取消未提交确认，按钮随后恢复也不会买入',async()=>{
    await setupAuction('am.confirmDisabled=true;');
    await until(()=>evaluate('!!document.getElementById("auction-confirm")'),'confirmation waiting at deadline');
    await evaluate("clock=Date.parse('2026-11-20T20:01:00+08:00');document.getElementById('auction-confirm').disabled=false;");
    await pulse(0);
    await drive("location.pathname==='/activities/expedition'",'cancel and leave at deadline');
    assert.equal(await evaluate('am.posts.length'),0);
    assert.equal(await evaluate(`${state}.pending`),null);
    assert.equal(await evaluate('am.clicks.filter(click=>click.type==="cancel").length'),1);
  });
  await t.test('汽水拍卖：未决原单在离场后继续保留，迟到成交只记一次',async()=>{
    await setupAuction("am.mode='hold';");await ready();
    const original=await evaluate(`${state}.pending`);
    await evaluate("clock=Date.parse('2026-11-20T20:01:00+08:00');");await pulse(0);
    await drive("location.pathname==='/activities/expedition'",'leave while original response pending');
    assert.equal((await evaluate(`${state}.pending`)).id,original.id);
    await evaluate('finishAuction();');
    await until(()=>evaluate(`${state}.pending===null`),'late receipt after timed departure');
    assert.equal(await evaluate('am.posts.length'),1);
    await until(()=>evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events.filter(event=>event.type==='soda-auction-bought').length===1`),'one late receipt after departure');
  });
  await t.test('汽水拍卖：未知原单不占用七分钟空档，下轮仍返回拍卖且不重买',async()=>{
    await setupAuction("am.mode='retry';");await ready();
    await until(()=>evaluate(`${state}.pending?.unknown===true`),'unknown auction response');
    const original=await evaluate(`${state}.pending.id`);
    await evaluate("clock=Date.parse('2026-11-20T20:01:00+08:00');");await pulse(0);
    await drive("location.pathname==='/activities/expedition'",'unknown order yields between rounds');
    await evaluate("clock=Date.parse('2026-11-20T20:08:00+08:00');");await pulse(0);
    await until(()=>evaluate("location.pathname==='/shelter'&&sm.tab==='汽水交易'"),'unknown order returns next window');
    await fresh("clock=Date.parse('2026-11-20T20:10:00+08:00');am.view.auction.released=6;");
    const posts=await evaluate('am.posts');assert.ok(posts.length>1&&posts.length<=4);
    for(const post of posts)assert.deepEqual(post.body,posts[0].body);
    assert.equal(await evaluate('am.view.auction.boughtToday'),0);
    assert.equal(await evaluate(`${state}.pending.id`),original);
  });
  await t.test('汽水拍卖：手动开启，提前两分钟驻留，其他玩法和到期远征均让路',async()=>{
    await setupAuction(`clock=Date.parse('2026-11-20T19:57:59+08:00');am.view.auction.live=false;
      localStorage.setItem('arkengine:auto-farm:enabled:v1','true');localStorage.setItem('arkengine:auto-encounter:enabled:v1','true');
      localStorage.setItem('arkengine:auto-shelter:enabled:v1','true');
      localStorage.setItem('arkengine:auto-stock:config:v1',JSON.stringify({trade:true,predict:false,tradeLimit:3000,predictionLimit:0,stake:0,reserve:0}));`);
    assert.equal(await evaluate("document.getElementById('ark-auto-expedition').shadowRoot.getElementById('auction-enabled').checked"),true);
    await pulse(1000);
    await until(()=>evaluate("location.pathname==='/shelter'&&sm.tab==='汽水交易'"),'early auction residence');
    const calls=await evaluate('({exp:model.calls.length,farm:fm.calls.length,stock:km.calls.length,shelter:sm.calls.length})');
    await fresh(`clock=Date.parse('2026-11-20T20:00:00+08:00');am.view.auction.live=true;am.view.auction.price=400000;`);
    for(let index=0;index<3;index++)await pulse(2000);
    assert.equal(await evaluate('am.posts.length'),0);
    assert.equal(await evaluate('location.pathname'),'/shelter');
    assert.deepEqual(await evaluate('({exp:model.calls.length,farm:fm.calls.length,stock:km.calls.length,shelter:sm.calls.length})'),calls);
    await fresh('am.view.auction.price=399999;');await ready();
    assert.equal(await evaluate('am.market'),0);
  });
  await t.test('汽水拍卖：按钮就绪即提交，数量修正为1，取消普通随机等待',async()=>{
    await setupAuction('am.quantity=3;');await ready();
    const data=await evaluate('({posts:am.posts,clicks:am.clicks,clock})');
    assert.equal(data.posts[0].body.quantity,1);assert.equal(data.posts[0].body.maxUnitPrice,399999);
    assert.equal(data.posts[0].at,data.clock);
    assert.equal(data.posts[0].pending.phase,'submitted');
    assert.equal(data.posts[0].pending.key,data.posts[0].body.idempotencyKey);
    assert.ok(data.posts[0].wall-data.clicks.find(click=>click.type==='buy').wall<1000);
    assert.equal(await evaluate('am.market'),0);
  });
  await t.test('汽水拍卖：同批只买1瓶，每十分钟重复参加超过3轮，成交与成本只记一次',async()=>{
    await setupAuction();await ready();
    for(let round=1;round<=4;round++){
      await pulse(600000);
      await fresh(`am.view.auction.released=${3*(round+1)};am.view.auction.available=3;`);
      await until(()=>evaluate(`am.posts.length===${round+1}`),'new auction release');
      await fresh();assert.equal(await evaluate('am.posts.length'),round+1);
    }
    await until(()=>evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events.filter(event=>event.type==='soda-auction-bought').length===5`),'auction receipt logs');
    const rewards=await evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events.filter(event=>event.type==='soda-auction-bought').map(event=>event.data.reward)`);
    assert.equal(rewards.reduce((sum,reward)=>sum+reward.避难所汽水,0),5);
    assert.equal(rewards.reduce((sum,reward)=>sum+reward.汽水拍卖支出,0),1999995);
    assert.equal(await evaluate('location.pathname'),'/shelter');
  });
  await t.test('汽水拍卖：遵守动态每日限额，次日晚间自动恢复',async()=>{
    await setupAuction('am.view.auction.perUserDaily=1;');await ready();
    await until(()=>evaluate(`${state}?.doneDay==='2026-11-20'`),'actual daily quota');
    await fresh('clock+=600000;am.view.auction.released+=3;am.view.auction.available=3;');
    assert.equal(await evaluate('am.posts.length'),1);
    await evaluate(`clock=Date.parse('2026-11-21T20:00:00+08:00');am.view.auction.startsAt='2026-11-21T20:00:00+08:00';
      am.view.auction.endsAt='2026-11-21T21:00:00+08:00';am.view.auction.boughtToday=0;am.view.auction.available=3;
      am.view.auction.released=3;sm.tab='避难所';renderFeature();`);await pulse(0);
    await until(()=>evaluate('am.posts.length===2'),'next evening automatically resumes');
  });
  for(const mode of ['sold','empty'])await t.test('汽水拍卖：每日一瓶未确认成交不能记作拍满 '+mode,async()=>{
    await setupAuction(`am.view.auction.perUserDaily=1;am.mode='${mode}';`);await ready();
    await until(()=>evaluate(`${state}.pending?.unknown||${state}.rejected`),'rejection or unknown outcome');
    assert.equal(await evaluate(`${state}.doneDay`),'');assert.equal(await evaluate('am.view.auction.boughtToday'),0);
    assert.equal(await evaluate('am.posts.length'),1);
  });
  await t.test('汽水拍卖：余额不足继续守候降价，售罄后不会离开或误买市场',async()=>{
    await setupAuction('am.tokens=300000;');await pulse(0);
    assert.equal(await evaluate('am.posts.length'),0);
    await fresh('am.view.auction.price=250000;');await ready();
    await pulse(600000);await fresh('am.view.auction.released=6;am.view.auction.available=0;');
    assert.equal(await evaluate('location.pathname'),'/shelter');assert.equal(await evaluate('am.posts.length'),1);
    assert.equal(await evaluate('am.market'),0);
  });
  for(const mode of ['retry','network','empty'])await t.test('汽水拍卖：未知原单跨刷新和跨轮不重复 '+mode,async()=>{
    await setupAuction(`am.mode=${JSON.stringify(mode)};`);await ready();
    await until(()=>evaluate(`${state}?.pending?.unknown===true`),'unknown outcome retained');
    const original=await evaluate(`${state}.pending`);
    await reloadAuction();await pulse(600000);
    await fresh('am.view.auction.released=6;am.view.auction.available=3;');
    await until(()=>evaluate(`am.posts.length===2&&${state}.pending?.retries===1`),'exactly one original retry after refresh');
    assert.deepEqual(await evaluate('am.posts[1].body'),await evaluate('am.posts[0].body'));
    assert.equal(await evaluate('am.view.auction.boughtToday'),0);
    assert.equal((await evaluate(`${state}.pending`)).id,original.id);
  });
  await t.test('汽水拍卖：明确售罄拒绝不反复提交，下一批继续',async()=>{
    await setupAuction("am.mode='sold';");await ready();await pulse(0);
    assert.equal(await evaluate(`${state}.pending`),null);
    for(let index=0;index<3;index++)await fresh();
    assert.equal(await evaluate('am.posts.length'),1);
    await pulse(600000);await fresh("am.view.auction.released=6;am.view.auction.available=3;am.mode='success';");
    await until(()=>evaluate('am.posts.length===2'),'sold out release recovered');
  });
  await t.test('汽水拍卖：人工重试同一原单成功后解除未知等待，不创建额外订单',async()=>{
    await setupAuction("am.mode='retry';");await ready();
    await until(()=>evaluate(`${state}?.pending?.unknown===true`),'unknown order before manual retry');
    await evaluate(`am.mode='success';fetch('/api/shelter/auction',{method:'POST',body:JSON.stringify(am.posts[0].body)});`);
    await until(()=>evaluate(`${state}.pending===null`),'original retry receipt resolved');
    await fresh();assert.equal(await evaluate('am.posts.length'),2);
    assert.equal(await evaluate('am.posts[0].body.idempotencyKey===am.posts[1].body.idempotencyKey'),true);
    await until(()=>evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events.filter(event=>event.type==='soda-auction-bought').length===1`),'one recovered purchase receipt');
  });
  await t.test('拍卖拒绝修复：首轮400新措辞不封锁全天，刷新后后续三轮各买一瓶',async()=>{
    await setupAuction("am.mode='business-error';am.view.auction.perUserDaily=3;");await ready();
    await until(()=>evaluate(`${state}.pending===null`),'business rejection clears original order');
    for(let index=0;index<3;index++)await fresh();
    assert.equal(await evaluate('am.posts.length'),1);
    const rejected=await evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events.filter(event=>event.type==='soda-auction-rejected')`);
    assert.equal(rejected.length,1);assert.equal(rejected[0].data.reason,'当前批次可购买数量不够');
    await reloadAuction();await pulse(0);
    assert.equal(await evaluate('am.posts.length'),1);
    for(let round=1;round<=3;round++){
      await fresh(`clock=Date.parse('2026-11-20T20:00:00+08:00')+${round}*600000;
        am.view.auction.released=${(round+1)*3};am.view.auction.available=3;am.mode='success';`);
      await until(()=>evaluate(`am.posts.length===${round+1}&&${state}.pending===null`),'next round after business rejection');
      assert.equal(await evaluate(`am.posts[${round}].body.quantity`),1);
    }
    await until(()=>evaluate(`${state}.doneDay==='2026-11-20'`),'stop after daily three bottles');
    assert.equal(await evaluate('am.view.auction.boughtToday'),3);
    assert.equal(await evaluate('am.tokens'),1800003);
    await fresh("clock+=600000;am.view.auction.released+=3;am.view.auction.available=3;");
    assert.equal(await evaluate('am.posts.length'),4);
  });
  await t.test('拍卖旧单核对：人工确认未扣款未到账后先备份，当前轮不重买，下轮恢复',async()=>{
    await setupAuction("am.mode='retry';");await ready();
    await until(()=>evaluate(`${state}.pending?.unknown===true`),'unknown order for legacy fixture');
    await evaluate(`{const value=${state};delete value.pending.result;delete value.pending.expiresAt;localStorage.setItem('arkengine:auto-soda-auction:state:v1',JSON.stringify(value));clock+=60000;}`);
    await evaluate("localStorage.setItem('arkengine:auto-panel:expedition:collapsed:v1','true')");
    await reloadAuction();
    const button="document.getElementById('ark-auto-expedition').shadowRoot.getElementById('auction-review')";
    await until(()=>evaluate(`${button}&&!${button}.hidden`),'legacy order review visible');
    assert.ok(await evaluate(`${button}.getBoundingClientRect().width>0`));
    const original=await evaluate(`${state}.pending`);
    await evaluate(`window.confirm=()=>false;${button}.click();`);
    assert.equal(await evaluate(`${state}.pending.id`),original.id);
    await evaluate(`window.confirm=()=>true;${button}.click();`);
    assert.equal(await evaluate(`${state}.pending`),null);
    assert.equal(await evaluate(`${button}.hidden`),true);
    const backup=await evaluate(`JSON.parse(localStorage.getItem('arkengine:auto-soda-auction:state:v1:reviewed:'+${JSON.stringify(original.id)}))`);
    assert.equal(backup.pending.id,original.id);assert.equal(backup.pending.key,original.key);
    assert.equal(await evaluate('am.posts.length'),1);
    await reloadAuction();
    await fresh("clock=Date.parse('2026-11-20T20:10:00+08:00');am.view.auction.released=6;am.view.auction.available=3;am.mode='success';");
    await until(()=>evaluate(`am.posts.length===2&&${state}.pending===null`),'legacy review restores next round');
    assert.equal(await evaluate('am.view.auction.boughtToday'),1);
  });
  await t.test('拍卖旧单核对：备份失败或确认时原单变化均保留等待，新版未知单不显示入口',async()=>{
    await setupAuction("am.mode='retry';");await ready();
    await until(()=>evaluate(`${state}.pending?.unknown===true`),'unknown order retained');
    const button="document.getElementById('ark-auto-expedition').shadowRoot.getElementById('auction-review')";
    assert.equal(await evaluate(`${button}.hidden`),true);
    await evaluate(`{const value=${state};delete value.pending.result;delete value.pending.expiresAt;localStorage.setItem('arkengine:auto-soda-auction:state:v1',JSON.stringify(value));clock+=60000;}`);
    await reloadAuction();
    await until(()=>evaluate(`!${button}.hidden`),'legacy recovery available');
    const original=await evaluate(`${state}.pending.id`);
    for(const mode of ['throw','silent']){
      await evaluate(`window.confirm=()=>true;window.savedStorageWrite=Storage.prototype.setItem;
        Storage.prototype.setItem=function(key,value){if(key.includes(':reviewed:')){if(${JSON.stringify(mode)}==='throw')throw Error('fixture backup failure');return;}return savedStorageWrite.call(this,key,value);};
        ${button}.click();Storage.prototype.setItem=savedStorageWrite;`);
      assert.equal(await evaluate(`${state}.pending.id`),original);
    }
    await evaluate(`window.confirm=()=>{const value=${state};value.pending.id='replacement-order';
      localStorage.setItem('arkengine:auto-soda-auction:state:v1',JSON.stringify(value));return true;};${button}.click();`);
    assert.equal(await evaluate(`${state}.pending.id`),'replacement-order');
    assert.equal(await evaluate('am.posts.length'),1);
  });
  for(const variant of ['title','amount','request'])await t.test('汽水拍卖：确认框或原生请求不匹配时不花费 '+variant,async()=>{
    const code=variant==='title'?"am.title='买入 1 瓶，399999 代币/瓶';":variant==='amount'?'am.wrongAmount=true;':'am.requestPatch={quantity:2};';
    await setupAuction(code);
    await until(()=>evaluate('am.clicks.some(click=>click.type==="buy")'),'confirmation opened');
    await pulse(0);assert.equal(await evaluate('am.posts.length'),0);assert.equal(await evaluate('am.tokens'),3000000);
  });
  await t.test('汽水拍卖：关闭开关立即取消自己的未提交窗口，其他功能恢复',async()=>{
    await setupAuction('am.confirmDisabled=true;');
    await until(()=>evaluate('!!document.getElementById("auction-confirm")'),'waiting confirmation');
    await evaluate("document.getElementById('ark-auto-expedition').shadowRoot.getElementById('auction-enabled').click()");
    await until(()=>evaluate('!document.getElementById("auction-confirm")'),'native auction cancel');await pulse(0);
    assert.equal(await evaluate('am.posts.length'),0);assert.equal(await evaluate(`${state}.pending`),null);
    assert.equal(await evaluate("localStorage.getItem('arkengine:auto-soda-auction:enabled:v2')"),'false');
  });
  await t.test('汽水拍卖：确认期间切换账号不提交，原单保留身份',async()=>{
    await setupAuction('am.confirmDisabled=true;');
    await until(()=>evaluate('!!document.getElementById("auction-confirm")'),'waiting auction confirmation');
    await evaluate("sm.view.vaultNo=88;fetch('/api/shelter');");await pulse(0);
    assert.equal(await evaluate('am.posts.length'),0);
    assert.ok(/拍卖|汽水/.test(await status()));
  });
  await t.test('汽水拍卖：切换账号后迟到的旧余额不能恢复购买资格',async()=>{
    await setupAuction('am.view.auction.price=400000;');
    await until(()=>evaluate("sm.tab==='汽水交易'"),'old account waiting');await pulse(0);
    await evaluate("am.holdBalance=true;void fetch('/api/me/balance');");
    await evaluate("sm.view.vaultNo=88;am.tokens=0;am.holdBalance=false;fetch('/api/shelter');");await pulse(0);
    await evaluate('finishOldAuctionBalance();');await fresh('am.view.auction.price=399999;');
    assert.equal(await evaluate('am.posts.length'),0);
    await pulse(15000);await fresh();assert.equal(await evaluate('am.posts.length'),0);
  });
  await t.test('汽水拍卖：成交后刷新仍不重复买同批，下批继续',async()=>{
    await setupAuction();await ready();await pulse(0);await reloadAuction();await fresh();
    assert.equal(await evaluate('am.posts.length'),1);
    await pulse(600000);await fresh('am.view.auction.released=6;am.view.auction.available=3;');
    await until(()=>evaluate('am.posts.length===2'),'new batch after reload');
  });
  await t.test('汽水拍卖：总暂停阻止最终确认，开关关闭期间不恢复其他拍卖点击',async()=>{
    await setupAuction('am.confirmDisabled=true;');
    await until(()=>evaluate('!!document.getElementById("auction-confirm")'),'total pause confirmation');
    await evaluate("document.getElementById('ark-auto-expedition').shadowRoot.getElementById('toggle').click();document.getElementById('auction-confirm').disabled=false;");
    await pulse(15000);assert.equal(await evaluate('am.posts.length'),0);
    assert.equal(await status(),'已暂停');
  });
  await t.test('汽水拍卖：人工接手确认仍记录原单，不会再自动买一次',async()=>{
    await setupAuction('am.confirmDisabled=true;');
    await until(()=>evaluate('!!document.getElementById("auction-confirm")'),'manual takeover confirmation');
    await evaluate('document.getElementById("auction-cancel").focus()');await trustedAuctionKey();
    await evaluate('document.getElementById("auction-confirm").disabled=false;document.getElementById("auction-confirm").click()');
    await ready();await pulse(0);await reloadAuction();await fresh();
    assert.equal(await evaluate('am.posts.length'),1);
    assert.equal(await evaluate(`${state}.pending`),null);
  });
  await t.test('汽水拍卖：已有其他未知请求保留，不能阻止进入拍卖',async()=>{
    await setupAuction(`sessionStorage.setItem('arkengine:auto-expedition:claim:v1',JSON.stringify({running:6,at:clock}));`);
    await ready();
    assert.equal(await evaluate("JSON.parse(sessionStorage.getItem('arkengine:auto-expedition:claim:v1')).running"),6);
    assert.equal(await evaluate('location.pathname'),'/shelter');
  });
  await t.test('汽水拍卖：成功回执迟到期间不重发，关闭开关仍可记录原成交',async()=>{
    await setupAuction("am.mode='hold';");await ready();await pulse(10000);
    await evaluate("document.getElementById('ark-auto-expedition').shadowRoot.getElementById('auction-enabled').click();finishAuction();");
    await until(()=>evaluate(`${state}.pending===null`),'late receipt settled');
    assert.equal(await evaluate('am.posts.length'),1);
    await until(()=>evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events.filter(event=>event.type==='soda-auction-bought').length===1`),'late receipt logged once');
  });
  for(const page of ['远征','农场','秘境'])await t.test('汽水拍卖：接管前安全取消脚本自己的'+page+'未提交窗口',async()=>{
    const config=page==='远征'?`model.runs=[];`:
      page==='农场'?`localStorage.setItem('arkengine:auto-farm:enabled:v1','true');history.replaceState({},'','/farm');`:
      `localStorage.setItem('arkengine:auto-encounter:enabled:v1','true');history.replaceState({},'','/cultivate/dungeon');dm.sweep=false;`;
    await setupAuction(`clock=Date.parse('2026-11-20T19:55:00+08:00');am.view.auction.live=false;${config}`);
    await drive('!!document.querySelector("[role=dialog],[role=alertdialog]")','original '+page+' confirmation');
    await evaluate(`clock=Date.parse('2026-11-20T19:58:00+08:00');`);await pulse(0);
    await until(()=>evaluate("location.pathname==='/shelter'&&sm.tab==='汽水交易'&&!document.querySelector('[role=dialog],[role=alertdialog]')"),'yield '+page+' to auction');
    assert.equal(await evaluate('am.posts.length'),0);
    await fresh(`clock=Date.parse('2026-11-20T20:00:00+08:00');am.view.auction.live=true;`);await ready();
  });
  await t.test('汽水拍卖：取消未提交调岗确认并关闭居民详情，拍卖后不执行旧调岗',async()=>{
    const scene=readyCampaignConstructionScene();scene.campaign.training=false;
    const timestamp=Date.parse('2026-11-20T19:55:00+08:00');
    scene.view.serverTime=timestamp;scene.view.state.lastSettledAt=timestamp;
    for(const person of scene.view.state.residents)person.familyCooldownUntil=person.id>=5?0:timestamp+86400000;
    for(const [id,partnerId] of [[5,6],[6,5]])scene.view.state.residents.find(person=>person.id===id).romance={partnerId,progress:.1};
    scene.state.families=[{a:5,b:6,room:5}];
    await setupAuction(`clock=${timestamp};am.view.auction.live=false;sm.view=${JSON.stringify(scene.view)};
      sm.ui20261109=true;sm.quickAssign=false;sm.confirmFamily=true;sm.tutorial=false;sm.dailyIncomplete=true;sm.achievementIncomplete=true;
      history.replaceState({},'','/shelter');localStorage.setItem('arkengine:auto-shelter:enabled:v1','true');
      localStorage.setItem('arkengine:auto-shelter:staff:v1','population');localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');
      localStorage.setItem('arkengine:auto-shelter:level-target:v1','8');
      localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify({combatGear:false,tier:0,hours:6,stimpaks:2,reserve:2,chance:70,attempts:1,trainTarget:6,...${JSON.stringify(scene.campaign)}}));
      localStorage.setItem('arkengine:auto-shelter:construction:v1',JSON.stringify({...${JSON.stringify(scene.construction)},build:false,upgrade:false,dig:false}));
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({...${JSON.stringify(scene.state)},vaultNo:77,nextAt:0,note:'auction interruption'}));`);
    await drive('!!document.querySelector("[role=alertdialog]")','assignment confirmation before auction',120);
    await evaluate(`clock=Date.parse('2026-11-20T19:58:00+08:00');
      const manual=document.createElement('div');manual.id='auction-manual';manual.setAttribute('role','dialog');manual.innerHTML='<h2>人工交易</h2><button>取消</button>';document.body.append(manual);`);
    await pulse(0);assert.equal(await evaluate('document.querySelectorAll("[role=dialog],[role=alertdialog]").length'),3);
    assert.equal(await evaluate('am.posts.length'),0);
    await evaluate("document.getElementById('auction-manual').remove()");
    try{await until(()=>evaluate("sm.tab==='汽水交易'&&!document.querySelector('[role=dialog],[role=alertdialog]')"),'resident dialogs yielded');}
    catch(error){throw Error(error.message+' '+JSON.stringify(await evaluate(`({tab:sm.tab,status:document.getElementById('ark-auto-expedition').shadowRoot.getElementById('status').textContent,
      pending:localStorage.getItem('arkengine:auto-shelter:pending:v1'),dialogs:[...document.querySelectorAll('[role=dialog],[role=alertdialog]')].map(dialog=>({role:dialog.getAttribute('role'),
        hidden:dialog.getAttribute('aria-hidden'),title:dialog.querySelector('h2')?.textContent,buttons:[...dialog.querySelectorAll('button')].map(button=>({text:button.textContent,label:button.getAttribute('aria-label')}))})),
      events:(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events.slice(-8)})`)));}
    assert.equal(await evaluate('sm.calls.filter(call=>call.type==="assign"&&call.residentId===5&&call.roomId===5).length'),0);
    await fresh(`clock=Date.parse('2026-11-20T20:00:00+08:00');am.view.auction.live=true;`);await ready();
    await evaluate("localStorage.setItem('arkengine:auto-shelter:enabled:v1','false');document.getElementById('ark-auto-expedition').shadowRoot.getElementById('auction-enabled').click()");
    await pulse(5000);
    assert.equal(await evaluate('sm.calls.filter(call=>call.type==="assign"&&call.residentId===5&&call.roomId===5).length'),0);
  });
}
