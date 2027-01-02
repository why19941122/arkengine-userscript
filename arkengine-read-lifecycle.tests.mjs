import assert from 'node:assert/strict';
import {campaignView} from './arkengine-shelter-campaign.fixture.mjs';

// Headers have arrived, but the body remains pending even after signal.abort().
const holdBody=(path,count=1)=>`window.heldReads=[];const unheldFetch=window.fetch;
  window.fetch=(url,options)=>{
    const response=unheldFetch(url,options);
    if(String(url).startsWith('${path}')&&options?.method!=='POST'&&heldReads.length<${count}){
      const held={signal:options?.signal,at:clock,path:location.pathname};heldReads.push(held);
      return response.then(r=>{const json=r.json.bind(r);r.json=()=>json().then(data=>new Promise(resolve=>{
        held.release=()=>resolve(data);
      }));return r;});
    }return response;
  };`;
const quiet=`sm.tutorial=false;sm.dailyIncomplete=true;sm.achievementIncomplete=true;`;
const scene=(flags={},extra='')=>`sm.view=${JSON.stringify(campaignView())};sm.view.serverTime=clock;sm.view.state.lastSettledAt=clock;
  sm.fixtureSearch=location.search;${quiet}const s=sm.view.state;
  localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify(${JSON.stringify({explore:false,quests:false,training:false,medical:false,radio:false,combatGear:false,defense:false,tier:0,hours:6,stimpaks:2,reserve:2,chance:70,attempts:1,trainTarget:6,...flags})}));${extra}`;
const neighbors=[{userId:1,vaultNo:100,shelterName:'邻居避难所',self:false,helpedToday:false,helpBlocked:null,helpScrap:13}];
const caravan=`localStorage.setItem('arkengine:auto-shelter:construction:v1',JSON.stringify({build:true,upgrade:true,dig:true,scrapLimit:10000,partsLimit:100,scrapReserve:0,partsReserve:0}));
  s.daily.day=new Date(clock+8*3600000).toISOString().slice(0,10);
  s.daily.picks=[{key:'caravan',target:1,reward:{scrap:240,parts:2,points:30}},
    {key:'win',target:4,reward:{scrap:240,parts:2,points:30}},{key:'baby',target:1,reward:{scrap:240,parts:2,points:30}}];s.daily.counters={caravan:0,win:0,baby:0};
  s.resources.scrap=2000;s.resources.parts=20;sm.caravan={offers:[{slot:0,scrap:100,parts:0,reward:20,delivered:false}]};`;
