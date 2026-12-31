import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import {campaignView,fullRosterAllocationView,worldFurnaceView,worldGrowthView,worldLevelStorageView,worldLifeView,worldExpansionView,worldAcademyView,syncWorldLevel} from './arkengine-shelter-campaign.fixture.mjs';

const source=readFileSync(new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
const table=source.match(/const shelterRooms = [\s\S]*?;/)[0];
const buildTable=source.match(/const shelterBuildRules = [\s\S]*?;/)[0];
const functions=source.slice(source.indexOf('  function shelterWorkerRate('),source.indexOf('  function readShelter('));
const actions=source.slice(source.indexOf('  function shelterRequestAction('),source.indexOf('  function shelterSubmit('));
const construction=vm.runInNewContext(`${table}\n${buildTable}\n${functions}\n${actions}\n({spent:shelterConstructionSpent,allow:shelterConstructionAllowance,proof:shelterConstructionProof,confirmed:shelterConstructionConfirmed,observation:typeof shelterDigObservation==='function'?shelterDigObservation:null,timing:typeof shelterDigTiming==='function'?shelterDigTiming:null});`,{
  objectState:x=>x!==null&&typeof x==='object'&&!Array.isArray(x),
  shelterResources:{scrap:'废料',parts:'零件'}});
const {world,project,model,future,industry,forecast,reserves,report,collectable,plan,render,proof,rewardProof,rewardConfirmed,periodCurrent,operations,explorers,exploreProof,exploreConfirmed,pendingWait,released,without,safe}=vm.runInNewContext(`${table}\n${buildTable}\n${functions}\n({project:shelterStoredProjection,model:shelterModel,future:shelterFutureCollection,
  world:{repair:shelterWorldRepair,works:shelterWorldWorks,projects:shelterWorldProjects,plan:shelterWorldPlan,text:shelterWorldPlanText,trial:shelterWorldTrial,
    development:shelterWorldDevelopment,growthText:shelterWorldGrowthText,level:shelterLevelProgress,summary:shelterLifeSummary,
    confirmed:shelterLifeConfirmed,duties:shelterLifeDuties,life:shelterLifePlan,lifeReport:shelterLifeReport,outlook:shelterLifeOutlook,
    rows:shelterLayoutRows,move:shelterLayoutMove,search:shelterLayoutSearch,layout:shelterLayoutPlan,layoutText:shelterLayoutText,
    splits:shelterLayoutSplits,links:shelterLayoutLinks,order:shelterOrderReport,
    transfers:shelterWorldTransfers,demand:shelterWorldDemand,policy:shelterConstructionPolicy,legacy:shelterBuildRules,
    rewardCapacity:shelterRewardCapacity,departures:shelterProductionEvaluator},
  forecast:shelterIndustryForecast,reserves:shelterReserves,
  industry:shelterIndustrialOptions,report:shelterWorldReport,collectable:shelterWorldCollectable,
  plan:shelterDevelopmentPlan,render:shelterDevelopmentText,proof:shelterCollectProof,rewardProof:shelterRewardProof,rewardConfirmed:shelterRewardConfirmed,periodCurrent:shelterRewardPeriodCurrent,operations:shelterOperations,explorers:shelterExplorerCandidates,exploreProof:shelterExplorerProof,exploreConfirmed:shelterExplorerConfirmed,pendingWait:shelterPendingWait,released:shelterExplorerReleased,without:shelterProductionWithout,safe:shelterDepartureSafe});`,{
  objectState:x=>x!==null&&typeof x==='object'&&!Array.isArray(x),
  shelterResources:{power:'电力',food:'食物',water:'净水',scrap:'废料',parts:'零件',stimpak:'治疗针'}});
const now=2000000000;

test('自动建设预算：滚动额度含未决预留，未知消费不会过期释放，确认与待清理记录不重复记账',()=>{
  const cost={scrap:200,parts:15},pending={id:'old',before:{construction:{project:{cost}}}};
  const state={constructionLedger:[{id:'spent',at:now-86400001,scrap:100,parts:0}]};
  assert.equal(construction.spent(state,pending,now).scrap,200);
  assert.equal(construction.spent(state,pending,now+10*86400000).parts,15);
  state.constructionLedger.push({id:'old',at:now,scrap:200,parts:15});
  assert.equal(construction.spent(state,pending,now).scrap,200);
  assert.equal(construction.spent(state,null,now+86400000).scrap,0);
});
test('自动建设预算：当前项目不能绕过开关、额度、保留量和前置条件',()=>{
  const c={kind:'upgrade',cost:{scrap:200,parts:15},priority:50,blocks:[]},m={state:{resources:{scrap:250,parts:20}}};
  const cfg={upgrade:true,scrapLimit:250,partsLimit:20,scrapReserve:50,partsReserve:5};
  assert.equal(construction.allow(c,m,cfg,{},null,now),'');
  assert.match(construction.allow(c,m,{...cfg,upgrade:false},{},null,now),/未开启/);
  assert.match(construction.allow(c,m,{...cfg,scrapLimit:199},{},null,now),/额度/);
  assert.match(construction.allow(c,m,{...cfg,partsReserve:6},{},null,now),/保留量/);
  assert.match(construction.allow({...c,blocks:['电力不足']},m,cfg,{},null,now),/条件/);
  assert.match(construction.allow(c,m,cfg,{}, {id:'pending'},now),/原操作/);
});
test('自动建设凭据：三种操作均绑定原请求、目标、账号和实际开工状态，余额变化不能替代',()=>{
  for(const kind of ['build','upgrade','dig']){
    const {state:s,view}=developmentScene();s.resources.scrap=1000;
    const project=kind==='build'?{kind,type:'scrap',floor:1,col:6,cost:{scrap:96,parts:0}}:
      kind==='upgrade'?{kind,type:'scrap',id:4,level:2,cost:{scrap:200,parts:0}}:{kind,type:'elevator',floor:4,cost:{scrap:836,parts:0}};
    const targets=kind==='build'?['scrap',1,6]:kind==='upgrade'?[4]:[4];
    const action=kind==='build'?{type:'build',room:'scrap',floor:1,col:6,trainStat:null}:kind==='upgrade'?{type:'upgrade',roomId:4}:{type:'dig'};
    const p={id:'operation',kind,targets,vaultNo:77,constructionKey:'native-key',before:{serverTime:now,construction:{project,cells:1}}},request={action,idempotencyKey:'native-key'};
    s.resources.scrap-=project.cost.scrap;assert.equal(construction.proof(p,200,request,{view}),null);
    if(kind==='build')s.rooms.push({...s.rooms.find(r=>r.id===4),id:99,col:6,builtAt:now+600000});
    else if(kind==='upgrade')s.rooms.find(r=>r.id===4).upgradeAt=now+3600000;
    else s.digging={floor:4,doneAt:now+3600000};
    const proof=construction.proof(p,200,request,{view});assert.ok(proof,kind);
    assert.equal(construction.proof(p,503,request,{view}),null);
    assert.equal(construction.proof(p,200,request,{view,code:'retry'}),null);
    assert.equal(construction.proof(p,200,{...request,idempotencyKey:'wrong-key'},{view}),null);
    assert.equal(construction.proof(p,200,{...request,action:{...action,roomId:999}},{view}),null);
    assert.equal(construction.confirmed(p,model(view)),false,'没有绑定回执不凭状态自动解除未知结果');
    p.result={constructionProof:proof};assert.equal(construction.confirmed(p,model(view)),true);
    view.vaultNo=78;assert.equal(construction.confirmed(p,model(view)),false);view.vaultNo=77;
    view.serverTime=now-1;assert.equal(construction.confirmed(p,model(view)),false);
  }
});
test('下挖时点：原回执和确认快照各留期限，客户端偏差不参与工期计算',()=>{
  const {state:s,view}=developmentScene();s.depth=3;s.digging={floor:4,doneAt:now+3600000};
  const p={id:'operation',at:now+9000000,submittedClientAt:now+9000100,kind:'dig',targets:[4],vaultNo:77,constructionKey:'native-key',
    before:{serverTime:now,construction:{project:{kind:'dig',floor:4}}}};
  const request={action:{type:'dig'},idempotencyKey:'native-key'};
  const proof=construction.proof(p,200,request,{view});
  assert.equal(proof.digObservation?.digging.doneAt,now+3600000);
  p.result={constructionProof:JSON.parse(JSON.stringify(proof))};
  view.serverTime=now+600000;s.digging.doneAt=now+1800000;
  const timing=construction.timing(p,model(view),now+9600000);
  assert.equal(timing.submittedClientAt,now+9000100);
  assert.equal(timing.beforeSnapshotServerAt,now);assert.equal(timing.confirmedClientAt,now+9600000);
  assert.equal(timing.receiptObservation.serverAt,now);
  assert.equal(timing.receiptObservation.digging.remainingMs,3600000);
  assert.equal(timing.confirmationObservation.serverAt,now+600000);
  assert.equal(timing.confirmationObservation.digging.doneAt,now+1800000);
  assert.equal(timing.confirmationObservation.digging.remainingMs,1200000);
  assert.deepEqual(Object.keys(timing).sort(),['beforeSnapshotServerAt','confirmationObservation','confirmedClientAt','receiptObservation','submittedClientAt','targetFloor'].sort());
  assert.doesNotMatch(JSON.stringify(timing),/native-key|operation|duration|startedAt/);
});
test('下挖时点：旧回执重放和确认时已完工不重写原期限，旧版记录仍可确认',()=>{
  const {state:s,view}=developmentScene();s.depth=3;s.digging={floor:4,doneAt:now+3600000};
  const p={id:'operation',kind:'dig',targets:[4],vaultNo:77,constructionKey:'native-key',before:{serverTime:now,construction:{project:{kind:'dig',floor:4}}}};
  const original=JSON.parse(JSON.stringify(view)),request={action:{type:'dig'},idempotencyKey:'native-key'};
  view.serverTime=now+7200000;s.depth=4;s.digging=null;
  p.result={constructionProof:construction.proof(p,200,request,{view:original})};
  let timing=construction.timing(p,model(view),now+7300000);
  assert.equal(timing.receiptObservation.digging.doneAt,now+3600000);
  assert.equal(timing.confirmationObservation.status,'idle');assert.equal(timing.confirmationObservation.digging,null);
  assert.equal(timing.submittedClientAt,null);
  delete p.result.constructionProof.digObservation;
  assert.equal(construction.confirmed(p,model(view)),true);
  timing=construction.timing(p,model(view),now+7300000);assert.equal(timing.receiptObservation,null);
  p.result.constructionProof.key='wrong-key';assert.equal(construction.timing(p,model(view)),null);
});
test('下挖时点：缺失或畸形工程信息保持未知，过期倒计时归零但不宣称完工',()=>{
  for(const digging of [undefined,{floor:4,doneAt:'unknown'},{floor:0,doneAt:now+1}]){
    const observation=construction.observation({now,state:{depth:3,digging}});
    assert.equal(observation.status,'unavailable');assert.equal(observation.digging,null);
  }
  const observation=construction.observation({now,state:{depth:3,digging:{floor:4,doneAt:now-1,key:'do-not-log'}}});
  assert.equal(observation.status,'digging');assert.equal(observation.digging.remainingMs,0);
  assert.doesNotMatch(JSON.stringify(observation),/do-not-log/);
  assert.equal(construction.observation({now,state:{depth:3,digging:null}}).status,'idle');
});
test('避难所等待诊断：各类原操作遇到更早快照时说明同步等待，同时间与旧缺省记录保持原提示',()=>{
  for(const kind of ['assign','equip','collect','tutorial','achievement','daily','season']){
    const p={kind,before:{serverTime:now}},before=JSON.stringify(p),m={now:now-1};
    const wait=pendingWait(p,m);
    assert.equal(wait.data.reason,'snapshot-before-request');assert.match(wait.note,/快照时间早于原操作/);
    assert.equal(wait.data.snapshotAt,now-1);assert.equal(wait.data.requestSnapshotAt,now);
    assert.equal(JSON.stringify(p),before);
    assert.equal(pendingWait(p,{now}).data.reason,'result-unconfirmed');
    assert.equal(pendingWait({kind,before:{}},m).data.reason,'result-unconfirmed');
  }
});
function scene(type='scrap') {
  const room={id:1,type,width:1,level:1,floor:1,stored:0,builtAt:0,upgradeAt:null,unpowered:false,incident:null};
  const state={lastSettledAt:now,rooms:[room],residents:[{id:1,name:'甲',roomId:1,away:null,deadAt:null,adultAt:0,xp:0,happiness:100,
    outfitId:null,stats:{str:5,per:5,end:5,cha:5,int:5,agi:5,lck:5}}],items:[],handies:[],births:[],achievements:[],
    resources:{scrap:100,power:100,food:100,water:100,parts:0,stimpak:0},stats:{collected:0},daily:{day:'2026-11-03',claimed:[]},season:{month:'2026-11',claimedFree:[],points:0}};
  const view={vaultNo:77,serverTime:now,progress:{level:1},switches:{frozen:false},state};
  return {room,state,view};
}
test('大世界：新建筑只进生产模型，不授权旧建设算法；停电、休眠、事件、施工分别核对',()=>{
  const {state,view,room}=scene('smelter');
  const types=['freight_hub','battery_bank','cooling_tower','hydroponics','air_scrubber','radar_station','fusion_reactor',
    'munitions_plant','mod_bench','drone_bay','surface_turret','awakening_pod'];
  for(const [index,type] of types.entries())state.rooms.push({...room,type,id:index+2,floor:index+2});
  const result=model(view);assert.equal(result.worldPreview,true);assert.equal(result.production.parts,1);
  assert.equal(result.caps.power,600+250+800);assert.equal(result.caps.food,600+250+300);assert.equal(result.caps.water,900);
  assert.equal(result.demand.power,1+1+8*.5+1*.5);
  state.rooms.find(row=>row.type==='battery_bank').sleeping=true;
  state.rooms.find(row=>row.type==='hydroponics').sleeping=true;
  assert.equal(model(view).caps.power,850);assert.equal(model(view).caps.water,600);
  for(const field of ['incident','unpowered','sleeping','upgradeAt','builtAt']){
    const original=room[field];room[field]=now+1;
    const after=model(view);assert.equal(after.production.parts,0,field);
    assert.equal(after.floors.some(row=>row.floor===1),field==='incident',field);
    room[field]=original;
  }
  room.type='not_registered';assert.throws(()=>model(view),/room.type/);
});
test('大世界：冷却紧邻、热源空岗、直供、受损、活动乘算，散热和增产分别封顶',()=>{
  const {state,view,room}=scene('smelter');room.width=5;room.col=1;
  const tower={...room,type:'cooling_tower',id:2,width:1,col:6},power={...room,type:'power',id:3,width:1,col:0};
  state.rooms.push(tower,power);
  const hot=model(view);assert.equal(hot.floors[0].heat,15);assert.equal(hot.floors[0].cooling,8);
  assert.equal(hot.production.parts,1-7/8*.35);
  state.residents.push({...state.residents[0],roomId:2,id:2},{...state.residents[0],roomId:3,id:3});
  const cool=model(view);assert.equal(cool.floors[0].cooling,18);assert.equal(cool.production.parts,1.08*1.2);
  tower.col=7;assert.equal(model(view).floors[0].cooling,14);
  tower.width=4;room.damaged={};view.env={events:[{kind:'production',startsAt:now-1,endsAt:now+1,percent:130}]};
  assert.ok(Math.abs(model(view).production.parts-1.24*1.2*.7*1.3)<1e-9);
  tower.unpowered=true;room.level=3;state.residents[0].away={};
  assert.equal(model(view).floors[0].efficiency,.55);assert.equal(model(view).production.parts,0);
});
function millScene() {
  const {view,room,state}=scene('smelter');Object.assign(room,{width:5,col:1,floor:14});
  const tower={...room,id:2,type:'cooling_tower',width:1,col:6};state.rooms.push(tower);
  const adult={...state.residents[0],hp:100,stats:{...state.residents[0].stats,str:10,agi:10,per:10}};
  state.residents=Array.from({length:5},(_,index)=>({...adult,id:index+1,name:'工人'+(index+1),roomId:index<4?1:null}));
  for(const [offset,type] of ['power','water','diner','storage'].entries()){
    const id=100+offset;state.rooms.push({...room,id,type,width:2,level:3,floor:1,col:1+offset*2});
    if(type!=='storage')state.residents.push({...adult,id,roomId:id});
  }
  Object.assign(state.resources,{power:500,food:500,water:500,scrap:5000});
  const policy={steelTarget:10,partsReserve:20};
  const shift=(record={})=>{const current=model(view);return industry(current,record,reserves(current,policy)).shift;};
  return {view,room,state,tower,policy,shift};
}
test('大世界：四人冶炼后第五人上冷却塔，比较全冶炼与冷却方案，按整批估算且不改原档',()=>{
  const {view,state,tower,shift}=millScene();
  const original=structuredClone(view),current=model(view),staffing=shift();
  assert.ok(Math.abs(current.production.parts-4.1625)<1e-9);
  assert.equal(staffing.moves.length,1);assert.equal(staffing.tower,2);assert.equal(staffing.moves[0].room,2);
  assert.ok(Math.abs(staffing.rate-6.48)<1e-9);assert.ok(Math.abs(staffing.withoutTower-5.203125)<1e-9);
  assert.equal(staffing.day,140);assert.equal(staffing.extra,60);assert.equal(staffing.goalAt,130/6);assert.deepEqual(view,original);
  state.residents[2].roomId=null;state.residents[3].roomId=null;assert.equal(shift().moves.length,3);
  tower.sleeping=true;assert.equal(shift().tower,undefined);
  tower.sleeping=false;state.residents.push({...state.residents[0],id:7,roomId:2});
  assert.equal(shift().moves.length,2);
});
test('大世界：既有产量已够计划则不抽人；人选逐一核对健康、任务、配对、外派和锁定',()=>{
  const {state,shift,policy,view}=millScene(),person=state.residents[4];
  state.resources.parts=60;assert.equal(shift(),null);state.resources.parts=0;
  for(const override of [{locked:true},{deadAt:now},{away:{}},{adultAt:now+1},{hp:89},{training:1},{romance:{partnerId:1}},
    {roomId:100},{outfitId:99},{familyCooldownUntil:now+1}]){
    state.residents[4]={...person,...override};assert.match(shift().note,/没有可核对/);
  }
  state.residents[4]=person;
  for(const record of [{pair:{a:5,b:3}},{families:[{a:3,b:5}]},{swap:{people:[{id:5}]}},{campaign:{roles:[{id:5}]}},
    {campaign:{defense:[{id:5}]}},{campaign:{assignmentHolds:[{id:5}]}}])assert.match(shift(record).note,/没有可核对/);
  state.births=[{dueAt:now+1,parents:[1,5]}];assert.match(shift().note,/没有可核对/);state.births=[];
  state.explorers=[{residentId:5}];assert.match(shift().note,/没有可核对/);state.explorers=[];
  state.quests=[{team:[5]}];assert.match(shift().note,/没有可核对/);state.quests=[];
  assert.equal(shift(null),null);assert.equal(shift().moves[0].id,5);
  assert.doesNotMatch(report(model(view),policy,null),/手动调岗/);
  assert.match(report(model(view),policy,{campaign:{roles:{}}}),/硬预留[\s\S]*岗位或装备数据不完整/);
});
test('大世界：回收员优先保留高产者，同层冷却增益、回收损失和新增投料分别核算',()=>{
  const {room,state,shift,policy,view}=millScene();
  state.rooms.push({...room,id:3,type:'scrap',width:1,col:7});
  const worker=state.residents[4];worker.roomId=3;worker.stats={...worker.stats,end:0};
  state.residents.push({...worker,id:6,stats:{...worker.stats,end:10}});
  const choice=shift();assert.equal(choice.moves[0].id,5);assert.equal(choice.tower,2);
  assert.ok(Math.abs(choice.scrapLoss-(16*.69375-12*1.08))<1e-9);
  assert.ok(Math.abs(choice.feedIncrease-4*(6.48-4.1625))<1e-9);
  assert.ok(Math.abs(choice.net-(12*1.08-4*6.48))<1e-9);
  assert.match(report(model(view),policy),/回收增加 1.9、多投料 9.3，净废料 -13.0/);
  state.residents.push({...worker,id:7,roomId:null});assert.equal(shift().moves[0].id,7);
  state.resources.scrap=3200;assert.match(shift().note,/保住废料本金/);
});
test('大世界：按真实装备、等级、心情分配冶炼工，较弱者值冷却，不提前计入调岗前的半刻',()=>{
  const {state,view,shift}=millScene();state.lastSettledAt=now-300000;
  const strong=state.residents[3];strong.roomId=null;strong.stats={...strong.stats,str:5};strong.outfitId=55;strong.xp=75;strong.hp=122;strong.happiness=80;
  state.items=[{id:55,bonus:{str:9}}];
  const choice=shift();assert.equal(choice.moves.find(move=>move.room===1).id,4);assert.equal(choice.moves.find(move=>move.room===2).id,5);
  assert.ok(Math.abs(choice.rate-(4.5+1.9*1.05*.92)*1.08)<1e-9);
  const current=model(view),result=forecast(current,{partsReserve:20},new Map([[1,120]]));
  assert.equal(result.firstAt,.25);
});
test('大世界：200 人满编从回收岗补员，不重复抽人；实算与换岗后完整生产模型一致',()=>{
  const view=fullRosterAllocationView(200),state=view.state,base=state.rooms[0];
  state.rooms.push({...base,id:2001,type:'smelter',width:5,level:1,floor:27,col:2},
    {...base,id:2002,type:'cooling_tower',width:1,level:1,floor:27,col:7});
  state.resources.scrap=37907;state.resources.parts=26;
  const original=structuredClone(view),current=model(view),choice=industry(current).shift;
  assert.deepEqual(view,original);assert.equal(choice.moves.length,4);assert.equal(choice.day,100);assert.equal(choice.goalAt,124/6);
  assert.equal(new Set(choice.moves.map(move=>move.id)).size,4);
  for(const move of choice.moves){
    const worker=state.residents.find(person=>person.id===move.id);
    assert.equal(state.rooms.find(room=>room.id===worker.roomId).type,'scrap');worker.roomId=move.room;
  }
  const after=model(view);assert.equal(choice.rate,after.production.parts);
  assert.ok(Math.abs(choice.net-(after.production.scrap-4*after.production.parts))<1e-9);
  assert.ok(Math.abs(choice.scrapLoss+choice.feedIncrease+choice.net-current.production.scrap)<1e-9);
});
function constructionScene() {
  const view=campaignView(now),{state}=view;
  view.progress.level=12;view.env.unlockedTechs=[];
  const furnace={...state.rooms[0],id:2001,type:'smelter',floor:2,col:4,width:2,level:1};
  state.rooms.push(furnace);
  for(const person of state.residents.slice(4)){
    Object.assign(person,{roomId:furnace.id,xp:0,hp:100});person.stats.str=5;
  }
  Object.assign(state.resources,{parts:50,scrap:6000});
  const current=()=>model(view);
  const proposals=()=>{const snapshot=current();return world.projects(snapshot,{},world.works(snapshot),{});};
  const planWith=(policy={},record={})=>world.plan(current(),{budgetMode:'stock',...policy},record);
  return {view,state,furnace,current,proposals,planWith};
}
test('大世界建设：200 人原班组转到小炉，比较实际整批、补岗和付费升级，不改档不复用旧白名单',()=>{
  const view=worldFurnaceView(),before=structuredClone(view),snapshot=model(view);
  const result=world.plan(snapshot,{budgetMode:'stock',steelTarget:10});
  assert.equal(result.available.scrap,37907-3576);assert.equal(result.available.parts,0);
  assert.equal(result.baseline.day,80);assert.equal(result.baseline.third,240);
  assert.equal(result.pick.kind,'transfer');assert.equal(result.pick.room.id,2003);
  assert.equal(result.pick.forecast.day,112);assert.equal(result.pick.forecast.third,352);
  assert.equal(result.pick.moves.length,2);assert.equal(result.pick.cost.scrap,0);
  assert.ok(result.choices.some(row=>row.kind==='shift'));
  assert.ok(result.choices.some(row=>row.kind==='upgrade'&&row.cost.scrap===8750&&row.hours===5));
  assert.match(world.text(result),/零施工费/);assert.deepEqual(view,before);
  const moved=structuredClone(view);
  for(const person of moved.state.residents.slice(0,2))person.roomId=2003;
  assert.equal(result.pick.rate,model(moved).production.parts);
  for(const row of result.choices)assert.equal(world.legacy[row.room.type],undefined);
});
test('大世界建设：转炉必须全组在家健康可调，排队、制作、占位和原单均不能绕过',()=>{
  const view=worldFurnaceView(),{state}=view,target=state.rooms.find(room=>room.id===2003);
  const transfers=(record={})=>{const snapshot=model(view);return world.transfers(snapshot,record,world.works(snapshot));};
  assert.equal(transfers().length,1);
  for(const change of [{locked:true},{hp:30},{training:1},{away:{}},{adultAt:now+1},{romance:{partnerId:3}}]){
    const original=state.residents[0];state.residents[0]={...original,...change};assert.equal(transfers().length,0);state.residents[0]=original;
  }
  assert.equal(transfers({campaign:{assignmentHolds:[{id:2}]}}).length,0);
  assert.equal(transfers({families:[{a:1,b:50}]}).length,0);
  state.quests=[{team:[2]}];assert.equal(transfers().length,0);state.quests=[];
  for(const key of ['sleeping','damaged','craft','unpowered','upgradeQueuedAt']){
    target[key]=now+1;assert.equal(transfers().length,0);delete target[key];
  }
  target.width=1;state.residents[2].roomId=target.id;assert.equal(transfers().length,0);
  assert.match(world.plan(model(view),{},null).stop,/原操作/);
});
test('大世界建设：升级按宽度停产，工人缩短工期，产速、批量与半刻都从实际完工后起算',()=>{
  const {state,furnace,proposals,current}=constructionScene();
  const upgrade=()=>proposals().projects.find(row=>row.kind==='upgrade'&&row.room===furnace);
  const trial=()=>world.trial(current(),{partsReserve:60},upgrade());
  assert.equal(upgrade().cost.scrap,3500);assert.equal(upgrade().cost.parts,0);assert.equal(upgrade().hours,2);
  assert.equal(trial().forecast.day,48);assert.equal(trial().forecast.third,168);
  assert.equal(trial().forecast.firstAt,7);assert.ok(Math.abs(trial().rate-2.475)<1e-9);
  state.builderHired=true;assert.equal(upgrade().hours,1.6);assert.equal(trial().forecast.firstAt,400/60);
  state.lastSettledAt=now-300000;assert.equal(trial().forecast.firstAt,(105+29*10)/60);
  furnace.level=2;assert.equal(upgrade().cost.scrap,8400);assert.equal(upgrade().cost.parts,30);
  assert.ok(Math.abs(upgrade().hours-4.8)<1e-9);
  furnace.upgradeQueuedAt=now+1;assert.equal(upgrade(),undefined);
});
test('大世界巡检：工坊只读预览分别核对两次读档的时间、日期和避难所编号',()=>{
  const at=Date.parse('2026-12-16T12:00:00+08:00'),midnight=Date.parse('2026-12-17T00:00:00+08:00');
  const m={now:at,view:{vaultNo:77},state:{daily:{day:'2026-12-16'}}};
  const data={serverTime:at},industry={at,vaultNo:77,day:m.state.daily.day,data};let local=at+60000;
  const current=vm.runInNewContext(functions+'\nshelterIndustryCurrent',{
    shelterVisitPeriod:{industry},Date:class extends Date{static now(){return local;}}});
  assert.equal(current(m,at),data);assert.equal(current(m,undefined),null);
  local++;assert.equal(current(m,at),null);local=at+10000;
  assert.equal(current({...m,view:{vaultNo:78}},at),null);
  assert.equal(current({...m,state:{daily:{day:'2026-12-17'}}},at),null);
  assert.equal(current({...m,now:midnight-10000},at),null);
  data.serverTime=midnight-10000;assert.equal(current(m,local),null);
  data.serverTime=at;assert.equal(current(m,local),data);
});
test('大世界维修：执行费用与港口协同一致，受损房停运、空岗或所在层布局冲突时跳过',()=>{
  const {state,furnace,current}=constructionScene();
  furnace.damaged=true;furnace.level=2;
  const port={...state.rooms[0],type:'drone_bay',id:310,floor:3,col:2,level:1};
  state.rooms.push(port,{...port,type:'storage',id:311,col:3});
  state.residents[3].roomId=port.id;
  const quote=world.repair(current());
  assert.deepEqual([quote.id,quote.cost.scrap,quote.cost.parts],[furnace.id,306,8]);
  furnace.unpowered=true;assert.equal(world.repair(current()),null);furnace.unpowered=false;
  furnace.col=3;assert.equal(world.repair(current()),null);furnace.col=4;
  state.residents[4].roomId=null;state.residents[5].roomId=null;assert.equal(world.repair(current()),null);
});
test('大世界建设：维修减免乘算，空岗受损炉不抢修，未值班无人机港不给施工位和折扣',()=>{
  const {state,furnace,current,proposals}=constructionScene();
  furnace.damaged=true;furnace.level=2;
  const port={...state.rooms[0],type:'drone_bay',id:310,floor:3,col:2};
  const storage={...port,type:'storage',id:311,col:3};state.rooms.push(port,storage);
  const repair=()=>proposals().projects.find(row=>row.kind==='repair');
  assert.equal(world.works(current()).slots,2);assert.equal(repair().cost.scrap,480);assert.equal(repair().cost.parts,12);
  state.residents[3].roomId=310;assert.equal(world.works(current()).slots,3);
  assert.equal(repair().cost.scrap,306);assert.equal(repair().cost.parts,8);
  storage.col=4;assert.equal(repair().cost.scrap,360);assert.equal(repair().cost.parts,9);
  state.residents[4].roomId=null;state.residents[5].roomId=null;assert.equal(repair(),undefined);
  assert.match(proposals().blocked.join(' '),/空岗，暂缓维修/);
});
test('大世界建设：现货与日额取小，不把软目标或已有硬预留扣两遍，不预支高产或首轮收取',()=>{
  const {state,current,planWith}=constructionScene();
  const config={steelTarget:3,scrapReserve:100,partsReserve:2,budgetMode:'daily',scrapLimit:3600,partsLimit:20};
  const held={constructionLedger:[{id:'a',scrap:101,parts:1,at:now-1000}]};
  const policy=world.policy(config,held,null,now,now,current());
  const plan=planWith(policy);
  assert.equal(plan.available.scrap,3499);assert.equal(plan.available.parts,12);
  assert.match(world.text(plan),/需 3500 废料，差 1/);
  const committed=world.policy({...config,budgetMode:'stock'},held,{kind:'craft',id:'b',before:{campaign:{choice:{cost:{scrap:200,parts:3}}}}},now,now,current());
  const actual=planWith(committed);assert.equal(actual.available.scrap,4740);assert.equal(actual.available.parts,9);
  assert.equal(planWith().available.scrap,6000);
  state.resources.scrap=3499;state.rooms.find(room=>room.type==='scrap').stored=126;
  assert.equal(planWith().choices.some(row=>row.kind==='upgrade'),false);
  assert.equal(planWith({budgetMode:'daily',scrapLimit:0,partsLimit:0}).choices.some(row=>row.cost.scrap),false);
});
test('大世界建设：科技、等级、连续空位和占用施工位分开检查，新建筑不并入旧执行表',()=>{
  const {view,state,current,proposals,planWith}=constructionScene();
  delete view.env.unlockedTechs;assert.match(proposals().blocked.join(' '),/需核对科技 tech_drone_network/);
  view.env.unlockedTechs=['tech_drone_network','tech_deep_radar','tech_fusion_core','tech_munitions','tech_mod_bench','tech_surface_defense','tech_awakening_lab'];
  const buildings=()=>proposals().projects.filter(row=>row.kind==='build');
  assert.equal(buildings().length,12);
  for(const row of buildings())assert.equal(world.legacy[row.room.type],undefined);
  const port=buildings().find(row=>row.room.type==='drone_bay');assert.equal(port.cost.scrap,1000);
  assert.equal(port.room.floor,1);assert.equal(port.room.col,7);assert.match(port.effect,/0.85/);
  view.progress.level=10;assert.match(proposals().blocked.join(' '),/无人机港 需 11 级/);
  state.builderHired=true;assert.equal(buildings()[0].hours,.8/6);assert.equal(world.works(current()).slots,3);
  state.builderHired=false;state.rooms[0].builtAt=now+1;state.rooms[1].upgradeAt=now+2;
  assert.match(world.text(planWith()),/施工位已满/);
  assert.ok(!buildings().some(row=>row.room.floor===1));
  state.rooms[2].col=5;assert.equal(buildings().length,0);
  state.rooms[2].col=4;state.rooms=state.rooms.filter(room=>room.floor!==7);assert.equal(buildings().length,0);
});
test('大世界建设：酸雨按重叠时间只乘一次，跨极寒不给虚假三日结论，事件阻断建议',()=>{
  const {view,state,current,planWith}=constructionScene();
  view.env.disaster={type:'acid_rain',prepEndsAt:now+1800000,peakEndsAt:now+3600000};
  assert.equal(world.demand(current(),0,1).water,6*1.4);
  assert.equal(world.demand(current(),.5,1).water,6*1.8);
  assert.equal(world.demand(current(),1,2).water,6);
  const plan=planWith();assert.equal(plan.pick.room.type,'air_scrubber');assert.match(world.text(plan),/净水需求 10.8/);
  view.env.disaster={type:'deep_freeze',prepEndsAt:now+25*3600000,peakEndsAt:now+26*3600000};
  const frozen=planWith();assert.equal(frozen.baseline.day,48);assert.equal(frozen.baseline.third,undefined);assert.equal(frozen.pick,undefined);
  view.env.disaster.prepEndsAt=now;assert.match(planWith().stop,/极寒/);
  state.rooms[1].incident={kind:'fire'};assert.match(planWith().stop,/事件/);
});
test('大世界建设：货运站分级展示税率与配额，不把交易价值虚算成零件',()=>{
  const {state,proposals}=constructionScene();
  const hub={...state.rooms[0],id:310,type:'freight_hub',level:1,floor:3,col:2};state.rooms.push(hub);
  const upgrade=()=>proposals().projects.find(row=>row.kind==='upgrade'&&row.room.id===310);
  assert.equal(upgrade().cost.scrap,1375);assert.match(upgrade().effect,/8% → 7%.*0 → 2/);
  hub.level=2;assert.equal(upgrade().cost.parts,15);assert.match(upgrade().effect,/7% → 6%.*2 → 4/);
  hub.level=3;assert.equal(upgrade(),undefined);
});
test('大世界建设：断粮时只在建成来得及且真实值班人足够时建议温室，不能拿温室补水',()=>{
  const {state,planWith}=constructionScene();
  state.residents[1].roomId=null;state.resources.food=100;
  const rescue=planWith();assert.equal(rescue.baseline.day,null);assert.equal(rescue.pick.room.type,'hydroponics');
  assert.equal(rescue.pick.restores,'食物');assert.equal(rescue.pick.moves[0].id,2);
  assert.match(world.text(rescue),/预计可避免 72 小时内食物断供/);assert.match(world.text(rescue),/不可比/);
  state.resources.food=0;assert.equal(planWith().pick,undefined);
  state.resources.food=400;state.residents[1].roomId=2;state.residents[2].roomId=null;state.resources.water=20;
  const dry=planWith();assert.equal(dry.pick,undefined);assert.match(world.text(dry),/不能代替净水站/);
});
test('大世界建设：冷却塔只选可独建且有热源的楼层，已有格数计费；退岗空炉休眠不抢占他人',()=>{
  const {state,furnace,proposals,planWith}=constructionScene();
  state.rooms.push({...furnace,id:312,type:'cooling_tower',floor:3,col:2});
  const tower=proposals().projects.find(row=>row.kind==='build'&&row.room.type==='cooling_tower');
  assert.equal(tower.room.floor,2);assert.equal(tower.room.col,6);assert.equal(tower.cost.scrap,910);
  state.residents[4].roomId=null;state.residents[5].roomId=null;
  const zero={budgetMode:'daily',scrapLimit:0,partsLimit:0};
  assert.equal(planWith(zero).pick.kind,'shift');state.resources.parts=120;
  const result=planWith(zero);
  assert.equal(result.pick.kind,'sleep');assert.equal(result.pick.power,2);
  furnace.stored=.1;assert.equal(planWith().choices.some(item=>item.kind==='sleep'),false);
});
test('大世界建设：同一方案保留半刻、活动到期和机器人仓容，24 小时截面与原预测一致',()=>{
  const {view,state,furnace,current}=constructionScene();
  for(const offset of [0,1,123456,300000,599999]){
    state.lastSettledAt=now-offset;furnace.stored=7.9;state.resources.parts=326;
    state.handies=offset%2?[{floor:2}]:[];
    view.env.events=[{kind:'production',startsAt:now-600000,endsAt:now+6600000,percent:140}];
    const snapshot=current(),goal={partsReserve:340};
    const day=forecast(snapshot,goal),extended=forecast(snapshot,goal,null,{});
    for(const key of ['day','firstAt','dayScrap','initial','goalAt'])assert.equal(extended[key],day[key]);
    assert.equal(extended.third,state.handies.length?34:32);
  }
});
test('大世界布局：跨层移动按参照房间重排两层，原房号、人员、存量和快照不变',()=>{
  const {view,state,current,furnace}=constructionScene(),power=state.rooms[0];
  power.stored=13.5;const before=structuredClone(view),rooms=state.rooms,rows=world.rows(rooms,world.works(current()));
  const edit=world.move(rooms,rows,power,2,furnace.id);
  const changed=edit.rooms.find(room=>room.id===power.id);
  assert.equal(changed.floor,2);assert.equal(changed.col,4);assert.equal(changed.separate,true);assert.equal(changed.stored,13.5);
  assert.equal(edit.rooms.find(room=>room.id===furnace.id).col,5);
  assert.equal(edit.rooms.find(room=>room.id===2).col,2);
  assert.deepEqual(edit.rooms.map(room=>room.id),rooms.map(room=>room.id));
  const after=model({...view,state:{...state,rooms:edit.rooms}});
  assert.equal(after.production.parts,2.4);assert.equal(after.production.power,current().production.power);
  assert.deepEqual(view,before);
});
test('大世界布局：同层排序、末尾、满层、电梯、无效参照和原位不动分别核对',()=>{
  const {state,current,furnace}=constructionScene(),rooms=state.rooms,power=rooms[0];
  const rows=world.rows(rooms,world.works(current()));
  const reorder=world.move(rooms,rows,power,1,null);
  assert.equal(reorder.step.col,6);assert.equal(reorder.rooms[1].col,2);
  assert.equal(world.move(rooms,rows,power,1,2),null);assert.equal(world.move(rooms,rows,power,1,1),null);
  assert.equal(world.move(rooms,rows,power,2,999),null);assert.equal(world.move(rooms,rows,power,8,null),null);
  assert.equal(world.move(rooms,rows,rooms.find(room=>room.type==='elevator'),3,null),null);
  assert.equal(world.move(rooms,rows,furnace,1,null),null);
  const full=world.move(rooms,rows,power,2,null);assert.equal(full.step.col,6);
  rooms.push({...power,type:'door',floor:3,col:2,id:888});
  assert.equal(world.rows(rooms,world.works(current())).has(3),false);
});
test('大世界布局：搬走中间房可能触发自动合并时拒绝，任一边已关闭合并则可重排',()=>{
  const {state,current}=constructionScene(),rooms=state.rooms;
  rooms[2].type=rooms[0].type;
  const move=()=>world.move(rooms,world.rows(rooms,world.works(current())),rooms[1],3,null);
  assert.equal(move(),null);rooms[0].separate=true;assert.ok(move());
  rooms[0].separate=false;rooms[2].level=2;assert.ok(move());
});
test('大世界布局：相关楼层施工、制作、排队、事件拦截；缺电梯、未确认请求不推演',()=>{
  const {state,current,planWith,furnace}=constructionScene(),rooms=state.rooms;
  for(const change of [{builtAt:now+1},{upgradeAt:now+1},{upgradeQueuedAt:now+1},{craft:{}},{incident:{}}]){
    const original=rooms[1];rooms[1]={...original,...change};
    const rows=world.rows(rooms,world.works(current()));
    assert.equal(world.move(rooms,rows,rooms[0],2,null),null);assert.equal(world.move(rooms,rows,furnace,1,null),null);
    assert.equal(rows.has(2),true);rooms[1]=original;
  }
  assert.match(world.layout(current(),planWith({},null)).stop,/原操作/);
  state.rooms=rooms.filter(room=>room.floor!==7);
  assert.match(world.layout(current(),planWith()).stop,/格位不完整/);
});
const growthConfig={worldGrowth:true,worldStaff:true,build:true,upgrade:true,dig:true,budgetMode:'stock',
  scrapLimit:0,partsLimit:0,scrapReserve:100,partsReserve:0,steelTarget:10};
function develop(view,changes={},record={},target='auto',staff='production'){
  return world.development(model(view),{...growthConfig,...changes},record,target,staff);
}
const lifeConfig={worldLife:true,worldFamily:true,build:false,upgrade:false,dig:false,steelTarget:0};
function confirmLife(view,record,choice){
  const person=view.state.residents.find(item=>item.id===choice.id);
  assert.equal(choice.kind,'assign');assert.equal(person.roomId,choice.from);
  person.roomId=choice.room;
  const operation={kind:'assign',vaultNo:view.vaultNo,targets:[choice.id,choice.room],before:{room:choice.from,worldDuty:choice.worldDuty}};
  record.worldDuties=structuredClone(world.confirmed(model(view),record,operation));
}
test('长期发展：满员两次入住只动满属性非亲属，刷新后核对在岗、感情、待产与退回',()=>{
  const view=worldLifeView(),record={},people=view.state.residents.slice(-2);
  const next=(extra={},staff='population')=>develop(view,{...lifeConfig,...extra},record,'auto',staff).choice;
  assert.equal(next({worldLife:false}),undefined);assert.equal(next({worldFamily:false}),undefined);
  assert.equal(next({},'production'),undefined);assert.equal(next({worldStaff:false}),undefined);
  people[0].parents=[1,2];people[1].parents=[1,3];assert.equal(next(),undefined);
  people[1].parents=[];people[0].stats.str=9;assert.equal(next(),undefined);people[0].stats.str=10;
  const first=next();assert.equal(first?.worldDuty?.type,'quarters');confirmLife(view,record,first);
  const second=next();assert.equal(second.id,first.worldDuty.partner);assert.equal(second.room,first.room);
  confirmLife(view,record,second);assert.equal(next(),undefined);assert.equal(record.worldDuties.length,2);
  for(const person of people)person.romance={partnerId:person.id===first.id?second.id:first.id,progress:1};
  assert.equal(next(),undefined);assert.match(world.lifeReport(model(view),record,lifeConfig,{}),/感情就绪 1 对/);
  view.state.residents.splice(9,1);view.state.births=[{parents:people.map(person=>person.id),roomId:first.room,dueAt:now+10800000}];
  for(const person of people){person.romance=null;person.familyCooldownUntil=now+21600000;}
  syncWorldLevel(view);confirmLife(view,record,next());confirmLife(view,record,next());
  assert.equal(record.worldDuties.length,0);assert.equal(next(),undefined);
});
test('长期发展：禁止电台抢位，不动保护人员，供给不足、关停、变更避难所不继续旧配对',()=>{
  const view=worldLifeView(),record={};
  const next=()=>develop(view,lifeConfig,record,'auto','population').choice;
  view.state.rooms.push({...view.state.rooms[0],id:5000,type:'radio',floor:27,col:2,width:1});syncWorldLevel(view);
  view.state.radioRecruitmentPaused=false;assert.equal(next(),undefined);
  view.state.radioRecruitmentPaused=true;view.state.residents.at(-1).locked=true;
  assert.notEqual(next()?.worldDuty?.type,'quarters');
  view.state.rooms.pop();syncWorldLevel(view);view.state.residents.at(-1).locked=false;
  view.state.resources.water=1;assert.equal(next(),undefined);view.state.resources.water=1500;
  confirmLife(view,record,next());view.vaultNo++;assert.equal(world.duties(model(view),record).length,0);
  view.vaultNo--;view.state.residents.at(-1).locked=true;assert.notEqual(next()?.room,record.worldDuties[0].room);
});
test('长期发展：七项补齐、满员训练室、人工在训、已完成返岗和原房号变化',()=>{
  const view=worldLifeView(true),record={},trainee=view.state.residents.at(-2);
  const next=(training=true)=>develop(view,{...lifeConfig,training},record).choice;
  assert.equal(next(false),undefined);
  const first=next();assert.deepEqual([first?.id,first?.room,first?.worldDuty?.stat],[199,5001,'end']);
  confirmLife(view,record,first);trainee.training=.5;confirmLife(view,record,next());
  assert.equal(next(),undefined);trainee.stats.end=10;trainee.training=0;
  const back=next();assert.equal(back.id,199);assert.notEqual(back.room,5001);
  confirmLife(view,record,back);assert.equal(record.worldDuties.length,1);
  view.state.residents.at(-1).roomId=null;assert.equal(world.duties(model(view),record).length,0);
  trainee.roomId=5001;trainee.stats.end=9;trainee.training=.45;
  assert.notEqual(next()?.id,199);
  trainee.stats.end=10;trainee.training=0;
  assert.equal(next()?.id,199);assert.notEqual(next()?.room,5001);
});
test('训练室巡检：无记录的满项学员先转训，保留真实生产来源，七项全满后归岗',()=>{
  const view=worldLifeView(true),s=view.state,p=s.residents.at(-2),record={};
  s.rooms.push({...s.rooms.at(-1),id:5002,col:3,trainStat:'int'});syncWorldLevel(view);
  const next=()=>develop(view,{...lifeConfig,training:true},record).choice;
  p.roomId=5001;p.stats.end=10;p.stats.int=9;
  const change=next();assert.deepEqual([change?.id,change?.from,change?.room],[199,5001,5002]);
  confirmLife(view,record,change);
  assert.equal(record.worldDuties[0].origin,null);assert.equal(record.worldDuties[0].stat,'int');
  p.stats.int=10;
  const back=next();assert.equal(back.id,199);assert.equal(s.rooms.find(r=>r.id===back.room).type,'scrap');
  confirmLife(view,record,back);assert.equal(record.worldDuties.length,0);
  const original=back.room;
  Object.assign(p.stats,{end:9,int:9});
  for(const other of s.residents)if(other!==p)other.locked=true;
  const start=next();assert.equal(start.id,199);confirmLife(view,record,start);
  p.stats[start.worldDuty.stat]=10;
  const transfer=next();assert.equal(transfer.id,199);assert.notEqual(transfer.room,original);confirmLife(view,record,transfer);
  assert.equal(record.worldDuties[0].origin,original);
  p.stats[transfer.worldDuty.stat]=10;assert.equal(next().room,original);
});
test('训练室巡检：只认本项基础值，保护未满、锁定、预约、异常房间和训练开关',()=>{
  const view=worldLifeView(true),s=view.state,p=s.residents.at(-2),room=s.rooms.at(-1);
  p.roomId=room.id;p.outfitId=7999;s.items.push({id:p.outfitId,bonus:{end:3}});
  const moves=(record={},flags={},mode='production')=>develop(view,{...lifeConfig,training:true,...flags},record,'auto',mode).choice?.id===p.id;
  assert.equal(moves(),false);p.stats.end=10;assert.equal(moves(),true);
  for(const option of ['worldGrowth','worldStaff','worldLife','training'])assert.equal(moves({},{[option]:false}),false,option);
  assert.equal(moves({}, {},'off'),false);
  for(const key of ['locked','away','deadAt','romance']){
    const previous=p[key];p[key]=key==='deadAt'?now-1:key==='away'?{kind:'explore'}:key==='romance'?{partnerId:200}:true;
    assert.equal(moves(),false,key);p[key]=previous;
  }
  for(const field of ['damaged','sleeping','unpowered','upgradeQueuedAt']){
    room[field]=field==='upgradeQueuedAt'?now+1:true;assert.equal(moves(),false,field);delete room[field];
  }
  assert.equal(moves({familyReserved:[199]}),false);
  assert.equal(moves({campaign:{assignmentHolds:[{id:199}]}}),false);
  assert.equal(moves({campaign:{defenseManual:[199]}}),false);
  const old={id:p.id,room:room.id,role:'training',stat:'end',base:9,at:now-1000};
  assert.equal(moves({campaign:{roles:[old]}}),true);
  assert.equal(moves({campaign:{roles:[{...old,stat:'str'}]}}),false);
  assert.equal(moves({campaign:{roles:[{...old,purpose:'parent'}]}}),false);
  p.hp=60;assert.equal(moves(),false);p.hp=100;
  assert.equal(moves(),true);
});
test('长期发展：持续训练至10不逐级来回，撤销训练后不调岗，供给紧张时在完整一格后返回',()=>{
  const view=worldLifeView(true),record={},student=view.state.residents.at(-2);
  const next=(training=true)=>develop(view,{...lifeConfig,training},record).choice;
  student.stats.end=7;view.state.residents.at(-1).locked=true;
  const first=next();assert.equal(first.id,student.id);confirmLife(view,record,first);
  student.stats.end=8;assert.notEqual(next()?.id,student.id);
  view.state.resources.water=1;student.training=.7;assert.notEqual(next()?.id,student.id);
  student.training=0;assert.equal(next()?.id,student.id);assert.notEqual(next()?.room,5001);
  student.stats.end=10;assert.equal(next(false),undefined);assert.equal(next()?.id,student.id);
});
test('长期发展：成长报告区分满级、满属性、仓储传承和人工退休，不挑觉醒及锁定者',()=>{
  const view=worldLifeView(),person=view.state.residents.at(-1),record={};
  Object.assign(person,{xp:7203,hp:443});person.stats.cha=9;
  const text=()=>world.lifeReport(model(view),record,lifeConfig,{});
  assert.match(text(),/在世 200\/200/);assert.match(text(),/满级 3/);assert.match(text(),/#200 50级，退休 \+6/);
  assert.doesNotMatch(world.lifeReport(model(view),null,lifeConfig,{}),/退休 \+6/);
  person.awakened=true;assert.doesNotMatch(text(),/#200 50级/);person.awakened=false;
  person.locked=true;assert.doesNotMatch(text(),/#200 50级/);person.locked=false;
  view.state.legacy.points=1;assert.doesNotMatch(text(),/#200 50级/);
  person.xp=7099;assert.match(text(),/差 104 经验满级.*2 课/);
});
test('长期发展：缺项仅提示，仓容仍优先，不花建造或升级预算补训练室',()=>{
  const view=worldLifeView(),config={...lifeConfig,training:true,build:true,budgetMode:'daily',scrapLimit:400};
  const next=changes=>develop(view,{...config,...changes}).choice;
  assert.equal(next()?.type,'storage');
  Object.assign(view.state.rooms.find(room=>room.id===2004),{width:3,level:3});syncWorldLevel(view);
  assert.match(world.lifeReport(model(view),{},config,{}),/缺训练室，仅提醒：耐力/);
  assert.notEqual(next()?.type,'training');
  view.state.rooms.push({...view.state.rooms[0],type:'training',id:5001,floor:27,col:2,width:1,level:1,trainStat:'end'});
  syncWorldLevel(view);assert.notEqual(next({upgrade:true,scrapLimit:2000})?.type,'training');
});
test('训练室巡检：供给紧张或其他课满席时先返岗，不转训也不占用已满课程',()=>{
  const view=worldLifeView(true),s=view.state,p=s.residents.at(-2),settings={...lifeConfig,training:true};
  s.rooms.push({...s.rooms.at(-1),id:5002,col:3,trainStat:'int'});syncWorldLevel(view);
  p.roomId=5001;p.stats.end=10;p.stats.int=9;
  const next=()=>develop(view,settings).choice;
  s.resources.water=1;
  assert.equal(next().id,p.id);assert.equal(s.rooms.find(r=>r.id===next().room).type,'scrap');
  s.resources.water=1500;
  for(const q of s.residents.slice(20,22)){q.roomId=5002;q.stats.int=6;}
  assert.equal(next().id,p.id);assert.equal(s.rooms.find(r=>r.id===next().room).type,'scrap');
});
test('训练室巡检：满席中第7号耐力毕业先腾位，未满人员保留，下一轮按新空位补员',()=>{
  const view=worldAcademyView(),record={},student=view.state.residents[6],config={...lifeConfig,training:true};
  student.stats.end=10;
  const choice=develop(view,config,record).choice;
  assert.equal(choice.id,7);assert.equal(choice.from,5001);assert.equal(choice.room,5003);
  confirmLife(view,record,choice);
  assert.equal(develop(view,config,record).choice?.id,199);
  assert.equal(view.state.residents.filter(p=>p.roomId===5001).length,5);
});
test('长期发展：七项各六格三级按84席调度，满席跳过，已在训14人仍能补位，休眠损坏停用不扩建',()=>{
  const view=worldAcademyView(),config={...lifeConfig,training:true};
  const next=()=>develop(view,config).choice;
  const report=()=>world.lifeReport(model(view),{},config,{});
  assert.match(report(),/训练室 42 格（三级 42 格）· 已占 14\/84 席 · 当前可用 70 席/);
  assert.match(report(),/耐力 0\/12、智力 10\/12/);
  assert.equal(next()?.id,199);assert.equal(next()?.room,5003);
  const rooms=view.state.rooms.filter(room=>room.type==='training'&&room.trainStat==='int');
  rooms[0].sleeping=true;assert.equal(next()?.room,5004);
  rooms[1].damaged=true;assert.match(report(),/智力 0\/12/);
  for(const person of view.state.residents.slice(16,-2))person.locked=true;
  assert.equal(next(),undefined);
  rooms[1].damaged=false;rooms[1].upgradeQueuedAt=now+1000;assert.equal(next(),undefined);
  delete rooms[1].upgradeQueuedAt;view.state.resources.water=10;assert.equal(next(),undefined);
});
test('大世界待命：最后一席先给只剩这一门可学的居民，另一人能接上第二门',()=>{
  const view=worldLifeView(true),{state}=view,record={},config={...lifeConfig,training:true,optimize:true};
  state.rooms.push({...state.rooms.at(-1),id:5002,col:3,trainStat:'int'});
  syncWorldLevel(view);
  state.resources.scrap=model(view).caps.scrap*.7;
  state.residents[3].roomId=5001;
  state.residents[7].roomId=5002;state.residents[7].stats.int=7;
  for(const person of state.residents.slice(0,-2))person.locked=true;
  state.residents.at(-2).stats.int=9;state.residents.at(-1).stats.end=3;
  const next=()=>develop(view,config,record).choice;
  const first=next();assert.deepEqual([first?.id,first?.from,first?.room],[200,null,5001]);
  confirmLife(view,record,first);
  const second=next();assert.deepEqual([second?.id,second?.from,second?.room],[199,null,5002]);
  confirmLife(view,record,second);
  assert.equal(state.residents.filter(person=>person.roomId===null).length,0);
  for(const room of [5001,5002])assert.equal(state.residents.filter(person=>person.roomId===room).length,2);
});
test('大世界待命：没有匹配课程先补回收空岗，再抽在岗工人训练；不绕过优化开关和九成仓',()=>{
  const view=worldLifeView(true),{state}=view,config={...lifeConfig,training:true,optimize:true};
  state.resources.scrap=model(view).caps.scrap*.7;
  for(const person of state.residents.slice(-2))person.stats.end=10;
  const next=changes=>develop(view,{...config,...changes}).choice;
  assert.equal(next({optimize:false})?.worldDuty?.type,'training');
  const job=next();assert.equal(job?.from,null);
  assert.equal(state.rooms.find(room=>room.id===job.room)?.type,'scrap');
  state.resources.scrap=model(view).caps.scrap*.9;
  assert.equal(next()?.worldDuty?.type,'training');
});
test('大世界待命：有可核对的上次课程进度只续训该项，不挤入生产岗',()=>{
  const view=worldLifeView(true),resident=view.state.residents.at(-2),config={...lifeConfig,training:true,optimize:true};
  for(const person of view.state.residents)if(person!==resident)person.locked=true;
  Object.assign(resident,{trainingStat:'end',training:.4});
  const next=()=>develop(view,config);
  assert.equal(next().choice?.worldDuty?.stat,'end');
  resident.trainingStat='int';assert.notEqual(next().choice?.id,resident.id);
  resident.trainingStat='end';resident.locked=true;
  assert.ok(next().standbyReasons['锁定'].includes(resident.id));
  resident.locked=false;resident.hp=60;assert.notEqual(next().choice?.id,resident.id);
  resident.hp=100;view.state.resources.food=0;assert.notEqual(next().choice?.id,resident.id);
});
test('大世界待命：已有休眠或受损回收站不再开工，有净盈余也不为待命居民扩建',()=>{
  const view=worldLifeView(),state=view.state,config={...lifeConfig,optimize:true,build:true};
  const stations=state.rooms.filter(room=>room.type==='scrap');
  state.resources.scrap=model(view).caps.scrap*.45;
  const plan=()=>{const snapshot=model(view);return world.life(snapshot,config,{},world.works(snapshot),'production');};
  for(const station of stations)station.sleeping=true;
  assert.ok(!plan().needScrap);assert.equal(plan().recycleHold?.reason,'休眠');
  for(const station of stations){station.sleeping=false;station.damaged=true;}
  assert.ok(!plan().needScrap);assert.equal(plan().recycleHold?.reason,'受损');
  const generators=state.rooms.filter(room=>room.type==='power');
  for(const [index,station] of stations.entries()){
    station.damaged=false;
    const empty=station.width*2-state.residents.filter(person=>person.roomId===station.id).length;
    for(const person of state.residents.filter(person=>person.roomId===generators[index].id).slice(0,empty))person.roomId=station.id;
    assert.equal(state.residents.filter(person=>person.roomId===station.id).length,station.width*2);
  }
  const snapshot=model(view),result=plan();
  assert.ok(snapshot.production.power>snapshot.demand.power);
  assert.ok(snapshot.production.scrap>4*snapshot.production.parts);
  assert.equal(result.standby.available,2);
  assert.equal(result.needScrap,false);
});
test('大世界待命：锁定、家庭、任务、伤员及保供不足不列为可入训人选',()=>{
  const view=worldLifeView(true),{state}=view,config={...lifeConfig,training:true,optimize:true};
  const next=record=>develop(view,config,record);
  for(const record of [{familyReserved:[199]},{campaign:{assignmentHolds:[{id:199}]}},{campaign:{defenseManual:[199]}}]){
    const result=next(record);assert.equal(result.choice?.id,200);
    assert.deepEqual({...result.standby},{total:2,excluded:1,supplyHeld:0,available:1,trainable:1});
  }
  state.residents.at(-2).locked=true;state.residents.at(-1).hp=60;
  assert.equal(next().standby.excluded,2);
  state.residents.at(-1).hp=100;state.resources.water=1;
  assert.deepEqual({...next().standby},{total:2,excluded:1,supplyHeld:1,available:0,trainable:0});
});
test('大世界待命：200人中12人待命，8人入训、2人回收，锁定和家庭预留留在原地',()=>{
  const view=worldLifeView(true),{state}=view,config={...lifeConfig,training:true,optimize:true};
  const recycling=new Set(state.rooms.filter(room=>room.type==='scrap').map(room=>room.id));
  const waiting=[...state.residents.filter(person=>recycling.has(person.roomId)).slice(0,10),...state.residents.slice(-2)];
  const record={familyReserved:[waiting[11].id]};
  state.rooms.at(-1).width=4;syncWorldLevel(view);
  state.resources.scrap=model(view).caps.scrap*.7;
  for(const [index,person] of waiting.entries())Object.assign(person,{roomId:null,xp:0,hp:100,locked:index===10,
    stats:{...waiting[11].stats,end:index===8||index===9?10:9}});
  assert.equal(state.residents.length,200);
  const assigned=new Set();
  for(let step=0;step<10;step++){
    const {standby,choice}=develop(view,config,record);
    assert.equal(standby.total,12-step);assert.equal(standby.excluded,2);
    assert.equal(standby.trainable,Math.max(0,8-step));
    assert.equal(choice?.from,null);assert.ok(!assigned.has(choice.id));
    assert.ok(step<8?choice.room===5001:recycling.has(choice.room));
    assigned.add(choice.id);confirmLife(view,record,choice);
  }
  assert.deepEqual(state.residents.filter(person=>person.roomId===null).map(person=>person.id),[199,200]);
  assert.equal(record.worldDuties.length,8);
});
test('长期发展：历史预备家庭只补原配偶的缺项，满属性后仍按原配对分轮入住',()=>{
  const view=worldAcademyView(),record={parentPreparation:{version:1,pairs:[{a:199,b:200,target:10,at:now-60000}]}};
  const student=view.state.residents.at(-2),other=view.state.residents[17];
  student.stats.end=10;other.roomId=null;other.stats={...view.state.residents.at(-1).stats};
  const next=()=>develop(view,{...lifeConfig,training:true},record,'auto','population').choice;
  assert.equal(next()?.id,199);assert.equal(next()?.worldDuty.stat,'int');
  confirmLife(view,record,next());student.stats.int=10;confirmLife(view,record,next());
  const first=next();assert.equal(first?.worldDuty.type,'quarters');
  assert.deepEqual([first.id,first.worldDuty.partner].sort(),[199,200]);
  confirmLife(view,record,first);assert.equal(next()?.id,first.worldDuty.partner);
  view.state.residents.find(person=>person.id===first.worldDuty.partner).locked=true;assert.notEqual(next()?.id,other.id);
});
test('大世界练级：净水有盈余但不足两成时可同类调岗，不减产、不抽走供给工去训练',()=>{
  const view=worldLifeView(),{state}=view,policy={...lifeConfig,worldClaims:true,optimize:true,training:true};
  const water=new Set(state.rooms.filter(room=>room.type==='water').map(room=>room.id));
  const workers=state.residents.filter(person=>water.has(person.roomId));
  for(const person of workers.slice(13))Object.assign(person,{roomId:null,locked:true});
  const plan=changes=>{
    const snapshot=model(view);
    return world.life(snapshot,{...policy,...changes},{},world.works(snapshot,true),'production');
  };
  const before=model(view),life=plan();
  assert.ok(before.production.water>200&&before.production.water<240);
  assert.equal(life.available.length,0);assert.equal(life.train,undefined);
  assert.match(life.level?.reason??'',/集中同类同级生产岗位.*多 18 经验/);
  for(const change of [{optimize:false},{worldClaims:false}])assert.equal(plan(change).level,undefined);
  state.resources.water=399;assert.equal(plan().level,undefined);state.resources.water=1500;
  const destination=state.rooms.find(room=>room.id===life.level.room);
  assert.equal(destination.type,'power');
  confirmLife(view,{},life.level);
  for(const [key,rate] of Object.entries(model(view).production))assert.ok(Math.abs(rate-before.production[key])<1e-8);
  for(const person of workers.slice(10,13))person.roomId=null;
  assert.ok(model(view).production.water<200);assert.equal(plan().level,undefined);
});
test('长期发展：200人食物时产在200至240之间，先补餐厅余量再恢复训练，不削减其他供给',()=>{
  const view=worldLifeView(true),config={...lifeConfig,training:true},record={};
  const dining=new Set(view.state.rooms.filter(room=>room.type==='diner').map(room=>room.id));
  const workers=view.state.residents.filter(person=>dining.has(person.roomId));
  for(const [index,person] of workers.entries()){
    if(index>=10)person.roomId=null;
    else person.stats.agi=index===0?10:9;
  }
  const before=model(view);assert.ok(before.production.food>200&&before.production.food<240);
  const step=develop(view,config,record).choice;
  assert.equal(step?.kind,'assign');assert.ok(dining.has(step.room));assert.match(step.reason,/恢复食物 20% 余量/);
  confirmLife(view,record,step);
  const after=model(view);assert.ok(after.production.food>=240);
  for(const key of ['water','power','scrap'])assert.equal(after.production[key],before.production[key]);
  assert.equal(develop(view,config,record).choice?.worldDuty?.stat,'end');
});
test('长期发展：199人余量虽够但不能支持下一人，先补餐厅再入住，满员不为第201人扩产',()=>{
  const view=worldLifeView(),state=view.state,record={};
  const dining=new Set(state.rooms.filter(room=>room.type==='diner').map(room=>room.id));
  const workers=state.residents.filter(person=>dining.has(person.roomId));
  for(const [index,person] of workers.entries()){
    if(index>=10)person.roomId=null;
    else person.stats.agi=index<3?10:9;
  }
  workers[0].happiness=92;
  const removed=state.residents.splice(18,1)[0];syncWorldLevel(view);
  const before=model(view);assert.ok(before.production.food>=199*1.2&&before.production.food<240);
  const next=()=>develop(view,lifeConfig,record,'auto','population').choice;
  const step=next();assert.ok(dining.has(step?.room));confirmLife(view,record,step);
  assert.equal(next()?.worldDuty?.type,'quarters');
  state.residents.push(removed);syncWorldLevel(view);const snapshot=model(view);
  assert.equal(world.life(snapshot,lifeConfig,record,world.works(snapshot),'population').demand.food,200);
});
test('长期发展：蓄电不足一天才升现有阵列，额度不足或关闭长期发展不升级',()=>{
  const view=worldAcademyView(),state=view.state;
  for(const room of state.rooms.filter(room=>room.type==='power'))room.level=1;
  state.rooms[0].type='water';state.rooms[4].type='water';
  for(const person of state.residents)person.stats.str=10;
  state.rooms.push({...state.rooms[0],id:8001,type:'battery_bank',floor:27,col:2,width:1,level:1});
  state.rooms.find(room=>room.id===2004).level=3;
  syncWorldLevel(view);
  const next=changes=>develop(view,{...lifeConfig,upgrade:true,budgetMode:'daily',scrapLimit:1250,...changes},{},null).choice;
  assert.ok(model(view).caps.power<model(view).demand.power*24);
  assert.equal(next()?.type,'battery_bank');assert.equal(next().cost.scrap,1250);
  assert.notEqual(next({worldLife:false})?.type,'battery_bank');assert.notEqual(next({scrapLimit:1249})?.type,'battery_bank');
  for(const room of state.rooms.filter(room=>room.type==='power'))room.level=3;
  syncWorldLevel(view);assert.notEqual(next()?.type,'battery_bank');
});
test('长期发展：回收接近满仓不增员，低库存时动用待命人员，施工占满也可调岗',()=>{
  const view=worldLifeView(),config={...lifeConfig,optimize:true},state=view.state;
  const plan=()=>{const snapshot=model(view);return world.life(snapshot,config,{},world.works(snapshot),'production');};
  state.resources.scrap=model(view).caps.scrap;assert.equal(plan().fill,undefined);
  state.resources.scrap=4000;assert.equal(plan().fill?.from,null);
  for(const room of state.rooms.filter(room=>room.type==='quarters').slice(0,3))room.upgradeAt=now+600000;
  const choice=develop(view,config).choice;
  assert.equal(choice?.kind,'assign');assert.equal(state.rooms.find(room=>room.id===choice.room).type,'scrap');
});
test('长期发展：废料补库速度不足时不再抽回收员，先补回收岗，库存恢复才重开培养',()=>{
  const view=worldLifeView(true),state=view.state,config={...lifeConfig,training:true,optimize:true};
  const recycling=new Set(state.rooms.filter(room=>room.type==='scrap').map(room=>room.id));
  const workers=state.residents.filter(person=>recycling.has(person.roomId));
  for(const person of workers)if(person.roomId!==4)person.roomId=null;
  const plan=()=>{const snapshot=model(view);return world.life(snapshot,config,{},world.works(snapshot),'production');};
  state.resources.scrap=1500;const low=plan();assert.ok(low.lowScrap);
  assert.ok(low.free.some(entry=>entry.source?.type==='scrap'));
  assert.ok(!low.available.some(entry=>entry.source?.type==='scrap'));
  assert.ok(recycling.has(develop(view,config).choice?.room));
  state.resources.scrap=model(view).caps.scrap*.7;const ready=plan();
  assert.equal(ready.lowScrap,false);assert.ok(ready.available.some(entry=>entry.source?.type==='scrap'));
  assert.equal(develop(view,config).choice?.worldDuty?.stat,'end');
});
test('长期发展：200人连续入训逐次复核，不挤走手动学员，不掏空任何供给房，不超84席',()=>{
  const view=worldAcademyView(),state=view.state,record={},config={...lifeConfig,training:true};
  const manual=state.residents.slice(2,16).map(person=>person.roomId);
  const training=state.rooms.filter(room=>room.type==='training');
  const attached=new Set(training.map(room=>room.id));
  let admitted=0;
  for(;admitted<85;admitted++){
    const snapshot=model(view),works=world.works(snapshot);
    const plan=world.life(snapshot,config,record,works,'production');
    for(const [resource,need] of Object.entries(plan.demand))assert.ok(snapshot.production[resource]>=need*1.2);
    if(!plan.train)break;
    assert.ok(attached.has(plan.train.room));
    assert.ok(!record.worldDuties?.some(duty=>duty.id===plan.train.id));
    confirmLife(view,record,plan.train);
  }
  assert.ok(admitted>14&&admitted<=70);assert.equal(record.worldDuties.length,admitted);
  assert.deepEqual(state.residents.slice(2,16).map(person=>person.roomId),manual);
  const works=world.works(model(view));
  for(const room of training)assert.ok((works.occupied.get(room.id)||0)<=room.width*2);
  for(const room of state.rooms.filter(room=>['water','power','diner','scrap'].includes(room.type)))assert.ok(works.working(room));
});
test('长期发展：7/30天逐批库存不超仓容，不预支投料或未来工程，极寒和原单中断预测',()=>{
  const view=worldLifeView(),snapshot=model(view),before=structuredClone(view);
  const projection=forecast(snapshot,{partsReserve:100},null,{outlook:true});
  assert.deepEqual(Array.from(projection.outlook,row=>row.days),[7,30]);
  for(const {stock} of projection.outlook)for(const key of ['food','water','power','scrap','parts']){
    assert.ok(stock[key]>=0&&stock[key]<=snapshot.caps[key]+1e-6,key);
  }
  assert.deepEqual(before,view);
  assert.match(world.outlook(snapshot,lifeConfig,{}),/基础：.*大门[\s\S]*垃圾分拣站[\s\S]*T2[\s\S]*T3 \/ T4[\s\S]*第 30 天预计库存/);
  assert.doesNotMatch(world.outlook(snapshot,lifeConfig,null),/第 7 天/);
  view.env.disaster={type:'deep_freeze',prepEndsAt:now+8*86400000,peakEndsAt:now+9*86400000};
  const limited=world.outlook(model(view),lifeConfig,{});assert.match(limited,/第 7 天.*\n.*极寒/);assert.doesNotMatch(limited,/第 30 天/);
});
test('极寒远期预测：持续发展只在全程储电有余、灾期明确且可收取时评估工程',()=>{
  const view=worldGrowthView(),policy={worldClaims:true,growthMode:'rush',worldPriority:'drone_bay'};
  const h=3600000,freeze=view.env.disaster={type:'deep_freeze',prepEndsAt:now+25*h,peakEndsAt:now+31*h};
  view.state.resources.power=10000;
  const before=structuredClone(view),covered=develop(view,policy);
  assert.equal(covered.choice?.type,'drone_bay',world.growthText(covered));
  assert.match(world.growthText(covered),/极寒.*储电/);
  assert.deepEqual(view,before);
  assert.equal(develop(view,{...policy,worldClaims:false}).choice,undefined);
  for(const [start,end] of [[24,30],[26,26],[36,76],[26,NaN]]){
    Object.assign(freeze,{prepEndsAt:now+start*h,peakEndsAt:now+end*h});
    assert.equal(develop(view,policy).choice,undefined,String(start));
  }
  Object.assign(freeze,before.env.disaster);
  view.state.resources.power=Math.ceil(model(view).demand.power*4);
  const low=develop(view,{worldClaims:true,growthMode:'rush'});assert.equal(low.choice,undefined);assert.match(low.reason,/极寒/);
});
test('大世界持续发展：200 人首港紧邻仓库，授权与受限领取分开，工业零件未攒够也可做纯废料工程',()=>{
  const view=worldGrowthView(),before=structuredClone(view),snapshot=model(view);
  assert.match(develop(view,{worldGrowth:false,worldClaims:true}).reason,/未开启/);
  assert.match(develop(view,{},null).reason,/原操作/);
  const result=develop(view),{choice}=result;
  assert.match(world.growthText(result),/20 级.*925\/930 分.*差 5/);
  assert.equal(choice?.type,'drone_bay',world.growthText(result));
  assert.deepEqual([choice.kind,choice.floor,choice.col,choice.cost.scrap,choice.points],['build',25,6,1000,1]);
  assert.equal(construction.allow(choice,snapshot,growthConfig,{},null,now),'');
  assert.deepEqual(view,before);
  view.state.lastSettledAt=now+1;assert.match(develop(view).reason,/结算时间/);
});
test('大世界持续发展：指定首格保护本金，科技、人手或日额不足时不改买其他建筑',()=>{
  const view=worldGrowthView(),priority={worldPriority:'drone_bay'};
  view.env.unlockedTechs=[];
  const blocked=develop(view,priority);
  assert.equal(blocked.choice,undefined);assert.match(blocked.reason,/tech_drone_network/);
  view.env.unlockedTechs=['tech_drone_network'];
  assert.equal(develop(view,{...priority,worldStaff:false}).choice,undefined);
  assert.equal(develop(view,priority,{},'auto','off').choice,undefined);
  assert.equal(develop(view,{...priority,budgetMode:'daily',scrapLimit:999}).choice,undefined);
  assert.equal(develop(view,{...priority,budgetMode:'daily',scrapLimit:1000}).choice.type,'drone_bay');
  view.state.resources.scrap=4675;
  assert.equal(develop(view,priority).choice,undefined);
});
test('大世界持续发展：仓库合并列、停产升级、建筑工人和完工后动态追级',()=>{
  const view=worldGrowthView(),{state}=view,buildOnly={worldStaff:false,upgrade:false,dig:false,budgetMode:'daily',scrapLimit:100};
  state.builderHired=true;
  const first=develop(view,buildOnly);
  assert.equal(first.slots,4);
  assert.deepEqual([first.choice.type,first.choice.col,first.choice.cost.scrap,first.choice.hours],['storage',6,96,.8/6]);
  const upgradeOnly={build:false,dig:false,worldStaff:false};
  const upgrade=develop(view,upgradeOnly).choice;
  assert.deepEqual([upgrade.kind,upgrade.id,upgrade.level,upgrade.cost.scrap,upgrade.hours],['upgrade',2004,2,200,.8]);
  assert.equal(develop(view,{build:false,upgrade:false},{},20).choice,undefined);
  state.rooms.push({...state.rooms[0],id:4000,type:'storage',floor:27,col:2,width:5,level:1,builtAt:now+1000});
  const digging={build:false,upgrade:false};
  assert.match(develop(view,digging).reason,/在途/);
  state.rooms.at(-1).builtAt=now;
  assert.match(develop(view,digging).reason,/等级分/);
  const next=develop(syncWorldLevel(view),digging);
  assert.equal(next.target,22);assert.equal(next.choice.kind,'dig');assert.equal(next.choice.points,3);
  assert.equal(develop(view,{...digging,budgetMode:'daily'}).choice,undefined);
  assert.equal(develop(view,{...digging,scrapReserve:30000}).choice,undefined);
});
test('冶炼炉不开工时按格记录首个原因，停机和在建不算运行',()=>{
  const m=model(worldGrowthView()),base=m.state.rooms[0];
  const extras=[{upgradeQueuedAt:now-1000,unpowered:true},{damaged:true},{sleeping:true},{unpowered:true},{},{builtAt:now+1000}];
  m.state.rooms.push(...extras.map((fields,i)=>({...base,type:'smelter',id:9000+i,width:2,level:1,builtAt:now-1000,
    upgradeAt:null,upgradeQueuedAt:null,incident:null,craft:null,damaged:false,unpowered:false,sleeping:false,...fields})));
  const row=world.summary(m).facilities.smelter;
  assert.deepEqual({...row.inactive},{queued:2,damaged:2,sleeping:2,unpowered:2,unstaffed:2});
  assert.equal(row.building,2);
  assert.equal(row.levels.reduce((sum,n)=>sum+n,0),row.operating+10);
});
test('排队升级逐笔预留，余位可开独立工程，费用异常和额度不足不放行',()=>{
  const view=worldGrowthView(),room=view.state.rooms.find(r=>r.id===2004);
  room.upgradeQueuedAt=now-600000;
  const policy={worldPriority:'drone_bay',budgetMode:'daily',scrapLimit:1200};
  const after=develop(view,policy);
  assert.equal(after.queue.scrap,200);assert.equal(after.available.scrap,1000);
  assert.equal(after.choice?.type,'drone_bay',world.growthText(after));
  assert.equal(develop(view,{...policy,scrapLimit:1199}).choice,undefined);
  const allow=limit=>construction.allow(after.choice,model(view),{...growthConfig,...policy,scrapLimit:limit},{},null,now);
  assert.equal(allow(1200),'');
  assert.match(allow(1199),/排队/);
  room.upgradeAt=now+5000;
  assert.match(allow(1200),/排队/);
  assert.match(develop(view).reason,/排队/);
  room.upgradeAt=null;room.upgradeQueuedAt=now+1;
  assert.match(develop(view).reason,/排队/);
  room.upgradeQueuedAt=now-600000;room.level=3;
  assert.match(develop(syncWorldLevel(view)).reason,/排队/);
});
test('大世界持续发展：等待排队和满施工位，不重复造港，完工后单人补岗才增加施工位',()=>{
  const view=worldGrowthView(),{state}=view,port={...state.rooms[0],id:4000,type:'drone_bay',floor:25,col:6,width:1,level:1,builtAt:now+600000};
  state.rooms.push(port);
  assert.notEqual(develop(view).choice?.type,'drone_bay');
  state.rooms[0].upgradeQueuedAt=now;
  assert.match(develop(view).reason,/排队/);delete state.rooms[0].upgradeQueuedAt;
  for(const room of state.rooms.slice(0,2))room.upgradeAt=now+3600000;
  assert.match(develop(view).reason,/施工位已满/);
  for(const room of state.rooms.slice(0,2))room.upgradeAt=null;
  port.builtAt=now;syncWorldLevel(view);
  const after=develop(view);
  assert.equal(after.slots,3);
  assert.deepEqual([after.choice.kind,after.choice.id,after.choice.room],['assign',200,4000]);
  state.residents.at(-1).roomId=4000;state.builderHired=true;
  assert.equal(develop(view).slots,5);
});
test('大世界持续发展：不抽走唯一回收员或锁定、配对、出征、低血、保留居民',()=>{
  const view=worldGrowthView(),{state}=view,policy={build:false,upgrade:false,dig:false};
  state.rooms.push({...state.rooms[0],id:4000,type:'drone_bay',floor:25,col:6,width:1,level:1});
  syncWorldLevel(view);
  for(const person of state.residents)person.locked=true;
  const person=state.residents.at(-1);
  assert.equal(develop(view,policy).choice,undefined);
  person.locked=false;person.hp=10;
  assert.equal(develop(view,policy).choice,undefined);
  person.hp=100;
  for(const record of [{pair:{a:200,b:2}},{familyReserved:[200]},{campaign:{roles:[{id:200}]}},{caravan:{pending:{}}}])
    assert.equal(develop(view,policy,record).choice,undefined);
  state.explorers.push({residentId:200});assert.equal(develop(view,policy).choice,undefined);state.explorers=[];
  person.roomId=40;
  for(const other of state.residents)if(other!==person&&other.roomId===40)other.roomId=null;
  assert.equal(develop(view,policy).choice,undefined);
  state.residents[39].roomId=40;
  assert.equal(develop(view,policy).choice?.id,200);
});
test('大世界持续发展：13 种首格按各自科技和报价，改装台靠工坊，普通表不扩权',()=>{
  const prices={freight_hub:550,battery_bank:500,smelter:700,cooling_tower:650,hydroponics:750,air_scrubber:800,
    radar_station:650,fusion_reactor:1100,munitions_plant:950,mod_bench:900,drone_bay:1000,surface_turret:950,awakening_pod:1500};
  for(const [type,price] of Object.entries(prices)){
    const view=worldGrowthView(),{state}=view;
    view.env.unlockedTechs.push('tech_deep_radar','tech_fusion_core','tech_munitions','tech_mod_bench','tech_surface_defense','tech_awakening_lab');
    if(type==='smelter'){
      state.rooms=state.rooms.filter(room=>room.type!=='smelter');
      for(const person of state.residents.slice(0,2))person.roomId=null;
    }
    if(type==='mod_bench')state.rooms.push({...state.rooms[0],id:4001,type:'tailor',floor:27,col:2,width:1,level:1});
    const before=structuredClone(syncWorldLevel(view)),result=develop(view,{worldPriority:type});
    assert.equal(result.choice?.type,type,world.growthText(result));
    assert.deepEqual([result.choice.kind,result.choice.cost.scrap,result.choice.cost.parts],['build',price,0]);
    if(type==='mod_bench')assert.deepEqual([result.choice.floor,result.choice.col],[27,3]);
    if(type==='fusion_reactor')assert.notEqual(result.choice.floor,26);
    assert.equal(world.legacy[type],undefined);assert.deepEqual(view,before);
  }
});
test('大世界持续发展：过热先加同层冷却，灾变先建净化，极寒、事件和冻结不花费',()=>{
  const view=worldGrowthView(),{state}=view,policy={worldPriority:'drone_bay'};
  const furnace=state.rooms.find(room=>room.id===2001);furnace.width=4;
  const cooling=develop(syncWorldLevel(view),policy).choice;
  assert.deepEqual([cooling.type,cooling.floor,cooling.col],['cooling_tower',26,6]);
  furnace.width=2;syncWorldLevel(view);
  view.env.disaster={type:'radiation_storm',prepEndsAt:now-1,peakEndsAt:now+7200000};
  assert.equal(develop(view,policy).choice.type,'air_scrubber');
  view.env.disaster.type='deep_freeze';assert.match(develop(view,policy).reason,/极寒/);
  delete view.env.disaster;state.rooms[0].incident={kind:'fire'};assert.match(develop(view).reason,/事件/);
  state.rooms[0].incident=null;view.switches.frozen=true;assert.match(develop(view).reason,/维护/);
});
test('大世界首层大门：第0列大门和第1列电梯不占生产格，既有工程恢复',()=>{
  const view=worldGrowthView(),s=view.state,original=develop(view).choice;
  const gate={...s.rooms[0],type:'door',id:4010,floor:1,col:0,width:1,level:1};
  s.rooms.push(gate);
  const before=structuredClone(view),works=world.works(model(view));
  assert.equal(works.layout,true,JSON.stringify(works.layoutCheck));
  assert.equal(works.layoutCheck,undefined);
  assert.ok(works.floors.get(1).includes(gate));
  assert.equal(works.sites.some(site=>site.floor===1),false);
  assert.equal(world.rows(s.rooms,works).has(1),false);
  assert.equal(original.kind,'build');
  assert.deepEqual(develop(view).choice,original);
  assert.deepEqual(view,before);
  const diner=s.rooms.find(r=>r.id===2);
  diner.width=2;
  assert.equal(world.works(model(view)).sites.find(site=>site.floor===1)?.col,7);
});
test('大世界首层大门：真实布局样本的1号门位于电梯左侧',()=>{
  const fixture=JSON.parse(readFileSync(new URL('./arkengine-shelter-family-power.fixture.json',import.meta.url),'utf8'));
  const snapshot=model(fixture.view),works=world.works(snapshot);
  assert.deepEqual(works.floors.get(1).find(r=>r.id===1)?.type,'door');
  assert.equal(works.layout,true,JSON.stringify(works.layoutCheck));
});
test('大世界首层大门：门错层、错列、过宽、重复或普通房占第0列，仍禁止施工',()=>{
  for(const extra of [{floor:2},{col:1},{col:2},{width:2},{type:'storage'},{}]){
    const view=worldGrowthView(),s=view.state;
    const gate={...s.rooms[0],type:'door',id:4010,floor:1,col:0,width:1,level:1,...extra};
    s.rooms.push(gate);
    if(!Object.keys(extra).length)s.rooms.push({...gate,id:4011});
    const result=develop(syncWorldLevel(view)),issue=result.layoutCheck?.issues[0];
    assert.equal(result.choice,undefined);
    assert.match(result.reason,/暂停施工/);
    assert.deepEqual([issue.floor,issue.col,issue.type,issue.width],[gate.floor,gate.col,gate.type,gate.width]);
  }
});
function partialPowerView(){
  const view=worldGrowthView(),{state}=view;
  const generators=new Set(state.rooms.filter(r=>r.type==='power').map(r=>r.id));
  for(const person of state.residents)if(generators.has(person.roomId))person.roomId=null;
  state.resources.power=20;
  return view;
}
test('大世界局部布局：异常层不补岗，其他楼层可补电，面板标出房号与原因',()=>{
  for(const [change,reason] of [
    [r=>r.col=3,/断档/],[r=>r.col=6,/越界/],[r=>r.id=0,/房号/],
    [(_,s)=>s.rooms=s.rooms.filter(r=>r.id!==3001),/缺少电梯/],
    [(_,s)=>s.rooms.find(r=>r.id===3001).col=2,/电梯/],
    [(_,s)=>s.rooms.find(r=>r.id===2).col=4,/重叠/]
  ]){
    const view=partialPowerView(),s=view.state;
    change(s.rooms.find(r=>r.id===1),s);
    const original=structuredClone(view),result=develop(view),text=world.growthText(result);
    assert.equal(result.choice?.kind,'assign',text);
    const dest=s.rooms.find(r=>r.id===result.choice.room);
    assert.equal(dest.type,'power');assert.notEqual(dest.floor,1);
    assert.match(text,/1 层/);assert.match(text,reason);
    assert.equal(world.works(model(view)).layout,false);
    assert.equal(world.works(model(view)).sites.length,0);
    assert.deepEqual(view,original);
  }
});
test('大世界局部布局：200人无闲人，电力每小时缺约2.5时从其他正常层调人保供',()=>{
  for(const worldLife of [false,true]){
    const view=worldGrowthView(),s=view.state;
    s.residents.at(-1).roomId=4;
    s.rooms.find(r=>r.id===2004).col=6;
    const power=s.rooms.filter(r=>r.type==='power');
    for(const room of power)room.level=1;
    const workers=s.residents.filter(p=>power.some(r=>r.id===p.roomId));
    workers.forEach((p,i)=>p.stats.str=i<14?1:0);
    workers.at(-1).happiness=88;
    syncWorldLevel(view);
    const before=model(view),result=develop(view,{worldLife,optimize:true}),job=result.choice;
    assert.equal((before.demand.power-before.production.power).toFixed(1),'2.5');
    assert.equal(job?.kind,'assign',world.growthText(result));
    assert.ok(job.from>0);
    assert.ok(s.rooms.filter(r=>[job.from,job.room].includes(r.id)).every(r=>r.floor!==25));
    assert.equal(s.rooms.find(r=>r.id===job.room).type,'power');
    s.residents.find(p=>p.id===job.id).roomId=job.room;
    const after=model(view);
    for(const key of ['power','food','water'])assert.ok(after.production[key]>=after.demand[key],key);
  }
});
test('大世界局部布局：明细最多八条，第九个异常楼层也不能用',()=>{
  const view=partialPowerView(),s=view.state;
  for(const r of s.rooms)if(r.type==='elevator'&&r.floor<=17&&r.floor%2)r.width=2;
  const result=develop(view);
  assert.equal(result.layoutCheck.count,9);
  assert.equal(result.layoutCheck.issues.length,8);
  assert.match(world.growthText(result),/另有 1 项/);
  assert.equal(s.rooms.find(r=>r.id===result.choice.room).floor,19);
});
test('大世界局部布局：隔离多处异常，停开工和下挖，复原后照原预算开工',()=>{
  const view=worldGrowthView(),s=view.state,store=s.rooms.find(r=>r.id===2004),lift=s.rooms.find(r=>r.id===3027);
  store.col=6;lift.id=-1;
  const result=develop(view),text=world.growthText(result);
  assert.equal(result.choice,undefined);assert.match(text,/25 层.*#2004.*断档/);
  assert.match(text,/27 层.*#-1.*房号/);assert.match(result.reason,/暂停施工/);
  assert.equal(result.layoutCheck.count,2);
  store.col=5;lift.id=3027;
  const restored=develop(view);
  assert.equal(restored.layoutCheck,undefined);assert.equal(restored.choice.kind,'build');
  assert.equal(restored.choice.floor,25);assert.equal(restored.choice.col,6);
});
test('大世界局部布局：授权、原单、居民重号、层数异常和锁定仍拦截补岗',()=>{
  for(const kind of ['staff','growth','pending','swap','duplicate','floor','locked','source']){
    const view=partialPowerView(),s=view.state;
    s.rooms.find(r=>r.id===2004).col=6;
    if(kind==='duplicate')s.residents[1].id=s.residents[0].id;
    if(kind==='floor')s.rooms.find(r=>r.id===2001).floor=undefined;
    if(kind==='locked'||kind==='source')for(const p of s.residents)p.locked=true;
    if(kind==='source'){
      const origin=s.rooms.find(r=>r.type==='scrap');
      s.rooms.find(r=>r.floor===origin.floor&&r.type==='elevator').col=0;
      s.residents.find(p=>p.roomId===origin.id).locked=false;
    }
    const result=develop(view,{worldStaff:kind!=='staff',worldGrowth:kind!=='growth'},
      kind==='pending'?null:kind==='swap'?{worldSwap:{step:1}}:{});
    assert.equal(result.choice,undefined,kind);
    if(kind==='duplicate')assert.match(result.reason,/居民.*重复/);
    if(kind==='swap')assert.ok(result.cancelWorldSwap);
  }
});
test('大世界持续发展：缺电时可逐人补岗，不用未完成的供给支撑新工程',()=>{
  const view=worldGrowthView(),{state}=view;
  for(const person of state.residents)if(state.rooms.some(room=>room.id===person.roomId&&room.type==='power'))person.roomId=null;
  state.resources.power=20;
  for(let step=0;step<2;step++){
    const {choice}=develop(view);
    assert.equal(choice.kind,'assign');assert.equal(state.rooms.find(room=>room.id===choice.room).type,'power');
    state.residents.find(person=>person.id===choice.id).roomId=choice.room;
  }
  assert.equal(develop(view,{worldStaff:false}).choice,undefined);
  const small=campaignView(),power=small.state.rooms[0];
  power.level=1;small.state.residents[0].stats.str=7;
  small.state.rooms.push({...power,id:99,type:'diner',floor:3,width:6,level:3,builtAt:now+600000});
  assert.equal(develop(syncWorldLevel(small),{worldStaff:false,steelTarget:0}).choice,undefined);
});
test('大世界持续发展：已满岗的餐厅仍缺粮才加一格，单一净水站升级必须撑过停产期',()=>{
  const view=campaignView(),{state}=view;
  state.rooms[1].level=1;
  for(const person of [state.residents[1],state.residents[4]]){
    person.roomId=2;person.stats.agi=0;person.happiness=0;
  }
  const result=develop(syncWorldLevel(view),{steelTarget:0,upgrade:false});
  assert.equal(result.choice?.type,'diner',world.growthText(result));assert.equal(result.choice.cost.scrap,120);
  const water=campaignView(),options={steelTarget:0,build:false,dig:false};
  water.state.resources.parts=20;water.state.rooms[2].level=2;syncWorldLevel(water);
  assert.equal(develop(water,options).choice.type,'water');
  water.state.resources.water=20;assert.equal(develop(water,options).choice,undefined);
});
test('大世界持续发展：首日有硬缺口才给在产炉再补一人，余下回收员必须实际在家',()=>{
  const view=worldGrowthView(),{state}=view;
  state.residents[1].roomId=null;
  const choice=develop(view).choice;
  assert.deepEqual([choice.kind,choice.id,choice.room],['assign',2,2001]);
  assert.notEqual(develop(view,{steelTarget:0}).choice.kind,'assign');
  for(const person of state.residents)person.locked=true;
  const worker=state.residents.at(-1);worker.locked=false;worker.roomId=40;
  for(const person of state.residents)if(person.roomId===40&&person!==worker)person.away={};
  assert.equal(develop(view,{build:false,upgrade:false,dig:false}).choice,undefined);
  state.residents[39].away=null;
  assert.equal(develop(view,{build:false,upgrade:false,dig:false}).choice.id,200);
});
for(const [type,resource,cost] of [['fusion_reactor','power',1320],['hydroponics','food',900]]){
  test(`大世界扩建：${type} 满岗且普通房一格补不齐才扩建，按已有格数报价`,()=>{
    const view=worldExpansionView(type),{state}=view,config={...lifeConfig,build:true,upgrade:true};
    const next=changes=>develop(syncWorldLevel(view),{...config,...changes},{},null).choice;
    const before=model(view),original=structuredClone(view);
    assert.ok(before.production[resource]>=before.demand[resource]&&before.production[resource]<before.demand[resource]*1.2);
    const choice=next();
    assert.deepEqual([choice?.kind,choice?.type,choice?.cost.scrap,choice?.floor],['build',type,cost,25]);
    assert.deepEqual(view,original);
    for(const change of [{worldLife:false},{worldStaff:false},{build:false},{worldGrowth:false},{budgetMode:'daily',scrapLimit:cost-1}])
      assert.notEqual(next(change)?.type,type);
    const unit=state.rooms.find(room=>room.id===6001);
    for(const flag of ['damaged','sleeping','unpowered']){
      unit[flag]=true;assert.notEqual(next()?.type,type);delete unit[flag];
    }
    unit.builtAt=now+600000;assert.notEqual(next()?.type,type);unit.builtAt=now;
    const worker=state.residents.find(person=>person.roomId===unit.id);
    worker.roomId=null;
    const fill=next();assert.equal(fill?.kind,'assign');assert.equal(fill.room,unit.id);
    worker.roomId=unit.id;
    for(const person of state.residents)person.locked=true;
    assert.notEqual(next()?.type,type);
  });
}
test('大世界扩建：原岗有人外出不算满班，施工中为新设施留唯一人手，有替补或取消授权则释放',()=>{
  const view=worldExpansionView(),{state}=view;
  const step=changes=>develop(syncWorldLevel(view),{...lifeConfig,build:true,...changes},{},null);
  const worker=state.residents.find(person=>person.roomId===6001);
  worker.away={};assert.notEqual(step().choice?.type,'fusion_reactor');worker.away=null;
  assert.equal(step().choice?.type,'fusion_reactor');
  state.rooms.push({...state.rooms[0],id:6003,type:'fusion_reactor',level:1,width:1,floor:25,col:6,builtAt:now+600000});
  for(const person of state.residents)person.locked=person.id!==199;
  assert.deepEqual(Array.from(step().keepHome),[199]);
  for(const change of [{worldLife:false},{worldStaff:false},{build:false}])assert.equal(step(change).keepHome,undefined);
  state.residents.at(-1).locked=false;assert.equal(step().keepHome,undefined);
});
test('大世界扩建：核聚变须有科技和散热空间，普通发电够用则选择低价项目，达标即停',()=>{
  const view=worldExpansionView(),{state}=view,config={...lifeConfig,build:true};
  const next=()=>develop(syncWorldLevel(view),config,{},null).choice;
  view.env.unlockedTechs=[];assert.equal(next()?.type,'power');view.env.unlockedTechs=['tech_fusion_core'];
  const store=state.rooms.find(room=>room.id===2004),tower=state.rooms.find(room=>room.id===6002);
  store.width=3;tower.width=5;assert.equal(next()?.type,'power');store.width=1;tower.width=1;
  const staff=state.residents.filter(person=>person.roomId===1);
  for(const person of staff)person.stats.str=10;
  assert.equal(next()?.type,'power');
  for(const person of staff)Object.assign(person,{xp:7203,hp:443});
  assert.ok(!['fusion_reactor','power'].includes(next()?.type));
});
test('大世界扩建：冶炼炉只为真实首日缺口扩产，空岗、受损或已够用不再建',()=>{
  const view=worldLifeView(),{state}=view,furnace=state.rooms.find(room=>room.id===2001);
  view.env.unlockedTechs=[];furnace.width=1;
  for(const person of state.residents.slice(0,2)){
    person.stats.str=0;Object.assign(person,{outfitId:null,xp:0,hp:100,happiness:100});
  }
  state.rooms.push({...furnace,id:6001,type:'freight_hub',floor:27,col:2},{...furnace,id:6002,type:'air_scrubber',floor:27,col:3});
  state.residents.at(-2).roomId=6002;
  const next=changes=>develop(syncWorldLevel(view),{...lifeConfig,build:true,steelTarget:10,...changes},{},null).choice;
  const choice=next();assert.equal(choice?.type,'smelter');assert.equal(choice.cost.scrap,840);
  assert.notEqual(next({steelTarget:0})?.type,'smelter');
  furnace.damaged=true;assert.notEqual(next()?.type,'smelter');furnace.damaged=false;
  state.residents[1].roomId=null;assert.equal(next()?.room,furnace.id);state.residents[1].roomId=furnace.id;
  state.resources.parts=120;assert.notEqual(next()?.type,'smelter');
});
test('大世界扩建：只在阵列容量不足一天时追加，已有阵列可升级则先升',()=>{
  const view=worldAcademyView(),{state}=view;
  state.resources.parts=0;
  for(const room of state.rooms.filter(room=>room.type==='power'))room.level=1;
  state.rooms[0].type='water';state.rooms[4].type='water';
  for(const person of state.residents){person.stats.str=10;person.locked=true;}
  const bank={...state.rooms[0],id:8001,type:'battery_bank',floor:27,col:2,width:1,level:1};
  state.rooms.push(bank,{...bank,id:8002,type:'freight_hub',col:3});
  state.rooms.find(room=>room.id===2004).level=3;
  const next=changes=>develop(syncWorldLevel(view),{...lifeConfig,build:true,...changes},{},null).choice;
  const choice=next();assert.equal(choice?.type,'battery_bank');assert.equal(choice.cost.scrap,600);
  assert.equal(next({upgrade:true})?.id,bank.id);
  bank.upgradeAt=now+3600000;assert.notEqual(next()?.type,'battery_bank');bank.upgradeAt=null;
  for(const room of state.rooms.filter(room=>room.type==='power'))room.level=3;
  assert.notEqual(next()?.type,'battery_bank');
});
test('大世界扩建：同层已有冷却仍过热才加塔，现有塔可升级先升级',()=>{
  const view=worldLifeView(),{state}=view,furnace=state.rooms.find(room=>room.id===2001);
  furnace.level=3;furnace.width=3;
  const tower={...furnace,id:6001,type:'cooling_tower',width:1,level:1,col:5};
  state.rooms.push(tower,{...tower,id:6002,type:'storage',col:6});
  state.residents.at(-2).roomId=tower.id;
  const next=changes=>develop(syncWorldLevel(view),{...lifeConfig,build:true,...changes},{},null).choice;
  const choice=next();assert.deepEqual([choice?.type,choice?.floor,choice?.col,choice?.cost.scrap],['cooling_tower',26,7,780]);
  assert.equal(next({upgrade:true})?.id,tower.id);
  furnace.level=1;assert.notEqual(next()?.type,'cooling_tower');
});
test('大世界追级：下挖期间不缺仓容也可建仓，停追、达到目标、缺额度或关闭授权时不建',()=>{
  const view=worldLevelStorageView(),policy={worldStaff:false,steelTarget:0};
  const next=(changes={},target='auto')=>develop(view,{...policy,...changes},{},target).choice;
  const industrial=world.plan(model(view),{...growthConfig,...policy});
  assert.equal(industrial.storage.pick,undefined);
  assert.equal(industrial.storage.choices.find(row=>row.kind==='build').thirdGain,0);
  const step=next();
  assert.equal(step?.type,'storage');
  assert.deepEqual([step.kind,step.floor,step.col,step.cost.scrap,step.points],['build',25,6,112,1]);
  assert.equal(next({},view.progress.level+1)?.type,'storage');
  for(const target of [null,view.progress.level])assert.equal(next({},target),undefined);
  for(const change of [{worldGrowth:false},{build:false},{budgetMode:'daily',scrapLimit:111},
    {scrapReserve:view.state.resources.scrap-111}])assert.equal(next(change),undefined);
  view.state.digging=null;assert.equal(next()?.type,'storage');
  assert.equal(next({build:false})?.kind,'dig');
});
test('大世界追级：仓库排队满一分钟并预留费用后，独立楼层仍能建仓',()=>{
  const view=worldLevelStorageView(),store=view.state.rooms.find(room=>room.id===4001);
  store.level=2;
  const policy={worldStaff:false,steelTarget:0,budgetMode:'daily',scrapLimit:592,partsLimit:15};
  const next=changes=>develop(syncWorldLevel(view),{...policy,...changes});
  store.upgradeQueuedAt=now-59999;
  assert.equal(next().choice,undefined);
  store.upgradeQueuedAt=now-60000;
  const plan=next(),step=plan.choice;
  assert.deepEqual([plan.queue.scrap,plan.queue.parts,plan.available.scrap,plan.available.parts],[480,15,112,0]);
  assert.deepEqual([step?.kind,step?.type,step?.floor,step?.col],['build','storage',25,6]);
  assert.notEqual(step.floor,store.floor);
  assert.equal(next({scrapLimit:591}).choice,undefined);
  assert.equal(next({build:false}).choice,undefined);
});
test('大世界追级：建仓和异层升级可与下挖并行，避免在建格、同层冲突和重复预支',()=>{
  const view=worldLevelStorageView(),{state}=view,policy={worldStaff:false,steelTarget:0};
  const next=()=>develop(syncWorldLevel(view),policy);
  const store=state.rooms.find(room=>room.id===4001);store.level=2;
  const pending={...store,id:4002,floor:25,col:6,level:1,builtAt:now+600000};
  state.rooms.push(pending);
  const upgrade=next().choice;
  assert.equal(upgrade?.kind,'upgrade');assert.equal(upgrade.id,store.id);
  assert.equal(upgrade.cost.parts,15);
  store.upgradeAt=now+10800000;assert.equal(next().choice,undefined);
  pending.builtAt=now;
  const step=next().choice;
  assert.deepEqual([step?.kind,step?.type,step?.floor,step?.col],['build','storage',25,7]);
  state.rooms.push({...pending,id:4003,col:7,builtAt:now+600000});
  assert.equal(next().choice,undefined);
  store.upgradeQueuedAt=now;assert.match(next().reason,/排队/);
});
test('大世界追级：在途分数足够就不再建仓，保留工业扩仓和资金保护',()=>{
  const view=worldLevelStorageView(),policy={worldStaff:false,steelTarget:0};
  view.state.rooms.find(room=>room.id===4000).level=1;
  view.state.rooms.find(room=>room.id===4001).level=1;
  const result=develop(syncWorldLevel(view),policy);
  assert.ok(result.progress.committed>=result.progress.next);
  assert.equal(result.choice,undefined);assert.match(result.reason,/在途/);
});
test('大世界追级：只剩冶炼炉相邻位置时不为等级分挤掉散热位',()=>{
  const view=worldLevelStorageView(),{rooms}=view.state,policy={worldStaff:false,steelTarget:0,upgrade:false};
  rooms.find(room=>room.id===2004).width=3;
  rooms.find(room=>room.id===4001).width=5;
  const snapshot=model(syncWorldLevel(view));
  assert.deepEqual(Array.from(world.works(snapshot).sites,site=>site.previous?.type),['smelter']);
  const result=develop(view,policy);
  assert.ok(result.progress.committed<result.progress.next);
  assert.equal(result.choice,undefined);
  rooms.find(room=>room.id===4001).width=4;
  assert.equal(develop(syncWorldLevel(view),policy).choice?.floor,27);
});
test('大世界持续发展：下层成本超过废料仓容先扩仓，不突破建造日额或零件留底',()=>{
  const view=worldGrowthView(),{state}=view,policy={worldStaff:false,upgrade:false,steelTarget:0};
  state.rooms=state.rooms.filter(room=>room.type!=='smelter');
  for(const person of state.residents.slice(0,2))person.roomId=null;
  const daily={...policy,dig:false,budgetMode:'daily',scrapLimit:100};
  assert.equal(develop(syncWorldLevel(view),daily,{},null).choice,undefined);
  assert.equal(develop(view,{...daily,spent:{scrap:5}}).choice,undefined);
  assert.equal(develop(view,{...daily,spent:{scrap:4}}).choice?.cost.scrap,96);
  const store=state.rooms.find(room=>room.id===2004);store.level=2;
  const upgrade={...policy,build:false,upgrade:true,dig:false};syncWorldLevel(view);
  assert.equal(develop(view,{...upgrade,partsReserve:12}).choice,undefined);
  assert.equal(develop(view,{...upgrade,partsReserve:11}).choice.cost.parts,15);
  for(let floor=28;floor<=70;floor++)state.rooms.push({...state.rooms[0],id:3000+floor,type:'elevator',floor,col:1,width:1,level:1});
  state.depth=70;
  const expansion=develop(syncWorldLevel(view),policy);
  assert.equal(expansion.choice.type,'storage');assert.match(expansion.reason,/下挖需.*超过仓容/);
});
test('大世界持续发展：扩仓有替代位时把炉旁一格留给冷却或供电',()=>{
  const view=worldGrowthView();view.state.rooms.find(room=>room.id===2004).width=3;
  view.state.resources.parts=300;
  const {choice}=develop(syncWorldLevel(view),{worldStaff:false,upgrade:false,dig:false});
  assert.deepEqual([choice.type,choice.floor,choice.col],['storage',27,2]);
});
test('大世界布局：200 人先转小炉再邻接发电站，24 小时增收但三日受仓容约束，升级按新布局扣费停产',()=>{
  const view=worldFurnaceView(),before=structuredClone(view),snapshot=model(view);
  const plan=world.plan(snapshot,{budgetMode:'stock',steelTarget:10}),result=world.layout(snapshot,plan);
  assert.equal(result.preferred.kind,'transfer');assert.equal(result.reference.day,112);
  assert.equal(result.best.steps.length,1);assert.equal(result.best.steps[0].type,'power');
  assert.equal(result.best.forecast.day,136);assert.equal(result.best.forecast.third,352);
  assert.equal(result.best.day,24);assert.equal(result.best.third,0);
  assert.match(world.layoutText(result),/只补当前目标可不搬/);
  assert.match(world.layoutText(result),/不搬约 19 小时 40 分钟，搬后约 16 小时 20 分钟/);
  assert.ok(Math.abs(result.best.after.production.parts-1.2*result.preferred.rate)<1e-9);
  assert.match(world.layoutText(result),/3500 废料.*停产 2 小时.*20 \/ 32 件.*12\/8/);
  assert.equal(plan.storage.pick,undefined);assert.equal(plan.storage.choices[0].thirdGain,0);
  const {pick,capacity,process}=result.storage;
  assert.equal(pick.kind,'build');assert.equal(pick.cost.scrap,80);assert.equal(pick.hours,1/6);
  assert.equal(capacity,380);assert.equal(pick.capacity,440);assert.equal(pick.power,.5);
  assert.equal(pick.forecast.day,136);assert.equal(pick.forecast.third,408);assert.equal(pick.thirdGain,56);
  assert.equal(Math.round(result.storage.reference.blockedAt*60),3680);
  assert.equal(Math.round(pick.forecast.blockedAt*60),4250);
  assert.equal(pick.forecast.finalParts,434);assert.equal(process.forecast.processedAt,16+1/3);
  assert.equal(process.forecast.third,416);assert.equal(process.forecast.finalParts,322);
  assert.match(world.layoutText(result),/先加工可省扩仓费/);
  assert.match(world.layoutText(result),/零件仓容限制/);assert.deepEqual(view,before);
});
test('大世界仓库：首格完工后再评估第二格，只能多装一批；未卡仓不建议第三格',()=>{
  const view=worldFurnaceView(),{state}=view;
  for(const person of state.residents.slice(0,2))person.roomId=2003;
  const power=state.rooms[0],store={...power,type:'storage',id:9000,level:1,width:1,floor:1,col:5};
  Object.assign(power,{floor:27,col:2});state.rooms.find(room=>room.id===2003).col=5;
  state.rooms[1].col=2;state.rooms.push(store);state.resources.scrap-=80;
  const snapshot=model(view),{storage}=world.plan(snapshot,{budgetMode:'stock',steelTarget:10});
  assert.equal(storage.reference.third,408);assert.equal(storage.pick.cost.scrap,96);
  assert.equal(storage.pick.merge,true);assert.equal(storage.pick.capacity,500);
  assert.equal(storage.pick.thirdGain,8);assert.equal(storage.pick.forecast.third,416);
  assert.equal(storage.pick.forecast.blockedAt,undefined);assert.equal(storage.pick.forecast.finalParts,442);
  store.width++;state.resources.scrap-=96;
  assert.equal(world.plan(model(view),{budgetMode:'stock'}).storage.pick,undefined);
});
test('大世界仓库：一级合并、独建、升级按实际传承增容，同收益优先低成本，工人缩短工期',()=>{
  const {state,current,planWith}=constructionScene(),store=state.rooms[5];
  store.level=1;state.builderHired=true;state.legacy.perks.storage=3;state.resources.parts=current().caps.parts;
  const before=structuredClone(state),{storage}=planWith(),[build,upgrade]=storage.choices;
  assert.equal(storage.pick,build);assert.equal(build.merge,true);assert.equal(build.room.id,store.id);
  assert.equal(storage.reference.blockedAt,4);
  assert.equal(build.cost.scrap,96);assert.equal(build.hours,.8/6);assert.equal(upgrade.hours,.8);
  assert.equal(upgrade.cost.scrap,200);assert.equal(upgrade.cost.parts,0);
  assert.equal(build.capacity,Math.floor(300*1.15));assert.equal(upgrade.capacity,build.capacity);
  assert.equal(build.thirdGain,upgrade.thirdGain);assert.deepEqual(state,before);
  store.separate=true;assert.equal(planWith().storage.pick.merge,false);
  store.damaged=true;assert.ok(planWith().storage.choices.every(row=>row.room.id!==store.id));
});
test('大世界仓库：满层只能升级，二升三真实消耗零件，不能把施工腾出的空位算作净收益',()=>{
  const {state,current,planWith}=constructionScene(),store=state.rooms[5];
  store.level=2;
  for(let floor=1;floor<=state.depth;floor++){
    const col=Math.max(...state.rooms.filter(room=>room.floor===floor).map(room=>room.col+room.width));
    state.rooms.push({...store,id:8100+floor,type:'quarters',floor,col,width:8-col,level:1});
  }
  state.resources.parts=current().caps.parts;
  const plan=planWith(),{pick,choices}=plan.storage;
  assert.equal(choices.length,1);assert.equal(pick.kind,'upgrade');assert.equal(pick.hours,3);
  assert.equal(pick.cost.scrap,480);assert.equal(pick.cost.parts,15);assert.equal(pick.forecast.third,72);
  assert.equal(pick.thirdGain,57);assert.equal(pick.forecast.finalParts,357);
  assert.match(world.text(plan),/没有可核对的空位新建仓库/);
  assert.equal(planWith({partsReserve:286}).storage.choices.length,0);
  assert.equal(planWith({budgetMode:'daily',partsLimit:14,scrapLimit:1000}).storage.choices.length,0);
});
test('大世界仓库：日额、保留、在建、排队、施工位和等级限制只阻止施工，不阻止加工试算',()=>{
  const {state,view,current,planWith}=constructionScene(),store=state.rooms[5];
  store.level=1;state.resources.parts=current().caps.parts;
  const check=(pattern,policy)=>{
    const {storage}=planWith(policy);assert.equal(storage.choices.length,0);
    assert.match(storage.blocked.join('；'),pattern);assert.equal(storage.process.forecast.processedAt,0);
  };
  check(/日额.*差 96 废料/,{budgetMode:'daily',scrapLimit:0,partsLimit:0});
  check(/差 1 废料/,{steelTarget:10,scrapReserve:2705});
  store.upgradeAt=now+100;check(/仓库在建/);store.upgradeAt=null;
  store.upgradeQueuedAt=now;check(/排队/);delete store.upgradeQueuedAt;
  store.builtAt=now+100;check(/仓库在建/);store.builtAt=0;
  view.progress.level=1;check(/需 2 级/);view.progress.level=12;
  for(const room of state.rooms.slice(0,2))room.upgradeQueuedAt=now;
  check(/施工位已满/);
});
test('大世界仓库：不透支电力、不预支极寒后产量，零件已够也不为无增量的仓库投资',()=>{
  const {state,view,current,planWith}=constructionScene();
  assert.equal(planWith().storage.pick,undefined);
  state.residents[0].roomId=null;state.resources.power=current().demand.power*72+2;
  const plan=planWith();assert.ok(plan.baseline.third>0);assert.equal(plan.storage.choices.length,0);
  assert.match(plan.storage.blocked.join('；'),/电力在等待期间不足/);
  view.env.disaster={type:'deep_freeze',prepEndsAt:now+25*3600000,peakEndsAt:now+28*3600000};
  assert.match(planWith().storage.stop,/极寒/);
});
test('大世界仓库：只加工一次，扣除配方成本但保护手留与未决本金，不将累计产量当余量',()=>{
  const {state,current,planWith}=constructionScene();
  state.resources.parts=150;state.residents[3].roomId=null;
  const config={steelTarget:10,partsReserve:20,scrapReserve:500,commitments:{parts:10,scrap:100}};
  const plan=planWith(config),{process}=plan.storage;
  assert.equal(process.forecast.processedAt,0);assert.equal(process.blocked,'');
  assert.equal(process.forecast.finalParts,30+process.forecast.third);
  assert.ok(Math.abs(plan.baseline.thirdScrap-process.forecast.thirdScrap-3200)<1e-8);
  state.resources.scrap=3900;
  assert.match(planWith(config).storage.process.blocked,/保留废料/);
  state.resources.scrap=3799;
  assert.equal(planWith(config).storage.process.forecast.processedAt,undefined);
  for(const parts of [0,-1,1.5,121,NaN])assert.match(forecast(current(),{partsReserve:120},null,
    {batch:{parts,scrap:3200,keepScrap:0}}).reason,/加工用量/);
  assert.equal(state.resources.parts,150);assert.equal(state.resources.scrap,3799);
});
const emptyOrder={food:0,meds:0,drink:0,steel:0,cores:0,machines:0,soda:null};
test('大世界周单：先给药剂留稀有，只有多余稀有能抵口粮与特饮，空田产量和制汁只算期望',()=>{
  const order={...emptyOrder,food:10,meds:8,drink:10};
  const farm={at:now,fine:100,rare:20,routes:[{fine:6,rare:4,drinks:0},{fine:6,rare:8,drinks:2}]};
  const text=world.order(order,farm,null,now);
  assert.match(text,/完整基础日额度需 1 天/);assert.match(text,/缺 4 稀有、10 优质及以上/);
  assert.match(text,/自然恢复.*缺 0 稀有、4 优质及以上/);
  assert.match(text,/制汁 2 瓶（普通黄金苹果 4、葡萄 8）.*缺 0 稀有、0 优质及以上/);
  assert.match(world.order(order,{...farm,fine:401,rare:66},null,now),/不必专为此单喝果汁/);
  assert.doesNotMatch(world.order(order,farm,null,now+300001),/制汁|优 100/);
});
test('大世界周单：首批同品预留只算一次，余量和未决仍保护，模拟不改配置或库存',()=>{
  const snapshot=model(worldFurnaceView()),policy={steelTarget:10,partsReserve:2,commitments:{parts:4,scrap:100}};
  const shelter={model:snapshot,policy,at:now},before=structuredClone(snapshot.view);
  for(const steel of [5,10]){
    const text=world.order({...emptyOrder,steel},null,shelter,now);
    assert.match(text,/现货缺 100 零件、0 废料/);assert.match(text,/24 \/ 72 小时入仓 80 \/ 240/);
    assert.ok(text.includes(`三日余 ${266-12*steel} 零件`));assert.doesNotMatch(text,/汽水未知/);
  }
  assert.match(world.order({...emptyOrder,cores:1,soda:1},null,shelter,now),/现货缺 115 零件/);
  assert.deepEqual(snapshot.view,before);assert.equal(policy.steelTarget,10);
});
test('大世界周单：超过日量仅预测首批，不预支货运站配额、未确认汽水或过期库存',()=>{
  const order={...emptyOrder,steel:12,cores:7,machines:6},shelter={model:model(worldFurnaceView()),policy:{},at:now};
  const text=world.order(order,null,shelter,now);
  assert.match(text,/完整基础日额度需 2 天（不含货运站加成）/);
  assert.match(text,/357 零件、9990 废料.*13 汽水/);assert.match(text,/首批 10 钢、6 核心、6 农机/);
  assert.match(text,/可用汽水未知/);assert.doesNotMatch(text,/可凑齐/);
  assert.match(world.order({...order,soda:5},null,shelter,now),/还缺 8 汽水/);
  assert.match(world.order({...order,soda:12},null,shelter,now),/暂缓：72 小时内零件或废料不足/);
  assert.match(world.order(order,null,shelter,now-1),/缺少 5 分钟/);
  assert.match(world.order(order,null,{at:now},now),/未确认/);
  assert.match(world.order(emptyOrder,null,null,now),/未填/);
  for(const invalid of [NaN,-1,1.5,10000])assert.match(world.order({...order,soda:invalid},null,shelter,now),/整数/);
});
test('大世界布局：两步叠加直供和冷却，重放每步均合法，整批按最后布局重算不加两次',()=>{
  const {state,current,view}=constructionScene();
  state.rooms.push({...state.rooms[0],type:'cooling_tower',floor:4,col:2,id:89,level:1,width:1});
  state.residents[3].roomId=89;state.resources.parts=120;
  const original=structuredClone(view),snapshot=current(),policy={budgetMode:'daily',scrapLimit:0,partsLimit:0};
  const result=world.layout(snapshot,world.plan(snapshot,policy)),best=result.best;
  assert.equal(best.steps.length,2);assert.equal(best.starter,null);
  let rooms=state.rooms;
  for(const step of best.steps){
    const rows=world.rows(rooms,world.works(snapshot));
    rooms=world.move(rooms,rows,rooms.find(room=>room.id===step.id),step.floor,step.before).rooms;
  }
  assert.deepEqual(rooms,best.rooms);
  const after=model({...view,state:{...state,rooms}});
  assert.ok(Math.abs(after.production.parts-2*1.08*1.2)<1e-9);
  assert.equal(best.forecast.day,56);assert.equal(best.forecast.third,184);
  assert.match(result.upgrades[0],/额度不足/);assert.deepEqual(view,original);
});
test('大世界布局：不牺牲已有货运维修协同，仓库无须值班，雷达站与电台须都在岗',()=>{
  const {state,current,view}=constructionScene(),base=state.rooms[0];
  for(const [id,type,col] of [[70,'drone_bay',2],[71,'storage',3],[72,'radar_station',4],[73,'radio',5]])
    state.rooms.push({...base,id,type,col,floor:4});
  state.residents[3].roomId=70;state.residents[4].roomId=72;
  const links=()=>world.links(state.rooms,world.works(current()));
  assert.equal(links().size,1);state.residents[5].roomId=73;assert.equal(links().size,2);
  state.residents.push({...state.residents[4],id:7,roomId:2001});
  const works=world.works(current()),routes=world.search(current(),works);
  assert.ok(routes.length);for(const route of routes)assert.equal(world.links(route.rooms,works).size,2);
  state.rooms.find(room=>room.id===73).sleeping=true;assert.equal(links().size,1);
  view.switches.frozen=true;assert.match(world.layout(current(),world.plan(current(),{})).stop,/维护/);
});
test('大世界布局：拆分仅列原班组集中后的条件上限，有余量、任务、满岗或制作时不承诺增产',()=>{
  const {state,current,furnace}=constructionScene();
  const tips=(record={})=>{const snapshot=current();return world.splits(snapshot,world.works(snapshot),record).join(' ');};
  assert.match(tips(),/拆为 2 个单格.*2 人至少需 1 格.*最多减热 3，省电 1/);
  furnace.stored=.25;assert.match(tips(),/余量/);assert.doesNotMatch(tips(),/减热/);furnace.stored=0;
  assert.match(tips({campaign:{assignmentHolds:[{id:5}]}}),/暂不拆分/);
  state.residents[4].locked=true;assert.match(tips(),/暂不拆分/);state.residents[4].locked=false;
  state.residents[3].roomId=furnace.id;assert.equal(tips(),'');state.residents[3].roomId=4;
  furnace.craft={};assert.equal(tips(),'');
});
test('大世界：快照已有整批、半批、十分钟相位与未决预留分开，预计入仓不改存档或预算',()=>{
  const {state,room,view}=scene('smelter');room.stored=7.9;state.lastSettledAt=now-540000;
  Object.assign(state.resources,{parts:9,scrap:2000});
  const policy={steelTarget:1,partsReserve:2,commitments:{parts:3,scrap:4}};
  const original=structuredClone(view),current=model(view),held=reserves(current,policy),before=structuredClone(current);
  const result=forecast(current,held);
  assert.equal(held.partsReserve,17);assert.equal(held.industrial.feed,32);
  assert.equal(result.stock,9);assert.equal(result.ready,4);assert.equal(result.initial,4);
  assert.equal(result.firstAt,1/60);assert.equal(result.goalAt,1/60);assert.equal(result.day,28);
  assert.match(report(current,policy),/仓库 9.*房内整批 4.*\n.*预计入仓 4.*再入 24.*合计 28.*\n下一笔约 1 分钟后入仓/);
  assert.deepEqual(view,original);assert.deepEqual(structuredClone(current),before);assert.equal(reserves(current,policy).industrial.feed,32);
});
test('大世界：待结算投料不重复花，单房断供、混合抢料和机器人已代收分别处理',()=>{
  const {state,room,view}=scene('smelter');state.lastSettledAt=now-3600000;state.resources.scrap=16;
  const run=()=>forecast(model(view),{partsReserve:8});
  const single=run();assert.equal(single.day,4);assert.equal(single.goalAt,null);assert.match(single.reason,/断供/);
  room.stored=3;assert.equal(run().ready,0);assert.equal(run().initial,4);assert.equal(run().day,4);
  state.handies=[{floor:1}];assert.equal(run().day,null);assert.match(run().reason,/机器人/);
  state.handies=[];state.rooms.push({...room,type:'workshop',id:2,stored:0});
  state.residents.push({...state.residents[0],id:2,roomId:2});
  assert.equal(run().day,null);assert.match(run().reason,/投料顺序/);
  state.resources.scrap=4;assert.match(run().reason,/待结算的共享投料/);
});
test('大世界：手收不能拆批，机器人只收整数空位，停用或受损房不计手收',()=>{
  const {state,room,view}=scene('smelter');room.stored=8;state.resources.parts=134;
  const run=()=>forecast(model(view),{partsReserve:138});
  assert.equal(run().day,0);assert.match(run().reason,/仓容/);assert.equal(run().goalAt,null);
  state.handies=[{floor:1}];const robot=run();assert.equal(robot.day,6);assert.equal(robot.initial,0);
  assert.equal(robot.goalAt,1/6);assert.equal(robot.firstAt,1/6);
  state.handies=[];state.resources.parts=0;room.damaged=true;assert.equal(run().day,0);assert.match(run().reason,/停用/);
  room.damaged=false;room.sleeping=true;assert.equal(run().day,0);
});
test('大世界：增产活动按结算刻起点到期，整批达标不把缺 1 件当成只投 4 废料',()=>{
  const {state,view}=scene('smelter');state.resources.parts=11;state.resources.scrap=330;
  view.env={events:[{kind:'production',startsAt:now,endsAt:now+3600000,percent:150}]};
  const current=model(view),policy={steelTarget:1},result=forecast(current,reserves(current,policy));
  assert.equal(result.goalAt,3.5);assert.equal(result.day,24);assert.ok(Math.abs(result.feedAtGoal-16)<1e-9);
  assert.match(report(current,policy),/3 小时 30 分钟后满足。到时投料比预留多约 12 废料。届时本金及保留量仍缺 6 废料/);
  state.resources.power=2;assert.match(forecast(model(view),{partsReserve:12}).reason,/电力/);
  view.env.disaster={type:'deep_freeze',prepEndsAt:now+4000,peakEndsAt:now+8000};
  assert.match(forecast(model(view),{partsReserve:12}).reason,/极寒/);
});
test('大世界：受损维修只报现岗增量，空炉有库存或有外派占位不建议休眠',()=>{
  const {view,room,state}=scene('smelter');room.width=3;room.damaged=true;
  const empty={...room,id:2,damaged:false};state.rooms.push(empty);
  const current=model(view),options=industry(current);
  assert.ok(Math.abs(options.repair.gain-current.production.parts*3/7)<1e-9);
  assert.equal(options.sleep.power,3);assert.ok(options.sleep.gain>0);
  empty.stored=1;assert.equal(industry(model(view)).sleep,null);empty.stored=0;
  state.residents.push({...state.residents[0],roomId:2,id:3,away:{kind:'explore'}});
  assert.equal(industry(model(view)).sleep,null);
});
test('大世界：保留与试算分开，零件够用时释放投料，下挖提示按扣完预留的余额判断',()=>{
  const {view,state}=scene('smelter');state.resources.parts=12;state.resources.scrap=2500;state.depth=7;state.digging=null;
  const current=model(view),policy={scrapReserve:0,partsReserve:0,steelTarget:1};
  assert.match(report(current,policy),/硬预留 1 钢.*缺 0.*320 废料含补料.*余 2180/);
  assert.match(report(current,policy),/下挖要 2206 废料，会挤占预留/);
  assert.match(report(current,{...policy,steelTarget:0}),/仅试算 10 钢/);
});
test('大世界：只收快照和未来窗口均确认的整批，不以预测满批、共享投料或机器人产出发起领取',()=>{
  const {view,state,room}=scene('smelter');room.stored=3.9;state.lastSettledAt=now-3600000;
  const ready=()=>{const current=model(view);return collectable(current,current.rooms[0],future(current,10000));};
  assert.equal(ready(),false);room.stored=4;assert.equal(ready(),true);
  state.handies=[{floor:1}];assert.equal(ready(),false);state.handies=[];
  state.rooms.push({...room,id:2,type:'workshop'});state.residents.push({...state.residents[0],id:2,roomId:2});
  state.resources.scrap=4;assert.equal(ready(),false);
  state.lastSettledAt=now-599000;assert.equal(ready(),true);state.resources.scrap=.1;assert.equal(ready(),false);
});
test('大世界：水培只认紧邻且有人值班的净水或餐厅，极寒高峰按已解锁科技计电',()=>{
  const {state,view,room}=scene('hydroponics');room.col=1;
  const water={...room,id:2,type:'water',col:2};state.rooms.push(water);
  assert.equal(model(view).production.food,10);
  state.residents.push({...state.residents[0],id:2,roomId:2});
  assert.equal(model(view).production.food,11.5);
  view.env={disaster:{type:'deep_freeze',prepEndsAt:now,peakEndsAt:now+1}};
  assert.equal(model(view).demand.power,3.2);
  view.env.unlockedTechs=['tech_grid_stabilizer'];assert.equal(model(view).demand.power,2.7);
  water.sleeping=true;view.serverTime++;const result=model(view);
  assert.equal(result.demand.power,1);assert.equal(result.production.food,10);
});
test('大世界：冶炼与工坊共享供料，供料不足不能把同一笔废料算两次',()=>{
  const {state,view,room}=scene('smelter');state.lastSettledAt=now-3600000;state.resources.scrap=4;
  const solo=model(view);assert.equal(solo.rooms[0].batch,4);assert.equal(solo.rooms[0].unitCost,4);
  assert.ok(Math.abs(solo.rooms[0].stored-1)<1e-9);
  state.rooms.push({...room,type:'workshop',id:2,stored:2.9});room.stored=3.9;
  state.residents.push({...state.residents[0],id:2,roomId:2});
  const mixed=model(view);assert.equal(mixed.projection.scrapConsumedUpper,4);
  assert.equal(mixed.projection.uncertainRooms.length,2);assert.equal(mixed.rooms[1].unitCost,6);
  assert.ok(future(mixed).totals.parts<=6.8+4/4);
});
test('十二月读档：生产房与训练室支持一到六格，非法宽度仍拒绝',()=>{
  for(const type of ['scrap','training'])for(const width of [1,3,4,5,6]){
    const {room,view}=scene(type);room.width=width;const result=model(view);
    assert.equal(result.demand.power,width*(type==='scrap'?1:.5));
    assert.equal(result.rooms[0].batch,type==='scrap'?30*width:0);
  }
  for(const width of [0,7,1.5,'6']){const {room,view}=scene();room.width=width;assert.throws(()=>model(view),/room.width/);}
});
test('十二月读档：分拣站占用足额电力，不把随机产物当作库存或收入',()=>{
  const {room,state,view}=scene('sorter');room.stored=400;room.width=5;room.level=2;
  state.rooms.push({...room,id:2,type:'scrap',width:1,level:1,stored:30});
  const result=model(view);assert.equal(result.demand.power,11);
  assert.equal(Object.values(result.production).reduce((sum,n)=>sum+n,0),0);
  assert.deepEqual({...future(result).totals},{scrap:30});
  room.type='unknown-room';assert.throws(()=>model(view),/room.type/);
});
test('十二月读档：超过旧四批的已结算存量不会在复查时缩水',()=>{
  const {room,state,view}=scene();room.stored=300;state.lastSettledAt=now-600000;
  const result=model(view);assert.ok(result.rooms[0].stored>300);assert.equal(future(result).totals.scrap,300);
  room.stored=480;assert.equal(model(view).rooms[0].stored,480);
});
test('避难所模型：产出按十分钟整步，不把连续九分钟算成一批',()=>{
  const {room,state}=scene();room.stored=29;state.lastSettledAt=now-599999;
  assert.equal(project(state,room,now,null,2100).stored,29);
  assert.ok(Math.abs(project(state,room,now+1,null,2100).stored-(29+8/6))<1e-10);
  assert.equal(project(state,room,now,null,2100).nextTickAt,now+1);
});
test('避难所模型：补算最多24小时，采样窗口开始时未成年者不凭当前成人状态补产',()=>{
  const {room,state}=scene('medbay');state.lastSettledAt=now-48*3600000;
  state.residents[0].happiness=0; // 0.3/hour, 24h=7.2 under the 8-unit room cap.
  assert.ok(Math.abs(project(state,room,now,null,100).stored-7.2)<1e-9);
  state.residents[0].adultAt=now-12*3600000;assert.equal(project(state,room,now,null,100).stored,0);
});
test('避难所模型：机器人按整批收取并受整数库存空位约束，不跨楼层收取',()=>{
  const {room,state}=scene();room.stored=30;state.lastSettledAt=now-600000;state.handies=[{floor:1}];
  let p=project(state,room,now,null,2100);assert.equal(p.autoCollected,30);assert.ok(Math.abs(p.stored-8/6)<1e-9);
  state.resources.scrap=2095.5;p=project(state,room,now,null,2100);assert.equal(p.autoCollected,4);
  state.handies[0].floor=2;assert.equal(project(state,room,now,null,2100).autoCollected,0);
});
test('避难所模型：零件每份消耗6废料，枯竭时停止补算',()=>{
  const {room,state}=scene('workshop');room.stored=2.9;state.lastSettledAt=now-3600000;
  state.resources.scrap=0;assert.equal(project(state,room,now,null,100).stored,2.9);
  state.resources.scrap=1.2;const p=project(state,room,now,null,100);
  assert.ok(Math.abs(p.stored-3.1)<1e-9);assert.ok(Math.abs(p.scrapConsumed-1.2)<1e-9);
});
test('避难所模型：在途跨结算点时预留下一批，机器人收入另计库存占用',()=>{
  const {room,state,view}=scene();room.stored=59.99;state.lastSettledAt=now-595000;
  const m=model(view);assert.equal(m.rooms[0].stored,59.99);assert.equal(future(m,10000).amounts[1],60);
  state.handies=[{floor:1}];const a=future(model(view),10000);assert.equal(a.automatic.scrap,60);assert.equal(a.amounts[1],0);
});
test('避难所模型：未知机器人楼层不能按没有机器人继续估算',()=>{
  const {state,view}=scene();state.handies=[{}];assert.throws(()=>model(view),/机器人楼层/);
});

function developmentScene(){
  const x=scene(),{state:s,view}=x;view.progress.level=8;s.depth=3;s.digging=null;
  const room=(id,type,floor,col,width=1,level=1)=>({...x.room,id,type,floor,col,width,level});
  s.rooms=[room(10,'elevator',1,1),room(11,'elevator',2,1),room(12,'elevator',3,1),
    room(1,'power',1,2),room(2,'diner',1,3),room(3,'water',1,4),room(4,'scrap',1,5),
    room(5,'quarters',2,2,3),room(6,'storage',3,2)];
  const adult={...s.residents[0],hp:100,romance:null};
  s.residents=Array.from({length:8},(_,i)=>({...structuredClone(adult),id:i+1,name:`居民${i+1}`,roomId:Math.floor(i/2)+1}));
  return x;
}

function fillEquipment(view){
  view.state.items=Array.from({length:model(view).itemCap},(_,index)=>({id:5000+index,slot:'weapon',damage:[1,2]}));
}

test('人员离岗产量：冷却塔末人离岗会跌破当前口粮余量，替补留守时不误拦',()=>{
  const {state,view,room}=scene('diner');
  state.rooms.push({...room,id:2,type:'cooling_tower'});
  state.residents=Array.from({length:7},(_,index)=>({...state.residents[0],id:index+1,roomId:[1,2][index]??null}));
  const current=model(view);
  assert.equal(current.production.food,8.64);
  assert.equal(without(current,[1]).food,0);
  assert.equal(without(current,[2]).food,8);
  assert.equal(safe(current,[2]),false);
  assert.equal(safe(current,[2],world.departures(current)),false);
  state.residents[2].roomId=2;
  const staffed=model(view),project=world.departures(staffed);
  assert.equal(safe(staffed,[2],project),true);
  assert.equal(safe(staffed,[2,3],project),false);
  assert.equal(project([3]).food,8.64);
});

test('人员离岗产量：跨房散热、冶炼直供和温室加成按剩余在岗者重算，已预留者不重复扣减',()=>{
  const {state,view,room}=scene('smelter');
  Object.assign(room,{width:3,level:2,col:2});
  state.rooms.push(...['power','cooling_tower','hydroponics','water','diner','scrap'].map((type,index)=>({
    ...room,type,id:index+2,width:1,level:1,col:[1,5,7,6,8,1][index],floor:type==='scrap'?2:1})));
  state.residents=[1,2,3,4,5,6,7,5].map((roomId,index)=>({...state.residents[0],id:index+1,roomId}));
  const original=structuredClone(view),current=model(view);
  const baseline=ids=>model({...view,state:{...state,residents:state.residents.filter(person=>!ids.includes(person.id))}}).production;
  for(const reservedResidents of [[],[2,5],[3,6]]){
    const snapshot={...current,production:baseline(reservedResidents),reservedResidents},project=world.departures(snapshot);
    for(let mask=0;mask<256;mask++){
      const ids=state.residents.filter((person,index)=>mask&(1<<index)).map(person=>person.id);
      const expected=baseline([...reservedResidents,...ids]);
      const direct=without(snapshot,ids),cached=project(ids);
      for(const [key,rate] of Object.entries(expected)){
        assert.ok(Math.abs(direct[key]-rate)<1e-9,`直接 ${reservedResidents} / ${ids} ${key}: ${direct[key]} vs ${rate}`);
        assert.ok(Math.abs(cached[key]-rate)<1e-9,`索引 ${reservedResidents} / ${ids} ${key}: ${cached[key]} vs ${rate}`);
      }
      cached.food=-1;
      assert.ok(project([...ids].reverse()).food>=-1e-9);
    }
  }
  assert.deepEqual(view,original);
});

test('人员离岗产量：容量外成人不减产，多人离岗时按实际替补人数重算且不改原状态',()=>{
  const {state:s,view}=scene('diner'),adult=s.residents[0];
  s.residents=[1,2,3,4].map(id=>({...structuredClone(adult),id,stats:{...adult.stats,agi:0}}));
  const m=model(view),before=JSON.stringify(s);
  assert.equal(m.production.food,8);
  assert.equal(without(m,[4]).food,8);assert.equal(without(m,[1]).food,8);
  assert.equal(without(m,[1,2]).food,8);assert.equal(without(m,[1,2,3]).food,4);
  assert.equal(without(m,[1,2,3,4]).food,0);assert.equal(JSON.stringify(s),before);
});

test('人员离岗产量：不把外出、倒下、未成年或已预留离岗者算作生产替补',()=>{
  const {state:s,view}=scene('diner'),adult=s.residents[0];
  s.residents=[1,2,3,4,5].map(id=>({...structuredClone(adult),id,stats:{...adult.stats,agi:0}}));
  s.residents[2].away={kind:'explore'};s.residents[3].deadAt=now-1;s.residents[4].adultAt=now+1;
  assert.equal(without(model(view),[1]).food,4);
  for(const p of s.residents){p.away=null;p.deadAt=null;p.adultAt=0;}
  const m=model(view),futureModel={...m,production:without(m,[1,4,5]),reservedResidents:[1,4,5]};
  assert.equal(futureModel.production.food,8);assert.equal(without(futureModel,[2]).food,4);
});

test('人员离岗安全：最终产量充足不代表第一步安全，未来预留不能替代当前供应',()=>{
  const {state:s,view}=scene('diner'),adult=s.residents[0];
  s.residents=Array.from({length:8},(_,i)=>({...structuredClone(adult),id:i+1,roomId:i<4?1:null,
    stats:{...adult.stats,agi:i===0||i===3?10:0}}));
  const m=model(view);
  assert.equal(m.production.food,16);assert.equal(m.demand.food,8);
  assert.equal(without(m,[1]).food,8);assert.equal(safe(m,[1]),false);
  assert.equal(safe(m,[2]),true);assert.equal(safe(m,[1,2]),true);
  const futureModel={...m,production:without(m,[2]),reservedResidents:[2]};
  assert.equal(safe(futureModel,[1]),true,'父母离岗后的投影充足，仍须独立检查当前供应');
  assert.equal(safe(m,[1]),false);
});
test('发展规划：现有空位优先；一格扩建按已有同类格数涨价，不强推836废料下挖',()=>{
  const {state:s,view}=developmentScene();s.resources.scrap=269;
  const p=plan(model(view),14),house=p.candidates.find(c=>c.kind==='build'&&c.type==='quarters');
  assert.equal(house.cost.scrap,192);assert.equal(house.floor,2);assert.equal(house.col,5);assert.equal(house.hours,1/6);
  assert.equal(s.rooms.find(r=>r.id===4).col+s.rooms.find(r=>r.id===4).width,6,'第一层剩余空间留给一级回收站扩宽');
  assert.equal(p.candidates.some(c=>c.kind==='dig'),false);assert.match(render(p),/836 废料/);assert.match(render(p),/不加快培养感情/);
  s.rooms.find(r=>r.type==='quarters').width=2;
  const merge=plan(model(view),14).candidates.find(c=>c.kind==='build'&&c.type==='quarters');
  assert.equal(merge.floor,2);assert.equal(merge.col,4);assert.equal(merge.cost.scrap,168);
});
test('发展规划：宿舍已满级且必须拓展空间时给出真实挖掘成本，已有挖掘不重复建议',()=>{
  const {state:s,view}=developmentScene();const base=s.rooms[0];
  s.rooms.push({...base,id:20,type:'storage',floor:1,col:6,width:2},{...base,id:21,type:'storage',floor:2,col:5,width:3},
    {...base,id:22,type:'storage',floor:3,col:3,width:3},{...base,id:23,type:'storage',floor:3,col:6,width:2});
  s.rooms.find(r=>r.type==='quarters').level=3;
  let p=plan(model(view),200);assert.equal(p.candidates.find(c=>c.kind==='dig').cost.scrap,836);
  s.digging={doneAt:now+600000};p=plan(model(view),200);assert.equal(p.candidates.some(c=>c.kind==='dig'),false);assert.match(render(p),/正在下挖/);
});
test('建设次序：床位尚宽裕时先提高废料收入，预期人口只剩一个空床位时才提前扩宿舍',()=>{
  const {state:s,view}=developmentScene();
  let p=plan(model(view),14);assert.equal(p.candidates[0].type,'scrap');assert.equal(p.next.type,'scrap');
  assert.equal(p.next.status,'saving');assert.match(p.next.reason,/尚缺.*100.*废料/);
  s.resources.scrap=300;p=plan(model(view),14);assert.equal(p.next.status,'ready');
  for(let id=9;id<=11;id++)s.residents.push({...structuredClone(s.residents[0]),id,roomId:5,adultAt:now+3600000});
  p=plan(model(view),14);assert.equal(p.next.type,'scrap');assert.ok(p.next.project.futureEmployment);
  assert.equal(p.candidates.find(project=>project.type==='quarters').priority,30);
  s.rooms.find(room=>room.type==='scrap').width=3;
  p=plan(model(view),14);assert.equal(p.candidates[0].type,'quarters');assert.equal(p.next.type,'quarters');
});
test('建设时机：施工名额或基础供应未满足时明确等待原因，不显示可以开工',()=>{
  const {state:s,view}=developmentScene();s.resources.scrap=5000;
  s.rooms.push({...s.rooms[0],id:30,type:'storage',floor:1,col:6,builtAt:now+3600000},
    {...s.rooms[0],id:31,type:'storage',floor:2,col:5,builtAt:now+3600000});
  const p=plan(model(view),8);assert.equal(p.next.status,'blocked');assert.match(p.next.reason,/施工名额/);
});
test('建设取舍：新建回收站与升级统一比较回本，新房低产时优先升级已有高产房间',()=>{
  const {state:s,view}=developmentScene();s.resources.scrap=500;
  s.residents.filter(p=>p.roomId===4).forEach(p=>p.stats.end=17);
  s.residents.push({...structuredClone(s.residents[0]),id:9,roomId:null,stats:{...s.residents[0].stats,end:0}});
  const p=plan(model(view),14),build=p.candidates.find(c=>c.kind==='build'&&c.type==='scrap');
  assert.equal(p.next.kind,'upgrade');assert.equal(p.next.type,'scrap');
  assert.equal(build.economics.gain,4);assert.equal(build.economics.materialScrap,96);
  assert.ok(Math.abs(build.economics.paybackHours-(24+1/6))<1e-9);
});
test('建设时机：只剩远期宿舍扩容时先等人口接近容量，不把有钱误当成马上应该扩建',()=>{
  const {state:s,view}=developmentScene();s.resources.scrap=1000;s.rooms.find(r=>r.type==='scrap').level=3;
  const p=plan(model(view),14);assert.equal(p.next.status,'waiting');assert.match(p.next.title,/先发展人口/);
  assert.match(render(p),/后续规划（尚未到开工时机）/);
});
test('建设时机：有人的现有生产房间停产时先恢复产能，不直接建议花钱补新房',()=>{
  const {state:s,view}=developmentScene();s.rooms.find(r=>r.type==='scrap').incident={kind:'fire'};
  const p=plan(model(view),14);assert.equal(p.next.status,'restore');assert.equal(p.next.type,'scrap');
  assert.match(p.next.reason,/事件/);assert.match(render(p),/先恢复产能/);
});
test('在建生产规划：已有回收站为闲置人员提供足够新岗位时不重复新建，完工后先补员',()=>{
  const {state:s,view}=developmentScene();
  s.residents.push({...structuredClone(s.residents[0]),id:9,roomId:null});
  const room={...s.rooms.find(r=>r.type==='scrap'),id:30,col:6,builtAt:now+600000};s.rooms.push(room);
  let p=plan(model(view));assert.equal(p.candidates.some(c=>c.kind==='build'&&c.type==='scrap'),false);
  assert.match(render(p),/回收站.*施工.*预留/);
  room.builtAt=now;p=plan(model(view));assert.equal(p.candidates[0].kind,'staff');assert.equal(p.candidates[0].type,'scrap');
  s.rooms=s.rooms.filter(r=>r.id!==30);p=plan(model(view));assert.ok(p.candidates.some(c=>c.kind==='build'&&c.type==='scrap'));
});
test('在建生产规划：只为未被在建岗位预留的额外闲置人手计算新房产量',()=>{
  const {state:s,view}=developmentScene();
  s.rooms.push({...s.rooms.find(r=>r.type==='scrap'),id:30,col:6,builtAt:now+600000});
  for(const [id,end] of [[9,17],[10,10],[11,0]])s.residents.push({...structuredClone(s.residents[0]),id,roomId:null,stats:{...s.residents[0].stats,end}});
  const p=plan(model(view)),build=p.candidates.find(c=>c.kind==='build'&&c.type==='scrap');
  assert.ok(build);assert.equal(build.economics.gain,4,'两名高产人选已预留给在建岗位，不能在另一方案里重复使用');
});
test('在建生产规划：基础房间升级后能覆盖需求且库存足以等待时不重复建造，库存不足仍保留补救建设',()=>{
  const {state:s,view}=developmentScene();s.rooms.find(r=>r.type==='diner').upgradeAt=now+3600000;
  s.residents.push({...structuredClone(s.residents[0]),id:9,roomId:null});
  let p=plan(model(view));assert.equal(p.candidates.some(c=>c.kind==='build'&&c.type==='diner'),false);
  assert.match(render(p),/餐厅.*完工.*覆盖/);
  s.resources.food=5;p=plan(model(view));assert.ok(p.candidates.some(c=>c.kind==='build'&&c.type==='diner'));
});
test('在建生产规划：活动加成在完工前到期时按届时产量核对，外出占位也不能当成空岗',()=>{
  const {state:s,view}=developmentScene();s.residents.filter(p=>p.roomId===2).forEach(p=>p.stats.agi=0);
  s.rooms.push({...s.rooms.find(r=>r.type==='diner'),id:30,col:6,builtAt:now+600000});
  for(const id of [9,10])s.residents.push({...structuredClone(s.residents[0]),id,roomId:null,stats:{...s.residents[0].stats,agi:0}});
  s.residents.push({...structuredClone(s.residents[0]),id:11,roomId:30,away:{kind:'explore'}});
  view.env={events:[{kind:'production',startsAt:now-1,endsAt:now+60000,percent:150}]};
  const p=plan(model(view));assert.ok(p.candidates.some(c=>c.kind==='build'&&c.type==='diner'));
  assert.match(render(p),/餐厅.*预留 1 名/);
});
test('在建生产规划：库存不足以等长升级时，允许预留人手先去更早完工的补救新房',()=>{
  const {state:s,view}=developmentScene();s.rooms.find(r=>r.type==='diner').upgradeAt=now+3*3600000;
  s.residents.filter(p=>p.roomId===2).forEach(p=>p.roomId=5);
  s.residents.push({...structuredClone(s.residents[0]),id:9,roomId:null});s.resources.food=5;
  const p=plan(model(view));assert.ok(p.candidates.some(c=>c.kind==='build'&&c.type==='diner'));
  assert.match(render(p),/不能同时算两处产量/);
});
test('在建生产规划：等待库存不依赖活动加成连续存在，前后有加成但中途空档仍需预留消耗',()=>{
  const {state:s,view}=developmentScene();s.residents.filter(p=>p.roomId===2).forEach(p=>p.stats.agi=0);
  s.rooms.push({...s.rooms.find(r=>r.type==='diner'),id:30,col:6,level:2,upgradeAt:now+3*3600000});
  for(const id of [9,10])s.residents.push({...structuredClone(s.residents[0]),id,roomId:null,stats:{...s.residents[0].stats,agi:0}});
  s.residents.push({...structuredClone(s.residents[0]),id:11,roomId:30,away:{kind:'explore'}});s.resources.food=25;
  view.env={events:[{kind:'production',startsAt:now-1,endsAt:now+60000,percent:150},
    {kind:'production',startsAt:now+2.9*3600000,endsAt:now+4*3600000,percent:150}]};
  const p=plan(model(view));assert.ok(p.candidates.some(c=>c.kind==='build'&&c.type==='diner'));
  assert.match(render(p),/库存缓冲不足/);
});
test('在建生产规划：预计已能补足基础供应时也不追加同类升级，取消工程后再恢复评估',()=>{
  const {state:s,view}=developmentScene();s.residents.filter(p=>p.roomId===2).forEach(p=>p.stats.agi=0);
  s.rooms.push({...s.rooms.find(r=>r.type==='diner'),id:30,col:6,builtAt:now+600000});
  s.residents.push({...structuredClone(s.residents[0]),id:9,roomId:null});
  let p=plan(model(view));assert.equal(p.candidates.some(c=>c.type==='diner'&&['upgrade','build'].includes(c.kind)),false);
  s.rooms=s.rooms.filter(r=>r.id!==30);p=plan(model(view));assert.ok(p.candidates.some(c=>c.type==='diner'&&['upgrade','build'].includes(c.kind)));
});
test('在建生产规划：未来岗位仍容不下额外人手且满层无可升级房间时，保留下挖拓岗建议',()=>{
  const {state:s,view}=developmentScene(),base=s.rooms[0];s.rooms.find(r=>r.type==='scrap').level=3;
  s.rooms.push({...base,id:30,type:'scrap',floor:1,col:6,width:2,builtAt:now+600000},
    {...base,id:21,type:'storage',floor:2,col:5,width:3},{...base,id:22,type:'storage',floor:3,col:3,width:3},
    {...base,id:23,type:'storage',floor:3,col:6,width:2});
  for(let id=9;id<=13;id++)s.residents.push({...structuredClone(s.residents[0]),id,roomId:null});
  const p=plan(model(view)),dig=p.candidates.find(c=>c.kind==='dig');
  assert.ok(dig);assert.match(dig.title,/废料回收站/);
});
test('宿舍规划：基础供应暂缺不应把远期扩宿舍提前为可开工事项',()=>{
  const {state:s,view}=developmentScene();s.residents.filter(p=>p.roomId===2).forEach(p=>p.stats.agi=0);
  const p=plan(model(view),14),house=p.candidates.find(c=>c.kind==='build'&&c.type==='quarters');
  assert.ok(house);assert.ok(house.priority>=70);assert.match(render(p),/后续规划（尚未到开工时机）：.*宿舍/);
});

test('在建生产规划：不同资源的工程共享闲置人手，不能让同一居民同时保证食物和净水',()=>{
  const {state:s,view}=developmentScene();
  for(const type of ['diner','water'])s.rooms.find(r=>r.type===type).upgradeAt=now+3600000;
  s.residents.filter(p=>[2,3].includes(p.roomId)).forEach(p=>p.roomId=5);
  s.residents.push({...structuredClone(s.residents[0]),id:9,roomId:null});
  const before=JSON.stringify(s),p=plan(model(view)),text=render(p);
  assert.equal(p.notes.filter(note=>/完工后.*覆盖供应/.test(note)).length,1,
    '只有一名闲置人选，无法同时在两间房生产；只能为其中一项确认供应覆盖');
  const reservations=[...text.matchAll(/为其空岗预留 (\d+) 名现有闲置成人/g)].reduce((n,match)=>n+Number(match[1]),0);
  assert.equal(reservations,1);assert.equal(JSON.stringify(s),before);
  assert.equal(p.candidates.some(c=>c.type==='scrap'&&c.kind==='build'),false,
    '已为基础供应工程预留的人不能再当成新增回收站的空闲人手');
});

test('在建生产规划：人员够用时分别准备两种供应，只留必要人手而保留剩余回收发展人选',()=>{
  const {state:s,view}=developmentScene();
  for(const type of ['diner','water'])s.rooms.find(r=>r.type===type).upgradeAt=now+3600000;
  s.residents.filter(p=>[2,3].includes(p.roomId)).forEach(p=>p.roomId=5);
  for(const [id,stat] of [[9,'agi'],[10,'per'],[11,'end']])s.residents.push({...structuredClone(s.residents[0]),id,roomId:null,
    stats:{...s.residents[0].stats,agi:0,per:0,end:0,[stat]:17}});
  const p=plan(model(view));assert.equal(p.notes.filter(note=>/完工后.*覆盖供应/.test(note)).length,2);
  assert.match(render(p),/餐厅.*预留 1 名/);assert.match(render(p),/净水.*预留 1 名/);
  const scrap=p.candidates.find(c=>c.type==='scrap'&&c.kind==='build');assert.ok(scrap);
  assert.equal(scrap.economics.gain,17.6,'为两项供应各留一人，剩余回收专长居民仍可支持新建');
});

test('在建生产规划：同等补缺收益先用单项专长，把兼长居民留给另一项供应',()=>{
  const {state:s,view}=developmentScene();
  for(const type of ['diner','water'])s.rooms.find(r=>r.type===type).upgradeAt=now+3600000;
  s.residents.filter(p=>[2,3].includes(p.roomId)).forEach(p=>p.roomId=5);
  s.residents.push({...structuredClone(s.residents[0]),id:9,roomId:null},
    {...structuredClone(s.residents[0]),id:10,roomId:null,stats:{...s.residents[0].stats,agi:6,per:0}});
  const p=plan(model(view));
  assert.equal(p.notes.filter(note=>/完工后.*覆盖供应/.test(note)).length,2,
    '餐厅单项人选13.2/小时、兼长居民净水12/小时，可以同时满足两项供应准备线');
});

test('在建生产规划：不同工程争用唯一人手时先补基础供应，取消工程后释放预留',()=>{
  const {state:s,view}=developmentScene();
  s.rooms.find(r=>r.type==='diner').upgradeAt=now+3600000;
  s.residents.filter(p=>p.roomId===2).forEach(p=>p.roomId=5);
  s.rooms.push({...s.rooms.find(r=>r.type==='scrap'),id:30,col:6,builtAt:now+600000});
  s.residents.push({...structuredClone(s.residents[0]),id:9,roomId:null});
  let p=plan(model(view));assert.match(render(p),/餐厅.*预留 1 名/);assert.match(render(p),/回收站.*预留 0 名/);
  assert.equal(p.candidates.some(c=>c.type==='scrap'&&c.kind==='build'),false);
  s.rooms.find(r=>r.type==='diner').upgradeAt=null;
  s.residents.filter(p=>[3,4].includes(p.id)).forEach(p=>p.roomId=2);
  p=plan(model(view));assert.match(render(p),/回收站.*预留 1 名/);
});

test('在建生产规划：库存不足的补救只借用本项预留人选，不挪用另一资源已需的人手',()=>{
  const {state:s,view}=developmentScene();
  for(const type of ['diner','water'])s.rooms.find(r=>r.type===type).upgradeAt=now+3*3600000;
  s.residents.filter(p=>[2,3].includes(p.roomId)).forEach(p=>p.roomId=5);
  s.residents.push({...structuredClone(s.residents[0]),id:9,roomId:null});
  s.resources.food=5;s.resources.water=5;
  const p=plan(model(view)),builds=p.candidates.filter(c=>c.kind==='build'&&['diner','water'].includes(c.type));
  assert.equal(builds.length,1);assert.equal(builds[0].type,'diner');
  assert.match(render(p),/净水.*仍未达到.*供应准备线/);
});
test('下挖规划：楼层虽满但现有升级可以扩容时不挖，没有待建需求也不为了空位下挖',()=>{
  const {state:s,view}=developmentScene(),base=s.rooms[0];
  s.rooms.push({...base,id:20,type:'storage',floor:1,col:6,width:2},{...base,id:21,type:'storage',floor:2,col:5,width:3},
    {...base,id:22,type:'storage',floor:3,col:3,width:3},{...base,id:23,type:'storage',floor:3,col:6,width:2});
  let p=plan(model(view),14);assert.equal(p.candidates.some(c=>c.kind==='dig'),false);
  assert.match(render(p),/先利用现有房间.*升级/);
  s.rooms.forEach(r=>r.level=3);p=plan(model(view),14);
  assert.equal(p.candidates.some(c=>c.kind==='dig'),false);assert.match(render(p),/没有必须新增/);
});

test('下挖规划：升级费用超过完工后库存容量时，不以无法攒够资源的升级阻止必要拓展',()=>{
  const {state:s,view}=developmentScene(),base=s.rooms[0];s.depth=2;
  s.rooms=s.rooms.filter(r=>r.floor<=2);s.rooms.find(r=>r.type==='quarters').level=2;
  s.rooms.push({...base,id:20,type:'medbay',floor:1,col:6,width:2},
    {...base,id:21,type:'medbay',floor:2,col:5,width:3});
  s.residents.forEach(p=>{p.stats.str=17;p.stats.agi=17;p.stats.per=17;});
  for(let id=9;id<=17;id++)s.residents.push({...structuredClone(s.residents[0]),id,roomId:5,adultAt:now+3600000});
  s.resources.scrap=1000;s.resources.parts=45;
  const before=JSON.stringify(s),m=model(view),p=plan(m,20);
  const upgrade=p.candidates.find(c=>c.type==='quarters'&&c.kind==='upgrade');
  assert.equal(m.caps.scrap,2100);assert.equal(upgrade.cost.scrap,2160);
  assert.match(upgrade.blocks.join(' '),/超过.*库存容量/);
  assert.equal(p.next.kind,'dig');assert.equal(p.next.status,'ready');
  assert.match(p.next.title,/宿舍/);assert.equal(p.candidates.find(c=>c.kind==='dig').cost.scrap,559);
  assert.equal(JSON.stringify(s),before);
});

test('下挖规划：未完成工程将补足库存容量时继续等升级，不因当前容量暂缺而另挖一层',()=>{
  const {state:s,view}=developmentScene(),base=s.rooms[0];s.depth=2;
  s.rooms=s.rooms.filter(r=>r.floor<=2);s.rooms.find(r=>r.type==='quarters').level=2;
  s.rooms.push({...base,id:20,type:'storage',floor:1,col:6,width:2,builtAt:now+600000},
    {...base,id:21,type:'medbay',floor:2,col:5,width:3});
  s.residents.forEach(p=>{p.stats.str=17;p.stats.agi=17;p.stats.per=17;});
  for(let id=9;id<=17;id++)s.residents.push({...structuredClone(s.residents[0]),id,roomId:5,adultAt:now+3600000});
  s.resources.scrap=1000;s.resources.parts=45;
  const m=model(view),p=plan(m,20),upgrade=p.candidates.find(c=>c.type==='quarters'&&c.kind==='upgrade');
  assert.equal(m.caps.scrap,2100);assert.equal(upgrade.cost.scrap,2160);
  assert.match(upgrade.blocks.join(' '),/已开工工程.*容量尚未生效/);
  assert.equal(p.candidates.some(c=>c.kind==='dig'),false);
  assert.equal(p.next.kind,'upgrade');assert.equal(p.next.status,'blocked');
});

test('升级材料规划：超过可达到库存容量的升级不成为新建工坊的理由',()=>{
  const {state:s,view}=developmentScene(),base=s.rooms[0];s.depth=2;
  s.rooms=s.rooms.filter(r=>r.floor<=2);s.rooms.find(r=>r.type==='quarters').level=2;
  s.rooms.push({...base,id:20,type:'medbay',floor:1,col:6,width:2},
    {...base,id:21,type:'medbay',floor:2,col:5,width:3});
  s.residents.forEach(p=>{p.stats.str=17;p.stats.agi=17;p.stats.per=17;});
  for(let id=9;id<=17;id++)s.residents.push({...structuredClone(s.residents[0]),id,roomId:5,adultAt:now+3600000});
  s.resources.scrap=1000;s.resources.parts=0;
  const p=plan(model(view),20);
  assert.match(p.next.title,/宿舍/);assert.equal(p.next.kind,'dig');
  assert.doesNotMatch(render(p),/为工坊腾出空间|备选升级至少还缺/);
  assert.equal(p.candidates.find(c=>c.type==='quarters'&&c.kind==='upgrade').shortage.parts,45,
    '不可行的备选升级仍如实列出材料费用，只是不据此提前发展工坊');
});

test('发展规划：预留外出人员归来后的供应，原生仍登记占位时不能建议直接补员',()=>{
  const {state:s,view}=developmentScene();
  for(let i=9;i<=30;i++)s.residents.push({...s.residents[0],id:i,name:`外出居民${i}`,away:{kind:'explore'},
    roomId:i<11?2:null,adultAt:i===30?now+3600000:0});
  const p=plan(model(view),14),food=p.candidates.find(c=>c.type==='diner');
  assert.ok(food);assert.ok(food.priority<30);assert.match(p.notes.join(' '),/外出居民归来/);
  s.residents.filter(r=>r.roomId===2).forEach(r=>r.away={kind:'explore'});
  const occupied=plan(model(view),14);
  assert.equal(occupied.candidates.some(c=>c.kind==='staff'&&c.type==='diner'),false);
  assert.match(occupied.notes.join(' '),/外出居民.*占位.*不能直接补员/);
  s.residents.filter(r=>r.roomId===2).forEach(r=>r.roomId=null);
  const vacant=plan(model(view),14);
  assert.equal(vacant.candidates.some(c=>c.kind==='staff'&&c.type==='diner'),false,'外出人选不能立即补空岗');
  assert.match(vacant.notes.join(' '),/餐厅有 2 个空岗.*空岗不作为/);
  s.residents.push({...s.residents[0],id:99,name:'闲置成人',roomId:null,away:null});
  assert.match(plan(model(view),14).candidates.find(c=>c.kind==='staff'&&c.type==='diner').benefit,/已有 2 个空岗/);
});
test('快速发展：无人可补的回收空岗不能阻止有收益的升级，基础岗位不要求填满',()=>{
  const {state:s,view}=developmentScene();
  s.residents=s.residents.filter(p=>![2,4,6,8].includes(p.id));
  s.resources.scrap=300;
  const p=plan(model(view),4);
  assert.equal(p.candidates.some(c=>c.kind==='staff'),false);
  assert.equal(p.next.kind,'upgrade');assert.equal(p.next.type,'scrap');assert.equal(p.next.status,'ready');
  assert.match(p.notes.join(' '),/空岗.*不作为.*前置/);
});
test('发展规划：优先现有空岗；额外空房不凭空增产，不抢培养感情的闲置人选',()=>{
  const {state:s,view}=developmentScene();s.residents[7].roomId=null;
  let p=plan(model(view));assert.equal(p.candidates[0].kind,'staff');assert.equal(p.candidates[0].type,'scrap');
  assert.equal(p.candidates.some(c=>c.type==='scrap'&&c.kind==='build'),false);
  s.residents.push({...s.residents[0],id:20,roomId:null,romance:{partnerId:21}});s.residents[7].roomId=4;
  p=plan(model(view));assert.equal(p.candidates.some(c=>c.type==='scrap'&&c.kind==='build'),false);
});
test('发展规划：三级升级计入零件与整间停产工期，新增收益按等级倍率计算',()=>{
  const {state:s,view}=developmentScene();s.rooms.find(r=>r.id===4).level=2;
  const c=plan(model(view)).candidates.find(c=>c.kind==='upgrade'&&c.type==='scrap');
  assert.equal(c.cost.scrap,480);assert.equal(c.cost.parts,15);assert.equal(c.hours,3);assert.equal(c.shortage.parts,15);
  assert.match(c.benefit,/9.6 废料\/小时/);assert.match(c.benefit,/期间停产/);
});
test('发展规划回本：比较升级投入、零件耗料和停产损失，不只选择表面增产最高的回收站',()=>{
  const {state:s,view}=developmentScene();s.rooms.find(r=>r.id===4).level=2;
  s.rooms.push({...s.rooms.find(r=>r.id===4),id:7,level:1,floor:3,col:3});
  s.residents.push(...[9,10].map(id=>({...structuredClone(s.residents[0]),id,roomId:7,stats:{...s.residents[0].stats,end:0}})));
  const c=plan(model(view)).candidates.find(c=>c.kind==='upgrade'&&c.type==='scrap');
  assert.equal(c.id,7,'低一级回收站增产较小，但更快赚回投入');
  assert.equal(c.economics.gain,4);assert.equal(c.economics.lostScrap,8);
  assert.equal(c.economics.materialScrap,200);assert.equal(c.economics.paybackHours,53);
  assert.match(render(plan(model(view))),/回本约 53.0 小时/);
});
test('升级可行性：最高增产餐厅停产库存不够时，选择库存足够的另一间，不改原状态',()=>{
  const {state:s,view}=developmentScene();s.rooms.find(r=>r.type==='quarters').level=2;
  s.rooms.push({...s.rooms.find(r=>r.id===2),id:30,floor:3,col:3});
  s.residents.filter(p=>p.roomId===2).forEach(p=>p.stats.agi=1);
  s.residents.filter(p=>p.roomId===3).forEach(p=>p.stats.per=17);
  for(const id of [9,10])s.residents.push({...structuredClone(s.residents[0]),id,roomId:30,stats:{...s.residents[0].stats,agi:0}});
  for(let id=11;id<=16;id++)s.residents.push({...structuredClone(s.residents[0]),id,roomId:5,adultAt:now+3600000});
  s.resources.food=39;s.resources.scrap=500;
  const before=JSON.stringify(s),p=plan(model(view),16),c=p.candidates.find(c=>c.kind==='upgrade'&&c.type==='diner');
  assert.equal(c.id,30,'主餐厅停产需要40库存，另一间需要38.4，现有39应选择后者');
  assert.deepEqual(Array.from(c.blocks),[]);assert.equal(c.cost.scrap,250);
  assert.match(render(p),/第 1 层餐厅升至 2 级暂未满足条件.*食物需至少 40.*本轮改评估第 3 层餐厅/);
  assert.equal(p.next.type,'diner');assert.equal(p.next.status,'ready');assert.equal(JSON.stringify(s),before);
  s.resources.food=40;
  assert.equal(plan(model(view),16).candidates.find(c=>c.kind==='upgrade'&&c.type==='diner').id,2,
    '库存补足后恢复优先选择增产较高的房间');
  s.resources.food=37;
  const blocked=plan(model(view),16),only=blocked.candidates.filter(c=>c.kind==='upgrade'&&c.type==='diner');
  assert.equal(only.length,1);assert.equal(only[0].id,2);assert.equal(blocked.next.status,'blocked');
  assert.match(only[0].blocks.join(' '),/停产期间食物需至少 40 库存/,
    '全部候选都缺储备时保留原因，不以寻找替代方案绕过供应限制');
});

test('升级可行性：回本最快的宽回收站耗电余量不足时，保留可供电的小房间升级',()=>{
  const {state:s,view}=developmentScene(),scrap=s.rooms.find(r=>r.id===4);
  scrap.width=3;s.rooms.find(r=>r.type==='quarters').level=2;
  s.rooms.push({...scrap,id:30,width:1,floor:3,col:3});
  s.residents.filter(p=>p.roomId===1).forEach(p=>p.stats.str=1);
  s.residents.filter(p=>p.roomId===2).forEach(p=>p.stats.agi=17);
  s.residents.filter(p=>p.roomId===3).forEach(p=>p.stats.per=17);
  s.residents.filter(p=>p.roomId===4).forEach(p=>p.stats.end=17);
  for(let id=9;id<=12;id++)s.residents.push({...structuredClone(s.residents[0]),id,roomId:4,stats:{...s.residents[0].stats,end:17}});
  for(const id of [13,14])s.residents.push({...structuredClone(s.residents[0]),id,roomId:30,stats:{...s.residents[0].stats,end:0}});
  s.resources.scrap=1000;
  const before=JSON.stringify(s),p=plan(model(view),14),c=p.candidates.find(c=>c.kind==='upgrade'&&c.type==='scrap');
  assert.equal(c.id,30);assert.deepEqual(Array.from(c.blocks),[]);assert.equal(c.economics.paybackHours,53);
  assert.equal(p.next.type,'scrap');assert.equal(p.next.status,'ready');assert.equal(JSON.stringify(s),before);
  s.residents.filter(p=>p.roomId===1).forEach(p=>p.stats.str=5);
  assert.equal(plan(model(view),14).candidates.find(c=>c.kind==='upgrade'&&c.type==='scrap').id,4,
    '供电改善后恢复选择更快回本的宽房间');
  s.rooms.push({...scrap,id:40,type:'storage',floor:2,col:5,width:1,builtAt:now+600000},
    {...scrap,id:41,type:'storage',floor:2,col:6,width:1,builtAt:now+600000});
  const blocked=plan(model(view),14),candidates=blocked.candidates.filter(c=>c.kind==='upgrade'&&c.type==='scrap');
  assert.equal(candidates.length,1);assert.equal(candidates[0].id,4);
  assert.ok(candidates[0].blocks.includes('先等一个施工名额空出'));assert.equal(blocked.next.status,'blocked');
});

test('发展规划回本：三级所需零件按6废料计入投入，工期内原产量作为机会损失',()=>{
  const {state:s,view}=developmentScene();s.rooms.find(r=>r.id===4).level=2;
  const c=plan(model(view)).candidates.find(c=>c.kind==='upgrade'&&c.type==='scrap');
  assert.equal(c.economics.materialScrap,570);assert.equal(c.economics.lostScrap,72);
  assert.ok(Math.abs(c.economics.paybackHours-69.875)<1e-9);
  assert.match(c.benefit,/不含攒料/);assert.match(c.benefit,/停产损失/);
});
test('零件准备时机：远期宿舍升级的材料缺口不提前触发工坊建设',()=>{
  const {state:s,view}=developmentScene();s.rooms.find(r=>r.type==='quarters').level=2;
  s.rooms.find(r=>r.type==='scrap').level=3;s.resources.scrap=1000;
  const before=JSON.stringify(s),p=plan(model(view),20);
  const housing=p.candidates.find(c=>c.type==='quarters'&&c.kind==='upgrade');
  assert.ok(housing.priority>=70);assert.equal(housing.shortage.parts,45);
  assert.equal(p.next.status,'waiting');assert.match(p.next.title,/先发展人口/);
  assert.equal(p.candidates.some(c=>c.type==='workshop'),false);
  assert.doesNotMatch(render(p),/备选升级至少还缺|另外消耗 270/);
  assert.equal(JSON.stringify(s),before);
  s.rooms.find(r=>r.type==='scrap').level=2;
  const current=plan(model(view),20);
  assert.ok(current.candidates.some(c=>c.type==='workshop'));
  assert.match(render(current),/备选升级至少还缺 15 零件/);
  assert.doesNotMatch(render(current),/备选升级至少还缺 45 零件/,
    '出现当前回收升级需求时只准备它的15零件，不把远期宿舍的45零件提前算入');
});

test('零件准备时机：新建回收站更优时不为备选升级提前造工坊，方案改变后恢复材料规划',()=>{
  const {state:s,view}=developmentScene();s.rooms.find(r=>r.type==='scrap').level=2;
  s.residents.push({...structuredClone(s.residents[0]),id:9,roomId:null,stats:{...s.residents[0].stats,end:17}});
  const before=JSON.stringify(s),p=plan(model(view)),build=p.candidates.find(c=>c.type==='scrap'&&c.kind==='build'),
    upgrade=p.candidates.find(c=>c.type==='scrap'&&c.kind==='upgrade');
  assert.ok(build.economics.paybackHours<upgrade.economics.paybackHours);
  assert.equal(upgrade.shortage.parts,15);assert.equal(build.cost.scrap,96);
  assert.equal(p.next.type,'scrap');assert.equal(p.next.kind,'build');assert.equal(p.next.status,'ready');
  assert.equal(p.candidates.some(c=>c.type==='workshop'),false);assert.equal(JSON.stringify(s),before);
  s.resources.scrap=50;
  const saving=plan(model(view));assert.equal(saving.next.type,'scrap');assert.equal(saving.next.status,'saving');
  assert.equal(saving.candidates.some(c=>c.type==='workshop'),false,'为优先新房攒料，不改为攒更多废料先造工坊');
  s.residents.pop();
  const changed=plan(model(view));assert.equal(changed.next.type,'workshop');
  assert.match(render(changed),/备选升级至少还缺 15 零件/);
});

test('发展规划零件：缺工坊时给出真实建造前提和转化成本，备选升级不累加需求',()=>{
  const {state:s,view}=developmentScene();s.rooms.find(r=>r.id===4).level=2;view.progress.level=4;
  const p=plan(model(view)),workshop=p.candidates.find(c=>c.kind==='build'&&c.type==='workshop');
  assert.ok(workshop);assert.equal(workshop.cost.scrap,500);assert.equal(workshop.hours,1/6);
  assert.ok(workshop.blocks.includes('避难所 5 级解锁'));
  assert.match(render(p),/备选升级至少还缺 15 零件/);assert.match(render(p),/每生产 1 零件消耗 6 废料/);
  assert.match(render(p),/另外消耗 90 废料/);assert.match(workshop.benefit,/确认.*人选/);
  s.residents[7].roomId=null;
  const staffed=plan(model(view)).candidates.find(c=>c.kind==='build'&&c.type==='workshop');
  assert.match(staffed.benefit,/约产 0.6 零件\/小时/);assert.match(staffed.benefit,/消耗 3.6 废料\/小时/);
  s.residents[7].roomId=4;
  s.rooms.find(r=>r.type==='quarters').level=2;s.resources.parts=5;
  const alternatives=plan(model(view),20);assert.match(render(alternatives),/备选升级至少还缺 10 零件/);
  assert.match(render(alternatives),/另外消耗 60 废料/);
  assert.doesNotMatch(render(alternatives),/至少还缺 50 零件/);
});
test('发展规划零件：已有工坊施工先等，空岗按选定工程补员，有产出时按实际速度等待',()=>{
  const {state:s,view}=developmentScene();s.rooms.find(r=>r.id===4).level=2;
  const workshop={...s.rooms[0],id:30,type:'workshop',floor:1,col:6,builtAt:now+600000};s.rooms.push(workshop);
  let p=plan(model(view));assert.equal(p.candidates.some(c=>c.type==='workshop'),false);
  assert.match(render(p),/工坊.*施工.*先等/);
  workshop.builtAt=0;p=plan(model(view));
  assert.equal(p.candidates.some(c=>c.type==='workshop'&&c.kind==='staff'),false,'空岗不能成为抢占实际工程的独立候选');
  assert.match(render(p),/现有工坊有 2 个空岗；仅当本轮选定工程需要零件时安排值班/);
  assert.equal(p.partsProject.id,4,'备选回收站升级的材料需求仍须保留');
  assert.equal(p.candidates.some(c=>c.type==='workshop'&&c.kind==='build'),false);
  s.residents.push({...s.residents[0],id:20,name:'工坊值班',roomId:30});
  p=plan(model(view));assert.match(render(p),/当前工坊约 0.6 零件\/小时/);assert.match(render(p),/约需 25.0 小时/);
  assert.equal(p.candidates.some(c=>c.type==='workshop'&&c.kind==='build'),false);
  workshop.unpowered=true;p=plan(model(view));assert.match(render(p),/先恢复现有工坊/);
  assert.equal(p.candidates.some(c=>c.type==='workshop'),false);assert.doesNotMatch(render(p),/约需 25.0 小时/);
  s.resources.parts=15;p=plan(model(view));assert.equal(p.candidates.some(c=>c.type==='workshop'),false);
  assert.doesNotMatch(render(p),/备选升级至少还缺|当前工坊约/);
});
test('发展规划零件：空房无产出、外出占位不当空岗，补料时间保留废料不足条件',()=>{
  const {state:s,view}=developmentScene();s.rooms.find(r=>r.id===4).level=2;
  const workshop={...s.rooms[0],id:30,type:'workshop',floor:1,col:6};s.rooms.push(workshop);
  for(let id=20;id<22;id++)s.residents.push({...s.residents[0],id,name:'工坊人员'+id,roomId:30,away:{kind:'explore'}});
  let p=plan(model(view));assert.equal(p.candidates.some(c=>c.type==='workshop'),false);
  assert.match(render(p),/工坊岗位.*外出.*等待归来/);
  s.residents.at(-1).away=null;s.resources.scrap=1;
  p=plan(model(view));assert.match(render(p),/另外消耗 90 废料/);assert.match(render(p),/废料不足.*89/);
  assert.match(render(p),/持续供料和收取/);
});
test('发展规划医疗：开启生产或训练不隐藏缺针建议，也不把手动建议变成自动工程',()=>{
  const {state:s,view}=developmentScene();s.residents[0].hp=25;s.resources.scrap=1500;
  const campaign={enabled:true,projects:[],reserved:[],constructionPolicy:{build:true,budgetMode:'stock'}};
  const manual=plan(model(view),14,campaign);
  assert.equal(manual.medicalAdvice.type,'medbay');assert.match(render(manual),/手动医疗建议.*医务室/);
  assert.equal(manual.candidates.some(c=>c.type==='medbay'),false);
  assert.equal(manual.constructionBasis.requestedProduction.includes('medbay'),false);
  assert.notEqual(manual.next.project?.type,'medbay');
  const active=plan(model(view),14,{...campaign,medical:true});
  assert.equal(active.medicalAdvice,undefined);assert.doesNotMatch(render(active),/手动医疗建议/);
});

test('发展规划医疗：只有已知在家伤员且无针时准备医务室，列出建造前提且不改状态',()=>{
  const {state:s,view}=developmentScene();s.residents[0].hp=25;view.progress.level=2;
  const before=JSON.stringify(view),p=plan(model(view)),medical=p.candidates.find(c=>c.type==='medbay');
  assert.ok(medical);assert.equal(medical.kind,'build');assert.equal(medical.cost.scrap,300);assert.equal(medical.hours,1/6);
  assert.equal(medical.shortage.scrap,200);assert.ok(medical.blocks.includes('避难所 3 级解锁'));
  assert.match(render(p),/在家 1 名伤员.*治疗针不足/);assert.match(render(p),/有人值班时伤员恢复更快/);
  assert.match(medical.benefit,/智力.*人选/);assert.equal(JSON.stringify(view),before);
  for(const change of [()=>s.resources.stimpak=1,()=>s.residents[0].hp=100,()=>s.residents[0].hp=null,
    ()=>s.residents[0].hp=101,()=>s.residents[0].away={kind:'explore'},()=>s.residents[0].deadAt=now-1]){
    const next=developmentScene();next.state.residents[0].hp=25;
    s.resources.stimpak=0;s.residents[0]={...next.state.residents[0]};change();
    const advice=plan(model(view));assert.equal(advice.candidates.some(c=>c.type==='medbay'),false);
    assert.doesNotMatch(render(advice),/先准备医疗供应/);
  }
});

test('发展规划医疗：先用现有医务室与已存整批，缺员和持续生产分别提示且不重复建造',()=>{
  const {state:s,view}=developmentScene();s.residents[0].hp=25;
  const medbay={...s.rooms[0],id:30,type:'medbay',floor:1,col:6,stored:1.5};s.rooms.push(medbay);
  let p=plan(model(view));assert.equal(p.candidates.find(c=>c.type==='medbay')?.kind,'staff');
  assert.match(render(p),/已有 2 个空岗.*智力/);assert.doesNotMatch(render(p),/已存整批/);
  // 其他在建医务室不阻止先使用现有空岗。
  s.rooms.push({...medbay,id:31,floor:2,col:5,builtAt:now+600000});
  assert.equal(plan(model(view)).candidates.find(c=>c.type==='medbay')?.kind,'staff');
  medbay.stored=2;p=plan(model(view));assert.match(render(p),/医务室已存整批治疗针.*核对领取/);
  assert.equal(p.candidates.some(c=>c.type==='medbay'),false);
  medbay.stored=0;s.residents.push({...s.residents[1],id:20,name:'医务室值班',roomId:30});
  p=plan(model(view));assert.match(render(p),/当前医务室约 0.5 治疗针\/小时/);
  assert.equal(p.candidates.some(c=>c.type==='medbay'),false);
  s.resources.stimpak=1;p=plan(model(view));assert.doesNotMatch(render(p),/当前医务室约|先准备医疗供应/);
});

test('发展规划医疗：外出占位不当空岗，工程及停产先恢复，基础供应仍优先',()=>{
  const {state:s,view}=developmentScene();s.residents[0].hp=25;
  const medbay={...s.rooms[0],id:30,type:'medbay',floor:1,col:6};s.rooms.push(medbay);
  for(let id=20;id<22;id++)s.residents.push({...s.residents[1],id,name:'外出医务人员'+id,roomId:30,away:{kind:'explore'}});
  let p=plan(model(view));assert.equal(p.candidates.some(c=>c.type==='medbay'),false);
  assert.match(render(p),/医务室岗位.*外出.*等待归来/);
  medbay.builtAt=now+600000;p=plan(model(view));assert.match(render(p),/医务室.*施工.*先等/);
  medbay.builtAt=0;medbay.upgradeAt=now+600000;p=plan(model(view));assert.match(render(p),/医务室.*升级.*先等/);
  medbay.upgradeAt=null;medbay.unpowered=true;p=plan(model(view));assert.match(render(p),/先恢复现有医务室/);
  medbay.unpowered=false;medbay.incident={kind:'fire'};p=plan(model(view));assert.match(render(p),/先恢复现有医务室/);
  assert.equal(p.candidates.some(c=>c.type==='medbay'),false);
  s.rooms=s.rooms.filter(r=>r.id!==30);s.residents=s.residents.filter(p=>p.id<20);
  s.residents.filter(p=>p.roomId===1).forEach(p=>p.roomId=null);
  p=plan(model(view));const medical=p.candidates.find(c=>c.type==='medbay');
  assert.ok(medical.blocks.some(b=>/电力余量不足/.test(b)));assert.equal(p.candidates[0].type,'power');
  delete s.rooms[0].col;p=plan(model(view));assert.equal(p.candidates.some(c=>c.type==='medbay'),false);
  assert.match(render(p),/布局资料不完整/);assert.match(render(p),/先准备医疗供应/);
});

test('发展规划：基础供应升级必须覆盖停产与两小时储备',()=>{
  const {state:s,view}=developmentScene();s.residents=s.residents.filter(p=>p.roomId!==2||p.id===3);
  s.residents.find(p=>p.id===3).stats={...s.residents[2].stats,agi:0};s.resources.food=1;
  const c=plan(model(view)).candidates.find(c=>c.kind==='upgrade'&&c.type==='diner');
  assert.ok(c.blocks.some(x=>/停产期间食物需至少 21 库存/.test(x)));assert.match(render(plan(model(view))),/先决条件/);
});
test('发展规划：人口含外出、儿童和待产，已在施工的宿舍预留容量',()=>{
  const {state:s,view}=developmentScene();s.residents[0].away={};s.residents[1].adultAt=now+3600000;s.births=[{dueAt:now+600000,roomId:5}];
  s.rooms.push({...s.rooms[0],id:30,type:'quarters',floor:2,col:5,width:1,builtAt:now+600000});
  const p=plan(model(view),14);assert.equal(p.population,9);assert.equal(p.capacity,12);assert.equal(p.committedCapacity,16);
  assert.equal(p.candidates.some(c=>c.type==='quarters'),false);
});
test('发展规划生育床位：感情关系预留出生名额，单方回执不漏算，转为待产或出生后不重复计算',()=>{
  const {state:s,view}=developmentScene();s.rooms.find(r=>r.type==='quarters').width=2;
  for(const [i,other] of [[6,8],[7,7]])Object.assign(s.residents[i],{roomId:5,romance:{partnerId:other}});
  let p=plan(model(view),8);
  assert.equal(p.population,8);assert.equal(p.target,9);assert.equal(p.reservedBirths,1);assert.equal(p.requestedTarget,8);
  assert.ok(p.candidates.some(c=>c.type==='quarters'));assert.match(render(p),/设置目标 8.*规划容量至少 9/);
  assert.match(render(p),/培养感情.*预留 1/);
  s.residents[7].romance=null;p=plan(model(view),8);assert.equal(p.target,9);assert.equal(p.reservedBirths,1);
  s.births=[{roomId:5,parents:[7,8],dueAt:now+3600000}];p=plan(model(view),8);
  assert.equal(p.population,9);assert.equal(p.target,9);assert.equal(p.reservedBirths,0);
  s.births=[];s.residents[6].romance=null;
  s.residents.push({...s.residents[0],id:9,name:'孩子',roomId:5,adultAt:now+3600000});p=plan(model(view),8);
  assert.equal(p.population,9);assert.equal(p.target,9);assert.equal(p.reservedBirths,0);
});
test('发展规划生育床位：恢复与出生预留合并，已开工容量够用时不重复建议扩建',()=>{
  const {state:s,view}=developmentScene();s.rooms.find(r=>r.type==='quarters').width=2;
  for(const [i,other] of [[6,8],[7,7]])Object.assign(s.residents[i],{roomId:5,romance:{partnerId:other}});
  s.residents.push({...s.residents[0],id:9,name:'等待救回',roomId:null,deadAt:now-60000,hp:0});
  s.rooms.push({...s.rooms[0],id:30,type:'quarters',floor:2,col:4,width:1,builtAt:now+600000});
  let p=plan(model(view),8);assert.equal(p.target,10);assert.equal(p.requestedTarget,8);assert.equal(p.committedCapacity,12);
  assert.equal(p.candidates.some(c=>c.type==='quarters'),false);
  s.rooms=s.rooms.filter(r=>r.id!==30);p=plan(model(view),8);
  assert.equal(p.target,10);assert.ok(p.candidates.some(c=>c.type==='quarters'));assert.match(render(p),/设置目标 8.*规划容量至少 10/);
  p=plan(model(view),null);assert.equal(p.requestedTarget,null);assert.equal(p.target,10);assert.match(render(p),/人口目标未设置.*规划容量至少 10/);
});

test('同宿舍生育规划：一对待产和另一对培养感情分别计数，口粮与床位不因同房漏算',()=>{
  const {state:s,view}=developmentScene();
  for(const [i,other] of [[6,8],[7,7]])Object.assign(s.residents[i],{roomId:5,romance:{partnerId:other}});
  s.births=[{roomId:5,parents:[3,4],dueAt:now+3600000}];
  const before=JSON.stringify(s),p=plan(model(view),8);
  assert.equal(p.population,9);assert.equal(p.reservedBirths,1);assert.equal(p.target,10);
  assert.match(render(p),/另预留 1 个出生名额/);assert.equal(JSON.stringify(s),before);
});

test('同宿舍生育规划：只按完整父母编号合并感情与待产，父母顺序或当前位置不影响匹配',()=>{
  const {state:s,view}=developmentScene();
  for(const [i,other] of [[6,8],[7,7]])Object.assign(s.residents[i],{roomId:5,romance:{partnerId:other}});
  for(const parents of [[7,8],[8,7]]){
    s.births=[{roomId:5,parents,dueAt:now+3600000}];
    assert.equal(plan(model(view),8).reservedBirths,0);
    s.residents[6].roomId=4;assert.equal(plan(model(view),8).reservedBirths,0);
    s.residents[6].roomId=5;
  }
});

test('同宿舍生育规划：缺失或异常父母资料不凭房间消掉名额，资料补齐后自动合并',()=>{
  const {state:s,view}=developmentScene();s.residents[6].roomId=5;s.residents[6].romance={partnerId:8};
  for(const parents of [undefined,null,[],[7],[7,7],[7,'8'],[7,8,9],[3,4]]){
    s.births=[{roomId:5,parents,dueAt:now+3600000}];
    const p=plan(model(view),8);assert.equal(p.reservedBirths,1);assert.equal(p.target,10);
  }
  s.births[0].parents=[8,7];const p=plan(model(view),8);
  assert.equal(p.reservedBirths,0);assert.equal(p.target,9);
});

test('发展规划人口恢复：倒下人员计入未来口粮，当前消耗与生产仍只按实际状态',()=>{
  const {state:s,view}=developmentScene();
  s.residents.filter(p=>p.roomId===2).forEach(p=>p.stats={...p.stats,agi:3});
  const baseline=model(view);assert.ok(baseline.production.food>=baseline.demand.food*1.2);
  for(let id=9;id<=12;id++)s.residents.push({...s.residents[0],id,name:'倒下'+id,roomId:1,deadAt:now-60000,hp:0});
  const m=model(view),p=plan(m,14),food=p.candidates.find(c=>c.type==='diner');
  assert.ok(food&&food.priority<30);assert.equal(p.population,8);assert.equal(p.recovering,4);
  assert.deepEqual(m.demand,baseline.demand);assert.deepEqual(m.production,baseline.production);
  assert.match(render(p),/倒下.*4.*预留/);
});
test('发展规划人口恢复：期限过后记录仍在就保留床位，救回不重复计算，记录移除才释放',()=>{
  const {state:s,view}=developmentScene();s.rooms.find(r=>r.type==='quarters').width=2;
  for(let id=9;id<=10;id++)s.residents.push({...s.residents[0],id,name:'倒下'+id,roomId:null,deadAt:now-25*3600000,hp:0});
  let p=plan(model(view),8);assert.equal(p.population,8);assert.equal(p.recovering,2);assert.equal(p.target,10);
  assert.ok(p.candidates.some(c=>c.type==='quarters'));
  Object.assign(s.residents.find(p=>p.id===9),{deadAt:null,hp:100});
  p=plan(model(view),8);assert.equal(p.population,9);assert.equal(p.recovering,1);assert.equal(p.target,10);
  s.residents=s.residents.filter(p=>p.id!==10);p=plan(model(view),8);
  assert.equal(p.population,9);assert.equal(p.recovering,0);assert.equal(p.target,9);
});
test('发展规划：施工名额与电力不足写明前提，未解锁仓库不能当作可建',()=>{
  const {state:s,view}=developmentScene();s.resources.scrap=3900;view.progress.level=1;
  s.rooms.find(r=>r.type==='power').unpowered=true;
  s.rooms.push({...s.rooms[0],id:30,type:'training',floor:2,col:5,builtAt:now+600000},
    {...s.rooms[0],id:31,type:'medbay',floor:3,col:3,builtAt:now+600000});
  fillEquipment(view);
  const c=plan(model(view)).candidates.find(c=>c.type==='storage'&&c.kind==='build');
  assert.ok(c.blocks.some(x=>x.includes('施工名额')));assert.ok(c.blocks.some(x=>x.includes('电力余量不足')));
  assert.ok(c.blocks.some(x=>x.includes('2 级解锁')));
});

test('发展规划：在建房间完工后的耗电先预留，完工后不重复计入，发电站本身不耗电',()=>{
  const {state:s,view}=developmentScene();
  s.residents.filter(p=>p.roomId===1).forEach(p=>{p.stats={...p.stats,str:0};p.happiness=0;});
  const added={...s.rooms[0],id:30,type:'workshop',floor:2,col:5,width:3,builtAt:now+600000};s.rooms.push(added);
  const candidate=()=>plan(model(view),14).candidates.find(c=>c.type==='quarters'&&c.kind==='build');
  assert.ok(candidate().blocks.some(x=>x.includes('电力余量不足')),'已开工工坊不能被当作没有未来耗电');
  assert.match(render(plan(model(view),14)),/已在施工.*3.*电力/);
  added.type='power';
  assert.equal(candidate().blocks.some(x=>x.includes('电力余量不足')),false,'在建发电站本身不预留耗电');
  added.type='workshop';added.builtAt=now;
  s.residents.filter(p=>p.roomId===1).forEach(p=>{p.happiness=100;}); // 12/h supports (8 + 0.5)*1.2, not a duplicate 3/h reservation.
  assert.equal(candidate().blocks.some(x=>x.includes('电力余量不足')),false,'完工后的耗电已在当前需求中，不再加一次');
});

test('发展规划：已提交升级预留新增耗电，完成后按新等级计算',()=>{
  const {state:s,view}=developmentScene();
  s.residents.filter(p=>p.roomId===1).forEach(p=>{p.stats={...p.stats,str:0};p.happiness=0;});
  const room=s.rooms.find(r=>r.type==='quarters');room.upgradeAt=now+3600000;
  s.residents.push({...s.residents[0],id:30,roomId:null,happiness:100});
  const candidate=()=>plan(model(view),20).candidates.find(c=>c.type==='scrap'&&c.kind==='build');
  assert.ok(candidate().blocks.some(x=>x.includes('电力余量不足')),'已升级宿舍完工后多用1.5电力/小时');
  assert.match(render(plan(model(view),20)),/已在施工.*1.5.*电力/);
  room.upgradeAt=null;room.level=2;
  s.residents.filter(p=>p.roomId===1).forEach(p=>{p.happiness=50;}); // 9.6/h covers 7.5*1.2, not a second 1.5/h reservation.
  assert.equal(candidate().blocks.some(x=>x.includes('电力余量不足')),false);
});
test('发展规划：净废料扣除工坊耗料，不为负净产估计乐观攒料时间',()=>{
  const {state:s,view}=developmentScene();const r={...s.rooms[0],id:30,type:'workshop',floor:3,col:3,width:3};s.rooms.push(r);
  s.residents.push(...Array.from({length:6},(_,i)=>({...s.residents[0],id:30+i,roomId:30,stats:{...s.residents[0].stats,int:10}})));
  s.resources.scrap=0;const p=plan(model(view),20);assert.ok(p.netScrap<0);
  assert.ok(p.candidates.every(c=>c.saveHours===null));assert.match(render(p),/净增不为正/);
});

test('发展规划扩仓：在建或升级仓库足以缓解当前满仓时先等完工，取消工程后再建议扩仓',()=>{
  for(const mode of ['build','upgrade']){
    const {state:s,view}=developmentScene();s.resources.scrap=3200;s.items=Array.from({length:28},(_,id)=>({id}));
    const warehouse=s.rooms.find(r=>r.type==='storage');
    if(mode==='build')s.rooms.push({...warehouse,id:30,col:3,builtAt:now+600000});else warehouse.upgradeAt=now+3600000;
    const p=plan(model(view));assert.equal(p.candidates.some(c=>c.type==='storage'),false,mode);
    assert.match(render(p),/先等.*完工/);assert.match(render(p),/3300.*4500/);assert.match(render(p),/30.*40/);
    assert.match(render(p),/领取仍按当前容量/);
    if(mode==='build')s.rooms=s.rooms.filter(r=>r.id!==30);else warehouse.upgradeAt=null;
    assert.ok(plan(model(view)).candidates.some(c=>c.type==='storage'),mode+' cancelled');
  }
});

test('发展规划扩仓：在建容量仍不足以缓解满仓时保留后续扩仓方案，不因有施工一律跳过',()=>{
  const {state:s,view}=developmentScene(),warehouse=s.rooms.find(r=>r.type==='storage');
  warehouse.width=3;warehouse.level=3;s.resources.scrap=12800;
  s.rooms.push({...warehouse,id:30,col:5,width:1,level:1,builtAt:now+600000});
  fillEquipment(view);
  const p=plan(model(view));assert.ok(p.candidates.some(c=>c.kind==='build'&&c.type==='storage'));
  assert.match(render(p),/完工后仍.*接近满仓/);
});

test('发展规划扩仓：生产房间完工也增加对应资源容量，未来容量只用于建议',()=>{
  const {state:s,view}=developmentScene();s.resources.scrap=3200;
  s.rooms.push({...s.rooms.find(r=>r.type==='scrap'),id:30,floor:1,col:6,builtAt:now+600000});
  const m=model(view),p=plan(m);assert.equal(m.caps.scrap,3300);
  assert.equal(p.candidates.some(c=>c.type==='storage'),false);assert.match(render(p),/3300.*3900/);
  assert.equal(m.caps.scrap,3300,'给出规划不能改变用于领取的当前容量');
});

test('发展规划扩仓：传承加成按扩容前后总容量取整求差，治疗针不能把6写成5',()=>{
  const {state:s,view}=developmentScene();s.legacy={perks:{storage:1}};s.resources.scrap=3200;
  fillEquipment(view);
  const p=plan(model(view)),build=p.candidates.find(c=>c.kind==='build'&&c.type==='storage'),upgrade=p.candidates.find(c=>c.kind==='upgrade'&&c.type==='storage');
  assert.equal(model(view).caps.stimpak,15);
  assert.match(build.benefit,/治疗针 6/);assert.match(upgrade.benefit,/治疗针 6/);
  const warehouse=s.rooms.find(r=>r.type==='storage');warehouse.width=3;s.resources.scrap=5700;
  fillEquipment(view);
  const wide=plan(model(view)).candidates.find(c=>c.kind==='upgrade'&&c.type==='storage');
  assert.match(wide.benefit,/治疗针 16/);assert.match(wide.benefit,/装备 30/);
});

test('发展规划扩仓：工程所需容量将在现有施工完工后满足时提示等待，不再要求额外扩仓',()=>{
  const {state:s,view}=developmentScene(),base=s.rooms[0];s.depth=10;
  s.rooms.push({...base,id:30,type:'storage',floor:3,col:3,builtAt:now+600000});
  let id=40;
  for(let floor=1;floor<=10;floor++){
    if(floor>3)s.rooms.push({...base,id:id++,floor});
    let col=Math.max(2,...s.rooms.filter(r=>r.floor===floor).map(r=>r.col+r.width));
    while(col<8){const width=Math.min(3,8-col);s.rooms.push({...base,id:id++,type:'training',floor,col,width});col+=width;}
  }
  s.rooms.find(r=>r.type==='quarters').level=3;
  const dig=plan(model(view),200).candidates.find(c=>c.kind==='dig');assert.ok(dig);
  assert.ok(dig.cost.scrap>3300&&dig.cost.scrap<4500);
  assert.ok(dig.blocks.some(x=>/先等.*完工.*容量/.test(x)));assert.equal(dig.blocks.some(x=>/先扩仓/.test(x)),false);
});
test('发展规划：缺布局或重叠布局只限制建议，不阻断其他避难所模型',()=>{
  const {state:s,view}=developmentScene();delete s.rooms[0].col;
  let p=plan(model(view));assert.match(render(p),/布局资料不完整/);assert.ok(p.candidates.some(c=>c.kind==='upgrade'));
  assert.equal(p.candidates.some(c=>c.kind==='build'||c.kind==='dig'),false);
  s.rooms[0].col=2;p=plan(model(view));assert.match(render(p),/布局资料不完整/);
});
test('避难所领取证明：请求目标、账号及对应库存变化缺一不可，200和retry不能单独当成功',()=>{
  const {view}=scene();view.state.stats.collected=30;
  const p={kind:'collect',targets:[1],vaultNo:77,before:{collected:0,serverTime:now-2000,rooms:[{id:1,stored:30}]}};
  const request={action:{type:'collect',roomId:1},idempotencyKey:'abcdefgh-1234'},body={view,result:{}};
  const evidence=proof(p,200,request,body);assert.equal(evidence.collected,30);assert.equal(evidence.key,request.idempotencyKey);
  assert.equal(proof(p,200,request,{}),null);assert.equal(proof(p,200,request,{...body,code:'retry'}),null);
  assert.equal(proof(p,503,request,body),null);assert.equal(proof(p,200,{...request,action:{type:'collect',roomId:2}},body),null);
  assert.equal(proof(p,200,{...request,action:{type:'collect_all'}},body),null);
  assert.equal(proof(p,200,request,{view:{...view,vaultNo:88}}),null);
  view.state.rooms[0].stored=30;assert.equal(proof(p,200,request,body),null);
});
test('周期奖励证明：仅原动作、目标、周期及成功状态同时匹配才保留证据',()=>{
  for(const kind of ['daily','season']){
    const {view}=scene(),daily=kind==='daily',target=daily?0:1;
    view.state[kind][daily?'claimed':'claimedFree']=[target];
    const p={id:'original',kind,targets:[target],vaultNo:77,before:{serverTime:now-2000,day:'2026-11-03',month:'2026-11'}};
    const request={action:daily?{type:'claim_objective',index:target}:{type:'claim_season',tier:target,premium:false},idempotencyKey:'abcdefgh-1234'};
    const body={view,result:{}},saved=rewardProof(p,200,request,body);
    assert.equal(saved.target,target);assert.equal(saved.operationId,p.id);assert.equal(saved.period,daily?p.before.day:p.before.month);
    for(const [status,r,b] of [[503,request,body],[200,request,{}],[200,request,{...body,code:'retry'}],
      [200,{...request,idempotencyKey:12345678},body],[200,{...request,action:{...request.action,extra:1}},body],
      [200,{...request,action:{...request.action,[daily?'index':'tier']:target+1}},body],
      [200,request,{view:{...view,vaultNo:88}}],[200,request,{view:{...view,serverTime:now-3000}}]])
      assert.equal(rewardProof(p,status,r,b),null);
    if(!daily){
      assert.deepEqual(rewardProof(p,200,{...request,action:{...request.action,onlyIfFits:true}},body),saved);
      for(const extra of [{premium:true},{onlyIfFits:false},{onlyIfFits:1},{onlyIfFits:true,extra:1},{onlyIfFits:true,premium:true}])
        assert.equal(rewardProof(p,200,{...request,action:{...request.action,...extra}},body),null);
    }else assert.equal(rewardProof(p,200,{...request,action:{...request.action,onlyIfFits:true}},body),null);
    view.state[kind][daily?'day':'month']=daily?'2026-11-04':'2026-12';
    assert.equal(rewardProof(p,200,request,body),null,'same target in another period cannot prove the original');
    view.state[kind][daily?'day':'month']=daily?p.before.day:p.before.month;
    view.state[kind][daily?'claimed':'claimedFree']=[];assert.equal(rewardProof(p,200,request,body),null);
  }
});
test('周期发送判断：按服务器快照和经过时间判断北京时间边界，不采用本机绝对日期',()=>{
  const server=Date.parse('2026-10-31T23:59:59.500+08:00'),local=Date.parse('2040-01-12T03:00:00Z');
  for(const kind of ['daily','season']){
    assert.equal(periodCurrent(kind,server,local,local+499),true);
    assert.equal(periodCurrent(kind,server,local,local+500),false);
    assert.equal(periodCurrent(kind,server,local,local-1000),true,'backward local clock does not project the server backward');
    assert.equal(periodCurrent(kind,server+1000,local+1000,local+1500),true,'fresh post-boundary snapshot can be used');
  }
  const midMonth=Date.parse('2026-11-03T23:59:59.500+08:00');
  assert.equal(periodCurrent('daily',midMonth,local,local+500),false);
  assert.equal(periodCurrent('season',midMonth,local,local+500),true);
  const leap=Date.parse('2028-02-29T23:59:59.500+08:00');
  assert.equal(periodCurrent('season',leap,local,local+500),false);
});
test('周期发送判断：无效时间不放行周期奖励，普通收取不受日期边界限制',()=>{
  for(const values of [[NaN,0,0],[0,Infinity,0],[0,0,NaN],[1e20,0,0],[0,0,1e20]])
    assert.equal(periodCurrent('daily',...values),false);
  assert.equal(periodCurrent('collect',NaN,NaN,NaN),true);
  assert.equal(periodCurrent('season',Date.parse('2026-10-10T12:00:00Z'),0,86400000),true);
});
test('周期奖励确认：跨周期证据必须属于原记录，错误目标、账号、时间和键不能解除等待',()=>{
  const {view}=scene();view.state.daily.claimed=[0];
  const p={id:'original',kind:'daily',targets:[0],vaultNo:77,before:{serverTime:now-2000,day:'2026-11-03',month:'2026-11'}};
  const proof=rewardProof(p,200,{action:{type:'claim_objective',index:0},idempotencyKey:'abcdefgh-1234'},{view});
  view.state.daily={day:'2026-11-04',claimed:[0]};p.result={rewardProofs:[proof]};
  assert.equal(rewardConfirmed(p,model(view)),true);
  for(const mutation of [{operationId:'another'},{kind:'season'},{target:1},{period:'2026-11-04'},
    {vaultNo:88},{at:now-3000},{at:now+1},{at:NaN},{key:12345678},{key:'bad'}]){
    p.result.rewardProofs=[{...proof,...mutation}];assert.equal(rewardConfirmed(p,model(view)),false,JSON.stringify(mutation));
  }
  p.result={outcome:'ok',status:200};assert.equal(rewardConfirmed(p,model(view)),false);
  view.state.daily.day=p.before.day;assert.equal(rewardConfirmed(p,model(view)),true,'same-period state confirmation remains available');
});
test('赛季奖励确认：跨月必须覆盖全部原档位，部分凭据不借新月已领列表补全',()=>{
  const {view}=scene();view.state.season.claimedFree=[1,2];
  const p={id:'batch',kind:'season',targets:[1,2],vaultNo:77,before:{serverTime:now-2000,day:'2026-11-03',month:'2026-11'}};
  const proofs=[1,2].map(tier=>rewardProof(p,200,{action:{type:'claim_season',tier,premium:false},idempotencyKey:`batch-key-${tier}`},{view}));
  p.result={rewardProofs:proofs.slice(0,1)};view.state.season.claimedFree=[2];
  assert.equal(rewardConfirmed(p,model(view)),true,'same-period remaining claim may complete the original batch');
  view.state.season.month='2026-12';assert.equal(rewardConfirmed(p,model(view)),false);
  p.result.rewardProofs=proofs;assert.equal(rewardConfirmed(p,model(view)),true);
  assert.equal(rewardConfirmed(p,model({...view,vaultNo:88})),false);
});
test('运行提醒：无人处理事件、停电和即将耗尽的库存提前复查',()=>{
  const {state:s,view}=developmentScene();s.rooms.find(r=>r.type==='scrap').incident={kind:'fire'};
  s.residents=s.residents.filter(p=>p.roomId!==4);s.rooms.find(r=>r.type==='power').unpowered=true;s.resources.power=0;
  const ops=operations(model(view));assert.equal(ops.counts.incidents,1);assert.equal(ops.counts.unpowered,1);assert.equal(ops.counts.lowSupply,1);
  assert.match(ops.messages.join('\n'),/没有成人在场/);assert.ok(ops.events.includes(60000));
});
test('伤员应急提醒：在家重伤优先，血量上限使用基础耐力，治疗针只给出已知条件',()=>{
  const {state:s,view}=developmentScene();s.explorers=[];s.quests=[];
  s.residents[0].xp=3;s.residents[0].hp=52;s.residents[0].outfitId=99;
  s.items=[{id:99,slot:'outfit',stats:{end:50}}];s.residents[1].hp=99;
  s.residents[2].hp=20;s.residents[2].away={kind:'quest'};s.residents[3].deadAt=now-1;
  const ops=operations(model(view));assert.equal(ops.counts.homeHurt,2);assert.equal(ops.counts.homeCritical,1);
  assert.match(ops.messages.join('\n'),/52\/105/);assert.match(ops.messages.join('\n'),/不足一半/);
  assert.match(ops.messages.join('\n'),/治疗针不足/);assert.ok(ops.events.includes(5*60000));
  s.resources.stimpak=2;assert.match(operations(model(view)).messages.join('\n'),/居民详情.*用治疗针/);
});
test('伤员应急提醒：缺失血量不当作满血，求援仅依据服务端明确标记',()=>{
  const {state:s,view}=developmentScene();delete s.residents[0].hp;s.explorers=[];s.quests=[];
  view.reliefAvailable='true';let ops=operations(model(view));assert.equal(ops.counts.healthUnknown,1);
  assert.equal(ops.counts.relief,0);assert.match(ops.messages.join('\n'),/血量资料不完整/);
  view.reliefAvailable=true;ops=operations(model(view));assert.equal(ops.counts.relief,1);
  assert.match(ops.messages.join('\n'),/向方舟求援/);assert.ok(ops.events.includes(5*60000));
});
test('倒下居民提醒：在家倒下显示网页24小时期限并预约复查，过期不猜测已经安葬',()=>{
  const {state:s,view}=developmentScene();s.explorers=[];s.quests=[];
  s.residents[0].deadAt=now-23*3600000;s.residents[0].hp=0;
  let ops=operations(model(view));assert.equal(ops.counts.homeDown,1);assert.equal(ops.counts.homeHurt,0);
  assert.match(ops.messages.join('\n'),/居民1.*倒下.*24.*60 分钟.*救回/);
  assert.ok(ops.events.includes(5*60000));assert.ok(ops.events.includes(3600000));
  s.residents[0].deadAt=now-25*3600000;ops=operations(model(view));
  assert.match(ops.messages.join('\n'),/已到.*24.*期限.*核对/);
  assert.doesNotMatch(ops.messages.join('\n'),/已经安葬|已被安葬/);
  assert.ok(ops.events.every(n=>n>0));
});
test('倒下居民提醒：普通通知不能遮住在家救援，探险倒下仍单独核对且不重复计数',()=>{
  const {state:s,view}=developmentScene();s.quests=[];
  s.rooms=Array.from({length:30},(_,i)=>({...s.rooms[0],id:50+i,unpowered:true}));
  s.residents[0].deadAt=now-60000;s.residents[0].hp=0;
  s.residents[1].deadAt=now-60000;s.residents[1].hp=0;s.residents[1].away={kind:'explore'};
  s.explorers=[{residentId:2,returnAt:now-1}];
  const ops=operations(model(view));assert.equal(ops.counts.homeDown,1);assert.equal(ops.counts.down,1);
  assert.ok(ops.messages.length<=24);assert.match(ops.messages.join('\n'),/居民1.*倒下.*救回/);
  assert.match(ops.messages.join('\n'),/居民2.*探险中倒下/);
  assert.equal(ops.messages.filter(message=>message.includes('居民2')).length,1);
  s.residents[1].away=null;const delayed=operations(model(view));
  assert.equal(delayed.counts.homeDown,1);assert.equal(delayed.counts.down,1);
  assert.equal(delayed.messages.filter(message=>message.includes('居民2')).length,1);
});
test('伤员应急提醒：大量普通房间通知不能截掉低血量和求援提醒',()=>{
  const {state:s,view}=developmentScene();s.rooms=Array.from({length:30},(_,i)=>({...s.rooms[0],id:50+i,unpowered:true}));
  s.residents[0].hp=1;view.reliefAvailable=true;
  const ops=operations(model(view));assert.ok(ops.messages.length<=24);
  assert.match(ops.messages.join('\n'),/向方舟求援/);assert.match(ops.messages.join('\n'),/居民1.*不足一半/);
  assert.match(ops.messages.at(-1),/另有.*提醒/);
});
test('感情暂停提醒：按原生条件列出心情、异地、冷却与事件，成对去重且不猜恢复时间',()=>{
  const {state:s,view}=developmentScene();s.explorers=[];s.quests=[];
  const a=s.residents[0],b=s.residents[1];a.romance={partnerId:b.id,progress:.5};b.romance={partnerId:a.id,progress:.5};
  a.roomId=b.roomId=5;a.happiness=49;
  let ops=operations(model(view));assert.equal(ops.counts.romancePaused,1);
  assert.equal(ops.messages.filter(m=>m.includes('感情暂停')).length,1);assert.match(ops.messages.join('\n'),/心情.*50/);
  assert.ok(ops.events.includes(300000));
  a.happiness=50;assert.equal(operations(model(view)).counts.romancePaused,0);
  b.roomId=4;assert.match(operations(model(view)).messages.join('\n'),/同一间宿舍/);
  b.roomId=5;b.familyCooldownUntil=now+60000;s.rooms.find(r=>r.id===5).incident={kind:'fire'};
  ops=operations(model(view));assert.match(ops.messages.join('\n'),/冷却/);assert.match(ops.messages.join('\n'),/宿舍.*事件/);
});
test('运行提醒：施工、下挖、返程、任务关卡使用明确时间预约，过期时间不造成紧密循环',()=>{
  const {state:s,view}=developmentScene();s.rooms[3].upgradeAt=now+120000;s.digging={doneAt:now+180000};
  s.explorers=[{residentId:1,returnAt:now+240000}];s.quests=[{status:'active',nextStageAt:now+90000,returnAt:null}];
  const ops=operations(model(view));for(const delta of [120000,180000,240000,90000])assert.ok(ops.events.includes(delta));
  s.rooms[3].upgradeAt=now-1;s.digging.doneAt=now-1;s.explorers[0].returnAt=now-1;s.quests[0].nextStageAt=now-1;
  assert.ok(operations(model(view)).events.every(n=>n>0));
});
test('运行提醒：已倒下和低血量探险不能误报可领取，未提供废土资料明确标记',()=>{
  const {state:s,view}=developmentScene();s.explorers=[{residentId:1,returnAt:now-1},{residentId:2,returnAt:now+10000,stimpaks:0}];s.quests=[];
  s.residents[0].deadAt=now-1;s.residents[1].hp=20;
  const ops=operations(model(view));assert.equal(ops.counts.down,1);assert.equal(ops.counts.awayHurt,1);assert.equal(ops.counts.returned,0);
  assert.match(ops.messages.join('\n'),/医疗维护未开启.*不会自动花废料救回/);
  assert.match(operations(model(view),{medical:true}).messages.join('\n'),/报价及预算可核对时自动废料救回/);
  delete s.explorers;assert.match(operations(model(view)).messages.join('\n'),/废土资料不完整/);
});
function explorerScene(){
  const x=scene();x.state.residents[0].away={kind:'explore'};
  x.state.explorers=[{id:11,residentId:1,startedAt:now-3600000,returnAt:now-1,tier:6,abyss:true,stimpaks:2,
    loot:{scrap:50.1,parts:3,stimpak:1,items:[{id:44}]}}];return x;
}
test('小队返程：任务状态、队员和奖励容量共同决定面板与领取',()=>{
  const {view,state:s}=explorerScene();s.explorers=[];s.residents[0].away={kind:'quest'};
  const q={id:27,status:'returning',team:[1],returnAt:now-1,snapshot:{title:'旧地铁站',rewards:{scrap:30,parts:1,itemTier:null}}};
  s.quests=[q];s.resources.scrap=model(view).caps.scrap-30;
  const report=()=>operations(model(view));
  assert.match(report().messages.join('\n'),/完成任务后已归来/);
  s.resources.scrap++;assert.match(report().messages.join('\n'),/归来小队奖励可能溢出/);
  q.status='active';assert.equal(report().counts.returned,0);
  assert.match(report().messages.join('\n'),/任务仍在进行/);
  q.status='returning';q.team=[1,1];assert.equal(report().counts.returned,0);
  assert.match(report().messages.join('\n'),/资料.*核对/);
  q.team=[1];q.status='failed';s.items=Array.from({length:model(view).itemCap+1},(_,i)=>({id:i+1}));
  const failed=report();assert.equal(failed.counts.returned,1);
  assert.match(failed.messages.join('\n'),/带伤已归来/);assert.doesNotMatch(failed.messages.join('\n'),/奖励可能溢出/);
});
test('小队返程：机器人结算前后的仓位按读取窗口预留，不影响失败队',()=>{
  const {view,state:s,room}=scene();s.explorers=[];s.residents[0].away={kind:'quest'};
  const q={id:21,status:'returning',team:[1],returnAt:now,snapshot:{title:'补给站',rewards:{scrap:30,parts:0,itemTier:null}}};
  s.quests=[q];room.stored=30;s.handies=[{floor:room.floor}];s.lastSettledAt=now-590000;
  s.resources.scrap=model(view).caps.scrap-59;
  const notice=horizon=>operations(model(view),{collectionHorizon:horizon}).messages.join('\n');
  assert.match(notice(9999),/完成任务后已归来/);assert.match(notice(10000),/归来小队奖励可能溢出/);
  s.resources.scrap--;assert.match(notice(10000),/完成任务后已归来/);
  s.resources.scrap++;q.status='failed';assert.match(notice(10000),/带伤已归来/);
  q.status='returning';s.handies=[];assert.match(notice(10000),/完成任务后已归来/);
});
test('探险归来模型：预留背包及携带治疗针的容量上界，按原生区域标题定位',()=>{
  const {view}=explorerScene(),c=explorers(model(view)).ready[0];
  assert.equal(c.id,11);assert.equal(c.residentId,1);assert.equal(c.reward.scrap,51);assert.equal(c.reward.stimpak,3);assert.equal(c.items,1);
  assert.equal(c.title,'甲 · 深渊 深渊裂谷 第 2 段');
});
test('探险留仓：每队分开向上取整，六队累计，领取后只释放已归队的份额',()=>{
  const {view,state}=explorerScene(),trip=state.explorers[0];
  Object.assign(trip,{abyss:false,recalledAt:now-1200000,stimpaks:0});
  for(let id=2;id<=6;id++){
    state.residents.push({...state.residents[0],id,name:`居民${id}`});
    state.explorers.push({...trip,id:id+10,residentId:id,returnAt:now+600000});
  }
  const snapshot=structuredClone(view),first=explorers(model(view));
  assert.equal(first.ready.length,1);
  assert.deepEqual({...first.reserve},{scrap:306,parts:18,stimpak:6,items:6});
  assert.deepEqual(view,snapshot);
  state.explorers.shift();state.residents[0].away=null;
  const next=explorers(model(view));
  assert.equal(next.ready.length,0);
  assert.deepEqual({...next.reserve},{scrap:255,parts:15,stimpak:5,items:5});
});
test('探险留仓：未召回的普通队只预留携针和背包针，召回时不重复扣减',()=>{
  const {view,state}=explorerScene(),trip=state.explorers[0];
  Object.assign(trip,{abyss:false,returnAt:null,recalledAt:null});
  const before=explorers(model(view));
  assert.deepEqual({...before.reserve},{scrap:0,parts:0,stimpak:3,items:0});
  assert.equal(before.ready.length,0);
  Object.assign(trip,{recalledAt:now-1000,returnAt:now+600000});
  assert.deepEqual({...explorers(model(view)).reserve},{scrap:51,parts:3,stimpak:3,items:1});
  Object.assign(trip,{recalledAt:null,returnAt:null,startedAt:now+1});
  assert.equal(explorers(model(view)).reserve.stimpak,0);
});
test('探险留仓：治疗针浮点尾差不多算一支，真实超额仍然拦截',()=>{
  const {view,state}=explorerScene(),snapshot=model(view);snapshot.caps.stimpak=548;
  for(const [stock,missing] of [[545.0000000000002,0],[545.00001,1],[548.0000000000002,3]]){
    state.resources.stimpak=stock;
    const shortages=[];
    assert.equal(world.rewardCapacity(snapshot)({stimpak:3},0,shortages),missing===0);
    assert.deepEqual(shortages,missing?[`治疗针 ${missing}`]:[]);
    assert.equal(world.rewardCapacity(snapshot)({stimpak:0}),stock<=548+1e-9);
  }
});
test('探险留仓：召回时间矛盾、倒下、委托、深渊和不能核实的背包不占普通探险预留',()=>{
  for(const change of [{returnAt:null},{recalledAt:null},{recalledAt:now+1},{recalledAt:now-3600001},
    {abyss:true},{commission:true},{loot:null},{residentId:99},{stimpaks:99}]){
    const {view,state}=explorerScene();
    Object.assign(state.explorers[0],{abyss:false,returnAt:now+600000,recalledAt:now-1200000},change);
    const result=explorers(model(view));
    assert.deepEqual({...result.reserve},{scrap:0,parts:0,stimpak:0,items:0});
    assert.equal(result.ready.length,0);
  }
  const {view,state}=explorerScene(),trip=state.explorers[0];trip.abyss=false;
  const empty=()=>assert.deepEqual({...explorers(model(view)).reserve},{scrap:0,parts:0,stimpak:0,items:0});
  state.residents[0].deadAt=now-1;empty();state.residents[0].deadAt=null;
  trip.loot.unknown=1;empty();delete trip.loot.unknown;
  state.explorers.push({...trip});empty();
});
test('探险留仓：保留携针、装备格和管家即将入仓量，不扣无关资源、不重复扣本队',()=>{
  const {view,state,room}=explorerScene();state.explorers[0].abyss=false;
  room.stored=30;state.handies=[{floor:room.floor}];state.lastSettledAt=now-590000;
  state.items=Array.from({length:19},(_,index)=>({id:index+1}));
  Object.assign(state.resources,{scrap:2019,parts:97,stimpak:7});
  const snapshot=model(view),{reserve,ready}=explorers(snapshot);
  const fits=world.rewardCapacity(snapshot,10000,reserve);
  assert.equal(fits({scrap:1}),false);
  assert.equal(world.rewardCapacity(snapshot,9999,reserve)({scrap:30}),true);
  assert.equal(fits({parts:1}),false);assert.equal(fits({stimpak:1}),false);assert.equal(fits({},1),false);
  assert.equal(fits({food:25,scrap:0}),true);
  assert.equal(world.rewardCapacity(snapshot,10000)(ready[0].reward,ready[0].items),true);
  state.resources.scrap++;state.resources.stimpak++;state.items.push({id:20});
  assert.match(operations(model(view)).messages.join('\n'),/需腾出：废料 1、治疗针 1、装备 1 格/);
});
test('探险归来模型：未到家、倒下、重复编号和未知背包字段不自动领取',()=>{
  const {state:s,view}=explorerScene();s.explorers[0].returnAt=now+1;assert.equal(explorers(model(view)).ready.length,0);
  s.explorers[0].returnAt=now-1;s.residents[0].deadAt=now-1;assert.equal(explorers(model(view)).ready.length,0);
  s.residents[0].deadAt=null;s.explorers[0].loot.futureResource=1;assert.equal(explorers(model(view)).ready.length,0);
  delete s.explorers[0].loot.futureResource;s.explorers.push({...s.explorers[0]});assert.equal(explorers(model(view)).ready.length,0);
});
test('探险归来模型：规范化后重名须凭原生居民编号核对，缺失资料时保留奖励',()=>{
  const {state:s,view}=explorerScene();s.residents[0].name='Ａ';s.residents.push({...s.residents[0],id:2,name:'A'});
  const choices=explorers(model(view)).ready;
  assert.equal(choices.length,1);assert.equal(choices[0].nativeIdRequired,true);assert.equal(choices[0].residentId,1);
  assert.match(operations(model(view)).messages.join('\n'),/核对.*#1/);
  delete s.explorers;
  assert.equal(explorers(model(view)).ready.length,0);assert.match(explorers(model(view)).notes[0],/资料不完整/);
});
test('返程提醒：库存恰足、差一单位和背包资料缺失时分别说明领取条件',()=>{
  const {view,state:s}=explorerScene();
  s.resources.scrap=model(view).caps.scrap-51;
  const text=()=>operations(model(view)).messages.join('\n');
  assert.match(text(),/已归来.*领取后/);
  s.resources.scrap++;
  assert.match(text(),/已归来.*背包入库可能溢出/);assert.doesNotMatch(text(),/领取后可重新安排/);
  s.resources.scrap--;delete s.explorers[0].loot.parts;
  assert.match(text(),/已到预计返程时间.*资料.*核对/);assert.doesNotMatch(text(),/领取后可重新安排/);
});
test('探险归来证明：必须原探险消失且对应居民释放，绑定原请求和账号',()=>{
  const {state:s,view}=explorerScene(),p={kind:'explore',targets:[11,1],vaultNo:77,before:{serverTime:now-2000}},
    request={action:{type:'explore_claim',explorerId:11},idempotencyKey:'original-key'},body={view,result:{}};
  assert.equal(exploreProof(p,200,request,body),null);s.explorers=[];assert.equal(released(p,model(view)),false);
  s.residents[0].away=null;assert.equal(released(p,model(view)),true);assert.equal(exploreProof(p,200,request,body).kind,'explore');
  assert.equal(exploreProof(p,200,{...request,action:{type:'revive',residentId:1}},body),null);
  assert.equal(exploreProof(p,200,request,{...body,code:'retry'}),null);
  assert.equal(exploreProof(p,503,request,body),null);view.vaultNo=88;assert.equal(exploreProof(p,200,request,body),null);
});

test('探险确认快照：成功证明不能覆盖仍在列表里的原探险，缺失或损坏列表也等待',()=>{
  const {state:s,view}=explorerScene(),p={kind:'explore',targets:[11,1],vaultNo:77,before:{serverTime:now-2000},
    result:{proof:{kind:'explore',key:'original-key',vaultNo:77,explorerId:11,residentId:1,at:now-1000}}};
  const original=JSON.stringify(p);assert.equal(exploreConfirmed(p,model(view)),false);
  s.residents[0].away=null;assert.equal(exploreConfirmed(p,model(view)),false,'居民释放但旧探险仍在时也不能解除');
  for(const list of [undefined,null,[null],[{}],[{id:0}],[{id:'22'}]]){
    s.explorers=list;assert.equal(exploreConfirmed(p,model(view)),false);
  }
  s.explorers=[];assert.equal(exploreConfirmed(p,model(view)),true);
  assert.equal(JSON.stringify(p),original,'等待读取不能修改原证明或请求');
});

test('探险确认时间：当前快照不早于原请求，重新出发时须有时间与身份匹配的原证明',()=>{
  const {state:s,view}=explorerScene(),p={kind:'explore',targets:[11,1],vaultNo:77,before:{serverTime:now-2000}};
  s.explorers=[];s.residents[0].away=null;assert.equal(exploreConfirmed(p,model(view)),true,'已释放状态可直接核对');
  view.serverTime=now-2001;assert.equal(exploreConfirmed(p,model(view)),false);view.serverTime=now;
  s.explorers=[{id:22,residentId:1}];s.residents[0].away={kind:'explore'};
  assert.equal(exploreConfirmed(p,model(view)),false,'新旅程本身不证明旧领取成功');
  const proof={kind:'explore',key:'original-key',vaultNo:77,explorerId:11,residentId:1,at:now-1000};
  p.result={proof};assert.equal(exploreConfirmed(p,model(view)),true);
  for(const change of [{at:now+1},{at:now-2001},{key:'bad'},{vaultNo:88},{explorerId:22},{residentId:2},{kind:'collect'}]){
    p.result={proof:{...proof,...change}};assert.equal(exploreConfirmed(p,model(view)),false);
  }
  p.result={proof};view.serverTime=now-1000;assert.equal(exploreConfirmed(p,model(view)),true);
  view.serverTime=now-1001;assert.equal(exploreConfirmed(p,model(view)),false);
});

test('避难所等待诊断：区分原列表、缺失列表、请求前快照和凭据前快照，不改原记录',()=>{
  const {state:s,view}=explorerScene(),p={kind:'explore',targets:[11,1],vaultNo:77,before:{serverTime:now-2000},
    result:{proof:{kind:'explore',key:'original-key',vaultNo:77,explorerId:11,residentId:1,at:now-1000}}};
  const original=JSON.stringify(p);
  let wait=pendingWait(p,model(view));assert.equal(wait.data.reason,'explorer-still-listed');
  assert.match(wait.note,/已收到原领取成功凭据.*列表仍含原探险/);assert.equal(wait.data.hasSuccessProof,true);
  assert.equal(wait.data.explorerListed,true);assert.equal(wait.data.proofAt,now-1000);
  for(const list of [undefined,null,[null],[{}],[{id:0}],[{id:'22'}]]){
    s.explorers=list;wait=pendingWait(p,model(view));assert.equal(wait.data.reason,'explorer-list-unavailable');
    assert.equal(wait.data.explorerListReadable,false);assert.equal(wait.data.explorerListed,null);
    assert.match(wait.note,/探险列表暂不可核对/);
  }
  s.explorers=[{id:22,residentId:1}];view.serverTime=now-2001;
  wait=pendingWait(p,model(view));assert.equal(wait.data.reason,'snapshot-before-request');
  assert.match(wait.note,/快照时间早于原操作/);assert.equal(wait.data.requestSnapshotAt,now-2000);
  view.serverTime=now-1001;wait=pendingWait(p,model(view));assert.equal(wait.data.reason,'snapshot-before-proof');
  assert.match(wait.note,/快照时间早于原领取成功凭据/);
  assert.deepEqual(Object.keys(wait.data).sort(),['kind','reason','snapshotAt','requestSnapshotAt','hasSuccessProof','proofAt','explorerListReadable','explorerListed'].sort());
  assert.equal(JSON.stringify(p),original);
});

test('避难所等待诊断：HTTP成功或不匹配的凭据不能报告原领取已成功',()=>{
  const {state:s,view}=explorerScene(),p={kind:'explore',targets:[11,1],vaultNo:77,before:{serverTime:now-2000}},
    proof={kind:'explore',key:'original-key',vaultNo:77,explorerId:11,residentId:1,at:now-1000};
  for(const change of [null,{kind:'collect'},{vaultNo:88},{explorerId:22},{residentId:2},{at:now-2001},{key:'bad'}]){
    p.result={status:200,...(change?{proof:{...proof,...change}}:{})};
    const wait=pendingWait(p,model(view));assert.equal(wait.data.hasSuccessProof,false);
    assert.equal(wait.data.proofAt,null);assert.doesNotMatch(wait.note,/已收到原领取成功凭据/);
    assert.match(wait.note,/原领取结果仍未确认/);
  }
  s.explorers=[{id:22,residentId:1}];const wait=pendingWait(p,model(view));
  assert.equal(wait.data.reason,'result-unconfirmed');assert.equal(wait.data.explorerListed,false);
});

test('避难所等待诊断：其他操作保留通用结果未确认，不误报探险或暴露请求标识',()=>{
  const {view}=scene();
  for(const kind of ['collect','assign','equip','daily','season','achievement','tutorial']){
    const p={kind,targets:[1],vaultNo:77,before:{serverTime:now-2000},result:{status:200}};
    const wait=pendingWait(p,model(view));assert.equal(wait.note,'避难所操作仍未确认');
    assert.equal(wait.data.reason,'result-unconfirmed');assert.equal(wait.data.kind,kind);
    assert.equal(wait.data.hasSuccessProof,undefined);
    assert.doesNotMatch(JSON.stringify(wait.data),/key|vaultNo|targets|status|residents|resources/);
  }
});
