import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
const table=source.match(/const shelterRooms = [\s\S]*?;/)[0];
const buildTable=source.match(/const shelterBuildRules = [\s\S]*?;/)[0];
const functions=source.slice(source.indexOf('  function shelterWorkerRate('),source.indexOf('  function readShelter('));
const actions=source.slice(source.indexOf('  function shelterRequestAction('),source.indexOf('  function shelterSubmit('));
const construction=vm.runInNewContext(`${table}\n${buildTable}\n${functions}\n${actions}\n({spent:shelterConstructionSpent,allow:shelterConstructionAllowance,proof:shelterConstructionProof,confirmed:shelterConstructionConfirmed,observation:typeof shelterDigObservation==='function'?shelterDigObservation:null,timing:typeof shelterDigTiming==='function'?shelterDigTiming:null});`,{
  objectState:x=>x!==null&&typeof x==='object'&&!Array.isArray(x),
  shelterResources:{scrap:'废料',parts:'零件'}});
const {project,model,future,plan,render,proof,rewardProof,rewardConfirmed,periodCurrent,operations,explorers,exploreProof,exploreConfirmed,pendingWait,released,without,safe}=vm.runInNewContext(`${table}\n${buildTable}\n${functions}\n({project:shelterStoredProjection,model:shelterModel,future:shelterFutureCollection,plan:shelterDevelopmentPlan,render:shelterDevelopmentText,proof:shelterCollectProof,rewardProof:shelterRewardProof,rewardConfirmed:shelterRewardConfirmed,periodCurrent:shelterRewardPeriodCurrent,operations:shelterOperations,explorers:shelterExplorerCandidates,exploreProof:shelterExplorerProof,exploreConfirmed:shelterExplorerConfirmed,pendingWait:shelterPendingWait,released:shelterExplorerReleased,without:shelterProductionWithout,safe:shelterDepartureSafe});`,{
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
