import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createShelterResourceSimulation} from './arkengine-shelter-resource-simulation.mjs';
import {createShelterXpSimulation} from './arkengine-shelter-xp-simulation.mjs';
import {campaignView,fourExplorerView,fullRosterAllocationView} from './arkengine-shelter-campaign.fixture.mjs';

const source=readFileSync(new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
const declarations=['shelterRooms','shelterBuildRules','campaignDefaults'].map(n=>source.match(new RegExp(`const ${n}\\s*=[^;]*;`))[0]).join('\n');
const code=source.slice(source.indexOf('  function shelterWorkerRate('),source.indexOf('  function readShelter('));
const request=source.slice(source.indexOf('  function shelterRequestAction('),source.indexOf('  function shelterSubmit('));
const staff=source.slice(source.indexOf('  const staffRoomTypes ='),source.indexOf('  function shelterExploreStep('));
const api=vm.runInNewContext(`${declarations}\n${code}\n${request}\n${staff}\n({model:shelterModel,plan:shelterCampaignPlan,defaults:campaignDefaults,consolidate:shelterProductionLeveling,
  growth:shelterExploreGrowth,rank:shelterRankExplorers,xp:shelterDismissalXpChoice,retirement:shelterRetirementAdvice,
  batches:shelterBatchLearning,report:shelterBatchLearningText,delay:shelterWorldBatchDelay,priority:shelterBatchPriority,
  progress:shelterResidentProgress,review:shelterWorldBatchReview,project:shelterFutureCollection,collectable:shelterWorldCollectable,
  donors:shelterDevelopmentDonors,development:shelterDevelopmentPlan,needs:shelterGrowthNeeds,without:shelterProductionWithout,
  action:shelterRequestAction,proof:shelterCampaignProof,confirmed:shelterCampaignConfirmed,valid:validCampaignPending,record:validCampaignRecord})`,{
  objectState:x=>x!==null&&typeof x==='object'&&!Array.isArray(x),
  shelterResources:{power:'电力',food:'食物',water:'净水',scrap:'废料',parts:'零件',stimpak:'治疗针'}});

test('今日练级实测：只比较同一批成人，跨级、满级截断和离家居民按实际经验核对',()=>{
  const start=Date.parse('2026-12-15T09:20:00+08:00'),view=campaignView(start),people=view.state.residents;
  people.forEach((person,index)=>person.xp=[0,7201,7204,80,34,0][index]);
  people[5].adultAt=start+300000;
  const first=api.progress(api.model(view));
  assert.match(first.text,/今日练级实测.*09:20.*5 名成人/);
  assert.equal(first.summary,null);
  const baseline=structuredClone(first.baseline);
  assert.doesNotMatch(JSON.stringify(baseline),/居民|name|stats/);
  people[0].xp=12;people[0].away={kind:'explore'};people[1].xp=7215;people[2].xp=7500;
  people[3].xp=79;people[4].deadAt=start+2000;people[5].xp=100;
  people.push({...structuredClone(people[5]),id:7,xp:7203});people.reverse();
  view.serverTime=start+3600000;
  const next=api.progress(api.model(view),baseline);
  assert.deepEqual(structuredClone(next.summary),{from:start,at:view.serverTime,initial:5,current:6,compared:3,leveled:2,levels:3,finishers:1,xp:14,
    pace:{learners:2,growing:2,perHour:14}});
  assert.match(next.text,/09:20.*10:20.*同批 3 人.*2 人升级.*3 级.*1 人满级.*14/);
  assert.match(next.text,/全所满级成人 3\/6.*2\/2 人经验增长，合计平均 14 点\/小时/);
  assert.doesNotMatch(JSON.stringify(next.summary),/roster|residents|居民/);
  assert.deepEqual(baseline,structuredClone(first.baseline));
  assert.deepEqual(api.progress(api.model(view),next.baseline).summary,next.summary);
});

test('今日练级实测：不足一小时不外推，已满级者不稀释增速，同批零增长不能误报为升级',()=>{
  const start=Date.parse('2026-12-15T08:30:00+08:00'),view=campaignView(start),people=view.state.residents;
  people.forEach((person,index)=>person.xp=[12,7203,7202,0,0,7203][index]);
  people[1].away={kind:'explore'};
  const first=api.progress(api.model(view));assert.match(first.text,/全所满级成人 2\/6/);
  people[2].xp=7400;people[3].xp=1.5;
  const measure=elapsed=>{view.serverTime=start+elapsed;return api.progress(api.model(view),first.baseline);};
  const early=measure(3599999);
  assert.equal(early.summary.pace,undefined);assert.doesNotMatch(early.text,/点\/小时/);
  const after=measure(7200000);
  assert.deepEqual(structuredClone(after.summary.pace),{learners:4,growing:2,perHour:1.25});
  assert.equal(after.summary.finishers,1);assert.equal(after.summary.leveled,1);
  assert.equal(after.summary.xp,2.5);assert.match(after.text,/全所满级成人 3\/6.*2\/4 人经验增长/);
  const capped=api.progress(api.model(view),{...first.baseline,roster:[[2,7203],[6,7203]]});
  assert.equal(capped.summary.pace,undefined);
});

test('今日练级实测：北京时间换日或换所不串账，迟到、重复编号和损坏基准不虚报增长',()=>{
  const start=Date.parse('2026-12-14T23:50:00+08:00'),view=campaignView(start),roster=view.state.residents;
  const current=()=>api.model(view),first=api.progress(current()).baseline;
  roster[0].xp=3;view.serverTime+=300000;
  const second=api.progress(current(),first);assert.equal(second.summary.levels,1);
  const invalid=[{...first,roster:null},{...first,roster:[[1,0],[1,0]]},{...first,roster:[[1,-1]]},{...first,vaultNo:78}];
  for(const previous of invalid){const reset=api.progress(current(),previous);assert.equal(reset.summary,null);assert.equal(reset.baseline.at,view.serverTime);}
  view.serverTime=start+10000;const late=api.progress(current(),second.baseline);
  assert.equal(late.summary,null);assert.equal(late.baseline,second.baseline);
  view.serverTime=start+600000;const midnight=api.progress(current(),second.baseline);
  assert.equal(midnight.summary,null);assert.match(midnight.text,/00:00/);
  roster[1].id=roster[0].id;
  const unclear=api.progress(current(),midnight.baseline);
  assert.equal(unclear.summary,null);assert.equal(unclear.baseline,midnight.baseline);
});

test('练级效率：短长途都计返程，满级不虚记经验，跨活动边界逐事件计算',()=>{
  const v=campaignView(),p=v.state.residents[4];p.stats.int=10;p.xp=0;
  const short={hours:2,cycleHours:3,tier:5},long={hours:24,cycleHours:36,tier:5};
  assert.equal(api.growth(api.model(v),p,short,80).rate,18);
  assert.equal(api.growth(api.model(v),p,long,80).rate,18);
  v.env.events=[{kind:'xp',percent:150,startsAt:v.serverTime,endsAt:v.serverTime+3600000}];
  assert.equal(api.growth(api.model(v),p,short,80).xp,63);
  p.xp=7203;assert.equal(api.growth(api.model(v),p,short,80).xp,0);
});

test('练级排序：相近战力选未满级并轮换，高智力弱者不能挤走强者',()=>{
  const v=campaignView(),people=v.state.residents.slice(3);people.forEach(p=>{p.xp=2523;p.stats.int=10;});
  people[0].xp=7203;
  const combat=p=>({4:100,5:95,6:92}[p.id]),trip={hours:2,cycleHours:3,tier:5};
  let rows=api.rank(api.model(v),people,trip,combat,{},true);
  assert.equal(rows[0].p.id,5);assert.equal(rows[0].leveling,true);
  rows=api.rank(api.model(v),people,trip,combat,{levelingVisits:[{id:5,at:v.serverTime-1000,count:1}]},true);
  assert.equal(rows[0].p.id,6);
  assert.equal(api.rank(api.model(v),people,trip,combat,{},false)[0].p.id,4);
  assert.equal(api.rank(api.model(v),people,trip,p=>p.id===4?100:20,{},true)[0].p.id,4);
});

test('探险轮换：末次只差一点也能收尾，满级以后让位，不降低战力门槛',()=>{
  const view=campaignView(),people=view.state.residents.slice(3),[maxed,finisher,learner]=people;
  maxed.xp=7203;finisher.xp=7202;learner.xp=6912;learner.stats.int=10;
  const trip={hours:2,cycleHours:3,tier:5},record={levelingVisits:[{id:finisher.id,at:view.serverTime-1000,count:2}]};
  const pick=(strength=90,enabled=true)=>api.rank(api.model(view),people,trip,
    person=>person===maxed?100:person===finisher?strength:95,record,enabled)[0];
  assert.equal(pick().p.id,finisher.id);assert.equal(pick().growth.reachesMax,true);
  assert.equal(pick().growth.xp,1);assert.equal(pick().growth.rate,1/3);
  assert.equal(pick(89).p.id,learner.id);assert.equal(pick(90,false).p.id,maxed.id);
  finisher.xp=7203;assert.equal(pick().p.id,learner.id);
  learner.xp=7203;assert.equal(pick().p.id,maxed.id);assert.equal(pick().leveling,false);
});

test('探险轮换：等待整轮数相同时先看含服装智力的有效收益，多等一轮者优先',()=>{
  const view=campaignView(),people=view.state.residents.slice(4),[earlier,faster]=people;
  view.state.items=[{id:71,slot:'outfit',bonus:{int:2}}];faster.outfitId=71;
  const trip={hours:2,cycleHours:3,tier:5},hour=3600000;
  const visit=(person,hours)=>({id:person.id,at:view.serverTime-hours*hour,count:1});
  const rank=(...levelingVisits)=>api.rank(api.model(view),people,trip,()=>100,{levelingVisits},true)[0];
  const same=rank(visit(earlier,4),visit(faster,3.5));
  assert.equal(same.p.id,faster.id);assert.equal(same.growth.rate,18);assert.equal(same.growth.waitCycles,1);
  assert.equal(rank(visit(earlier,6),visit(faster,3.5)).p.id,earlier.id);
  assert.equal(rank(visit(faster,3.5)).p.id,earlier.id);
  assert.equal(rank(visit(earlier,25),visit(faster,26)).p.id,faster.id);
  earlier.stats.int=6;assert.equal(rank(visit(faster,3.5)).p.id,faster.id);
  earlier.stats.int=10;assert.equal(rank(visit(earlier,4),visit(faster,3.5)).p.id,earlier.id);
});

test('探险轮换：六个名额不重复，未实际满级仍可收尾，满级后按剩余合格人选替补',()=>{
  const view=fourExplorerView(),{state}=view;
  state.depth=50;view.drops.minMinutes=120;
  const candidates=state.residents.slice(4);
  for(const person of candidates){
    Object.assign(person.stats,{str:10,end:10,agi:10,int:10,lck:3});
    Object.assign(person,{xp:person.id<7?7202:6912,hp:436});
  }
  const flags={...api.defaults,development:true,optimize:true,explore:true,sodaEfficiency:true};
  const next=record=>api.plan(api.model(view),flags,record,14).actions.filter(action=>action.kind==='explore-start');
  const first=next({});assert.equal(first.length,6);assert.equal(new Set(first.map(action=>action.id)).size,6);
  assert.deepEqual(Array.from(first.slice(0,2),action=>action.id),[5,6]);
  const record={levelingVisits:Array.from(first,action=>({id:action.id,at:view.serverTime,count:1}))};
  view.serverTime+=10800000;state.lastSettledAt=view.serverTime;
  Object.assign(candidates[0],{xp:7203,hp:443});
  const second=next(record);assert.equal(second[0].id,6);assert.equal(second.length,6);
  assert.equal(second.some(action=>action.id===5),false);
  assert.deepEqual(Array.from(second.slice(1,3),action=>action.id),[11,12]);
  assert.ok(second.every(action=>action.growth&&action.growth.combat>=action.growth.combatFloor));
});

test('经验池：排除锁定/未成年/满级/预约，原生整池分配，上限截断，不花废料',()=>{
  const v=campaignView();v.state.dismissalXp=600;
  const before=JSON.stringify(v),c=api.xp(api.model(v),[],[5]);
  assert.equal(c.id,5);assert.equal(c.amount,600);assert.equal(c.kind,'dismissal-xp');assert.equal(JSON.stringify(v),before);
  v.state.residents[4].xp=7190;const near=api.xp(api.model(v),[],[5]);assert.equal(near.amount,13);
  v.state.residents[4].locked=true;assert.notEqual(api.xp(api.model(v),[],[5])?.id,5);
  assert.equal(api.xp(api.model(v),v.state.residents.map(p=>p.id)),null);
  v.state.dismissalXp=0;assert.equal(api.xp(api.model(v)),null);
});

test('经验分配回执：必须原请求、同账号、经验增加及池扣减同时吻合',()=>{
  const v=campaignView();v.state.dismissalXp=600;const c=api.xp(api.model(v),[],[5]);
  const p={id:'xp-op',kind:c.kind,targets:c.targets,vaultNo:77,campaignKey:'native-xp-key',before:{serverTime:v.serverTime,campaign:{choice:c,ids:[],hp:142}}};
  assert.equal(api.valid(p),true);
  const request={idempotencyKey:p.campaignKey,action:api.action(p.kind,p.targets)};
  assert.equal(api.proof(p,200,request,{view:v}),null);
  v.state.residents[4].xp+=600;assert.equal(api.proof(p,200,request,{view:v}),null);
  v.state.dismissalXp=0;const proof=api.proof(p,200,request,{view:v});assert.ok(proof);
  assert.equal(api.proof(p,200,{...request,action:{...request.action,amount:599}},{view:v}),null);
  assert.equal(api.proof(p,500,request,{view:v}),null);
  assert.equal(api.proof(p,200,request,{view:{...v,vaultNo:78}}),null);
  assert.equal(api.confirmed({...p,result:{campaignProof:proof}},api.model(v)),true);
});

function transferScene(){
  const v=campaignView(),s=v.state;
  s.residents[4].roomId=2;s.residents[5].roomId=4;
  const c={enabled:true,laborInvestmentEnabled:true,reserved:[],parentResidents:[],departureResidents:[],projects:[],
    constructionPolicy:{build:true,upgrade:true,dig:false,scrapLimit:10000,partsLimit:100,scrapReserve:0,partsReserve:0,spent:{scrap:0,parts:0}}};
  return {v,s,c};
}
test('200人发展机制：没有闲人仍能把过剩供给工人纳入新回收站，施工前不搬人',()=>{
  const {v,s,c}=transferScene(),m=api.model(v),before=JSON.stringify(v);
  assert.ok(s.residents.every(p=>p.roomId!==null));
  const plan=api.development(m,14,c),project=plan.candidates.find(p=>p.kind==='build'&&p.type==='scrap');
  assert.ok(project,plan.notes.join('\n'));assert.ok(project.workforce.some(p=>p.transfer));
  assert.ok(project.workforce.every(p=>p.id!==1&&p.id!==3));
  assert.equal(JSON.stringify(v),before);
});
test('扩建人手：联合离岗而非逐人重复用余量，已预约/锁定/在建不会重复留人',()=>{
  const {v,s,c}=transferScene();let m=api.model(v),d=api.needs(m).demand;
  const people=api.donors(m,c,d,'scrap');assert.equal(people.length,1);
  const after=api.without(m,people.map(p=>p.id));assert.ok(after.food>=d.food*1.2);
  c.reserved=[2,5];assert.equal(api.donors(m,c,d,'scrap').length,0);
  c.reserved=[];s.residents.filter(p=>p.roomId===2).forEach(p=>p.locked=true);assert.equal(api.donors(api.model(v),c,d,'scrap').length,0);
  s.residents.forEach(p=>p.locked=false);s.rooms.push({...s.rooms[3],id:90,builtAt:v.serverTime+600000});
  assert.equal(api.donors(api.model(v),c,d,'scrap').length,0);
});
test('优化关闭不消费经验；发展探险带练级证据，退休只作建议',()=>{
  const v=fourExplorerView();v.state.dismissalXp=600;
  const cfg={...api.defaults,development:true,explore:true,optimize:true};
  const plan=api.plan(api.model(v),cfg,{},14);
  assert.ok(plan.actions.some(a=>a.kind==='dismissal-xp'));
  assert.ok(plan.actions.some(a=>a.kind==='explore-start'&&a.growth));
  assert.ok(!api.plan(api.model(v),{...cfg,optimize:false},{},14).actions.some(a=>a.kind==='dismissal-xp'));
  assert.ok(!plan.actions.some(a=>['retire','dismiss','buy_perk'].includes(a.kind)));
  assert.equal(api.record({roles:[],trips:[],attempts:[],heals:[],trainingRest:[],levelingVisits:[{id:5,at:v.serverTime,count:1}]}),true);
});

function batchScene(amounts,freeCapacity,crew=[],batch=30){
  const rooms=amounts.map((stored,index)=>({id:index+1,type:'scrap',stored,width:1,builtAt:0,upgradeAt:null}));
  const residents=crew.flatMap((values,index)=>values.map(xp=>({roomId:index+1,xp,deadAt:null,away:null,adultAt:0})));
  const model={now:50000,state:{rooms,residents}};
  const ready=rooms.map(room=>({id:room.id,batch,resource:'scrap'}));
  const collection={rooms:ready.map(row=>({...row,reason:'ready',freeCapacity,projectedAmount:amounts[row.id-1]}))};
  return {model,ready,collection,pick:reserve=>api.priority(model,ready,collection,reserve)};
}

test('紧仓收取：优先整批入仓量，其次满级人数、有效经验和较少操作，不动库存和居民',()=>{
  const scene=batchScene([90,60,60],120,[[7199,7199],[100],[200]]);
  const before=JSON.stringify(scene);
  assert.deepEqual(structuredClone(scene.pick()),{first:2,count:2,amount:120,xp:8,finishers:0,resource:'scrap'});
  assert.deepEqual(structuredClone(scene.pick({scrap:1})),{first:1,count:1,amount:90,xp:8,finishers:2,resource:'scrap'});
  assert.equal(JSON.stringify(scene),before);
  assert.equal(batchScene([60,60],60,[[3,4],[7202]]).pick().first,2);
  assert.equal(batchScene([60,60],60,[[7203],[3,4]]).pick().first,2);
  assert.equal(batchScene([30,30,60],60).pick().first,3);
  assert.equal(batchScene([37.5,75,37.5],75,[],37.5).pick().first,2);
  assert.equal(batchScene([30,30],60).pick(),null);
});

test('紧仓收取：不为儿童、离家、倒下和超员者加分，不用未落地的整批或缺少的按钮',()=>{
  const scene=batchScene([60,60],60,[[7203,7203,7201],[7]]);
  const {residents,rooms}=scene.model.state;
  residents.unshift(...[{adultAt:50001},{deadAt:1},{away:{}}].map(change=>({...residents[0],xp:7201,...change})));
  assert.equal(scene.pick().first,2);
  for(const field of ['automatic','projectionUncertain']){
    scene.collection.rooms[1][field]=true;assert.equal(scene.pick(),null);delete scene.collection.rooms[1][field];
  }
  for(const field of ['incident','unpowered','sleeping','damaged','upgradeQueuedAt']){
    rooms[1][field]=true;assert.equal(scene.pick(),null);delete rooms[1][field];
  }
  rooms[1].stored=59;assert.equal(scene.pick(),null);rooms[1].stored=60;
  scene.collection.truncated=true;assert.equal(scene.pick(),null);scene.collection.truncated=false;
  scene.collection.rooms[1].reason='controls-not-ready';assert.equal(scene.pick(),null);
  scene.collection.rooms[1].reason='ready';scene.ready.pop();assert.equal(scene.pick(),null);
});

test('紧仓收取：多房组合与穷举对照，所选第一间确实能组成最优解',context=>{
  let seed=4281,changed=0;
  const draw=limit=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%limit;};
  for(let trial=0;trial<1024;trial++){
    const size=3+draw(7),batch=[25,30,37.5,52.5][draw(4)],capacity=(4+draw(5))*batch;
    const amounts=Array.from({length:size},()=>batch*(1+draw(4)));
    const crew=amounts.map(()=>Array.from({length:draw(3)},()=>[12,7198,7201,7203][draw(4)]));
    const pick=batchScene(amounts,capacity,crew,batch).pick();
    if(amounts.reduce((sum,value)=>sum+value,0)<=capacity){assert.equal(pick,null);continue;}
    const compare=(left,right)=>left.amount-right.amount||left.finishers-right.finishers||left.xp-right.xp||right.count-left.count;
    let best={amount:0,finishers:0,xp:0,count:0},eligible=0;
    for(let mask=1;mask<2**size;mask++){
      const score={amount:0,finishers:0,xp:0,count:0};
      for(let index=0;index<size;index++)if(mask&(1<<index)){
        score.amount+=amounts[index];score.count++;
        for(const start of crew[index]){
          const end=Math.min(7203,start+amounts[index]/batch*2);
          score.xp+=end-start;score.finishers+=Number(start<7203&&end===7203);
        }
      }
      if(score.amount>capacity)continue;
      const difference=compare(score,best);
      if(difference>0){best=score;eligible=mask;}
      else if(difference===0)eligible|=mask;
    }
    assert.equal(compare(pick,best),0,`收益 ${trial}`);
    assert.ok(eligible&(1<<(pick.first-1)),`首间 ${trial}`);
    if(pick.first!==1)changed++;
  }
  assert.ok(changed>100);context.diagnostic(`1024 组中 ${changed} 组改变首间收取顺序`);
});