export async function readLifecycleTests({t,setupShelter,setupFarm,setupFeatures,reloadFeatures,evaluate,pulse,drive,until}){
  const state=`JSON.parse(localStorage.getItem('arkengine:auto-shelter:schedule:v1'))`;
  const panel=`document.getElementById('ark-auto-expedition').shadowRoot`;
  const events=`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events`;
  const held=()=>until(()=>evaluate(`typeof heldReads[0]?.release==='function'`),'read body held');
  await t.test('读取生命周期：避难所挂起读取超时后重读并领取，旧响应不重复操作',async()=>{
    await setupShelter(quiet+holdBody('/api/shelter'));await held();
    await pulse(13000);await until(()=>evaluate('heldReads[0].signal.aborted'),'shelter read times out at the next check',1500);
    assert.ok(await evaluate(`${events}.some(event=>event.type==='shelter-read-retry'&&event.data.phase==='body'&&event.data.cancelReason==='deadline')`));
    await pulse(6000);await until(()=>evaluate('sm.reads>=2'),'main shelter read slot must be released',1500);
    await drive('sm.calls.some(c=>c.type===\'collect_all\')','collect after fresh read');
    await drive(`location.pathname==='/activities/expedition'`,'shelter yields after recovery');
    const calls=await evaluate('sm.calls');await evaluate('heldReads[0].release();');await pulse();
    assert.deepEqual(await evaluate('sm.calls'),calls);
  });
  const returned=`location.pathname==='/activities/expedition'&&${state}.nextAt>clock`;
  const original=`JSON.parse(localStorage.getItem('arkengine:auto-shelter:pending:v1'))`;
  await t.test('避难所慢读：接近期限的成功读跨轮生效，快速恢复后退回默认期限',async()=>{
    await setupShelter(quiet+`sm.view.state.rooms[0].stored=0;`+holdBody('/api/shelter',6));await held();
    const nextVisit=async index=>{
      await evaluate(`heldReads[${index}].release()`);await drive(returned,'finish a quiet visit');
      await evaluate(`clock+=40000;sm.view.state.lastSettledAt=clock;localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({...${state},nextAt:0}));history.pushState({},'','/shelter');renderShelter()`);
      await pulse();await drive(`typeof heldReads[${index+1}]?.release==='function'`,'read on a new visit');
    };
    await pulse(10000);await nextVisit(0);await pulse(14000);
    assert.equal(await evaluate('heldReads[1].signal.aborted'),false);
    for(let index=1;index<=4;index++)await nextVisit(index);
    await pulse(13000);await until(()=>evaluate('heldReads[5].signal.aborted'),'restore the default deadline');
    const retry=await evaluate(`${events}.filter(event=>event.type==='shelter-read-retry').at(-1)?.data`);
    assert.equal(retry.timeoutMs,12000);assert.equal(retry.headersMs+retry.bodyMs,retry.elapsedMs);
  });
  await t.test('避难所慢读：连续超时按12、18、24秒封顶，五分钟后恢复默认',async()=>{
    await setupShelter(quiet+holdBody('/api/shelter',4));await held();
    for(const [index,limit] of [12000,18000,24000].entries()){
      await drive(`typeof heldReads[${index}]?.release==='function'`,'body '+index);
      await pulse(limit-2000);assert.equal(await evaluate(`heldReads[${index}].signal.aborted`),false);
      await pulse(3000);await until(()=>evaluate(`heldReads[${index}].signal.aborted`),'deadline '+limit);
    }
    await drive(returned,'back off after three failures');
    assert.match(await evaluate(`${state}.note`),/接收数据超时.*一分钟后自动重读/);
    assert.doesNotMatch(await evaluate(`${state}.note`),/只读|原单/);
    assert.deepEqual(await evaluate(`${events}.filter(row=>row.type==='shelter-read-retry').map(row=>row.detail)`),['避难所接收数据超时','避难所接收数据超时']);
    assert.deepEqual(await evaluate(`${events}.filter(row=>['shelter-read-retry','shelter-read-backoff'].includes(row.type)).map(row=>row.data.timeoutMs)`),[12000,18000,24000]);
    await pulse(2000);
    await evaluate(`clock+=301000;sm.view.state.lastSettledAt=clock;renderExp()`);
    await pulse();await drive(`location.pathname==='/shelter'&&typeof heldReads[3]?.release==='function'`,'expire slow window');
    await pulse(13000);await until(()=>evaluate('heldReads[3].signal.aborted'),'normal deadline after expiry');
    const late=await evaluate(`${events}.filter(row=>row.type==='shelter-visit-late').at(-1)?.data`);
    assert.ok(late?.lateMs>200000,JSON.stringify(await evaluate(`[clock,${state}.nextAt,${events}.slice(-10).map(row=>[row.at,row.type,row.detail])]`)));
    assert.deepEqual(await evaluate('sm.calls'),[]);
  });
  await t.test('避难所慢读：连续三次超时后下一轮只探测一次，恢复后正常领取',async()=>{
    await setupShelter(quiet+holdBody('/api/shelter',4));await held();
    for(const [index,limit] of [12000,18000,24000].entries()){
      await drive(`typeof heldReads[${index}]?.release==='function'`,'initial timeout '+index);
      await pulse(limit+1000);
    }
    await drive(returned,'first timeout backoff');
    assert.equal(await evaluate('sm.reads'),3);
    const advance=async()=>{
      await evaluate(`clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock;renderExp()`);await pulse();
    };
    await advance();await drive(`typeof heldReads[3]?.release==='function'`,'fourth read');
    assert.equal(await evaluate('heldReads[3].path'),'/shelter',JSON.stringify(await evaluate('heldReads.map(({path,at})=>[path,at])')));
    await pulse(25000);await drive(returned,'single timeout yields',10);
    assert.equal(await evaluate('sm.reads'),4);assert.deepEqual(await evaluate('sm.calls'),[]);
    const backoff=await evaluate(`${events}.filter(row=>row.type==='shelter-read-backoff').at(-1)?.data`);
    assert.equal(backoff.attempt,1);assert.equal(backoff.consecutiveTimeouts,4);assert.equal(backoff.probe,true);
    assert.ok(backoff.blocking.readWaitMs>=78000);
    assert.ok(await evaluate(`${state}.nextAt>clock+45000`));
    await evaluate('for(const read of heldReads)read.release();');await pulse();
    assert.deepEqual(await evaluate('sm.calls'),[]);
    await advance();await drive(`${returned}&&sm.calls.length>0`,'fresh read resets timeout streak');
    assert.deepEqual(await evaluate('sm.calls.map(action=>action.type)'),['collect_all']);
    const recovery=await evaluate(`${events}.filter(row=>row.type==='shelter-block-recovered'&&row.data.kind==='read').at(-1)?.data`);
    assert.equal(recovery.failures,4);assert.equal(recovery.readWaitMs,backoff.blocking.readWaitMs);
  });
  for(const elapsed of [9000,13000])await t.test(`避难所慢读：${elapsed===9000?'初次读取中':'初次读取退避'}让到期农场先执行，迟到响应不提交`,async()=>{
    await setupShelter(quiet+`const farmLink=document.createElement('a');farmLink.href='/farm';farmLink.textContent='农场';
      farmLink.onclick=event=>{event.preventDefault();navFarm('/farm');};document.body.prepend(farmLink);
      localStorage.setItem('arkengine:auto-farm:enabled:v1','true');
      localStorage.setItem('arkengine:auto-farm:schedule:v1',JSON.stringify({nextAt:clock+9000,expeditionAt:clock+900000}));`+holdBody('/api/shelter',2));
    await held();await pulse(elapsed);await drive(`location.pathname==='/farm'`,'go to due farm before retry',7);
    if(elapsed===9000){
      const check=await evaluate(`${events}.filter(row=>row.type==='shelter-check').at(-1)`);
      assert.ok(check.data.visit.elapsedMs<12000,JSON.stringify(check.data.visit));
      assert.equal(check.data.visit.yieldTo,'/farm');
      assert.equal(await evaluate(`${events}.filter(row=>row.type==='shelter-read-retry').length`),0);
    }
    assert.deepEqual(await evaluate(`heldReads.map(row=>row.signal.aborted)`),[true]);
    await evaluate('heldReads[0].release()');await pulse();assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.equal(await evaluate(original),null);
  });
  await t.test('避难所慢读：远征归来前十五秒停止无原单的慢读，迟到结果不收取',async()=>{
    await setupShelter(quiet+`localStorage.setItem('arkengine:auto-farm:schedule:v1',JSON.stringify({nextAt:clock+900000,expeditionAt:clock+24000}));`+holdBody('/api/shelter'));
    await held();await pulse(9000);
    await drive(`location.pathname==='/activities/expedition'`,'return for expedition',9);
    const check=await evaluate(`${events}.filter(row=>row.type==='shelter-check').at(-1)`);
    assert.equal(check.data.visit.yieldTo,'/activities/expedition',JSON.stringify([check.detail,check.data.visit]));
    assert.equal(check.data.visit.waitMs,15000);
    assert.equal(await evaluate('heldReads[0].signal.aborted'),true);
    await evaluate('heldReads[0].release();');await pulse();
    assert.deepEqual(await evaluate('sm.calls'),[]);assert.equal(await evaluate(original),null);
  });
  await t.test('避难所慢读：已发送的领取核对不被到期农场打断',async()=>{
    await setupShelter(quiet+`
      localStorage.setItem('arkengine:auto-farm:enabled:v1','true');
      localStorage.setItem('arkengine:auto-farm:schedule:v1',JSON.stringify({nextAt:clock+8000,expeditionAt:clock+900000}));
      const send=window.fetch;window.fetch=(url,options)=>{
        if(url==='/api/shelter'&&sm.calls.length&&options?.method!=='POST'&&!sm.releaseClaim){
          return new Promise(resolve=>{sm.claimSignal=options.signal;sm.releaseClaim=()=>resolve(send(url,options));});
        }
        return send(url,options);
      };`);
    await drive(`typeof sm.releaseClaim==='function'`,'claim verification held');await pulse(9000);
    assert.equal(await evaluate('location.pathname'),'/shelter');assert.equal(await evaluate('sm.claimSignal.aborted'),false);
    assert.equal(await evaluate(`${original}?.kind`),'collect');
    await evaluate('sm.releaseClaim()');await drive(`${original}===null`,'claim reconciled after slow read');
    assert.deepEqual(await evaluate('sm.calls.map(action=>action.type)'),['collect_all']);
  });
  await t.test('避难所慢读：响应头耗时十秒，正文再等三秒仍由同一读取完成',async()=>{
    await setupShelter(quiet+holdBody('/api/shelter')+`
      const send=window.fetch;window.fetch=(url,options)=>{
        const response=send(url,options);
        if(url==='/api/shelter'&&!window.releaseHeaders)return new Promise(resolve=>{window.releaseHeaders=()=>resolve(response);});
        return response;};`);
    await until(()=>evaluate('typeof releaseHeaders==="function"'),'waiting for delayed headers');
    await pulse(10000);await evaluate('releaseHeaders()');await held();await pulse(3000);
    assert.equal(await evaluate('heldReads[0].signal.aborted'),false);
    await evaluate('heldReads[0].release()');await drive(returned,'single read with late body');
    assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['collect_all']);
    assert.equal(await evaluate(`${events}.filter(event=>event.type==='shelter-read-retry').length`),0);
  });
  await t.test('长间隔恢复：同一文档挂起超过半小时，旧收取倒计时作废，重查后仅收一次',async()=>{
    await setupShelter(quiet);
    await drive(`${panel}.getElementById('status').textContent.includes('秒后收取避难所')`,'collection queued before long gap');
    const before=await evaluate('sm.reads');
    await pulse(37*60000);
    assert.equal(await evaluate('sm.calls.length'),0);
    await drive(`${events}.some(e=>e.type==='scheduler-resumed'&&e.data.hadQueue&&e.data.gapMs>=37*60000)`,'long gap invalidated queue');
    await drive('sm.reads>'+before,'fresh read after long gap',110);
    await drive("sm.calls.some(c=>c.type==='collect_all')",'resume after fresh visit',110);
    assert.equal(await evaluate("sm.calls.filter(c=>c.type==='collect_all').length"),1);
  });
  for(const repeated of [false,true])await t.test((repeated?'1.20.49 反复响应头超时跨刷新 · ':'')+'防守巡检：慢读记录跨刷新时八秒内的进场主读接手',async()=>{
    await setupFeatures(scene({defense:true},`
      const vault=sm.view.vaultNo;
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({vaultNo:vault,nextAt:clock+7500,note:'慢读后复查'}));
      sessionStorage.setItem('arkengine:auto-shelter:blocks:v1',JSON.stringify({vault,at:clock,total:0,rows:[],
        ${repeated?'headerTimeoutAt:clock-10000,headerSlowUntil:clock+900000':'speed:{windowMs:18000,until:clock+300000,fast:0}'}}));
      localStorage.setItem('arkengine:auto-stock:config:v1',JSON.stringify({trade:false,predict:false}));
      sm.readPaths=[];const send=window.fetch;window.fetch=(url,options)=>{
        if(url==='/api/shelter'&&options?.method!=='POST')sm.readPaths.push(location.pathname);
        return send(url,options);};`));
    await pulse(1500);assert.deepEqual(await evaluate('sm.readPaths'),[]);
    await pulse(6000);await drive('sm.readPaths.length>0','slow shelter main read');
    assert.equal(await evaluate('sm.readPaths[0]'),'/shelter');
  });
  await t.test('防守巡检：五秒内有主复查时先等进场，主读接手不重复巡检',async()=>{
    await setupFeatures(scene({defense:true},`
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:clock+4000,note:'即将复查'}));
      localStorage.setItem('arkengine:auto-stock:config:v1',JSON.stringify({trade:false,predict:false}));
      sm.readPaths=[];const send=window.fetch;window.fetch=(url,options)=>{
        if(url==='/api/shelter'&&options?.method!=='POST')sm.readPaths.push(location.pathname);
        return send(url,options);};`));
    await pulse(1000);assert.deepEqual(await evaluate('sm.readPaths'),[]);
    await pulse(3000);await drive('sm.readPaths.length>0','shelter main read');
    assert.equal(await evaluate('sm.readPaths[0]'),'/shelter');
  });
  await t.test('避难所慢读：刚核对过无事件的快照，返回远征不立即重复巡检',async()=>{
    await setupShelter(scene({defense:true},`for(const room of s.rooms)room.stored=0;sm.patrol=0;
      const send=window.fetch;window.fetch=(url,options)=>{if(url==='/api/shelter'&&${state}?.nextAt>clock)sm.patrol++;return send(url,options);};`));
    await drive(returned,'quiet shelter exit');await pulse(2000);
    assert.equal(await evaluate('sm.patrol'),0);await pulse(30000);
    await until(()=>evaluate('sm.patrol===1'),'defense patrol still runs on time');
  });
  await t.test('农场暂停诊断：人工暂停与异常分开记录，检查预约不掩盖原因',async()=>{
    const saved=`JSON.parse(localStorage.getItem('arkengine:auto-farm:schedule:v1'))`;
    await setupFarm('addRuns(6);','/farm');
    await evaluate(`${panel}.getElementById('farm-toggle').click()`);await pulse();
    assert.equal(await evaluate(`${saved}?.pause?.kind`),'manual');
    await evaluate(`${panel}.getElementById('farm-toggle').click()`);await pulse();
    assert.equal(await evaluate(`${saved}.pause`),undefined);
    await setupFarm(`addRuns(6);document.body.insertAdjacentHTML('beforeend','<div role="alert" class="text-destructive">作物异常</div>')`,'/farm');
    await drive(`${saved}?.pause?.kind==='error'`,'farm stops on a warning',5);
    await evaluate(`${panel}.getElementById('farm-check').click()`);await pulse();
    await drive(`${panel}.getElementById('farm-status').textContent.includes('异常暂停')`,'show the failure in the farm panel',5);
    assert.match(await evaluate(`${panel}.getElementById('farm-status').textContent`),/异常暂停.*作物异常/);
    assert.equal(await evaluate(`localStorage.getItem('arkengine:auto-farm:enabled:v1')`),'false');
  });
  await t.test('避难所读取恢复：首个正文超时，重读耗时 14 秒仍可完成，迟到旧读不生效',async()=>{
    await setupShelter(quiet+holdBody('/api/shelter',2));await held();
    await pulse(13000);await until(()=>evaluate('heldReads[0].signal.aborted'),'abort the first body');
    await pulse(6000);await until(()=>evaluate(`typeof heldReads[1]?.release==='function'`),'second read');
    await pulse(14000);
    assert.equal(await evaluate('heldReads[1].signal.aborted'),false);
    assert.equal(await evaluate('sm.calls.length'),0);
    await evaluate(`heldReads[1].release();`);await drive(returned,'recover on a slower read');
    await evaluate(`heldReads[0].release();`);await pulse();
    assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['collect_all']);
    assert.equal(await evaluate(original),null);
  });
  await t.test('避难所读取恢复：首次响应正文截断，在本轮重读后只领取一次',async()=>{
    await setupShelter(quiet+`const send=window.fetch;let first=true;window.fetch=(url,options)=>{
      if(first&&url==='/api/shelter'){first=false;return Promise.resolve(new Response('{'));}
      return send(url,options);};`);
    await drive(returned,'retry incomplete JSON',60);
    assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['collect_all']);
    assert.equal(await evaluate(`${events}.filter(e=>e.type==='shelter-read-retry'&&e.data.phase==='body'&&e.data.error==='SyntaxError').length`),1);
  });
  await t.test('避难所读取恢复：上轮三次失败不耗掉下一轮的重读机会',async()=>{
    await setupShelter(quiet+`const send=window.fetch;sm.mainReads=0;window.fetch=(url,options)=>{
      if(url==='/api/shelter')sm.httpStatus=location.pathname==='/shelter'&&++sm.mainReads<=4?503:200;
      return send(url,options);};`);
    await drive(returned,'first three reads failed',65);
    assert.equal(await evaluate('sm.reads'),3);assert.deepEqual(await evaluate('sm.calls'),[]);
    await evaluate(`clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock;`);await pulse();
    await drive(`${returned}&&sm.mainReads>3`,'first read of next visit failed',70);
    assert.deepEqual(await evaluate(`${events}.filter(e=>e.type==='shelter-read-retry').map(e=>e.data.attempt)`),[1,2,1]);
    assert.equal(await evaluate(`${events}.filter(e=>e.type==='shelter-read-recovered').at(-1)?.data.failures`),1);
    const recovery=await evaluate(`${events}.filter(event=>event.type==='shelter-block-recovered'&&event.data.kind==='read').at(-1)?.data`);
    assert.equal(recovery?.failures,4);assert.ok(recovery.blockedMs>=60000);assert.equal(recovery.reason,'snapshot-ready');
    assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['collect_all']);
    assert.equal(await evaluate(original),null);
  });
  await t.test('避难所读取恢复：发送后连续读档失败保留原单并让出调度，新快照到达才结算',async()=>{
    await setupShelter(quiet+`const send=window.fetch;sm.broken=true;window.fetch=(url,options)=>{
      if(url==='/api/shelter')sm.httpStatus=sm.broken&&sm.calls.length?503:200;
      return send(url,options);};`);
    await drive(`!!${original}?.result?.responseFinishedAt`,'sent and returned');
    const order=await evaluate(original);
    await drive(returned,'give way to other appointments',70);
    assert.deepEqual(await evaluate(original),order);
    assert.equal(await evaluate(`${state}.pendingReadOnly===${original}.id`),true);
    assert.match(await evaluate(`${state}.note`),/核对原单，不重发/);
    assert.equal(await evaluate(`${events}.filter(e=>e.type==='shelter-confirmed').length`),0);
    await evaluate(`sm.broken=false;clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock;`);await pulse();
    await drive(`${returned}&&${original}===null`,'reconcile after new snapshot',75);
    assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['collect_all']);
    assert.equal(await evaluate(`${events}.filter(e=>e.type==='shelter-confirmed'&&e.data.kind==='collect').length`),1);
  });
  await t.test('读取生命周期：农场挂起读取按原退避恢复，不阻塞种植',async()=>{
    await setupFarm('addRuns(6);'+holdBody('/api/farm'),'/farm');await drive(`typeof heldReads[0]?.release==='function'`,'farm body held');
    await pulse(16000);await until(()=>evaluate('heldReads[0].signal.aborted'),'farm read times out at the next check',1500);
    await pulse(6000);await until(()=>evaluate('fm.reads>=2'),'farm timeout must release its loading slot',1500);
    await drive(`fm.calls.some(c=>c.type==='plant')`,'farm plants after replacement read');
    const count=await evaluate('fm.calls.filter(c=>c.type===\'plant\').length');await evaluate('heldReads[0].release();');await pulse();
    assert.equal(await evaluate('fm.calls.filter(c=>c.type===\'plant\').length'),count);
  });
  await t.test('读取生命周期：防守巡检超时后按退避重新检查，旧响应不抢页面',async()=>{
    await setupFeatures(scene({defense:true},`localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:clock+900000,note:'later'}));
      localStorage.setItem('arkengine:auto-stock:config:v1',JSON.stringify({trade:false,predict:false}));`)+holdBody('/api/shelter'));
    await held();await pulse(13000);
    await drive(`${events}.some(event=>event.type==='shelter-watch-read-wait')`,'patrol enters read-only backoff');
    const wait=await evaluate(`${events}.find(event=>event.type==='shelter-watch-read-wait')`);
    assert.equal(wait.data.cancelReason,'deadline');assert.equal(wait.data.nextAt-wait.at,60000);
    await pulse(await evaluate(`${wait.data.nextAt}-clock-1`));assert.equal(await evaluate('sm.reads'),1);
    await pulse(1);await drive('sm.reads>=2','patrol releases the aborted reader and retries',6);
    await evaluate('heldReads[0].release();');await pulse();assert.equal(await evaluate('location.pathname'),'/activities/expedition');
  });
  await t.test('防守巡检：慢响应后按18秒窗口复查，旧读取不能延长新窗口',async()=>{
    await setupFeatures(scene({defense:true},`localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:clock+900000,note:'later'}));
      localStorage.setItem('arkengine:auto-stock:config:v1',JSON.stringify({trade:false,predict:false}));`)+holdBody('/api/shelter',2));
    await held();await pulse(13000);
    const failures=`${events}.filter(event=>event.type==='shelter-watch-read-wait')`;
    await drive(`${failures}.length===1`,'patrol backs off');
    await pulse(await evaluate(`${failures}[0].data.nextAt-clock`));
    await until(()=>evaluate("typeof heldReads[1]?.release==='function'"),'second read started');
    await evaluate('heldReads[0].release();');await pulse(13000);
    assert.equal(await evaluate('heldReads[1].signal.aborted'),false);
    await pulse(5100);await drive(`${failures}.length===2`,'slow patrol stays bounded');
    assert.deepEqual(await evaluate(`${failures}.map(event=>event.data.timeoutMs)`),[12000,18000]);
    assert.equal(await evaluate('sm.calls.length'),0);
  });
  for(const type of ['互助','商队'])await t.test('读取生命周期：'+type+'挂起不会占满避难所访问时间，原单不伪造',async()=>{
    const social=type==='互助';
    await setupShelter(scene(social?{help:true}:{dailyGoals:true,caravanDaily:true},social?`s.resources.scrap=100;sm.neighbors=${JSON.stringify(neighbors)};`:caravan)+
      holdBody(social?'/api/shelter/social/leaderboard':'/api/shelter/caravan'));
    await drive(`typeof heldReads[0]?.release==='function'`,type+' started');const at=await evaluate('clock');
    await pulse(13000);await drive(`location.pathname==='/activities/expedition'`,type+' yields after read timeout',30);
    assert.ok(await evaluate(`clock-${at}<50000`));assert.equal(await evaluate(`sm.calls.filter(c=>c.type==='${social?'help':'caravan'}').length`),0);
    assert.equal(await evaluate(`${state}?.${social?'social':'caravan'}?.pending??null`),null);
    await evaluate('heldReads[0].release();');await pulse();assert.equal(await evaluate('location.pathname'),'/activities/expedition');
  });
  await t.test('读取生命周期：旧商队请求跨访问未返回，新访问仍能完成交付',async()=>{
    await setupShelter(scene({dailyGoals:true,caravanDaily:true},caravan)+holdBody('/api/shelter/caravan'));
    await drive(`typeof heldReads[0]?.release==='function'`,'caravan old read held');
    await evaluate(`history.pushState({},'','/activities/expedition');renderExp();`);await pulse();
    await until(()=>evaluate('heldReads[0].signal.aborted'),'leaving shelter cancels old read');
    await evaluate(`history.pushState({},'','/shelter');renderShelter();`);await pulse();
    await drive(`sm.calls.some(c=>c.type==='caravan')`,'new visit delivers despite old body',35);
    await evaluate('heldReads[0].release();');await drive(`location.pathname==='/activities/expedition'`,'caravan settles once');
    assert.equal(await evaluate(`sm.calls.filter(c=>c.type==='caravan').length`),1);assert.equal(await evaluate(`${state}.caravan.pending`),null);
  });
  for(const type of ['避难所','农场','互助','商队','巡检'])await t.test('读取生命周期暂停：'+type+'挂起时暂停，迟到结果不恢复操作',async()=>{
    if(type==='农场')await setupFarm('addRuns(6);'+holdBody('/api/farm'),'/farm');
    else if(type==='巡检')await setupFeatures(scene({defense:true},`localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:clock+900000,note:'later'}));
      localStorage.setItem('arkengine:auto-stock:config:v1',JSON.stringify({trade:false,predict:false}));`)+holdBody('/api/shelter'));
    else await setupShelter(type==='避难所'?quiet+holdBody('/api/shelter'):
      scene(type==='互助'?{help:true}:{dailyGoals:true,caravanDaily:true},type==='互助'?`s.resources.scrap=100;sm.neighbors=${JSON.stringify(neighbors)};`:caravan)+
      holdBody(type==='互助'?'/api/shelter/social/leaderboard':'/api/shelter/caravan'));
    await drive(`typeof heldReads[0]?.release==='function'`,type+' pending before pause');
    await evaluate(`${panel}.getElementById('toggle').click();`);await pulse();
    assert.equal(await evaluate('heldReads[0].signal.aborted'),true);
    const before=await evaluate(`JSON.stringify({s:window.sm?.calls,f:fm.calls,k:window.km?.calls})`);
    await evaluate('heldReads[0].release();');await pulse(40000);
    assert.equal(await evaluate(`JSON.stringify({s:window.sm?.calls,f:fm.calls,k:window.km?.calls})`),before);
    assert.equal(await evaluate(`localStorage.getItem('arkengine:auto-expedition:enabled:v1')`),'false');
  });
  await t.test('读取生命周期：互助资格读取挂起只跳过未核对目标，不假记奖励',async()=>{
    await setupShelter(scene({help:true},`s.resources.scrap=100;sm.neighbors=${JSON.stringify(neighbors)};`)+holdBody('/api/shelter/social/visit'));
    await drive(`typeof heldReads[0]?.release==='function'`,'neighbor eligibility held');await pulse(13000);
    await drive(`location.pathname==='/activities/expedition'`,'eligibility failure yields',35);
    assert.equal(await evaluate(`sm.calls.filter(c=>c.type==='help').length`),0);
    assert.equal(await evaluate(`${state}.social??null`),null,'资格未核对且未提交时不应生成互助账本');
    await evaluate('heldReads[0].release();');await pulse();assert.equal(await evaluate(`sm.calls.filter(c=>c.type==='help').length`),0);
    assert.equal(await evaluate(`${state}.social??null`),null,'迟到资格不能伪造已提交或已领奖记录');
  });
  await t.test('读取生命周期连续：股市与避难所分别挂起恢复，资源增长中完成两项预约且刷新不重发',async()=>{
    await setupFeatures(`localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:clock-1000,note:'due shelter'}));
      window.delayedBodies={};const chainRead=window.fetch;
      window.fetch=(url,options)=>{
        if(url==='/api/shelter')sm.view.state.resources.scrap++;
        const response=chainRead(url,options);
        if(['/api/stock','/api/shelter'].includes(url)&&options?.method!=='POST'&&!delayedBodies[url]){
          const held=delayedBodies[url]={signal:options.signal};
          return response.then(r=>{const json=r.json.bind(r);r.json=()=>json().then(data=>new Promise(resolve=>held.release=()=>resolve(data)));return r;});
        }return response;
      };`);
    await drive(`km.calls.length===1&&sm.calls.some(c=>c.type==='collect_all')&&location.pathname==='/activities/expedition'`,
      'both failed reads recover and both scheduled features finish',180);
    assert.deepEqual(await evaluate('km.calls.map(c=>c.action)'),['sell']);
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('arkengine:auto-stock:ledger:v1')).entries[0].proceeds`),117);
    assert.equal(await evaluate(`sm.calls.filter(c=>c.type==='collect_all').length`),1);
    assert.equal(await evaluate(`Object.values(delayedBodies).every(r=>r.signal.aborted)`),true);
    const stock=await evaluate(`localStorage.getItem('arkengine:auto-stock:ledger:v1')`);
    await evaluate(`Object.values(delayedBodies).forEach(r=>r.release());`);await pulse();
    assert.equal(await evaluate(`localStorage.getItem('arkengine:auto-stock:ledger:v1')`),stock);
    await reloadFeatures();for(let i=0;i<10;i++)await pulse();
    assert.equal(await evaluate('km.calls.length'),1);assert.equal(await evaluate(`sm.calls.filter(c=>c.type==='collect_all').length`),1);
  });
}
