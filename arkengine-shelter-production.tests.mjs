import assert from 'node:assert/strict';
import {fullShift,partialShift,supplyRowsView,greenhouseFloor,gearPartsView,towerUpgradeView,warmReactorView,worldProductionFloorView,worldRefitView,worldLayoutView,hotSmelterView} from './arkengine-shelter-campaign.fixture.mjs';
import {fullRosterAllocationView,worldFurnaceView,worldGrowthView,mixedRushView,worldRushView,worldSurplusView,worldLevelStorageView,worldLifeView,worldExpansionView,worldAcademyView,worldEconomyView,worldTransferView,worldTransferPoolView,worldSwapView,worldSwapPoolView,worldSwapStandbyView,industryView,researchView,syncWorldLevel} from './arkengine-shelter-campaign.fixture.mjs';
import {allocationSupplyScene} from './arkengine-shelter-allocation-supply.fixture.mjs';
import {recordedAllocation} from './arkengine-shelter.fixture.mjs';

export async function shelterProductionTests({t,setupShelter,reloadShelter,evaluate,pulse,drive,until}) {
  const panel = `document.getElementById('ark-auto-expedition').shadowRoot`;
  const state = `JSON.parse(localStorage.getItem('arkengine:auto-shelter:schedule:v1'))`;
  const pending = `JSON.parse(localStorage.getItem('arkengine:auto-shelter:pending:v1'))`;
  const moves = `sm.calls.filter(c=>c.type==='assign')`;
  const equips = `sm.calls.filter(c=>c.type==='equip')`;
  const done = `location.pathname==='/activities/expedition' && ${state}?.nextAt>clock`;
  const waiting = `${done}&&localStorage.getItem('arkengine:auto-shelter:enabled:v1')==='true'&&${pending}!==null&&${state}.pendingReadOnly===${pending}.id`;
  const industry=`Object.assign(sm.view.state.rooms[0],{type:'smelter',width:5,floor:14,col:1});
    sm.view.state.resources.parts=26;sm.view.state.resources.scrap=37907;
    localStorage.setItem('arkengine:auto-shelter:construction:v1',JSON.stringify({build:true,upgrade:true,dig:true,worldGrowth:false,worldStaff:false,worldClaims:false,
      scrapReserve:200,partsReserve:5,scrapLimit:50000,partsLimit:100}));`;
  const worldToggles=`['growth','staff','claims','production'].map(name=>${panel}.getElementById('shelter-world-'+name).checked)`;
  const paused=`localStorage.setItem('arkengine:auto-expedition:enabled:v1','false');`;
  const oldBudget={build:false,upgrade:false,dig:false,scrapReserve:300,partsReserve:50,scrapLimit:0,partsLimit:0};
  const budgetKey='arkengine:auto-shelter:construction:v1';
  await t.test('1.20.50 现有极速发展旧配置自动启用保供和按需休眠，显式关闭跨刷新保留',async()=>{
    const config={...oldBudget,budgetMode:'stock',growthMode:'rush',build:true,upgrade:true,dig:true,
      worldGrowth:true,worldLife:true,worldClaims:true,worldStaff:true,worldProduction:true,protectedFloors:[2,9]};
    const controls=`['peak-production','rush-sleep','furnace-cycle'].map(k=>${panel}.getElementById('shelter-'+k))`;
    await setupShelter(paused+`localStorage.setItem('${budgetKey}',JSON.stringify(${JSON.stringify(config)}));`);
    assert.deepEqual(await evaluate(controls+'.map(c=>c.checked)'),[true,true,true]);
    await evaluate(`for(const c of ${controls})c.checked=false;${panel}.getElementById('shelter-development-save').click();`);
    await reloadShelter();
    assert.deepEqual(await evaluate(controls+'.map(c=>c.checked)'),[false,false,false]);
    const saved=await evaluate(`JSON.parse(localStorage.getItem('${budgetKey}'))`);
    assert.deepEqual(saved.protectedFloors,config.protectedFloors);
    assert.equal(saved.scrapReserve,config.scrapReserve);
  });
  await t.test('1.20.49 峰中开关从旧预算迁移默认关闭，可独立保存、撤销并刷新',async()=>{
    const peak=`${panel}.getElementById('shelter-peak-production')`,save=`${panel}.getElementById('shelter-development-save')`;
    await setupShelter(paused+`localStorage.setItem('${budgetKey}',JSON.stringify(${JSON.stringify(oldBudget)}));`);
    assert.equal(await evaluate(`${peak}.checked`),false);
    for(const value of [true,false]){
      await evaluate(`${peak}.checked=${value};${save}.click()`);
      await reloadShelter();
      const saved=await evaluate(`JSON.parse(localStorage.getItem('${budgetKey}'))`);
      assert.equal(!!saved.peakProduction,value);
      assert.equal(await evaluate(`${peak}.checked`),value);
      for(const key of Object.keys(oldBudget))assert.equal(saved[key],oldBudget[key],key);
      assert.equal(await evaluate(`${panel}.getElementById('shelter-rush-sleep').checked`),false);
    }
  });
  for(const legacy of [false,true])await t.test(`大世界默认：${legacy?'旧版预算':'无建设配置'}含工坊四项开启，关掉刷新及应用推荐后不复开`,async()=>{
    await setupShelter(paused+(legacy?`localStorage.setItem('${budgetKey}',JSON.stringify(${JSON.stringify(oldBudget)}));`:''));
    assert.deepEqual(await evaluate(worldToggles),[true,true,true,true]);
    await evaluate(`for(const name of ['growth','staff','claims','production'])${panel}.getElementById('shelter-world-'+name).checked=false;
      ${panel}.getElementById('shelter-development-save').click()`);
    await reloadShelter();assert.deepEqual(await evaluate(worldToggles),[false,false,false,false]);
    await evaluate(`${panel}.getElementById('shelter-preset').click()`);
    await reloadShelter();assert.deepEqual(await evaluate(worldToggles),[false,false,false,false]);
    if(legacy)assert.deepEqual(await evaluate(`JSON.parse(localStorage.getItem('${budgetKey}'))`),
      {...oldBudget,budgetMode:'daily',worldGrowth:false,worldStaff:false,worldClaims:false,worldLife:true,worldProduction:false});
    await evaluate(`${panel}.getElementById('shelter-complete').click()`);await reloadShelter();
    assert.deepEqual(await evaluate(worldToggles),[true,true,false,false]);
    assert.equal(await evaluate(`localStorage.getItem('arkengine:auto-expedition:enabled:v1')`),'false');
    assert.deepEqual(await evaluate('sm.calls'),[]);
  });
  await t.test('大世界默认：旧配置只有受限领取时补全缺失项，建造升级下挖继续关闭',async()=>{
    await setupShelter(paused+`localStorage.setItem('${budgetKey}',JSON.stringify(${JSON.stringify({...oldBudget,worldClaims:true})}));`);
    assert.deepEqual(await evaluate(worldToggles),[true,true,true,true]);
    assert.deepEqual(await evaluate(`['build','upgrade','dig'].map(id=>${panel}.getElementById('shelter-'+id).checked)`),[false,false,false]);
  });
  await t.test('大世界避难所：新建筑能读档，展示热量和预留而不动资源、岗位和开关',async()=>{
    await setupShelter(industry);await drive(done,'world industry preview');
    const report=await evaluate(`${panel}.getElementById('shelter-world').textContent`);
    assert.match(report,/14层 15\/8/);assert.match(report,/缺 99.*3596 废料/);
    assert.match(report,/仅分析/);assert.match(report,/日缺/);
    assert.match(await evaluate(`${state}.note`),/仅分析/);
    assert.equal(await evaluate(`localStorage.getItem('arkengine:auto-shelter:enabled:v1')`),'true');
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('arkengine:auto-shelter:construction:v1')).dig`),true);
    assert.equal(await evaluate('sm.calls.length'),0);
  });
  await t.test('大世界避难所：未确认原单只读留档，不重发也不另起操作',async()=>{
    await setupShelter(industry+`localStorage.setItem('arkengine:auto-shelter:pending:v1',JSON.stringify({id:'old',kind:'equip',targets:[1,101],at:clock-60000,vaultNo:77,
      before:{collected:0,day:'2026-10-10',month:'2026-10',outfit:null}}));`);
    await drive(waiting,'world pending preserved');
    await evaluate(`${panel}.getElementById('shelter-world-details').open=true`);
    await drive(`${panel}.getElementById('shelter-world-plan').textContent.includes('原操作仍待核对')`,'pending plan held');
    await evaluate(`${panel}.getElementById('shelter-layout-details').open=true`);
    await drive(`${panel}.getElementById('shelter-layout-plan').textContent.includes('原操作仍待核对')`,'pending layout held');
    assert.equal(await evaluate(`${pending}.id`),'old');assert.equal(await evaluate('sm.calls.length'),0);
  });
  await t.test('大世界避难所：确认旧请求后不启动下一个动作，事件只提醒',async()=>{
    await setupShelter(industry+`sm.view.state.rooms[0].incident={kind:'fire'};sm.view.state.residents[0].outfitId=101;
      localStorage.setItem('arkengine:auto-shelter:pending:v1',JSON.stringify({id:'old',kind:'equip',targets:[1,101],at:clock-60000,vaultNo:77,
      before:{collected:0,day:'2026-10-10',month:'2026-10',outfit:null}}));`);
    await drive(done,'world pending reconciled');assert.equal(await evaluate(pending),null);
    assert.equal(await evaluate('sm.calls.length'),0);
    assert.match(await evaluate(`${panel}.getElementById('shelter-world').textContent`),/1 个房间事件/);
  });
  const limited=industry+`sm.tutorial=false;sm.dailyIncomplete=true;sm.achievementIncomplete=true;
    sm.view.state.resources.scrap=500;sm.view.state.depth=7;sm.view.state.digging=null;
    const settings='arkengine:auto-shelter:construction:v1';
    localStorage.setItem(settings,JSON.stringify({...JSON.parse(localStorage.getItem(settings)),worldClaims:true,steelTarget:2}));`;
  const events=`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events`;
  const growthConfig={worldGrowth:true,worldStaff:true,build:true,upgrade:true,dig:true,budgetMode:'stock',
    scrapLimit:0,partsLimit:0,scrapReserve:100,partsReserve:0,steelTarget:10};
  const growth=(changes={},view=worldGrowthView())=>`sm.view=${JSON.stringify(view)};clock=sm.view.serverTime;
    sm.tutorial=false;sm.dailyIncomplete=true;sm.achievementIncomplete=true;sm.ui20261121=true;
    localStorage.setItem('arkengine:auto-shelter:staff:v1','production');localStorage.setItem('arkengine:auto-shelter:level-target:v1','auto');
    localStorage.setItem('arkengine:auto-shelter:construction:v1',JSON.stringify(${JSON.stringify({...growthConfig,...changes})}));`;
  const growthText=`${panel}.getElementById('shelter-growth').textContent`;
  const reloadGrowth=async(elapsed=0)=>{
    const expedition=await evaluate(`history.replaceState({},'','/shelter'+sm.fixtureSearch);renderShelter();
      ({runs:model.runs,burst:model.burst,nextId:model.nextId})`);
    await reloadShelter(elapsed);
    await evaluate(`Object.assign(model,${JSON.stringify(expedition)});`);
  };
  const furnaceRescue=(defense,kind)=>growth()+`sm.endRescue=true;
    sm.view.state.rooms.find(room=>room.id===2001).incident={kind:'${kind}',hp:10,maxHp:10};
    localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify({explore:false,quests:false,training:false,medical:false,
      radio:false,combatGear:false,defense:${defense},tier:0,hours:6,stimpaks:2,reserve:2,chance:70,attempts:1,trainTarget:6}));`;
  const incidentStock=(present,claims=true)=>furnaceRescue(true,'leak')+`sm.fixtureSearch=location.search;sm.endRescue=false;
    const stock=sm.view.state;stock.resources.scrap=500;stock.rooms.find(room=>room.id===4).stored=189;
    const furnace=stock.rooms.find(room=>room.id===2001);furnace.incident.startedAt=clock-30000;furnace.stored=8;
    for(const person of stock.residents.slice(0,${present}))person.roomId=2001;
    localStorage.setItem('${budgetKey}',JSON.stringify({...JSON.parse(localStorage.getItem('${budgetKey}')),worldClaims:${claims}}));`;
  await t.test('阻塞恢复：在场101人只收正常房间，不碰受灾房间或继续发展',async()=>{
    await setupShelter(incidentStock(101));await drive(done,'only independent collection');
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.roomId])'),[['collect',4]]);
    assert.equal(await evaluate('sm.view.state.rooms.find(room=>room.id===2001).stored'),8);
    assert.equal(await evaluate(pending),null);
    assert.match(await evaluate(`${state}.note`),/101/);
  });
  await t.test('阻塞恢复：收取点击时快照过期，撤销本页未发送准备，重读后只发送一次',async()=>{
    await setupShelter(incidentStock(101)+`document.addEventListener('click',event=>{
      if(!sm.delayedClick&&event.target.closest('[data-room="4"] button')){sm.delayedClick=true;clock+=2000;}
    },true);`);
    await drive(done,'refresh expired collection snapshot');
    assert.equal(await evaluate('sm.delayedClick'),true);
    assert.equal(await evaluate(`${events}.filter(event=>event.type==='shelter-collection-deferred').length`),1);
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.roomId])'),[['collect',4]]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('阻塞保护：在场100人优先救援，达标后才能逐房收取',async()=>{
    await setupShelter(incidentStock(100));await drive(done,'rescue first then collect');
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.roomId])'),[['rescue_incident',2001],['collect',4]]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('阻塞保护：重复救援按钮不能当成连续缺按钮或触发收取',async()=>{
    await setupShelter(incidentStock(2)+`const openRoom=openConstruction;window.openConstruction=(kind,target)=>{
      openRoom(kind,target);const rescue=[...document.querySelectorAll('[role="dialog"] button')].find(button=>button.textContent.includes('一键救援'));
      if(rescue)rescue.after(rescue.cloneNode(true));};`);
    await drive(done,'duplicate rescue controls');
    await evaluate(`clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock;`);await pulse();
    const missed=`${events}.filter(event=>event.type==='shelter-rescue-deferred')`;
    await drive(`${done}&&${missed}.length===2`,'repeat ambiguity');
    assert.ok(await evaluate(`${missed}.every(event=>!event.data.blocking&&event.data.buttons.filter(button=>button.text.includes('一键救援')).length===2)`));
    assert.deepEqual(await evaluate('sm.calls'),[]);
  });
  await t.test('阻塞保护：救援达标不覆盖未知收取，普通汇总保留等待及解除原因',async()=>{
    await setupShelter(incidentStock(101)+`localStorage.removeItem('arkengine:auto-shelter:diagnostics:v1');
      localStorage.setItem('arkengine:auto-shelter:pending:v1',JSON.stringify({id:'pending-stock',kind:'collect',targets:[4],at:clock-60000,vaultNo:77,
        before:{collected:stock.stats.collected,rooms:[{id:4,stored:189}],day:stock.daily.day,month:stock.season.month}}));`);
    await drive(waiting,'retain unconfirmed collection');
    assert.equal(await evaluate(`${pending}.id`),'pending-stock');assert.deepEqual(await evaluate('sm.calls'),[]);
    const summary=await evaluate(`${events}.filter(event=>event.type==='shelter-check').at(-1).data.blocking`);
    assert.equal(summary.active[0].kind,'pending');assert.equal(summary.active[0].failures,1);
    await evaluate(`clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock;sm.view.state.stats.collected+=189;
      sm.view.state.rooms.find(room=>room.id===4).stored=0;`);await pulse();
    await drive(`${done}&&${pending}===null`,'reconcile original collection');
    assert.ok(await evaluate(`${events}.some(event=>event.type==='shelter-block-recovered'&&event.data.reason==='order-confirmed'&&event.data.blockedMs===300000)`));
    assert.deepEqual(await evaluate('sm.calls'),[]);
  });
  for(const [label,extra,claims] of [['关闭领取','',false],['混合事件',`stock.rooms[0].incident={kind:'fire'};sm.hideRescue=true;`,true],
    ['停电',`stock.rooms.find(room=>room.id===4).unpowered=true;`,true],['满仓',`stock.resources.scrap=999999;`,true],
    ['排队升级',`stock.rooms.find(room=>room.id===4).upgradeQueuedAt=clock;`,true],
    ['重复收取按钮',`const render=renderShelter;window.renderShelter=()=>{render();const button=game.querySelector('[data-room="4"] button');if(button)button.after(button.cloneNode(true));};`,true],
    ['极寒高峰',`sm.view.env.disaster={type:'deep_freeze',prepEndsAt:clock-1000,peakEndsAt:clock+600000};`,true]])
    await t.test('阻塞保护：达到101人但'+label+'不放行收取',async()=>{
      await setupShelter(incidentStock(101,claims)+extra);await drive(done,'no unsafe collection');
      assert.deepEqual(await evaluate('sm.calls'),[]);
    });
  for(const label of ['调入','休息'])await t.test('救援同步：只见'+label+'时重开原房间，重新核对事件后只点一键救援',async()=>{
    await setupShelter(incidentStock(2,false)+`sm.endRescue=true;sm.roomOpens=0;sm.moved=0;
      const open=openConstruction;window.openConstruction=(kind,target)=>{
        sm.hideRescue=++sm.roomOpens===1;open(kind,target);
        const move=document.createElement('button');move.textContent='${label}';move.onclick=()=>sm.moved++;
        document.querySelector('[role="dialog"]').append(move);};`);
    await drive(done,'same room rechecked');
    assert.deepEqual(await evaluate('[sm.roomOpens,sm.moved,sm.calls.map(c=>c.type)]'),[2,0,['rescue_incident']]);
  });
  await t.test('阻塞恢复：连续缺按钮只退避该房间，正常收取，新事件立即重试救援',async()=>{
    await setupShelter(incidentStock(2)+`sm.hideRescue=true;`);await drive(done,'missing button');
    assert.deepEqual(await evaluate('sm.calls'),[]);
    await evaluate(`clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock;`);await pulse();
    await drive(`${done}&&${events}.filter(event=>event.type==='shelter-rescue-deferred').length===2`,'second miss');
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.roomId])'),[['collect',4]]);
    const wait=await evaluate(`${events}.filter(event=>event.type==='shelter-rescue-deferred').at(-1).data.blocking`);
    assert.equal(wait.failures,2);assert.ok(wait.blockedMs>=30000);assert.equal(wait.retryAt-wait.at,60000);
    await evaluate(`sm.hideRescue=false;sm.endRescue=true;sm.view.state.rooms.find(room=>room.id===2001).incident.startedAt=clock+1;`);
    await pulse(31000);await drive('sm.calls.length>=2','new incident invalidates cooldown');
    assert.equal(await evaluate('sm.calls[1].type'),'rescue_incident');
    assert.ok(await evaluate(`${events}.some(event=>event.type==='shelter-block-recovered'&&event.data.kind==='rescue'&&event.data.failures===2)`));
  });
  await t.test('阻塞恢复：缺按钮退避期间刷新不重开房间，期限到达后原生按钮恢复',async()=>{
    await setupShelter(incidentStock(2,false)+`sm.hideRescue=true;`);await drive(done,'first missing control');
    const retry=await evaluate(`${state}.nextAt`);
    await evaluate(`sm.hideRescue=false;sm.endRescue=true;history.replaceState({},'','/shelter'+sm.fixtureSearch);
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({...${state},nextAt:0}));`);
    await reloadShelter(-110000);await drive(done,'refresh during timeout');
    assert.equal(await evaluate(`${state}.nextAt`),retry);assert.deepEqual(await evaluate('sm.calls'),[]);
    await evaluate(`clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock;`);await pulse();
    await drive(`${events}.some(event=>event.type==='shelter-rescue-result')`,'button returns');
    assert.deepEqual(await evaluate('sm.calls.map(action=>action.type)'),['rescue_incident']);
    assert.ok(await evaluate(`${events}.some(event=>event.type==='shelter-block-recovered'&&event.data.reason==='button-ready')`));
  });
  const oldAssignment=(target,proof=true)=>growth()+`sm.fixtureSearch=location.search;
    const old={id:'legacy-move',kind:'assign',at:clock-200000,vaultNo:77,targets:[1,${target}],
      before:{room:3,serverTime:clock-201000,collected:0,day:'2026-10-10',month:'2026-10'},
      lifecycle:{version:1,page:'old-tab',phase:'request-bound',boundAt:clock-200000,requestKey:'legacy-test-123'},
      result:{status:200,outcome:'ok',responseFinishedAt:clock-199000}};
    if(!${proof})delete old.lifecycle;
    localStorage.setItem('arkengine:auto-shelter:pending:v1',JSON.stringify(old));
    localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({vaultNo:77,nextAt:clock+100000,
      pendingReadOnly:old.id,note:'大世界只读：保留未确认原单，五分钟后核对，不重发'}));`;
  await t.test('阻塞恢复：远征页接管旧五分钟调岗，仅核对实际岗位',async()=>{
    await setupShelter(oldAssignment(2001),'/activities/expedition');
    await drive(`${done}&&${pending}===null`,'early migration read',35);
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.equal(await evaluate(`${events}.filter(event=>event.type==='shelter-legacy-recheck').length`),1);
  });
  await t.test('阻塞恢复：旧单HTTP成功但岗位不符，只提前一次，不清单不重发',async()=>{
    await setupShelter(oldAssignment(4));await drive(waiting,'unconfirmed assignment');
    assert.ok(await evaluate('sm.reads>0'));assert.equal(await evaluate(`${pending}.id`),'legacy-move');
    const nextAt=await evaluate(`${state}.nextAt`);
    await reloadGrowth();await drive(waiting,'retain new appointment');
    assert.equal(await evaluate(`${state}.nextAt`),nextAt);assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.equal(await evaluate(`${events}.filter(event=>event.type==='shelter-legacy-recheck').length`),1);
  });
  await t.test('阻塞保护：缺少原请求绑定不提前接管旧预约',async()=>{
    await setupShelter(oldAssignment(2001,false));await drive(waiting,'unbound legacy order');
    assert.equal(await evaluate('sm.reads'),0);assert.deepEqual(await evaluate('sm.calls'),[]);
  });
  await t.test('1.20.49 双房救援首批误抽供给岗即停，刷新不再抽人',async()=>{
    await setupShelter(furnaceRescue(true,'leak')+`
      sm.fixtureSearch=location.search;sm.endRescue=false;
      const s=sm.view.state,other=s.rooms.find(r=>r.type==='scrap');
      other.incident={kind:'fire',hp:10,maxHp:10,startedAt:clock-1000};
      const essential=s.rooms.find(r=>r.type==='power'&&s.residents.some(p=>p.roomId===r.id));
      s.residents.sort((a,b)=>Number(b.roomId===essential.id)-Number(a.roomId===essential.id));`);
    await drive(done,'stop when native pulls a producer',100);
    assert.deepEqual(await evaluate('sm.calls.map(a=>a.type)'),['rescue_incident'],await evaluate(`${state}.note`));
    assert.match(await evaluate(`${state}.note`),/关键岗位已减员/);
    assert.equal(await evaluate(pending),null);
    const count=await evaluate('sm.calls.length');
    await reloadGrowth(31000);await drive(done,'preserve initial supply across reload',80);
    assert.equal(await evaluate('sm.calls.length'),count);
    assert.match(await evaluate(`${state}.note`),/关键岗位已减员/);
  });
  await t.test('大世界救灾：200人冶炼炉漏水先救援，核实回执后才恢复发展',async()=>{
    await setupShelter(furnaceRescue(true,'leak'));
    await drive(`${events}.some(event=>event.type==='shelter-rescue-result')`,'world furnace rescue verified',45);
    assert.equal(await evaluate('sm.view.state.residents.length'),200);
    assert.equal(await evaluate('sm.calls[0].type'),'rescue_incident');
    assert.equal(await evaluate('sm.calls[0].roomId'),2001);
    assert.equal(await evaluate('sm.view.state.rooms.find(room=>room.id===2001).incident'),null);
    await drive(done,'world development resumes',140);
    assert.equal(await evaluate(`sm.calls.filter(action=>action.type==='rescue_incident').length`),1);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界救灾：人工调岗跨刷新保留，事件结束后下一次救援不被永久拦截',async()=>{
    await setupShelter(furnaceRescue(true,'leak')+`sm.fixtureSearch=location.search;sm.endRescue=false;sm.rescueNoProgress=true;`);
    await drive(done,'world native batch has no progress',60);
    assert.deepEqual(await evaluate('sm.calls.map(call=>call.type)'),['rescue_incident']);
    await evaluate(`(async()=>{await shelterAct({type:'assign',residentId:1,roomId:null});clock=${state}.nextAt+60000;})()`);
    await reloadGrowth();await drive(done,'manual worker remains outside the leak',60);
    assert.equal(await evaluate('sm.view.state.residents[0].roomId'),null);
    assert.deepEqual(await evaluate(`${state}.campaign.defenseManual`),[1]);
    assert.deepEqual(await evaluate('sm.calls.map(call=>call.type)'),['rescue_incident','assign']);
    await evaluate(`sm.view.state.rooms.find(room=>room.id===2001).incident=null;sm.view.switches.frozen=true;clock=${state}.nextAt;`);
    await reloadGrowth();await drive(done,'observe end of world leak',60);
    assert.deepEqual(await evaluate(`${state}.campaign.defenseManual`),[]);
    await evaluate(`sm.view.switches.frozen=false;sm.view.state.rooms.find(room=>room.id===2001).incident={kind:'fire',hp:5,maxHp:5};clock=${state}.nextAt;`);
    await reloadGrowth();await drive(done,'next world incident allows another native batch',60);
    assert.deepEqual(await evaluate('sm.calls.map(call=>call.type)'),['rescue_incident','assign','rescue_incident']);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界救灾：关闭救援、未知事件与维护时不调人或建设',async()=>{
    for(const scene of [furnaceRescue(false,'fire'),furnaceRescue(true,'unknown'),furnaceRescue(true,'rats')+'sm.view.switches.frozen=true;']){
      await setupShelter(scene);await drive(done,'world incident requires manual action',35);
      assert.deepEqual(await evaluate('sm.calls'),[]);
    }
  });
  const growthSave=`${panel}.getElementById('shelter-development-save').click()`;
  const lifeConfig={build:false,upgrade:false,dig:false,worldLife:true,worldFamily:true,steelTarget:0};
  await t.test('批量练级：大世界200人只在受限领取授权后调整一岗，按新快照记录经验估算',async()=>{
    const inspect=`${events}.filter(event=>event.type==='shelter-check').at(-1).data.batchLearning`;
    for(const worldClaims of [false,true]){
      await setupShelter(growth({...lifeConfig,worldClaims},worldLifeView())+`localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');`);
      await drive(done,'world batch authorization',95);
      assert.deepEqual(await evaluate('sm.calls.map(action=>action.type)'),worldClaims?['assign']:[],await evaluate(growthText));
      const summary=await evaluate(inspect);
      assert.equal(summary.hours,6);assert.equal(summary.learners,196);
      assert.equal(summary.finishers,0);
      assert.equal(await evaluate(`${panel}.getElementById('shelter-lifecycle-report').textContent.includes('集中练级仅估算，未开启：大世界受限领取')`),!worldClaims);
      assert.equal(summary.xp,worldClaims?884:866);
      assert.deepEqual(summary.blocked,[{key:'scrap',missing:1376}]);
      assert.match(await evaluate(`${panel}.getElementById('shelter-lifecycle-report').textContent`),/在岗最接近满级（按 6 小时估算，同房共享批次）：\n#\d+/);
      assert.equal(JSON.stringify(summary).includes('房 #'),false);
      assert.match(await evaluate(`${panel}.getElementById('shelter-lifecycle-report').textContent`),/练级优先核对废料：若能腾出 1376 容量.*点收取经验/);
      assert.equal(await evaluate(pending),null);
    }
  });
  await t.test('批量练级：净水不足两成余量且已满岗，发电工同级平移不减产，缺两小时库存则不动',async()=>{
    const view=worldLifeView(),water=view.state.rooms.filter(room=>room.type==='water');
    for(const room of water.slice(2))room.sleeping=true;
    const workers=view.state.residents.filter(person=>water.some(room=>room.id===person.roomId));
    for(const [index,person] of workers.entries()){
      if(index<12){person.roomId=water[Math.floor(index/6)].id;person.stats.per=6;}
      else Object.assign(person,{roomId:null,locked:true});
    }
    const check=`${events}.filter(event=>event.type==='shelter-check').at(-1).data`;
    const run=async stock=>{
      view.state.resources.water=stock;
      await setupShelter(growth({...lifeConfig,worldClaims:true,worldProduction:false},view)+`localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');`);
      await drive(done,'same-level production shift with a small surplus',95);
      assert.equal(await evaluate(pending),null);
      return evaluate(`(({industrySnapshot,batchLearning})=>({rates:industrySnapshot.life.production,xp:batchLearning.xp}))(${check})`);
    };
    const before=await run(399);
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.ok(before.rates.water>200&&before.rates.water<240);
    const after=await run(400);
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.residentId,action.roomId])'),[['assign',161,21]]);
    for(const [resource,rate] of Object.entries(before.rates))assert.ok(Math.abs(after.rates[resource]-rate)<1e-8);
    assert.equal(after.xp-before.xp,18);
  });
  await t.test('整批复查：大世界有仓位时按下一刻预约，机器人、关闭授权或放不下整批不提前',async()=>{
    for(const mode of ['ready','robot','full','off']){
      const view=worldLifeView();view.state.rooms[0].stored=188;
      if(mode==='robot')view.state.handies=[{floor:1}];
      if(mode==='full')view.state.resources.power=16750-188;
      await setupShelter(growth({...lifeConfig,worldGrowth:false,worldClaims:mode!=='off'},view));
      await drive(done,'world batch check '+mode,45);
      assert.deepEqual(await evaluate('sm.calls'),[]);
      const next=await evaluate(`${state}.nextAt-clock`);
      if(mode==='ready')assert.ok(next>500000&&next<=602000,String(next));
      else assert.ok(next>800000,mode+': '+next);
    }
  });
  const familyMode=`localStorage.setItem('arkengine:auto-shelter:staff:v1','population');`;
  const trainingMode=`localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify({explore:false,quests:false,
    training:true,medical:false,radio:false,combatGear:false,tier:0,hours:6,stimpaks:2,reserve:2,chance:70,attempts:1,trainTarget:6}));`;
  const worldActivities=(flags={},changes={},view=worldGrowthView())=>growth({...lifeConfig,worldFamily:false,worldClaims:false,...changes},view)+trainingMode+`
    sm.fixtureSearch=location.search;
    const keyActivities='arkengine:auto-shelter:campaign:v1';
    localStorage.setItem(keyActivities,JSON.stringify({...JSON.parse(localStorage.getItem(keyActivities)),training:false,...${JSON.stringify(flags)}}));`;
  const actions=`sm.calls.map(a=>a.type)`;
  const peakTasks=(flags,view=worldGrowthView(),changes={})=>worldActivities(flags,{worldClaims:true,worldGrowth:true,
    worldProduction:false,worldLife:true,worldStaff:true,build:false,dig:false,upgrade:false,growthMode:'balanced',...changes},view)+`
    localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');
    sm.view.state.resources.power=6000;
    sm.view.env.disaster={type:'deep_freeze',prepEndsAt:clock-3600000,peakEndsAt:clock+3*3600000};`;
  const deepVault=()=>{
    const v=worldSurplusView(),s=v.state;
    s.rooms=s.rooms.filter(r=>![6051,6052,6053,6054].includes(r.id));
    const elevator=s.rooms.find(r=>r.type==='elevator');
    for(let floor=s.depth+1;floor<=84;floor++)s.rooms.push({...elevator,id:9000+floor,floor});
    s.depth=84;
    return syncWorldLevel(v);
  };
  await t.test('1.20.54 极寒周任务补电后再派队，每次只补一人，不占施工位',async()=>{
    const v=deepVault(),s=v.state;
    const workers=s.residents.filter(p=>s.rooms.some(r=>r.type==='power'&&r.id===p.roomId));
    for(const p of workers.slice(-21))Object.assign(p,{roomId:null,locked:true});
    s.digging={floor:85,doneAt:v.serverTime+8*3600000};
    Object.assign(s.resources,{scrap:142914.81,parts:11498.7});
    await setupShelter(peakTasks({quests:true,chance:50},v,{growthMode:'rush'})+`
      sm.view.state.resources.power=82958;
      Object.assign(sm.view.env.disaster,{prepEndsAt:clock-42000000,peakEndsAt:clock+130800000});`);
    for(let visit=0;visit<12;visit++){
      await drive(done,'peak power before quest',360);
      if(await evaluate("sm.calls.some(a=>a.type==='quest_start')"))break;
      assert.equal(await evaluate(pending),null);
      await evaluate(`clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock;`);
      await reloadGrowth();
    }
    const log=await evaluate(`({calls:sm.calls.map(({type,residentId,roomId})=>({type,residentId,roomId})),note:${state}.note,check:(${events}).filter(e=>e.type==='shelter-check').at(-1)?.data?.questCheck})`);
    const start=log.calls.findIndex(a=>a.type==='quest_start');
    assert.ok(start>1,JSON.stringify(log));
    const moves=log.calls.slice(0,start);
    assert.ok(moves.every(a=>a.type==='assign'&&s.rooms.some(r=>r.type==='power'&&r.id===a.roomId)),JSON.stringify(moves));
    assert.equal(new Set(moves.map(a=>a.residentId)).size,moves.length);
    assert.equal(log.calls.filter(a=>a.type==='quest_start').length,1);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('1.20.51 极寒均衡实际提交第85层，已开挖不重复且不碰加速',async()=>{
    await setupShelter(peakTasks({},deepVault(),{dig:true,steelTarget:0}));
    await drive(done,'dig 85',180);
    assert.deepEqual(await evaluate(actions),['dig'],await evaluate(`${state}.note`));
    assert.equal(await evaluate('sm.view.state.digging.floor'),85);
    assert.equal(await evaluate(`${state}.constructionLedger.filter(r=>r.scrap===60308).length`),1);
    await reloadGrowth();await drive(done,'dig 85 reload',180);
    assert.deepEqual(await evaluate(actions),['dig']);
    assert.equal(await evaluate(pending),null);
  });
  for(const [text,allowed] of [['往下挖·60，308废料',true],['挖第 85 层 · 8小时11分 · 3 瓶汽水加速',false],['往下挖 · 603,08 废料',false]])
    await t.test('1.20.51 下挖入口核对 '+text,async()=>{
      await setupShelter(peakTasks({},deepVault(),{dig:true,steelTarget:0})+`
        sm.digEntries=0;
        const render=window.renderShelter;
        window.renderShelter=()=>{render();
          const b=[...document.querySelectorAll('#shelter-content button')].find(b=>b.textContent.startsWith('往下挖'));
          if(b){b.textContent=${JSON.stringify(text)};b.addEventListener('click',()=>sm.digEntries++);}
        };`);
      await drive(done,'dig button text',180);
      assert.deepEqual(await evaluate(actions),allowed?['dig']:[]);
      assert.equal(await evaluate('sm.digEntries'),Number(allowed));
      assert.equal(await evaluate(pending),null);
    });
  for(const enabled of [undefined,false])await t.test('1.20.51 大世界巡检 '+(enabled===false?'明确关闭后不做':'旧版缺项自动补齐并预约冷却'),async()=>{
    await setupShelter(peakTasks({dailyGoals:enabled})+`
      sm.ui20261109=true;sm.inspectionGoals=true;
      const d=sm.view.state.daily;
      d.day=new Date(clock+8*3600000).toISOString().slice(0,10);
      d.picks=[['incident',2],['win',5],['baby',1]].map(([key,target])=>({key,target,reward:{scrap:160,parts:1,points:30}}));
      d.counters={incident:0,win:0,baby:0};`);
    await drive(done,'inspection defaults',180);
    const before=enabled===false?[]:['safety_inspection'];
    assert.deepEqual(await evaluate(actions),before);
    if(enabled!==false)assert.ok(await evaluate(`${state}.nextAt<=sm.view.state.daily.counters.safety_inspection_at+602000`));
    await reloadGrowth();await drive(done,'inspection cooldown',180);
    assert.deepEqual(await evaluate(actions),before);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('1.20.51 峰中周任务派队与归来领取，按回执释放队员',async()=>{
    await setupShelter(peakTasks({quests:true,chance:50})+'sm.modernQuestReturn=true;');
    await drive(done,'peak quest start',210);assert.deepEqual(await evaluate(actions),['quest_start'],await evaluate(`${state}.note`));
    await evaluate(`clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock;
      Object.assign(sm.view.state.quests[0],{status:'returning',returnAt:clock-1});`);
    await reloadGrowth();await drive(done,'peak quest return',180);
    assert.deepEqual(await evaluate(actions),['quest_start','quest_claim'],await evaluate(`JSON.stringify([${state}.note,(${events}).filter(e=>e.type==='shelter-check').at(-1)?.data?.questCheck])`));
    assert.equal(await evaluate("sm.view.state.residents.filter(p=>p.away?.kind==='quest').length"),0);
    assert.equal(await evaluate(pending),null);
  });
  for(const scenario of ['normal','digging','ready'])await t.test('1.20.51 峰中五人到家一人到点，五笔分别领取、召回旧单、补空位'+
      (scenario==='ready'?'，极速建造和升级已开，接续下挖85层':scenario==='digging'?'，85层在挖且峰中发电余量低于3%':''),async()=>{
    const narrow=scenario!=='normal',ready=scenario==='ready';
    const v=narrow?deepVault():worldSurplusView(),s=v.state;
    Object.assign(s.resources,{stimpak:374});
    if(narrow){
      // 用合成布局模拟长高峰和约 3% 电力余量。只改读档里的人员安排，产量由被测脚本计算。
      const workers=s.residents.filter(p=>s.rooms.some(r=>r.type==='power'&&r.id===p.roomId));
      for(const p of workers.slice(-21))Object.assign(p,{roomId:null,locked:true});
      Object.assign(s.resources,{scrap:ready?142914.81:82180.42,parts:11498.7});
      if(!ready)s.digging={floor:85,doneAt:v.serverTime+8*3600000};
    }
    Object.assign(v.drops,{minMinutes:120,tierPermille:[50,70,90,110,130,150]});
    const team=[164,168,172,176,180,184];
    s.explorers=team.map((id,i)=>{
      Object.assign(s.residents.find(p=>p.id===id),{away:{kind:'explore'},roomId:null});
      return {id:2209+i,residentId:id,tier:0,abyss:false,startedAt:v.serverTime-9*3600000,
        recalledAt:i<5?v.serverTime-3*3600000:null,returnAt:i<5?v.serverTime-1:null,stimpaks:0,
        loot:{scrap:0,parts:0,stimpak:0,items:[]}};
    });
    await setupShelter(peakTasks({explore:true,sodaEfficiency:true},v,narrow?{dig:true,build:ready,upgrade:ready,growthMode:'rush'}:{})+`
      if(${narrow}){
        sm.view.state.resources.power=82958;
        Object.assign(sm.view.env.disaster,{prepEndsAt:clock-42000000,peakEndsAt:clock+130800000});
      }
      sm.modernExploreReturn=true;
      const last=sm.view.state.explorers.at(-1);
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:0,note:'探险归队',vaultNo:sm.view.vaultNo,
        campaign:{roles:[],attempts:[],heals:[],trainingRest:[],trips:[{vaultNo:sm.view.vaultNo,id:last.id,
          resident:last.residentId,tier:0,at:last.startedAt,startedAt:last.startedAt,hours:2}]}}));`);
    await drive(done,'peak six explorers',340);
    const read=await evaluate(`({calls:sm.calls.map(c=>[c.type,c.explorerId]),note:${state}.note,
        check:(${events}).filter(e=>e.type==='shelter-check').at(-1)?.data.worldTasks})`);
    const ids=type=>read.calls.filter(c=>c[0]===type).map(c=>c[1]);
    assert.deepEqual(ids('explore_claim').sort(),[2209,2210,2211,2212,2213],JSON.stringify(read));
    assert.deepEqual(ids('explore_recall'),[2214],JSON.stringify(read));
    assert.equal(ids('explore_start').length,5,JSON.stringify(read));
    assert.equal(read.check.explore.active,6);
    if(narrow){
      assert.equal(read.check.dig.status,'digging',JSON.stringify(read));
      assert.equal(read.check.dig.digging.floor,85);
      if(ready){
        assert.equal(ids('dig').length,1,JSON.stringify(read));
        assert.equal(await evaluate(`${state}.constructionLedger.filter(r=>r.scrap===60308).length`),1);
      }else assert.equal(read.calls.length,11);
      assert.equal(await evaluate('sm.view.state.resources.stimpak'),364);
    }
    assert.equal(await evaluate(pending),null);
  });
  for(const type of ['stimpak','equip'])await t.test('1.20.51 极寒保供后执行已授权的'+type,async()=>{
    const setup=type==='stimpak'?'sm.view.state.resources.stimpak=4;sm.view.state.residents.at(-1).hp=25;':
      "sm.view.state.items.push({id:900,slot:'weapon',tier:6,name:'六档武器',damage:[20,30]});";
    await setupShelter(peakTasks({medical:type==='stimpak',combatGear:type==='equip'})+setup);
    await drive(done,'peak '+type,180);
    assert.deepEqual(await evaluate(actions),[type],await evaluate(`${state}.note`));
    assert.equal(await evaluate(pending),null);
  });
  const worldArsenal=(flags={},settings={})=>{
    const view=worldGrowthView(),s=view.state;
    for(const [i,type] of ['armory','tailor'].entries()){
      s.rooms.push({...s.rooms[0],id:6001+i,type,floor:27,col:2+i,width:1,level:3});
      s.residents.at(-1-i).roomId=6001+i;
    }
    Object.assign(s.resources,{scrap:12000,parts:80});
    return worldActivities({surplusGear:true,...flags},settings,syncWorldLevel(view))+'sm.ui20261208=true;';
  };
  const dailyArsenal=(flags={},settings={})=>worldArsenal({surplusGear:false,dailyGoals:true,craftDaily:true,...flags},
    {worldClaims:true,...settings})+`
    sm.dailyGoalRows=true;sm.ui20261109=true;
    const day52=new Date(clock+8*3600000).toISOString().slice(0,10);
    Object.assign(sm.view.state.daily,{day:day52,claimed:[],picks:['craft','train','win'].map(key=>({key,target:1,
      reward:{scrap:160,parts:1,points:30}})),counters:{craft:0}});`;
  for(const [label,flags,setup,settings] of [
    ['日常制作开启',{},''],
    ['六档原料不足',{surplusGear:true},'sm.view.state.resources.parts=15;'],
    ['旧设置缺制作项',{craftDaily:undefined},''],
    ['极寒已核对',{},`localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');sm.view.state.resources.power=6000;
       sm.view.env.disaster={type:'deep_freeze',prepEndsAt:clock-3600000,peakEndsAt:clock+3*3600000};`],
    ['武器工坊受限',{},'sm.view.state.rooms.find(r=>r.id===6001).locked=true;']
  ])await t.test('1.20.52 大世界每日制作 '+label+'，按当天目标做一次，完工核对实领',async()=>{
    await setupShelter(dailyArsenal(flags,settings)+setup);
    await drive(done,'daily craft '+label,210);
    const expected=label==='武器工坊受限'?6002:6001;
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.roomId,a.tier])'),[['craft',expected,0]],await evaluate(`${state}.note`));
    assert.equal(await evaluate('sm.view.state.resources.scrap'),11920);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(r=>[r.scrap,r.parts])`),[[80,0]]);
    await reloadGrowth();await drive(done,'daily job active',180);
    assert.deepEqual(await evaluate(actions),['craft']);
    await evaluate(`clock+=3601000;sm.view.state.lastSettledAt=clock;
      sm.view.state.rooms.find(r=>r.id===${expected}).craft=null;sm.view.state.daily.counters.craft=1;`);
    await reloadGrowth();await drive(done,'daily craft completed',180);
    assert.deepEqual(await evaluate(actions),['craft','claim_objective']);
    assert.equal(await evaluate(pending),null);
  });
  for(const [label,flags,settings,setup] of [
    ['明确关闭',{craftDaily:false},{},''],['日常关闭',{dailyGoals:false},{},''],['领取关闭',{},{worldClaims:false},''],
    ['额度差一',{},{budgetMode:'daily',scrapLimit:79,partsLimit:20},''],['保护层',{},{protectedFloors:[27]},''],
    ['目标已领',{},{},'sm.view.state.daily.claimed=[0];'],['无明确目标',{},{},'sm.dailyGoalRows=false;sm.view.state.daily.picks=null;'],
    ['奖励小于成本',{},{},'sm.view.state.daily.picks[0].reward.scrap=79;'],['报价不一致',{},{},'sm.craftQuoteDelta=1;'],
    ['已在制',{},{},'sm.view.state.rooms.find(r=>r.id===6002).craft={tier:0,doneAt:clock+600000};'],
    ['非当天',{},{},'sm.view.state.daily.day="2025-01-01";']
  ])await t.test('1.20.52 大世界每日制作 '+label+'不新增支出',async()=>{
    await setupShelter(dailyArsenal(flags,settings)+setup);await drive(done,'skip daily '+label,200);
    assert.deepEqual(await evaluate(actions),[]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('1.20.52 大世界每日制作 六档可做时不另开零档',async()=>{
    await setupShelter(dailyArsenal({surplusGear:true}));await drive(done,'daily six',200);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.tier])'),[['craft',6],['craft',6]]);
    assert.equal(await evaluate(pending),null);
  });
  const coldArsenal52=power=>`localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');
    sm.view.state.resources.power=${power};sm.view.env.disaster={type:'deep_freeze',prepEndsAt:clock-3600000,peakEndsAt:clock+3*3600000};`;
  for(const power of [6000,0])await t.test('1.20.52 已有工坊极寒六档独立于建造，电量'+power,async()=>{
    await setupShelter(worldArsenal({surplusGear:true},{worldClaims:true,build:false})+coldArsenal52(power));
    await drive(done,'cold six gear '+power,200);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.tier])'),power?[['craft',6],['craft',6]]:[],await evaluate(`${state}.note`));
    assert.equal(await evaluate(pending),null);
  });
  await t.test('1.20.52 已有日常订单完工计数滞后不重复下单，回执按日和避难所核对',async()=>{
    await setupShelter(dailyArsenal());await drive(done,'confirm daily order',210);
    assert.deepEqual(await evaluate(actions),['craft']);
    await evaluate(`clock+=3601000;sm.view.state.lastSettledAt=clock;sm.view.state.rooms.find(r=>r.id===6001).craft=null;`);
    await reloadGrowth();await drive(done,'stale daily counter',180);
    assert.deepEqual(await evaluate(actions),['craft']);
    const proof=await evaluate(`${events}.filter(e=>e.type==='shelter-check').at(-1).data.worldTasks`);
    assert.equal(proof.dailyCraft.confirmed,true);
    assert.equal(proof.dailyCraft.eligible,false);
    assert.equal(proof.rewards.goals[0].progress,0);
    await evaluate(`clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock;sm.view.state.daily.counters.craft=1;`);
    await reloadGrowth();await drive(done,'claim after lag',180);
    assert.deepEqual(await evaluate(actions),['craft','claim_objective'],await evaluate(`${state}.note`));
    assert.equal(await evaluate(pending),null);
  });
  const explorer52=()=>{
    const v=worldSurplusView();
    v.state.resources.stimpak=374;
    Object.assign(v.drops,{minMinutes:120,tierPermille:[50,70,90,110,130,150]});
    return peakTasks({explore:true,sodaEfficiency:true},v);
  };
  const readyGoal52=`sm.dailyIncomplete=true;sm.dailyGoalRows=true;sm.ui20261109=true;sm.ui20261121=true;sm.ui20261201=true;
    Object.assign(sm.view.state.daily,{day:new Date(clock+8*3600000).toISOString().slice(0,10),claimed:[],
      picks:['collect','train','win'].map(key=>({key,target:2,reward:{scrap:160,parts:1,points:30}})),counters:{collect:2}});
    sm.view.state.season.points=90;sm.paidBadge=2;`;
  const firstRewards52=['claim_objective','claim_season','claim_season'];
  for(const [key,value] of [['abyss',true],['commission','survey']])await t.test('1.20.52 待办接续 废土受限仍领日奖和免费档 '+key,async()=>{
    await setupShelter(explorer52()+readyGoal52+`sm.${key}=${JSON.stringify(value)};`);
    await drive(done,'selected '+key,240);
    assert.deepEqual(await evaluate(actions),firstRewards52,await evaluate(`${state}.note`));
    assert.equal(await evaluate('sm.'+key),value);
    assert.ok(await evaluate(`${events}.some(e=>e.type==='shelter-campaign-held')`));
    assert.equal(await evaluate(pending),null);
  });
  await t.test('1.20.52 待办接续 当轮先核对已完成日奖和免费档再分轮调岗',async()=>{
    const view=worldLifeView(true);
    for(const person of view.state.residents.slice(0,-2))person.locked=true;
    await setupShelter(growth({...lifeConfig,worldClaims:true},view)+trainingMode+readyGoal52);
    await drive(done,'goals and staffing',240);
    assert.deepEqual(await evaluate(actions),[...firstRewards52,'assign'],await evaluate(`${state}.note`));
    assert.equal(await evaluate(pending),null);
  });
  const changeLabels52=code=>`const render52=window.renderShelter;window.renderShelter=()=>{render52();
    const root=document.querySelector('#shelter-content');if(!root)return;
    ${code}
  };`;
  for(const [label,expect] of [['1，240',true],['1,24,0',false],['1240 废料 · 1240',false],['1241',false]])
    await t.test('1.20.52 奖励核对 冒号与金额 '+label,async()=>{
      await setupShelter(peakTasks({})+readyGoal52+`sm.view.state.daily.picks[0].reward.scrap=1240;sm.view.state.season.points=0;`+
        changeLabels52(`for(const p of root.querySelectorAll('li p'))if(p.textContent.startsWith('奖励 1240'))p.textContent='奖励：${label} 废料 · 1 零件 · 30 赛季积分';`));
      await drive(done,'daily grouped '+label,180);
      assert.deepEqual(await evaluate(actions),expect?['claim_objective']:[],await evaluate(`${state}.note`));
      assert.equal(await evaluate(pending),null);
    });
  await t.test('1.20.52 奖励核对 免费档括号有空格仍逐档确认',async()=>{
    await setupShelter(peakTasks({})+readyGoal52+changeLabels52(`for(const b of root.querySelectorAll('button'))
      if(b.textContent.startsWith('领取免费档'))b.textContent=b.textContent.replace('（','（ ').replace('）',' ）');`));
    await drive(done,'free whitespace',180);
    assert.deepEqual(await evaluate(actions),firstRewards52,await evaluate(`${state}.note`));
    assert.equal(await evaluate(pending),null);
  });
  for(const mismatch of [false,true])await t.test('1.20.52 废土容量 带空格的原生人数'+(mismatch?'与快照不一致时拦下':'一致继续普通派遣'),async()=>{
    await setupShelter(explorer52()+`sm.ui20261121=true;`+changeLabels52(`for(const h of root.querySelectorAll('h2'))
      if(h.textContent.startsWith('单人探险'))h.textContent=${mismatch?"'单人探险（ 2 / 6 ）'":"h.textContent.replace('（','（ ').replace('/',' / ').replace('）',' ）')"};`));
    await drive(done,'explore spaces '+mismatch,300);
    const calls=await evaluate(actions);
    assert.equal(calls.length>0,!mismatch,await evaluate(`${state}.note`));
    assert.ok(calls.every(a=>a==='explore_start'));
    assert.equal(await evaluate(pending),null);
  });
  for(const [label,edit] of [
    ['深渊未勾选且禁用',`for(const l of root.querySelectorAll('label'))if(l.textContent.startsWith('深渊门票'))l.querySelector('input').disabled=true;`],
    ['委托锁在普通探险',`for(const l of root.querySelectorAll('label'))if(l.textContent.startsWith('废土委托')){const c=l.querySelector('select');c.disabled=true;
      sm.readOnlyCommission=[c.value,c.selectedOptions.length,c.selectedOptions[0]?.matches(':disabled'),c.selectedOptions[0]?.disabled];}`]
  ])await t.test('1.20.53 普通派遣 '+label+'仍按原人选派遣，绝不带委托或门票',async()=>{
    await setupShelter(explorer52()+`sm.ui20261121=true;sm.exploreSlots=1;`+changeLabels52(edit));
    await drive(done,'plain expedition '+label,240);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.abyss,a.commission])'),[['explore_start',false,null]],
      JSON.stringify(await evaluate(`[sm.readOnlyCommission,${state}.campaignNote,${events}.filter(e=>e.type==='shelter-campaign-held').map(e=>e.message)]`)));
    assert.equal(await evaluate(pending),null);
  });
  for(const [label,edit] of [
    ['携针超过原生上限',`for(const l of root.querySelectorAll('label'))if(l.textContent.startsWith('带治疗针'))l.querySelector('input').max='0';`],
    ['携针控件误为复选框',`for(const l of root.querySelectorAll('label'))if(l.textContent.startsWith('带治疗针'))l.querySelector('input').type='checkbox';`],
    ['深渊已勾选且禁用',`for(const l of root.querySelectorAll('label'))if(l.textContent.startsWith('深渊门票')){const b=l.querySelector('input');b.checked=true;b.disabled=true;}`],
    ['委托选项无选中项',`for(const l of root.querySelectorAll('label'))if(l.textContent.startsWith('废土委托'))l.querySelector('select').selectedIndex=-1;`]
  ])await t.test('1.20.53 表单复核 '+label+'不改人选，保留领取',async()=>{
    await setupShelter(explorer52()+readyGoal52+`sm.exploreSlots=1;`+changeLabels52(edit));
    await drive(done,'unavailable expedition '+label,240);
    assert.deepEqual(await evaluate(actions),firstRewards52);
    assert.equal(await evaluate('sm.explorePerson??null'),null);
    assert.equal(await evaluate(pending),null);
  });
  for(const [label,edit] of [
    ['队员全禁用',`for(const input of root.querySelectorAll('fieldset label input'))input.disabled=true;`],
    ['勾选框重复',`const input=root.querySelector('fieldset label input');if(input)input.after(input.cloneNode());`],
    ['队伍计数缺失',`const legend=root.querySelector('fieldset legend');if(legend)legend.textContent='选择小队';`],
    ['重复分页',`const p=root.querySelector('fieldset [aria-label="分页"]');if(p)p.after(p.cloneNode(true));`]
  ])await t.test('1.20.53 选队前复核 '+label+'不改选队，保留领取',async()=>{
    await setupShelter(peakTasks({quests:true,chance:50})+readyGoal52+changeLabels52(edit));
    await drive(done,'blocked quest '+label,240);
    assert.deepEqual(await evaluate(actions),firstRewards52,
      JSON.stringify(await evaluate(`[sm.questPage,sm.questTeam,${state}.campaignNote,${events}.filter(e=>e.type==='shelter-campaign-held').map(e=>e.message)]`)));
    assert.deepEqual(await evaluate('sm.questTeam'),[]);
    assert.equal(await evaluate(pending),null);
  });
  const next53=async(label)=>{
    await evaluate(`clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock;`);
    await reloadGrowth();await drive(done,label,240);
    assert.equal(await evaluate(pending),null);
  };
  for(const [label,edit] of [
    ['重复委托',`const l=[...root.querySelectorAll('label')].find(l=>l.textContent.startsWith('废土委托'));if(l)l.after(l.cloneNode(true));`],
    ['委托缺失下拉框',`for(const l of root.querySelectorAll('label'))if(l.textContent.startsWith('废土委托'))l.querySelector('select')?.remove();`],
    ['委托已禁用',`for(const l of root.querySelectorAll('label'))if(l.textContent.startsWith('废土委托'))l.querySelector('select').disabled=true;`]
  ])await t.test('1.20.53 废土委托 '+label+'保留选择不误发仍领奖',async()=>{
    await setupShelter(explorer52()+readyGoal52+`sm.commission='survey';sm.exploreSlots=1;`+changeLabels52(edit));
    await drive(`sm.calls.length>0||${done}`,'commission first action '+label,180);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.commission]).slice(0,1)'),[['claim_objective',null]]);
    await drive(done,'commission '+label,240);
    assert.deepEqual(await evaluate(actions),firstRewards52,await evaluate(`${state}.note`));
    assert.equal(await evaluate('sm.commission'),'survey');
    assert.equal(await evaluate('sm.explorePerson??null'),null);
    assert.equal(await evaluate(pending),null);
  });
  for(const [label,edit] of [
    ['任务标题不符',`for(const row of root.querySelectorAll('li'))if(row.querySelector('button')?.textContent==='派小队出发')row.querySelector('p').textContent='另一项任务';`],
    ['队员控件缺失',`root.querySelector('fieldset label input')?.remove();`],
    ['分页不符',`const p=root.querySelector('fieldset [aria-label="分页"]');if(p)p.textContent='?';`]
  ])await t.test('1.20.53 周任务表单 '+label+'不误选队仍领奖',async()=>{
    await setupShelter(peakTasks({quests:true,chance:50})+readyGoal52+changeLabels52(edit));
    await drive(done,'quest controls '+label,240);
    assert.deepEqual(await evaluate(actions),firstRewards52,await evaluate(`${state}.note`));
    assert.deepEqual(await evaluate('sm.questTeam'),[]);
    assert.equal(await evaluate(pending),null);
  });
  const vacant53=`localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');
    for(const p of sm.view.state.residents)if([6001,6002].includes(p.roomId))p.roomId=null;else p.locked=true;`;
  await t.test('1.20.53 空岗制作 有待命成人时先补岗、接续开工、完工领奖和释放',async()=>{
    await setupShelter(dailyArsenal()+vacant53);
    await drive(done,'daily empty',210);
    for(let i=0;i<3&&!await evaluate("sm.calls.some(a=>a.type==='craft')");i++)await next53('next daily empty '+i);
    const calls=`sm.calls.map(a=>[a.type,a.residentId,a.roomId,a.tier])`;
    const data=await evaluate(calls);
    assert.equal(data.filter(a=>a[0]==='craft').length,1,JSON.stringify(data));
    const worker=data[0][1];
    assert.deepEqual(data,[['assign',worker,6001,null],['craft',null,6001,0],['assign',199,8,null]]);
    assert.notEqual(worker,199);
    assert.equal(await evaluate('sm.view.state.rooms.find(r=>r.id===8).type'),'scrap');
    assert.equal(await evaluate('sm.view.state.resources.scrap'),11920);
    assert.equal(await evaluate(`${state}.worldDuties.find(r=>r.id===${worker}).room`),6001);
    await next53('active crafted');
    assert.equal(await evaluate(`sm.view.state.residents.find(p=>p.id===${worker}).roomId`),6001);
    await evaluate(`clock+=3601000;sm.view.state.lastSettledAt=clock;sm.view.state.rooms.find(r=>r.id===6001).craft=null;sm.view.state.daily.counters.craft=1;`);
    await reloadGrowth();await drive(done,'release and award',240);
    assert.ok(await evaluate(`sm.calls.some(a=>a.type==='assign'&&a.residentId===${worker}&&a.roomId===null)`),JSON.stringify(await evaluate(calls)));
    assert.ok(await evaluate(`sm.calls.some(a=>a.type==='claim_objective')`));
    assert.equal(await evaluate(`sm.calls.filter(a=>a.type==='craft').length`),1);
    assert.deepEqual(await evaluate(`${state}.worldDuties`),[]);
    assert.equal(await evaluate(pending),null);
  });
  for(const [label,edit] of [
    ['出发不可用',`for(const b of root.querySelectorAll('button'))if(b.textContent==='出发')b.disabled=true;`],
    ['区域不符',`for(const l of root.querySelectorAll('label'))if(l.textContent.startsWith('区域'))l.querySelector('select')?.lastElementChild?.remove();`],
    ['补给不可核对',`for(const l of root.querySelectorAll('label'))if(l.textContent.startsWith('带治疗针'))l.querySelector('input,select')?.setAttribute('disabled','');`]
  ])await t.test('1.20.53 废土出发受限 '+label+'仍核对日奖和免费档',async()=>{
    await setupShelter(explorer52()+readyGoal52+changeLabels52(edit));
    await drive(done,'departure '+label,260);
    assert.deepEqual(await evaluate(actions),firstRewards52,await evaluate(`${state}.note`));
    assert.ok(await evaluate(`${events}.some(e=>e.type==='shelter-campaign-held')`));
    assert.equal(await evaluate(pending),null);
  });
  for(const [label,flags,settings,edit] of [
    ['日常关',{dailyGoals:false}],['制作关',{craftDaily:false}],['受限领取关',{},{worldClaims:false}],
    ['自动补岗关',{},{worldStaff:false}],['保护层',{},{protectedFloors:[27]}],
    ['日额差一',{},{budgetMode:'daily',scrapLimit:79,partsLimit:30}],
    ['已有在制',{},{},'sm.view.state.rooms.find(r=>r.id===6001).craft={tier:0,doneAt:clock+600000};'],
    ['目标已领',{},{},'sm.view.state.daily.claimed=[0];'],
    ['仅有生产岗',{},{},'for(const p of sm.view.state.residents)p.locked=p.roomId===null;'],
    ['未核实目标',{},{},'sm.view.state.daily.picks=null;sm.dailyGoalRows=false;'],
    ['同层有锁定房',{},{},'sm.view.state.rooms.find(r=>r.id===6001).locked=true;'],
    ['受损或锁定',{},{},'sm.view.state.rooms.find(r=>r.id===6001).damaged=true;sm.view.state.rooms.find(r=>r.id===6002).locked=true;'],
    ['极寒储电不足',{},{},coldArsenal52(0)]
  ])await t.test('1.20.53 值班限制 '+label+'不向工坊派人或下单',async()=>{
    await setupShelter(dailyArsenal(flags,settings)+vacant53+(edit||''));
    await drive(done,'skip vacancy '+label,220);
    assert.deepEqual(await evaluate("sm.calls.filter(a=>a.type==='craft'||a.type==='assign'&&[6001,6002].includes(a.roomId))"),[]);
    assert.equal(await evaluate(pending),null);
  });
  for(const [label,flags,edit] of [
    ['极寒保供',{},coldArsenal52(6000)],
    ['六档缺料',{surplusGear:true},'sm.view.state.resources.parts=15;'],
    ['首间锁定',{},`sm.view.state.rooms.find(r=>r.id===6001).locked=true;
      Object.assign(sm.view.state.rooms.find(r=>r.id===6002),{floor:26,col:4});`],
    ['缺省开启',{craftDaily:undefined},'']
  ])await t.test('1.20.53 空岗接续 '+label+'只使用现有工坊做一次',async()=>{
    // 仅留一位待命者，独立核对接续。双人场景另验第二人继续回收，不占用临时岗。
    await setupShelter(dailyArsenal(flags)+vacant53+'sm.view.state.residents.at(-2).locked=true;'+edit);
    await drive(done,label+' staff',220);
    const target=label==='首间锁定'?6002:6001;
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.roomId])'),[['assign',target]],await evaluate(`${state}.note`));
    await next53(label+' order');
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.roomId,a.tier])'),[['assign',target,null],['craft',target,0]],await evaluate(`${state}.note`));
    assert.equal(await evaluate('sm.view.state.resources.scrap'),11920);
    assert.equal(await evaluate(`${state}.constructionLedger.filter(r=>r.scrap===80).length`),1);
    const tasks=await evaluate(`${events}.filter(e=>e.type==='shelter-check').at(-1).data.worldTasks`);
    assert.equal(tasks.dailyCraft.temporary[0].room,target);
    if(label==='极寒保供'){
      await evaluate(`clock+=3601000;sm.view.state.lastSettledAt=clock;sm.view.state.rooms.find(r=>r.id===6001).craft=null;sm.view.state.daily.counters.craft=1;`);
      await reloadGrowth();await drive(done,'release in peak',230);
      assert.deepEqual(await evaluate(actions),['assign','craft','claim_objective','assign']);
      assert.equal(await evaluate('sm.calls.at(-1).roomId'),null);
      assert.deepEqual(await evaluate(`${state}.worldDuties`),[]);
    }
    assert.equal(await evaluate(pending),null);
  });
  await t.test('1.20.53 值班交接 人工改岗后保留新岗位，制作达标不再接单',async()=>{
    await setupShelter(dailyArsenal()+vacant53);
    await drive(done,'vacancy handoff',220);
    assert.equal(await evaluate('sm.calls[0]?.roomId'),6001);
    await evaluate(`const worker53=sm.view.state.residents.find(p=>p.id===sm.calls[0].residentId);
      worker53.roomId=4;worker53.locked=true;sm.view.state.daily.counters.craft=1;`);
    await next53('manual transfer');
    assert.equal(await evaluate('sm.view.state.residents.find(p=>p.id===sm.calls[0].residentId).roomId'),4);
    assert.equal(await evaluate("sm.calls.filter(a=>a.type==='craft'||a.residentId===sm.calls[0].residentId).length"),1);
    assert.deepEqual(await evaluate(`${state}.worldDuties`),[]);
  });
  const refreshHeader=`sm.syncs=0;sm.wrongClick=0;
    const drawHeader=renderShelter;window.renderShelter=()=>{
      drawHeader();
      const header=document.createElement('header');
      header.innerHTML='<a href="/ark-world">大世界</a><button type="button" aria-label="刷新"></button>';
      header.querySelector('button').onclick=()=>{sm.syncs++;if(document.querySelector('[role="dialog"]'))sm.wrongClick++;};
      game.prepend(header);
    };`;
  for(const duplicate of [false,true])await t.test('原生状态同步：救援窗口仍是普通房间，'+(duplicate?'重复刷新入口不点击':'关窗后同步再定位'),async()=>{
    await setupShelter(incidentStock(2,false)+refreshHeader+`sm.endRescue=true;
      const open=openConstruction;window.openConstruction=(kind,target)=>{
        sm.hideRescue=!sm.syncs;open(kind,target);
        const move=document.createElement('button');move.textContent='调入';move.onclick=()=>sm.wrongClick++;
        document.querySelector('[role="dialog"]').append(move);
        ${duplicate?"const b=game.querySelector('button[aria-label=刷新]');if(b)b.after(b.cloneNode(true));":''}
      };`);
    await drive(done,'rescue after native refresh',150);
    assert.deepEqual(await evaluate('[sm.syncs,sm.wrongClick,sm.calls.map(c=>c.type)]'),duplicate?[0,0,[]]:[1,0,['rescue_incident']]);
  });
  await t.test('原生状态同步：新装备选项缺失，刷新后重选并只穿一次',async()=>{
    await setupShelter(worldActivities({combatGear:true})+refreshHeader+`
      sm.view.state.items.push({id:900,slot:'weapon',tier:6,name:'六档武器',damage:[20,30]});
      const open=openResident;window.openResident=id=>{open(id);
        if(!sm.syncs)document.querySelector('[role="dialog"] option[value="900"]').remove();};`);
    await drive(done,'gear after native refresh',160);
    assert.deepEqual(await evaluate('[sm.syncs,sm.wrongClick,sm.calls.map(c=>c.type)]'),[1,0,['equip']]);
  });
  await t.test('原生状态同步：制作窗口仍显示上一单加速，重新核价且不碰汽水',async()=>{
    await setupShelter(worldArsenal()+refreshHeader+`
      const open=openConstruction;window.openConstruction=(kind,id)=>{
        open(kind,id);if(sm.syncs||id!==6001)return;
        const d=document.querySelector('[role="dialog"]');
        for(const b of d.querySelectorAll('button'))if(b.textContent.includes('档'))b.remove();
        const fast=document.createElement('button');fast.textContent='用 1 瓶汽水立刻做完';fast.onclick=()=>sm.wrongClick++;d.append(fast);
      };`);
    await drive(done,'native refresh stale craft',220);
    assert.deepEqual(await evaluate('[sm.syncs,sm.wrongClick,sm.calls.map(c=>[c.type,c.roomId])]'),[1,0,[['craft',6001],['craft',6002]]]);
  });
  for(const enough of [true,false])await t.test('制作前结算：废料变化后'+(enough?'重读核价再逐间下单':'不足则不发送旧单'),async()=>{
    await setupShelter(worldArsenal()+`
      sm.opened=0;
      const open=openConstruction;window.openConstruction=(kind,id)=>{
        open(kind,id);
        if(id===6001&&!sm.opened++)sm.view.state.resources.scrap=${enough?12001:100};
      };`);
    await drive(done,'recheck workshop after settlement',220);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.roomId])'),enough?[['craft',6001],['craft',6002]]:[]);
    // 库存不足时，动作授权复核已经否决这张单，不能再走普通结算重选。
    assert.equal(await evaluate(`${events}.find(e=>e.type==='shelter-execution-evidence'&&e.data.kind==='craft')?.data.reason`),enough?'facts':'world-activity');
    assert.equal(await evaluate(`${events}.filter(e=>e.type==='shelter-craft-recheck').length`),enough?1:0);
    assert.equal(await evaluate(`${state}.constructionLedger?.length||0`),enough?2:0);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('岗位留衣：武器工坊忙时只分多余工装，完工后给原岗留最强的一件',async()=>{
    await setupShelter(worldArsenal({combatGear:true,surplusGear:false})+`{
      const s=sm.view.state;
      for(const p of s.residents)p.locked=![4,200].includes(p.id);
      s.rooms.find(r=>r.id===6001).craft={tier:6,doneAt:clock+3600000};
      s.items.push({id:990,slot:'outfit',tier:6,name:'星核工装',bonus:{str:7,end:3}},
        {id:991,slot:'outfit',tier:6,name:'星核工装',bonus:{str:6,end:2}});
    }`);
    await drive(done,'extra workwear only',180);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.residentId,a.itemId])'),[['equip',4,991]]);
    await evaluate(`clock+=3700000;sm.view.state.lastSettledAt=sm.view.serverTime=clock;
      sm.view.state.rooms.find(r=>r.id===6001).craft=null;
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({...${state},nextAt:0}));`);
    await reloadGrowth();await drive(done,'equip after weapon craft',180);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.residentId,a.itemId])'),[['equip',4,991],['equip',200,990]]);
    assert.deepEqual(await evaluate('[sm.view.state.resources.scrap,sm.view.state.resources.parts]'),[12000,80]);
    assert.equal(await evaluate(pending),null);
  });
  for(const combatGear of [true,false])await t.test('岗位留衣：回读无款式时按账本等斗篷，生产配装也保留空位 '+combatGear,async()=>{
    await setupShelter(worldArsenal({combatGear,surplusGear:false})+`{
      const s=sm.view.state,doneAt=clock+3600000;
      for(const p of s.residents)p.locked=p.id!==3;
      s.rooms.find(r=>r.id===6002).craft={tier:6,doneAt};
      s.items.push({id:992,slot:'outfit',tier:6,name:'星核轻行服',bonus:{agi:7,per:3}});
      localStorage.setItem('arkengine:auto-shelter:gear:v1','true');
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({...${state},nextAt:0,
        note:'已确认在制斗篷',vaultNo:sm.view.vaultNo,constructionLedger:[{id:'prior',at:clock-1000,scrap:5880,parts:38,outfit:{vault:sm.view.vaultNo,room:6002,doneAt,stat:'per'}}]}));
    }`);
    await drive(done,'wait for reserved cloak',180);
    assert.deepEqual(await evaluate(actions),[]);
    await evaluate(`clock+=3700000;sm.view.state.lastSettledAt=sm.view.serverTime=clock;
      sm.view.state.rooms.find(r=>r.id===6002).craft=null;
      sm.view.state.items.push({id:993,slot:'outfit',tier:6,name:'星核侦察斗篷',bonus:{per:7,agi:3}});
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({...${state},nextAt:0}));`);
    await reloadGrowth();await drive(done,'equip matching cloak',180);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.residentId,a.itemId])'),[['equip',3,993]]);
    assert.deepEqual(await evaluate('[sm.view.state.resources.scrap,sm.view.state.resources.parts]'),[12000,80]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('全员六档：不足九成仓也按缺口启动双工坊，每单核对回执和账本',async()=>{
    await setupShelter(worldArsenal());await drive(done,'world craft both');
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.roomId,a.tier])'),[['craft',6001,6],['craft',6002,6]]);
    assert.deepEqual(await evaluate('sm.styleChanges'),['str']);
    assert.deepEqual(await evaluate('sm.calls.map(a=>a.outfitStat??null)'),[null,'str']);
    assert.deepEqual(await evaluate('[sm.view.state.resources.scrap,sm.view.state.resources.parts]'),[2200,18]);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(e=>[e.scrap,e.parts])`),[[3920,24],[5880,38]]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('全员六档：在家居民依次补齐武器、非岗位服装，保留已穿的六档',async()=>{
    await setupShelter(worldActivities({combatGear:true})+`
      sm.view.state.items.push({id:900,slot:'weapon',tier:6,name:'六档武器',damage:[20,30]},
        {id:901,slot:'outfit',tier:6,name:'六档服装',bonus:{lck:7}});
      for(const p of sm.view.state.residents.slice(0,-1))p.locked=true;`);
    await drive(done,'world both slots');
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.residentId,a.itemId])'),[['equip',200,900],['equip',200,901]]);
    assert.equal(await evaluate(pending),null);
  });
  for(const [name,flags,settings,change] of [
    ['权限关闭',{surplusGear:false},{},''],
    ['每日额度不足',{},{budgetMode:'daily',scrapLimit:3919,partsLimit:100},''],
    ['零件不足',{},{},'sm.view.state.resources.parts=23;'],
    ['窗口房号不符',{},{},'sm.craftWrongId=true;'],
    ['原生报价变化',{},{},'sm.craftQuoteDelta=1;']
  ])await t.test('全员六档：'+name+'不会消费',async()=>{
    await setupShelter(worldArsenal(flags,settings)+change);await drive(done,'world craft hold',180);
    assert.deepEqual(await evaluate(actions),[]);assert.equal(await evaluate(pending),null);
  });
  await t.test('全员六档：单间报价异常只让过未下单的工坊，新访问复核报价后再开工',async()=>{
    await setupShelter(worldArsenal()+'sm.craftQuoteRoom=6001;');
    await drive(done,'one bad crafting quote',220);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.roomId,a.tier])'),[['craft',6002,6]]);
    assert.equal(await evaluate(pending),null);
    const report=await evaluate(`${events}.filter(e=>e.type==='shelter-check'&&e.data.sixGear).at(-1)?.data.sixGear`);
    assert.deepEqual(report.skipped,[6001]);
    assert.deepEqual(report.remainingCost,{scrap:200*3920+199*5880,parts:200*24+199*38});
    assert.equal(report.nextAt,await evaluate('sm.view.state.rooms.find(r=>r.id===6002).craft.doneAt'));
    await evaluate(`sm.craftQuoteRoom=null;
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({...${state},nextAt:0}));`);
    await reloadGrowth();await drive(done,'craft quote recovered',180);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.roomId,a.tier])'),[['craft',6002,6],['craft',6001,6]]);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(e=>[e.scrap,e.parts])`),[[5880,38],[3920,24]]);
  });
  await t.test('全员六档：只够一单，先补库存更少的服装',async()=>{
    await setupShelter(worldArsenal()+`sm.view.state.resources.parts=38;
      sm.view.state.items.push({id:900,slot:'weapon',tier:6,name:'六档武器',damage:[20,30]});`);
    await drive(done,'craft one outfit');
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.roomId,a.tier])'),[['craft',6002,6]]);
    assert.equal(await evaluate(pending),null);
  });
  const tailorFirst=worldArsenal()+`sm.view.state.items.push({id:900,slot:'weapon',tier:6,name:'六档武器',damage:[20,30]});`;
  for(const mode of ['missing','duplicate-control','duplicate','disabled','wrong-label','reset','stale-price','other','parts']){
    await t.test('指定款：'+mode+' 不回退随机、只让过服装工坊',async()=>{
      await setupShelter(tailorFirst+'sm.styleControl='+JSON.stringify(mode)+';'+
        (mode==='other'?"sm.preselectedStyle='per';":mode==='parts'?'sm.outfitPartsDelta=-1;':''));
      await drive(done,'style rejected '+mode,240);
      assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.roomId,a.tier])'),[['craft',6001,6]]);
      assert.deepEqual(await evaluate('sm.styleChanges||[]'),['parts','reset','stale-price'].includes(mode)?['str']:[]);
      assert.deepEqual(await evaluate('[sm.view.state.resources.scrap,sm.view.state.resources.parts]'),[8080,56]);
      assert.equal(await evaluate(pending),null);
    });
  }
  await t.test('指定款：回读省略款式时，刷新后按同房同完工时间扣除在制工装，再做侦察斗篷',async()=>{
    await setupShelter(worldArsenal()+`{
      const s=sm.view.state;
      s.rooms.find(r=>r.id===6001).type='tailor';s.resources.parts=38;sm.hideCraftStyle=true;
      const ids=s.rooms.filter(r=>r.type==='power').map(r=>r.id);
      for(const [i,p] of s.residents.filter(p=>ids.includes(p.roomId)).slice(0,2).entries()){
        p.outfitId=900+i;s.items.push({id:p.outfitId,tier:6,slot:'outfit',name:'星核工装',bonus:{str:7}});
      }
    }`);
    await drive(done,'first custom order',180);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.roomId,a.outfitStat])'),[[6001,'str']]);
    assert.equal(await evaluate(`${state}.constructionLedger[0].outfit.doneAt===sm.view.state.rooms.find(r=>r.id===6001).craft.doneAt`),true);
    await evaluate(`sm.view.state.resources.parts=38;
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({...${state},nextAt:0}));`);
    await reloadGrowth();await drive(done,'second custom order',180);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.roomId,a.outfitStat])'),[[6001,'str'],[6002,'per']]);
    assert.deepEqual(await evaluate('[sm.view.state.resources.scrap,sm.view.state.resources.parts]'),[240,0]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('指定款：结果未知时刷新仍保留原款原价，不重发',async()=>{
    await setupShelter(tailorFirst+"sm.mode='unknown';");
    await drive('sm.calls.length===1','pending custom outfit');
    const saved=await evaluate(pending);
    assert.deepEqual(saved.targets,[6002,6,'str']);
    assert.deepEqual(saved.before.campaign.choice.cost,{scrap:5880,parts:38});
    await reloadShelter();await drive(waiting,'custom order retained');
    assert.equal(await evaluate(`${pending}.id`),saved.id);
    assert.equal(await evaluate('sm.calls.length'),1);
    assert.equal(await evaluate(`${state}.constructionLedger?.length||0`),0);
  });
  await t.test('全员六档：首单结果不明，刷新后保留原单，不重发、不抢开另一间',async()=>{
    await setupShelter(worldArsenal()+"sm.mode='unknown';");await drive('sm.calls.length===1','world pending equipment');
    const saved=await evaluate(pending);
    assert.equal(saved.kind,'craft');assert.deepEqual(saved.targets,[6001,6]);
    await reloadShelter();await drive(waiting,'world craft remains pending');
    assert.equal(await evaluate('sm.calls.length'),1);assert.equal(await evaluate(`${pending}.id`),saved.id);
    assert.equal(await evaluate(`${state}.constructionLedger?.length||0`),0);
  });
  await t.test('全员六档：工坊产出后穿戴，同一房间按实际缺口续单，记录部位进度',async()=>{
    await setupShelter(worldArsenal({combatGear:true}));await drive(done,'start two orders');
    await evaluate(`clock+=3700000;sm.view.state.lastSettledAt=sm.view.serverTime=clock;
      for(const r of sm.view.state.rooms)if(r.craft)r.craft=null;
      sm.view.state.items.push({id:900,slot:'weapon',tier:6,name:'六档武器',damage:[20,30]},
        {id:901,slot:'outfit',tier:6,name:'六档服装',bonus:{lck:7}});
      sm.view.state.resources.scrap=12000;sm.view.state.resources.parts=80;
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({...${state},nextAt:0}));`);
    await reloadGrowth();await drive(done,'rearm and restart',200);
    assert.deepEqual(await evaluate(actions),['craft','craft','equip','equip','craft','craft']);
    const stock=await evaluate(`${events}.filter(e=>e.type==='shelter-check'&&e.data.sixGear).at(-1)?.data.sixGear`);
    for(const slot of ['weapon','outfit'])assert.deepEqual([stock[slot].worn,stock[slot].crafting,stock[slot].need],[1,1,198]);
    assert.equal(await evaluate(pending),null);
  });
  const damagedView=()=>{
    const v=worldGrowthView();v.state.rooms.find(r=>r.id===2001).damaged=true;
    // 只留维修这一项可执行工程，单独验证材料与日额边界。
    v.state.rooms.find(r=>r.id===2004).level=3;return syncWorldLevel(v);
  };
  for(const feature of ['awakened','familyCooldownUntil'])await t.test(`大世界接续：旧档毕业只带${feature}时退出满课，仍保留锁定者`,async()=>{
    const view=worldLifeView(true),[first,last]=view.state.residents.slice(-2);
    for(const p of [first,last]){p.roomId=5001;p.stats.end=10;}first[feature]=feature==='awakened'?true:view.serverTime+3600000;last.locked=true;
    await setupShelter(growth(lifeConfig,view)+trainingMode);await drive(done,'graduate without active reservation');
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.residentId])'),[['assign',199]]);
    assert.equal(await evaluate('sm.view.state.residents.at(-1).roomId'),5001);
  });
  await t.test('大世界接续：普通探险关闭，医药开启时只治需要治疗的人，尊重半小时冷却和留针',async()=>{
    await setupShelter(worldActivities({medical:true})+`sm.view.state.resources.stimpak=4;sm.view.state.residents.at(-1).hp=25;`);
    await drive(done,'world needle');assert.deepEqual(await evaluate(actions),['stimpak']);
    assert.equal(await evaluate('sm.view.state.resources.stimpak'),3);
    await evaluate(`clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock`);await reloadGrowth();await drive(done,'world needle cooldown');
    assert.deepEqual(await evaluate(actions),['stimpak']);assert.equal(await evaluate(pending),null);
  });
  for(const limit of [139,140])await t.test(`大世界接续：废料救回按日额 ${limit} 核对，禁止重复或安葬`,async()=>{
    await setupShelter(worldActivities({medical:true},{budgetMode:'daily',scrapLimit:limit})+`
      Object.assign(sm.view.state.residents.at(-1),{deadAt:clock-60000,hp:0});`);
    await drive(done,'world revival');assert.deepEqual(await evaluate(actions),limit<140?[]:['revive']);
    assert.equal(await evaluate(`(${state}.constructionLedger||[]).filter(e=>e.scrap===140).length`),Number(limit===140));
  });
  for(const mode of ['missing','duplicate','permanent'])await t.test('装备同步：同一窗口的武器选项 '+mode,async()=>{
    await setupShelter(worldActivities({combatGear:true})+`sm.gearOpens=0;
      sm.view.state.items.push({id:900,slot:'weapon',tier:6,name:'六档武器',damage:[20,30]});
      const open=openResident;window.openResident=id=>{open(id);sm.gearOpens++;
        const option=document.querySelector('[role="dialog"] option[value="900"]');
        if('${mode}'==='duplicate')option.after(option.cloneNode(true));
        else if('${mode}'==='permanent'||sm.gearOpens===1)option.remove();};`);
    await drive(done,'verify native equipment after recheck');
    assert.deepEqual(await evaluate(actions),mode==='missing'?['equip']:[]);
    assert.equal(await evaluate('sm.gearOpens'),mode==='duplicate'?1:2);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('装备同步：持续缺项跨刷新退避，期限到达后仅重新核对一次',async()=>{
    await setupShelter(worldActivities({combatGear:true})+`sm.gearOpens=0;
      sm.view.state.items.push({id:900,slot:'weapon',tier:6,name:'六档武器',damage:[20,30]});
      const open=openResident;window.openResident=id=>{open(id);sm.gearOpens++;
        document.querySelector('[role="dialog"] option[value="900"]').remove();};`);
    await drive(done,'defer missing gear');
    const wait=await evaluate(`${events}.filter(e=>e.type==='shelter-execution-deferred'&&e.data.blocking?.kind==='gear').at(-1)?.data.blocking`);
    assert.equal(wait?.target,900);assert.equal(wait.retryAt-wait.at,120000);
    await evaluate(`clock=${wait.at}+61000;sm.view.state.lastSettledAt=clock;
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({...${state},nextAt:0}));`);
    // reloadShelter 自带两分钟的模拟耗时，这里在冷却期内原时刻刷新。
    await reloadGrowth(-120000);await drive(done,'gear cooldown survives reload');assert.deepEqual(await evaluate(actions),[]);
    assert.ok(await evaluate('clock')<wait.retryAt);
    await evaluate(`clock=${wait.retryAt}+1000;sm.view.state.lastSettledAt=clock`);
    await reloadGrowth(-120000);await drive(done,'gear available again');assert.deepEqual(await evaluate(actions),['equip']);
  });
  await t.test('大世界接续：闲置战斗装备穿戴并确认，不改岗位',async()=>{
    await setupShelter(worldActivities({combatGear:true})+`sm.view.state.items.push({id:900,slot:'weapon',tier:6,name:'六档武器',damage:[20,30]});`);
    await drive(done,'world gear');assert.deepEqual(await evaluate(actions),['equip']);
    assert.equal(await evaluate('sm.view.state.residents.filter(p=>p.weaponId===900).length'),1);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界接续：周任务独立派队，确认归家后领取并释放成员',async()=>{
    await setupShelter(worldActivities({quests:true,chance:50})+`sm.modernQuestReturn=true;`);
    await drive(done,'world quest start',210);assert.deepEqual(await evaluate(actions),['quest_start']);
    assert.equal(await evaluate(`${state}.campaign.attempts.length`),1);
    await evaluate(`clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock;
      Object.assign(sm.view.state.quests[0],{status:'returning',returnAt:clock-1});`);
    await reloadGrowth();await drive(done,'world quest return',180);
    assert.deepEqual(await evaluate(actions),['quest_start','quest_claim']);
    assert.equal(await evaluate(`sm.view.state.residents.filter(p=>p.away?.kind==='quest').length`),0);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界接续：在产受损冶炼炉通过原生报价维修，按回执只记一笔',async()=>{
    await setupShelter(worldActivities({},{upgrade:true},damagedView())+`sm.collapsedManagement=true;`);
    await drive(done,'world repair');assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.roomId])'),[['repair_room',2001]]);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(e=>[e.scrap,e.parts])`),[[240,6]]);
    assert.equal(await evaluate('sm.view.state.rooms.find(r=>r.id===2001).damaged'),false);
    assert.equal(await evaluate(pending),null);
  });
  for(const [label,config,extra] of [['报价不符',{},'sm.wrongRepairPrice=1;'],['日额不足',{budgetMode:'daily',scrapLimit:239,partsLimit:6},''],
    ['升级关闭',{upgrade:false},''],['留底不足',{partsReserve:21},''],['持续发展关闭',{worldGrowth:false},'']])
    await t.test(`大世界接续：维修${label}不扣款`,async()=>{
      await setupShelter(worldActivities({},{upgrade:true,...config},damagedView())+extra);
      await drive(done,'blocked repair');assert.deepEqual(await evaluate(actions),[]);assert.equal(await evaluate(pending),null);
    });
  await t.test('大世界接续：维修回执未知，刷新保留原单不重发',async()=>{
    await setupShelter(worldActivities({},{upgrade:true},damagedView())+`sm.mode='error'`);
    await drive(waiting,'repair unknown');assert.equal(await evaluate(`${pending}.kind`),'repair');
    await evaluate(`clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock`);await reloadGrowth();
    await drive(waiting,'repair unknown reload');assert.deepEqual(await evaluate(actions),['repair_room']);
    assert.equal(await evaluate(`(${state}.constructionLedger||[]).length`),0);
  });
  await t.test('大世界接续：缺治疗针时医务室补岗，补足后撤下自动值班且不反复派人',async()=>{
    const view=worldGrowthView();view.state.rooms.push({...view.state.rooms.find(r=>r.id===2001),id:5500,type:'medbay',floor:27,width:1});
    await setupShelter(worldActivities({medical:true},{},syncWorldLevel(view)));
    await drive(done,'staff medbay');assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.roomId])'),[['assign',5500]]);
    assert.equal(await evaluate(`${state}.campaign.roles.find(r=>r.room===5500)?.role`),'medical');
    for(let i=0;i<2;i++){
      await evaluate(`sm.view.state.resources.stimpak=10;clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock`);
      await reloadGrowth();await drive(done,'release only managed nurse');
    }
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.roomId])'),[['assign',5500],['assign',null]]);
  });
  const surplusClinic=()=>{
    const view=worldGrowthView(),stock=view.state;
    stock.rooms.push({...stock.rooms.find(room=>room.id===2001),id:5500,type:'medbay',floor:27,width:1,stored:4});
    stock.resources.stimpak=10;stock.residents.at(-1).roomId=5500;
    return syncWorldLevel(view);
  };
  await t.test('医务室过剩：不收针不增产，其他房间仍可单收，手动岗不动',async()=>{
    const view=surplusClinic();view.state.rooms.find(room=>room.id===2001).stored=9;
    await setupShelter(worldActivities({medical:true,combatGear:true},{worldClaims:true},view)+`
      sm.resultMessages={collect:'收到 8 零件'};
      sm.view.state.items.push({id:921,slot:'outfit',tier:2,name:'白衣',bonus:{int:3}});`);
    await drive(done,'skip excess clinic');
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.roomId])'),[['collect',2001]]);
    assert.equal(await evaluate('sm.view.state.residents.at(-1).roomId'),5500);
  });
  await t.test('医务室过剩：旧岗必须逐人授权，复查到岗后释放一次，不再补回',async()=>{
    await setupShelter(worldActivities({medical:true},{},surplusClinic()));
    await drive(done,'preserve old clinic');assert.deepEqual(await evaluate(actions),[]);
    const button=`${panel}.querySelector('#shelter-medical-adopt button')`;
    assert.match(await evaluate(`${button}?.textContent`),/#200.*#5500/);
    await evaluate(`${button}.click()`);await drive(done,'release old clinic',180);
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.residentId,action.roomId])'),[['assign',200,null]]);
    await evaluate(`clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock`);await reloadGrowth();await drive(done,'no duplicate release');
    assert.deepEqual(await evaluate(actions),['assign']);
  });
  await t.test('医务室过剩：接管后复查发现锁定或撤销授权，不登记也不调岗',async()=>{
    const button=`${panel}.querySelector('#shelter-medical-adopt button')`;
    for(const change of ['sm.view.state.residents.at(-1).locked=true',
      `localStorage.setItem('${budgetKey}',JSON.stringify({...JSON.parse(localStorage.getItem('${budgetKey}')),worldStaff:false}))`]){
      await setupShelter(worldActivities({medical:true},{},surplusClinic()));
      await drive(done,'offer personal adoption');
      await evaluate(`${button}.click();${change}`);await drive(done,'reject changed clinic');
      assert.deepEqual(await evaluate(actions),[]);
      assert.equal(await evaluate(`${state}.campaign?.roles.some(role=>role.id===200)??false`),false);
      assert.equal(await evaluate(`!!${button}`),false);
    }
  });
  await t.test('医务室过剩：探险缺三针仓位写入检查和面板，腾出刚好三支后再领',async()=>{
    const view=surplusClinic(),stock=view.state;
    stock.resources.stimpak=20.0000000000002;stock.resources.scrap=1000;
    const traveler=stock.residents.find(person=>person.id===84);traveler.away={kind:'explore'};traveler.roomId=null;
    stock.explorers=[{id:1446,residentId:84,startedAt:view.serverTime-3600000,recalledAt:view.serverTime-1200000,
      returnAt:view.serverTime-1,tier:6,abyss:false,stimpaks:2,loot:{scrap:1890,parts:28,stimpak:1,items:[]}}];
    await setupShelter(worldActivities({medical:true},{worldStaff:false,worldClaims:true},view)+`
      localStorage.setItem('arkengine:auto-shelter:explore-claim:v1','true');sm.modernExploreReturn=true;`);
    await drive(done,'hold three needles');assert.deepEqual(await evaluate(actions),[]);
    const check=`${events}.filter(event=>event.type==='shelter-check').at(-1)`;
    for(const field of [`${state}.note`,`${check}.data.exploreCheck.claimNote`,`${panel}.getElementById('shelter-explore-status').textContent`])
      assert.match(await evaluate(field),/#84 .*需腾出：治疗针 3/);
    await evaluate(`sm.view.state.resources.stimpak-=3;clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock`);
    await reloadGrowth();await drive(done,'claim only after storage freed');
    assert.deepEqual(await evaluate(actions),['explore_claim']);
    assert.equal(await evaluate('sm.view.state.explorers.length'),0);
  });
  await t.test('医务室过剩：缺针时恢复单收，但不能挤占尚未召回的普通探险携针空间',async()=>{
    for(const stored of [18,4]){
      const view=surplusClinic(),stock=view.state;
      stock.rooms.at(-1).stored=stored;stock.resources.stimpak=1;
      Object.assign(stock.residents[83],{away:{kind:'explore'},roomId:null});
      stock.explorers=[{id:1446,residentId:84,startedAt:view.serverTime-3600000,recalledAt:null,returnAt:null,
        tier:6,abyss:false,stimpaks:2,loot:{scrap:0,parts:0,stimpak:1,items:[]}}];
      await setupShelter(worldActivities({medical:true},{worldStaff:false,worldClaims:true},view));
      await drive(done,'respect outbound space');
      assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.roomId])'),stored===4?[['collect',5500]]:[]);
    }
  });
  await t.test('大世界接续：只开生产服装时使用闲置增产服，锁定居民及已穿装备不动',async()=>{
    await setupShelter(worldActivities()+`localStorage.setItem('arkengine:auto-shelter:gear:v1','true');
      for(const p of sm.view.state.residents)p.locked=p.id!==199;
      sm.view.state.items.push({id:910,slot:'outfit',name:'净水服',tier:2,bonus:{per:3}});`);
    await drive(done,'production gear');assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.residentId,a.itemId])'),[['equip',199,910]]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界接续：200人分页小队完成选人，锁定和单人值守均不外派',async()=>{
    await setupShelter(worldActivities({quests:true,chance:50})+`sm.ui20261109=true;
      for(const p of sm.view.state.residents)p.locked=p.id!==200;
      Object.assign(sm.view.state.residents.at(-1),{xp:300,hp:165});`);
    await drive(done,'world quest pagination',220);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.team])'),[['quest_start',[200]]]);
  });
  await t.test('原生状态同步：小队刷新后出现归家标记，只领取一次',async()=>{
    await setupShelter(worldActivities({quests:true})+refreshHeader+`
      sm.modernQuestReturn=true;sm.questInTransit=true;
      const v=sm.view;v.state.residents.at(-1).away={kind:'quest'};
      v.state.quests=[{id:44,team:[200],questId:'w1',status:'returning',returnAt:clock-1,snapshot:v.env.quests[0]}];
      const show=renderShelter;window.renderShelter=()=>{
        show();if(sm.tab!=='废土'||!sm.questInTransit)return;
        const li=[...game.querySelectorAll('li')].find(node=>node.textContent.includes('返程中'));
        if(li){li.querySelector(':scope > p').remove();li.querySelector('button').remove();}
        game.querySelector('button[aria-label=刷新]').addEventListener('click',()=>{sm.questInTransit=false;renderShelter();});
      };`);
    await drive(done,'refresh and claim squad',120);
    assert.deepEqual(await evaluate('[sm.syncs,sm.wrongClick,sm.calls.map(a=>[a.type,a.runId])]'),[1,0,[['quest_claim',44]]]);
  });
  for(const status of ['failed','returning'])await t.test('小队返程同步：原生返程中重开一次，归家后才领取 '+status,async()=>{
    await setupShelter(worldActivities({quests:true})+`sm.modernQuestReturn=true;sm.questInTransit=true;sm.reopened=0;
      const v=sm.view;v.state.residents.at(-1).away={kind:'quest'};
      v.state.quests=[{id:44,team:[200],questId:'w1',status:'${status}',returnAt:clock-1,snapshot:v.env.quests[0]}];
      const show=renderShelter;window.renderShelter=()=>{
        if(sm.tab==='避难所'&&sm.sawReturn){sm.sawReturn=false;sm.questInTransit=false;sm.reopened++;}
        show();if(sm.tab!=='废土'||!sm.questInTransit)return;
        const li=[...game.querySelectorAll('li')].find(node=>node.textContent.includes('返程中'));
        if(li){sm.sawReturn=true;li.querySelector(':scope > p').remove();li.querySelector('button').remove();}
      };`);
    await drive(done,'reopen and claim returned squad',100);
    assert.equal(await evaluate('sm.reopened'),1);
    assert.deepEqual(await evaluate(actions),status==='failed'?['quest_claim','quest_start']:['quest_claim']);
    assert.equal(await evaluate('sm.calls[0].runId'),44);
  });
  await t.test('大世界接续：小队归家标记矛盾时不领该单，匹配后可继续',async()=>{
    await setupShelter(worldActivities({quests:true})+`sm.modernQuestReturn=true;sm.questInTransit=true;
      const v=sm.view;v.state.residents.at(-1).away={kind:'quest'};
      v.state.quests=[{id:44,team:[200],questId:'w1',status:'returning',returnAt:clock-1,snapshot:v.env.quests[0]}];`);
    await drive(done,'skip unproven return');assert.deepEqual(await evaluate(actions),[]);
    await evaluate(`sm.questInTransit=false;clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock`);
    await reloadGrowth();await drive(done,'confirmed badge');assert.deepEqual(await evaluate(actions),['quest_claim']);
  });
  await t.test('大世界接续：探险前穿戴后按新快照出发，不为换装耽误派遣',async()=>{
    await setupShelter(worldActivities({explore:true,combatGear:true})+`sm.view.state.resources.stimpak=4;
      sm.view.state.items.push({id:920,slot:'weapon',tier:6,name:'闲置装备',damage:[20,30]});`);
    await drive(done,'world equip then start',170);
    assert.deepEqual(await evaluate(actions),['equip','explore_start']);
    assert.equal(await evaluate('sm.calls[0].residentId===sm.calls[1].residentId'),true);
  });
  await t.test('大世界接续：未核实三星时不花废料救回或维修，治疗针仍按授权使用',async()=>{
    await setupShelter(worldActivities({medical:true},{upgrade:true},damagedView())+`sm.caravan={offers:[]};
      sm.view.state.resources.stimpak=3;sm.view.state.residents[0].hp=55;
      Object.assign(sm.view.state.residents.at(-1),{deadAt:clock-60000,hp:0});`);
    await drive(done,'unknown price and medical');assert.deepEqual(await evaluate(actions),['stimpak']);
  });
  await t.test('大世界接续：明确关闭新动作时不调小队、不用针、不救回、不换装',async()=>{
    await setupShelter(worldActivities()+`sm.view.state.resources.stimpak=6;sm.view.state.residents[0].hp=55;
      Object.assign(sm.view.state.residents.at(-1),{deadAt:clock-60000,hp:0});
      sm.view.state.items.push({id:920,slot:'weapon',tier:6,name:'闲置装备',damage:[20,30]});`);
    await drive(done,'opt out');assert.deepEqual(await evaluate(actions),[]);
  });
  await t.test('大世界接续：伤员和锁定者留在满课时，面板和导出说明各自的原因',async()=>{
    const v=worldLifeView(true),[a,b]=v.state.residents.slice(-2);
    for(const p of [a,b]){p.stats.end=10;p.roomId=5001;}a.hp=45;b.locked=true;
    await setupShelter(growth(lifeConfig,v)+trainingMode);await drive(done,'show graduate holds');
    assert.deepEqual(await evaluate(actions),[]);
    assert.match(await evaluate(`${panel}.getElementById('shelter-lifecycle-report').textContent`),/已锁定 1 人.*健康未达标 1 人/);
    assert.deepEqual(await evaluate(`${events}.filter(e=>e.type==='shelter-check').at(-1).data.industrySnapshot.trainingCheck.waiting`),{'健康未达标':1});
  });
  await t.test('大世界接续：装备服务端异常保留原单并隔离相关人和物，归属确认后解除',async()=>{
    await setupShelter(worldActivities({combatGear:true})+`sm.mode='error';
      sm.view.state.items.push({id:930,slot:'weapon',tier:6,name:'装备',damage:[20,30]});`);
    await drive(done,'world gear error',160);assert.deepEqual(await evaluate(actions),['equip']);
    assert.equal(await evaluate(pending),null);
    assert.equal(await evaluate(`${state}.campaign.equipmentHolds[0].resolvedAt`),undefined);
    await evaluate(`sm.mode='normal';sm.view.state.residents.find(p=>p.id===sm.calls[0].residentId).weaponId=930;
      clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock`);
    await reloadGrowth();await drive(done,'resolve world gear hold');assert.deepEqual(await evaluate(actions),['equip']);
    assert.equal(await evaluate(`Number.isFinite(${state}.campaign.equipmentHolds[0].resolvedAt)`),true);
  });
  await t.test('大世界接续：医务室补岗关闭、治疗针正好留底，保留岗位与库存',async()=>{
    await setupShelter(worldActivities({medical:true},{worldStaff:false})+`sm.view.state.resources.stimpak=2;sm.view.state.residents.at(-1).hp=35;`);
    await drive(done,'world needle reserve');assert.deepEqual(await evaluate(actions),[]);
    assert.equal(await evaluate('sm.view.state.resources.stimpak'),2);
  });
  await t.test('大世界接续：小队回执未知保留队员记录，刷新不再出发',async()=>{
    await setupShelter(worldActivities({quests:true,chance:50})+`sm.mode='error';`);
    await drive(waiting,'world quest error',170);assert.deepEqual(await evaluate(actions),['quest_start']);
    assert.deepEqual(await evaluate(`${pending}.before.campaign.choice.team`),await evaluate('sm.calls[0].team'));
    await evaluate(`clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock`);await reloadGrowth();
    await drive(waiting,'quest error reload');assert.deepEqual(await evaluate(actions),['quest_start']);
  });
  await t.test('大世界接续：已核实三星但零件需留给今日商队，不占用预留维修',async()=>{
    await setupShelter(worldActivities({},{upgrade:true},damagedView())+`sm.caravan={offers:[{slot:8,difficulty:3,scrap:2880,parts:50,reward:0,delivered:false,canChooseSupplies:true,supplies:{itemTier:6,boundSoda:1}}]};`);
    await drive(done,'protect caravan parts');assert.deepEqual(await evaluate(actions),[]);
    assert.equal(await evaluate('sm.view.state.rooms.find(r=>r.id===2001).damaged'),true);
  });
  await t.test('大世界接续：损坏房间不受自动升级单笔预算覆盖时，允许其他合规升级',async()=>{
    const view=worldGrowthView();view.state.rooms.find(r=>r.id===2001).damaged=true;
    await setupShelter(worldActivities({},{upgrade:true,budgetMode:'daily',scrapLimit:239,partsLimit:6},view));
    await drive(done,'independent upgrade');assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.roomId])'),[['upgrade',2004]]);
    assert.equal(await evaluate('sm.view.state.rooms.find(r=>r.id===2001).damaged'),true);
  });
  await t.test('觉醒保护：满级居民觉醒后刷新，成长报告撤掉原有退休建议',async()=>{
    const view=worldLifeView(),person=view.state.residents.at(-1);
    Object.assign(person,{xp:7203,hp:443});person.stats.cha=9;
    const report=`${panel}.getElementById('shelter-lifecycle-report').textContent`;
    await setupShelter(worldActivities({},{worldProduction:false},view));
    await drive(done,'retirement advice before awakening');
    assert.match(await evaluate(report),/#200 50级，退休 \+6/);
    await evaluate(`sm.view.state.residents.at(-1).awakened=true;clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock`);
    await reloadGrowth();await drive(done,'refresh after awakening');
    assert.match(await evaluate(report),/在世 200\/200/);
    assert.doesNotMatch(await evaluate(report),/#200 50级，退休/);
    assert.deepEqual(await evaluate(actions),[]);
  });
  await t.test('长期发展：人口模式满员预备亲本，确认后保存并分轮入住，不消费或退休',async()=>{
    await setupShelter(growth(lifeConfig,worldLifeView())+familyMode);
    await drive(done,'first partner');
    assert.deepEqual(await evaluate('sm.calls.map(action=>action.type)'),['assign'],await evaluate(growthText));
    assert.equal(await evaluate(`${state}.worldDuties[0].partner`),200);
    assert.match(await evaluate(`${panel}.getElementById('shelter-lifecycle-report').textContent`),/在世 200\/200/);
    await evaluate('clock+=660000;sm.view.state.lastSettledAt=clock');
    await drive(`sm.calls.length>=2&&${done}&&!${pending}`,'second partner');
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.residentId])'),[['assign',199],['assign',200]]);
    assert.equal(await evaluate(`${state}.worldDuties.length`),2);
  });
  const timedAssignment=(quick,delay)=>growth({...lifeConfig,worldClaims:false},worldLifeView(true))+trainingMode+`
    sm.ui20261109=true;sm.quickAssign=${quick};Math.random=()=>${delay===5000?'.9999':'0'};sm.readTimes=[];
    const read=window.fetch;window.fetch=(url,options)=>{
      if(url==='/api/shelter')sm.readTimes.push(clock);
      if(url==='/api/shelter/action')sm.assignmentTiming??={prepared:${pending}.at,sent:clock,reads:[...sm.readTimes]};
      return read(url,options);
    };`;
  for(const [mode,delay] of [['列表',5000],['详情',2000],['毕业返岗',5000]])await t.test(`大世界调岗提速：${mode}准备与${delay}毫秒等待重叠，到期仍重读本人`,async scenario=>{
    const graduate=mode==='毕业返岗';
    await setupShelter(timedAssignment(mode!=='详情',delay)+(graduate?`
      sm.filter='idle';const student=sm.view.state.residents.at(-2);student.roomId=5001;student.stats.end=10;`:''));
    for(let step=0;step<40&&!await evaluate(`sm.calls.length&&!${pending}`);step++)await pulse(500);
    const log=await evaluate(events),decision=log.find(event=>event.type==='shelter-staff-decision');
    const steps=log.filter(event=>event.type==='action'&&event.data.preparation&&!event.detail.includes('关闭'));
    const last=steps.at(-1),timing=await evaluate('sm.assignmentTiming');
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.residentId])'),[['assign',199]]);
    if(graduate){
      assert.equal(await evaluate('sm.view.state.rooms.find(room=>room.id===sm.calls[0].roomId).type'),'scrap');
      assert.equal(await evaluate('sm.filter'),'all');
      assert.ok(steps.some(step=>step.detail.includes('查看全部居民')));
    }else assert.equal(await evaluate('sm.calls[0].roomId'),5001);
    assert.ok(steps.some(step=>step.detail.includes('打开居民页')));
    assert.ok(steps.some(step=>step.detail.includes('查找指定居民')));
    assert.equal(steps.some(step=>step.detail.includes('居民详情')),mode!=='列表');
    const earliest=Math.max(decision.at+delay,last.at+500);
    scenario.diagnostic(`${mode}模拟选人至提交 ${timing.sent-decision.at}ms，其中准备 ${timing.prepared-decision.at}ms，二次确认 ${timing.sent-timing.prepared}ms`);
    assert.ok(timing.prepared>=earliest,JSON.stringify({timing,earliest}));
    assert.ok(timing.reads.some(at=>at>=earliest&&at<=timing.prepared),JSON.stringify({timing,earliest}));
    assert.ok(timing.prepared<=earliest+500,JSON.stringify({timing,earliest,last:last.at,selected:decision.at}));
    if(graduate){
      assert.ok(timing.sent-timing.prepared>=delay&&timing.sent-timing.prepared<=delay+1000,JSON.stringify(timing));
      assert.ok(timing.reads.at(-1)>timing.prepared&&timing.sent-timing.reads.at(-1)<=1500);
    }else assert.equal(timing.sent,timing.prepared);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界调岗提速：准备完毕后重读发现居民锁定，取消旧安排',async()=>{
    await setupShelter(timedAssignment(true,5000)+`const snapshot=window.shelterData;
      window.shelterData=()=>{if(sm.roomFilter==='rest'&&!sm.calls.length){sm.view.state.residents.at(-2).locked=true;sm.changed=true;}return snapshot();};`);
    await drive(done,'cancel a locked resident after lookup');
    assert.equal(await evaluate('sm.changed'),true);
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.equal(await evaluate(pending),null);
  });
  for(const kind of ['assign','collect'])await t.test('大世界结算提速：'+kind+' 仅在确认后生成报表，新商队报价仍刷新',async()=>{
    const view=worldLifeView(true);
    if(kind==='collect')view.state.rooms.find(room=>room.type==='water').stored=400;
    await setupShelter(growth({...lifeConfig,worldStaff:kind==='assign',worldClaims:kind==='collect'},view)+trainingMode+`
      sm.ui20261109=true;sm.worldRenders=[];`);
    await drive(done,'one world report per settled snapshot');
    assert.deepEqual(await evaluate('sm.calls.map(action=>action.type)'),[kind]);
    assert.deepEqual(await evaluate('sm.worldRenders'),kind==='assign'?[{pending:null,caravan:true}]:
      [{pending:null,caravan:false},{pending:null,caravan:true}]);
    const check=await evaluate(`${events}.findLast(event=>event.type==='shelter-check')`);
    assert.equal(check.data.confirmedActions,1);
    assert.ok(check.data.worldEstimate.length>0);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界精简：引导已领完且无产出，在居民页直接用当前筛选入训',async()=>{
    const view=worldLifeView(true);
    view.state.tutorial={claimed:[8,7,6,5,4,3,2,1]};
    await setupShelter(growth({...lifeConfig,worldClaims:true},view)+trainingMode+`sm.ui20261109=true;sm.tab='居民';sm.roomFilter='rest';sm.filter='idle';`);
    await drive(done,'reuse the current resident list');
    assert.deepEqual(await evaluate(`${moves}.map(action=>[action.residentId,action.roomId])`),[[199,5001]]);
    assert.deepEqual(await evaluate('sm.tabs'),[]);
    assert.equal(await evaluate('sm.roomFilter'),'rest');
    assert.equal(await evaluate('sm.filter'),'idle');
    assert.equal(await evaluate(pending),null);
  });
  const acidRainStaffing=idle=>{
    const view=worldGrowthView(),vault=view.state;
    view.env.disaster={type:'acid_rain',prepEndsAt:view.serverTime+7200000,peakEndsAt:view.serverTime+28800000};
    for(const person of vault.residents){
      if(person.id%3!==0&&vault.rooms.some(room=>room.type==='water'&&room.id===person.roomId))person.roomId=null;
      if(!idle&&!vault.rooms.some(room=>room.type==='scrap'&&room.id===person.roomId))person.locked=true;
    }
    return growth({...lifeConfig,worldClaims:true},view)+`sm.ui20261109=true;`;
  };
  await t.test('大世界精简：酸雨从在岗人员借调，不加快下一轮',async()=>{
    await setupShelter(acidRainStaffing(false));
    await drive(done,'borrow a worker without chaining transfers');
    const first=await evaluate(`${events}.filter(event=>event.type==='shelter-check').at(-1)`);
    assert.equal(await evaluate(`${moves}.length`),1);
    assert.equal(await evaluate(`${state}.worldDuties[0].originType`),'scrap');
    assert.equal(first.data.nextAt-first.at,60000);
    assert.equal(first.data.employmentContinuation,undefined);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界精简：酸雨从待命补净水，确认后五秒复查，撤销授权不再派人',async()=>{
    await setupShelter(acidRainStaffing(true));
    await drive(done,'one temporary water worker');
    const first=await evaluate(`${events}.filter(event=>event.type==='shelter-check').at(-1)`);
    assert.equal(await evaluate(`${moves}.length`),1);
    assert.equal(await evaluate(`${state}.worldDuties[0].disaster`),'acid_rain');
    assert.equal(await evaluate(`${state}.worldDuties[0].origin`),null);
    assert.equal(first.data.nextAt-first.at,5000);
    assert.equal(first.data.visit.nextKind,'assign');
    await evaluate(`localStorage.setItem('${budgetKey}',JSON.stringify({...JSON.parse(localStorage.getItem('${budgetKey}')),worldStaff:false}));
      clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock;`);
    await pulse();await drive(done,'disabled staffing after temporary duty');
    assert.equal(await evaluate(`${moves}.length`),1);
    assert.equal(await evaluate(pending),null);
  });
  for(const lock of [false,true])await t.test(`大世界待命接续：确认到岗后五秒重算，${lock?'新锁定不动':'两人分轮入训'}`,async()=>{
    const view=worldLifeView(true);
    for(const person of view.state.residents.slice(0,-2))person.locked=true;
    await setupShelter(growth(lifeConfig,view)+trainingMode);
    const check=`${events}.filter(event=>event.type==='shelter-check').at(-1)`;
    await drive(`${done}&&${check}?.data.confirmedActions===1`,'one confirmed admission');
    const first=await evaluate(check);
    assert.deepEqual(await evaluate(`${moves}.map(action=>action.residentId)`),[199]);
    assert.equal(await evaluate(pending),null);
    assert.equal(first.data.nextAt-first.at,5000);
    assert.equal(first.data.employmentContinuation.recheckMs,5000);
    assert.equal(first.data.industrySnapshot.standby.trainable,1);
    assert.match(await evaluate(`${panel}.getElementById('shelter-lifecycle-report').textContent`),/待命成人 1 人.*可匹配训练 1 人/);
    await evaluate(`sm.view.state.residents.at(-1).locked=${lock};clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock;`);
    await pulse();await drive(done,'reassess after the short appointment');
    assert.deepEqual(await evaluate(`${moves}.map(action=>action.residentId)`),lock?[199]:[199,200]);
    const last=await evaluate(check);
    assert.equal(last.data.employmentContinuation,undefined);
    assert.equal(last.data.industrySnapshot.standby.total,Number(lock));
    assert.equal(last.data.industrySnapshot.standby.excluded,Number(lock));
    assert.ok(last.data.nextAt-last.at>=60000);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界待命接续：一人入训后另一人没有匹配课程，分轮补回收空岗',async()=>{
    const view=worldLifeView(true);
    view.state.residents.at(-1).stats.end=10;view.state.resources.scrap=28350;
    await setupShelter(growth(lifeConfig,view)+trainingMode+`localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');`);
    await drive(done,'admit the waiting student');
    assert.deepEqual(await evaluate(`${moves}.map(action=>[action.residentId,action.roomId])`),[[199,5001]]);
    const first=await evaluate(`${events}.filter(event=>event.type==='shelter-check').at(-1)`);
    assert.equal(first.data.nextAt-first.at,5000);
    assert.equal(first.data.industrySnapshot.standby.trainable,0);
    assert.equal(first.data.industrySnapshot.standby.available,1);
    await evaluate(`clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock;`);
    await pulse();await drive(done,'fill a recycler before borrowing a worker');
    assert.deepEqual(await evaluate(`${moves}.map(action=>action.residentId)`),[199,200]);
    assert.equal(await evaluate('sm.view.state.rooms.find(room=>room.id===sm.view.state.residents.at(-1).roomId).type'),'scrap');
    assert.equal(await evaluate(`${state}.worldDuties.length`),1);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('长期发展：在训记录、毕业按实际空位返岗，不消费经验课程',async()=>{
    await setupShelter(growth(lifeConfig,worldLifeView(true))+trainingMode);
    await drive(done,'student');
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.residentId,action.roomId])'),[['assign',199,5001]],await evaluate(growthText));
    assert.equal(await evaluate(`${state}.worldDuties[0].stat`),'end');
    await evaluate('sm.view.state.residents.at(-2).stats.end=10;clock+=660000;sm.view.state.lastSettledAt=clock');
    await drive(`sm.calls.length>=2&&${done}&&!${pending}`,'return student');
    assert.equal(await evaluate(`${state}.worldDuties.length`),0);
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.residentId])'),[['assign',199],['assign',199]]);
  });
  for(const mode of ['入训','转训','返岗','待命','额外扣料','锁定改选'])await t.test('大世界训练确认：'+mode+'，只提交复核通过的调岗',async()=>{
    const view=worldLifeView(true),vault=view.state,student=vault.residents.at(-2);
    if(['转训','返岗','待命'].includes(mode)){student.roomId=5001;student.stats.end=10;}
    if(mode==='转训'){
      student.stats.int=9;vault.rooms.push({...vault.rooms.at(-1),id:5002,col:3,trainStat:'int'});syncWorldLevel(view);
      const traveler=vault.residents[79];traveler.away={kind:'explore'};traveler.roomId=null;
      vault.explorers=[{id:11,residentId:traveler.id,startedAt:view.serverTime-3600000,returnAt:view.serverTime+3600000,
        losses:1,tier:0,abyss:false,stimpaks:2,loot:{scrap:0,parts:0,stimpak:0,items:[]}}];
      view.drops={...view.drops,globalDaily:200,globalDroppedToday:9};
    }
    if(mode==='待命')for(const room of vault.rooms.filter(room=>room.type==='scrap'))room.damaged=true;
    vault.stats.wins=5;vault.ticks=10;vault.lastSettledAt=view.serverTime-570000;
    vault.materialHistory={scrap:[{at:vault.lastSettledAt,delta:-4,balance:vault.resources.scrap,reason:'冶炼零件'}]};
    await setupShelter(growth(lifeConfig,view)+trainingMode+`sm.ui20261109=true;sm.ui20261208=true;sm.trainingEntryNotice=true;`);
    await drive(`document.querySelector('[role="alertdialog"] h2')?.textContent.includes('#199 ')`,'training confirmation '+mode);
    assert.equal(await evaluate(`${moves}.length`),0);
    if(mode==='转训')await evaluate('sm.view.state.explorers[0].losses++;sm.view.drops.globalDroppedToday++');
    else await evaluate('sm.view.state.stats.wins++');
    if(['入训','返岗','额外扣料'].includes(mode))await evaluate(`{
      const vault=sm.view.state,parts=4.903888/6;
      vault.lastSettledAt+=600000;clock=Math.max(clock,vault.lastSettledAt);vault.ticks++;
      vault.resources.power-=314.5/6;vault.resources.water-=200/6;vault.resources.food-=200/6;
      vault.rooms.find(room=>room.id===2001).stored+=parts;
      const cost=parts*4+${mode==='额外扣料'?1:0};vault.resources.scrap-=cost;
      vault.materialHistory.scrap.push({at:vault.lastSettledAt,delta:-cost,balance:vault.resources.scrap,reason:'冶炼零件'});
    }`);
    if(mode==='锁定改选')await evaluate('sm.view.state.residents.at(-2).locked=true');
    await drive(`${done}&&!${pending}`,'training result '+mode,120);
    const evidence=await evaluate(`${events}.filter(event=>event.type==='shelter-execution-evidence'&&event.data.choice.id===199).map(event=>event.data)`);
    const sent=await evaluate(`${moves}.map(action=>[action.residentId,action.roomId])`);
    if(mode==='锁定改选'||mode==='额外扣料'){
      assert.equal(evidence.length,1);assert.equal(evidence[0].reason,mode==='锁定改选'?'world-changed':'facts');
      if(mode==='锁定改选')assert.deepEqual(evidence[0].replacement,{kind:'assign',id:200,from:null,room:5001});
      assert.equal(sent.some(([resident])=>resident===199),false);return;
    }
    assert.deepEqual(evidence,[]);
    const target=mode==='返岗'?vault.rooms.find(room=>room.id===sent[0]?.[1]&&room.type==='scrap')?.id:
      mode==='转训'?5002:mode==='待命'?null:5001;
    assert.deepEqual(sent,[[199,target]]);
    assert.equal(await evaluate('sm.view.state.residents.at(-2).roomId'),target);
  });
  await t.test('阻塞接续：训练确认过期且原请求未发送，保留原岗并在一分钟内重新规划',async()=>{
    await setupShelter(growth(lifeConfig,worldLifeView(true))+trainingMode+`
      sm.ui20261109=true;sm.ui20261208=true;sm.trainingEntryNotice=true;
      const confirmTraining=window.fixtureConfirm;
      window.fixtureConfirm=async(...args)=>{const confirmed=await confirmTraining(...args);
        if(confirmed&&!sm.delayed){sm.delayed=true;clock+=2500;}return confirmed;};`);
    await drive(`${done}&&sm.delayed`,'unsent training goes back to planning');
    assert.deepEqual(await evaluate('sm.calls'),[]);assert.equal(await evaluate(pending),null);
    const cancelled=await evaluate(`${events}.find(event=>event.type==='shelter-work-cancelled')?.data`);
    assert.equal(cancelled.phase,'prepared');assert.match(cancelled.reason,/最终确认读取已过期/);
    const check=await evaluate(`${events}.filter(event=>event.type==='shelter-check').at(-1)`);
    assert.ok(check.data.visit.waitMs<=60000,JSON.stringify([check.detail,check.data.visit.waitMs]));
    assert.match(check.detail,/未发送/);
    await evaluate(`clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock;renderExp()`);await pulse();
    await drive(`${done}&&sm.calls.length>0`,'training replanned with fresh observations');
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.residentId,action.roomId])'),[['assign',199,5001]]);
  });
  await t.test('训练室巡检：满课连续腾位后接新学员，逐次确认并短预约',async()=>{
    const view=worldLifeView(true),vault=view.state;
    for(const person of vault.residents.slice(0,-3))person.locked=true;
    for(const person of vault.residents.slice(-3,-1)){
      person.roomId=5001;person.stats={...vault.residents.at(-1).stats,end:10};person.hp=100;person.training=0;
    }
    await setupShelter(growth(lifeConfig,view)+trainingMode);
    const check=`${events}.filter(event=>event.type==='shelter-check').at(-1)`;
    for(const count of [1,2]){
      await drive(`${done}&&${moves}.length===${count}`,'graduate '+count);
      const entry=await evaluate(check);
      assert.equal(entry.data.nextAt-entry.at,5000);
      assert.equal(entry.data.visit.nextKind,'assign');
      assert.equal(await evaluate(pending),null);
      await evaluate(`clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock`);await pulse();
    }
    await drive(`${done}&&${moves}.length===3`,'replace graduates');
    assert.deepEqual(await evaluate(`${moves}.map(action=>action.residentId)`),[198,199,200]);
    assert.equal(await evaluate(`${moves}.at(-1).roomId`),5001);
  });
  await t.test('训练室巡检：旧档两人占席，一人转训、另一人返岗，刷新后接续且不重复',async()=>{
    const view=worldLifeView(true),s=view.state;
    s.rooms.push({...s.rooms.at(-1),id:5002,col:3,trainStat:'int'});
    for(const p of s.residents.slice(-2)){p.roomId=5001;p.stats.end=10;}
    s.residents.at(-2).stats.int=9;
    await setupShelter(growth(lifeConfig,syncWorldLevel(view))+trainingMode+'sm.fixtureSearch=location.search;');
    await drive(done,'graduate transfers to intelligence');
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.residentId,a.roomId])'),[['assign',199,5002]]);
    assert.equal(await evaluate(`${state}.worldDuties[0].origin`),null);
    await evaluate(`clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock`);
    await reloadGrowth();await drive(done,'second graduate goes to work');
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.residentId])'),[['assign',199],['assign',200]]);
    assert.equal(await evaluate('sm.view.state.rooms.find(r=>r.id===sm.calls[1].roomId)?.type'),'scrap');
    await evaluate(`sm.view.state.residents.at(-2).stats.int=10;clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock`);
    await pulse();await drive(done,'transfer graduates');
    assert.equal(await evaluate(`${state}.worldDuties.length`),0);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.residentId])'),[['assign',199],['assign',200],['assign',199]]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('训练室巡检：满属性毕业调岗后首份快照滞后，本轮核对并在解锁后接续下一人',async()=>{
    const view=worldLifeView(true);
    for(const p of view.state.residents.slice(-2)){p.roomId=5001;p.stats.end=10;}
    view.state.residents.at(-1).locked=true;
    await setupShelter(growth(lifeConfig,view)+trainingMode+`sm.fixtureSearch=location.search;sm.worldRenders=[];
      const send=window.fetch,before=structuredClone(sm.view);sm.oldRosterReads=0;
      window.fetch=(url,options)=>{
        if(url==='/api/shelter'&&sm.calls.length&&!sm.oldRosterReads){
          sm.oldRosterReads++;return Promise.resolve(new Response(JSON.stringify({...before,serverTime:clock})));}
        return send(url,options);};`);
    await drive(done,'confirm graduation with one stale room list',100);
    assert.equal(await evaluate('sm.oldRosterReads'),1);
    assert.deepEqual(await evaluate('sm.worldRenders.map(report=>report.pending)'),['assign']);
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.type,c.residentId])'),[['assign',199]]);
    assert.equal(await evaluate(`${pending}===null`),true);
    assert.equal(await evaluate('sm.view.state.rooms.find(r=>r.id===sm.calls[0].roomId).type'),'scrap');
    assert.equal(await evaluate('sm.view.state.residents.at(-1).roomId'),5001);
    assert.equal(await evaluate(`${events}.some(e=>e.type==='shelter-check'&&e.data.pendingReadOnly)`),false);
    await evaluate(`sm.view.state.residents.at(-1).locked=false;clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock;`);
    await reloadGrowth();await drive(done,'next graduate after unlock');
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.type,c.residentId])'),[['assign',199],['assign',200]]);
    assert.equal(await evaluate('sm.view.state.residents.filter(p=>p.roomId===5001).length'),0);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('训练室巡检：只在返岗确认后释放旧训练预约，保留在岗医务员并清理失效记录',async()=>{
    const view=worldLifeView(true),p=view.state.residents.at(-2);
    p.roomId=5001;p.stats.end=10;
    view.state.rooms.push({...view.state.rooms[0],id:99,type:'medbay',floor:27,col:3,width:1,level:1});
    view.state.residents.at(-1).roomId=99;
    await setupShelter(growth(lifeConfig,syncWorldLevel(view))+trainingMode+`
      const roles=[{id:199,room:5001,role:'training',stat:'end',base:9,at:clock-60000},
        {id:198,room:98,role:'medical',at:clock-60000},{id:200,room:99,role:'medical',at:clock-60000}];
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({vaultNo:77,nextAt:0,note:'旧训练',campaign:{roles,trips:[],attempts:[],heals:[],trainingRest:[]}}));`);
    await drive(done,'legacy training finished');
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.residentId])'),[['assign',199]]);
    assert.deepEqual(await evaluate(`${state}.campaign.roles.map(r=>r.id)`),[200]);
    assert.equal(await evaluate('sm.view.state.residents.find(person=>person.id===200).roomId'),99);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('训练室巡检：长期发展关闭时只提示本项已满和锁定人数，保留课程',async()=>{
    const view=worldLifeView(true);
    for(const p of view.state.residents.slice(-2)){p.roomId=5001;p.stats.end=10;}
    view.state.residents.at(-1).locked=true;
    await setupShelter(growth({...lifeConfig,worldLife:false},view)+trainingMode);
    await drive(done,'training control disabled');
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.match(await evaluate(`${panel}.getElementById('shelter-lifecycle-report').textContent`),/本项已满 2 人，七项全满 2 人，已锁定 1 人.*长期发展/);
    assert.deepEqual(await evaluate(`${events}.filter(e=>e.type==='shelter-check').at(-1).data.industrySnapshot.trainingCheck`),
      {completed:2,full:2,locked:1,missing:['长期发展']});
  });
  await t.test('长期发展：七项各六格三级，使用第15席并只读展开7天和30天库存',async()=>{
    const view=worldAcademyView();
    for(const room of view.state.rooms.filter(room=>room.type==='training'&&room.col===2))room.width=6;
    view.state.rooms=view.state.rooms.filter(room=>room.type!=='training'||room.col===2);
    for(const person of view.state.residents)if(person.roomId===5002)person.roomId=5001;
    await setupShelter(growth(lifeConfig,syncWorldLevel(view))+trainingMode);
    await drive(done,'existing training seats');
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.residentId,action.roomId])'),[['assign',199,5003]],await evaluate(growthText));
    assert.match(await evaluate(`${panel}.getElementById('shelter-lifecycle-report').textContent`),/训练室 42 格（三级 42 格）.*\/84 席/);
    assert.match(await evaluate(`${panel}.getElementById('shelter-lifecycle-report').textContent`),/基础生产练级：未满级在岗 \d+ 人.*6 小时/);
    await evaluate(`${panel}.getElementById('shelter-outlook-details').open=true`);
    const report=`${panel}.getElementById('shelter-outlook-plan').textContent`;
    await drive(`${report}.includes('检查快照')`,'outlook panel');
    assert.match(await evaluate(report),/训练室42格[\s\S]*第 7 天预计库存[\s\S]*第 30 天预计库存/);
    const summary=await evaluate(`${events}.find(entry=>entry.type==='shelter-check').data.industrySnapshot.life`);
    assert.equal(summary.population,200);assert.equal(summary.training.length,7);
    assert.equal(summary.training.reduce((total,row)=>total+row.top,0),42);
    assert.equal(Object.values(summary.jobs).reduce((total,count)=>total+count,0),summary.home);
    assert.equal(await evaluate('sm.calls.length'),1);
  });
  await t.test('长期发展：缺省开启，满属性家庭独立授权，手动关闭后刷新仍关闭',async()=>{
    const controls=`['world-life','world-family'].map(id=>${panel}.getElementById('shelter-'+id))`;
    await setupShelter(paused+growth({},worldLifeView()));
    assert.deepEqual(await evaluate(`${controls}.map(element=>element.checked)`),[true,false]);
    for(const checked of [true,false]){
      await evaluate(`${controls}.forEach(element=>element.checked=${checked});${growthSave}`);
      await reloadShelter();assert.deepEqual(await evaluate(`${controls}.map(element=>element.checked)`),[checked,checked]);
    }
    assert.deepEqual(await evaluate('sm.calls'),[]);
  });
  const checkGrowth=async(type,scrap,parts=0)=>{
    await drive(done,'world '+type);
    assert.deepEqual(await evaluate('sm.calls.map(action=>action.type)'),[type],await evaluate(`[${state}.note,${growthText}].join(' / ')`));
    assert.equal(await evaluate(pending),null);
    assert.deepEqual(await evaluate('[sm.view.state.resources.scrap,sm.view.state.resources.parts]'),[37907-scrap,26-parts]);
    assert.deepEqual(await evaluate(`(${state}.constructionLedger||[]).map(entry=>[entry.scrap,entry.parts])`),scrap?[[scrap,parts]]:[]);
  };
  const rushConfig={growthMode:'rush',worldStaff:false,worldLife:true,worldProduction:false,steelTarget:0};
  await t.test('大世界优化：保护范围和独立授权可保存，非法范围不得覆盖，刷新保留',async()=>{
    await setupShelter(growth()+`localStorage.setItem('arkengine:auto-expedition:enabled:v1','false');`);
    const key=`JSON.parse(localStorage.getItem('arkengine:auto-shelter:construction:v1'))`;
    const field=k=>`${panel}.getElementById('shelter-${k}')`;
    const settings=await evaluate(key);
    assert.equal(await evaluate(`${field('furnace-cycle')}.checked`),false);
    await evaluate(`${field('furnace-cycle')}.checked=true;`);
    await evaluate(`${field('growth-mode')}.value='rush';${field('rush-sleep')}.checked=true;
      ${field('level-all')}.checked=false;${field('protected-floors')}.value='14-9';${growthSave}`);
    assert.deepEqual(await evaluate(key),settings);
    await evaluate(`${field('protected-floors')}.value='12，14 至 16、15';${growthSave}`);
    await reloadShelter();
    assert.deepEqual(await evaluate(`[${field('growth-mode')}.value,${field('rush-sleep')}.checked,${field('level-all')}.checked,${key}.protectedFloors]`),
      ['rush',true,false,[12,14,15,16]]);
    assert.equal(await evaluate(`${field('protected-floors')}.value`),'12,14-16');
    assert.deepEqual(await evaluate(`[${field('furnace-cycle')}.checked,${key}.furnaceCycle]`),[true,true]);
    await evaluate(`${field('protected-floors')}.value='14 至';${growthSave}`);
    assert.deepEqual(await evaluate(`${key}.protectedFloors`),[12,14,15,16]);
    assert.deepEqual(await evaluate('sm.calls'),[]);
  });
  for(const mode of ['暂时禁用','持续禁用','费用变化'])await t.test('建设报价复核：'+mode+'时只复查未发出的本轮工程',async()=>{
    await setupShelter(growth(rushConfig,worldRushView())+`
      const openBuild=window.openConstruction;sm.openCount=0;
      window.openConstruction=(kind,target)=>{
        sm.openCount++;
        if('${mode}'==='费用变化')sm.wrongConstructionPrice=1;
        openBuild(kind,target);
        if('${mode}'==='持续禁用'||'${mode}'==='暂时禁用'&&sm.openCount===1)
          for(const b of document.querySelectorAll('[data-construction-dialog="build"] li button'))b.disabled=true;
      };`);
    if(mode==='暂时禁用')await checkGrowth('build',385);
    else{
      await drive(done,'blocked quotation');
      assert.deepEqual(await evaluate('sm.calls'),[]);
      assert.equal(await evaluate(pending),null);
    }
    assert.equal(await evaluate('sm.openCount'),mode==='费用变化'?1:2);
  });
  await t.test('大世界优化：极速首格按原生按钮确认，回执标记专层，五份报表均可展开',async()=>{
    await setupShelter(growth(rushConfig,worldRushView()));
    await checkGrowth('build',385);
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.room,c.floor,c.col])'),[['storage',33,2]]);
    assert.deepEqual(await evaluate(`${state}.rushFloors?.map(r=>r.floor)`),[33]);
    const reports=await evaluate(`['health','jobs','pupils','floors','points'].map(k=>{
      const details=${panel}.getElementById('shelter-'+k+'-details');details.open=true;details.ontoggle();
      return ${panel}.getElementById('shelter-'+k+'-plan').textContent;
    })`);
    [/累计阻塞/,/在家成人/,/全员满级/,/底部连续完整预留 3\/3/,/极速追级/].forEach((pattern,i)=>assert.match(reports[i],pattern));
    assert.equal(await evaluate('sm.calls.length'),1);
  });
  const rushSchedule=(v,rows)=>`
    localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify(${JSON.stringify({vaultNo:v.vaultNo,nextAt:0,
      note:'idle',rushFloors:[{vault:v.vaultNo,floor:33,signature:JSON.stringify(rows)}]})}));`;
  await t.test('专层接续：读取合并前的旧回执，从第三格续建同类并核对新归属',async()=>{
    const v=worldRushView(),s=v.state;
    s.rooms.push({...s.rooms.find(r=>r.id===2004),id:6100,col:2,type:'storage',width:2,floor:33,sleeping:false});
    syncWorldLevel(v);
    await setupShelter(growth(rushConfig,v)+rushSchedule(v,[[6100,'storage',2,1,1,false],[6101,'storage',3,1,1,false]])+
      'sm.mergeStorage=true;');
    await checkGrowth('build',416);
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.room,c.floor,c.col])'),[['storage',33,4]]);
    assert.deepEqual(await evaluate(`JSON.parse(${state}.rushFloors[0].signature)`),[[6100,'storage',2,3,1,false]]);
  });
  await t.test('专层接续：已在下挖时满层升三级，按原生报价扣款且不提前休眠',async()=>{
    const v=worldRushView(),s=v.state,template=s.rooms.find(r=>r.id===2004);
    s.rooms.push({...template,id:6100,type:'water',floor:33,col:2,level:2,width:6,sleeping:false});
    s.resources.parts=500;s.digging={floor:37,doneAt:v.serverTime+43200000};
    syncWorldLevel(v);
    assert.equal(v.progress.next-v.progress.score,2);
    await setupShelter(growth({...rushConfig,sleep:true},v)+rushSchedule(v,[[6100,'water',2,6,2,false]]));
    await drive(done,'upgrade during dig');
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.type,c.roomId])'),[['upgrade',6100]],await evaluate(`[${state}.note,${growthText}].join(' / ')`));
    assert.equal(await evaluate(pending),null);
    assert.deepEqual(await evaluate('[sm.view.state.resources.scrap,sm.view.state.resources.parts,sm.view.state.digging.floor]'),[34307,410,37]);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(e=>[e.scrap,e.parts])`),[[3600,90]]);
    assert.deepEqual(await evaluate(`JSON.parse(${state}.rushFloors[0].signature)`),[[6100,'water',2,6,3,false]]);
  });
  await t.test('专层接续：极寒前库存足够才确认续建，仍按实际楼层与新增负荷核价',async()=>{
    const v=worldRushView(),s=v.state;
    s.rooms.push({...s.rooms.find(r=>r.id===2004),id:6100,col:2,type:'water',width:3,floor:33,sleeping:false});
    v.env.disaster={type:'deep_freeze',prepEndsAt:v.serverTime+36000000,peakEndsAt:v.serverTime+54000000};
    s.resources.power=15000;
    syncWorldLevel(v);
    await setupShelter(growth({...rushConfig,worldClaims:true,dig:false},v)+rushSchedule(v,[[6100,'water',2,3,1,false]]));
    await checkGrowth('build',760);
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.room,c.floor,c.col])'),[['water',33,5]]);
  });
  await t.test('专层接续：下挖与其他楼层施工中，保留本页两种回执并只休眠已满级的空层',async()=>{
    const v=worldRushView(),s=v.state,template=s.rooms.find(r=>r.id===2004);
    s.rooms.push({...template,id:6100,type:'water',width:6,col:2,floor:33,level:3,sleeping:false},
      {...template,id:6101,type:'water',width:1,col:2,floor:32,sleeping:false},
      {...template,id:6102,type:'diner',width:1,col:2,floor:31,sleeping:false},
      {...template,id:6103,type:'power',width:1,col:2,floor:30,builtAt:v.serverTime+7200000});
    s.digging={floor:37,doneAt:v.serverTime+43200000};
    syncWorldLevel(v);
    // 25 层普通仓库也能升级，单独保护它，首轮只观察是否误发休眠。
    await setupShelter(growth({...rushConfig,build:false,sleep:true,protectedFloors:[25]},v)+rushSchedule(v,[[6100,'water',2,6,3,false]])+
      'sm.simulateSleep=true;sm.collapsedManagement=true;');
    await drive(done,'wait for receipt during dig');
    assert.deepEqual(await evaluate('sm.calls'),[]);
    for(const id of [6101,6102]){
      await evaluate(`fetch('/api/shelter').then(r=>r.json()).then(()=>true)`);
      await evaluate(`fetch('/api/shelter/action',{method:'POST',body:JSON.stringify({action:{type:'set_room_sleeping',roomId:${id},sleeping:true},
        idempotencyKey:crypto.randomUUID()})}).then(r=>r.json()).then(()=>true)`);
    }
    await evaluate(`clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock;`);
    await pulse();await drive(done,'sleep during dig',120);
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.roomId,c.sleeping])'),[[6101,true],[6102,true],[6100,true]],
      await evaluate(`[${state}.note,${growthText}].join(' / ')`));
    assert.equal(await evaluate(pending),null);
    assert.equal(await evaluate('sm.view.progress.score'),v.progress.score);
    assert.deepEqual(await evaluate(`${state}.constructionLedger||[]`),[]);
  });
  await t.test('大世界优化：排队核价期间免费补岗，保护层和扣费均不触碰',async()=>{
    const v=worldRushView();
    v.state.rooms.find(r=>r.id===2004).upgradeQueuedAt=v.serverTime-1;
    await setupShelter(growth({...rushConfig,worldStaff:true,protectedFloors:[4]},v)+
      `localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');`);
    await checkGrowth('assign',0);
    const [id,floor]=await evaluate('[sm.calls[0].residentId,sm.view.state.rooms.find(r=>r.id===sm.calls[0].roomId).floor]');
    assert.equal(id,200);assert.notEqual(floor,4);
    assert.equal(await evaluate('sm.view.state.rooms.find(r=>r.id===2004).upgradeQueuedAt'),v.serverTime-1);
  });
  await t.test('大世界优化：回收站整批待收时保留待命，清出一站后只提交一次免费补岗',async()=>{
    const view=worldRushView();
    for(const room of view.state.rooms.filter(r=>r.type==='scrap'))room.stored=189;
    await setupShelter(growth({...rushConfig,build:false,upgrade:false,dig:false,worldStaff:true,worldClaims:false},view)+
      `localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');`);
    await drive(done,'wait for recycling space');
    assert.deepEqual(await evaluate('sm.calls'),[],await evaluate(growthText));
    assert.equal(await evaluate(pending),null);
    await evaluate(`sm.view.state.rooms.find(r=>r.id===8).stored=0;clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock;`);
    await pulse();await checkGrowth('assign',0);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.residentId,a.roomId])'),[[200,8]]);
  });
  await t.test('大世界优化：废料零产量时先等整批收取，腾出一站后只去该站一次',async()=>{
    const view=worldRushView(),{rooms,residents}=view.state;
    const stations=rooms.filter(r=>r.type==='scrap');
    for(const room of stations)room.stored=189;
    for(const p of residents)if(stations.some(r=>r.id===p.roomId)){p.roomId=null;p.locked=true;}
    await setupShelter(growth({...rushConfig,build:false,upgrade:false,dig:false,worldStaff:true,worldClaims:false},view)+
      `localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');`);
    await drive(done,'hold recycling restart until a batch is collected');
    const jobs=await evaluate(`(()=>{const details=${panel}.getElementById('shelter-jobs-details');
      details.open=true;details.ontoggle();return ${panel}.getElementById('shelter-jobs-plan').textContent;})()`);
    assert.match(jobs,/回收站空岗 60 · 返岗预留 0 · 整批待收 60 · 仓容不足 0 · 可复核 0/);
    assert.deepEqual(await evaluate('sm.calls'),[],await evaluate(growthText));
    assert.equal(await evaluate(pending),null);
    await evaluate(`sm.view.state.rooms.find(r=>r.id===8).stored=0;clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock;`);
    await pulse();await checkGrowth('assign',0);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.residentId,a.roomId])'),[[200,8]]);
  });
  await t.test('大世界优化：增援人员保留返岗空席，已手动调走时按实际岗位重新补员',async()=>{
    for(const stillOnDuty of [true,false]){
      const view=worldRushView(),guard=view.state.residents.find(p=>p.roomId===4);
      guard.roomId=stillOnDuty?1:5;
      for(const room of view.state.rooms.filter(r=>r.type==='scrap'))room.stored=room.id===8?0:189;
      const campaign={roles:[],trips:[],attempts:[],heals:[],trainingRest:[],defense:[{id:guard.id,room:1,from:8,at:view.serverTime-60000}]};
      const record={vaultNo:view.vaultNo,nextAt:0,note:'核对增援原岗',campaign};
      await setupShelter(growth({...rushConfig,build:false,upgrade:false,dig:false,worldStaff:true,worldClaims:false},view)+
        `localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');
        localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify(${JSON.stringify(record)}));`);
      if(stillOnDuty){
        await drive(done,'leave last seat for returning guard');
        assert.deepEqual(await evaluate('sm.calls'),[],await evaluate(growthText));
        assert.equal(await evaluate(pending),null);
        const jobs=await evaluate(`(()=>{const details=${panel}.getElementById('shelter-jobs-details');
          details.open=true;details.ontoggle();return ${panel}.getElementById('shelter-jobs-plan').textContent;})()`);
        assert.match(jobs,/回收站空岗 12 · 返岗预留 1 · 整批待收 11 · 仓容不足 0 · 可复核 0/);
      }else{
        await checkGrowth('assign',0);
        assert.deepEqual(await evaluate('[sm.calls[0].residentId,sm.calls[0].roomId]'),[200,8]);
      }
    }
  });
  const parallelConfig={growthMode:'balanced',worldStaff:true,worldLife:true,worldProduction:false,worldClaims:false,steelTarget:0};
  const refitSetup=(changes={})=>growth({...parallelConfig,dig:false,upgrade:false,...changes},worldRefitView())+
    'sm.refit=true;sm.collapsedManagement=true;sm.fixtureSearch=location.search;';
  const refitRevisit=async(change='')=>{
    await evaluate(`clock+=60000;${change}sm.view.serverTime=clock;(${syncWorldLevel})(sm.view);sm.view.state.lastSettledAt=clock;
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({...${state},nextAt:0}));`);
    await reloadGrowth();await drive(done,'refit revisit',150);
  };
  const tidySetup=(direct,merge,{v,record}=mixedRushView())=>{
    return growth({...parallelConfig,growthMode:'rush',dig:false},v)+
      `sm.layout=true;sm.collapsedManagement=true;sm.fixtureSearch=location.search;sm.directMove=${direct};sm.mergeOnMove=${merge};
       localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');
       localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify(${JSON.stringify({vaultNo:v.vaultNo,nextAt:0,note:'idle',...record})}));`;
  };
  await t.test('整体布局：59–62 层无专层回执时只在楼层报告建议归拢',async()=>{
    const {v}=supplyRowsView();
    await setupShelter(tidySetup(true,true,{v,record:{}}));
    await drive(done,'manual supply preview',160);
    const report=await evaluate(`(()=>{
      const details=${panel}.getElementById('shelter-floors-details');details.open=true;details.ontoggle();
      return ${panel}.getElementById('shelter-floors-plan').textContent;
    })()`);
    assert.match(report,/59 层末尾净水站 #6101 → 62 层第 4 列/);
    assert.match(report,/60 层末尾餐厅 #6104 → 61 层第 4 列/);
    assert.match(report,/59 层 · [^\n]*无专层回执/);
    assert.equal(await evaluate('sm.calls.filter(c=>c.type==="move_room").length'),0);
    assert.equal(await evaluate(`${state}.rushFloors?.length||0`),0);
  });
  await t.test('全所空间：归拢空岗餐厅后释放旧楼层，刷新不会搬回',async()=>{
    const fixture=mixedRushView();
    fixture.record.rushFloors=fixture.record.rushFloors.slice(2);
    await setupShelter(tidySetup(true,true,fixture));
    await drive(done,'combine dining floors',160);
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.type,c.roomId,c.floor])'),[['move_room',6104,31]],await evaluate(growthText));
    assert.deepEqual(await evaluate(`${state}.rushFloors.map(r=>[r.floor,JSON.parse(r.signature)])`),[[31,[[6103,'diner',2,4,1,false]]]]);
    assert.equal(await evaluate(pending),null);
    await refitRevisit();
    assert.equal(await evaluate('sm.calls.filter(c=>c.type==="move_room").length'),1);
  });
  await t.test('1.20.50 极寒中自动归拢空岗混建，确认两层回执且没有扣料',async()=>{
    const {v}=mixedRushView();
    await setupShelter(tidySetup(true,true)+`
      sm.view.env.disaster={type:'deep_freeze',prepEndsAt:clock-3600000,peakEndsAt:clock+3600000};
      sm.view.state.resources.power=6000;
      localStorage.setItem('${budgetKey}',JSON.stringify({...JSON.parse(localStorage.getItem('${budgetKey}')),worldClaims:true,worldProduction:false}));`);
    await drive(done,'peak tidy',120);
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.type,c.roomId,c.floor])'),[['move_room',6101,32]],await evaluate(growthText));
    assert.deepEqual(await evaluate(`[33,32].map(f=>JSON.parse(${state}.rushFloors.find(r=>r.floor===f).signature))`),
      [[[6100,'power',2,1,1,false]],[[6102,'water',2,4,1,false]]]);
    assert.equal(await evaluate(pending),null);
    assert.deepEqual(await evaluate('[sm.view.progress.score,sm.view.state.resources.scrap,sm.view.state.resources.parts]'),
      [v.progress.score,v.state.resources.scrap,v.state.resources.parts]);
  });
  for(const direct of [true,false])await t.test('专层整理：'+(direct?'选择即移动并合并':'确认后移动并保留房号')+'，只发一次且两层继续归属',async()=>{
    const {v}=mixedRushView();
    await setupShelter(tidySetup(direct,direct));
    await drive(done,'tidy mixed layer',160);
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.type,c.roomId,c.floor,c.beforeRoomId])'),[['move_room',6101,32,null]],await evaluate(growthText));
    assert.equal(await evaluate(pending),null);
    assert.equal(await evaluate(`!!${state}.worldLayout`),false);
    assert.deepEqual(await evaluate(`[33,32].map(f=>JSON.parse(${state}.rushFloors.find(r=>r.floor===f).signature))`),
      [[[6100,'power',2,1,1,false]],direct?[[6102,'water',2,4,1,false]]:[[6102,'water',2,2,1,false],[6101,'water',4,2,1,false]]]);
    assert.deepEqual(await evaluate(`[sm.view.progress.score,sm.view.state.resources.scrap,sm.view.state.resources.parts,${state}.constructionLedger.length]`),
      [v.progress.score,v.state.resources.scrap,v.state.resources.parts,0]);
    await refitRevisit(`localStorage.setItem('${budgetKey}',JSON.stringify({...JSON.parse(localStorage.getItem('${budgetKey}')),worldStaff:false}));`);
    assert.deepEqual(await evaluate('sm.calls.slice(1).map(c=>[c.type,c.room,c.floor,c.col])'),[['build','water',32,6]],await evaluate(growthText));
  });
  await t.test('专层整理：原生目标选项缺失时不提交，短时跳过整理，不耽误其他计划',async()=>{
    await setupShelter(tidySetup(true,true)+'sm.omitMoveFloor=32;');
    await drive(done,'tidy without native destination',180);
    assert.deepEqual(await evaluate(actions),[]);
    assert.equal(await evaluate(pending),null);
    const defer=await evaluate("JSON.parse(sessionStorage.getItem('arkengine:auto-shelter:blocks:v1'))?.rows.find(r=>r.kind==='rushMove')?.retryAt>clock");
    assert.equal(defer,true,await evaluate(growthText));
    await refitRevisit('sm.omitMoveFloor=null;');
    assert.ok((await evaluate(actions)).length>0);
    assert.ok(!(await evaluate(actions)).includes('move_room'));
  });
  await t.test('专层整理：原生移动回执与复读不一致，刷新后保持原单和原归属',async()=>{
    await setupShelter(tidySetup(true,true)+'sm.layoutBadReceipt="move_room";');
    await drive(done,'tidy inconsistent receipt',160);
    assert.deepEqual(await evaluate(actions),['move_room']);
    assert.equal(await evaluate(`${pending}?.kind`),'layout');
    assert.deepEqual(await evaluate(`${state}.rushFloors`),mixedRushView().record.rushFloors);
    await refitRevisit();
    assert.deepEqual(await evaluate(actions),['move_room']);
    assert.equal(await evaluate(`${pending}?.kind`),'layout');
    assert.deepEqual(await evaluate(`${state}.rushFloors`),mixedRushView().record.rushFloors);
  });
  await t.test('五位并行：从空闲按回执填满，刷新不超开，独立房间完工后补位',async()=>{
    const v=worldSurplusView();
    v.state.rooms=v.state.rooms.filter(r=>![6051,6052,6053,6054].includes(r.id));
    await setupShelter(growth({...parallelConfig,dig:false,upgrade:true},syncWorldLevel(v))+
      `sm.fixtureSearch=location.search;localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');`);
    await drive(done,'first of five sites',200);
    for(let i=1;i<=5;i++){
      if(i>1){
        await evaluate(`clock=${state}.nextAt+1;sm.view.serverTime=clock;sm.view.state.lastSettledAt=clock;(${syncWorldLevel})(sm.view);`);
        await pulse();await drive(done,'scheduled construction '+i,160);
      }
      assert.deepEqual(await evaluate(actions),Array(i).fill('build'),await evaluate(growthText));
      assert.equal(await evaluate('new Set(sm.calls.map(a=>a.floor)).size'),i);
      assert.equal(await evaluate(pending),null);
      assert.equal(await evaluate(`${state}.constructionLedger.length`),i);
      if(i<5)assert.ok(await evaluate(`${state}.nextAt-clock<=15000`));
    }
    const active='sm.view.state.rooms.filter(r=>r.builtAt>clock||r.upgradeAt!=null).length';
    assert.equal(await evaluate(active),5);
    // reloadGrowth 自带两分钟模拟耗时，不能再叠加改造用例每轮的一分钟等待。
    // 第一次按原计划刷新，第二次模拟一项提前完工并立即核对新快照。
    await reloadGrowth();await drive(done,'reload with all five sites occupied',150);
    assert.equal(await evaluate('sm.calls.length'),5);
    assert.equal(await evaluate(active),5);
    await evaluate(`sm.view.state.rooms.find(r=>r.type==="battery_bank").builtAt=clock-1;
      sm.view.serverTime=clock;sm.view.state.lastSettledAt=clock;(${syncWorldLevel})(sm.view);
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({...${state},nextAt:0}));`);
    assert.equal(await evaluate(active),4);
    await reloadGrowth();await drive(done,'reload after one of five completes',150);
    assert.equal(await evaluate('sm.calls.length'),6,await evaluate(growthText));
    assert.equal(await evaluate(active),5);
    assert.equal(await evaluate(`${state}.constructionLedger.length`),6);
    assert.equal(await evaluate(pending),null);
  });
  const layoutSetup=(changes={})=>growth({...parallelConfig,dig:false,upgrade:false,...changes},worldLayoutView())+
    `sm.layout=true;sm.refit=true;sm.collapsedManagement=true;sm.fixtureSearch=location.search;
     localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');`;
  for(const type of ['scrap','hydroponics'])await t.test('整体布局：五格生产房腾空原层，刷新后核销，不额外建配套 '+type,async()=>{
    const v=partialShift(type);
    await setupShelter(layoutSetup()+`sm.view=${JSON.stringify(v)};sm.mergeOnMove=false;`);
    await drive(done,'reuse existing support',180);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.roomId,a.floor])'),[['move_room',8132,33]],await evaluate(growthText));
    assert.deepEqual(await evaluate(`[${state}.worldLayout?.target,${state}.worldLayout?.rows[0],sm.view.progress.score,${state}.constructionLedger.length]`),
      ['reuse',[],v.progress.score,0]);
    assert.equal(await evaluate('sm.view.state.residents.filter(p=>p.roomId===8132).length'),10);
    assert.equal(await evaluate(pending),null);
    await refitRevisit();
    assert.equal(await evaluate(`!!${state}.worldLayout`),false);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.room??a.roomId,a.floor])'),
      [['move_room',8132,33],['build','air_scrubber',36]]);
    assert.deepEqual(await evaluate('sm.view.state.rooms.filter(r=>r.floor===33&&r.col>=2).map(r=>[r.id,r.col,r.width]).sort()'),
      [[8132,3,5],[8133,2,1]]);
  });
  await t.test('全所空间：六格核聚变堆分流到有冷却塔的层，逐次刷新不重复扣费',async()=>{
    const v=fullShift('fusion_reactor','cooling_tower');
    await setupShelter(layoutSetup()+`sm.view=${JSON.stringify(v)};`);
    await drive(done,'reactor split',180);
    assert.deepEqual(await evaluate(actions),['split_room'],await evaluate(growthText));
    assert.equal(await evaluate(`${state}.worldLayout?.target`),'reuse');
    await refitRevisit();
    assert.deepEqual(await evaluate('sm.calls.slice(1).map(a=>[a.type,a.floor])'),[['move_room',33]],await evaluate(growthText));
    for(let i=0;i<6;i++)await refitRevisit();
    assert.deepEqual(await evaluate(actions),['split_room','move_room',...Array(6).fill('auto_merge')],await evaluate(growthText));
    assert.equal(await evaluate(pending),null);
    assert.deepEqual(await evaluate('sm.view.state.rooms.filter(r=>r.type==="fusion_reactor").map(r=>[r.floor,r.width,r.level,!!r.separate]).sort()'),
      [[32,5,3,false],[33,1,3,false]]);
    assert.deepEqual(await evaluate(`[sm.view.progress.score,${state}.constructionLedger.length]`),[v.progress.score,0]);
    await refitRevisit();
    assert.equal(await evaluate(`!!${state}.worldLayout`),false);
  });
  await t.test('全所空间：五格聚变堆与原塔保留，分流后只在接收层补塔、补岗',async()=>{
    const v=fullShift('fusion_reactor',null,true);
    await setupShelter(layoutSetup()+`sm.view=${JSON.stringify(v)};`);
    await drive(done,'reactor diversion',180);
    assert.deepEqual(await evaluate(actions),['split_room'],await evaluate(growthText));
    const space=await evaluate(`${events}.filter(e=>e.type==='shelter-check'&&e.data.industrySnapshot?.planning?.space).at(-1)?.data.industrySnapshot.planning.space`);
    assert.ok(space?.fullProduction>0&&space.fullProduction<=space.production);
    for(let i=0;i<7;i++)await refitRevisit();
    assert.deepEqual(await evaluate('sm.calls.slice(7).map(a=>[a.type,a.room,a.floor,a.col])'),[['build','cooling_tower',33,3]],await evaluate(growthText));
    await refitRevisit('clock=sm.view.state.rooms.at(-1).builtAt+1000;');
    assert.deepEqual(await evaluate('sm.calls.slice(8).map(a=>[a.type,a.roomId===sm.view.state.rooms.at(-1).id])'),[['assign',true]],await evaluate(growthText));
    assert.equal(await evaluate('sm.view.state.rooms.find(r=>r.id===9981).col'),6);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(r=>r.scrap)`),[780]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('全所空间：过热炉分一格到已有冷却塔与四格发电站的楼层，补满且不新建',async()=>{
    const v=fullShift('smelter','cooling_tower',true),s=v.state;
    const power={...s.rooms.find(r=>r.id===2004),id:9201,type:'power',floor:33,col:3,width:4,level:3,invested:{scrap:12100,parts:30}};
    s.rooms.push(power);
    s.residents.find(p=>p.roomId===3).roomId=power.id;
    syncWorldLevel(v);
    await setupShelter(layoutSetup()+`sm.view=${JSON.stringify(v)};`);
    await drive(done,'reuse cooled supply line',180);
    assert.deepEqual(await evaluate(actions),['split_room'],await evaluate(growthText));
    assert.deepEqual(await evaluate(`[${state}.worldLayout?.target,${state}.worldLayout?.dest]`),['reuse',33]);
    for(let i=0;i<6;i++)await refitRevisit();
    assert.deepEqual(await evaluate(actions),['split_room','move_room',...Array(5).fill('auto_merge')],await evaluate(growthText));
    assert.deepEqual(await evaluate('sm.view.state.rooms.filter(r=>r.floor===33&&r.col>=2).sort((a,b)=>a.col-b.col).map(r=>[r.type,r.col,r.width,!!r.separate])'),
      [['cooling_tower',2,1,false],['power',3,4,false],['smelter',7,1,false]]);
    assert.deepEqual(await evaluate(`[sm.view.progress.score,${state}.constructionLedger.length]`),[v.progress.score,0]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('设施联动：两间三连温室整间移动，刷新后补建第 5 列餐厅且只付一次',async()=>{
    const v=fullShift('hydroponics'),s=v.state,left=s.rooms.find(r=>r.id===8132);
    Object.assign(left,{width:3,invested:{scrap:14301,parts:46}});
    s.rooms.push({...left,id:9756,col:5,stored:0,invested:{scrap:13000,parts:45}});
    for(const p of s.residents.filter(p=>p.roomId===8132).slice(6))p.roomId=9756;
    await setupShelter(layoutSetup()+`sm.view=${JSON.stringify(syncWorldLevel(v))};sm.mergeOnMove=false;`);
    await drive(done,'move greenhouse crew',180);
    assert.deepEqual(await evaluate(actions),['move_room'],await evaluate(growthText));
    assert.equal(await evaluate(`${state}.worldLayout?.whole`),9756);
    assert.equal(await evaluate('sm.view.state.residents.filter(p=>p.roomId===9756).length'),6);
    await refitRevisit();
    assert.deepEqual(await evaluate('sm.calls.slice(1).map(a=>[a.type,a.room,a.floor,a.col])'),[['build','diner',32,5]],await evaluate(growthText));
    await refitRevisit('clock=sm.view.state.rooms.at(-1).builtAt+1000;');
    assert.deepEqual(await evaluate(actions),['move_room','build','assign'],await evaluate(growthText));
    assert.equal(await evaluate(`${state}.constructionLedger.length`),1);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('全所空间：满层温室分流后只建一间餐厅，完工回读后补岗',async()=>{
    const v=fullShift('hydroponics');
    await setupShelter(layoutSetup()+`sm.view=${JSON.stringify(v)};`);
    await drive(done,'greenhouse split',180);
    assert.deepEqual(await evaluate(actions),['split_room'],await evaluate(growthText));
    for(let i=0;i<8;i++)await refitRevisit();
    assert.deepEqual(await evaluate('sm.calls.slice(8).map(a=>[a.type,a.room,a.floor,a.col])'),[['build','diner',32,7]],await evaluate(growthText));
    await refitRevisit('clock=sm.view.state.rooms.at(-1).builtAt+1000;');
    assert.deepEqual(await evaluate('sm.calls.slice(9).map(a=>[a.type,a.roomId===sm.view.state.rooms.at(-1).id])'),[['assign',true]],await evaluate(growthText));
    assert.equal(await evaluate(`${state}.constructionLedger.length`),1);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('配套选址：医疗层只剩末格时，武器工坊另开可接改装台的楼层',async()=>{
    await setupShelter(layoutSetup()+trainingMode+`
      const cfg='arkengine:auto-shelter:campaign:v1';
      localStorage.setItem(cfg,JSON.stringify({...JSON.parse(localStorage.getItem(cfg)),training:false,surplusGear:true}));
      sm.view.env.unlockedTechs.push('tech_mod_bench');
      const rooms=sm.view.state.rooms;
      rooms.push({...rooms.find(r=>r.id===2004),type:'medbay',floor:36,id:8136,col:2,width:5});
      (${syncWorldLevel})(sm.view);sm.ui20261208=true;`);
    await drive(done,'new paired armory',180);
    assert.deepEqual(await evaluate('sm.calls.filter(a=>a.type==="build").map(a=>[a.room,a.floor,a.col])'),
      [['armory',37,2]],await evaluate(growthText));
    assert.equal(await evaluate(pending),null);
  });
  await t.test('改造备选：保留塔工来源，换空层搬迁，刷新回读后只付一座塔',async()=>{
    await setupShelter(layoutSetup()+`
      for(const p of sm.view.state.residents)if(![8131,8132].includes(p.roomId))p.locked=true;
      Object.assign(sm.view.state.residents.find(p=>p.id===56),{locked:false,roomId:8131});`);
    await drive(done,'split with alternate destination',180);
    assert.deepEqual(await evaluate(actions),['split_room'],await evaluate(growthText));
    assert.equal(await evaluate(`${state}.worldLayout?.dest`),33);
    await refitRevisit();
    assert.deepEqual(await evaluate('sm.calls.slice(1).map(a=>[a.type,a.floor])'),[['move_room',33]],await evaluate(growthText));
    for(let i=0;i<6;i++)await refitRevisit();
    assert.deepEqual(await evaluate(actions),['split_room','move_room',...Array(6).fill('auto_merge')],await evaluate(growthText));
    assert.deepEqual(await evaluate('sm.view.state.rooms.filter(r=>r.type==="scrap"&&[31,32,33].includes(r.floor)).map(r=>[r.floor,r.width,r.level]).sort()'),
      [[31,4,3],[32,5,3],[33,1,3]]);
    await refitRevisit();
    assert.deepEqual(await evaluate('sm.calls.slice(8).map(a=>[a.type,a.room,a.floor,a.col])'),[['build','cooling_tower',32,7]],await evaluate(growthText));
    await refitRevisit('clock=sm.view.state.rooms.at(-1).builtAt+1000;');
    assert.equal(await evaluate('sm.calls.at(-1).type'),'assign',await evaluate(growthText));
    assert.equal(await evaluate('sm.calls.at(-1).roomId===sm.view.state.rooms.at(-1).id'),true);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(r=>r.scrap)`),[650]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('工坊配套：有服装改装台仍按第二座报价补武器工坊，刷新后继续六档单',async()=>{
    await setupShelter(layoutSetup()+trainingMode+`
      const cfg='arkengine:auto-shelter:campaign:v1';
      localStorage.setItem(cfg,JSON.stringify({...JSON.parse(localStorage.getItem(cfg)),training:false,surplusGear:true}));
      sm.view.env.unlockedTechs.push('tech_mod_bench');
      const main=sm.view.state.rooms.find(r=>r.id===8132);
      Object.assign(main,{type:'armory',width:5,stored:0});
      sm.view.state.rooms.push({...structuredClone(main),id:8133,floor:33,type:'tailor'},
        {...structuredClone(main),id:9321,floor:33,col:7,type:'mod_bench',width:1,level:1});
      const crew=sm.view.state.residents.filter(p=>p.roomId===8132);
      for(const p of crew.slice(3,6))p.roomId=8133;
      for(const p of crew.slice(6))Object.assign(p,{roomId:null,locked:true});
      (${syncWorldLevel})(sm.view);sm.ui20261208=true;`);
    const before=await evaluate('sm.view.state.resources.scrap');
    await drive(done,'pair second workshop',180);
    const benches='sm.calls.filter(a=>a.type==="build"&&a.room==="mod_bench")';
    assert.deepEqual(await evaluate(benches+'.map(a=>[a.floor,a.col])'),[[32,7]],await evaluate(growthText));
    assert.equal(await evaluate('sm.view.state.resources.scrap+sm.calls.filter(a=>a.type==="craft").reduce((n,a)=>n+(a.outfitStat?5880:3920),0)'),before-1080);
    assert.equal(await evaluate(pending),null);
    await refitRevisit('clock=sm.view.state.rooms.find(r=>r.type==="mod_bench"&&r.floor===32).builtAt+1000;');
    assert.equal(await evaluate(benches+'.length'),1);
    assert.equal(await evaluate('sm.view.state.rooms.find(r=>r.id===8132).craft?.tier'),6);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('原塔升档：先核对原塔升级和扣费，完工刷新后才提交堆升级',async()=>{
    const v=towerUpgradeView();
    await setupShelter(growth({...parallelConfig,growthMode:'rush',dig:false,protectedFloors:[26]},v)+
      `sm.refit=true;sm.collapsedManagement=true;sm.fixtureSearch=location.search;
      localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');`);
    await drive(done,'upgrade active cooling tower',180);
    const requests='sm.calls.map(c=>[c.type,c.roomId])';
    assert.deepEqual(await evaluate(requests),[['upgrade',8999]],await evaluate(growthText));
    assert.ok(await evaluate('sm.view.state.rooms.find(r=>r.id===8999).upgradeAt>clock'));
    assert.equal(await evaluate('sm.view.state.resources.scrap'),v.state.resources.scrap-1625);
    assert.equal(await evaluate('sm.view.state.resources.parts'),v.state.resources.parts);
    assert.equal(await evaluate(pending),null);
    await refitRevisit();
    assert.deepEqual(await evaluate(requests),[['upgrade',8999]],await evaluate(growthText));
    await refitRevisit('const tower=sm.view.state.rooms.find(r=>r.id===8999);clock=tower.upgradeAt+1000;tower.level=2;tower.upgradeAt=null;');
    assert.deepEqual(await evaluate(requests),[['upgrade',8999],['upgrade',8131]],await evaluate(growthText));
    assert.ok(await evaluate('sm.view.state.rooms.find(r=>r.id===8131).upgradeAt>clock'));
    assert.equal(await evaluate('sm.view.state.resources.scrap'),v.state.resources.scrap-1625-13200);
    assert.equal(await evaluate('sm.view.state.resources.parts'),v.state.resources.parts-30);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(r=>[r.scrap,r.parts])`),[[1625,0],[13200,30]]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('主动配套：温室右侧补餐厅，完工后补岗且不重复施工',async()=>{
    const v=greenhouseFloor();
    await setupShelter(growth({...parallelConfig,dig:false,upgrade:false},v)+`
      sm.refit=true;sm.collapsedManagement=true;sm.fixtureSearch=location.search;sm.ui20261208=true;
      localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');`);
    await drive(done,'greenhouse and diner',180);
    const builds='sm.calls.filter(a=>a.type==="build").map(a=>[a.room,a.floor,a.col])';
    const diner='sm.view.state.rooms.find(r=>r.type==="diner"&&r.floor===31)';
    assert.deepEqual(await evaluate(builds),[['diner',31,3]],await evaluate(growthText));
    const paid=await evaluate('sm.view.state.resources.scrap');
    assert.ok(paid<v.state.resources.scrap);
    assert.equal(await evaluate(pending),null);
    await refitRevisit(`clock=${diner}.builtAt+1000;`);
    assert.equal(await evaluate(`sm.view.state.residents.filter(p=>p.roomId===${diner}.id).length`),1,await evaluate(growthText));
    assert.equal(await evaluate('sm.view.state.resources.scrap'),paid);
    assert.deepEqual(await evaluate(builds),[['diner',31,3]]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('六档备件：缺件时先建炉旁发电站，完工调岗且不重复付费',async()=>{
    const v=gearPartsView();
    await setupShelter(growth({...parallelConfig,dig:false,upgrade:false},v)+trainingMode+`
      sm.refit=true;sm.collapsedManagement=true;sm.fixtureSearch=location.search;sm.ui20261208=true;
      localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');
      const cfg='arkengine:auto-shelter:campaign:v1';
      localStorage.setItem(cfg,JSON.stringify({...JSON.parse(localStorage.getItem(cfg)),training:false,surplusGear:true}));`);
    await drive(done,'smelter supply for gear',180);
    const builds='sm.calls.filter(a=>a.type==="build").map(a=>[a.room,a.floor,a.col])';
    const power='sm.view.state.rooms.find(r=>r.type==="power"&&r.floor===26)';
    assert.deepEqual(await evaluate(builds),[['power',26,3]],await evaluate(growthText));
    const paid=await evaluate('sm.view.state.resources.scrap');
    assert.ok(paid<v.state.resources.scrap);
    assert.equal(await evaluate(pending),null);
    await refitRevisit(`clock=${power}.builtAt+1000;`);
    assert.equal(await evaluate(`sm.view.state.residents.filter(p=>p.roomId===${power}.id).length`),1,await evaluate(growthText));
    assert.equal(await evaluate('sm.view.state.resources.scrap'),paid);
    assert.deepEqual(await evaluate(builds),[['power',26,3]]);
    assert.equal(await evaluate('sm.calls.some(c=>c.type==="craft")'),false);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('预留散热：先建塔、回读后调岗，再按三级报价升级核聚变堆',async()=>{
    const v=warmReactorView();
    await setupShelter(growth({...parallelConfig,growthMode:'rush',dig:false,protectedFloors:[26]},v)+
      `sm.refit=true;sm.collapsedManagement=true;sm.fixtureSearch=location.search;
      localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');`);
    await drive(done,'cooling before fusion upgrade',180);
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.type,c.room,c.floor,c.col])'),[['build','cooling_tower',31,3]],await evaluate(growthText));
    assert.equal(await evaluate('sm.view.state.resources.scrap'),v.state.resources.scrap-650);
    await refitRevisit('clock=sm.view.state.rooms.find(r=>r.type==="cooling_tower"&&r.floor===31).builtAt+1000;');
    assert.equal(await evaluate('sm.view.state.residents.filter(p=>p.roomId===sm.view.state.rooms.find(r=>r.type==="cooling_tower"&&r.floor===31).id).length'),1,await evaluate(growthText));
    if(!await evaluate('sm.calls.some(a=>a.type==="upgrade")'))await refitRevisit();
    assert.deepEqual(await evaluate('sm.calls.filter(c=>c.type==="upgrade").map(c=>c.roomId)'),[8131],await evaluate(growthText));
    assert.ok(await evaluate('sm.view.state.rooms.find(r=>r.id===8131).upgradeAt>clock'));
    assert.equal(await evaluate('sm.view.state.resources.parts'),v.state.resources.parts-15);
    assert.equal(await evaluate('sm.calls.filter(c=>c.type==="build"&&c.room==="cooling_tower").length'),1);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('工坊完工：极寒预报下短留主工坊，其他工坊接单，施工位释放后回读先拆分',async()=>{
    await setupShelter(layoutSetup({growthMode:'rush',worldClaims:true})+trainingMode+`
      const cfg='arkengine:auto-shelter:campaign:v1';
      localStorage.setItem(cfg,JSON.stringify({...JSON.parse(localStorage.getItem(cfg)),training:false,surplusGear:true}));
      const v=sm.view,s=v.state,main=s.rooms.find(r=>r.id===8132);
      v.env.unlockedTechs.push('tech_mod_bench');
      v.env.disaster={type:'deep_freeze',prepEndsAt:clock+36*3600000,peakEndsAt:clock+41*3600000};
      s.resources.parts=500;
      Object.assign(main,{type:'armory',stored:0});
      for(const p of s.residents.filter(p=>p.roomId===8132).slice(3))p.roomId=null;
      for(const p of s.residents)if(p.roomId!==8132)p.locked=true;
      for(const r of s.rooms)if(r.upgradeQueuedAt!=null){r.upgradeQueuedAt=null;r.upgradeAt=clock+1800000;}
      s.rooms.push({...s.rooms.find(r=>r.id===2004),id:8135,type:'storage',col:2,floor:35,builtAt:clock+240000},
        {...main,id:8133,floor:33,width:1},{...main,id:9321,floor:33,col:3,type:'mod_bench',width:1,level:1});
      Object.assign(s.residents.find(r=>r.roomId===null),{roomId:8133,locked:false});
      (${syncWorldLevel})(v);sm.ui20261208=true;`);
    await drive(done,'reserve workshop until construction finishes',180);
    assert.equal(await evaluate('sm.view.state.rooms.find(r=>r.id===8133).craft?.tier'),6,await evaluate(growthText));
    assert.equal(await evaluate('!!sm.view.state.rooms.find(r=>r.id===8132).craft'),false);
    assert.equal(await evaluate('sm.calls.some(a=>a.type==="split_room")'),false);
    assert.equal(await evaluate(pending),null);
    const forecast=`${panel}.getElementById('shelter-world-plan').textContent`;
    await evaluate(`${panel}.getElementById('shelter-world-details').open=true`);
    await drive(`${forecast}.includes('检查快照')`,'open workshop support report');
    assert.match(await evaluate(forecast),/32 层武器工坊.*改装台.*施工位即将释放/);
    assert.match(await evaluate(growthText),/10 分钟内腾出施工位/);
    await refitRevisit('clock=sm.view.state.rooms.find(r=>r.id===8135).builtAt+1000;');
    assert.equal(await evaluate('sm.calls.at(-1)?.type'),'split_room',await evaluate(growthText));
    assert.equal(await evaluate('sm.calls.filter(a=>a.type==="craft").length'),1);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('设施联动：改装台指定首格在满层工坊先腾位，跨刷新建台',async()=>{
    await setupShelter(layoutSetup({worldPriority:'mod_bench'})+trainingMode+`
      const cfg='arkengine:auto-shelter:campaign:v1';
      localStorage.setItem(cfg,JSON.stringify({...JSON.parse(localStorage.getItem(cfg)),training:false,surplusGear:true}));
      const v=sm.view,s=v.state,main=s.rooms.find(r=>r.id===8132);
      v.env.unlockedTechs.push('tech_mod_bench');
      s.resources.parts=500;
      Object.assign(main,{type:'armory',stored:0});
      for(const p of s.residents.filter(p=>p.roomId===8132).slice(3))p.roomId=null;
      for(const p of s.residents)if(p.roomId!==8132)p.locked=true;
      (${syncWorldLevel})(v);sm.ui20261208=true;`);
    await drive(done,'priority bench split',180);
    assert.deepEqual(await evaluate(actions),['split_room'],await evaluate(growthText));
    for(let i=0;i<8;i++)await refitRevisit();
    assert.deepEqual(await evaluate('sm.calls.slice(8).map(a=>[a.type,a.room,a.floor,a.col])'),[['build','mod_bench',32,7]],await evaluate(growthText));
    assert.equal(await evaluate(`${state}.constructionLedger.length`),1);
    assert.equal(await evaluate(pending),null);
  });
  for(const cold of [false,true,2])await t.test((cold===2?'1.20.49 峰中生产优先':cold?'临峰生产优先':'全员六档')+'：两类六连工坊各三人，连续改造共用一层，回读后四间独立下单',async()=>{
    await setupShelter(layoutSetup(cold?{growthMode:'rush',worldClaims:true,...(cold===2?{peakProduction:true}:{})}:{})+trainingMode+`
      if(${cold}){
        sm.view.env.disaster={type:'deep_freeze',prepEndsAt:clock+${cold===2?-8.4:3.75}*3600000,peakEndsAt:clock+${cold===2?39.6:51.75}*3600000};
        sm.view.state.resources.power=93870;
      }
      const cfg='arkengine:auto-shelter:campaign:v1';
      localStorage.setItem(cfg,JSON.stringify({...JSON.parse(localStorage.getItem(cfg)),training:false,surplusGear:true}));
      sm.view.env.unlockedTechs.push('tech_mod_bench');
      const main=sm.view.state.rooms.find(r=>r.id===8132);
      Object.assign(main,{type:'armory',stored:0});
      sm.view.state.rooms.push({...structuredClone(main),id:8133,floor:33,type:'tailor'});
      const crew=sm.view.state.residents.filter(p=>p.roomId===8132);
      for(const p of crew.slice(3,6))p.roomId=8133;
      for(const p of crew.slice(6))Object.assign(p,{roomId:null,locked:true});
      (${syncWorldLevel})(sm.view);sm.ui20261208=true;`);
    await drive(done,'start two workshops',180);
    for(const type of ['armory','tailor']){
      // 第二轮在上一座改装台及并行仓库完工后开始，刷新时连同两项分数一起结算。
      if(type==='tailor')await refitRevisit('clock=Math.max(sm.view.state.rooms.at(-1).builtAt,sm.view.state.rooms.find(r=>r.id===6053).builtAt)+1000;');
      assert.equal(await evaluate('sm.calls.at(-1)?.type'),'split_room',await evaluate(growthText));
      for(const step of ['move_room',...Array(6).fill('auto_merge'),'build']){
        await refitRevisit();
        assert.equal(await evaluate('sm.calls.at(-1)?.type'),step,await evaluate(growthText));
        assert.equal(await evaluate(pending),null);
      }
      assert.equal(await evaluate('sm.calls.at(-1).room'),'mod_bench');
      assert.equal(await evaluate(`!!${state}.worldLayout`),false);
    }
    await refitRevisit('clock=sm.view.state.rooms.at(-1).builtAt+1000;');
    assert.deepEqual(await evaluate('sm.calls.filter(a=>a.type==="move_room").map(a=>a.floor)'),[34,34]);
    assert.deepEqual(await evaluate(`sm.view.state.rooms.filter(r=>['armory','tailor'].includes(r.type)).map(r=>[
      r.floor,r.width,r.level,sm.view.state.residents.filter(p=>p.roomId===r.id).length,r.craft?.tier]).sort((a,b)=>a[0]-b[0])`),
      [[32,5,3,2,6],[33,5,3,2,6],[34,1,3,1,6],[34,1,3,1,6]],
      await evaluate(`[${growthText},${state}.note,(sm.view.env.disaster?.prepEndsAt-clock)/3600000,sm.calls.map(a=>a.type)].join(' / ')`));
    assert.equal(await evaluate('sm.calls.filter(a=>a.type==="craft").length'),4);
    assert.equal(await evaluate('sm.calls.filter(a=>a.type==="build"&&a.room==="mod_bench").length'),2);
    const samples=await evaluate(`${state}.constructionLedger.filter(e=>e.timing).map(e=>[e.timing.lo,e.timing.hi,!!e.timing.bench])`);
    assert.equal(samples.length,4);
    assert.equal(samples.filter(s=>s[2]).length,2);
    assert.ok(samples.every(([lo,hi])=>lo>0&&lo<=3600000&&hi>=3600000));
    assert.equal(await evaluate(pending),null);
  });
  for(const type of ['armory','tailor'])await t.test('全员六档：'+type+'满层调整经刷新核对，改装台只付一次且两间均可制作',async()=>{
    await setupShelter(layoutSetup()+trainingMode+`
      const cfg='arkengine:auto-shelter:campaign:v1';
      localStorage.setItem(cfg,JSON.stringify({...JSON.parse(localStorage.getItem(cfg)),training:false,surplusGear:true}));
      sm.view.env.unlockedTechs.push('tech_mod_bench');
      Object.assign(sm.view.state.rooms.find(r=>r.id===8132),{type:'${type}',stored:0});
      sm.ui20261208=true;`);
    await drive(done,'start gear split',180);
    assert.deepEqual(await evaluate(actions),['split_room'],await evaluate(growthText));
    for(const step of ['move_room',...Array(6).fill('auto_merge'),'build']){
      await refitRevisit();
      assert.equal(await evaluate('sm.calls.at(-1).type'),step,await evaluate(growthText));
      assert.equal(await evaluate(pending),null);
    }
    assert.equal(await evaluate('sm.calls.at(-1).room'),'mod_bench');
    assert.equal(await evaluate(`!!${state}.worldLayout`),false);
    await refitRevisit('clock=sm.view.state.rooms.at(-1).builtAt+1000;');
    assert.equal(await evaluate("sm.calls.filter(a=>a.type==='craft'&&a.tier===6).length"),2,await evaluate(growthText));
    assert.equal(await evaluate("sm.calls.filter(a=>a.type==='build'&&a.room==='mod_bench').length"),1);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('过热分流浏览器：五连炉按原生拆分、移动、合并和新塔回执接续，不动原塔',async()=>{
    await setupShelter(layoutSetup({protectedFloors:[31]})+`sm.view=${JSON.stringify(hotSmelterView())};`);
    await drive(done,'hot split',150);
    assert.deepEqual(await evaluate(actions),['split_room'],await evaluate(growthText));
    for(const step of ['move_room',...Array(5).fill('auto_merge'),'build']){
      await refitRevisit();
      assert.equal(await evaluate('sm.calls.at(-1).type'),step,await evaluate(growthText));
      assert.equal(await evaluate(pending),null);
    }
    assert.equal(await evaluate('sm.calls.length'),8);
    assert.equal(await evaluate('sm.view.state.rooms.find(r=>r.id===9981)?.col'),6);
    assert.equal(await evaluate('sm.calls.at(-1).room'),'cooling_tower');
    assert.equal(await evaluate(`!!${state}.worldLayout`),false);
    await refitRevisit('clock=sm.view.state.rooms.at(-1).builtAt+1000;');
    assert.equal(await evaluate('sm.calls.at(-1).roomId===sm.view.state.rooms.at(-1).id'),true);
  });
  await t.test('六连改造：三级满员带存量，逐次刷新搬一格并回两层，加塔补岗只付一次',async()=>{
    await setupShelter(layoutSetup());
    await drive(done,'six wide split',150);
    assert.deepEqual(await evaluate(actions),['split_room'],await evaluate(growthText));
    assert.equal(await evaluate(`${state}.worldLayout?.phase`),'split');
    await refitRevisit();
    assert.deepEqual(await evaluate('sm.calls.slice(1).map(a=>[a.type,a.floor,a.beforeRoomId])'),[['move_room',31,null]],await evaluate(growthText));
    for(let i=0;i<6;i++){
      await refitRevisit();
      assert.equal(await evaluate('sm.calls['+(2+i)+']?.type'),'auto_merge',await evaluate(growthText));
      assert.equal(await evaluate(pending),null);
    }
    assert.equal(await evaluate('sm.view.progress.score'),worldLayoutView().progress.score);
    assert.deepEqual(await evaluate('sm.view.state.rooms.filter(r=>[31,32].includes(r.floor)&&r.type==="scrap").map(r=>[r.floor,r.width,r.level,!!r.separate,sm.view.state.residents.filter(p=>p.roomId===r.id).length]).sort()'),
      [[31,5,3,false,3],[32,5,3,false,10]]);
    assert.equal(await evaluate('Math.round(sm.view.state.rooms.filter(r=>[31,32].includes(r.floor)).reduce((n,r)=>n+r.stored,0)*10)'),24);
    await refitRevisit();
    assert.deepEqual(await evaluate('sm.calls.slice(8).map(a=>[a.type,a.room,a.floor,a.col])'),[['build','cooling_tower',32,7]],await evaluate(growthText));
    assert.equal(await evaluate(`!!${state}.worldLayout`),false);
    await refitRevisit('clock=sm.view.state.rooms.at(-1).builtAt+1000;');
    assert.deepEqual(await evaluate(actions),['split_room','move_room',...Array(6).fill('auto_merge'),'build','assign'],await evaluate(growthText));
    assert.equal(await evaluate('sm.calls.at(-1).roomId===sm.view.state.rooms.at(-1).id'),true);
    assert.equal(await evaluate('sm.view.progress.score'),worldLayoutView().progress.score+1);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(r=>r.scrap)`),[650]);
    assert.equal(await evaluate(pending),null);
  });
  for(const key of ['stored','scrap','parts'])await t.test('六连改造：拆分丢失 '+key+' 时保留原单，刷新不搬迁或重发',async()=>{
    await setupShelter(layoutSetup()+`sm.layoutLoss='${key}';`);
    await drive(waiting,'split lost '+key,200);
    assert.deepEqual(await evaluate(actions),['split_room']);
    assert.equal(await evaluate(`${pending}.kind`),'layout');
    await refitRevisit('clock+=3600000;');
    assert.deepEqual(await evaluate(actions),['split_room']);
    assert.equal(await evaluate(`${pending}.kind`),'layout');
    assert.equal(await evaluate(`!!${state}.worldLayout`),false);
  });
  await t.test('六连改造：拆分格受损按原生折扣报价维修，原单清除后继续移动',async()=>{
    await setupShelter(layoutSetup({upgrade:true})+'sm.repairFactor=.75;');
    await drive(done,'split before damage',200);
    assert.deepEqual(await evaluate(actions),['split_room']);
    await refitRevisit('sm.view.state.rooms.find(r=>r.floor===32&&r.separate).damaged=true;');
    assert.deepEqual(await evaluate(actions),['split_room','repair_room'],await evaluate(growthText));
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(r=>[r.scrap,r.parts])`),[[270,7]]);
    assert.equal(await evaluate(`${state}.worldLayout.phase`),'split');
    assert.equal(await evaluate(pending),null);
    await refitRevisit();
    assert.deepEqual(await evaluate(actions),['split_room','repair_room','move_room'],await evaluate(growthText));
  });
  for(const goal of ['water','air_scrubber'])await t.test('六连改造：合并后同轮转入 '+goal+' 补岗或指定首格',async()=>{
    await setupShelter(layoutSetup());
    await drive(done,'split before '+goal,200);
    for(let i=1;i<8;i++)await refitRevisit();
    const steps=['split_room','move_room',...Array(6).fill('auto_merge')];
    assert.deepEqual(await evaluate(actions),steps);
    await refitRevisit(goal==='water'?'for(const p of sm.view.state.residents)if(p.id%4===3&&p.id<=143)p.roomId=null;':
      `{const k='arkengine:auto-shelter:construction:v1';localStorage.setItem(k,JSON.stringify({...JSON.parse(localStorage.getItem(k)),worldPriority:'air_scrubber'}));}`);
    assert.deepEqual(await evaluate(actions),[...steps,goal==='water'?'assign':'build'],await evaluate(growthText));
    assert.equal(await evaluate('sm.calls.at(-1).room??sm.view.state.rooms.find(r=>r.id===sm.calls.at(-1).roomId)?.type'),goal);
    assert.equal(await evaluate(`!!${state}.worldLayout`),false);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('六连改造：拆分后收益消失，逐次恢复原层且不会立刻重拆',async()=>{
    await setupShelter(layoutSetup());
    await drive(done,'split before recheck',150);
    assert.deepEqual(await evaluate(actions),['split_room']);
    for(let i=0;i<6;i++){
      await refitRevisit(i?'':'sm.view.state.resources.scrap=313500;');
      assert.equal(await evaluate('sm.calls.at(-1).type'),'auto_merge',await evaluate(growthText));
    }
    assert.deepEqual(await evaluate(actions),['split_room',...Array(6).fill('auto_merge')]);
    assert.equal(await evaluate(`${state}.layoutRetry?.floor`),32);
    assert.equal(await evaluate(`!!${state}.worldLayout`),false);
    assert.equal(await evaluate('sm.view.state.rooms.find(r=>r.floor===32&&r.type==="scrap").width'),6);
    assert.equal(await evaluate('sm.view.progress.score'),worldLayoutView().progress.score);
    assert.deepEqual(await evaluate(`${state}.constructionLedger`),[]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('六连改造：手动改岗后取消原计划，不接管手动拆分的单格',async()=>{
    await setupShelter(layoutSetup());
    await drive(done,'split before manual change',150);
    await refitRevisit('sm.view.state.residents.find(p=>p.roomId===8133).roomId=null;');
    assert.deepEqual(await evaluate(actions),['split_room']);
    assert.equal(await evaluate(`!!${state}.worldLayout`),false);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('六连改造：拆分回执少一级，保留原单，刷新后不重发或移动',async()=>{
    await setupShelter(layoutSetup()+'sm.layoutBadReceipt="split_room";');
    await drive(waiting,'split receipt mismatch',200);
    assert.deepEqual(await evaluate(actions),['split_room']);
    assert.equal(await evaluate(`${pending}.kind`),'layout');
    assert.equal(await evaluate(`!!${state}.worldLayout`),false);
    await refitRevisit();
    assert.deepEqual(await evaluate(actions),['split_room']);
    assert.equal(await evaluate(`${pending}.kind`),'layout');
  });
  await t.test('六连改造：移动回执与新快照不一致时保持原单，刷新后不二次搬迁',async()=>{
    await setupShelter(layoutSetup()+'sm.layoutBadReceipt="move_room";');
    await drive(done,'six wide split before receipt mismatch',150);
    await refitRevisit();
    assert.deepEqual(await evaluate(actions),['split_room','move_room']);
    assert.equal(await evaluate(`${pending}.kind`),'layout');
    assert.equal(await evaluate(`${state}.worldLayout.phase`),'split');
    await refitRevisit();
    assert.deepEqual(await evaluate(actions),['split_room','move_room']);
    assert.equal(await evaluate(`${pending}.kind`),'layout');
  });
  const staffedRefit=()=>refitSetup()+`localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');
    sm.view.state.residents.find(p=>p.id===3).roomId=9000;
    sm.view.state.rooms.find(r=>r.id===6053).builtAt=clock+3600000;`;
  await t.test('满层换建：主动调岗逐人核对，实测空房才拆，刷新补建后上岗',async()=>{
    await setupShelter(staffedRefit()+'sm.view.state.residents.find(p=>p.id===7).roomId=9000;');
    await drive(done,'occupied refit first move',150);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.residentId,a.roomId])'),[['assign',3,3]],await evaluate(growthText));
    assert.equal(await evaluate(`!!${state}.worldRefit`),false);
    assert.equal(await evaluate('sm.view.state.residents.filter(p=>p.roomId===9000).length'),1);
    await refitRevisit();
    assert.deepEqual(await evaluate('sm.assignmentOrigins.map(a=>[a.residentId,a.from,a.roomId])'),[[3,9000,3],[7,9000,3]],await evaluate(growthText));
    assert.equal(await evaluate('sm.view.state.residents.filter(p=>p.roomId===9000).length'),0);
    assert.equal(await evaluate(`!!${state}.worldRefit`),false);
    await refitRevisit();
    assert.deepEqual(await evaluate(actions),['assign','assign','demolish'],await evaluate(growthText));
    assert.equal(await evaluate(`${state}.worldRefit?.oldId`),9000);
    await refitRevisit();
    assert.deepEqual(await evaluate('sm.calls.slice(-1).map(a=>[a.type,a.room,a.floor,a.col])'),[['build','cooling_tower',32,7]],await evaluate(growthText));
    await refitRevisit('clock=sm.view.state.rooms.at(-1).builtAt+1000;');
    assert.deepEqual(await evaluate(actions),['assign','assign','demolish','build','assign'],await evaluate(growthText));
    assert.equal(await evaluate('sm.calls.at(-1).roomId===sm.view.state.rooms.at(-1).id'),true);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(r=>r.scrap)`),[650]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('满层换建：主动改造提交前人员锁定，原生列表不再发送调岗',async()=>{
    await setupShelter(staffedRefit()+`sm.ui20261109=true;sm.quickAssign=true;
      // 让目标居民位于末页，确保脚本先按原房筛选，再模拟此时手动锁定。
      const people=sm.view.state.residents;
      people.push(...people.splice(people.findIndex(p=>p.id===3),1));
      const snapshot=window.shelterData;
      window.shelterData=()=>{
        if(sm.roomFilter==='9000'&&!sm.calls.length){
          sm.view.state.residents.find(p=>p.id===3).locked=true;sm.changed=true;
        }
        return snapshot();
      };`);
    await drive(done,'cancel occupied refit after staff lock',150);
    assert.equal(await evaluate('sm.changed'),true,await evaluate(growthText));
    assert.deepEqual(await evaluate(actions),[]);
    assert.equal(await evaluate(pending),null);
    assert.equal(await evaluate('sm.view.state.residents.find(p=>p.id===3).roomId'),9000);
  });
  await t.test('满层换建：主动改造只调回收员就能增产，建塔不回本时保留房间',async()=>{
    await setupShelter(refitSetup()+`localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');
      sm.view.state.rooms.find(r=>r.id===9000).type='scrap';
      sm.view.state.residents.find(p=>p.id===48).roomId=9000;
      sm.view.state.residents.filter(p=>p.roomId===8132).slice(-2).forEach((p,i)=>p.roomId=[8,12][i]);`);
    await drive(done,'shift only before refit',150);
    assert.deepEqual(await evaluate('sm.assignmentOrigins.map(a=>[a.residentId,a.from,a.roomId])'),[[48,9000,4]],await evaluate(growthText));
    assert.equal(await evaluate('sm.view.state.resources.scrap'),106000);
    await refitRevisit();
    assert.equal(await evaluate('sm.calls.some(a=>a.type==="demolish")'),false);
    assert.equal(await evaluate('sm.view.state.rooms.some(r=>r.id===9000)'),true);
    assert.equal(await evaluate(`!!${state}.worldRefit`),false);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('满层换建：主动调岗后增产消失，刷新保留原房和新岗位',async()=>{
    await setupShelter(staffedRefit());
    await drive(done,'occupied refit move',150);
    assert.deepEqual(await evaluate(actions),['assign'],await evaluate(growthText));
    await refitRevisit('sm.view.state.residents.filter(p=>p.roomId===8132).slice(-2).forEach(p=>p.roomId=4);');
    assert.equal(await evaluate('sm.calls.some(a=>a.type==="demolish")'),false);
    assert.equal(await evaluate('sm.view.state.rooms.some(r=>r.id===9000)'),true);
    assert.equal(await evaluate('sm.view.state.residents.find(p=>p.id===3).roomId'),3);
    assert.equal(await evaluate(`!!${state}.worldRefit`),false);
  });
  await t.test('满层换建：主动调岗回执未知，刷新不重发也不拆房',async()=>{
    await setupShelter(staffedRefit()+'sm.assignUnknown=true;');
    await drive(waiting,'occupied refit pending',200);
    assert.deepEqual(await evaluate(actions),['assign'],await evaluate(growthText));
    assert.equal(await evaluate(`${pending}.kind`),'assign');
    await refitRevisit();
    assert.deepEqual(await evaluate(actions),['assign']);
    assert.equal(await evaluate(`${pending}.kind`),'assign');
    assert.equal(await evaluate(`!!${state}.worldRefit`),false);
    assert.equal(await evaluate('sm.view.state.residents.find(p=>p.id===3).roomId'),9000);
  });
  await t.test('满层换建：核对拆除、刷新原位建塔、完工复岗，退款不冒充预算',async()=>{
    await setupShelter(refitSetup());
    await drive(done,'refit demolish',150);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.roomId])'),[['demolish',9000]],await evaluate(growthText));
    assert.equal(await evaluate(pending),null);
    assert.equal(await evaluate(`${state}.worldRefit?.floor`),32);
    assert.equal(await evaluate(`${state}.constructionLedger.length`),0);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),106050);
    assert.equal(await evaluate('sm.view.progress.score'),worldRefitView().progress.score-1);
    await refitRevisit();
    assert.deepEqual(await evaluate(actions),['demolish','build'],await evaluate(growthText));
    assert.deepEqual(await evaluate('sm.calls.slice(1).map(a=>[a.room,a.floor,a.col])'),[['cooling_tower',32,7]]);
    assert.equal(await evaluate(`!!${state}.worldRefit`),false);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),105400);
    await refitRevisit('clock=sm.view.state.rooms.at(-1).builtAt+1000;');
    assert.deepEqual(await evaluate(actions),['demolish','build','assign'],await evaluate(growthText));
    assert.equal(await evaluate('sm.calls.at(-1).roomId'),await evaluate('sm.view.state.rooms.at(-1).id'));
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(r=>r.scrap)`),[650]);
    // 同期 43 层施工也会完工。单独核对 32 层的分数，不能借用别层的进度抵消损失。
    assert.equal(await evaluate('sm.view.state.rooms.filter(r=>r.floor===32&&r.type!=="elevator"&&r.builtAt<=clock).reduce((n,r)=>n+r.width*r.level,0)'),16);
    assert.equal(await evaluate('sm.view.state.rooms.find(r=>r.id===6053).builtAt<=clock'),true);
    assert.equal(await evaluate('sm.view.progress.score'),worldRefitView().progress.score+1);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('满层换建：拆后同层受损先维修，保留原位工程费再补建',async()=>{
    await setupShelter(refitSetup({upgrade:true})+'sm.repairFactor=.75;');
    await drive(done,'refit before damage',150);
    assert.deepEqual(await evaluate(actions),['demolish']);
    await refitRevisit('sm.view.state.rooms.find(r=>r.id===8132).damaged=true;');
    assert.deepEqual(await evaluate(actions),['demolish','repair_room'],await evaluate(growthText));
    assert.equal(await evaluate('sm.calls.at(-1).roomId'),8132);
    assert.equal(await evaluate(`${state}.worldRefit?.floor`),32);
    // 跨过 43 层完工时刻后再同步页面分数，避免在一次读档中途跨过完工时刻。
    await refitRevisit('clock=Math.max(clock,sm.view.state.rooms.find(r=>r.id===6053).builtAt+1000);');
    assert.equal(await evaluate('sm.view.progress.score'),worldRefitView().progress.score);
    assert.deepEqual(await evaluate(actions),['demolish','repair_room','build'],await evaluate(growthText));
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(r=>r.scrap)`),[1350,650]);
    assert.equal(await evaluate(`!!${state}.worldRefit`),false);
  });
  await t.test('满层换建：拆后手动占用原位就取消计划，不再动该层',async()=>{
    await setupShelter(refitSetup());
    await drive(done,'refit before manual build',150);
    assert.deepEqual(await evaluate(actions),['demolish']);
    await refitRevisit('sm.view.state.rooms.push({...sm.view.state.rooms.find(r=>r.id===2004),id:9999,floor:32,col:7,type:"storage"});');
    assert.deepEqual(await evaluate(actions),['demolish']);
    assert.equal(await evaluate('sm.view.state.rooms.find(r=>r.id===9999).type'),'storage');
    assert.equal(await evaluate(`!!${state}.worldRefit`),false);
    assert.equal(await evaluate(pending),null);
  });
  for(const change of ['sm.refitTitle="拆除餐厅？";','sm.refitDescription="消耗 10 瓶汽水。";','sm.refitOccupy=true;','sm.refitLoseGain=true;']){
    await t.test('满层换建：确认前变化取消拆除 '+change,async()=>{
      await setupShelter(refitSetup()+change);
      await drive(done,'refit cancel',160);
      assert.deepEqual(await evaluate(actions),[]);
      assert.equal(await evaluate('sm.view.state.rooms.some(r=>r.id===9000)'),true);
      if(change.includes('refitLoseGain'))assert.equal(await evaluate('sm.view.state.residents.filter(p=>p.roomId===8132).length'),8);
      assert.equal(await evaluate(`!!${state}.worldRefit`),false);
      assert.equal(await evaluate(pending),null);
      assert.ok(await evaluate(`${events}.some(e=>e.type==='shelter-work-cancelled')`));
    });
  }
  await t.test('满层换建：回执中相邻房号变化，保留原单不重发',async()=>{
    await setupShelter(refitSetup()+'sm.refitBadReceipt=true;');
    await drive(waiting,'refit receipt mismatch',200);
    assert.deepEqual(await evaluate(actions),['demolish']);
    assert.equal(await evaluate(`${pending}.kind`),'demolish');
    assert.equal(await evaluate(`!!${state}.worldRefit`),false);
    await refitRevisit();
    assert.deepEqual(await evaluate(actions),['demolish']);
    assert.equal(await evaluate(`${pending}.kind`),'demolish');
  });
  await t.test('生产配套：选高产回收层加塔，施工时刷新不重建，完工补岗后看实际产量',async()=>{
    const v=worldProductionFloorView();
    await setupShelter(growth({...parallelConfig,dig:false,upgrade:false},v)+'sm.fixtureSearch=location.search;');
    await drive(done,'tower construction',140);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.room,a.floor,a.col])'),[['build','cooling_tower',32,6]],await evaluate(growthText));
    assert.equal(await evaluate('sm.view.state.resources.scrap'),106000-650);
    assert.equal(await evaluate(pending),null);
    const revisit=async change=>{
      await evaluate(`clock+=60000;${change}sm.view.state.lastSettledAt=clock;
        localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({...${state},nextAt:0}));`);
      await reloadGrowth();await drive(done,'revisit tower',140);
    };
    await revisit('');
    assert.deepEqual(await evaluate(actions),['build']);
    const report=`${events}.filter(event=>event.type==='shelter-check').at(-1).data.industrySnapshot.life`;
    const before=await evaluate(`${report}.production.scrap`);
    await revisit(`clock=sm.view.state.rooms.at(-1).builtAt+1000;sm.view.serverTime=clock;(${syncWorldLevel})(sm.view);`);
    assert.deepEqual(await evaluate(actions),['build','assign'],await evaluate(growthText));
    assert.equal(await evaluate('sm.calls.at(-1).roomId'),await evaluate('sm.view.state.rooms.at(-1).id'));
    const after=await evaluate(report);
    assert.equal(after.facilities.cooling_tower.operating,1);
    assert.ok(after.production.scrap>before+10);
    assert.equal(await evaluate(pending),null);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(entry=>entry.scrap)`),[650]);
  });
  await t.test('生产配套：在岗塔向右合并一格，复核宽度和费用，保留原值班人',async()=>{
    const v=worldProductionFloorView(),s=v.state;
    const staff=s.residents.find(p=>p.roomId===8131);
    s.rooms.push({...s.rooms.find(r=>r.id===2004),type:'cooling_tower',id:9300,floor:32,col:6});
    staff.roomId=9300;
    for(const p of s.residents){
      p.locked=true;
      if(p.roomId===8132){p.stats.end=10;p.hp=443;p.xp=7203;}
    }
    await setupShelter(growth({...parallelConfig,dig:false,upgrade:false},syncWorldLevel(v))+'sm.mergeTower=true;sm.fixtureSearch=location.search;');
    await drive(done,'merged tower receipt',140);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.room,a.floor,a.col])'),[['build','cooling_tower',32,7]],await evaluate(growthText));
    assert.deepEqual(await evaluate('sm.view.state.rooms.filter(r=>r.type==="cooling_tower").map(r=>[r.id,r.width])'),[[9300,2]]);
    assert.deepEqual(await evaluate('sm.view.state.residents.filter(p=>p.roomId===9300).map(p=>p.id)'),[staff.id]);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),106000-780);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(entry=>entry.scrap)`),[780]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('生产配套：冶炼缺件时炉旁补发电，完工再补岗，直供产量增加两成',async()=>{
    const v=worldRushView(),s=v.state;
    s.rooms.find(r=>r.id===2001).width=1;s.resources.parts=0;
    s.rooms.push({...s.rooms.find(r=>r.id===2004),id:8133,type:'drone_bay',floor:33,col:2});
    s.residents.at(-1).roomId=8133;
    for(const p of s.residents.slice(0,2)){p.stats.str=4;p.outfitId=null;}
    await setupShelter(growth({...parallelConfig,steelTarget:10,dig:false,upgrade:false},syncWorldLevel(v))+'sm.fixtureSearch=location.search;');
    await drive(done,'build power for smelter',140);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.room,a.floor,a.col])'),[['build','power',26,3]],await evaluate(growthText));
    const report=`${events}.filter(event=>event.type==='shelter-check').at(-1).data.industrySnapshot.life`;
    const before=await evaluate(`${report}.production.parts`);
    await evaluate(`clock=sm.view.state.rooms.at(-1).builtAt+1000;sm.view.serverTime=clock;(${syncWorldLevel})(sm.view);
      sm.view.state.lastSettledAt=clock;localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({...${state},nextAt:0}));`);
    await reloadGrowth();await drive(done,'staff direct power',140);
    assert.deepEqual(await evaluate(actions),['build','assign'],await evaluate(growthText));
    assert.equal(await evaluate('sm.calls.at(-1).roomId'),await evaluate('sm.view.state.rooms.at(-1).id'));
    const after=await evaluate(`${report}.production.parts`);
    assert.ok(before>0&&Math.abs(after/before-1.2)<.01,JSON.stringify({before,after}));
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(entry=>entry.scrap)`),[700]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('生产配套：同一名工坊工转入已建冶炼炉，不新建、不重复调岗',async()=>{
    const v=worldRushView(),s=v.state;
    s.rooms.push({...s.rooms.find(r=>r.id===2004),id:8131,type:'workshop',floor:31,col:2,level:2});
    for(const p of s.residents.slice(5,7)){p.roomId=8131;p.stats.int=6;p.stats.str=6;}
    // 隔离其他普通回收岗的合法轮换，只留下两位工坊工。
    for(const p of s.residents)if(p.roomId!==8131)p.locked=true;
    await setupShelter(growth({...parallelConfig,steelTarget:10,build:false,upgrade:false,dig:false},syncWorldLevel(v))+
      `sm.fixtureSearch=location.search;localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');`);
    await drive(done,'workshop to smelter',140);
    const calls='sm.calls.map(a=>[a.type,a.residentId,a.roomId])';
    assert.deepEqual(await evaluate(calls),[['assign',6,2001]],await evaluate(growthText));
    assert.equal(await evaluate('sm.view.state.residents.filter(p=>p.roomId===8131).length'),1);
    assert.equal(await evaluate(pending),null);
    await reloadGrowth();await drive(done,'smelter receipt',120);
    assert.deepEqual(await evaluate(calls),[['assign',6,2001]]);
  });
  await t.test('并行下挖：仅一层预算也可在旧队列旁开工，刷新不重扣，报表可读',async()=>{
    const v=worldSurplusView(),cost=Math.ceil(120*73**1.4),stock=cost+10550+100+50;
    v.state.resources.scrap=stock;
    await setupShelter(growth({...parallelConfig,worldStaff:false,build:false,upgrade:false},v)+'sm.fixtureSearch=location.search;');
    await drive(done,'dig with one floor funded',120);
    const read=`[sm.calls.map(c=>c.type),sm.view.state.digging?.floor,sm.view.state.resources.scrap]`;
    assert.deepEqual(await evaluate(read),[['dig'],73,stock-cost],await evaluate(growthText));
    assert.equal(await evaluate(pending),null);
    const reports=await evaluate(`['points','world'].map(k=>{
      const details=${panel}.getElementById('shelter-'+k+'-details');details.open=true;details.ontoggle();
      return ${panel}.getElementById('shelter-'+k+'-plan').textContent;
    })`);
    assert.match(reports[0],/下挖第 73 层/);
    assert.match(reports[1],/T1–T4[\s\S]*精密冶炼炉[\s\S]*装备改装台/);
    await reloadGrowth();await drive(done,'dig receipt on reload',100);
    assert.deepEqual(await evaluate(read),[['dig'],73,stock-cost]);
  });
  for(const type of ['mod_bench','radar_station'])await t.test('高库存追级：按实际报价执行 '+type,async()=>{
    const v=worldSurplusView(),s=v.state,bench=type==='mod_bench';
    s.rooms.push({...s.rooms.find(r=>r.id===2004),id:8131,floor:31,col:2,type:bench?'tailor':type});
    if(!bench)s.residents[4].roomId=8131;
    v.env.unlockedTechs.push(bench?'tech_mod_bench':'tech_deep_radar');
    await setupShelter(growth({...parallelConfig,dig:false,build:bench,upgrade:!bench},syncWorldLevel(v)));
    await drive(done,'advanced facility '+type,120);
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.type,c.roomId??c.room])'),[bench?['build',type]:['upgrade',8131]],await evaluate(growthText));
    assert.equal(await evaluate('sm.view.state.resources.scrap'),298995-(bench?900:1625));
    assert.equal(await evaluate(pending),null);
  });
  for(const sleeping of [true,false])await t.test('空炉启停：免费手动回执后仅执行同方向 '+(sleeping?'休眠':'唤醒'),async()=>{
    const v=worldRushView(),s=v.state,r=s.rooms.find(r=>r.id===2001);
    r.sleeping=!sleeping;r.width=1;
    s.rooms.push({...r,id:6101,floor:32});
    s.residents[0].roomId=s.residents[1].roomId=1000;s.residents.at(-1).locked=true;
    s.resources.parts=sleeping?150:0;
    await setupShelter(growth({...parallelConfig,steelTarget:10,furnaceCycle:true,protectedFloors:[32],
      build:false,upgrade:false,dig:false},syncWorldLevel(v))+`
      sm.simulateSleep=true;sm.simulateWake=true;sm.collapsedManagement=true;sm.fixtureSearch=location.search;
      localStorage.setItem('arkengine:auto-shelter:optimize:v1','false');`);
    await drive(done,'wait for furnace evidence',120);
    assert.deepEqual(await evaluate('sm.calls'),[],await evaluate(growthText));
    await evaluate(`fetch('/api/shelter').then(r=>r.json()).then(()=>true)`);
    await evaluate(`fetch('/api/shelter/action',{method:'POST',body:JSON.stringify({action:{type:'set_room_sleeping',roomId:6101,sleeping:${sleeping}},
      idempotencyKey:crypto.randomUUID()})}).then(r=>r.json()).then(()=>true)`);
    await evaluate(`clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock;`);
    await pulse();await drive(done,'furnace confirmed',120);
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.type,c.roomId,c.sleeping])'),
      [['set_room_sleeping',6101,sleeping],['set_room_sleeping',2001,sleeping]],await evaluate(`[${state}.note,${growthText}].join(' / ')`));
    assert.equal(await evaluate(pending),null);
    assert.equal(await evaluate('sm.view.progress.score'),v.progress.score);
    assert.deepEqual(await evaluate(`${state}.constructionLedger||[]`),[]);
  });
  for(const peak of [false,true])await t.test((peak?'高峰节电':'大世界优化')+'：无证据不休眠，模拟同类保分回执后仅休眠授权专层，刷新不重复',async()=>{
    const v=worldRushView(),s=v.state,room={...s.rooms.find(r=>r.id===2004),id:6100,col:2,type:'water',width:6,floor:33,sleeping:false};
    s.rooms.push(room,{...room,id:6101,floor:32,width:1});
    if(peak){
      v.env.disaster={type:'deep_freeze',prepEndsAt:v.serverTime-60000,peakEndsAt:v.serverTime+12*3600000};
      s.resources.power=15000;
    }
    syncWorldLevel(v);
    const signature=JSON.stringify([[6100,'water',2,6,1,false]]);
    const record={vaultNo:v.vaultNo,nextAt:0,note:'idle',rushFloors:[{vault:v.vaultNo,floor:33,signature}]};
    await setupShelter(growth({...rushConfig,build:false,upgrade:peak,dig:false,sleep:true},v)+`
      sm.simulateSleep=true;sm.collapsedManagement=true;sm.fixtureSearch=location.search;
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify(${JSON.stringify(record)}));`);
    await drive(done,'wait for manual evidence');
    assert.deepEqual(await evaluate('sm.calls'),[]);
    await evaluate(`fetch('/api/shelter').then(r=>r.json()).then(()=>true)`);
    await evaluate(`fetch('/api/shelter/action',{method:'POST',body:JSON.stringify({action:{type:'set_room_sleeping',roomId:6101,sleeping:true},
      idempotencyKey:crypto.randomUUID()})}).then(r=>r.json()).then(()=>true)`);
    await evaluate(`clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock;`);
    await pulse();await drive(done,'confirmed one sleep',120);
    const sleeps=`sm.calls.map(c=>[c.type,c.roomId,c.sleeping])`;
    const expected=[['set_room_sleeping',6101,true],['set_room_sleeping',6100,true]];
    assert.deepEqual(await evaluate(sleeps),expected,await evaluate(`[${state}.note,${growthText}].join(' / ')`));
    assert.equal(await evaluate(pending),null);
    assert.equal(await evaluate('sm.view.progress.score'),v.progress.score);
    assert.deepEqual(await evaluate('[sm.view.state.resources.scrap,sm.view.state.resources.parts]'),[37907,26]);
    assert.deepEqual(await evaluate(`${state}.constructionLedger||[]`),[]);
    await reloadGrowth();await drive(done,'sleep remains verified',100);
    assert.deepEqual(await evaluate(sleeps),expected);
  });
  await t.test('大世界持续发展：满编建首港，扣费一次，完工下一轮只补岗不重建',async()=>{
    await setupShelter(growth({worldProduction:false}));await checkGrowth('build',1000);
    assert.equal(await evaluate('sm.industryReads?.length??0'),0);
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.room,action.floor,action.col])'),[['drone_bay',25,6]]);
    assert.match(await evaluate(`${state}.note`),/工程已确认/);
    await evaluate(`clock+=660000;sm.view.state.lastSettledAt=clock;sm.view.progress.score++;`);
    await drive(`sm.calls.length>1&&${done}&&!${pending}`,'completed port staffed');
    assert.deepEqual(await evaluate('sm.calls.map(action=>action.type)'),['build','assign']);
    assert.equal(await evaluate('sm.view.state.residents.at(-1).roomId===sm.view.state.rooms.at(-1).id'),true);
    assert.match(await evaluate(growthText),/施工 0\/4/);
    assert.equal(await evaluate(`${state}.constructionLedger.length`),1);
  });
  await t.test('三星商队：报价未知时暂停付费工程，满项学员仍可返岗',async()=>{
    await setupShelter(growth({steelTarget:0,upgrade:false,dig:false,worldPriority:'drone_bay'},worldGrowthView())+'sm.caravan={offers:[]};');
    await drive(done,'hold construction without a quote');
    assert.deepEqual(await evaluate('sm.calls'),[]);
    const view=worldLifeView(true),student=view.state.residents.at(-2);
    student.stats.end=10;
    student.roomId=5001;
    await setupShelter(growth(lifeConfig,view)+trainingMode+'sm.caravan={offers:[]};');
    await drive(done,'graduate returns despite missing quote');
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.residentId])'),[['assign',199]]);
    assert.equal(await evaluate('sm.view.state.rooms.find(r=>r.id===sm.calls[0].roomId)?.type'),'scrap');
  });
  await t.test('三星商队：200人避难所按今日订单锁料，已交付才释放工程本金',async()=>{
    const view=worldGrowthView();
    await setupShelter(growth({steelTarget:0,scrapReserve:34800,upgrade:false,dig:false,worldPriority:'drone_bay'},view)+`
      sm.caravan={offers:[{slot:8,difficulty:3,scrap:2880,parts:50,reward:0,delivered:false,canChooseSupplies:true,supplies:{itemTier:6,boundSoda:1}}]};
      localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify({explore:false,caravanReserve:true,quests:false,
        training:false,medical:false,radio:false,combatGear:false,tier:0,hours:6,stimpaks:2,reserve:2,chance:70,attempts:1,trainTarget:6}));`);
    await drive(done,'world materials reserved');
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),37907);
    assert.match(await evaluate(`${panel}.getElementById('shelter-world').textContent`),/还缺 0 废料、24 零件/);
    await evaluate(`sm.caravan.offers[0].delivered=true;clock+=1000000;sm.view.state.lastSettledAt=clock;`);
    await pulse();await drive(done,'world order released');
    assert.deepEqual(await evaluate('sm.calls.map(row=>[row.type,row.room])'),[['build','drone_bay']]);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),36907);
  });
  const demandScene=(changes={})=>{
    const view=worldGrowthView();
    return growth({worldIndustry:true,steelTarget:2,worldPriority:'drone_bay',upgrade:false,dig:false,
      scrapReserve:36500,...changes},view)+`sm.industry=${JSON.stringify(industryView(view))};`;
  };
  const industryText=`${panel}.getElementById('shelter-world').textContent`;
  const productionScene=(changes={},mode='normal')=>{
    const view=worldGrowthView(),world=industryView(view);
    world.tech.balances.alloySteel=world.craft.specialties[0].owned=42;
    world.craft.specialties[0].craftedToday=8;
    return growth({worldProduction:true,steelTarget:0,worldStaff:false,build:false,upgrade:false,dig:false,...changes},view)+`
      sm.industry=${JSON.stringify(world)};sm.made=[];sm.modeProduction=${JSON.stringify(mode)};
      sm.fine=11;sm.rare=3;sm.used=[8,7,9,9,0,0];sm.owned=[42,12,19,19,0,0];
      window.workshop=()=>{
        const card=(index,title,cost,max,action)=>'<article><div><strong>'+title+'</strong><span>背包 ×'+sm.owned[index]+'</span></div>'+
          '<p>说明</p><p>消耗：'+cost+' · 今日 '+sm.used[index]+'/'+max+'</p><div><button data-product="'+index+'">'+action+' ×1</button>'+
          '<button onclick="sm.made.push(99)">配送入避难所</button></div></article>';
        game.innerHTML='<a href="/activities/expedition">远征</a><section><h3>农场生命供给线（消耗优质 / 稀有作物）</h3>优质 '+sm.fine+' · 稀有 '+sm.rare+
          card(2,'战备口粮','6 份优质及以上作物',10,'精制')+card(1,'抗辐药剂','3 份稀有作物',8,'精制')+card(3,'提神特饮','5 份优质及以上作物',10,'精制')+
          '</section><section><h3>避难所重工与军工线（消耗废料、零件与汽水）</h3>废料 '+sm.view.state.resources.scrap+' · 零件 '+sm.view.state.resources.parts+
          card(0,'合金钢',sm.modeProduction==='recipe'?'320 废料 · 12 零件 · 1 汽水':'320 废料 · 12 零件',10,'制造')+
          card(4,'防灾核心','450 废料 · 15 零件 · 1 汽水',6,'制造')+card(5,'自动农机模块','500 废料 · 18 零件 · 1 汽水',6,'制造')+'</section>';
        game.querySelector('a').onclick=event=>{event.preventDefault();navFarm('/activities/expedition');};
        for(const button of game.querySelectorAll('[data-product]'))button.onclick=()=>{
          const index=Number(button.dataset.product);sm.made.push(index);
          sm.used[index]++;
          if(sm.modeProduction!=='stale')sm.owned[index]++;
          if(index===0){sm.view.state.resources.scrap-=320;sm.view.state.resources.parts-=12;
            sm.industry.tech.balances.alloySteel=sm.industry.craft.specialties[0].owned=sm.owned[0];
            sm.industry.craft.specialties[0].craftedToday=sm.used[0];}
          if(index===1)sm.rare-=3;
          if(index===2||index===3){
            const cost=index===2?6:5;sm.rare-=Math.max(0,cost-sm.fine);sm.fine=Math.max(0,sm.fine-cost);
          }
          workshop();
        };
      };
      const renderOriginal=window.renderShelter;
      window.renderShelter=()=>{
        renderOriginal();const link=document.createElement('a');link.href='/ark-world';link.textContent='大世界';game.prepend(link);
        link.onclick=event=>{event.preventDefault();history.pushState({},'','/ark-world');game.innerHTML='<button role="tab">跨界工坊</button>';game.firstChild.onclick=workshop;};
      };`;
  };
  for(const authorized of [true,false])await t.test(`大世界每日生产：避难所空闲时${authorized?'按一分钟工坊预约复查':'忽略已撤回生产授权的工坊预约'}`,async()=>{
    await setupShelter(productionScene({worldProduction:authorized})+`
      sm.productionAt=clock+60000;
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:0,note:'已约好工坊复查',production:{
        day:Math.floor((clock+28800000)/86400000),nextAt:sm.productionAt}}));`);
    await drive(done,'quiet shelter while workshop is cooling down');
    assert.deepEqual(await evaluate('sm.made'),[]);
    const visit=await evaluate(`${events}.filter(event=>event.type==='shelter-check').at(-1)?.data.visit`);
    if(!authorized){
      assert.notEqual(visit.nextKind,'production');assert.ok(await evaluate(`${state}.nextAt>sm.productionAt`));
      assert.equal(await evaluate('sm.industryReads?.length??0'),0);return;
    }
    assert.equal(visit.nextKind,'production');
    assert.equal(await evaluate(`${state}.nextAt-sm.productionAt`),0);
    await evaluate(`clock=sm.productionAt+1;sm.view.state.lastSettledAt=clock;renderExp()`);await pulse();
    await drive(`${done}&&sm.made.length>0`,'workshop resumes on its own appointment');
    assert.deepEqual(await evaluate('sm.made'),[0,0,1,2,3]);
  });
  for(const variant of ['暂停农场保留旧收获','带角标的工坊入口','只有角标且标注名称的工坊入口','跨界特产工坊','大世界复合工坊标签','去工坊制造合金钢','纯文字组合工坊','标题图标工坊','引用标签工坊','同页锚点工坊'])await t.test('夜间阻塞修复：'+variant+'不妨碍逐件核对制造',async()=>{
    const old=variant.startsWith('暂停');
    await setupShelter(productionScene()+(old?`
      localStorage.setItem('arkengine:auto-farm:enabled:v1','false');
      sessionStorage.setItem('arkengine:auto-farm:pending:v1',JSON.stringify({action:'harvest',plots:[1],at:clock-3600000,reloaded:true}));`:`
      const renderVault=window.renderShelter;window.renderShelter=()=>{renderVault();
        const link=game.querySelector('a[href="/ark-world"]'),enter=link.onclick;
        link.onclick=e=>{enter(e);const tab=game.firstChild;
          if(${variant.startsWith('只有')}){tab.textContent='（4）';tab.setAttribute('aria-label','跨界工坊');}
          else if(${variant==='跨界特产工坊'})tab.textContent='跨界特产工坊（4）';
          else if(${variant==='纯文字组合工坊'})tab.textContent='⚒️ 工坊 · 跨界特产工坊 4';
          else if(${variant==='标题图标工坊'}){tab.textContent='⚒️';tab.title='跨界特产工坊';}
          else if(${variant==='引用标签工坊'}){
            tab.textContent='🛠️';tab.setAttribute('aria-labelledby','workshop-name');
            game.insertAdjacentHTML('beforeend','<span id="workshop-name">工坊</span>');
          }
          else if(${variant==='同页锚点工坊'}){
            const a=document.createElement('a');a.href='#workshop';a.textContent=tab.textContent;
            a.onclick=e=>{e.preventDefault();tab.onclick();};tab.replaceWith(a);
          }
          else if(${variant==='去工坊制造合金钢'}){
            tab.removeAttribute('role');tab.textContent='去工坊制造合金钢';
            game.insertAdjacentHTML('beforeend','<button onclick="sm.made.push(-1)">制造合金钢</button>');
          }
          else if(${variant==='大世界复合工坊标签'}){
            const list=document.createElement('div');list.setAttribute('role','tablist');list.setAttribute('aria-label','方舟大世界功能');
            game.append(list);list.append(tab);tab.innerHTML='<span>工坊</span><small>跨界特产工坊</small><b>4</b>';
            game.insertAdjacentHTML('beforeend','<button onclick="sm.made.push(-1)">工坊</button>');
          }
          else tab.textContent='跨界工坊（4）';};};`));
    await drive(done,'return after verified manufacturing');
    assert.deepEqual(await evaluate('sm.made'),[0,0,1,2,3]);
    assert.equal(await evaluate(`${events}.filter(e=>e.type==='world-production-confirmed').length`),5);
    if(old)assert.deepEqual(await evaluate("JSON.parse(sessionStorage.getItem('arkengine:auto-farm:pending:v1')).plots"),[1]);
  });
  for(const mode of ['重复','禁用','已选','错路径','制造控件'])await t.test('工坊入口保护：'+mode+'时不点工坊或其他制造按钮',async()=>{
    await setupShelter(productionScene()+`sm.entries=0;const renderVault=window.renderShelter;window.renderShelter=()=>{renderVault();
      const link=game.querySelector('a[href="/ark-world"]'),enter=link.onclick;link.onclick=e=>{enter(e);
        const tab=game.firstChild;tab.textContent='跨界特产工坊';tab.onclick=()=>sm.entries++;
        if('${mode}'==='重复'){const copy=tab.cloneNode(true);copy.onclick=tab.onclick;tab.after(copy);}
        if('${mode}'==='禁用')tab.disabled=true;
        if('${mode}'==='已选')tab.setAttribute('aria-selected','true');
        if('${mode}'==='错路径'){
          const a=document.createElement('a');a.href='/shelter#workshop';a.textContent='工坊';a.onclick=e=>{e.preventDefault();sm.entries++;};tab.replaceWith(a);
        }else if('${mode}'==='制造控件'){
          tab.title='工坊';tab.textContent='制造 ×1';
        }else game.insertAdjacentHTML('beforeend','<button onclick="sm.entries++">去工坊制造合金钢</button><button onclick="sm.entries++">制造 ×1</button>');
        const home=document.createElement('a');home.href='/activities/expedition';home.textContent='远征';
        home.onclick=event=>{event.preventDefault();navFarm('/activities/expedition');};game.append(home);};};`);
    await drive("location.pathname==='/ark-world'",'visit workshop');await pulse(21000);
    await drive(done,'ambiguous or inactive workshop');
    assert.deepEqual(await evaluate('[sm.entries,sm.made]'),[0,[]]);
  });
  await t.test('夜间阻塞修复：工坊入口连续缺失时延长间隔，恢复后清除失败计数',async()=>{
    await setupShelter(productionScene()+`
      sm.hideWorkshop=true;
      const renderVault=window.renderShelter;window.renderShelter=()=>{renderVault();
        const link=game.querySelector('a[href="/ark-world"]'),enter=link.onclick;
        link.onclick=e=>{enter(e);if(!sm.hideWorkshop)return;
          game.firstChild.textContent='其他入口';
          const home=document.createElement('a');home.href='/activities/expedition';home.textContent='远征';
          home.onclick=event=>{event.preventDefault();navFarm('/activities/expedition');};game.append(home);};};`);
    for(const n of [1,2]){
      await drive("location.pathname==='/ark-world'",'visit workshop');await pulse(21000);
      await drive(done,'missing workshop deferred');
      const end=await evaluate(`${events}.filter(e=>e.type==='world-production-end').at(-1)`);
      assert.equal(end.data.reason,'工坊页签未就绪');assert.equal(end.data.tab.matches,0);
      assert.equal(end.data.failures,n);assert.equal(end.data.nextAt-end.at,60000*n);
      assert.deepEqual(await evaluate('sm.made'),[]);
      await evaluate(`clock=${state}.production.nextAt+1;sm.view.state.lastSettledAt=clock;sm.hideWorkshop=${n===1};renderExp();`);await pulse();
    }
    await drive(`${done}&&sm.made.length===5`,'workshop recovers');
    assert.deepEqual(await evaluate('sm.made'),[0,0,1,2,3]);
    assert.equal(await evaluate(`!!${state}.production.interrupted`),false);
  });
  await t.test('阻塞接续：工坊资料十秒后到达，复用在途读取再按余量生产',async()=>{
    await setupShelter(productionScene()+`
      const send=window.fetch;window.fetch=(url,options)=>{
        if(url!=='/api/ark-world')return send(url,options);
        sm.industrySignal=options.signal;
        return new Promise(resolve=>{sm.releaseIndustry=()=>resolve(send(url,options));});
      };`);
    await drive('typeof sm.releaseIndustry==="function"','waiting for workshop data');
    await pulse(10000);
    assert.deepEqual(await evaluate('[sm.industrySignal.aborted,sm.made]'),[false,[]]);
    await evaluate('sm.releaseIndustry()');
    await drive(done,'production after a slow workshop response');
    assert.deepEqual(await evaluate('sm.industryReads'),['GET']);
    assert.deepEqual(await evaluate('sm.made'),[0,0,1,2,3]);
  });
  await t.test('阻塞接续：工坊临时读取失败不空等十五分钟，复查恢复后按余量生产',async()=>{
    await setupShelter(productionScene()+`sm.industryStatus=503;`);
    await drive(done,'first visit after workshop data failure');
    assert.deepEqual(await evaluate('sm.made'),[]);assert.deepEqual(await evaluate('sm.industryReads'),['GET']);
    const check=await evaluate(`${events}.filter(event=>event.type==='shelter-check').at(-1)?.data`);
    assert.equal(check.visit.waitMs,60000);assert.equal(check.visit.nextKind,'production');
    await evaluate(`sm.industryStatus=200;clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock;renderExp()`);await pulse();
    await drive(`${done}&&sm.made.length>0`,'fresh workshop data after retry');
    assert.deepEqual(await evaluate('sm.made'),[0,0,1,2,3]);
  });
  await t.test('阻塞接续：废土页签一直缺失只暂缓探险，不拦大世界工坊',async()=>{
    await setupShelter(productionScene()+`
      localStorage.setItem('arkengine:auto-shelter:explore-claim:v1','true');
      const vault=sm.view.state,traveler=vault.residents[79];traveler.away={kind:'explore'};traveler.roomId=null;
      vault.explorers=[{id:11,residentId:traveler.id,startedAt:clock-3600000,recalledAt:clock-1200000,returnAt:clock-1,
        losses:0,tier:0,abyss:false,stimpaks:0,loot:{scrap:0,parts:0,stimpak:0,items:[]}}];
      const renderWorld=window.renderShelter;window.renderShelter=()=>{renderWorld();
        [...game.querySelectorAll('[role="tablist"] button')].find(button=>button.textContent==='废土')?.remove();};`);
    await drive(`${events}.some(event=>event.type==='shelter-ui-wait'&&event.data.tab==='废土')`,'missing exploration tab');
    await pulse(16000);await drive(done,'workshop independent of exploration tab');
    assert.deepEqual(await evaluate('sm.made'),[0,0,1,2,3]);assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.equal(await evaluate('sm.view.state.explorers.length'),1);
    assert.equal(await evaluate(`${events}.filter(event=>event.type==='shelter-ui-deferred'&&event.data.tab==='废土').length`),1);
  });
  await t.test('大世界每日生产：旧配置未记录开关，按截图库存精制三种补给至今日上限',async()=>{
    await setupShelter(productionScene({worldProduction:undefined})+`
      sm.used=[10,0,0,0,0,0];sm.industry.craft.specialties[0].craftedToday=10;sm.fine=999;sm.rare=179;
      const originalWorkshop=window.workshop;window.workshop=()=>{originalWorkshop();
        game.querySelectorAll('article p:first-of-type').forEach(node=>node.textContent='配送入避难所：每份发放 4 支治疗针。');};`);
    await drive(done,'legacy default workshop',150);
    for(let visit=0;visit<5&&await evaluate('sm.made.length<28');visit++){
      await evaluate(`clock+=180000;sm.view.state.lastSettledAt=clock;history.pushState({},'','/shelter');renderShelter()`);
      await pulse();await drive(done,'finish supply quotas',150);
    }
    assert.deepEqual(await evaluate('sm.used'),[10,8,10,10,0,0]);
    assert.deepEqual(await evaluate('[sm.fine,sm.rare,sm.made.length]'),[889,155,28]);
    assert.equal(await evaluate(`${events}.filter(row=>row.type==='world-production-confirmed').length`),28);
  });
  await t.test('大世界每日生产：工坊图标、分隔符和全角数量不影响单件复核',async()=>{
    await setupShelter(productionScene()+`
      const original=window.workshop;window.workshop=()=>{original();
        const walker=document.createTreeWalker(game,NodeFilter.SHOW_TEXT);
        while(walker.nextNode())walker.currentNode.data=walker.currentNode.data.replaceAll('·','•').replaceAll('×','ｘ');
        game.querySelectorAll('article').forEach(row=>row.prepend('◆ '));
      };`);
    await drive(done,'workshop variants');
    assert.deepEqual(await evaluate('sm.made'),[0,0,1,2,3]);
  });
  await t.test('工坊复查：背包无乘号、今日额度及单件按钮括号写法仍逐件核对',async()=>{
    await setupShelter(productionScene()+`
      const original=window.workshop;window.workshop=()=>{original();
        const walker=document.createTreeWalker(game,NodeFilter.SHOW_TEXT);
        while(walker.nextNode())walker.currentNode.data=walker.currentNode.data.replace('背包 ×','背包：').replace('· 今日 ','｜ 今日额度：').replace(' ×1','（×１）');
      };`);
    await drive(done,'equivalent workshop counts',100);
    assert.deepEqual(await evaluate('sm.made'),[0,0,1,2,3]);
  });
  await t.test('工坊复查：已选页仅有多件按钮或额外费用，快速预约并保留原单',async()=>{
    await setupShelter(productionScene({},'recipe')+`
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:0,note:'待复查',vaultNo:sm.view.vaultNo,production:{
        day:Math.floor((clock+28800000)/86400000),nextAt:0,pending:{name:'抗辐药剂',used:6,owned:12,at:clock-900000}}}));
      const original=window.workshop;window.workshop=()=>{original();
        for(const b of game.querySelectorAll('[data-product]'))if(b.dataset.product!=='0')b.textContent='精制（×10）';
        game.insertAdjacentHTML('afterbegin','<button role="tab" aria-selected="true" onclick="sm.made.push(98)">跨界工坊</button>');
      };`);
    await drive("!!document.querySelector('[data-product]')",'selected workshop');
    await pulse(21000);await drive(done,'unknown cards yield');
    assert.deepEqual(await evaluate('sm.made'),[]);
    assert.equal(await evaluate(`${state}.production.pending.name`),'抗辐药剂');
    const end=await evaluate(`${events}.find(e=>e.type==='world-production-end').data`);
    assert.equal(end.tab.selected,true);assert.equal(end.cards.single,1);
    assert.equal(end.cards.recognized,0);assert.ok(end.cards.titles>=4);
    assert.ok(await evaluate(`${state}.production.nextAt-clock<=60000`));
  });
  await t.test('大世界每日生产：重复产品按钮不制造，不误用配送按钮',async()=>{
    await setupShelter(productionScene()+`
      const original=window.workshop;window.workshop=()=>{original();
        for(const button of game.querySelectorAll('[data-product]'))button.after(button.cloneNode(true));
      };`);
    await drive(done,'workshop ambiguity');
    assert.deepEqual(await evaluate('sm.made'),[]);
    assert.match(await evaluate(`${events}.findLast(e=>e.type==='world-production-end').data.stops['合金钢']`),/重复/);
  });
  for(const stale of [false,true])await t.test('工坊末份复核：普通容器、标题和禁用控件，'+(stale?'缺背包回执不解锁':'双回执后继续生产'),async()=>{
    await setupShelter(productionScene()+`
      sm.used[0]=10;sm.owned[0]=44;sm.used[1]=8;sm.owned[1]=${stale?12:13};sm.rare=0;
      sm.industry.tech.balances.alloySteel=sm.industry.craft.specialties[0].owned=44;
      sm.industry.craft.specialties[0].craftedToday=10;
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:0,note:'双末单',vaultNo:sm.view.vaultNo,production:{
        day:Math.floor((clock+28800000)/86400000),nextAt:0,held:[{name:'合金钢',used:9,owned:43,at:clock-910000},
          {name:'抗辐药剂',used:7,owned:12,at:clock-900000}]}}));
      const original=window.workshop;window.workshop=()=>{original();
        for(const b of game.querySelectorAll('[data-product]')){
          const i=+b.dataset.product;if(i>3||sm.used[i]<(i===1?8:10))continue;
          const card=b.closest('article'),box=document.createElement('div');
          card.querySelector('strong').outerHTML='<span>'+card.querySelector('strong').textContent+'</span>';
          if(i%2){b.disabled=true;b.textContent='精制（今日已达上限）';}else b.remove();
          box.append(...card.childNodes);card.replaceWith(box);
        }
      };`);
    await drive(done,'review two capped orders',120);
    assert.deepEqual(await evaluate('sm.made'),[2,3]);
    assert.deepEqual(await evaluate(`${state}.production.held?.map(x=>x.name)||[]`),stale?['抗辐药剂']:[]);
    assert.deepEqual(await evaluate(`${events}.filter(e=>e.type==='world-production-confirmed').map(e=>e.data.name)`),
      stale?['合金钢','战备口粮','提神特饮']:['合金钢','抗辐药剂','战备口粮','提神特饮']);
  });
  for(const variant of ['余下两卡继续生产','四卡均达额','费用与额度分行','直接文本','今日已用完'])await t.test('工坊日志复现：合金钢第14份和药剂第8份撤下按钮，'+variant,async()=>{
    const full=variant==='四卡均达额';
    await setupShelter(productionScene()+`
      sm.used=[14,8,${full?10:9},${full?10:9},0,0];sm.owned[0]=48;sm.owned[1]=13;sm.rare=0;
      Object.assign(sm.industry.craft.specialties[0],{owned:48,craftedToday:14,dailyLimit:14});
      sm.industry.tech.balances.alloySteel=48;
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:0,note:'末单保留',vaultNo:sm.view.vaultNo,production:{
        day:Math.floor((clock+28800000)/86400000),nextAt:0,held:[{name:'合金钢',used:13,owned:47,at:clock-910000},
          {name:'抗辐药剂',used:7,owned:12,at:clock-900000}]}}));
      const original=window.workshop;window.workshop=()=>{original();
        for(const b of game.querySelectorAll('[data-product]')){
          const i=+b.dataset.product,limit=[14,8,10,10][i];
          if(sm.used[i]!==limit)continue;
          const card=b.closest('article'),box=document.createElement('section');
          const cost=card.querySelector('p+p');
          cost.textContent=cost.textContent.replace('14/10','14/14');
          if('${variant}'==='费用与额度分行'){
            const [price,quota]=cost.textContent.split(' · 今日 ');
            cost.textContent=price;cost.after(Object.assign(document.createElement('p'),{textContent:'今日 '+quota}));
          }
          if('${variant}'==='直接文本')cost.replaceWith(cost.textContent);
          b.replaceWith('${variant}'==='今日已用完'?'今日已用完':'今日配额已用完');box.append(...card.childNodes);card.replaceWith(box);
        }
        sm.firstButtons??=game.querySelectorAll('[data-product]').length;
      };`);
    await drive(done,'reconcile all capped workshop products',120);
    assert.equal(await evaluate('sm.firstButtons'),full?2:4);
    assert.deepEqual(await evaluate('sm.made'),full?[]:[2,3]);
    assert.deepEqual(await evaluate(`${state}.production.held`),[]);
    assert.deepEqual(await evaluate(`${events}.filter(e=>e.type==='world-production-confirmed').slice(0,2)
      .map(e=>[e.data.name,e.data.used,e.data.limit,e.data.source])`),[['合金钢',14,14,'card'],['抗辐药剂',8,8,'card']]);
    assert.equal(await evaluate(`${events}.findLast(e=>e.type==='world-production-end').detail`),'四种产品今日均已做满');
  });
  for(const mode of ['隐藏背包','透明数字','透明字色','透明填色','零字号','缩放到零','隐藏额度','隐藏费用','隐藏库存','无费用','药剂卡缺失','可见未增','可见双增']){
    await t.test('工坊稀有作物保护：'+mode,async()=>{
      const verified=mode==='可见双增';
      await setupShelter(productionScene()+`
        sm.used=[10,8,9,9,0,0];sm.owned[0]=44;sm.owned[1]=${verified?77:76};sm.rare=11;sm.fine=0;
        Object.assign(sm.industry.craft.specialties[0],{owned:44,craftedToday:10});
        sm.industry.tech.balances.alloySteel=44;
        localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:0,note:'末单',vaultNo:sm.view.vaultNo,production:{
          day:Math.floor((clock+28800000)/86400000),nextAt:0,held:[{name:'抗辐药剂',used:7,owned:76,at:clock-900000}]}}));
        const original=window.workshop;window.workshop=()=>{original();
          const b=game.querySelector('[data-product="1"]'),card=b.closest('article'),bag=card.querySelector('span'),cost=card.querySelector('p+p');
          b.replaceWith('今日配额已用完');
          if(!['可见未增','可见双增'].includes('${mode}'))bag.textContent='背包 ×77';
          switch('${mode}'){
            case '隐藏背包':bag.hidden=true;break;
            case '透明数字':bag.innerHTML='背包 ×<span style="opacity:0">77</span>';break;
            case '透明字色':bag.innerHTML='背包 ×<span style="color:transparent">77</span>';break;
            case '透明填色':bag.innerHTML='背包 ×<span style="-webkit-text-fill-color:transparent">77</span>';break;
            case '零字号':bag.innerHTML='背包 ×<span style="font-size:0">77</span>';break;
            case '缩放到零':bag.innerHTML='背包 ×<span style="display:inline-block;transform:scale(0)">77</span>';break;
            case '隐藏额度':cost.innerHTML='消耗：3 份稀有作物 · <span aria-hidden="true">今日 8/8</span>';break;
            case '隐藏费用':cost.innerHTML='消耗：<span style="display:none">3 份稀有作物</span> · 今日 8/8';break;
            case '隐藏库存':card.parentElement.querySelector('h3').nextSibling.replaceWith(Object.assign(document.createElement('p'),{hidden:true,textContent:'优质 0 · 稀有 11'}));break;
            case '无费用':cost.textContent='今日 8/8';break;
            case '药剂卡缺失':card.remove();break;
          }
        };`);
      await drive(done,'verify rare reserve',120);
      assert.deepEqual(await evaluate('sm.made'),verified?[2,3]:[]);
      assert.equal(await evaluate('sm.rare'),verified?0:11);
      assert.deepEqual(await evaluate(`${state}.production.held.map(x=>x.name)`),verified?[]:['抗辐药剂']);
      assert.equal(await evaluate(`${events}.filter(e=>e.type==='world-production-confirmed'&&e.data.name==='抗辐药剂').length`),verified?1:0);
    });
  }
  for(const settled of [true,false])await t.test('工坊额度边界：旧药剂已达额且仅剩配送，'+(settled?'双回执解除保留':'背包未增继续保留'),async()=>{
    await setupShelter(productionScene()+`
      sm.used[1]=8;sm.owned[1]=${settled?13:12};sm.rare=0;
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:0,note:'旧版末单',vaultNo:sm.view.vaultNo,production:{
        day:Math.floor((clock+28800000)/86400000),nextAt:0,held:[{name:'抗辐药剂',used:7,owned:12,at:clock-900000}]}}));
      const original=window.workshop;window.workshop=()=>{original();game.querySelector('[data-product="1"]').remove();};`);
    await drive(done,'review former daily cap',120);
    assert.deepEqual(await evaluate('sm.made'),[0,0,2,3]);
    assert.equal(await evaluate(`${state}.production.held?.length||0`),settled?0:1);
    assert.equal(await evaluate(`${events}.filter(e=>e.type==='world-production-confirmed'&&e.data.name==='抗辐药剂').length`),settled?1:0);
  });
  for(const capped of [false,true])await t.test('工坊额度边界：数量控件紧邻日额，末单'+(capped?'移除按钮':'保留按钮')+'仍精确确认四种产品',async()=>{
    await setupShelter(productionScene()+`
      const original=window.workshop;window.workshop=()=>{original();
        for(const b of game.querySelectorAll('[data-product]')){
          const i=+b.dataset.product,card=b.closest('article');
          card.querySelector('strong').outerHTML='<h2>'+card.querySelector('strong').textContent+'</h2>';
          b.before(Object.assign(document.createElement('span'),{textContent:'1'}));
          if(${capped}&&sm.used[i]===(i===1?8:10))b.replaceWith('今日配额已用完');
        }
      };`);
    await drive(done,'daily limits beside quantity',120);
    assert.deepEqual(await evaluate('sm.made'),[0,0,1,2,3]);
    assert.deepEqual(await evaluate(`${events}.filter(e=>e.type==='world-production-confirmed').map(e=>[e.data.used,e.data.limit])`),[[9,10],[10,10],[8,8],[10,10],[10,10]]);
    assert.equal(await evaluate(`${state}.production.pending`),undefined);
  });
  for(const mode of ['同号双回执','编号缺失','库存冲突','多份数据'])await t.test('工坊末单快照：合金钢卡撤下，'+mode,async()=>{
    await setupShelter(productionScene()+`
      const steel=sm.industry.craft.specialties[0];
      sm.used[0]=steel.craftedToday=10;sm.owned[0]=steel.owned=44;sm.industry.tech.balances.alloySteel=44;
      if('${mode}'!=='编号缺失')sm.industry.craft.shelter.vaultNo=sm.view.vaultNo;
      if('${mode}'==='库存冲突')sm.industry.tech.balances.alloySteel=43;
      if('${mode}'==='多份数据')sm.industry.craft.specialties.push({...steel});
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:0,note:'末单',vaultNo:sm.view.vaultNo,production:{
        day:Math.floor((clock+28800000)/86400000),nextAt:0,held:[{name:'合金钢',used:9,owned:43,at:clock-60000}]}}));
      const original=window.workshop;window.workshop=()=>{original();game.querySelector('[data-product="0"]').closest('article').remove();};`);
    await drive(done,'steel snapshot recovery',120);
    assert.deepEqual(await evaluate('sm.made'),[1,2,3]);
    assert.equal(await evaluate(`${state}.production.held?.length||0`),mode==='同号双回执'?0:1);
    assert.equal(await evaluate(`${events}.filter(e=>e.type==='world-production-confirmed'&&e.data.source==='ark-world').length`),mode==='同号双回执'?1:0);
    const end=await evaluate(`${events}.findLast(e=>e.type==='world-production-end')`);
    if(mode==='同号双回执'){
      assert.equal(end.detail,'四种产品今日均已做满');
      assert.equal(end.data.stops.合金钢,'今日已达额');
      assert.equal(end.data.nextAt-end.at,86400000);
    }else assert.equal(end.data.stops.合金钢,'原单待核对，未重复生产');
  });
  for(const mode of ['已核销','钢卡冲突','快照库存冲突','缺避难所编号','未达额'])await t.test('工坊跨轮达额：'+mode,async()=>{
    await setupShelter(productionScene()+`
      const steel=sm.industry.craft.specialties[0];
      sm.used=[10,8,10,10,0,0];sm.owned[0]=steel.owned=sm.industry.tech.balances.alloySteel=44;
      steel.craftedToday='${mode}'==='未达额'?9:10;
      if('${mode}'!=='缺避难所编号')sm.industry.craft.shelter.vaultNo=sm.view.vaultNo;
      if('${mode}'==='快照库存冲突')sm.industry.tech.balances.alloySteel=43;
      const original=window.workshop;window.workshop=()=>{original();
        const card=game.querySelector('[data-product="0"]').closest('article');
        if('${mode}'==='钢卡冲突')card.querySelector('span').hidden=true;
        else card.remove();
      };`);
    await drive(done,'check capped steel between visits',90);
    const end=await evaluate(`${events}.findLast(e=>e.type==='world-production-end')`);
    assert.equal(end.data.nextAt-end.at,mode==='已核销'?86400000:900000);
    assert.equal(end.detail==='四种产品今日均已做满',mode==='已核销');
    assert.deepEqual(await evaluate('sm.made'),[]);
    assert.equal(await evaluate(`${events}.filter(e=>e.type==='world-production-confirmed').length`),0);
  });
  await t.test('工坊末份保护：错误日额、重复药剂和额外费用均不释放药剂原单',async()=>{
    for(const mode of ['未满','重复','增费']){
      await setupShelter(productionScene()+`
        sm.used[1]='${mode}'==='未满'?7:8;sm.owned[1]=13;sm.rare=0;
        localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:0,note:'末单',vaultNo:sm.view.vaultNo,production:{
          day:Math.floor((clock+28800000)/86400000),nextAt:0,held:[{name:'抗辐药剂',used:7,owned:12,at:clock-60000}]}}));
        const original=window.workshop;window.workshop=()=>{original();
          const b=game.querySelector('[data-product="1"]'),card=b.closest('article');b.remove();
          if('${mode}'==='重复')card.after(card.cloneNode(true));
          if('${mode}'==='增费')card.querySelector('p+p').textContent='消耗：3 份稀有作物 · 1 汽水 · 今日 8/8';
        };`);
      await drive(done,'reject unverifiable cap',120);
      assert.deepEqual(await evaluate('sm.made'),[0,0]);
      assert.equal(await evaluate(`${state}.production.held[0].name`),'抗辐药剂');
    }
  });
  await t.test('大世界每日生产：高库存仍补足余量，先做药剂，不花汽水或配送',async()=>{
    await setupShelter(productionScene());await drive(done,'world workshop production');
    assert.deepEqual(await evaluate('sm.made'),[0,0,1,2,3]);
    assert.deepEqual(await evaluate('sm.used'),[10,8,10,10,0,0]);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(entry=>[entry.scrap,entry.parts])`),[[320,12],[320,12]]);
    assert.equal(await evaluate(`${state}.production.pending`),undefined);
    assert.deepEqual(await evaluate('sm.industryReads'),['GET']);
    assert.equal(await evaluate(`${events}.filter(row=>row.type==='world-production-confirmed').length`),5);
  });
  await t.test('大世界每日生产：钢预算剩一份不挤占留底，三种补给独立加工',async()=>{
    await setupShelter(productionScene({partsReserve:14}));await drive(done,'production respects reserves');
    assert.deepEqual(await evaluate('sm.made'),[0,1,2,3]);
    assert.equal(await evaluate('sm.view.state.resources.parts'),14);
    const stops=await evaluate(`${events}.find(event=>event.type==='world-production-end')?.data.stops`);
    assert.match(stops['合金钢'],/预算|留底/);assert.match(stops['抗辐药剂'],/达额/);
  });
  await t.test('大世界每日生产：逐项解释缺料和工厂未运行，不消耗材料',async()=>{
    await setupShelter(productionScene()+`sm.industry.craft.shelter.smelterLevel=0;sm.rare=2;sm.fine=1;`);
    await drive(done,'no ingredients or smelter');assert.deepEqual(await evaluate('sm.made'),[]);
    const stops=await evaluate(`${events}.find(event=>event.type==='world-production-end')?.data.stops`);
    assert.match(stops['合金钢'],/未运行/);assert.match(stops['抗辐药剂'],/稀有.*不足/);
    for(const name of ['战备口粮','提神特饮'])assert.match(stops[name],/作物.*不足/);
  });
  await t.test('大世界每日生产：工坊资料不可信时精简日志说明未进入原因',async()=>{
    await setupShelter(productionScene()+`sm.industry.craft.shelter.vaultNo=999;`);
    await drive(done,'reject untrusted workshop');assert.deepEqual(await evaluate('sm.made'),[]);
    const check=await evaluate(`${events}.filter(event=>event.type==='shelter-check').at(-1)?.data.worldProduction`);
    assert.equal(check.enabled,true);assert.match(check.reason,/资料|编号/);
  });
  await t.test('大世界每日生产：多轮复核从零补足 38 份，当日再检查不重复进入',async()=>{
    await setupShelter(productionScene()+`sm.used.fill(0);sm.fine=110;sm.rare=24;
      sm.view.state.resources.parts=sm.industry.craft.shelter.parts=120;sm.industry.craft.specialties[0].craftedToday=0;`);
    await drive(done,'first workshop visit',110);
    assert.ok(await evaluate('sm.made.length>0&&sm.made.length<38'));
    for(let visit=0;visit<5&&await evaluate('sm.made.length<38');visit++){
      await evaluate(`clock+=180000;sm.view.state.lastSettledAt=clock;history.pushState({},'','/shelter');renderShelter()`);
      await pulse();await drive(done,'resume daily production',110);
    }
    assert.deepEqual(await evaluate('sm.used'),[10,8,10,10,0,0]);
    assert.deepEqual(await evaluate('[sm.fine,sm.rare,sm.view.state.resources.parts]'),[0,0,0]);
    const reads=await evaluate('sm.industryReads.length');
    await evaluate(`clock+=180000;sm.view.state.lastSettledAt=clock;history.pushState({},'','/shelter');renderShelter()`);
    await pulse();await drive(done,'quota done');
    assert.equal(await evaluate('sm.industryReads.length'),reads);
    assert.equal(await evaluate('sm.made.length'),38);
  });
  await t.test('大世界每日生产：等待生产时关闭授权，旧按钮不再点击',async()=>{
    await setupShelter(productionScene());
    await drive(`location.pathname==='/ark-world'&&document.querySelector('[data-product]')!==null`,'workshop loaded');
    await evaluate(`${panel}.getElementById('shelter-world-production').checked=false;${growthSave}`);
    await drive(`location.pathname==='/activities/expedition'`,'leave on settings change');
    assert.deepEqual(await evaluate('sm.made'),[]);
  });
  await t.test('大世界每日生产：钢配方多出汽水时跳过，不影响农场精制',async()=>{
    await setupShelter(productionScene({},'recipe'));await drive(done,'invalid steel recipe');
    assert.deepEqual(await evaluate('sm.made'),[1,2,3]);
  });
  await t.test('大世界每日生产：仅够一份药剂时用余下两份稀有补齐两份特饮，不购入原料',async()=>{
    await setupShelter(productionScene({partsReserve:26})+`sm.fine=8;sm.rare=5;sm.used[1]=0;sm.used[3]=8;`);
    await drive(done,'supply without waste');
    assert.deepEqual(await evaluate('sm.made'),[1,3,3]);
    assert.deepEqual(await evaluate('[sm.fine,sm.rare]'),[0,0]);
  });
  for(const [peakProduction,power] of [[false,6000],[true,1000],[true,6000]])await t.test('1.20.49 高峰工坊按授权和实存电量复核，开关 '+peakProduction+'，电量 '+power,async()=>{
    await setupShelter(productionScene({worldClaims:true,worldStaff:true,worldLife:true,growthMode:'rush',peakProduction})+`
      localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');
      sm.view.env.disaster={type:'deep_freeze',prepEndsAt:clock-3600000,peakEndsAt:clock+3600000};
      sm.view.state.resources.power=${power};
      let count=0;const fixtureFetch=window.fetch;
      window.fetch=(url,...args)=>{if(String(url).includes('/api/shelter/caravan'))sm.quoteReads=++count;return fixtureFetch(url,...args);};`);
    await drive(done,'world forge at peak',155);
    assert.deepEqual(await evaluate('sm.made'),peakProduction&&power===6000?[0,0,1,2,3]:[],await evaluate(`[${state}.note,${growthText},sm.quoteReads].join(' / ')`));
    assert.ok(await evaluate('sm.quoteReads>0'),'read daily material quote');
    assert.equal(await evaluate('sm.calls.some(a=>a.type.includes("caravan"))'),false);
  });
  for(const restore of [true,false])await t.test('1.20.54 工坊四标题可见而文字不可见，'+(restore?'晚到后核账再生产':'到期保留计划且不生产'),async()=>{
    await setupShelter(productionScene()+`
      const original=workshop;
      window.workshop=()=>{original();if(!sm.restored){
        game.insertAdjacentHTML('afterbegin','<button role="tab" aria-selected="true">跨界工坊</button>');
        game.querySelectorAll('article span').forEach(n=>n.style.opacity='0');
        game.querySelectorAll('article button').forEach(n=>n.hidden=true);
        sm.rendered=clock;
      }};`);
    await drive('!!sm.rendered','four titles',100);await pulse(21000);await pulse(500);
    assert.deepEqual(await evaluate('sm.made'),[]);assert.equal(await evaluate('location.pathname'),'/ark-world');
    if(restore)await evaluate('sm.restored=true;workshop()');
    await drive(done,'bounded render wait',165);
    const end=await evaluate(`(${events}).filter(e=>e.type==='world-production-end').at(-1)?.data`);
    if(restore){
      const made=await evaluate('sm.made');
      assert.deepEqual(made,[0,0,1,2]);
      assert.equal(await evaluate(pending),null);
      assert.ok(await evaluate(`!${state}.production.pending&&${state}.production.nextAt>clock&&${state}.production.nextAt-clock<=60000`));
      await evaluate(`clock=${state}.production.nextAt+1;sm.view.state.lastSettledAt=clock;renderExp();`);await pulse();
      await drive(`${done}&&sm.made.length===5`,'finish remaining workshop order',180);
      assert.deepEqual(await evaluate('sm.made'),[0,0,1,2,3]);
      assert.equal(await evaluate(pending),null);
    }
    else{
      assert.deepEqual(await evaluate('sm.made'),[]);
      assert.equal(end.cards.titles,4);assert.equal(end.cards.single,0);assert.equal(end.reason,'工坊配方未就绪');
      assert.ok(end.elapsedMs>=35000&&end.elapsedMs<50000);
    }
  });
  await t.test('1.20.50 高峰保供从旧设置直接进入当天工坊，两笔跨日订单隔离不补发',async()=>{
    await setupShelter(productionScene({worldClaims:true,worldStaff:true,worldLife:true,growthMode:'rush'})+`
      localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');
      sm.view.env.disaster={type:'deep_freeze',prepEndsAt:clock-3600000,peakEndsAt:clock+3600000};
      sm.view.state.resources.power=6000;
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:0,note:'昨日',vaultNo:sm.view.vaultNo,production:{
        day:Math.floor((clock+28800000)/86400000)-1,nextAt:clock+900000,
        pending:{name:'合金钢',used:12,owned:14,at:clock-86400000},held:[{name:'抗辐药剂',used:6,owned:11,at:clock-86400000}]}}));`);
    await drive(done,'peak allowance',155);
    assert.deepEqual(await evaluate('sm.made'),[0,0,1,2,3]);
    assert.deepEqual(await evaluate(`${state}.production.unresolved.map(x=>[x.name,x.used,x.owned])`),[['抗辐药剂',6,11],['合金钢',12,14]]);
    assert.equal(await evaluate(`${events}.filter(e=>e.type==='world-production-confirmed').length`),5);
  });
  await t.test('1.20.49 工坊跨日旧钢材和药剂单独存证，当天按独立配额生产',async()=>{
    await setupShelter(productionScene()+`
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:0,note:'昨日',vaultNo:sm.view.vaultNo,production:{
        day:Math.floor((clock+28800000)/86400000)-1,nextAt:clock+900000,
        pending:{name:'合金钢',used:12,owned:14,at:clock-86400000},held:[{name:'抗辐药剂',used:6,owned:11,at:clock-86400000}]}}));`);
    await drive(done,'independent daily allowance',150);
    assert.deepEqual(await evaluate('sm.made'),[0,0,1,2,3]);
    assert.deepEqual(await evaluate(`${state}.production.unresolved.map(x=>[x.name,x.used,x.owned,x.day===${state}.production.day-1])`),
      [['抗辐药剂',6,11,true],['合金钢',12,14,true]]);
    assert.equal(await evaluate(`${events}.filter(e=>e.type==='world-production-confirmed').length`),5);
    const check=await evaluate(`${events}.filter(e=>e.type==='shelter-check').at(-1).data.worldProduction`);
    assert.equal(check.pastDue,2);assert.equal(check.held,undefined);assert.equal(check.pending,undefined);
  });
  for(const settled of [false,true])await t.test('工坊隔离复核：上次药剂'+(settled?'回执齐全恢复':'仍未知时独立生产钢和富余口粮'),async()=>{
    await setupShelter(productionScene()+`
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:0,note:'旧版待核对',vaultNo:sm.view.vaultNo,production:{
        day:Math.floor((clock+28800000)/86400000),nextAt:0,pending:{name:'抗辐药剂',used:6,owned:${settled?11:12},at:clock-960000}}}));`);
    await drive(done,'review old order',120);
    assert.deepEqual(await evaluate('sm.made'),settled?[0,0,1,2,3]:[0,0,2,3]);
    assert.equal(await evaluate(`${events}.filter(e=>e.type==='world-production-confirmed'&&e.data.name==='抗辐药剂').length`),settled?2:0);
    if(!settled){
      assert.equal(await evaluate(`${state}.production.held[0].name`),'抗辐药剂');
      await evaluate("clock+=960000;sm.view.state.lastSettledAt=clock;sm.owned[1]=13;history.pushState({},'','/shelter');renderShelter()");
      await pulse();await drive(done,'recover delayed confirmation',110);
      assert.deepEqual(await evaluate('sm.made'),[0,0,2,3,1]);
      assert.equal(await evaluate(`${state}.production.held?.length||0`),0);
    }
  });
  await t.test('大世界每日生产：仅额度变化不确认，保留未决和预算，不重发',async()=>{
    await setupShelter(productionScene({},'stale'));await drive(done,'world production unconfirmed');
    assert.deepEqual(await evaluate('sm.made'),[0]);
    assert.equal(await evaluate(`${state}.production.pending.name`),'合金钢');
    assert.equal(await evaluate(`${state}.constructionLedger.length`),1);
    assert.equal(await evaluate(`${events}.filter(row=>row.type==='world-production-confirmed').length`),0);
  });
  await t.test('大世界每日生产：未授权不进工坊，不因备料目标触发制造',async()=>{
    await setupShelter(productionScene({worldProduction:false,worldIndustry:true,steelTarget:10}));await drive(done,'production opt-in');
    assert.deepEqual(await evaluate('sm.made'),[]);
    assert.equal(await evaluate(`${state}.production`),undefined);
    const check=await evaluate(`${events}.filter(event=>event.type==='shelter-check').at(-1)?.data.worldProduction`);
    assert.equal(check.enabled,false);assert.match(check.reason,/未开启/);
  });
  const disasterScene=(type,hours=2)=>{
    const view=worldGrowthView(),prepEndsAt=view.serverTime+hours*3600000;
    view.env.disaster={type,prepEndsAt,peakEndsAt:prepEndsAt+21600000};
    view.env.unlockedTechs.push('tech_surface_defense');
    return growth({worldLife:true,worldClaims:true,worldPriority:'drone_bay',steelTarget:0},view);
  };
  await t.test('灾前准备：极寒前只补一个发电岗，按整批核算高峰前电力',async()=>{
    await setupShelter(disasterScene('deep_freeze',2.8)+`
      const readStormView=window.shelterData;
      window.shelterData=()=>{const view=readStormView();sm.stormAt=view.serverTime;return view;};`);
    await checkGrowth('assign',0);
    assert.deepEqual(await evaluate('sm.calls.map(row=>[row.residentId,row.roomId])'),[[200,1]]);
    const hours=await evaluate('(sm.view.env.disaster.prepEndsAt-sm.stormAt)/3600000');
    assert.ok(hours>16/6&&hours<=2.8);
    const forecast=Math.floor(1000+12*189-313*hours);
    assert.match(await evaluate(industryText),/极寒[\s\S]*储备目标 3005/);
    assert.ok((await evaluate(industryText)).includes(`高峰前可存 ${forecast}，距目标差 ${3005-forecast}。`));
  });
  await t.test('灾后恢复：刷新后先等实际入仓，再撤临时发电岗，下一轮只建一次港口',async()=>{
    await setupShelter(disasterScene('deep_freeze',2.8)+'sm.fixtureSearch=location.search;');await checkGrowth('assign',0);
    assert.equal(await evaluate(`${state}.worldDuties[0].disaster`),'deep_freeze');
    await evaluate(`clock=sm.view.env.disaster.peakEndsAt;delete sm.view.env.disaster;
      sm.view.state.lastSettledAt=clock;sm.view.state.resources.power=625;`);
    await reloadGrowth();await drive(done,'restock before releasing the worker');
    assert.match(await evaluate(growthText),/灾后.*电力 625\/626/);
    assert.equal(await evaluate('sm.calls.length'),1);
    await evaluate('clock+=1000000;sm.view.state.lastSettledAt=clock;sm.view.state.resources.power=1000;');
    await pulse();await drive(done,'release the temporary worker');
    assert.deepEqual(await evaluate('sm.calls.map(row=>[row.type,row.residentId,row.roomId])'),[['assign',200,1],['assign',200,null]],await evaluate(growthText));
    assert.deepEqual(await evaluate(`${state}.worldDuties`),[]);
    await evaluate('clock+=1000000;sm.view.state.lastSettledAt=clock;');await pulse();await drive(done,'restart construction');
    assert.deepEqual(await evaluate('sm.calls.map(row=>row.type)'),['assign','assign','build']);
    assert.equal(await evaluate('sm.calls[2].room'),'drone_bay');
    assert.equal(await evaluate('sm.view.state.resources.scrap'),36907);assert.equal(await evaluate(pending),null);
    assert.equal(await evaluate(`model.calls.some(call=>call.type==='dispatch')`),false);
  });
  await t.test('灾后恢复：没有调岗的虫潮也记住高峰，维修只提示，实存不足不建港',async()=>{
    const view=worldGrowthView();
    view.env.disaster={type:'insect_swarm',prepEndsAt:view.serverTime-60000,peakEndsAt:view.serverTime+1200000};
    view.state.resources.water=399;view.state.rooms.find(room=>room.type==='water').damaged=true;
    await setupShelter(growth({worldPriority:'drone_bay',worldStaff:false,upgrade:false,dig:false},view)+'sm.fixtureSearch=location.search;');
    await drive(done,'remember peak');assert.equal(await evaluate(`${state}.worldPeakEndsAt`),view.env.disaster.peakEndsAt);
    await evaluate(`clock=sm.view.env.disaster.peakEndsAt;delete sm.view.env.disaster;sm.view.state.lastSettledAt=clock;
      const key='arkengine:auto-shelter:construction:v1';localStorage.setItem(key,JSON.stringify({...JSON.parse(localStorage.getItem(key)),worldStaff:true}));
      history.replaceState({},'','/shelter'+sm.fixtureSearch);renderShelter();`);
    await reloadShelter();await drive(done,'peak gone, low water');
    assert.match(await evaluate(growthText),/灾后.*净水 399\/400/);
    assert.match(await evaluate(industryText),/手动维修.*净水站/);
    assert.deepEqual(await evaluate('sm.calls'),[]);
  });
  await t.test('灾后交接：新预警覆盖预报并刷新后，仍保护上轮食物底线，入仓才复工',async()=>{
    const view=worldGrowthView(),end=view.serverTime+1200000;
    view.env.disaster={type:'insect_swarm',prepEndsAt:view.serverTime-60000,peakEndsAt:end};
    view.state.resources.food=399;
    await setupShelter(growth({worldPriority:'drone_bay',worldStaff:false,upgrade:false,dig:false},view)+'sm.fixtureSearch=location.search;');
    await drive(done,'record first peak');assert.equal(await evaluate(`${state}.worldPeakEndsAt`),end);
    await evaluate(`clock=${end}+60000;sm.view.state.lastSettledAt=clock;
      sm.view.env.disaster={type:'insect_swarm',prepEndsAt:clock+23*3600000,peakEndsAt:clock+25*3600000};
      const key='arkengine:auto-shelter:construction:v1';localStorage.setItem(key,JSON.stringify({...JSON.parse(localStorage.getItem(key)),worldStaff:true}));
      history.replaceState({},'','/shelter'+sm.fixtureSearch);renderShelter();`);
    await reloadShelter();await drive(done,'next warning must preserve recovery');
    assert.equal(await evaluate(`${state}.worldLastPeakEndsAt`),end);
    assert.match(await evaluate(growthText),/食物 399\/400/);assert.deepEqual(await evaluate('sm.calls'),[]);
    await evaluate(`clock+=1000000;sm.view.state.lastSettledAt=clock;history.replaceState({},'','/shelter'+sm.fixtureSearch);renderShelter();`);
    await reloadShelter();await drive(done,'recheck saved prior end');assert.deepEqual(await evaluate('sm.calls'),[]);
    await evaluate('clock+=1000000;sm.view.state.lastSettledAt=clock;sm.view.state.resources.food=400;');
    await pulse();await drive(done,'resume port after restock');
    assert.deepEqual(await evaluate('sm.calls.map(row=>row.room)'),['drone_bay']);
  });
  await t.test('灾后恢复：补岗原单未知，刷新后保留原请求，未确认不记入临时岗',async()=>{
    await setupShelter(disasterScene('deep_freeze',2.8)+'sm.assignUnknown=true;');
    await drive(`${moves}.length===1`,'unconfirmed temporary assignment');
    const original=await evaluate(pending);assert.equal(original.before.worldDuty.disaster,'deep_freeze');
    await reloadShelter();await drive(waiting,'preserve pending temporary assignment');
    assert.equal(await evaluate(`${pending}.id`),original.id);
    assert.equal(await evaluate(`${state}.worldDuties?.length??0`),0);
    assert.equal(await evaluate('sm.calls.length'),1);
  });
  await t.test('灾后恢复：人工换岗优先，清除旧回执不把人调回待命',async()=>{
    await setupShelter(disasterScene('deep_freeze',2.8));await checkGrowth('assign',0);
    await evaluate(`clock=sm.view.env.disaster.peakEndsAt;sm.view.state.lastSettledAt=clock;
      sm.view.state.residents.at(-1).roomId=4;`);
    await pulse();await drive(done,'respect manual reassignment');
    assert.deepEqual(await evaluate(`${state}.worldDuties`),[]);
    assert.equal(await evaluate('sm.view.state.residents.at(-1).roomId'),4);
    assert.equal(await evaluate(`${moves}.length`),1);
  });
  for(const [type,facility,cost] of [['radiation_storm','air_scrubber',800],['insect_swarm','surface_turret',950]])
    await t.test('灾前准备：'+type+'优先建设已授权设施，只支付一笔',async()=>{
      await setupShelter(disasterScene(type));await checkGrowth('build',cost);
      assert.equal(await evaluate('sm.calls[0].room'),facility);
    });
  await t.test('灾前准备：建港窗口打开后进入极寒高峰，确认前撤销',async()=>{
    await setupShelter(growth({worldPriority:'drone_bay'}));
    await drive(`!!document.querySelector('[data-construction-dialog]')`,'world build before cold peak');
    await evaluate(`sm.view.env.disaster={type:'deep_freeze',prepEndsAt:clock,peakEndsAt:clock+3600000};clock+=3000`);
    await drive(done,'cold peak cancels build');
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),37907);
    assert.equal(await evaluate(pending),null);
  });
  const researchText=`${panel}.getElementById('shelter-research-report').textContent`;
  const researchScene=(changes={})=>{
    const view=worldGrowthView();view.env.unlockedTechs=['tech_thermal_t1','tech_grid_stabilizer'];
    return growth({worldResearch:true,worldProduction:false,worldPriority:'awakening_pod',steelTarget:0,build:false,dig:false,upgrade:false,
      ...changes},view)+`sm.industry=${JSON.stringify(researchView(view))};`;
  };
  await t.test('科技优先级：独立保存，不打开建设或按需备料，取消后隐藏',async()=>{
    await setupShelter(paused+growth({build:false,worldGrowth:false}));
    const check=`${panel}.getElementById('shelter-world-research')`;
    assert.equal(await evaluate(check+'.checked'),false);
    for(const value of [true,false]){
      await evaluate(`${check}.checked=${value};${growthSave}`);
      await reloadShelter();
      assert.equal(await evaluate(check+'.checked'),value);
      assert.equal(await evaluate(`${panel}.getElementById('shelter-research-details').hidden`),!value);
      assert.deepEqual(await evaluate(`['world-growth','build','world-industry'].map(k=>${panel}.getElementById('shelter-'+k).checked)`),[false,false,false]);
    }
  });
  for(const dynamic of [false,true])await t.test('科技优先级：'+(dynamic?'与按需备料共享快照':'关闭持续发展仍可分析')+'，仅查一次不消费',async()=>{
    await setupShelter(researchScene({worldGrowth:dynamic,worldIndustry:dynamic,worldStaff:false,worldClaims:false}));
    await drive(done,'technology preview');
    assert.deepEqual(await evaluate('sm.industryReads'),['GET']);
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.match(await evaluate(researchText),/下一项 · 星核装备精工（可手动研发）[\s\S]*13 钢.*缺 10 钢/);
    if(dynamic)assert.match(await evaluate(industryText),/科技尚需 13 钢/);
    assert.equal(await evaluate(`${panel}.getElementById('shelter-research-details').hidden`),false);
  });
  await t.test('科技优先级：已全解锁不反复为报表查工坊，授权制造仍查新库存',async()=>{
    await setupShelter(researchScene({worldGrowth:true,worldStaff:false})+`
      sm.view.env.unlockedTechs=sm.industry.tech.nodes.map(row=>row.key);
      for(const row of sm.industry.tech.nodes)row.unlocked=true;`);
    await drive(done,'complete research');
    assert.deepEqual(await evaluate('sm.industryReads'),['GET']);
    for(const produce of [false,true]){
      await pulse(2000);
      await evaluate(`clock+=20000;sm.view.state.lastSettledAt=clock;
        if(${produce})localStorage.setItem('${budgetKey}',JSON.stringify({...JSON.parse(localStorage.getItem('${budgetKey}')),worldProduction:true}));
        ${panel}.getElementById('shelter-check').click()`);
      await pulse();await drive(done,'recheck research with production '+produce);
      assert.deepEqual(await evaluate('sm.industryReads'),produce?['GET','GET']:['GET']);
    }
    assert.deepEqual(await evaluate('sm.calls'),[]);
  });
  await t.test('科技优先级：单独分析失败不改变已授权首港建设',async()=>{
    await setupShelter(growth({worldResearch:true,worldPriority:'drone_bay'})+'sm.industryStatus=503;');
    await checkGrowth('build',1000);
    assert.deepEqual(await evaluate('sm.industryReads'),['GET']);
    assert.match(await evaluate(researchText),/过期或读取失败/);
  });
  await t.test('按需备料：默认关闭，保存和刷新保留设置，不改变固定份数',async()=>{
    await setupShelter(paused+growth());
    const check=`${panel}.getElementById('shelter-world-industry')`;
    assert.equal(await evaluate(check+'.checked'),false);
    for(const value of [true,false]){
      await evaluate(`${check}.checked=${value};${growthSave}`);
      await reloadShelter();
      assert.equal(await evaluate(check+'.checked'),value);
      assert.equal(await evaluate(`JSON.parse(localStorage.getItem('${budgetKey}')).steelTarget`),10);
    }
    assert.equal(await evaluate('sm.industryReads?.length??0'),0);
  });
  await t.test('按需备料：只读工坊，缺两钢时留料，背包补齐下一轮建港',async()=>{
    await setupShelter(demandScene());await drive(done,'reserve steel');
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.deepEqual(await evaluate('sm.industryReads'),['GET']);
    assert.match(await evaluate(industryText),/背包 0，缺 2.*待做 2 份/);
    assert.match(await evaluate(industryText),/现货可手动加工 2 钢/);
    await evaluate('sm.industry.tech.balances.alloySteel=sm.industry.craft.specialties[0].owned=2;clock+=1000000;sm.view.state.lastSettledAt=clock;');
    await pulse();await checkGrowth('build',1000);
    assert.deepEqual(await evaluate('sm.industryReads'),['GET','GET']);
    assert.match(await evaluate(industryText),/背包 2，缺 0.*已备齐/);
  });
  await t.test('按需备料：工坊查询失败时不解锁预算、不重试、不提交',async()=>{
    await setupShelter(demandScene({scrapReserve:100})+'sm.industryStatus=503;');
    await drive(done,'industry read failed');
    assert.deepEqual(await evaluate('sm.industryReads'),['GET']);
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.match(await evaluate(growthText),/工坊.*暂缓工程/);
  });
  await t.test('按需备料：首港科技已解锁且成品目标为空，无需查询工坊也能建设',async()=>{
    await setupShelter(demandScene({steelTarget:0,worldProduction:false})+'sm.industryStatus=503;');
    await checkGrowth('build',1000);
    assert.equal(await evaluate('sm.industryReads?.length??0'),0);
  });
  const worldCaravan=(delivered,changes={})=>{
    const view=worldGrowthView();view.state.daily.counters={caravan:0};
    for(const item of view.state.items)Object.assign(item,{slot:'outfit',tier:3});
    return growth({steelTarget:0,upgrade:false,dig:false,worldPriority:'drone_bay',budgetMode:'daily',scrapLimit:3000,partsLimit:50,...changes},view)+`
      sm.supplyMode='supplies';sm.caravanFallback={boundSoda:1,item:'六档装备',scrap:576,parts:10};
      sm.caravan={offers:[{slot:1,difficulty:1,scrap:960,parts:16,reward:0,delivered:false,canChooseSupplies:true,supplies:{itemTier:5}},
        {slot:2,difficulty:2,scrap:1920,parts:33,reward:0,delivered:false,canChooseSupplies:true,supplies:{itemTier:5}},
        {slot:8,difficulty:3,scrap:2880,parts:50,reward:0,delivered:${delivered},canChooseSupplies:true,supplies:{itemTier:6,boundSoda:1}}]};
      localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify({explore:false,caravanReserve:true,caravanSoda:true,quests:false,
        training:false,medical:false,radio:false,combatGear:false,tier:0,hours:6,stimpaks:2,reserve:2,chance:70,attempts:1,trainTarget:6}));`;
  };
  for(const [power,enabled] of [[6000,true],[10,true],[6000,false]])await t.test('1.20.50 极寒三星保供 '+power+' 电，授权 '+enabled+'，只在预算和储备通过时交一次',async()=>{
    await setupShelter(worldCaravan(false,{worldClaims:true,worldStaff:true,worldLife:true,worldProduction:false,
      build:false,growthMode:'rush',...(!enabled?{peakProduction:false}:{})})+`
      localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');
      sm.view.env.disaster={type:'deep_freeze',prepEndsAt:clock-3600000,peakEndsAt:clock+3600000};
      sm.view.state.resources.power=${power};sm.view.state.resources.parts=50;`);
    await drive(done,'managed peak supplies',120);
    const orders=await evaluate('sm.calls.filter(c=>c.type==="caravan").map(c=>[c.slot,c.rewardMode])');
    assert.deepEqual(orders,enabled&&power===6000?[[8,'supplies']]:[],await evaluate(`${state}.note+' / '+${growthText}.slice(0,240)`));
  });
  await t.test('三星商队：26 零件时不抢日额建港，补到 50 只交三星并按全价记一次',async()=>{
    await setupShelter(worldCaravan(false));await drive(done,'protect pending caravan budget');
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.match(await evaluate(growthText),/本轮可用 120 废料、0 零件[\s\S]*先交三星/);
    await evaluate('sm.view.state.resources.parts=50;clock+=1000000;sm.view.state.lastSettledAt=clock;');
    await pulse();await drive(done,'spend protected caravan budget');
    assert.deepEqual(await evaluate('sm.calls.map(row=>[row.type,row.slot,row.rewardMode])'),[['caravan',8,'supplies']]);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(row=>[row.scrap,row.parts])`),[[2880,50]]);
    assert.deepEqual(await evaluate('[sm.view.state.resources.scrap,sm.view.state.resources.parts]'),[35603,10]);
    assert.match(await evaluate(growthText),/一星.*全额还差 960 废料、16 零件/);
  });
  await t.test('按需备料：先交三星再以真实余料计算工业缺口，仍不交低星',async()=>{
    await setupShelter(worldCaravan(false,{worldIndustry:true,steelTarget:2})+
      `sm.industry=${JSON.stringify(industryView(worldGrowthView()))};sm.view.state.resources.parts=50;`);
    await drive(done,'caravan before flexible industrial targets');
    assert.deepEqual(await evaluate('sm.calls.map(row=>[row.type,row.slot])'),[['caravan',8]]);
    assert.deepEqual(await evaluate('sm.industryReads'),['GET']);
    assert.match(await evaluate(industryText),/另留 24 零件（缺 14）/);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(row=>[row.scrap,row.parts])`),[[2880,50]]);
  });
  await t.test('低星商队：三星已手动交付时面板按剩余额度建议一星，不交低星单',async()=>{
    await setupShelter(worldCaravan(true,{build:false}));await drive(done,'lower star preview');
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.match(await evaluate(growthText),/只读补给建议.*可用 2000 废料、26 零件[\s\S]*一星.*可手动考虑[\s\S]*二星.*差 0 废料、7 零件/);
  });
  const scoutMode=`localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify({explore:true,sodaEfficiency:true,quests:false,
    training:false,medical:false,radio:false,combatGear:false,tier:0,hours:6,stimpaks:2,reserve:2,chance:70,attempts:1,trainTarget:6}));`;
  await t.test('大世界旧预算：未标记的七项零预算即使库存充足也不交三星、不施工',async()=>{
    await setupShelter(worldCaravan(false)+`sm.view.state.resources.parts=50;
      localStorage.removeItem('arkengine:auto-defaults:shelter:v1');
      localStorage.setItem('${budgetKey}',JSON.stringify({build:false,upgrade:false,dig:false,scrapLimit:0,partsLimit:0,scrapReserve:0,partsReserve:0}));`);
    await drive(done,'honor legacy zero budget',160);
    assert.deepEqual(await evaluate('sm.calls.map(row=>row.type).filter(type=>type!=="assign")'),[]);
    assert.equal(await evaluate('sm.caravan.offers.at(-1).delivered'),false);
    assert.equal(await evaluate('sm.view.state.resources.parts'),50);
    assert.equal(await evaluate(`${state}.caravan?.pending??null`),null);
  });
  const afterTrade=async(lost,fire=false)=>{
    // The server has already delivered the supplies. Only its response differs.
    await setupShelter(worldCaravan(false,{build:false,worldClaims:true})+scoutMode.replace('explore:true','explore:true,defense:true')+`
      sm.fixtureSearch=location.search;sm.endRescue=true;sm.resultMessages={collect:'收到 8 零件'};
      sm.view.state.resources.parts=50;sm.view.state.resources.stimpak=0;sm.view.drops.minMinutes=120;
      const send=window.fetch;window.fetch=async function(url,options){
        const response=await send.call(window,url,options);
        if(${lost}&&String(url).endsWith('/api/shelter/caravan')&&options?.method==='POST'&&response.ok)return new Response('{}',{status:503});
        return response;
      };`);
    await drive(done,'first delivery',160);
    assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['caravan']);
    assert.equal(await evaluate('sm.caravan.offers.at(-1).delivered'),true);
    assert.equal(await evaluate('sm.view.state.resources.parts'),10);
    const original=await evaluate(`${state}.caravan.pending`);
    assert.equal(!!original,lost);
    await evaluate(`clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock;
      const room=sm.view.state.rooms.find(room=>room.id===2001);
      if(${fire})room.incident={kind:'fire',hp:10,maxHp:10};
      else {sm.view.state.resources.stimpak=4;room.stored=9;}`);
    await reloadGrowth();await drive(done,'next visit after delivery',160);
    assert.deepEqual(await evaluate(`${state}.caravan.pending`),original);
    assert.equal(await evaluate(`(${state}.constructionLedger||[]).length`),lost?0:1);
    return original;
  };
  for(const lost of [false,true])await t.test(`大世界原单隔离：三星${lost?'丢失回执':'正常回执'}后仍派探险、收零件且不重交`,async()=>{
    const original=await afterTrade(lost);
    assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['caravan','explore_start','collect']);
    assert.equal(await evaluate('sm.view.state.resources.parts'),18);
    if(lost){
      assert.match(await evaluate(`${state}.note`),/商队.*待核对/);
      await evaluate(`clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock;`);
      await reloadGrowth();await drive(done,'unknown still reserved',160);
      assert.deepEqual(await evaluate(`${state}.caravan.pending`),original);
      assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['caravan','explore_start','collect']);
    }
  });
  await t.test('大世界原单隔离：三星丢失回执后冶炼炉起火仍可救援',async()=>{
    await afterTrade(true,true);
    assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['caravan','rescue_incident']);
    assert.equal(await evaluate('sm.view.state.rooms.find(room=>room.id===2001).incident'),null);
    assert.equal(await evaluate(pending),null);
  });
  const oldHelp=`const help={id:'help-pending',vault:sm.view.vaultNo,target:33,day:sm.view.state.daily.day,at:clock-60000};
    localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:0,note:'old help',vaultNo:sm.view.vaultNo,
      social:{day:help.day,entries:[],pending:help}}));`;
  await t.test('大世界原单隔离：互助回执未知仍可救援，互助不重发',async()=>{
    await setupShelter(furnaceRescue(true,'fire')+oldHelp);
    await drive(done,'rescue without replaying help',140);
    assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['rescue_incident']);
    assert.equal(await evaluate(`${state}.social.pending.id`),'help-pending');
  });
  for(const [reward,space,collectScrap] of [[null,100,false],[13,72,false],[13,73,true]])
    await t.test(`大世界原单隔离：互助奖励${reward??'未知'}，剩${space}格时按预留收废料，零件照收`,async()=>{
      // 单间 1 格回收站提供 600 容量，基础容量 1500。
      await setupShelter(limited+oldHelp.replace('target:33',reward===null?'target:33':`target:33,helpScrap:${reward}`)+`
        const vault=sm.view.state;sm.tab='居民';vault.tutorial.dismissed=true;vault.resources.scrap=2100-${space};
        vault.rooms.push({...vault.rooms[0],id:2,type:'scrap',floor:1,width:1,stored:60});`);
      await drive(done,'preserve pending help capacity',160);
      assert.deepEqual(await evaluate('sm.tabs'),['避难所']);
      assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.roomId??null])'),
        collectScrap?[['collect_all',null]]:[['collect',1]]);
      assert.deepEqual(await evaluate('[sm.view.state.resources.parts,sm.view.state.resources.scrap,sm.view.state.rooms[1].stored]'),
        [46,2100-space+(collectScrap?60:0),collectScrap?0:60]);
      assert.equal(await evaluate(`${state}.social.pending.id`),'help-pending');
      assert.equal(await evaluate(`${state}.social.pending.helpScrap??null`),reward);
      assert.deepEqual(await evaluate(`${state}.social.entries`),[]);
    });
  await t.test('大世界原单隔离：未授权防守时不因旧互助记录放行救援',async()=>{
    await setupShelter(furnaceRescue(false,'fire')+oldHelp);
    await drive(done,'preserve defense pause');
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.equal(await evaluate(`${state}.social.pending.id`),'help-pending');
  });
  const tradeHold=`const s=sm.view.state;const original={id:'trade-hold',vaultNo:sm.view.vaultNo,slot:8,day:s.daily.day,
    at:clock-60000,sodaDay:1,cost:{scrap:2880,parts:50}};
    localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:0,note:'old trade',vaultNo:sm.view.vaultNo,
      caravan:{pending:original}}));`;
  for(const [label,original] of [['商队',tradeHold],['互助',oldHelp]])await t.test(`大世界接续：${label}回执未明时不扩展居民、装备、小队和维修权限`,async()=>{
    await setupShelter(worldActivities({medical:true,quests:true,combatGear:true},{upgrade:true},damagedView())+original+`
      sm.view.state.resources.stimpak=5;sm.view.state.residents[0].hp=55;
      Object.assign(sm.view.state.residents.at(-1),{deadAt:clock-60000,hp:0});
      sm.view.state.items.push({id:920,slot:'weapon',tier:6,name:'闲置装备',damage:[20,30]});`);
    await drive(done,'preserve auxiliary isolation');assert.deepEqual(await evaluate(actions),[]);
    assert.equal(await evaluate(`Boolean(${state}.${label==='商队'?'caravan':'social'}.pending)`),true);
  });
  for(const free of [1,2])await t.test(`大世界原单隔离：三星保留一格装备位，空${free}格时按容量决定免费档`,async()=>{
    await setupShelter(growth({worldClaims:true})+tradeHold+`
      sm.ui20261109=true;sm.ui20261201=true;s.season={...s.season,points:300,claimedFree:[1,2,3,4]};
      s.items=Array.from({length:30-${free}},(_,i)=>({id:7000+i,slot:'outfit',tier:1,bonus:{str:1}}));
      for(const person of s.residents){person.weaponId=null;person.outfitId=null;}
      s.rooms.find(room=>room.id===2001).stored=9;sm.resultMessages={collect:'收到 8 零件'};`);
    await drive(done,'reserve gear slot for pending supplies',150);
    assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),free===1?['collect']:['collect','claim_season']);
    assert.equal(await evaluate(`${state}.caravan.pending.id`),'trade-hold');
  });
  await t.test('大世界原单隔离：商队所属避难所不一致时不能派人、收取或消费',async()=>{
    await setupShelter(growth({worldClaims:true})+scoutMode+tradeHold.replace('vaultNo:sm.view.vaultNo','vaultNo:999')+`
      s.resources.stimpak=4;sm.view.drops.minMinutes=120;s.rooms.find(room=>room.id===2001).stored=9;`);
    await drive(done,'wrong vault isolated');
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.match(await evaluate(`${state}.note`),/编号不一致/);
  });
  await t.test('大世界原单隔离：商队原回执迟到后只记账一次，不重复交付',async()=>{
    await setupShelter(worldCaravan(false,{build:false,worldClaims:false})+`sm.fixtureSearch=location.search;sm.view.state.resources.parts=50;
      const send=window.fetch;window.fetch=async(url,options)=>{
        const response=await send(url,options);
        if(url==='/api/shelter/caravan'&&options?.method==='POST')await new Promise(resolve=>{sm.releaseTrade=resolve;});
        return response;
      };`);
    await drive('!!sm.releaseTrade','trade pending');
    await drive(done,'delivery still unknown',140);
    const original=await evaluate(`${state}.caravan.pending.id`);
    await evaluate(`sm.releaseTrade();`);
    await drive(`${state}.caravan.pending?.tokens===0`,'late response recorded after leaving');
    await evaluate(`clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock;`);
    await reloadGrowth();await drive(`${done}&&!${state}.caravan.pending`,'reconcile delayed receipt',140);
    assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['caravan']);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(e=>[e.id,e.scrap,e.parts])`),[[original,2880,50]]);
  });
  await t.test('首格联动：核对三星留料和工坊后才派新探险，不提前交单或抢走唯一值班人',async()=>{
    const view=worldGrowthView();view.state.resources.stimpak=4;view.drops.minMinutes=120;
    for(const person of view.state.residents)person.locked=person.id!==200;
    await setupShelter(growth({worldPriority:'drone_bay',worldIndustry:true,steelTarget:2,upgrade:false,dig:false},view)+
      scoutMode.replace('explore:true','explore:true,caravanReserve:true')+`
      sm.industry=${JSON.stringify(industryView(view))};
      sm.caravan={offers:[{slot:8,difficulty:3,scrap:2880,parts:50,reward:0,delivered:false,canChooseSupplies:true,supplies:{itemTier:6,boundSoda:1}}]};`);
    await drive(done,'reserve only after checking both sources',160);
    assert.deepEqual(await evaluate('sm.industryReads'),['GET']);
    assert.deepEqual(await evaluate('sm.calls.map(row=>[row.type,row.room])'),[['build','drone_bay']],await evaluate(growthText));
    assert.equal(await evaluate('sm.view.state.resources.stimpak'),4);assert.equal(await evaluate(pending),null);
  });
  await t.test('首格联动：先补整批更早的回收站，再建港和值班，普通探险不抽走两名必要居民',async()=>{
    const view=worldEconomyView(true),config={...lifeConfig,build:true,worldPriority:'drone_bay',worldClaims:true,budgetMode:'daily',scrapLimit:1000};
    view.state.resources.scrap=1300;view.state.resources.stimpak=4;view.drops.minMinutes=120;
    view.state.residents.at(-2).stats.end=5;view.state.rooms.find(room=>room.id===12).stored=90;
    await setupShelter(growth(config,view)+scoutMode+`localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');`);
    await drive(done,'reserve worker and restore recycling',160);
    assert.deepEqual(await evaluate('sm.calls.map(row=>[row.type,row.residentId,row.roomId])'),[['assign',199,12]],await evaluate(growthText));
    assert.equal(await evaluate('sm.view.state.resources.scrap'),1300);
    await evaluate('clock+=1000000;sm.view.state.lastSettledAt=clock;');await pulse();await drive(done,'build staffed port');
    assert.deepEqual(await evaluate('sm.calls.map(row=>row.type)'),['assign','build'],await evaluate(growthText));
    assert.equal(await evaluate('sm.calls[1].room'),'drone_bay');
    await evaluate('clock+=1000000;sm.view.state.lastSettledAt=clock;sm.view.progress.score++;');await pulse();
    await drive(done,'staff before exploring');
    assert.deepEqual(await evaluate('sm.calls.map(row=>row.type)'),['assign','build','assign'],await evaluate(growthText));
    assert.equal(await evaluate('sm.calls[2].residentId'),200);
    assert.equal(await evaluate('sm.view.state.residents.at(-1).roomId===sm.view.state.rooms.at(-1).id'),true);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(row=>row.scrap)`),[1000]);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),300);assert.equal(await evaluate(pending),null);
  });
  await t.test('首格联动：有替补时普通探险照常出发，剩余人员仍可建港',async()=>{
    const view=worldGrowthView();view.state.resources.stimpak=4;view.drops.minMinutes=120;
    for(const person of view.state.residents)if(person.id<199)person.locked=true;else person.roomId=null;
    await setupShelter(growth({worldPriority:'drone_bay',steelTarget:0},view)+scoutMode);
    await drive(done,'scout with a spare worker',160);
    assert.deepEqual(await evaluate('sm.calls.map(row=>row.type)'),['explore_start','build'],await evaluate(growthText));
    assert.equal(await evaluate('sm.calls[1].room'),'drone_bay');assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界联动：满编补派后仍能逐房收料和建设，保留两针且不重复记账',async()=>{
    const view=worldGrowthView();view.state.resources.stimpak=4;view.drops.minMinutes=120;
    view.state.rooms.find(room=>room.id===2001).stored=9;
    await setupShelter(growth({worldClaims:true},view)+`sm.resultMessages={collect:'收到 8 零件'};
      localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify({explore:true,sodaEfficiency:true,quests:false,
        training:false,medical:false,radio:false,combatGear:false,tier:0,hours:6,stimpaks:2,reserve:2,chance:70,attempts:1,trainTarget:6}));`);
    await drive(done,'world expedition then collect and build',160);
    assert.deepEqual(await evaluate('sm.calls.map(action=>action.type)'),['explore_start','collect','build']);
    assert.equal(await evaluate('sm.calls[0].abyss'),false);
    assert.deepEqual(await evaluate('[sm.view.state.resources.stimpak,sm.view.state.resources.parts,sm.view.state.resources.scrap]'),[2,34,36907]);
    assert.deepEqual(await evaluate(`${state}.campaign.trips.map(trip=>trip.hours)`),[2]);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(row=>row.scrap)`),[1000]);
    assert.equal(await evaluate(pending),null);
  });
  for(const enough of [true,false])await t.test(`大世界持续发展：首港确认后还有工程，15秒复查后${enough?'接续下一项':'不再有余料就停工'}`,async()=>{
    await setupShelter(growth());await checkGrowth('build',1000);
    const check=`${events}.filter(event=>event.type==='shelter-check').at(-1)`;
    const first=await evaluate(check);
    assert.equal(first.data.nextAt-first.at,15000,JSON.stringify(first.data.visit));
    assert.equal(first.data.visit.waitMs,15000);
    assert.ok(['build','upgrade','dig'].includes(first.data.visit.nextKind));
    await evaluate(`${enough?'':'sm.view.state.resources.scrap=0;'}clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock;`);
    await pulse();await drive(`${done}&&${check}?.at>${first.at}`,'recheck after construction');
    assert.deepEqual(await evaluate('sm.calls.map(action=>action.type)'),enough?['build',first.data.visit.nextKind]:['build']);
    assert.equal(await evaluate(`sm.calls.filter(action=>action.room==='drone_bay').length`),1);
    assert.equal(await evaluate(`${state}.constructionLedger.length`),enough?2:1);
  });
  await t.test('生产配套：温室旁建餐厅共用增产，160 废料补足供给，完工后才计加成',async()=>{
    const v=worldExpansionView('hydroponics');
    await setupShelter(growth({...lifeConfig,worldProduction:false,build:true,budgetMode:'daily',scrapLimit:900},v)+'sm.fixtureSearch=location.search;');
    await checkGrowth('build',160);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.room,a.floor,a.col])'),[['diner',27,3]]);
    const report=`${events}.filter(event=>event.type==='shelter-check').at(-1).data.industrySnapshot.life`;
    const before=await evaluate(`${report}.production.food`);
    await evaluate(`clock=sm.view.state.rooms.at(-1).builtAt+1000;sm.view.serverTime=clock;(${syncWorldLevel})(sm.view);
      sm.view.state.lastSettledAt=clock;localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({...${state},nextAt:0}));`);
    await reloadGrowth();await drive(done,'hydroponics with diner',120);
    assert.deepEqual(await evaluate(actions),['build','assign'],await evaluate(growthText));
    assert.equal(await evaluate('sm.calls.at(-1).roomId'),await evaluate('sm.view.state.rooms.at(-1).id'));
    const after=await evaluate(report);
    assert.ok(after.production.food>=after.demand.food*1.2&&after.production.food>before+20);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(entry=>entry.scrap)`),[160]);
    assert.equal(await evaluate(pending),null);
  });
  for(const [type,cost] of [['fusion_reactor',1320],['hydroponics',900]]){
    await t.test(`大世界扩建：${type} 实价扣费，施工中刷新不重复，完工再补岗`,async()=>{
      const config={...lifeConfig,worldProduction:false,build:true,budgetMode:'daily',scrapLimit:cost};
      const v=worldExpansionView(type);
      // 另测温室所在层无邻位，单独新建餐厅不足以保供，必须按原价扩建温室。
      if(type==='hydroponics'){
        v.state.rooms.push({...v.state.rooms.find(r=>r.id===6001),id:6004,col:3,type:'battery_bank',level:1,width:5});
        syncWorldLevel(v);
      }
      await setupShelter(growth(config,v)+'sm.fixtureSearch=location.search;');
      await checkGrowth('build',cost);
      const site=type==='fusion_reactor'?[27,4]:[25,6];
      assert.deepEqual(await evaluate('sm.calls.map(action=>[action.room,action.floor,action.col])'),[[type,...site]]);
      const revisit=async change=>{
        await evaluate(`clock+=60000;${change}sm.view.state.lastSettledAt=clock;
          localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({...${state},nextAt:0}));`);
        await reloadGrowth();await drive(done,'expanded facility revisit');
      };
      await revisit('');assert.deepEqual(await evaluate(actions),['build']);
      const report=`${events}.filter(event=>event.type==='shelter-check').at(-1).data.industrySnapshot.life`;
      assert.deepEqual(await evaluate(`${report}.facilities.${type}`),{levels:[0,0,1],operating:1,building:1});
      await revisit(`clock=sm.view.state.rooms.at(-1).builtAt+1000;sm.view.serverTime=clock;(${syncWorldLevel})(sm.view);`);
      assert.deepEqual(await evaluate(actions),['build','assign'],await evaluate(growthText));
      assert.equal(await evaluate('sm.calls.at(-1).roomId'),await evaluate('sm.view.state.rooms.at(-1).id'));
      assert.equal(await evaluate('sm.view.progress.level'),21);
      const resource=type==='fusion_reactor'?'power':'food';
      const life=await evaluate(report);
      assert.deepEqual(life.facilities[type],{levels:[1,0,1],operating:2,building:0});
      assert.ok(life.production[resource]>=life.demand[resource]*1.2);
      if(type==='fusion_reactor')assert.ok(life.production.power>=432);
      assert.deepEqual(await evaluate(`${state}.constructionLedger.map(entry=>entry.scrap)`),[cost]);
      assert.equal(await evaluate(pending),null);
    });
  }
  await t.test('大世界扩建：未指定首格时新探险也不带走在建核聚变堆唯一候选，有替补则放行',async()=>{
    for(const spare of [false,true]){
      const view=worldExpansionView(),stock=view.state;
      stock.resources.stimpak=4;stock.resources.power=3000;view.drops.minMinutes=120;
      for(const person of stock.residents)person.locked=person.id<(spare?199:200);
      stock.rooms.push({...stock.rooms[0],id:6003,type:'fusion_reactor',floor:25,col:6,width:1,level:1,builtAt:view.serverTime+600000});
      await setupShelter(growth({...lifeConfig,build:true,worldProduction:false,budgetMode:'daily',scrapLimit:0},syncWorldLevel(view))+scoutMode);
      await drive(done,'keep one expansion worker',160);
      assert.deepEqual(await evaluate(actions),spare?['explore_start']:[],await evaluate(growthText));
      assert.equal(await evaluate('sm.view.state.resources.stimpak'),spare?2:4);
      assert.equal(await evaluate(pending),null);
    }
  });
  await t.test('大世界扩建：报价变化、撤销建设或科技变化不提交第二座核聚变堆',async()=>{
    for(const change of ['price','authorization','technology']){
      await setupShelter(growth({...lifeConfig,worldProduction:false,build:true},worldExpansionView())+
        (change==='price'?'sm.wrongConstructionPrice=1;':''));
      if(change!=='price'){
        await drive(`!!document.querySelector('[data-construction-dialog]')`,'second reactor build dialog');
        await evaluate(change==='authorization'?`${panel}.getElementById('shelter-world-growth').checked=false;${growthSave}`:'sm.view.env.unlockedTechs=[];');
      }
      await drive(done,'cancel second reactor '+change);
      assert.deepEqual(await evaluate('sm.calls'),[],change);
      assert.equal(await evaluate(`${state}.constructionLedger?.length||0`),0);
      assert.equal(await evaluate(pending),null);
    }
  });
  await t.test('大世界优化：均衡追级跳过普通扩仓，找到高级仓库后只续建一格',async()=>{
    const view=worldLevelStorageView();
    view.state.rooms.find(room=>room.id===2004).level=1;
    await setupShelter(growth({growthMode:'balanced',worldStaff:false,worldProduction:false,worldLife:false,worldClaims:false,
      steelTarget:0,upgrade:false,dig:false},syncWorldLevel(view))+'sm.fixtureSearch=location.search;');
    await checkGrowth('build',112);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.room,a.floor,a.col])'),[['storage',27,4]]);
    await evaluate(`clock=sm.view.state.rooms.at(-1).builtAt+1000;sm.view.progress.score++;sm.view.state.lastSettledAt=clock;
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({...${state},nextAt:0}));`);
    await reloadGrowth();await drive(done,'balanced completed storage');
    assert.deepEqual(await evaluate(actions),['build']);assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界追级：排队仓库预留两种材料，异层只扣一笔新建费且不重复提交',async()=>{
    const view=worldLevelStorageView(),store=view.state.rooms.find(room=>room.id===4001);
    store.level=2;store.upgradeQueuedAt=view.serverTime-600000;
    const config={worldStaff:false,steelTarget:0,worldProduction:false,budgetMode:'daily',scrapLimit:592,partsLimit:15};
    await setupShelter(growth(config,syncWorldLevel(view))+'sm.fixtureSearch=location.search;');
    await checkGrowth('build',112);
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.room,action.floor,action.col])'),[['storage',25,6]]);
    const queue=await evaluate(`${events}.filter(event=>event.type==='shelter-check').at(-1).data.constructionQueue`);
    assert.deepEqual([queue.ready,queue.scrap,queue.parts,queue.rooms[0].id],[true,480,15,store.id]);
    await evaluate(`clock+=60000;sm.view.state.lastSettledAt=clock;
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({...${state},nextAt:0}));`);
    await reloadGrowth();await checkGrowth('build',112);
    assert.equal(await evaluate('sm.view.state.rooms.find(room=>room.id===4001).upgradeQueuedAt'),store.upgradeQueuedAt);
  });
  await t.test('大世界追级：不缺仓容时下挖与建仓并行，刷新不重建，完工后按实际费用升级',async()=>{
    const view=worldLevelStorageView(),config={worldStaff:false,steelTarget:0,worldProduction:false};
    await setupShelter(growth(config,view)+'sm.fixtureSearch=location.search;');
    await checkGrowth('build',112);
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.room,action.floor,action.col])'),[['storage',27,4]]);
    assert.deepEqual(await evaluate("sm.view.state.rooms.filter(r=>r.floor===27&&r.type!=='elevator').sort((a,b)=>a.col-b.col).map(r=>r.type)"),
      ['freight_hub','storage','storage']);
    const revisit=async change=>{
      await evaluate(`clock+=60000;${change}sm.view.state.lastSettledAt=clock;
        localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({...${state},nextAt:0}));`);
      await reloadGrowth();await drive(done,'recheck scoring warehouse');
    };
    await revisit('');assert.deepEqual(await evaluate(actions),['build']);
    const progress=`${events}.filter(event=>event.type==='shelter-check').at(-1).data.industrySnapshot.levelProgress`;
    assert.equal(await evaluate(`${progress}.committed-${progress}.score`),4);
    await revisit(`clock=sm.view.state.rooms.at(-1).builtAt+1000;sm.view.progress.score++;
      localStorage.setItem('${budgetKey}',JSON.stringify({...JSON.parse(localStorage.getItem('${budgetKey}')),build:false}));`);
    assert.deepEqual(await evaluate(actions),['build','upgrade']);
    assert.equal(await evaluate('sm.calls.at(-1).roomId'),await evaluate('sm.view.state.rooms.at(-1).id'));
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(entry=>entry.scrap)`),[112,200]);
    assert.equal(await evaluate('sm.view.state.digging.floor'),28);
  });
  await t.test('大世界持续发展：合并一级仓库，按目标列和新增格数确认',async()=>{
    await setupShelter(growth({worldStaff:false,dig:false,upgrade:false})+'sm.mergeStorage=true;');
    await checkGrowth('build',96);
    assert.equal(await evaluate('sm.view.state.rooms.find(room=>room.id===2004).width'),2);
  });
  await t.test('大世界持续发展：先收实有整批，再按新库存提交一项工程',async()=>{
    const view=worldGrowthView();view.state.rooms.find(room=>room.id===2001).stored=9;
    await setupShelter(growth({worldClaims:true},view)+`sm.resultMessages={collect:'收到 8 零件'};`);
    await drive(done,'world collect then build');
    assert.deepEqual(await evaluate('sm.calls.map(action=>action.type)'),['collect','build'],await evaluate(`${state}.note`));
    assert.equal(await evaluate('sm.view.state.resources.parts'),34);
    assert.equal(await evaluate('sm.view.state.rooms.find(room=>room.id===2001).stored'),1);
    assert.equal(await evaluate(`${state}.constructionLedger.length`),1);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界持续发展：展开管理、二次确认升级仓库',async()=>{
    await setupShelter(growth({build:false,dig:false})+'sm.collapsedManagement=true;');await checkGrowth('upgrade',200);
    assert.equal(await evaluate('sm.calls[0].roomId'),2004);
    assert.ok(await evaluate('sm.view.state.rooms.find(room=>room.id===2004).upgradeAt>clock'));
  });
  const upgradeScene=growth({build:false,dig:false})+`sm.collapsedManagement=true;`;
  for(const mode of ['暂时禁用','首次缺失','持续禁用','费用变化'])await t.test('升级报价复核：'+mode+'时只重算一次且不误扣料',async()=>{
    await setupShelter(upgradeScene+`
      const openUpgrade=window.openConstruction;sm.openCount=0;
      window.openConstruction=(kind,target)=>{
        sm.openCount++;
        if('${mode}'==='费用变化')sm.wrongConstructionPrice=1;
        openUpgrade(kind,target);
        const dialog=document.querySelector('[data-construction-dialog="upgrade"]');
        const b=[...dialog.querySelectorAll('button')].find(el=>el.textContent.startsWith('升到'));
        if('${mode}'==='持续禁用'||'${mode}'==='暂时禁用'&&sm.openCount===1)b.disabled=true;
        if('${mode}'==='首次缺失'&&sm.openCount===1)b.remove();
      };`);
    if(mode==='暂时禁用'||mode==='首次缺失')await checkGrowth('upgrade',200);
    else{
      await drive(done,'no unsafe upgrade',100);
      assert.deepEqual(await evaluate('sm.calls'),[]);
      assert.equal(await evaluate(pending),null);
    }
    assert.equal(await evaluate('sm.openCount'),mode==='费用变化'?1:2);
    const rows=await evaluate(`${events}.filter(e=>e.type==='shelter-construction-cancelled').map(e=>e.data)`);
    assert.equal(rows[0].quoteDisabled,mode.endsWith('禁用'));
    assert.equal(rows[0].upgradeMissing,mode==='首次缺失');
  });
  const upgradeFire=async(mode,room=2001,rescueMode='normal')=>{
    await setupShelter(upgradeScene+scoutMode.replace('explore:true','explore:false,defense:true')+`
      sm.mode='${mode}';sm.fixtureSearch=location.search;sm.endRescue=true;`);
    await drive(waiting,'unconfirmed warehouse upgrade',150);
    const original=await evaluate(pending);
    assert.equal(original.kind,'upgrade');assert.equal(original.targets[0],2004);
    assert.equal(!!original.result?.responseFinishedAt,mode==='error');
    await evaluate(`clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock;sm.mode='${rescueMode}';
      sm.view.state.rooms.find(row=>row.id===${room}).incident={kind:'fire',hp:10,maxHp:10};`);
    await reloadGrowth();await drive(waiting,'fire while upgrade awaits evidence',170);
    assert.equal(await evaluate(`(${state}.constructionLedger||[]).length`),0);
    return original;
  };
  await t.test('大世界工程隔离：已返回的未知仓库升级不阻止冶炼炉救援，原单不变',async()=>{
    const original=await upgradeFire('error');
    assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['upgrade','rescue_incident']);
    assert.equal(await evaluate('sm.view.state.rooms.find(r=>r.id===2001).incident'),null);
    assert.deepEqual(await evaluate(pending),original);
    assert.ok(await evaluate(`${events}.some(e=>e.type==='shelter-confirmed'&&e.data.kind==='rescue'&&e.data.independent)`));
  });
  for(const [mode,room,label] of [['unknown',2001,'仍在途'],['error',2004,'同一房间']])
    await t.test('大世界工程隔离：'+label+'不叠加救援也不重复升级',async()=>{
      const original=await upgradeFire(mode,room);
      assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['upgrade']);
      assert.deepEqual(await evaluate(pending),original);
    });
  await t.test('大世界工程隔离：独立救援被明确拒绝只归档救援，保留工程且刷新不再发送',async()=>{
    const original=await upgradeFire('error',2001,'reject-rescue');
    for(let pass=0;pass<2;pass++){
      if(pass){
        await evaluate(`clock=${state}.nextAt+1000;sm.mode='normal';sm.view.state.lastSettledAt=clock;`);
        await reloadGrowth();await drive(waiting,'do not resend rejected rescue or upgrade',150);
      }
      assert.deepEqual(await evaluate(pending),original);
      const recovery=await evaluate(`${state}.rescueRecovery`);
      assert.equal(recovery.outcome,'http-rejected');assert.equal(recovery.original.kind,'rescue');
      assert.equal(recovery.original.blockedBy,original.id);assert.equal(recovery.original.result.status,400);
      assert.deepEqual(await evaluate(`${state}.rescueStops.map(s=>[s.room,s.kind,s.rejected])`),[[2001,'fire',true]]);
      assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['upgrade','rescue_incident']);
      assert.equal(await evaluate(`(${state}.constructionLedger||[]).length`),0);
      assert.equal(await evaluate(`${events}.some(e=>e.type==='shelter-confirmed'&&e.data.kind==='rescue')`),false);
    }
  });
  await t.test('大世界工程隔离：独立救援也未知时跨刷新保留两份原单，禁止第三次发送',async()=>{
    const original=await upgradeFire('error',2001,'error');
    const both=await evaluate(pending);
    assert.equal(both.emergency?.kind,'rescue');assert.equal(both.emergency.blockedBy,original.id);
    const {emergency,...parent}=both;assert.deepEqual(parent,original);
    await evaluate(`clock=${state}.nextAt+1000;sm.mode='normal';sm.view.state.lastSettledAt=clock;`);
    await reloadGrowth();await drive(waiting,'do not stack another rescue',140);
    assert.deepEqual(await evaluate(pending),both);
    assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['upgrade','rescue_incident']);
  });
  await t.test('大世界升级复核：原生确认后回执晚到，等到新快照再记账，无五分钟误停',async()=>{
    await setupShelter(upgradeScene+`
      const previous=window.fetch;
      window.fetch=(url,options)=>{
        const response=previous(url,options);
        if(url==='/api/shelter/action')return response.then(r=>new Promise(resolve=>{sm.releaseUpgrade=()=>resolve(r);}));
        if(url==='/api/shelter'&&sm.upgradeReleased)sm.readAfterUpgrade=true;
        return response;
      };`);
    await drive('!!sm.releaseUpgrade','pending upgrade response');
    for(let i=0;i<8;i++)await pulse(1000);
    assert.ok(await evaluate(`${pending}?.kind==='upgrade'&&${state}.pendingReadOnly!==${pending}.id`));
    assert.equal(await evaluate(`(${state}.constructionLedger||[]).length`),0);
    await evaluate('sm.upgradeReleased=true;sm.releaseUpgrade();');
    await checkGrowth('upgrade',200);
    assert.equal(await evaluate('sm.readAfterUpgrade'),true);
    assert.equal(await evaluate(`${events}.some(e=>e.type==='shelter-check'&&e.data.pendingReadOnly)`),false);
  });
  await t.test('大世界升级复核：收到回执后首份快照仍是旧仓库，短等重读，不重发',async()=>{
    await setupShelter(upgradeScene+`
      const previous=window.fetch,before=structuredClone(sm.view);
      sm.afterUpgradeReads=0;
      window.fetch=(url,options)=>{
        if(url==='/api/shelter'&&sm.calls.length&&++sm.afterUpgradeReads===1)
          return Promise.resolve(new Response(JSON.stringify({...before,serverTime:clock}),{headers:{'Content-Type':'application/json'}}));
        return previous(url,options);
      };`);
    await checkGrowth('upgrade',200);
    assert.ok(await evaluate('sm.afterUpgradeReads>=2'));
    assert.equal(await evaluate(`${events}.some(e=>e.type==='shelter-check'&&e.data.pendingReadOnly)`),false);
  });
  await t.test('大世界升级复核：没有成功凭据时限时返回，保留原单且不重发',async()=>{
    await setupShelter(upgradeScene+`sm.mode='unknown';`);
    await drive(waiting,'unknown world upgrade');
    assert.deepEqual(await evaluate('sm.calls.map(row=>row.type)'),['upgrade']);
    assert.equal(await evaluate(`(${state}.constructionLedger||[]).length`),0);
    assert.equal(await evaluate(`${pending}.kind`),'upgrade');
    assert.ok(await evaluate(`clock-${pending}.lifecycle.boundAt<60000`));
    await evaluate(`clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock`);
    await pulse();await drive(waiting,'unknown world upgrade recheck');
    assert.equal(await evaluate('sm.calls.length'),1);
  });
  await t.test('大世界升级复核：刷新后先核实保留的仓库升级，再恢复普通探险，不重复扣料',async()=>{
    await setupShelter(upgradeScene+scoutMode+`sm.fixtureSearch=location.search;sm.view.drops.minMinutes=120;
      const previous=window.fetch,before=structuredClone(sm.view);
      window.fetch=(url,options)=>url==='/api/shelter'&&sm.calls.length?
        Promise.resolve(new Response(JSON.stringify({...before,serverTime:clock}),{headers:{'Content-Type':'application/json'}})):
        previous(url,options);`);
    await drive(waiting,'world upgrade awaiting a current room state');
    assert.ok(await evaluate(`!!${pending}?.result?.constructionProof`));
    assert.equal(await evaluate(`(${state}.constructionLedger||[]).length`),0);
    await evaluate(`clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock;sm.view.state.resources.stimpak=4;`);
    await reloadGrowth();
    await checkGrowth('upgrade',200);
    await evaluate(`clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock;`);
    await pulse();await drive(`sm.view.state.explorers.length===1&&${pending}===null`,'scouting after confirmed upgrade');
    assert.deepEqual(await evaluate('sm.calls.map(row=>row.type)'),['upgrade','explore_start']);
    assert.equal(await evaluate('sm.calls[1].abyss'),false);
    assert.equal(await evaluate('sm.view.state.resources.stimpak'),2);
    assert.equal(await evaluate(`${state}.constructionLedger.length`),1);
  });
  const swapSetup=(view,changes={},train=false)=>growth({...lifeConfig,...changes},view)+(train?'':trainingMode.replace('training:true','training:false'))+`sm.fixtureSearch=location.search;
    localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');`;
  const swapScene=swapSetup(worldSwapView('water'));
  await t.test('满员互换：训练默认开启时先安排有空位的课程，不启动岗位互换',async()=>{
    await setupShelter(swapSetup(worldSwapView('water'),{},true));
    await drive(done,'training before optional swap');
    assert.deepEqual(await evaluate('sm.calls.map(row=>[row.type,row.residentId,row.roomId])'),[['assign',199,5001]]);
    assert.equal(await evaluate(`!!${state}.worldSwap`),false);
  });
  const nextSwap=async()=>{
    await evaluate(`clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock`);
    await pulse();await drive(done,'world swap review');
  };
  await t.test('满员互换：计入待命后不足一批，不发调岗原单',async()=>{
    await setupShelter(swapScene+`sm.view.state.residents.at(-1).stats.end=1;
      sm.view.state.rooms.find(room=>room.id===4).stored=31;`);
    await drive(done,'no whole batch after swap delay');
    assert.deepEqual(await evaluate('sm.calls'),[],await evaluate(growthText));
    assert.deepEqual(await evaluate('sm.view.state.residents.slice(-2).map(person=>person.roomId)'),[4,3]);
    assert.equal(await evaluate(`!!${state}.worldSwap`),false);assert.equal(await evaluate(pending),null);
  });
  await t.test('满员互换：面板显示计入待命后的整批差，而非立即换完的库存差',async()=>{
    await setupShelter(swapScene+`sm.view.state.rooms.find(room=>room.id===4).stored=90;`);
    await drive(done,'conservative swap estimate');
    assert.equal(await evaluate(`${state}.worldSwap?.step`),1);
    assert.match(await evaluate(growthText),/剩余.*20 分钟.*24 \/ 72 小时废料库存差 378 \/ 1323/);
    assert.equal(await evaluate('sm.calls.length'),1);
  });
  await t.test('满员互换：从七组中选出整批增产的回收站，刷新后不改派其他候选',async()=>{
    await setupShelter(swapSetup(worldSwapPoolView()));await drive(done,'choose productive swap');
    assert.deepEqual(await evaluate(`${state}.worldSwap && [${state}.worldSwap.scrap,${state}.worldSwap.recycler,${state}.worldSwap.step]`),[8,8,1],await evaluate(growthText));
    assert.match(await evaluate(growthText),/废料库存差 0 \/ 189/);
    await evaluate(`sm.view.state.rooms.find(room=>room.id===4).stored=80;clock=${state}.nextAt;sm.view.state.lastSettledAt=clock`);
    await reloadGrowth();await drive(done,'keep the confirmed swap');
    assert.equal(await evaluate(`${state}.worldSwap?.step`),2,await evaluate(growthText));
    await nextSwap();
    assert.deepEqual(await evaluate('sm.assignmentOrigins.map(action=>[action.residentId,action.from,action.roomId])'),
      [[8,8,null],[200,3,8],[8,null,3]]);
    assert.equal(await evaluate(`!!${state}.worldSwap`),false);assert.equal(await evaluate(pending),null);
  });
  await t.test('满员互换：四组提前出批却卡仓，选择能多入仓的回收站并按原组合完成',async()=>{
    const view=worldSwapPoolView(80,34);
    view.state.resources.scrap=36954;view.state.handies=[{floor:4}];view.state.lastSettledAt-=60000;
    await setupShelter(swapSetup(view));await drive(done,'capacity-aware swap');
    assert.equal(await evaluate(`${state}.worldSwap?.scrap`),8,await evaluate(growthText));
    assert.match(await evaluate(growthText),/废料库存差 0 \/ 176/);
    await nextSwap();await nextSwap();
    assert.deepEqual(await evaluate('sm.assignmentOrigins.map(action=>[action.residentId,action.from,action.roomId])'),
      [[8,8,null],[200,3,8],[8,null,3]]);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),36954);
    assert.equal(await evaluate(`!!${state}.worldSwap`),false);assert.equal(await evaluate(pending),null);
  });
  await t.test('满员互换：高收益组待命会破底线，只派另一站，刷新提高预留后不再接岗',async()=>{
    await setupShelter(swapSetup(worldSwapPoolView(80,34),{scrapReserve:28948}));
    await drive(done,'fallback after unsafe vacancy');
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.residentId,action.roomId])'),
      [['assign',8,null]],await evaluate(growthText));
    assert.equal(await evaluate(`${state}.worldSwap?.scrap`),8);
    await evaluate(`const settings='arkengine:auto-shelter:construction:v1';
      localStorage.setItem(settings,JSON.stringify({...JSON.parse(localStorage.getItem(settings)),scrapReserve:28958}));
      clock=${state}.nextAt;sm.view.state.lastSettledAt=clock`);
    await reloadGrowth();await drive(done,'stop swap after reserve increase');
    assert.equal(await evaluate('sm.calls.length'),1,await evaluate(growthText));
    assert.equal(await evaluate('sm.view.state.residents.find(person=>person.id===8).roomId'),null);
    assert.equal(await evaluate(`!!${state}.worldSwap`),false);assert.equal(await evaluate(pending),null);
  });
  await t.test('满员互换：六种离岗损失都破底线，只让另一站的安全人选待命，预留下调也不换人',async()=>{
    const view=worldSwapStandbyView();
    view.state.lastSettledAt-=60000;
    await setupShelter(swapSetup(view,{scrapReserve:28951}));await drive(done,'standby reserve shortlist');
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.residentId,action.roomId])'),
      [['assign',8,null]],await evaluate(growthText));
    assert.match(await evaluate(growthText),/废料库存差 0 \/ 189/);
    await evaluate(`const settings='arkengine:auto-shelter:construction:v1';
      localStorage.setItem(settings,JSON.stringify({...JSON.parse(localStorage.getItem(settings)),scrapReserve:28950}));
      clock=${state}.nextAt;sm.view.state.lastSettledAt=clock`);
    await reloadGrowth();await drive(done,'keep safe swap after reserve decrease');
    await nextSwap();
    assert.deepEqual(await evaluate('sm.assignmentOrigins.map(action=>[action.residentId,action.from,action.roomId])'),
      [[8,8,null],[200,3,8],[8,null,3]]);
    assert.equal(await evaluate(`!!${state}.worldSwap`),false);assert.equal(await evaluate(pending),null);
  });
  await t.test('满员互换：逐次确认、跨刷新接续，每轮只动一人，不扣费不重复',async()=>{
    await setupShelter(swapScene);await drive(done,'start world swap');
    assert.equal(await evaluate(`${state}.worldSwap?.step`),1,await evaluate(growthText));
    assert.equal(await evaluate('sm.calls.length'),1);
    await evaluate(`clock=${state}.nextAt;sm.view.state.lastSettledAt=clock`);
    await reloadGrowth();await drive(done,'resume world swap');
    assert.equal(await evaluate(`${state}.worldSwap?.step`),2,await evaluate(growthText));
    assert.equal(await evaluate('sm.calls.length'),2);
    await nextSwap();await nextSwap();
    assert.deepEqual(await evaluate('sm.assignmentOrigins.map(action=>[action.residentId,action.from,action.roomId])'),
      [[199,4,null],[200,3,4],[199,null,3]]);
    assert.deepEqual(await evaluate('[sm.view.state.resources.scrap,sm.view.state.resources.parts]'),[29000,60]);
    assert.equal(await evaluate(`!!${state}.worldSwap`),false);assert.equal(await evaluate(pending),null);
  });
  await t.test('满员互换：手动改岗后保留现状，不走第二步',async()=>{
    await setupShelter(swapScene);await drive(done,'world swap first step');
    assert.equal(await evaluate(`${state}.worldSwap?.step`),1);
    await evaluate('sm.view.state.residents.at(-2).roomId=5');await nextSwap();
    assert.equal(await evaluate('sm.calls.length'),1);
    assert.equal(await evaluate(`!!${state}.worldSwap`),false);
    assert.equal(await evaluate('sm.view.state.residents.at(-2).roomId'),5);
  });
  await t.test('满员互换：首步确认后关闭优化，刷新不再调人也不回滚',async()=>{
    await setupShelter(swapScene);await drive(done,'first step before disabling optimization');
    assert.equal(await evaluate(`${state}.worldSwap?.step`),1);
    await evaluate(`${panel}.getElementById('shelter-optimize').click()`);
    assert.equal(await evaluate(`localStorage.getItem('arkengine:auto-shelter:optimize:v1')`),'false');
    assert.equal(await evaluate(`!!${state}.worldSwap`),false);
    await reloadGrowth();await drive(done,'disabled world swap');
    assert.equal(await evaluate('sm.calls.length'),1);
    assert.deepEqual(await evaluate('sm.view.state.residents.slice(-2).map(person=>person.roomId)'),[null,3]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('满员互换：第二步原单未知，刷新只核对，不记为已换岗也不重发',async()=>{
    await setupShelter(swapScene);await drive(done,'first confirmed world swap step');
    await evaluate(`sm.assignUnknown=true;clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock`);
    await pulse();await drive(`${moves}.length===2`,'second world swap step');
    const original=await evaluate(pending);
    assert.deepEqual(original.targets,[200,4]);assert.equal(original.before.worldSwap.step,1);
    await reloadGrowth();await drive(waiting,'world swap stays pending');
    assert.equal(await evaluate(`${pending}.id`),original.id);
    assert.equal(await evaluate(`${state}.worldSwap.step`),1);assert.equal(await evaluate('sm.calls.length'),2);
  });
  await t.test('满员互换：原单没有回执，手动调到同一目标也不能续走第三步',async()=>{
    await setupShelter(swapScene);await drive(done,'confirmed before missing receipt');
    await evaluate(`sm.assignUnknown=true;clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock`);
    await pulse();await drive(`${moves}.length===2`,'unconfirmed world swap');
    const original=await evaluate(pending);
    await evaluate('sm.view.state.residents.at(-1).roomId=4;');
    await reloadGrowth();await drive(done,'manual destination is not a native receipt');
    assert.equal(await evaluate(`${pending}?.id`),original.id);
    assert.equal(await evaluate(`${state}.pendingReadOnly`),original.id);
    assert.equal(await evaluate(`${state}.worldSwap.step`),1);assert.equal(await evaluate('sm.calls.length'),2);
  });
  const transferScene=(view,scrapReserve=growthConfig.scrapReserve)=>growth({...lifeConfig,scrapReserve},view)+
    `localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');`;
  const partialTransfer=stored=>{
    const view=worldTransferPoolView(stored);
    view.state.lastSettledAt-=60000;
    return view;
  };
  const tightTransfer=worldTransferPoolView(150,92);
  tightTransfer.state.resources.scrap=36309;tightTransfer.state.lastSettledAt-=60000;
  const transfers=[['scrap',worldTransferView(),199,4,12],['diner',worldTransferView('diner'),18,2,6],
    ['本期已开始，差 0.01 不足一批时选先出批的回收站',partialTransfer(79.79),199,4,24],
    ['本期已开始，四间先出批仍选三天多收的回收站',partialTransfer(79.8),199,4,12],
    ['四间早出批的回收站卡仓，改选三天能多入仓的空房',tightTransfer,199,4,28],
    ['四间在产站赶不上投料，改选保住本金的第五间',worldTransferPoolView(150,92),199,4,12,1460]];
  for(const [type,view,id,from,room,scrapReserve] of transfers)await t.test(`同类调岗：${type} 只直调一次，确认后不来回、不扣费`,async()=>{
    await setupShelter(transferScene(view,scrapReserve));
    await drive(done,'same-type transfer');
    assert.deepEqual(await evaluate('sm.assignmentOrigins?.map(action=>[action.type,action.residentId,action.from,action.roomId])'),
      [['assign',id,from,room]],await evaluate(growthText));
    assert.equal(await evaluate(`sm.view.state.residents.find(person=>person.id===${id}).roomId`),room);
    assert.equal(await evaluate(`!!${state}.worldSwap`),false);
    assert.equal(await evaluate(pending),null);
    await evaluate(`clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock`);
    await pulse();await drive(done,'confirmed transfer stays put');
    assert.equal(await evaluate('sm.calls.length'),1);
    assert.deepEqual(await evaluate('[sm.view.state.resources.scrap,sm.view.state.resources.parts]'),[view.state.resources.scrap,view.state.resources.parts]);
    assert.equal(await evaluate(`${state}.worldDuties?.length??0`),0);
  });
  await t.test('同类调岗：未知原单遇到手动改岗，刷新后保留待核对状态，不重发',async()=>{
    await setupShelter(transferScene(worldTransferView())+'sm.assignUnknown=true;');
    await drive(`${moves}.length===1`,'pending same-type transfer');
    const original=await evaluate(pending);
    assert.deepEqual(original.targets,[199,12]);
    await evaluate('sm.view.state.residents.at(-2).roomId=5;');
    await reloadShelter();await drive(waiting,'manual transfer wins');
    assert.equal(await evaluate(`${pending}.id`),original.id);
    assert.equal(await evaluate('sm.view.state.residents.at(-2).roomId'),5);
    assert.equal(await evaluate('sm.calls.length'),1);
  });
  await t.test('大世界经济：同价回收站只提交整批净增量更高的一间，按原生确认入账',async()=>{
    const config={build:false,dig:false,worldStaff:false,budgetMode:'daily',scrapLimit:600,steelTarget:0};
    await setupShelter(growth(config,worldEconomyView())+'sm.collapsedManagement=true;');
    await drive(done,'recycling investment');
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.roomId])'),[['upgrade',8]],await evaluate(growthText));
    assert.equal(await evaluate('sm.view.state.resources.scrap'),2400);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(entry=>[entry.scrap,entry.parts])`),[[600,0]]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界经济：废料赤字按回执逐次补岗，下一人改为锁定后不继续',async()=>{
    const view=worldEconomyView(true);
    await setupShelter(growth(lifeConfig,view)+`localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');`);
    await drive(done,'recycling recovery');
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.residentId,action.roomId])'),[['assign',199,8]],await evaluate(growthText));
    await evaluate('sm.view.state.residents.at(-1).locked=true;clock+=660000;sm.view.state.lastSettledAt=clock');
    await drive(done,'locked recovery worker');
    assert.equal(await evaluate('sm.calls.length'),1);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),1500);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界持续发展：旧布局可建首个大世界房间，关闭补岗不造需值班设施',async()=>{
    const view=worldGrowthView();
    view.state.rooms=view.state.rooms.filter(room=>room.type!=='smelter');
    for(const person of view.state.residents.slice(0,2))person.roomId=null;
    syncWorldLevel(view);
    const config={worldPriority:'drone_bay'};
    await setupShelter(growth({...config,worldStaff:false},view));await drive(done,'ordinary layout missing staff');
    assert.equal(await evaluate('sm.calls.length'),0);assert.match(await evaluate(growthText),/需开启人员管理/);
    await setupShelter(growth(config,view));await checkGrowth('build',1000);
    assert.equal(await evaluate('sm.calls[0].room'),'drone_bay');
  });
  await t.test('大世界持续发展：仓库升三级核对零件，二次确认前撤回发展或追加预留不会付款',async()=>{
    const view=worldGrowthView();view.state.rooms.find(room=>room.id===2004).level=2;syncWorldLevel(view);
    const config={build:false,dig:false,steelTarget:0,budgetMode:'daily',scrapLimit:480,partsLimit:15};
    for(const change of [`${panel}.getElementById('shelter-world-growth').checked=false`,`${panel}.getElementById('shelter-steel-target').value='1'`]){
      await setupShelter(growth(config,view));
      await drive(`!!document.querySelector('[role="alertdialog"]')`,'room upgrade before revoke');
      assert.equal(await evaluate(`${pending}.lifecycle.phase`),'prepared');
      await evaluate(`${change};${growthSave}`);
      await drive(`!document.querySelector('[role="dialog"],[role="alertdialog"]')&&!${pending}`,'cancel world upgrade');
      assert.equal(await evaluate('sm.calls.length'),0);assert.equal(await evaluate(`${state}.constructionLedger?.length||0`),0);
    }
    await setupShelter(growth(config,view));await checkGrowth('upgrade',480,15);
  });
  await t.test('大世界持续发展：原生目标偏离当前房间时拦截并保留原记录',async()=>{
    await setupShelter(growth({build:false,dig:false})+'sm.constructionWrong=true;');
    await drive(`localStorage.getItem('arkengine:auto-shelter:enabled:v1')==='false'`,'world target mismatch');
    assert.equal(await evaluate('sm.calls.length'),0);assert.deepEqual(await evaluate(`${pending}.targets`),[2004]);
    assert.equal(await evaluate(`${state}.constructionLedger?.length||0`),0);
  });
  await t.test('大世界持续发展：下挖须经自定义日额和工业预留两重核对',async()=>{
    const cost=Math.ceil(120*28**1.4),dig={build:false,upgrade:false,budgetMode:'daily'};
    await setupShelter(growth({...dig,scrapLimit:cost-1}));await drive(done,'dig daily budget');
    assert.equal(await evaluate('sm.calls.length'),0);
    await setupShelter(growth({...dig,scrapLimit:cost}));await checkGrowth('dig',cost);
    assert.equal(await evaluate('sm.view.state.digging.floor'),28);
  });
  await t.test('大世界持续发展：下挖确认前改回已耗尽的日限额，撤销原窗口',async()=>{
    await setupShelter(growth({build:false,upgrade:false})+`localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({vaultNo:77,nextAt:0,note:'已付历史',
      constructionLedger:[{id:'paid',at:clock-1000,scrap:13000,parts:0}]}));`);
    await drive(`!!document.querySelector('[data-construction-dialog="dig"]')`,'dig before daily budget change');
    await evaluate(`const key='arkengine:auto-shelter:construction:v1';localStorage.setItem(key,JSON.stringify({...JSON.parse(localStorage.getItem(key)),budgetMode:'daily',scrapLimit:13000}));`);
    await drive(done,'world daily budget restored');
    assert.equal(await evaluate('sm.calls.length'),0);assert.equal(await evaluate(pending),null);
    assert.equal(await evaluate(`${state}.constructionLedger.length`),1);assert.equal(await evaluate('sm.view.state.resources.scrap'),37907);
  });
  const gateGrowthView=()=>{
    const view=worldGrowthView(),s=view.state,generator=s.rooms.find(r=>r.id===1);
    generator.id=4010;
    for(const person of s.residents)if(person.roomId===1)person.roomId=generator.id;
    s.rooms.unshift({...generator,id:1,type:'door',floor:1,col:0,width:1,level:1,stored:0});
    return view;
  };
  await t.test('大世界首层大门浏览器：1号门在第0列，正常开工且没有重叠误报',async()=>{
    await setupShelter(growth({},gateGrowthView()));
    await checkGrowth('build',1000);
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.room,c.floor,c.col])'),[['drone_bay',25,6]]);
    assert.doesNotMatch(await evaluate(growthText),/重叠|布局待核对/);
    assert.equal(await evaluate(`${events}.filter(e=>e.type==='shelter-check').at(-1).data.layoutCheck??null`),null);
  });
  await t.test('大世界首层大门浏览器：提交前大门挤占电梯，撤销工程，日志保留房型和宽度',async()=>{
    await setupShelter(growth({},gateGrowthView()));
    await drive(`!!document.querySelector('[data-construction-dialog]')`,'valid gate before build confirmation');
    await evaluate('sm.view.state.rooms.find(r=>r.id===1).width=2;');
    await drive(done,'changed gate cancels build');
    assert.equal(await evaluate('sm.calls.length'),0);
    assert.equal(await evaluate(pending),null);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),37907);
    assert.equal(await evaluate(`${state}.constructionLedger?.length||0`),0);
    const issue=await evaluate(`${events}.filter(e=>e.type==='shelter-check').at(-1).data.layoutCheck.issues[0]`);
    assert.deepEqual([issue.floor,issue.room,issue.col,issue.type,issue.width],[1,1,0,'door',2]);
  });
  const partialPowerView=()=>{
    const view=worldGrowthView(),s=view.state;
    s.rooms.find(r=>r.id===2004).col=6;
    const generators=new Set(s.rooms.filter(r=>r.type==='power').map(r=>r.id));
    for(const person of s.residents){
      if(generators.has(person.roomId))person.roomId=null;
      person.locked=person.id!==200;
    }
    s.resources.power=20;
    return view;
  };
  await t.test('大世界局部布局浏览器：断档不阻塞其他层补电，默认日志记录楼层和房号',async()=>{
    const view=partialPowerView();
    await setupShelter(growth({},view)+'sm.fixtureSearch=location.search;');
    await checkGrowth('assign',0);
    const [job]=await evaluate(moves);
    assert.equal(job.residentId,200);
    assert.equal(view.state.rooms.find(r=>r.id===job.roomId).type,'power');
    assert.match(await evaluate(growthText),/25 层.*#2004.*断档/);
    const check=await evaluate(`${events}.filter(e=>e.type==='shelter-check').at(-1).data.layoutCheck`);
    assert.equal(check.count,1);assert.equal(check.global,false);
    assert.deepEqual([check.issues[0].floor,check.issues[0].room,check.issues[0].col],[25,2004,6]);
    assert.match(check.issues[0].reason,/断档/);
    await reloadGrowth();await drive(done,'partial layout recheck');
    assert.equal(await evaluate('sm.calls.length'),1);
  });
  await t.test('大世界局部布局浏览器：补电窗口打开后目标层缺电梯，撤销该层调岗',async()=>{
    await setupShelter(growth({},partialPowerView())+'sm.quickAssign=false;');
    await drive(`!!document.querySelector('[data-staff-dialog="200"] select')`,'check before layout change');
    assert.equal(await evaluate('sm.calls.length'),0);
    assert.match(await evaluate(growthText),/1 层.*#1 补岗/);
    await evaluate(`const s=sm.view.state;s.rooms=s.rooms.filter(r=>r.id!==3001);`);
    await drive(done,'cancel first floor staffing');
    assert.equal(await evaluate('sm.calls.filter(c=>c.roomId===1).length'),0);
    assert.ok(await evaluate("sm.calls.every(c=>c.type==='assign'&&c.residentId===200)"));
    assert.equal(await evaluate(pending),null);
    assert.match(await evaluate(growthText),/1 层 缺少电梯/);
  });
  await t.test('大世界局部布局浏览器：电梯错位期间不扣费，恢复后原工程只开工一次',async()=>{
    const view=worldGrowthView();
    view.state.rooms.find(r=>r.id===3027).col=2;
    await setupShelter(growth({},view));await drive(done,'hold payment for invalid elevator');
    assert.equal(await evaluate('sm.calls.length'),0);
    assert.match(await evaluate(`${state}.note`),/暂停施工.*27 层.*#3027.*电梯/);
    await evaluate(`sm.view.state.rooms.find(r=>r.id===3027).col=1;${panel}.getElementById('shelter-check').click();`);
    await drive(`sm.calls.length>0&&${done}`,'resume after layout verified');
    await checkGrowth('build',1000);
    assert.doesNotMatch(await evaluate(growthText),/电梯位置/);
  });
  await t.test('大世界持续发展：仅授权补岗，独立开关关闭时不动居民',async()=>{
    const view=worldGrowthView(),config={build:false,upgrade:false,dig:false};
    view.state.rooms.push({...view.state.rooms[0],id:4000,type:'drone_bay',floor:25,col:6,width:1,level:1});
    syncWorldLevel(view);
    await setupShelter(growth({...config,worldStaff:false},view));await drive(done,'staff off');
    assert.equal(await evaluate('sm.calls.length'),0);
    await setupShelter(growth(config,view));await checkGrowth('assign',0);
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.residentId,action.roomId])'),[[200,4000]]);
  });
  await t.test('大世界持续发展：价格与原窗口不符不扣款，已打开时撤销授权不提交',async()=>{
    for(const changed of ['price','authorization','technology']){
      await setupShelter(growth()+(changed==='price'?'sm.wrongConstructionPrice=1;':''));
      if(changed!=='price'){
        await drive(`!!document.querySelector('[data-construction-dialog]')`,'world build dialog');
        await evaluate(changed==='authorization'?`${panel}.getElementById('shelter-world-growth').checked=false;${growthSave}`:'sm.view.env.unlockedTechs=[];');
      }
      await drive(done,'world cancelled '+changed);assert.equal(await evaluate('sm.calls.length'),0,changed);
      assert.equal(await evaluate(pending),null);assert.equal(await evaluate(`${state}.constructionLedger?.length||0`),0);
    }
  });
  await t.test('大世界持续发展：新房型未决原单跨刷新保留，不重发不改账',async()=>{
    await setupShelter(growth()+`sm.mode='unknown';`);await drive('sm.calls.length===1','world pending port');
    const saved=await evaluate(pending);assert.equal(saved.before.construction.project.type,'drone_bay');
    await reloadShelter();await drive(waiting,'world pending port preserved');
    assert.equal(await evaluate('sm.calls.length'),1);assert.equal(await evaluate(`${pending}.id`),saved.id);
    assert.equal(await evaluate(`${state}.constructionLedger?.length||0`),0);
  });
  await t.test('大世界持续发展：首格与授权保存刷新，既不恢复总暂停也不打开受限领取',async()=>{
    await setupShelter(industry+`localStorage.setItem('arkengine:auto-expedition:enabled:v1','false');`);
    const option=key=>`${panel}.getElementById('shelter-world-'+${JSON.stringify(key)})`;
    assert.equal(await evaluate(`${option('priority')}.options.length`),14);
    await evaluate(`${option('growth')}.checked=true;${option('staff')}.checked=true;${option('priority')}.value='drone_bay';${growthSave}`);
    await reloadShelter();
    assert.deepEqual(await evaluate(`[${option('growth')}.checked,${option('staff')}.checked,${option('priority')}.value,${option('claims')}.checked]`),[true,true,'drone_bay',false]);
    assert.equal(await evaluate(`localStorage.getItem('arkengine:auto-expedition:enabled:v1')`),'false');
    assert.equal(await evaluate('sm.calls.length'),0);
  });
  await t.test('大世界建设规划：展开比较两炉和工期，不支付、不施工、不调岗、不记收入',async()=>{
    const view=worldFurnaceView();
    await setupShelter(`sm.view=${JSON.stringify(view)};clock=sm.view.serverTime;sm.snapshotAt=clock;
      sm.tutorial=false;sm.dailyIncomplete=true;sm.achievementIncomplete=true;
      localStorage.setItem('arkengine:auto-shelter:construction:v1',JSON.stringify({build:true,upgrade:true,dig:true,
        budgetMode:'stock',scrapLimit:0,partsLimit:0,scrapReserve:0,partsReserve:0,steelTarget:10}));`);
    await drive(done,'world construction preview');
    const details=`${panel}.getElementById('shelter-world-details')`,plan=`${panel}.getElementById('shelter-world-plan').textContent`;
    const layout=`${panel}.getElementById('shelter-layout-plan').textContent`;
    await evaluate(`${panel}.getElementById('shelter-layout-details').open=true`);
    await drive(`${layout}.includes('检查快照')`,'open layout first');
    const route=await evaluate(layout);
    assert.match(route,/只补当前目标可不搬/);
    assert.match(route,/这里只做试算，六连改造由托管单独判断/);
    assert.match(route,/移动 1：.*发电站.*27 层/);assert.match(route,/调整后入仓 136 \/ 352，比仅调岗多 24 \/ 0/);
    assert.match(route,/拆分本身不降热/);assert.match(route,/3500 废料.*停产 2 小时/);
    assert.match(route,/新建 1 格仓库.*80 废料.*10 分钟.*380 → 440.*136 \/ 408.*净增 0 \/ \+56/);
    assert.match(route,/不扩仓、不加工.*61 小时 20 分钟后首次放不下整批/);
    assert.match(route,/零件仓容 380 → 440.*70 小时 50 分钟后首次放不下整批/);
    assert.match(route,/加工腾仓.*16 小时 20 分钟.*3200 废料、120 零件.*136 \/ 416.*余 322 零件/);
    await evaluate(`${details}.open=true`);
    await drive(`${plan}.includes('检查快照')`,'open construction comparison');
    const text=await evaluate(plan);
    assert.match(text,/建议：整组转炉：26 层 #2001 → 27 层 #2003/);
    assert.match(text,/入仓 112 \/ 352（\+32 \/ \+112）/);
    assert.match(text,/8750 废料，5 小时/);
    assert.match(text,/三日没有净增零件/);
    const order=`${panel}.getElementById('shelter-order-plan').textContent`;
    await evaluate(`${panel}.getElementById('shelter-order-steel').value=10;${panel}.getElementById('shelter-order-details').open=true`);
    await drive(`${order}.includes('现货缺 94 零件')`,'world orders match reservation');
    assert.match(await evaluate(order),/约 29 小时 30 分钟后可凑齐首批/);
    await evaluate(`{const field=${panel}.getElementById('shelter-order-cores');field.value=1;field.dispatchEvent(new Event('input',{bubbles:true}));}`);
    assert.match(await evaluate(order),/汽水未知/);assert.doesNotMatch(await evaluate(order),/可凑齐/);
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('arkengine:auto-shelter:construction:v1')).steelTarget`),10);
    assert.equal(await evaluate('sm.calls.length'),0);
    for(const key of ['rooms','residents','resources'])assert.deepEqual(await evaluate('sm.view.state.'+key),view.state[key]);
    assert.equal(await evaluate(`${events}.filter(entry=>entry.type==='shelter-income').length`),0);
  });
  await t.test('大世界避难所：200人满编只读展示实际调岗和整批增量，不向收入账本写预测',async()=>{
    const view=fullRosterAllocationView(200),base=view.state.rooms[0];
    view.state.rooms.push({...base,id:2001,type:'smelter',width:5,level:1,floor:27,col:2},
      {...base,id:2002,type:'cooling_tower',width:1,level:1,floor:27,col:7});
    Object.assign(view.state.resources,{parts:26,scrap:37907});
    await setupShelter(`sm.view=${JSON.stringify(view)};clock=sm.view.serverTime;sm.snapshotAt=clock;
      sm.tutorial=false;sm.dailyIncomplete=true;sm.achievementIncomplete=true;
      localStorage.setItem('arkengine:auto-shelter:construction:v1',JSON.stringify({build:false,upgrade:false,dig:false,
        scrapLimit:0,partsLimit:0,scrapReserve:0,partsReserve:0,steelTarget:10}));`);
    await drive(done,'industrial read-only roster');
    const text=await evaluate(`${panel}.getElementById('shelter-world').textContent`);
    assert.match(text,/硬预留 10 钢.*缺 94.*3576 废料/);assert.match(text,/仓库 26.*房内整批 0/);
    assert.match(text,/手动调岗试算 · 27 层：.*回收.*冶炼.*冷却/);
    assert.match(text,/24 小时入仓 100（多 100），约 20 小时 40 分钟后达标/);
    assert.match(text,/回收减少 58.8、多投料 19.4，净废料 763.4/);
    assert.equal(await evaluate('sm.calls.length'),0);
    assert.deepEqual(await evaluate('sm.view.state.resources'),view.state.resources);
    assert.deepEqual(await evaluate('sm.view.state.residents.map(person=>person.roomId)'),view.state.residents.map(person=>person.roomId));
    assert.equal(await evaluate(`${events}.filter(entry=>entry.type==='shelter-income').length`),0);
    assert.equal(await evaluate(`${events}.find(entry=>entry.type==='shelter-check').data.industrySnapshot.stock.parts`),26);
  });
  await t.test('大世界设置：仅保存明确授权，刷新保留原暂停，超限或小数不覆盖原设置',async()=>{
    await setupShelter(industry+`localStorage.setItem('arkengine:auto-expedition:enabled:v1','false');`);
    const key=`JSON.parse(localStorage.getItem('arkengine:auto-shelter:construction:v1'))`;
    const saved=await evaluate(key),claims=`${panel}.getElementById('shelter-world-claims')`,target=`${panel}.getElementById('shelter-steel-target')`;
    const save=`${panel}.getElementById('shelter-development-save').click()`;
    assert.equal(await evaluate(`${claims}.checked`),false);assert.equal(await evaluate(`${target}.value`),'0');
    for(const invalid of ['11','2.5','-1','']){
      await evaluate(`${claims}.checked=true;${target}.value='${invalid}';${save}`);assert.deepEqual(await evaluate(key),saved);
    }
    const cores=`${panel}.getElementById('shelter-core-target')`,machines=`${panel}.getElementById('shelter-machine-target')`;
    await evaluate(`${claims}.checked=true;${target}.value='10';${cores}.value='7';${save}`);assert.deepEqual(await evaluate(key),saved);
    await evaluate(`${cores}.value='2';${machines}.value='3';${save}`);await reloadShelter();
    assert.equal(await evaluate(`${claims}.checked`),true);assert.equal(await evaluate(`${target}.value`),'10');
    assert.deepEqual(await evaluate(key),{...saved,budgetMode:'daily',worldClaims:true,worldLife:true,worldProduction:true,steelTarget:10,coreTarget:2,machineTarget:3});
    assert.equal(await evaluate(`${cores}.value`),'2');assert.equal(await evaluate(`${machines}.value`),'3');
    await evaluate(`${claims}.checked=false;${target}.value='0';${cores}.value='0';${machines}.value='0';${save}`);
    assert.deepEqual(await evaluate(key),{...saved,budgetMode:'daily',worldLife:true,worldProduction:true});
    assert.equal(await evaluate(`localStorage.getItem('arkengine:auto-expedition:enabled:v1')`),'false');
    assert.equal(await evaluate('sm.calls.length'),0);
  });
  await t.test('大世界受限领取：排队中关闭授权，取消未发收取且不改原建设开关',async()=>{
    await setupShelter(limited);
    await drive(`${panel}.getElementById('status').textContent.includes('秒后收取避难所')`,'limited claim queued');
    await evaluate(`${panel}.getElementById('shelter-world-claims').checked=false;${panel}.getElementById('shelter-development-save').click()`);
    await drive(done,'limited mode opted out');assert.equal(await evaluate('sm.calls.length'),0);
    assert.equal(await evaluate(pending),null);assert.match(await evaluate(`${state}.note`),/仅分析/);
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('arkengine:auto-shelter:construction:v1')).dig`),true);
  });
  await t.test('大世界受限领取：目标排队跨日不沿用旧按钮',async()=>{
    await setupShelter(limited+`clock=Date.parse('2026-10-10T23:59:45+08:00');sm.view.state.lastSettledAt=clock;
      sm.view.state.rooms[0].stored=0;sm.dailyIncomplete=false;sm.dailyGoalRows=true;
      Object.assign(sm.view.state.daily,{picks:['collect','craft','build'].map(key=>({key,target:2,reward:{scrap:160,parts:1,points:30}})),counters:{collect:2}});`);
    await drive(`/随机等待.*今日目标/.test(${panel}.getElementById('status').textContent)`,'limited daily queued');
    await evaluate(`clock=Date.parse('2026-10-11T00:00:01+08:00');sm.view.state.lastSettledAt=clock;
      sm.view.state.daily.day='2026-10-11';sm.view.state.daily.counters={};sm.dailyIncomplete=true;`);
    await pulse();await drive(done,'limited daily crossed midnight');
    assert.equal(await evaluate('sm.calls.length'),0);assert.equal(await evaluate(pending),null);
  });
  await t.test('探险留仓：大世界同时授权持续发展和归队才为返程零件留仓',async()=>{
    for(const worldGrowth of [true,false]){
      await setupShelter(limited+`const vault=sm.view.state;vault.resources.parts=280;
        vault.residents[0].away={kind:'explore'};vault.residents[0].roomId=null;
        vault.explorers=[{id:11,residentId:1,startedAt:clock-3600000,recalledAt:clock-1200000,returnAt:clock+600000,
          tier:0,abyss:false,stimpaks:0,loot:{scrap:0,parts:1,stimpak:0,items:[]}}];
        localStorage.setItem('arkengine:auto-shelter:explore-claim:v1','true');
        localStorage.setItem(settings,JSON.stringify({...JSON.parse(localStorage.getItem(settings)),worldGrowth:${worldGrowth},build:false,upgrade:false,dig:false}));`);
      await drive(done,'world return capacity permissions');
      assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.roomId])'),worldGrowth?[]:[['collect',1]]);
      assert.equal(await evaluate('sm.view.state.resources.parts'),worldGrowth?280:300);
    }
  });
  await t.test('大世界精简：引导收起、满仓不能领时跳过产出，仍核对免费赛季档',async()=>{
    await setupShelter(limited+`sm.tab='居民';sm.view.state.tutorial.dismissed=true;sm.ui20261109=true;
      sm.view.state.resources.parts=281;sm.view.state.season.points=60;`);
    await drive(done,'skip a blocked batch but claim the free season tier');
    assert.deepEqual(await evaluate('sm.tabs'),['目标']);
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.tier,action.premium])'),[['claim_season',1,false]]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界精简：引导已结束但有可收批次，仍切回产出收取',async()=>{
    await setupShelter(limited+`sm.tab='居民';sm.view.state.tutorial.claimed=[1,2,3,4,5,6,7,8];`);
    await drive(done,'collect a ready batch despite completed tutorial');
    assert.deepEqual(await evaluate('sm.tabs'),['避难所']);
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.roomId])'),[['collect',1]]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界精简：八条记录但有缺步，无产出也核对引导奖励',async()=>{
    await setupShelter(limited+`sm.tab='居民';sm.tutorial=true;sm.view.state.rooms[0].stored=0;sm.view.state.tutorial.claimed=[2,2,3,4,5,6,7,8];`);
    await drive(done,'check a missing tutorial step');
    assert.deepEqual(await evaluate('sm.tabs'),['避难所']);
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.step])'),[['claim_tutorial',1]]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界回执等待：两秒后仍在传输的收取先等回执，到达后立刻读取新快照',async()=>{
    await setupShelter(limited+`
      const original=window.fetch;sm.readTimes=[];
      window.fetch=(url,options)=>{
        if(url==='/api/shelter')sm.readTimes.push(clock);
        if(url==='/api/shelter/action')return new Promise(resolve=>{sm.reply=()=>resolve(original(url,options));});
        return original(url,options);
      };`);
    await drive("typeof sm.reply==='function'",'hold collection');
    const initial=await evaluate('sm.readTimes.length');
    await pulse(2500);assert.equal(await evaluate('sm.readTimes.length'),initial);
    await evaluate('sm.reply()');
    await until(()=>evaluate(`sm.readTimes.length>${initial}&&!${pending}`),'fresh snapshot on world receipt');
    assert.equal(await evaluate('sm.readTimes.at(-1)'),await evaluate('clock'));
    assert.equal(await evaluate('sm.calls.length'),1);
  });
  await t.test('大世界受限领取：多种成熟资源只点一次全部收取，保留各房零头',async()=>{
    await setupShelter(limited+`const vault=sm.view.state;vault.rooms[0].stored=0;
      for(const [index,type] of ['scrap','water','diner'].entries())vault.rooms.push({...vault.rooms[0],id:2+index,
        type,width:1,level:1,floor:2+index,stored:type==='scrap'?61:51});`);
    await drive(done,'all mature resources in one click');
    assert.deepEqual(await evaluate('sm.calls.map(call=>call.type)'),['collect_all']);
    assert.deepEqual(await evaluate('sm.view.state.rooms.slice(-3).map(room=>room.stored)'),[1,1,1]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界受限领取：全收已回执但读档仍显示旧批次，同轮不重复收',async()=>{
    await setupShelter(limited+`sm.view.state.rooms.push({...sm.view.state.rooms[0],id:2,type:'water',floor:2,width:1,level:1,stored:50});
      const before=structuredClone(sm.view.state.rooms),original=window.fetch;sm.stale=0;
      window.fetch=async(url,options)=>{const response=await original(url,options);
        if(url!=='/api/shelter'||!sm.calls.length)return response;
        const view=await response.json();view.state.rooms=before;sm.stale++;return new Response(JSON.stringify(view));};`);
    await drive(done,'one bulk request despite stale room batches');
    assert.ok(await evaluate('sm.stale>0'));
    assert.deepEqual(await evaluate('sm.calls.map(call=>call.type)'),['collect_all']);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界受限领取：满仓房间跳过仍收取其他房间，不使用全部收取',async()=>{
    await setupShelter(limited+`sm.view.state.resources.parts=281;
      sm.view.state.rooms.push({...sm.view.state.rooms[0],id:2,type:'hydroponics',width:1,stored:60});`);
    await drive(done,'limited capacity fallback');assert.deepEqual(await evaluate('sm.calls.map(call=>[call.type,call.roomId])'),[['collect',2]]);
    assert.equal(await evaluate('sm.view.state.resources.food'),160);assert.equal(await evaluate('sm.view.state.resources.parts'),281);
    for(const [amounts,space,expected] of [[[90,60,60],120,[3,4]],[[60,60,60],60,[4]]]){
      await setupShelter(limited+`sm.fixtureSearch=location.search;const vault=sm.view.state;vault.rooms[0].stored=0;
        vault.resources.scrap=3300-${space};
        vault.rooms.push(...${JSON.stringify(amounts)}.map((stored,index)=>({...vault.rooms[0],type:'scrap',width:1,
          id:index+2,floor:index+1,stored})));
        vault.residents=[7203,100,7202].map((xp,index)=>({...structuredClone(vault.residents[0]),id:index+1,
          name:'回收员'+index,roomId:index+2,xp}));`);
      await drive(done,'capacity-constrained single room collection');
      const actions=expected.map(id=>['collect',id]);
      assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.roomId])'),actions);
      assert.equal(await evaluate('sm.view.state.resources.scrap'),3300);
      assert.equal(await evaluate(pending),null);
      await reloadGrowth();await drive(done,'recheck tight capacity after reload');
      assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.roomId])'),actions);
      assert.equal(await evaluate('sm.view.state.rooms[1].stored'),amounts[0]);
    }
  });
  await t.test('大世界受限领取：超过80间生产房仍按全体可收的整批择优，日志只保留前80间',async()=>{
    await setupShelter(limited+`localStorage.setItem('arkengine:auto-shelter:diagnostics:v1','true');
      const vault=sm.view.state;vault.rooms[0].stored=0;vault.resources.scrap=3180;
      const base={...vault.rooms[0],width:1,type:'power',stored:0};
      vault.rooms.push({...base,id:2,floor:1,type:'scrap',stored:90});
      for(let index=0;index<78;index++)vault.rooms.push({...base,id:100+index,floor:2+Math.floor(index/6),col:2+index%6});
      vault.rooms.push(...[3,4].map(id=>({...base,id,floor:20+id,type:'scrap',stored:60})));
      vault.residents=[7203,100,7202].map((xp,index)=>({...structuredClone(vault.residents[0]),id:index+1,
        name:'回收员'+index,roomId:index+2,xp}));`);
    await drive(done,'large shelter keeps the best two full batches',120);
    assert.deepEqual(await evaluate('sm.calls.map(call=>[call.type,call.roomId])'),[['collect',3],['collect',4]]);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),3300);
    assert.equal(await evaluate('sm.view.state.rooms.find(room=>room.id===2).stored'),90);
    const records=await evaluate(`${events}.filter(event=>event.type.startsWith('shelter-check'))`);
    const check=records.filter(event=>event.type==='shelter-check').at(-1).data;
    const collection=check.collection||JSON.parse(records.filter(event=>event.type==='shelter-check-detail'&&event.data.diagnosticId===check.diagnosticId)
      .sort((left,right)=>left.data.part-right.data.part).map(event=>event.data.json).join('')).collection;
    assert.equal(collection.roomCount,82);assert.equal(collection.truncated,true);assert.equal(collection.rooms.length,80);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界受限领取：逐房收取、保留零头，按回执记账，不发建设或调岗',async()=>{
    await setupShelter(limited+`sm.resultMessages={collect:'收到 20 零件'};sm.view.state.rooms.push(
      {...sm.view.state.rooms[0],id:2,floor:15,damaged:true},{...sm.view.state.rooms[0],id:3,floor:16,sleeping:true},
      {...sm.view.state.rooms[0],id:4,floor:17,unpowered:true},{...sm.view.state.rooms[0],id:5,floor:18,upgradeAt:clock+600000});`);
    await drive(done,'limited smelter');
    assert.deepEqual(await evaluate('sm.calls.map(call=>[call.type,call.roomId])'),[['collect',1]]);
    assert.equal(await evaluate('sm.view.state.rooms[0].stored'),10);assert.equal(await evaluate(pending),null);
    const entries=await evaluate(`${events}.filter(entry=>['shelter-income','shelter-check'].includes(entry.type))`);
    const income=entries.filter(entry=>entry.type==='shelter-income');assert.equal(income.length,1);
    assert.equal(income[0].data.industry.parts,20);assert.equal(income[0].data.industry.scrap,null);
    const snapshot=entries.find(entry=>entry.type==='shelter-check').data.industrySnapshot;
    assert.equal(snapshot.stock.parts,46);assert.equal(snapshot.reserve.partsReserve,29);assert.equal(snapshot.reserve.scrapReserve,840);
    assert.equal(await evaluate(`${panel}.getElementById('shelter-world-claims').checked`),true);
    assert.equal(await evaluate(`${panel}.getElementById('shelter-steel-target').value`),'2');
  });
  await t.test('大世界受限领取：无金额回执不把预测或仓库变化当作实收',async()=>{
    await setupShelter(limited);await drive(done,'unknown industrial amount');
    const receipts=await evaluate(`${events}.filter(entry=>entry.type==='shelter-income').map(entry=>entry.data)`);
    assert.equal(receipts.length,1);assert.equal(receipts[0].industry.parts,null);assert.equal(receipts[0].reward['避难所金额待核对'],1);
  });
  await t.test('大世界受限领取：已完成日常和免费档，跳过未完成、付费与消费任务',async()=>{
    await setupShelter(limited+`sm.view.state.rooms[0].stored=0;sm.dailyIncomplete=false;sm.dailyGoalRows=true;sm.ui20261109=true;sm.ui20261201=true;
      Object.assign(sm.view.state.daily,{picks:['collect','craft','build'].map(key=>({key,target:2,reward:{scrap:160,parts:1,points:30}})),counters:{collect:2}});
      sm.view.state.season.points=90;sm.paidBadge=2;`);
    await drive(done,'limited free rewards',180);
    assert.deepEqual(await evaluate('sm.calls.map(call=>[call.type,call.index??call.tier,call.premium??false])'),
      [['claim_objective',0,false],['claim_season',1,false],['claim_season',2,false]]);
    assert.equal(await evaluate(pending),null);
  });
  for(const [label,change] of [['事件',`sm.view.state.rooms[0].incident={kind:'fire'}`],['冻结','sm.view.switches.frozen=true'],
    ['未命名','sm.view.nameRequired=true'],['整批放不下','sm.view.state.resources.parts=281'],['机器人楼层','sm.view.state.handies=[{floor:14}]'],
    ['极寒高峰',`sm.view.env.disaster={type:'deep_freeze',prepEndsAt:clock-1000,peakEndsAt:clock+600000}`]]){
    await t.test('大世界受限领取：'+label+'不收取',async()=>{
      await setupShelter(limited+change+';');await drive(done,'world hold '+label);
      assert.equal(await evaluate('sm.calls.length'),0);assert.equal(await evaluate(pending),null);
    });
  }
  const delayedWorldCollect=late=>limited+`sm.fixtureSearch=location.search;sm.stale=true;sm.staleReads=0;
    const previous=window.fetch,before=structuredClone(sm.view);
    window.fetch=(url,options)=>{
      if(url==='/api/shelter'&&sm.calls.length&&sm.stale){
        sm.staleReads++;if(!${late})sm.stale=false;
        return Promise.resolve(new Response(JSON.stringify({...before,serverTime:clock})));}
      const response=previous(url,options);
      return ${late}&&url==='/api/shelter/action'?response.then(r=>new Promise(resolve=>{sm.releaseCollect=()=>resolve(r);})):response;
    };`;
  await t.test('大世界短时复查：收取成功后首份快照滞后，本轮重读结算，不重复领取',async()=>{
    await setupShelter(delayedWorldCollect(false));await drive(done,'fresh stock after old snapshot');
    assert.equal(await evaluate('sm.staleReads'),1);
    assert.equal(await evaluate(`${pending}===null`),true);
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.type,c.roomId])'),[['collect',1]]);
    assert.equal(await evaluate(`${events}.filter(e=>e.type==='shelter-confirmed'&&e.data.kind==='collect').length`),1);
    assert.equal(await evaluate(`${events}.some(e=>e.type==='shelter-check'&&e.data.pendingReadOnly)`),false);
  });
  for(const pause of [false,true])await t.test(`大世界短时复查：离页后成功回执迟到，${pause?'遵守人工暂停':'提前核对且不重发'}`,async()=>{
    await setupShelter(delayedWorldCollect(true));await drive(waiting,'yield while waiting for collect',100);
    const before=await evaluate(`${state}.nextAt`);
    if(pause)await evaluate(`${panel}.getElementById('shelter-toggle').click();`);
    await evaluate('sm.stale=false;sm.releaseCollect();');
    await drive(`!!${pending}?.result?.proof||${pending}===null`,'late receipt recorded',10);
    if(pause){
      await pulse(65000);assert.equal(await evaluate(`localStorage.getItem('arkengine:auto-shelter:enabled:v1')`),'false');
      assert.equal(await evaluate(`${pending}?.kind`),'collect');
      assert.equal(await evaluate('location.pathname'),'/activities/expedition');
    }else{
      await drive(`${done}&&${pending}===null`,'resume without waiting five minutes',30);
      assert.ok(await evaluate(`clock<${before}`));
      assert.equal(await evaluate(`${events}.filter(e=>e.type==='shelter-confirmed'&&e.data.kind==='collect').length`),1);
    }
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.type,c.roomId])'),[['collect',1]]);
  });
  await t.test('大世界短时复查：在途原单首次一分钟内复查，长期无回执退避且不重发',async()=>{
    await setupShelter(limited+`sm.fixtureSearch=location.search;sm.mode='unknown';`);
    await drive(waiting,'pending world collection',100);
    const order=await evaluate(pending);
    assert.equal(order.kind,'collect');assert.ok(await evaluate(`${state}.nextAt-clock<=60000`));
    assert.match(await evaluate(`${state}.note`),/收取.*回执/);
    await evaluate(`clock+=360000;sm.view.state.lastSettledAt=clock;`);await reloadGrowth();
    await drive(waiting,'back off unresolved world collection');
    assert.ok(await evaluate(`${state}.nextAt-clock>240000&&${state}.nextAt-clock<=300000`));
    assert.deepEqual(await evaluate(pending),order);
    assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['collect']);
  });
  await t.test('大世界授权核对：五项齐全时仍指出缺少的实际授权，不改变旧设置',async()=>{
    await setupShelter(growth({worldClaims:false,worldLife:true,build:false,upgrade:false,dig:false})+
      scoutMode.replace('explore:true','explore:false,defense:false').replace('training:false','training:true')+`
        localStorage.setItem('arkengine:auto-shelter:optimize:v1','false');`);
    await drive(done,'world permissions check');
    assert.equal(await evaluate(`${panel}.getElementById('shelter-gaps').checkVisibility()`),false);
    assert.equal(await evaluate(`${panel}.getElementById('shelter-inactive')?.checkVisibility()`),true);
    assert.match(await evaluate(`${panel}.getElementById('shelter-inactive').textContent`),/普通探险.*受限领取.*生产优化.*防守/);
    assert.deepEqual(await evaluate(`${events}.filter(e=>e.type==='shelter-check').at(-1).data.worldPermissions`),
      {explore:false,claims:false,optimize:false,defense:false});
    assert.deepEqual(await evaluate(`['campaign','construction'].map(k=>JSON.parse(localStorage.getItem('arkengine:auto-shelter:'+k+':v1'))).map((v,i)=>i?v.worldClaims:[v.explore,v.defense])`),[[false,false],false]);
    assert.equal(await evaluate(`localStorage.getItem('arkengine:auto-shelter:optimize:v1')`),'false');
  });
  for(const explicit of [true,false])await t.test(`大世界授权核对：${explicit?'四项可用时首页不增设开关':'旧版普通防守不能误报为大世界防守'}，探险和收取均实际执行`,async()=>{
    const mode=explicit?scoutMode.replace('explore:true','explore:true,defense:true'):scoutMode;
    await setupShelter(growth({worldClaims:true,worldLife:true,build:false,upgrade:false,dig:false})+
      mode.replace('training:false','training:true')+`
        localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');
        sm.view.state.resources.stimpak=4;sm.view.drops.minMinutes=120;
        sm.view.state.rooms.find(room=>room.id===2001).stored=9;sm.resultMessages={collect:'收到 8 零件'};`);
    await drive(done,'check authorized world activity',140);
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.type,c.residentId??null,c.roomId??null])'),
      [['explore_start',18,null],['collect',null,2001],['assign',161,21]]);
    assert.equal(await evaluate('sm.calls[0].abyss'),false);
    assert.equal(await evaluate(pending),null);
    assert.equal(await evaluate(`${panel}.getElementById('shelter-inactive').checkVisibility()`),!explicit);
    if(!explicit)assert.equal(await evaluate(`${panel}.getElementById('shelter-inactive').textContent`),'大世界未启用 · 防守');
    assert.deepEqual(await evaluate(`${events}.filter(e=>e.type==='shelter-check').at(-1).data.worldPermissions`),
      {explore:true,claims:true,optimize:true,defense:explicit});
  });
  await t.test('大世界受限领取：原单结果未知时只读，不能发起其他领取',async()=>{
    await setupShelter(limited+`localStorage.setItem('arkengine:auto-shelter:pending:v1',JSON.stringify({id:'open',kind:'collect',targets:[1],at:clock-60000,
      vaultNo:77,before:{collected:0,rooms:[{id:1,stored:30}],day:'2026-10-10',month:'2026-10'}}));`);
    await drive(waiting,'world unresolved');assert.equal(await evaluate('sm.calls.length'),0);assert.equal(await evaluate(`${pending}.id`),'open');
  });
  const supplySequence=legacy=>{
    const {view,record,targets}=allocationSupplyScene();
    const steps=legacy?targets:[{id:21,room:7},{id:94,room:83}];
    const swap={id:'growth-reserve',kind:'allocation',at:view.serverTime,step:0,futureSupply:true,
      people:steps.map(t=>({id:t.id,room:view.state.residents.find(p=>p.id===t.id).roomId})),targets:steps,moves:steps,
      supplyFloor:{power:66.6,food:legacy?43.2:46.8,water:legacy?43.2:46.8}};
    return `sm.view=${JSON.stringify(view)};clock=sm.view.serverTime;sm.fixtureSearch=location.search;
      sm.tutorial=false;sm.dailyIncomplete=true;sm.achievementIncomplete=true;
      localStorage.setItem('arkengine:auto-shelter:staff:v1','production');
      localStorage.setItem('arkengine:auto-shelter:population:v1','50');
      localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');
      localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify({explore:false,quests:false,training:true,
        medical:false,radio:true,combatGear:false,tier:0,hours:6,stimpaks:2,reserve:2,chance:70,attempts:1,trainTarget:2}));
      localStorage.setItem('arkengine:auto-shelter:construction:v1',JSON.stringify({build:false,upgrade:false,dig:false,
        scrapLimit:0,partsLimit:0,scrapReserve:0,partsReserve:0}));
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify(${JSON.stringify({vaultNo:10,planPolicy:1,campaign:record,swap,nextAt:0,note:'供给保护调岗'})}));`;
  };
  await t.test('供给保护浏览器：旧八步方案重读后停止，不抽走餐厅人员或中断训练',async()=>{
    await setupShelter(supplySequence(true));
    await drive(`${state}?.swap===null&&${panel}.getElementById('shelter-staff-status').textContent.includes('供应、人员或房间条件')`,
      'unsafe old allocation held',180);
    const calls=await evaluate(moves);
    assert.ok(!calls.some(a=>[70,115,45,177].includes(a.residentId)),JSON.stringify(calls));
    assert.match(await evaluate(`${panel}.getElementById('shelter-staff-status').textContent`),/供应、人员或房间条件/);
  });
  await t.test('供给保护浏览器：安全两步跨刷新完成，原三名训练者保留进度和期限',async()=>{
    await setupShelter(supplySequence(false));
    await drive(`sm.calls.some(a=>a.type==='assign'&&a.residentId===21&&a.roomId===7)&&${pending}===null`,
      'safe growth reserve first move',180);
    await reloadShelter();
    await drive(`sm.calls.some(a=>a.type==='assign'&&a.residentId===94&&a.roomId===83)&&${pending}===null`,
      'safe growth reserve second move',180);
    const calls=await evaluate(moves),original=allocationSupplyScene();
    for(const [id,room] of [[21,7],[94,83]])assert.equal(calls.filter(a=>a.residentId===id&&a.roomId===room).length,1);
    assert.ok(!calls.some(a=>[115,45,177].includes(a.residentId)),JSON.stringify(calls));
    const saved=await evaluate(`${state}.campaign.roles`),residents=await evaluate('sm.view.state.residents');
    for(const role of original.record.roles.filter(r=>r.purpose==='production')){
      const after=saved.find(r=>r.id===role.id),p=residents.find(p=>p.id===role.id);
      assert.equal(after.until,role.until);assert.equal(after.windowEnd,role.windowEnd);
      assert.equal(p.roomId,role.room);assert.equal(p.training,original.view.state.residents.find(q=>q.id===p.id).training);
    }
  });
  const scene = `sm.tutorial=false;sm.dailyIncomplete=true;sm.achievementIncomplete=true;
    localStorage.setItem('arkengine:auto-shelter:staff:v1','production');
    const original=sm.view.state.rooms[0],adult=sm.view.state.residents[0];
    sm.view.state.rooms=['scrap','power','diner','water','quarters'].map((type,i)=>({...original,id:i+1,type,width:i===4?3:1,stored:0}));
    sm.view.state.residents=Array.from({length:8},(_,i)=>({...structuredClone(adult),id:i+1,name:'居民'+(i+1),roomId:[2,3,4,1,1,2,3,4][i],
      stats:{str:3,per:3,end:3,cha:3,int:3,agi:3,lck:3}}));
    sm.view.state.residents[0].stats.str=10;sm.view.state.residents[1].stats.agi=10;sm.view.state.residents[2].stats.per=10;
    sm.view.state.residents[3].stats.end=1;sm.view.state.residents[4].stats.end=5;sm.view.state.residents[5].stats.end=10;`;
  const gear = `${scene}localStorage.setItem('arkengine:auto-shelter:gear:v1','true');
    sm.view.state.items=[{id:101,slot:'outfit',name:'回收服',bonus:{end:2}},{id:102,slot:'outfit',name:'净水服',bonus:{per:2}}];
    sm.view.state.residents[4].stats.end=17;`;
  const swap = `${scene}localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');`;
  const turnOff = id => `${panel}.getElementById('${id}').checked=false;${panel}.getElementById('${id}').dispatchEvent(new Event('change'));`;
  const mismatch = `${swap}
    Object.assign(sm.view.state.residents[0].stats,{str:5,agi:17,per:0,end:0});
    Object.assign(sm.view.state.residents[1].stats,{str:0,agi:10,per:17,end:0});
    Object.assign(sm.view.state.residents[2].stats,{str:10,agi:0,per:10,end:0});
    for(const p of sm.view.state.residents.slice(3)){p.hp=1;p.stats={str:10,agi:10,per:10,end:17,cha:3,int:3,lck:3};}`;
  const cycle=mismatch+recordedAllocation([[1,null],[3,2],[2,4],[1,3]]);

  const largeSteps=Array.from({length:6},(_,index)=>{
    const start=index*4+1;return [[start,null],[start+3,1],[start+2,4],[start+1,3],[start,2]];
  }).flat();
  const fullRoster=`sm.view=${JSON.stringify(fullRosterAllocationView())};clock=sm.view.serverTime;
    sm.tutorial=false;sm.dailyIncomplete=true;sm.achievementIncomplete=true;sm.fixtureSearch=location.search;
    localStorage.setItem('arkengine:auto-shelter:staff:v1','production');
    localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');
    localStorage.setItem('arkengine:auto-shelter:construction:v1',JSON.stringify({build:false,upgrade:false,dig:false,
      scrapLimit:0,partsLimit:0,scrapReserve:0,partsReserve:0}));`+recordedAllocation(largeSteps,{power:37.8,food:28.8,water:28.8});
  await t.test('全员分配浏览器：24名调整者跨访问与刷新完成30步，逐笔回执不重复',async()=>{
    await setupShelter(fullRoster);
    await drive(`${moves}.length>=1&&${pending}===null&&${state}?.swap?.kind==='allocation'`,'full roster first confirmed move',240);
    const original=await evaluate(`${state}.swap`);assert.equal(original.people.length,24);assert.equal(original.moves.length,30);
    await reloadShelter();
    let finished=false;
    for(let visit=0;visit<12;visit++){
      await drive(done,'full roster visit completes',500);
      if(await evaluate(`${state}.swap===null&&${moves}.length===30`)){finished=true;break;}
      await evaluate(`${panel}.getElementById('shelter-check').click();`);
      await drive(`location.pathname==='/shelter'`,'full roster next visit');
    }
    assert.equal(finished,true,'all thirty recorded steps complete');
    const actions=await evaluate(`${moves}.map(c=>[c.residentId,c.roomId])`);
    assert.deepEqual(actions,original.moves.map(m=>[m.id,m.room]));
    const residents=await evaluate('sm.view.state.residents');
    for(const target of original.targets)assert.equal(residents.find(p=>p.id===target.id).roomId,target.room);
    const rooms=await evaluate('sm.view.state.rooms'),rates={power:['str',12],diner:['agi',8],water:['per',8]};
    for(const positions of await evaluate('sm.snapshots'))for(const [type,[stat,base]] of Object.entries(rates)){
      const value=rooms.filter(r=>r.type===type).reduce((total,r)=>total+positions.filter(p=>p.room===r.id).slice(0,r.width*2)
        .reduce((sum,p)=>sum+base*2.1*(.5+residents.find(q=>q.id===p.id).stats[stat]/10),0),0);
      assert.ok(value>=original.supplyFloor[type==='diner'?'food':type]-1e-7,type);
    }
    assert.equal(await evaluate(pending),null);
    assert.equal(await evaluate(`sm.calls.filter(c=>['build','upgrade','dig','rush','caravan','retire'].includes(c.type)).length`),0);
  });
  await t.test('全员分配浏览器：24人原单未知时刷新保持原请求和完整方案',async()=>{
    await setupShelter(`${fullRoster}sm.assignUnknown=true;`);
    await drive(`${moves}.length===1`,'large allocation unknown native assignment',240);
    const original=await evaluate(pending),plan=await evaluate(`${state}.swap`);assert.equal(plan.people.length,24);
    await reloadShelter();await drive(waiting,'large allocation unknown after reload',240);
    assert.equal(await evaluate(`${moves}.length`),1);assert.equal(await evaluate(`${pending}.id`),original.id);
    assert.deepEqual(await evaluate(`${state}.swap.moves`),plan.moves);
  });
  await t.test('全员分配浏览器：24人调岗中关闭优化，已确认岗位保留且停止余下步骤',async()=>{
    await setupShelter(fullRoster);await drive(`${moves}.length===1&&${pending}===null`,'large allocation before pause',240);
    const positions=await evaluate('sm.view.state.residents.map(p=>[p.id,p.roomId])');
    await evaluate(turnOff('shelter-optimize'));await drive(done,'large allocation paused',240);
    assert.equal(await evaluate(`${moves}.length`),1);assert.equal(await evaluate(`${state}.swap`),null);
    assert.deepEqual(await evaluate('sm.view.state.residents.map(p=>[p.id,p.roomId])'),positions);
  });

  await t.test('服装整批分配：为其他岗位保留多属性服，跨刷新继续核对且不重复穿戴',async()=>{
    await setupShelter(`${gear}sm.view.state.items=[{id:101,slot:'outfit',name:'多用途服',bonus:{end:5,per:4}},
      {id:102,slot:'outfit',name:'回收专用服',bonus:{end:5}}];`);
    await drive(`${equips}.length===1&&${pending}===null`,'first batch outfit confirmed');
    assert.deepEqual(await evaluate(`${equips}.map(c=>[c.residentId,c.itemId])`),[[4,102]]);
    await reloadShelter();await drive(done,'batch outfit plan after reload',180);
    assert.deepEqual(await evaluate(`${equips}.map(c=>[c.residentId,c.itemId])`),[[4,102],[3,101]]);
    const entries=await evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events.filter(e=>e.type==='shelter-gear-plan')`);
    assert.equal(entries.length,2);assert.equal(entries[0].data.count,2);assert.equal(entries[0].data.complete,true);
    assert.ok(entries[0].data.after.water>entries[0].data.before.water);
    await evaluate(`${panel}.getElementById('shelter-check').click()`);await drive(`location.pathname==='/shelter'`,'next batch visit');
    await drive(done,'batch outfits remain stable');assert.equal(await evaluate(`${equips}.length`),2);
  });

  await t.test('生产穿衣187：超过64个组合时留出稀缺服，刷新只完成另一岗位',async()=>{
    await setupShelter(`${gear}sm.view.state.items=[{id:101,slot:'outfit',name:'多用途服',bonus:{end:5,per:4}},
      {id:102,slot:'outfit',name:'回收专用服',bonus:{end:5}},
      ...Array.from({length:63},(_,i)=>({id:200+i,slot:'outfit',name:'普通回收服'+i,bonus:{end:1}}))];`);
    const receipts=()=>evaluate(`${equips}.map(c=>[c.residentId,c.itemId])`);
    await drive(`${equips}.length===1&&${pending}===null`,'first large-roster outfit confirmed');
    assert.deepEqual(await receipts(),[[4,102]]);
    await reloadShelter();await drive(done,'remaining large-roster outfit confirmed',180);
    assert.deepEqual(await receipts(),[[4,102],[3,101]]);
    await evaluate(`${panel}.getElementById('shelter-check').click()`);await drive(`location.pathname==='/shelter'`,'next large-roster visit');
    await drive(done,'both large-roster outfits remain equipped');
    assert.deepEqual(await receipts(),[[4,102],[3,101]]);
  });

  await t.test('人员整体分配：供给充足时不在线穷举，已有三人轮换则核对产出后接续',async()=>{
    await setupShelter(mismatch);await drive(done,'no online exhaustive search',180);
    assert.deepEqual(await evaluate(moves),[]);assert.ok(!await evaluate(`${state}.swap`));
    await setupShelter(cycle);await drive(done,'three-way production allocation',240);
    assert.deepEqual(await evaluate('sm.view.state.residents.slice(0,3).map(p=>p.roomId)'),[3,4,2]);
    assert.equal(await evaluate(`${moves}.length`),4,'满员三人轮换只需一次腾位和三次归位');
    assert.deepEqual(await evaluate('sm.view.state.residents.slice(3).map(p=>p.roomId)'),[1,1,2,3,4],'保护不参与调岗的居民');
    const count=await evaluate(`${moves}.length`);
    await evaluate(`${panel}.getElementById('shelter-check').click();`);await drive(`location.pathname==='/shelter'`,'review allocation');await drive(done,'stable allocation',180);
    assert.equal(await evaluate(`${moves}.length`),count,'达到本轮最优分配后不反复换人');
  });
  await t.test('人员整体分配：轮换中刷新接续原计划，已确认步骤不重复',async()=>{
    for(const completed of [1,2]){
      await setupShelter(cycle);await drive(`${moves}.length===${completed}`,'allocation before reload');
      await reloadShelter();await drive(done,'resume allocation',240);
      assert.deepEqual(await evaluate('sm.view.state.residents.slice(0,3).map(p=>p.roomId)'),[3,4,2]);
      assert.equal(await evaluate(`${moves}.length`),4);
      assert.equal(await evaluate(`${state}.swap`),null);assert.equal(await evaluate(pending),null);
    }
  });
  await t.test('人员整体分配：关闭优化或手动改动计划人员后停止剩余轮换',async()=>{
    for(const change of [turnOff('shelter-optimize'),`sm.view.state.residents[1].roomId=5;`]){
      await setupShelter(cycle);await drive(`${moves}.length===1&&${pending}===null`,'first allocation step confirmed');
      await evaluate(change);await drive(done,'allocation cancelled after user change',180);
      assert.equal(await evaluate(`${moves}.length`),1);assert.equal(await evaluate(`${state}.swap`),null);
    }
  });
  await t.test('人员整体分配：腾位结果未知时只读等待，刷新不执行后续调岗',async()=>{
    await setupShelter(`${cycle}sm.assignUnknown=true;`);await drive(`${moves}.length===1`,'unknown first allocation step');
    await reloadShelter();await drive(waiting,'unknown allocation waits',180);
    assert.equal(await evaluate(`${moves}.length`),1);assert.ok(await evaluate(`${state}.swap`));
    assert.equal(await evaluate(`${pending}.kind`),'assign');
  });
  await t.test('人员整体分配：暂时腾位后属性或服装改变，不执行已失去收益的旧方案',async()=>{
    for(const [setup,change] of [['',`sm.view.state.residents[5].stats.end=0;`],
      [`sm.view.state.residents[5].stats.end=0;sm.view.state.residents[5].outfitId=101;sm.view.state.items=[{id:101,slot:'outfit',bonus:{end:10}}];`,
        `sm.view.state.residents[5].outfitId=null;`]]){
      await setupShelter(`${swap}${setup}`);await drive(`${moves}.length===1&&${pending}===null`,'first vacancy confirmed before stats change');
      await evaluate(change);await drive(done,'obsolete allocation stopped',180);
      assert.equal(await evaluate(`${moves}.length`),1);
      assert.equal(await evaluate(`${state}.swap`),null);
      assert.match(await evaluate(`${panel}.getElementById('shelter-staff-status').textContent`),/收益|增益/);
    }
  });
  await t.test('人员整体分配：餐厅无人能安全离岗时仍优化其他房间，不被高属性留守者卡住',async()=>{
    await setupShelter(`${swap}
      const specs=[{str:5,per:17,end:0,agi:0},{str:0,per:10,end:17,agi:0},{str:10,per:0,end:10,agi:0},
        {str:17,per:17,end:17,agi:5},{str:17,per:17,end:17,agi:5},{str:10},{per:10},{end:17}];
      sm.view.state.residents.forEach((p,i)=>{p.roomId=[2,4,1,3,3,2,4,1][i];Object.assign(p.stats,specs[i]);if(i>=5)p.hp=1;});
      for(let id=6;id<=8;id++)sm.view.state.rooms.push({...sm.view.state.rooms[1],id});`+
      recordedAllocation([[3,6],[2,1],[1,4]],{power:9,food:9.6,water:9.6}));
    await drive(done,'safe allocation around locked diner',240);
    assert.deepEqual(await evaluate('sm.view.state.residents.slice(0,2).map(p=>p.roomId)'),[4,1]);
    assert.ok(await evaluate('sm.view.state.rooms.find(r=>r.id===sm.view.state.residents[2].roomId).type===\'power\''));
    assert.deepEqual(await evaluate('sm.view.state.residents.slice(3).map(p=>p.roomId)'),[3,3,2,4,1]);
    assert.ok(await evaluate(`${moves}.length>0`));
    assert.ok(await evaluate(`${moves}.every(c=>[1,2,3].includes(c.residentId))`));
  });
  await t.test('人员整体分配：刷新读到重复目标、外来动作或缺失终点时停止调岗并保留奖励领取',async()=>{
    for(const change of [`saved.swap.targets[1]=saved.swap.targets[0];`,
      `saved.swap.moves[1].id=999;`,`saved.swap.targets[0].room=1;`]){
      await setupShelter(cycle);await drive(`${moves}.length===1&&${pending}===null`,'allocation stored before corruption');
      await evaluate(`const saved=${state};${change}localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify(saved));sm.achievementIncomplete=false;`);
      await reloadShelter();await drive(done,'bad allocation isolated',180);
      assert.equal(await evaluate(`${moves}.length`),1);
      assert.ok(await evaluate(`sm.calls.some(c=>c.type==='claim_achievement')`));
    }
  });

  await t.test('避难所请求绑定：服装、居民或装备槽变化时不发送，不替换原穿戴记录',async()=>{
    for(const change of [`itemId:102`,`residentId:1`,`slot:'weapon'`]){
      await setupShelter(`${gear}window.shelterTransport=(u,o)=>{const body=JSON.parse(o.body);
        return fetch(u,{...o,body:JSON.stringify({...body,action:{...body.action,${change}}})});};`);
      await drive(`${pending}!==null`,'outfit reserved');await pulse(3000);
      assert.deepEqual(await evaluate('sm.calls'),[]);
      assert.deepEqual(await evaluate(`${pending}.targets`),[4,101]);
      assert.equal(await evaluate(`localStorage.getItem('arkengine:auto-shelter:enabled:v1')`),'false');
    }
  });

  await t.test('生产强化：默认不穿衣或满员换位，人员管理关闭时两项开关也不执行',async()=>{
    await setupShelter(scene);await drive(done,'enhancements default off');assert.deepEqual(await evaluate('sm.calls'),[]);
    await setupShelter(`${gear}localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');localStorage.setItem('arkengine:auto-shelter:staff:v1','off');`);
    await drive(done,'manual staff mode');assert.deepEqual(await evaluate('sm.calls'),[]);
  });
  await t.test('生产强化：闲置服装按实际产量分配，属性达到17后不浪费服装且下轮不重穿',async()=>{
    await setupShelter(gear);await drive(done,'equip production outfits',180);
    assert.deepEqual(await evaluate(`${equips}.map(c=>[c.residentId,c.itemId,c.slot])`),[[4,101,'outfit'],[3,102,'outfit']]);
    assert.equal(await evaluate(pending),null);
    await evaluate(`${panel}.getElementById('shelter-check').click()`);await drive(`location.pathname==='/shelter'`,'next visit');await drive(done,'stable outfits');
    assert.equal(await evaluate(`${equips}.length`),2);
  });
  await t.test('生产强化：供应缺口先用对应服装补足，再安排废料服装',async()=>{
    await setupShelter(`${gear}sm.view.state.residents[2].stats.per=0;sm.view.state.residents[7].stats.per=0;`);
    await drive(done,'gear fixes supply first',180);
    assert.deepEqual(await evaluate(`${equips}.map(c=>c.itemId)`),[102,101]);
  });
  await t.test('生产强化：不抽走任何人穿着的服装，不用武器或无生产收益服装替换',async()=>{
    await setupShelter(`${gear}sm.view.state.residents[6].outfitId=101;sm.view.state.residents[7].outfitId=102;
      sm.view.state.items.push({id:103,slot:'weapon',bonus:{end:10}},{id:104,slot:'outfit',bonus:{lck:10}});`);
    await drive(done,'occupied and unrelated items');assert.equal(await evaluate(`${equips}.length`),0);
    assert.deepEqual(await evaluate('sm.view.state.residents.slice(6).map(p=>p.outfitId)'),[101,102]);
  });
  await t.test('生产强化：房间额外驻留者不计入生产时不占用闲置服装',async()=>{
    await setupShelter(`${gear}sm.view.state.items=sm.view.state.items.slice(0,1);sm.view.state.residents[3].stats.end=17;
      sm.view.state.residents.push({...structuredClone(sm.view.state.residents[3]),id:9,name:'额外驻留者',stats:{str:3,per:3,end:1,cha:3,int:3,agi:3,lck:3}});`);
    await drive(done,'extra resident does not produce');assert.equal(await evaluate(`${equips}.length`),0);
    assert.equal(await evaluate('sm.view.state.residents[8].outfitId'),null);
  });
  await t.test('生产强化：等待穿衣时服装被手动占用，撤销排队操作',async()=>{
    await setupShelter(`${gear}sm.view.state.items=sm.view.state.items.slice(0,1);`);
    await drive(`!!document.querySelector('[data-staff-dialog]') && ${panel}.getElementById('status').textContent.includes('随机等待')`,'equip queued');
    await evaluate('sm.view.state.residents[6].outfitId=101;');await drive(done,'item no longer unused');
    assert.equal(await evaluate(`${equips}.length`),0);
  });
  await t.test('生产强化：关闭穿衣开关撤销待提交操作并退出自己的窗口',async()=>{
    await setupShelter(gear);await drive(`!!document.querySelector('[data-staff-dialog]')`,'outfit dialog');
    await evaluate(turnOff('shelter-gear'));await drive(done,'outfits disabled');assert.equal(await evaluate(`${equips}.length`),0);
    assert.equal(await evaluate(`document.querySelector('[role="dialog"]')`),null);
  });
  await t.test('生产强化：未知穿衣结果刷新后不重试，只读核对且不阻塞远征',async()=>{
    await setupShelter(`${gear}sm.equipUnknown=true;`);await drive(`${equips}.length===1`,'unknown equip');
    await reloadShelter();await drive(waiting,'unknown equip isolated');
    assert.equal(await evaluate(`${equips}.length`),1);assert.equal(await evaluate(`${pending}.kind`),'equip');
    assert.notEqual(await evaluate(`localStorage.getItem('arkengine:auto-expedition:enabled:v1')`),'false');
  });
  await t.test('生产强化：已穿好的旧记录只核对，损坏装备归属时仍收奖励',async()=>{
    await setupShelter(`${gear}sm.view.state.items=sm.view.state.items.slice(0,1);sm.view.state.residents[3].outfitId=101;
      localStorage.setItem('arkengine:auto-shelter:pending:v1',JSON.stringify({id:'old',kind:'equip',targets:[4,101],at:clock-60000,vaultNo:77,
        before:{collected:0,day:'2026-10-10',month:'2026-10',outfit:null}}));`);
    await drive(done,'reconcile old outfit');assert.equal(await evaluate(pending),null);assert.equal(await evaluate(`${equips}.length`),0);
    await setupShelter(`${gear}delete sm.view.state.residents[0].weaponId;sm.achievementIncomplete=false;`);
    await drive(done,'bad item ownership holds staff');assert.equal(await evaluate(`${equips}.length`),0);
    assert.ok(await evaluate(`sm.calls.some(c=>c.type==='claim_achievement')`));
  });
  await t.test('生产强化：满员生产房间三步换位，每步保留供应余量，后续不来回交换',async()=>{
    await setupShelter(swap);await drive(done,'full room swap',200);
    assert.deepEqual(await evaluate(`${moves}.map(c=>[c.residentId,c.roomId])`),[[4,null],[6,1],[4,2]]);
    const snapshots=await evaluate('sm.snapshots'), residents=await evaluate('sm.view.state.residents');
    for(const positions of snapshots){
      for(const [room,stat,base,min] of [[2,'str',12,5.4],[3,'agi',8,9.6],[4,'per',8,9.6]]){
        const workers=positions.filter(p=>p.room===room);assert.ok(workers.length<=2);
        const output=workers.reduce((n,p)=>n+base*(.5+residents.find(r=>r.id===p.id).stats[stat]/10),0);
        assert.ok(output>=min-1e-9,`${stat} supply: ${output}`);
      }
    }
    assert.equal(await evaluate(`${state}.swap`),null);assert.equal(await evaluate(pending),null);
    await evaluate(`${panel}.getElementById('shelter-check').click()`);await drive(`location.pathname==='/shelter'`,'stable swap visit');await drive(done,'stable placement');
    assert.equal(await evaluate(`${moves}.length`),3);
  });
  await t.test('生产强化：闲置高产居民替换满员回收站人员，原岗位有空位时继续比较基础产出',async()=>{
    await setupShelter(`${swap}sm.view.state.residents[5].stats.end=3;
      sm.view.state.residents.push({...structuredClone(adult),id:9,name:'闲置回收员',roomId:null,stats:{str:3,per:3,end:17,cha:3,int:3,agi:3,lck:3}});`);
    await drive(done,'idle replacement',180);assert.deepEqual(await evaluate(`${moves}.map(c=>[c.residentId,c.roomId])`),[[4,null],[9,1]]);
    await setupShelter(`${swap}sm.view.state.residents[0].roomId=5;`);
    await drive(done,'source has spare capacity',180);
    assert.deepEqual(await evaluate(`${moves}.map(c=>[c.residentId,c.roomId])`),[[1,2],[4,null],[6,1],[4,2]]);
    // First employ the dorm resident, then safely execute the scrap replacement.
    // Both water workers stay; the employed adult has actually improved power.
    assert.equal(await evaluate('sm.view.state.residents.filter(p=>p.roomId===4).reduce((n,p)=>n+8*(.5+p.stats.per/10),0)'),18.4);
    assert.equal(await evaluate('sm.view.state.residents.filter(p=>p.roomId===2).reduce((n,p)=>n+12*(.5+p.stats.str/10),0)'),27.6);
    const count=await evaluate(`${moves}.length`);
    await evaluate(`${panel}.getElementById('shelter-check').click()`);await drive(`location.pathname==='/shelter'`,'recheck vacancy allocation');await drive(done,'stable vacancy allocation');
    assert.equal(await evaluate(`${moves}.length`),count);
  });
  await t.test('生产强化：换位任一步完成后刷新，接续剩余步骤而不重放',async()=>{
    for(const completed of [1,2]){
      await setupShelter(swap);await drive(`${moves}.length===${completed}`,'move before reload');await reloadShelter();await drive(done,'resume swap',200);
      assert.deepEqual(await evaluate(`${moves}.map(c=>[c.residentId,c.roomId])`),[[4,null],[6,1],[4,2]]);
      assert.equal(await evaluate(`${state}.swap`),null);
    }
  });
  await t.test('生产强化：腾位结果未知时保留含空房间目标的记录，刷新不重复提交',async()=>{
    await setupShelter(`${swap}sm.assignUnknown=true;`);await drive(`${moves}.length===1`,'unknown rest');await reloadShelter();
    await drive(waiting,'rest pending isolated');
    assert.deepEqual(await evaluate(`${pending}.targets`),[4,null]);assert.equal(await evaluate(`${moves}.length`),1);
  });
  await t.test('生产强化：换位中关闭优化、房间满员或手动改岗时不继续旧计划',async()=>{
    for(const mutation of [turnOff('shelter-optimize'),
      `localStorage.setItem('arkengine:auto-shelter:optimize:v1','false');const saved=${state};saved.swap=null;
       localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify(saved));window.dispatchEvent(new StorageEvent('storage',{key:'arkengine:auto-shelter:optimize:v1',newValue:'false'}));`,
      `sm.view.state.residents.push({...structuredClone(sm.view.state.residents[0]),id:9,name:'手动补员',roomId:2});`,
      `sm.view.state.residents[3].roomId=5;`]){
      await setupShelter(swap);await drive(`${moves}.length===1 && ${pending}===null`,'confirmed first move before interruption');
      assert.ok(await evaluate(`${state}.swap`));await evaluate(mutation);
      await drive(done,'swap interrupted',180);assert.equal(await evaluate(`${moves}.length`),1);assert.equal(await evaluate(`${state}.swap`),null);
    }
  });
  await t.test('生产强化：原调岗尚未确认时被手动改岗，保留未知记录而不猜测完成',async()=>{
    await setupShelter(`${swap}sm.assignUnknown=true;`);await drive(`${moves}.length===1`,'unconfirmed first move');
    assert.ok(await evaluate(pending));await evaluate('sm.view.state.residents[3].roomId=5;');
    await drive(waiting,'manual change before confirmation');
    assert.deepEqual(await evaluate(`${pending}.targets`),[4,null]);assert.equal(await evaluate(`${moves}.length`),1);
  });
  await t.test('生产强化：无法保存换位计划时不执行腾位，仍可收取奖励',async()=>{
    await setupShelter(`${swap}sm.achievementIncomplete=false;const save=Storage.prototype.setItem;
      Storage.prototype.setItem=function(key,value){if(key==='arkengine:auto-shelter:schedule:v1'&&JSON.parse(value).swap)throw new Error('fixture full');return save.call(this,key,value);};`);
    await drive(done,'swap storage failure isolated');assert.equal(await evaluate(`${moves}.length`),0);
    assert.ok(await evaluate(`sm.calls.some(c=>c.type==='claim_achievement')`));
  });
  await t.test('生产强化：任何中间步骤会损失基础供应余量时不换位',async()=>{
    await setupShelter(`${swap}sm.view.state.rooms[4].level=3;
      for(const p of sm.view.state.residents){if(p.roomId===2)p.stats.str=0;if(p.roomId===3)p.stats.agi=1;if(p.roomId===4)p.stats.per=1;}`);
    await drive(done,'no safe vacancy');assert.equal(await evaluate(`${moves}.length`),0);
  });
  await t.test('生产强化：损坏换位计划只停止人员调整，继续领取奖励',async()=>{
    await setupShelter(`${swap}sm.achievementIncomplete=false;
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:0,note:'旧计划',swap:{people:[],moves:[],step:0}}));`);
    await drive(done,'bad swap isolated');assert.equal(await evaluate(`${moves}.length`),0);
    assert.ok(await evaluate(`sm.calls.some(c=>c.type==='claim_achievement')`));
  });
  await t.test('生产强化：接近人口上限且满员岗位已平衡时不制造无收益调岗',async()=>{
    await setupShelter(`${swap}sm.view.state.rooms=[];sm.view.state.residents=[];
      for(let r=0;r<33;r++){
        sm.view.state.rooms.push({...original,id:r+1,type:['power','diner','water','scrap'][r%4],width:3,stored:0});
        for(let i=0;i<6;i++)sm.view.state.residents.push({...structuredClone(adult),id:r*6+i+1,name:'居民'+(r*6+i+1),roomId:r+1,
          stats:{str:3,per:3,end:3,cha:3,int:3,agi:3,lck:3}});
      }`);
    await drive(done,'198 residents balanced');assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.equal(await evaluate(`localStorage.getItem('arkengine:auto-shelter:enabled:v1')`),'true');
    assert.match(await evaluate(`${panel}.getElementById('shelter-staff-status').textContent`),/本轮有界比较未找到可执行的更优分配.*未穷尽全部排列.*不代表已经最优/);
  });
}