test('生产练级：集中同级同类半空房保持产量；满级、满仓、返回席位不虚增经验',()=>{
  const v=campaignView(),s=v.state;
  s.rooms.push({...s.rooms[3],id:90,floor:3,col:2});s.residents[4].roomId=90;
  let m=api.model(v),c=api.consolidate(m,[s.residents[4]]);assert.ok(c);assert.equal(c.room,4);
  const production=m.production.scrap;s.residents[4].roomId=c.room;
  assert.equal(api.model(v).production.scrap,production);
  assert.equal(api.consolidate(api.model(v),[s.residents[4]]),null,'不会反向反复调岗');
  s.residents[4].roomId=90;m=api.model(v);m.trainingDestinations=[{id:6,room:4}];
  assert.equal(api.consolidate(m,[s.residents[4]]),null);
  s.resources.scrap=api.model(v).caps.scrap;assert.equal(api.consolidate(api.model(v),[s.residents[4]]),null);
  s.resources.scrap=0;s.residents[3].xp=7203;s.residents[4].xp=7203;
  assert.equal(api.consolidate(api.model(v),[s.residents[4]]),null);
});

function splitRecyclers(){
  const view=campaignView(),state=view.state,source={...state.rooms[3],id:90,floor:3,col:2};
  state.rooms.push(source);state.residents[4].roomId=source.id;
  return {view,state,source,worker:state.residents[4],target:state.rooms[3]};
}

