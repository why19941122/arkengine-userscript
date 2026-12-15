import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {setupParentPreparation,parentPreparationScene,priorParentUpgrade} from './arkengine-shelter-parent-preparation.fixture.mjs';
import {fullRosterAllocationView} from './arkengine-shelter-campaign.fixture.mjs';
const source=readFileSync(process.env.ARKENGINE_TEST_SOURCE||new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
const plain=x=>JSON.parse(JSON.stringify(x));
const training=p=>p.actions.filter(a=>a.preparation);

test('十二月避难所规模重建：195人向200人发展，原训练记录跨格后十对候选仍能规划，刷新不续期',()=>{
  const now=Date.parse('2026-12-09T15:01:22.998+08:00'),seed=parentPreparationScene();
  seed.view=fullRosterAllocationView(200,now);const state=seed.view.state;state.residents.length=195;
  const old=priorParentUpgrade(now),[trainee,partner]=state.residents.slice(-2);
  state.depth++;state.rooms.push({...state.rooms[0],id:old.room,type:'training',trainStat:old.stat,level:2,width:1,floor:state.depth,col:2});
  Object.assign(trainee,{id:old.id,roomId:old.room,training:.2});trainee.stats[old.stat]=old.base+1;partner.id=956;
  Object.assign(state.resources,{scrap:33005,power:33521,food:19479,water:17127,parts:126,stimpak:449});
  seed.state.families=[];seed.state.parentPreparation={version:1,pairs:[{a:trainee.id,b:partner.id,target:10,at:1796528661060}]};
  seed.state.campaign.roles=[old];const fixture=setupParentPreparation(source,seed);fixture.context.shelterPopulationTarget=200;
  assert.ok(fixture.api.valid(fixture.context.shelterState.campaign));const before=JSON.stringify(fixture.f.view);
  fixture.schedule();const saved=fixture.context.shelterState;
  assert.equal(JSON.stringify(fixture.f.view),before);assert.ok(fixture.api.valid(saved.campaign));
  assert.equal(saved.parentPreparation.pairs.length,10);assert.ok(saved.parentPreparation.pairs.some(pair=>pair.a===trainee.id&&pair.b===partner.id));
  const roles=saved.campaign.roles.filter(role=>role.id===old.id);assert.equal(roles.length,1);
  const [role]=roles;assert.equal(role.base,5);assert.equal(role.room,466);assert.equal(role.purpose,'parent');
  assert.equal(role.upgradeUntil,undefined);assert.equal(role.at,now);assert.ok(role.until>now);
  fixture.context.shelterState=plain(saved);fixture.tick();fixture.schedule();
  assert.deepEqual(plain(fixture.context.shelterState.campaign.roles.filter(entry=>entry.id===old.id)),plain(roles));
});

for(const merged of [false,true])test('升级后父母续训：下一格不继承旧升级期限，同人只保存一条；房号变更='+merged,()=>{
  const fixture=setupParentPreparation(source),first=training(fixture.schedule())[0];fixture.apply(first);
  const record=fixture.context.shelterState.campaign,role=record.roles.find(entry=>entry.id===first.id);
  const resident=fixture.f.view.state.residents.find(person=>person.id===role.id),room=fixture.f.view.state.rooms.find(entry=>entry.id===role.room);
  Object.assign(role,{upgradeUntil:role.at+600000,until:role.at+7200000});assert.ok(fixture.api.valid(record));
  fixture.tick(3);resident.stats[role.stat]++;resident.training=.2;
  if(merged){room.id=999;resident.roomId=999;}
  fixture.schedule();const saved=fixture.context.shelterState.campaign;
  assert.ok(fixture.api.valid(saved));const roles=saved.roles.filter(entry=>entry.id===first.id);assert.equal(roles.length,1);
  const [next]=roles;assert.equal(next.room,room.id);assert.equal(next.base,resident.stats[role.stat]);
  assert.equal(next.at,fixture.m().now);assert.ok(next.until>next.at);assert.equal(next.upgradeUntil,undefined);
  fixture.context.shelterState=plain(fixture.context.shelterState);fixture.tick();fixture.schedule();
  assert.deepEqual(plain(fixture.context.shelterState.campaign.roles.find(entry=>entry.id===first.id)),plain(next));
});

function singleTrainingSupply(){
  const x=setupParentPreparation(source),s=x.f.view.state,at=x.m().now;
  x.context.shelterState.parentPreparation={version:1,pairs:[{a:4,b:5,target:10,at},{a:6,b:7,target:10,at}]};
  for(const person of s.residents.filter(p=>[4,5].includes(p.id)))for(const stat of Object.keys(person.stats))person.stats[stat]=10;
  const trainee=s.residents.find(p=>p.id===4);trainee.roomId=1;trainee.stats.per=8;s.residents.find(p=>p.id===1).roomId=4;
  return x;
}

test('居民定位退避：只延后本人送训，刷新后仍选其他家长，换岗、换所或到期不再拦截',()=>{
  const storage=new Map(),fresh=()=>{const fixture=setupParentPreparation(source);
    fixture.context.sessionStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
    return fixture;};
  const initial=fresh(),first=training(initial.schedule())[0],model=initial.m();assert.ok(first);
  const lookup=vm.runInContext('shelterTrainingLookupStops',initial.context),resident=model.state.residents.find(person=>person.id===first.id);
  const [hold]=lookup(model,resident);assert.equal(hold.id,first.id);
  const next=fresh(),nextModel=next.m(),nextLookup=vm.runInContext('shelterTrainingLookupStops',next.context);
  assert.equal(nextLookup(nextModel)[0].id,first.id);
  const moves=training(next.schedule());assert.ok(moves.length>0);assert.ok(moves.every(move=>move.id!==first.id));
  assert.equal(nextLookup({...nextModel,view:{...nextModel.view,vaultNo:nextModel.view.vaultNo+1}}).length,0);
  resident.roomId=999;assert.equal(lookup(model).length,0);
  next.context.Date={now:()=>hold.until};assert.equal(nextLookup(nextModel).length,0);
  assert.equal(training(next.schedule())[0].id,first.id);
});

test('滚动培养：接替单个发电家长，真实到岗后送训，不要求伴侣同时离岗',()=>{
  const x=singleTrainingSupply(),s=x.f.view.state,plan=x.schedule();
  assert.ok(!training(plan).some(a=>a.id===4));const move=x.api.staff(x.m());
  assert.equal(move?.trainingReliefFor,4);assert.equal(move.room,1);assert.ok(![4,5,6,7].includes(move.id));
  assert.ok(!training(x.schedule()).some(a=>a.id===4));s.residents.find(p=>p.id===move.id).roomId=move.room;x.tick();
  const assigned=training(x.schedule())[0];assert.equal(assigned?.id,4);assert.equal(assigned.stat,'per');
  assert.equal(s.residents.find(p=>p.id===5).roomId,4);
});

test('滚动培养：供电无空位、无感知训练席或不足两小时储备时不借人',()=>{
  for(const gate of ['power-seat','training-seat','stock']){
    const x=singleTrainingSupply(),s=x.f.view.state;
    if(gate==='power-seat')Object.assign(s.residents[0],{roomId:1,away:{kind:'explore'}});
    if(gate==='training-seat')s.rooms.find(r=>r.trainStat==='per').unpowered=true;
    if(gate==='stock')s.resources.food=0;
    const plan=x.schedule();assert.ok(!plan.parentTrainingRelief,gate);assert.ok(!training(plan).some(a=>a.id===4),gate);
    const evidence=plan.parentTrainingSupply.find(row=>row.id===4);assert.ok(evidence.afterDeparture<evidence.required);
    if(gate==='power-seat')assert.equal(evidence.reliefRooms,0);
    if(gate==='training-seat')assert.equal(evidence.trainingAvailable,false);
  }
});

test('滚动培养：夫妻同在发电岗，单人离开已安全就直接补感知，不等两人共同离岗',()=>{
  const x=singleTrainingSupply(),s=x.f.view.state;s.residents.find(p=>p.id===5).roomId=1;
  const after=vm.runInContext('shelterProductionWithout',x.context),m=x.m();
  assert.ok(after(m,[4]).power>=m.demand.power*1.2);assert.ok(after(m,[4,5]).power<m.demand.power*1.2);
  const plan=x.schedule();assert.equal(plan.parentTrainingRelief,undefined);
  assert.deepEqual(training(plan).map(a=>[a.id,a.stat]).flat().join(','),'4,per');
});

test('滚动培养：满属性原家庭保持配偶和宿舍，毕业腾出名额并实际启动下一对',()=>{
  const x=setupParentPreparation(source),s=x.f.view.state,store=x.context.shelterState;
  for(const p of s.residents.filter(p=>[8,9].includes(p.id)))for(const stat of Object.keys(p.stats))p.stats[stat]=10;
  store.parentPreparation={version:1,pairs:[{a:8,b:9,target:10,at:1},{a:4,b:5,target:10,at:1}]};
  x.schedule();const current=x.context.shelterState;
  assert.deepEqual(plain(current.families),[{a:8,b:9,room:7}]);
  assert.deepEqual(plain(current.parentPreparation.pairs.map(f=>[f.a,f.b])),[[4,5],[6,7]]);
  for(const p of s.residents.filter(p=>[4,5].includes(p.id)))p.hp=50;
  x.tick();const next=training(x.schedule())[0];assert.ok([6,7].includes(next?.id));x.apply(next);
  assert.equal(s.residents.find(p=>p.id===next.id).roomId,next.room);
  assert.ok(x.api.pairAllowed(x.m(),s.residents.filter(p=>[8,9].includes(p.id)),current.parentPreparation,true));
});

test('滚动培养：没有宿舍的毕业配对跨刷新不拆散，不占两个在训名额',()=>{
  const x=setupParentPreparation(source),s=x.f.view.state;
  x.context.shelterState.families=[];x.context.shelterState.parentPreparation={version:1,pairs:[{a:8,b:9,target:10,at:1}]};
  for(const p of s.residents.filter(p=>[8,9].includes(p.id)))for(const stat of Object.keys(p.stats))p.stats[stat]=10;
  x.schedule();const saved=plain(x.context.shelterState.parentPreparation);
  assert.deepEqual(saved.ready.map(f=>[f.a,f.b]),[[8,9]]);assert.equal(saved.pairs.length,2);
  assert.equal(x.api.validPreparation(saved),true);assert.equal(x.api.validPreparation({...saved,ready:[saved.pairs[0]]}),false);
  const reload=setupParentPreparation(source,{...x.f,state:plain(x.context.shelterState)});reload.schedule();
  assert.deepEqual(plain(reload.context.shelterState.parentPreparation),saved);
  const people=s.residents.filter(p=>[8,9].includes(p.id));assert.ok(x.api.pairAllowed(x.m(),people,saved));
  assert.ok(!x.api.pairAllowed(x.m(),[people[0],s.residents[0]],saved));
});

test('满床预备：全10配偶不拆给学员，不提前入住，刷新释放床位后才接续',()=>{
  const session=setupParentPreparation(source),state=session.f.view.state;
  session.context.shelterState.families=[];
  state.rooms=state.rooms.filter(room=>room.id!==7);
  state.rooms.find(room=>room.id===5).level=1;
  for(let id=10;id<=12;id++)state.residents.push({...structuredClone(state.residents[3]),id,name:`儿童${id}`,
    roomId:5,adultAt:session.f.view.serverTime+3600000});
  for(const parent of state.residents.filter(person=>[6,7].includes(person.id)))
    for(const stat of Object.keys(parent.stats))parent.stats[stat]=10;
  session.f.campaign.training=false;
  assert.equal(session.m().populationCap,state.residents.length);
  session.api.update(session.m());const saved=plain(session.context.shelterState);
  assert.deepEqual(saved.parentPreparation.ready?.map(pair=>[pair.a,pair.b]),[[6,7]]);
  assert.deepEqual(saved.parentPreparation.pairs.map(pair=>[pair.a,pair.b]),[[4,5],[8,9]]);
  const reload=setupParentPreparation(source,{...session.f,state:saved});
  assert.notEqual(reload.api.staff(reload.m())?.room,5);assert.ok(!reload.context.shelterState.pair);
  assert.deepEqual(plain(reload.context.shelterState.parentPreparation),saved.parentPreparation);
  reload.f.view.state.residents.pop();reload.tick();
  const choice=reload.api.staff(reload.m());assert.deepEqual([choice.id,choice.room],[6,5]);
  const pair=reload.context.shelterState.pair;assert.deepEqual([pair.a,pair.b],[6,7]);
});

test('父母预培养：失效宿舍释放被动家庭，真实感情、待产和当前训练保留',()=>{
  for(const protection of ['none','romance','birth','unknown-birth','training']){
    const x=setupParentPreparation(source),s=x.f.view.state;
    x.context.shelterState.families=[{a:4,b:5,room:999}];
    if(protection==='romance')s.residents.find(p=>p.id===4).romance={partnerId:5};
    if(protection==='birth')s.births=[{roomId:999,parents:[4,5],dueAt:x.m().now+3600000}];
    if(protection==='unknown-birth')s.births=[{roomId:999,dueAt:x.m().now+3600000}];
    if(protection==='training'){
      s.residents.find(p=>p.id===4).roomId=93;
      x.context.shelterState.campaign.roles=[{id:4,room:93,role:'training',purpose:'parent',stat:'cha',base:3,at:x.m().now,until:x.m().now+3600000}];
    }
    assert.equal(x.api.remember(x.m()).length,protection==='none'?0:1,protection);
  }
});

test('父母预培养：旧家庭优先质量而非编号，祖先数据保持不变',()=>{
  const x=setupParentPreparation(source),s=x.f.view.state,before=JSON.stringify(s);
  x.context.shelterState.families=[{a:8,b:9,room:7},{a:4,b:5,room:5}];
  assert.deepEqual(plain(x.api.remember(x.m())).map(f=>f.a),[4,8]);assert.equal(JSON.stringify(s),before);
});

test('父母预培养：保存两对无亲缘候选，未达标不生育且刷新不换人',()=>{
  const x=setupParentPreparation(source),plan=x.schedule(),saved=plain(x.context.shelterState.parentPreparation);
  assert.equal(saved.pairs.length,2);assert.equal(x.api.validPreparation(saved),true);
  assert.deepEqual(saved.pairs.flatMap(f=>[f.a,f.b]),[4,5,6,7]);
  assert.equal(training(plan).length,1);assert.equal(training(plan)[0].stat,'cha');
  assert.equal(x.api.pairAllowed(x.m(),x.f.view.state.residents.filter(p=>[4,5].includes(p.id)),saved),false);
  x.f.view.state.residents.find(p=>p.id===9).stats.lck=10;x.tick();x.schedule();
  assert.deepEqual(plain(x.context.shelterState.parentPreparation),saved);
  const reloaded=setupParentPreparation(source,{...x.f,state:plain(x.context.shelterState)});reloaded.schedule();
  assert.deepEqual(plain(reloaded.context.shelterState.parentPreparation),saved);
});

test('发展提速：134人口可以预备八对，低供给时先排候选而不批准离岗',()=>{
  const x=setupParentPreparation(source),s=x.f.view.state,adult=s.residents.find(person=>person.id===4);
  x.context.shelterPopulationTarget=200;
  for(let id=10;id<=134;id++)s.residents.push({...structuredClone(adult),id,name:`增员${id}`,roomId:null});
  s.resources.water=0;x.api.update(x.m());
  const cohort=plain(x.context.shelterState.parentPreparation);
  assert.equal(cohort.pairs.length,8);assert.equal(new Set(cohort.pairs.flatMap(pair=>[pair.a,pair.b])).size,16);
  assert.ok(x.api.validPreparation(cohort));assert.equal(training(x.schedule()).length,0);
  x.tick();x.api.update(x.m());assert.deepEqual(plain(x.context.shelterState.parentPreparation),cohort);
});

test('发展提速：72人口有六个训练席时，三对依次到岗同时在训且不动生产工人',()=>{
  const x=setupParentPreparation(source),s=x.f.view.state;x.context.shelterPopulationTarget=200;
  for(let id=10;id<=72;id++)s.residents.push({...structuredClone(s.residents[3]),id,name:`增员${id}`,
    roomId:id<=24?1+(id-10)%3:null,adultAt:id<=24?0:x.m().now+86400000});
  for(const room of s.rooms.filter(room=>room.id<=3))Object.assign(room,{width:3,floor:room.id,col:2});
  s.rooms.find(room=>room.id===5).col=5;s.rooms.find(room=>room.id===7).col=5;
  Object.assign(s.rooms.find(room=>room.id===6),{floor:4,col:3});s.rooms.find(room=>room.id===93).width=3;
  for(const person of s.residents)for(const stat of Object.keys(person.stats))person.stats[stat]=
    person.id>=4&&person.id<=9?(stat==='cha'?9:10):8;
  const workers=()=>s.residents.filter(person=>[1,2,3].includes(person.roomId)).map(person=>[person.id,person.roomId]);
  const before=workers();for(let turn=0;turn<6;turn++){
    const move=training(x.schedule())[0];assert.ok(move);assert.equal(move.room,93);x.apply(move);x.tick();
  }
  assert.deepEqual(s.residents.filter(person=>person.roomId===93).map(person=>person.id),[4,5,6,7,8,9]);
  assert.deepEqual(workers(),before);const next=training(x.schedule())[0];
  assert.ok(next);assert.notEqual(next.room,93);assert.ok(![4,5,6,7,8,9].includes(next.id));
  const output=vm.runInContext('shelterProductionWithout',x.context)(x.m(),[next.id]);
  for(const [key,rate] of Object.entries(x.api.growth(x.m()).demand))assert.ok(output[key]>=1.2*rate,key);
});

test('发展提速：训练名单满时仍登记已满属性的新配偶，不能拆原配',()=>{
  const x=setupParentPreparation(source),s=x.f.view.state;
  x.context.shelterState.parentPreparation={version:1,pairs:[{a:4,b:5,target:10,at:1},{a:6,b:7,target:10,at:1}]};
  for(const id of [10,11])s.residents.push({...structuredClone(s.residents[0]),id,name:`毕业${id}`,roomId:null});
  x.api.update(x.m());const saved=plain(x.context.shelterState.parentPreparation);
  assert.ok(saved.ready?.some(pair=>pair.a===10&&pair.b===11));assert.equal(saved.pairs.length,2);
  assert.ok(x.api.pairAllowed(x.m(),s.residents.filter(person=>[10,11].includes(person.id)),saved));
  assert.equal(x.api.pairAllowed(x.m(),s.residents.filter(person=>[4,10].includes(person.id)),saved),false);
});

test('原家庭暂缺一人：不拆配偶、不占宿舍换届，刷新后仍可培养其他居民',()=>{
  for(const absent of [{deadAt:1,hp:0},{away:{kind:'explore'}}]){
    const seed=parentPreparationScene(),people=seed.view.state.residents,original=plain(seed.state.families);
    Object.assign(people.find(person=>person.id===8),absent);
    const partner=people.find(person=>person.id===9);partner.roomId=null;
    for(const stat of Object.keys(partner.stats))partner.stats[stat]=10;
    for(let visit=0;visit<2;visit++){
      const session=setupParentPreparation(source,seed),model=session.m();
      const families=session.api.remember(model),context=session.api.pairing(model,families,()=>true);
      assert.equal(context.replaceable.size,0);
      assert.ok(!context.rooms.some(room=>room.id===7)&&context.rooms.some(room=>room.id===5));
      assert.ok(!context.candidates.some(person=>[8,9].includes(person.id)));
      const plan=session.schedule();seed.state=plain(session.context.shelterState);
      assert.deepEqual(seed.state.families,original);
      assert.deepEqual(seed.state.parentPreparation.pairs.flatMap(pair=>[pair.a,pair.b]),[4,5,6,7]);
      assert.ok(training(plan).some(action=>[4,5,6,7].includes(action.id)));
    }
    Object.assign(people.find(person=>person.id===8),{deadAt:null,hp:100,away:null});
    const restored=setupParentPreparation(source,seed);
    assert.equal(restored.api.pairing(restored.m(),seed.state.families,()=>true).replaceable.size,1);
  }
});

test('旧配偶外出时保留双方，另选可用成人实际入训',()=>{
  const x=setupParentPreparation(source),s=x.f.view.state;
  x.context.shelterState.parentPreparation={version:1,pairs:[{a:4,b:5,target:10,at:1},{a:6,b:7,target:10,at:1}]};
  for(const person of s.residents.filter(person=>[4,5,6,7].includes(person.id)))person.away={kind:'explore'};
  for(const id of [10,11])s.residents.push({...structuredClone(s.residents[3]),id,name:`接训${id}`,away:null,roomId:null});
  x.api.update(x.m());const saved=x.context.shelterState.parentPreparation;
  assert.ok(saved.pairs.some(pair=>pair.a===4&&pair.b===5));assert.ok(saved.pairs.some(pair=>pair.a===6&&pair.b===7));
  const move=training(x.schedule())[0];assert.ok(move&&!([4,5,6,7].includes(move.id)));x.apply(move);
  assert.equal(s.rooms.find(room=>room.id===s.residents.find(person=>person.id===move.id).roomId).type,'training');
});

test('已有多对毕业时同时排队，第一对被预留不挡另一对进入生育调度',()=>{
  const x=setupParentPreparation(source),s=x.f.view.state;x.context.shelterState.families=[];
  for(const person of s.residents.filter(person=>[4,5,6,7].includes(person.id))){person.roomId=null;for(const stat of Object.keys(person.stats))person.stats[stat]=10;}
  x.api.update(x.m());const saved=x.context.shelterState.parentPreparation;
  assert.equal(saved.ready.length,2);const handoff=vm.runInContext('shelterPreparedHandoff',x.context);
  const first=saved.ready[0],second=saved.ready[1];assert.ok(handoff(x.m(),{reserved:[first.a,first.b]}));
  assert.equal(handoff(x.m(),{reserved:[first.a,first.b,second.a,second.b]}),false);
});

test('父母预培养：无冷却也能训练，主配对同训，回执保留用途且不预留生产岗',()=>{
  const x=setupParentPreparation(source),first=training(x.schedule())[0];assert.ok(first);x.apply(first);
  assert.equal(x.api.valid(x.context.shelterState.campaign),true);
  assert.equal(x.context.shelterState.campaign.roles[0].preparation,true);
  x.tick();const next=x.schedule();
  assert.ok(!next.actions.some(a=>a.id===first.id&&a.role==='training-release'));
  assert.equal(training(next)[0]?.id,5,'main pair uses the remaining seat first');
  assert.ok(!training(next).some(a=>a.id===6),'secondary pair yields to main pair');
  const p=x.f.view.state.residents.find(p=>p.id===first.id);p.stats.cha=4;p.training=0;x.tick();
  assert.ok(!x.schedule().actions.some(a=>a.id===p.id&&a.role==='training-release'));
  assert.equal(p.roomId,first.room);assert.equal(x.context.shelterState.campaign.roles.find(r=>r.id===p.id).destination,undefined);
});

test('父母预培养：共同供给不足不追加，真实断供返岗而非继续培养',()=>{
  const x=setupParentPreparation(source),a=training(x.schedule())[0];x.apply(a);
  x.f.view.state.resources.food=0;x.tick();const plan=x.schedule();
  assert.equal(training(plan).length,0);assert.ok(plan.actions.some(r=>r.id===a.id&&r.role==='training-release'));
});

test('跨格训练保护：预培养父母下一格90%继续训练，全项10门槛保留且不占原岗位',()=>{
  const context=setupParentPreparation(source),first=training(context.schedule())[0];context.apply(first);
  const person=context.f.view.state.residents.find(entry=>entry.id===first.id);
  person.stats[first.stat]++;person.training=.9;context.tick(6);
  const plan=context.schedule(),role=context.context.shelterState.campaign.roles.find(entry=>entry.id===person.id);
  assert.ok(!plan.actions.some(action=>action.id===person.id&&action.role==='training-release'));
  assert.equal(role.base,person.stats[first.stat]);assert.equal(role.preparation,true);assert.equal(role.destination,undefined);
  assert.equal(context.api.valid(context.context.shelterState.campaign),true);
  const saved=plain(role);context.tick();context.schedule();
  assert.deepEqual(plain(context.context.shelterState.campaign.roles.find(entry=>entry.id===person.id)),saved);
  person.stats[first.stat]++;person.training=0;context.tick();
  assert.ok(!context.schedule().actions.some(action=>action.id===person.id&&action.role==='training-release'));
});

test('训练连续生命周期：父母收尾直接使用训练计时，不扫描无关生产返岗收益',()=>{
  const instrumented=source.replace('function shelterTrainingReturn(m,p,room,horizonHours=168,commitments={}) {',
    '$& globalThis.trainingReturnEvaluations=(globalThis.trainingReturnEvaluations||0)+1;');
  const context=setupParentPreparation(instrumented),first=training(context.schedule())[0];context.apply(first);
  const person=context.f.view.state.residents.find(entry=>entry.id===first.id),role=context.context.shelterState.campaign.roles[0];
  person.stats[first.stat]++;person.training=.9;context.tick();
  const finish=vm.runInContext('shelterTrainingFinish',context.context);
  const room=context.f.view.state.rooms.find(entry=>entry.id===person.roomId);
  const cfg={...context.f.campaign,development:true,parentTraining:true};
  const record={...context.context.shelterState.campaign,parentPreparation:context.context.shelterState.parentPreparation};
  context.context.trainingReturnEvaluations=0;
  const retained=finish(context.m(),person,room,cfg,record,role);
  assert.equal(retained.base,person.stats[first.stat]);assert.equal(retained.preparation,true);assert.equal(retained.destination,undefined);
  assert.equal(context.context.trainingReturnEvaluations,0);
  assert.equal(finish(context.m(),person,room,{...cfg,parentPreparation:false},record,role),null);
});

test('父母预培养：双方七项均达10才放行，装备和另一位高属性不能抵消短板',()=>{
  const x=setupParentPreparation(source);x.schedule();const saved=x.context.shelterState.parentPreparation;
  const pair=x.f.view.state.residents.filter(p=>[4,5].includes(p.id));
  pair[0].stats.cha=10;assert.equal(x.api.pairAllowed(x.m(),pair,saved),false);
  pair.forEach(person=>Object.keys(person.stats).forEach(stat=>person.stats[stat]=10));
  assert.equal(x.api.pairAllowed(x.m(),pair,saved),true);
  pair[1].stats.lck=9;pair[1].outfitId=999;x.f.view.state.items.push({id:999,slot:'outfit',bonus:{lck:10}});
  assert.equal(x.api.pairAllowed(x.m(),pair,saved),false);
  assert.equal(x.api.pairAllowed(x.m(),[pair[0],x.f.view.state.residents.find(p=>p.id===7)],saved),false);
});

test('父母预培养：亲缘不完整或共同祖先均不录用，不借训练绕过关系保护',()=>{
  const x=setupParentPreparation(source),s=x.f.view.state;
  s.residents.find(p=>p.id===5).parents=[1,2];s.residents.find(p=>p.id===4).parents=[1,2];
  s.residents.find(p=>p.id===6).parents=[999,998];x.schedule();
  assert.ok(!x.context.shelterState.parentPreparation.pairs.some(f=>f.a===4&&f.b===5||[f.a,f.b].includes(6)));
});

test('父母预培养：缺少目标属性训练室时请求补建，居民继续生产',()=>{
  const x=setupParentPreparation(source);x.f.view.state.rooms=x.f.view.state.rooms.filter(r=>r.trainStat!=='cha');
  for(const person of x.f.view.state.residents.filter(person=>[4,5,6,7].includes(person.id)))
    for(const stat of Object.keys(person.stats))if(stat!=='cha')person.stats[stat]=10;
  const plan=x.schedule();assert.equal(training(plan).length,0);
  assert.ok(plan.projects.some(p=>p.type==='training'&&p.trainStat==='cha'&&!p.trainingDeadline));
  assert.ok(x.f.view.state.residents.filter(p=>[4,5,6,7].includes(p.id)).every(p=>p.roomId===4));
  Object.assign(x.context.shelterConstruction,{build:true,upgrade:true,dig:true});
  const develop=()=>x.api.development(x.m(),18,x.schedule(),null);
  const funded=develop();assert.equal(funded.next.project.continuousDig,true);
  assert.ok(funded.candidates.some(project=>project.type==='training'&&project.trainStat==='cha'&&!project.blocks.length));
  for(const [dig,scrap] of [[true,3000],[false,5000]]){
    x.context.shelterConstruction.dig=dig;x.f.view.state.resources.scrap=scrap;
    const development=develop();assert.equal(development.next.status,'ready');assert.equal(development.next.project.type,'training');
    assert.equal(development.next.project.trainStat,'cha');
  }
});

test('父母预培养：未知请求、人工暂停与防守期间不选择或改写候选',()=>{
  for(const kind of ['pending','hold','defense']){
    const x=setupParentPreparation(source);
    if(kind==='pending')x.context.shelterPending={id:'unknown'};
    if(kind==='hold')x.context.shelterStaffHold='manual';
    if(kind==='defense')x.context.shelterState.campaign.defense=[{id:4,room:1,from:4,at:x.m().now}];
    if(kind==='defense')x.schedule();else x.api.update(x.m());
    assert.equal(x.context.shelterState.parentPreparation,undefined,kind);
  }
});

test('父母预培养：旧家庭实际返宿舍选择高属性组合，不再优先小编号',()=>{
  const x=setupParentPreparation(source);Object.assign(x.context.shelterCampaign,{training:false,parentPreparation:false});
  x.context.shelterState.families=[{a:4,b:5,room:5},{a:8,b:9,room:7}];
  for(const p of x.f.view.state.residents.filter(p=>[8,9].includes(p.id)))for(const stat of Object.keys(p.stats))p.stats[stat]=10;
  const a=x.api.staff(x.m());assert.equal(a.id,8);assert.equal(a.room,7);assert.match(a.reason,/原配对返回/);
});

test('父母预培养：已达标稳定组合可接替略低属性旧家庭，不再被20%门槛卡住',()=>{
  const x=setupParentPreparation(source);x.schedule();const pair=x.f.view.state.residents.filter(p=>[4,5].includes(p.id));
  pair.forEach(person=>Object.keys(person.stats).forEach(stat=>person.stats[stat]=10));
  const m=x.m(),families=x.context.shelterState.families,c=x.api.pairing(m,families,()=>true);
  // The only usable dorm belongs to the lower-quality bridge family.
  c.rooms=c.rooms.filter(r=>r.id===7);
  const choice=x.api.pairChoice(m,families,c,pair,x.api.assessment(m,pair));
  assert.equal(choice?.room.id,7);assert.equal(choice.replacedFamilies.length,1);
});

test('父母预培养：不拆已有入训家庭的伴侣去组新候选，关闭后保留原用途收尾',()=>{
  const x=setupParentPreparation(source),s=x.f.view.state;
  x.context.shelterState.families=[{a:4,b:5,room:5}];s.residents.find(p=>p.id===4).roomId=93;
  x.context.shelterState.campaign.roles=[{id:4,room:93,role:'training',purpose:'parent',stat:'cha',base:3,at:x.m().now,until:x.m().now+3600000}];
  x.schedule();assert.ok(!x.context.shelterState.parentPreparation.pairs.some(f=>[f.a,f.b].includes(5)));
  x.context.shelterCampaign.parentPreparation=false;x.schedule();assert.equal(x.context.shelterState.parentPreparation,undefined);
  assert.equal(x.context.shelterState.campaign.roles[0].id,4);
});

test('父母预培养：每项短板都受门槛约束，固定训练期限不会因刷新延后',()=>{
  const x=setupParentPreparation(source),a=training(x.schedule())[0];x.apply(a);
  const record=plain(x.context.shelterState.campaign.roles[0]);x.tick();x.schedule();
  assert.equal(x.context.shelterState.campaign.roles[0].until,record.until);
  const f=x.context.shelterState.parentPreparation.pairs[0],ps=x.f.view.state.residents.filter(p=>[f.a,f.b].includes(p.id));
  for(const person of ps)for(const stat of Object.keys(person.stats))person.stats[stat]=10;
  for(const person of ps)for(const stat of ['str','per','end','cha','int','agi','lck']){
    person.stats[stat]=9;assert.equal(x.api.prepared(x.m(),f),false,person.id+':'+stat);person.stats[stat]=10;
  }
  assert.equal(x.api.prepared(x.m(),f),true);
});

test('父母预培养：旧4点目标迁移到10，候选身份与训练期限不变',()=>{
  const state=setupParentPreparation(source),action=training(state.schedule())[0];state.apply(action);
  const before=plain(state.context.shelterState.parentPreparation),until=state.context.shelterState.campaign.roles[0].until;
  state.context.shelterState.parentPreparation.pairs.forEach(pair=>pair.target=4);
  state.tick();state.schedule();
  assert.deepEqual(plain(state.context.shelterState.parentPreparation),before);
  assert.equal(state.context.shelterState.campaign.roles[0].until,until);
  assert.ok(before.pairs.every(pair=>pair.target===10));
  const old=state.f.view.state.residents.filter(person=>[8,9].includes(person.id));
  assert.equal(state.api.pairAllowed(state.m(),old,before,true),false);
  assert.equal(state.api.pairAllowed(state.m(),old,{version:1,pairs:[]},true),false);
});

test('父母预培养：关闭训练只暂停培养，未达标父母仍不能新开生育',()=>{
  const state=setupParentPreparation(source);state.context.shelterCampaign.training=false;
  const campaign=state.schedule(),pair=state.f.view.state.residents.filter(person=>[4,5].includes(person.id));
  assert.equal(training(campaign).length,0);
  assert.equal(state.context.shelterState.parentPreparation.pairs.length,2);
  assert.equal(state.api.pairAllowed(state.m(),pair,state.context.shelterState.parentPreparation),false);
});

test('父母预培养：旧父母同宿舍未开始感情时先退出，双方全10及已开始家庭保留',()=>{
  for(const status of ['below-target','ready','romance','birth','unknown-birth']){
    const state=setupParentPreparation(source),view=state.f.view.state;
    state.context.shelterCampaign.training=false;
    const pair=view.residents.filter(person=>[8,9].includes(person.id));
    pair.forEach(person=>person.roomId=7);
    if(status==='ready')pair.forEach(person=>Object.keys(person.stats).forEach(stat=>person.stats[stat]=10));
    if(status==='romance')pair.forEach((person,index)=>person.romance={partnerId:pair[1-index].id});
    if(status==='birth'||status==='unknown-birth')view.births=[{roomId:7,dueAt:state.m().now+3600000,
      ...(status==='birth'?{parents:[8,9]}:{})}];
    state.schedule();
    const action=state.api.staff(state.m());
    if(status==='below-target'){
      assert.ok([8,9].includes(action?.id));assert.equal(action.room,null);
      assert.match(action.reason,/七项基础属性.*10/);
      state.apply(action);state.tick();
      const next=state.api.staff(state.m());
      assert.ok(!next||next.room!==7,'未达标不能重新团聚生育');
    }else assert.ok(!action?.reason.includes('七项基础属性'),status);
  }
});

test('父母预培养：已有一级房仍升级空房，排除该房新入训且实际建设可开工',()=>{
  const state=setupParentPreparation(source);state.context.shelterConstruction.upgrade=true;
  const campaign=state.schedule(),project=campaign.projects.find(project=>project.upgradeId);
  assert.ok(project);assert.equal(project.type,'training');
  assert.ok(!campaign.actions.some(action=>action.room===project.upgradeId));
  const development=state.api.development(state.m(),18,campaign,null);
  assert.equal(development.next.status,'ready');assert.equal(development.next.project.id,project.upgradeId);
  assert.equal(development.next.project.kind,'upgrade');
});

test('父母预培养：满级、有人训练、预算不足和供电不足均不抢先升级',()=>{
  for(const condition of ['full','occupied','budget','power']){
    const state=setupParentPreparation(source);state.context.shelterConstruction.upgrade=true;
    const rooms=state.f.view.state.rooms.filter(room=>room.type==='training');
    if(condition==='full')rooms.forEach(room=>room.level=3);
    if(condition==='occupied'){
      state.f.view.state.rooms=state.f.view.state.rooms.filter(room=>room.type!=='training'||room.id===93);
      state.f.view.state.residents.find(person=>person.id===9).roomId=93;
    }
    if(condition==='budget')state.context.shelterConstruction.scrapLimit=1;
    if(condition==='power')state.f.view.state.residents.find(person=>person.id===1).roomId=null;
    const campaign=state.schedule();assert.ok(!campaign.projects.some(project=>project.upgradeId),condition);
    if(condition==='occupied')assert.ok(!campaign.actions.some(action=>action.id===9),condition);
  }
});