test('1.20.54 满批诊断分清投影、机器人、返程预留、缺控件与可复核，投影绝不授权收取',()=>{
  const {view,state,source}=splitRecyclers();source.stored=63;
  const model=api.model(view),row=model.rooms.find(r=>r.id===90),projected=api.project(model,10000);
  const status=(reserve=null,collection=null)=>api.review(model,projected,reserve,false,collection).find(r=>r.id===90)?.reason;
  assert.equal(status(),'eligible');
  assert.equal(status(null,{serverTime:model.now,assessed:true,rooms:[{id:90,reason:'controls-not-ready'}]}),'controls-not-ready');
  assert.equal(status(null,{serverTime:model.now,assessed:true,rooms:[],truncated:true,missingControls:[90]}),'controls-not-ready');
  assert.equal(status(null,{serverTime:model.now-1,assessed:true,rooms:[],missingControls:[90]}),'eligible');
  assert.equal(status({scrap:model.caps.scrap}),'reserved');
  source.stored=62;
  assert.equal(status(),'projected');assert.equal(api.collectable(model,row,projected),false);
  source.upgradeQueuedAt=model.now;assert.equal(status(),'unavailable');source.upgradeQueuedAt=null;
  source.craft={};assert.equal(status(),'unavailable');source.craft=null;
  row.automatic=true;assert.equal(status(),'automatic');row.automatic=false;
  row.projectionUncertain=true;assert.equal(status(),'uncertain');row.projectionUncertain=false;
  state.resources.scrap=model.caps.scrap;assert.equal(status(),'capacity');
});
test('整批复查：预留返程和机器人仓位，不提前预约不确定、异常或缺料房间',()=>{
  const {view,state,source}=splitRecyclers();source.stored=62;
  const model=api.model(view),space=model.caps.scrap-state.resources.scrap;
  const delay=(reserve=null)=>api.delay(api.model(view),reserve,900000);
  assert.equal(delay({scrap:space-63}),600000);assert.equal(delay({scrap:space-62}),null);
  assert.equal(api.delay(model,null,600000),null);
  model.rooms.find(row=>row.id===90).projectionUncertain=true;assert.equal(api.delay(model,null,900000),null);
  for(const condition of ['damaged','sleeping','unpowered','upgradeQueuedAt']){
    source[condition]=condition==='upgradeQueuedAt'?view.serverTime:true;assert.equal(delay(),null);delete source[condition];
  }
  state.rooms.push({...source,id:91,floor:4,stored:63});state.handies=[{floor:4}];
  const shared=api.model(view).caps.scrap-state.resources.scrap;
  assert.equal(delay({scrap:shared-125}),null);assert.equal(delay({scrap:shared-126}),600000);
  source.type='workshop';source.stored=6.29;state.resources.scrap=0;state.handies=[];
  assert.equal(delay(),null);state.resources.scrap=100;assert.equal(delay(),600000);
});

test('批量练级：按两房六小时完整批次比较，扣除值班和满级截断，不虚增产量',()=>{
  const {view,state,worker}=splitRecyclers(),original=structuredClone(view),before=api.model(view);
  const move=api.consolidate(before,[worker]);assert.deepEqual(view,original);
  assert.equal(move.room,4);assert.equal(move.experienceGain,8/6);assert.match(move.reason,/6 小时.*多 8.*经验/);
  const first=api.batches(before).summary;worker.roomId=4;
  const after=api.model(view),second=api.batches(after).summary;
  assert.equal(second.xp-first.xp,8);assert.equal(after.production.scrap,before.production.scrap);
  assert.equal(api.consolidate(after,[worker]),null);
  worker.roomId=90;worker.xp=7202;state.residents[3].xp=7198;
  assert.equal(api.consolidate(api.model(view),[worker]),null);
  state.residents[3].xp=6912;assert.equal(api.consolidate(api.model(view),[worker]).room,4);
});

test('批量练级：在有效增益达标的调岗中，优先六小时能多一人满级；只靠值班就满级的不抢位',()=>{
  const {view,state,target,worker}=splitRecyclers(),finisher=state.residents[5];
  state.rooms.push({...target,id:91,floor:4});finisher.roomId=91;finisher.xp=7190;
  const pick=()=>api.consolidate(api.model(view),[worker]);
  assert.equal(pick().room,91);assert.equal(pick().finishers,1);assert.ok(pick().experienceGain<8/6);
  assert.match(pick().reason,/多 1 人达到 50 级/);
  assert.equal(api.batches(api.model(view)).summary.finishers,0);
  worker.roomId=91;assert.equal(api.batches(api.model(view)).summary.finishers,1);
  assert.match(api.report(api.model(view)),/比只值班预计多 1 人达到 50 级/);
  assert.match(api.report(api.model(view)),new RegExp(`#${finisher.id} 废料房 #91，差 13 点，值班外还需 4 批；预计 \\d+ 批，可满级`));
  worker.roomId=90;finisher.xp=7198;
  assert.equal(pick().room,4);assert.equal(pick().finishers,0);
});

test('生产练级面板：最接近满级三人分开看值班、整批和卡仓，未满人数与实际经验不变',()=>{
  const {view,state,worker}=splitRecyclers();
  for(const person of state.residents)person.xp=7203;
  state.residents[0].xp=7198;state.residents[1].xp=7150;state.residents[2].xp=7100;
  worker.xp=7196.5;
  const model=api.model(view),before=JSON.stringify(model);
  const text=api.report(model,{scrap:model.caps.scrap});
  const rows=text.split('同房共享批次）：\n')[1].split('\n');
  assert.equal(rows.length,3);
  assert.match(rows[0],/差 5 点，预计只值班即可满级/);
  assert.match(rows[1],/差 7 点，值班外还需 1 批；仓容不足，收取批数未计入/);
  assert.match(rows[2],/差 53 点.*预计 \d+ 批，仍差 \d+ 点/);
  assert.equal(JSON.stringify(model),before);
  model.rooms.find(row=>row.id===worker.roomId).projectionUncertain=true;
  assert.match(api.report(model),/还需 1 批；产量待核对/);
  for(const person of state.residents)person.xp=7203;
  assert.doesNotMatch(api.report(api.model(view)),/在岗最接近满级/);
});

test('生产练级面板：按下次结算刻跨日找最早满级，而非经验缺口最小；只值班、仓容不足或不确定时不抢报',()=>{
  const {view,state,worker,target,source}=splitRecyclers();
  view.serverTime=Date.parse('2026-12-15T23:40:00+08:00');state.lastSettledAt=view.serverTime-300000;
  state.resources.scrap=0;state.residents[3].xp=7196;worker.xp=7195;state.residents[0].xp=7202;
  const model=api.model(view),slow=model.rooms.find(row=>row.id===target.id),fast=model.rooms.find(row=>row.id===source.id);
  slow.rate=slow.batch/6;fast.rate=fast.batch;
  const text=api.report(model);
  assert.match(text,/最快 #5，废料房 #90，预计北京时间 12-16 02:35，按累计收取 3 批/);
  assert.match(text,/在岗最接近满级[^\n]*\n#1 [^\n]*\n#4 [^\n]*\n#5 /);
  assert.doesNotMatch(api.report(model,{scrap:model.caps.scrap}),/收取冲满级/);
  fast.projectionUncertain=true;assert.doesNotMatch(api.report(model),/收取冲满级/);
  fast.projectionUncertain=false;fast.stored=4*fast.batch;
  assert.doesNotMatch(api.report(model),/当前存量已够/);
  source.stored=fast.stored;
  assert.match(api.report(model),/最快 #5.*当前存量已够，待收取核对.*4 批/);
  fast.automatic=true;
  assert.match(api.report(model),/最快 #5.*12-15 23:45.*机器人代收 4 批/);
});

test('批量练级：独立生产和经验模型逐十分钟结算，比较6小时与24小时入仓、升级和截断',()=>{
  const resources=createShelterResourceSimulation(),xp=createShelterXpSimulation();
  const rules={duty:'tick-start-prorated',collection:'full-ready-batches',health:'fixed-current-hp',
    activity:'block-unmodeled-xp',precision:'1e-9',source:'固定两名回收员，每刻按整批领取，未启用活动和经验加成'};
  function run(initial,optimized){
    const setup=splitRecyclers(),result=[];let view=setup.view;
    for(const person of setup.state.residents.slice(3,5))person.xp=initial;
    if(optimized){
      const move=api.consolidate(api.model(view),[setup.worker]);
      if(initial===7198)assert.equal(move,null);
      else setup.worker.roomId=move.room;
    }
    const before=view.state.resources.scrap;
    for(let tick=1;tick<=144;tick++){
      const duty=xp.duty(view,rules),step=resources.settleTick(view),receipt=resources.collect(step.view);
      const collection=xp.collection(receipt.view,receipt.ledger.collections,rules);
      assert.deepEqual([...duty.blocked,...collection.blocked],[]);
      view=receipt.view;xp.apply(view,[...duty.awards,...collection.awards]);
      if(tick===36||tick===144){
        const people=view.state.residents.slice(3,5);
        result.push([view.state.resources.scrap-before,Math.round(people.reduce((sum,person)=>sum+Math.min(person.xp,7203)-initial,0)),
          people.filter(person=>xp.level(person)===50).length]);
      }
    }
    return result;
  }
  assert.deepEqual(run(147,false),[[252,20,0],[1008,80,0]]);
  assert.deepEqual(run(147,true),[[252,28,0],[1071,116,0]]);
  assert.deepEqual(run(7140,false),[[378,24,0],[1512,96,0]]);
  assert.deepEqual(run(7140,true),[[378,36,0],[1512,126,2]]);
  assert.deepEqual(run(7198,false),run(7198,true));
});

test('批量练级：保留尾料和待收批次，排除不确定房间、未成年占席和返程挤仓',()=>{
  const {view,state,source,target,worker}=splitRecyclers();
  const choice=(reserve=null)=>api.consolidate(api.model(view),[worker],reserve);
  source.stored=62;assert.equal(choice(),null);source.stored=0;
  target.stored=63;assert.equal(choice(),null);target.stored=0;
  const uncertain=api.model(view);uncertain.rooms.find(row=>row.id===90).projectionUncertain=true;
  assert.equal(api.consolidate(uncertain,[worker]),null);
  const child=state.residents[5];child.roomId=4;child.adultAt=view.serverTime+3600000;
  assert.equal(choice(),null);child.roomId=null;
  const space=api.model(view).caps.scrap-state.resources.scrap;
  assert.equal(choice({scrap:space-252}).room,4);
  assert.equal(choice({scrap:space-251}),null);
  assert.match(api.report(api.model(view),{scrap:space-251}),/废料.*差 1/);
  assert.equal(choice({parts:99999}).room,4);
});

test('批量练级：同资源各房共享余量，机器人在途也占仓；有满级工人仍按未满级人数计算',()=>{
  const {view,state,source,worker}=splitRecyclers();
  source.builtAt=view.serverTime+600000;
  state.rooms.push({...state.rooms[3],id:91,floor:4,col:2,stored:63});state.handies=[{floor:4}];
  view.serverTime+=600000;
  const model=api.model(view),space=model.caps.scrap-state.resources.scrap;
  assert.equal(model.rooms.find(row=>row.id===91).autoCollected,63);
  assert.equal(api.consolidate(model,[worker],{scrap:space-314}),null);
  assert.equal(api.consolidate(model,[worker],{scrap:space-315}).room,4);
  assert.equal(api.batches(model).summary.learners,5);worker.xp=7203;
  assert.equal(api.batches(api.model(view)).summary.learners,4);
});

test('批量练级：优先提示能多一人满级的仓容缺口，不把潜力算进预计经验',()=>{
  const {view,state}=splitRecyclers();
  state.residents[0].xp=7196;state.residents[1].xp=7199;state.residents[2].xp=7203;
  const model=api.model(view),base=api.batches(model);
  const reserve=Object.fromEntries(['power','scrap','food','water'].map(key=>[key,base.free[key]+20]));
  const summary=api.batches(model,reserve).summary;
  assert.equal(summary.xp,0);assert.equal(summary.finishers,0);
  const advice=api.report(model,reserve);
  assert.match(advice,/预计合计 0 收取经验/);
  assert.match(advice,/已满级 1 人.*只值班.*1 人/);
  assert.match(advice,/练级优先核对电力.*20.*1 点收取经验.*1 人满级/);
  model.rooms.find(row=>row.resource==='power').projectionUncertain=true;
  assert.match(api.report(model,reserve),/练级优先核对废料/);
  assert.doesNotMatch(api.report(model),/练级优先核对/);
  assert.deepEqual(api.batches(model,reserve).summary.blocked.find(row=>row.key==='power').missing,null);
});

test('批量练级：多种工人组合下逐房复算产速、席位、仓容、满级数及有效经验',context=>{
  let seed=20261215,moved=0,rejected=0;
  const draw=limit=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/4294967296*limit);};
  for(let trial=0;trial<640;trial++){
    const {view,state,source,target}=splitRecyclers();
    target.level=source.level=1+draw(3);source.width=1+draw(3);target.width=1+draw(3);
    source.type=target.type=['power','water','diner','scrap'][draw(4)];
    const key=source.type==='diner'?'food':source.type;
    state.resources[key]=draw(100);
    const crew=state.residents.slice(3,5);
    for(const room of [source,target]){
      const added=draw(room.width*2);
      for(let index=0;index<added;index++){
        const person={...structuredClone(crew[0]),id:state.residents.length+1,roomId:room.id};
        state.residents.push(person);crew.push(person);
      }
    }
    for(const person of crew){
      person.xp=[147,7140,7188,7196,7199,7203,draw(7203)][draw(7)];
      person.happiness=60+draw(41);person.locked=draw(9)===0;
      for(const stat of Object.keys(person.stats))person.stats[stat]=1+draw(10);
    }
    const reserve={[key]:draw(4)===0?api.model(view).caps[key]:0};
    const before=api.model(view),summary=api.batches(before,reserve).summary;
    const move=api.consolidate(before,crew,reserve);
    if(!move){rejected++;continue;}
    moved++;
    const person=crew.find(worker=>worker.id===move.id),room=state.rooms.find(row=>row.id===move.room);
    assert.equal(person.roomId,move.from);assert.equal(person.locked,false);
    assert.ok(crew.filter(worker=>worker.roomId===move.room).length<room.width*2);
    person.roomId=move.room;
    const after=api.model(view),updated=api.batches(after,reserve).summary;
    assert.ok(after.production[key]>=before.production[key]-1e-8,`production ${trial}`);
    assert.ok(!updated.blocked.some(item=>item.key===key),`capacity ${trial}`);
    assert.equal(updated.finishers-summary.finishers,move.finishers);
    assert.ok(move.finishers>=0);assert.ok(move.experienceGain>=.25);
    assert.ok(Math.abs(updated.xp-summary.xp-6*move.experienceGain)<1e-8,`xp ${trial}`);
  }
  context.diagnostic(`模拟 ${moved} 次调岗，${rejected} 次维持原岗位`);
  assert.ok(moved>40&&rejected>40);
});

test('长期发展：集中练级不牺牲散热增产，不调去待收整批、损坏、排队或休眠房间',()=>{
  const view=campaignView(),state=view.state,room=state.rooms[3],worker=state.residents[4];
  state.rooms.push({...room,id:90,floor:3,col:2},{...room,id:91,type:'cooling_tower',floor:3,col:3});
  worker.roomId=90;state.residents[5].roomId=91;
  const next=()=>api.consolidate(api.model(view),[worker]);
  assert.equal(next(),null);
  state.residents[5].roomId=null;assert.equal(next()?.room,room.id);
  for(const key of ['sleeping','damaged','upgradeQueuedAt']){
    room[key]=key==='upgradeQueuedAt'?view.serverTime+600000:true;assert.equal(next(),null);delete room[key];
  }
  room.stored=api.model(view).rooms.find(row=>row.id===room.id).batch;assert.equal(next(),null);
});

test('真实200人规模：供给有余可腾出人手，退休评估保护觉醒居民、父母和锁定者',()=>{
  const v=fullRosterAllocationView(200),s=v.state;
  for(const p of s.residents){p.xp=2523;p.stats={str:10,per:10,end:10,cha:10,int:10,agi:10,lck:10};p.hp=303;}
  s.legacy.points=0;const m=api.model(v),before=JSON.stringify(v);
  assert.equal(m.populationCap,200);assert.equal(s.residents.length,200);
  const donors=api.donors(m,{laborInvestmentEnabled:true},api.needs(m).demand,'scrap');assert.equal(donors.length,2);
  const advice=api.retirement(m,[1,2,3]);assert.ok(advice);assert.ok(advice.candidates.length);
  assert.ok(advice.candidates.every(p=>p.id>3&&p.points===2));assert.equal(advice.automatic,false);
  assert.equal(JSON.stringify(v),before);
  const awakened=new Set(advice.candidates.map(person=>person.id));
  for(const person of s.residents)if(awakened.has(person.id))person.awakened=true;
  const next=api.retirement(api.model(v),[1,2,3]);
  assert.ok(next.candidates.length>0);assert.ok(next.candidates.every(person=>!awakened.has(person.id)));
  s.residents.forEach(person=>person.awakened=true);assert.equal(api.retirement(api.model(v)).candidates.length,0);
  s.residents.forEach(person=>person.awakened=false);
  s.residents.forEach(p=>p.locked=true);assert.equal(api.retirement(api.model(v)).candidates.length,0);
  s.legacy.perks.production=10;assert.equal(api.retirement(api.model(v)),null);
});
