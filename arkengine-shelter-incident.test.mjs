import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {campaignView} from './arkengine-shelter-campaign.fixture.mjs';

const source=readFileSync(process.env.ARKENGINE_TEST_SOURCE||new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
const declarations=['shelterRooms','shelterBuildRules','campaignDefaults'].map(name=>source.match(new RegExp(`const ${name}\\s*=[^;]*;`))[0]).join('\n');
const code=source.slice(source.indexOf('  function shelterWorkerRate('),source.indexOf('  function readShelter('));
const api=vm.runInNewContext(`${declarations}\n${code}\n({model:shelterModel,plan:shelterDefensePlan,campaign:shelterCampaignPlan})`,{
  objectState:x=>x!==null&&typeof x==='object'&&!Array.isArray(x),
  shelterResources:{power:'电力',food:'食物',water:'净水',scrap:'废料',parts:'零件',stimpak:'治疗针'}});
const record=extra=>({roles:[],trips:[],attempts:[],heals:[],trainingRest:[],defense:[],families:[],...extra});
const run=(v,r=record(),cfg={defense:true})=>api.plan(api.model(v),cfg,r);
const normalize=x=>JSON.parse(JSON.stringify(x));
function incident(kind='fire'){
  const v=campaignView();v.state.rooms.find(r=>r.id===3).incident={kind,hp:9.4,maxHp:19};
  return v;
}
for(const kind of ['raiders','fire','rats','leak','beast'])test(`native rescue targets the affected room, not a resident: ${kind}`,()=>{
  const view=incident(kind),before=JSON.stringify(view),plan=run(view);
  assert.deepEqual(normalize(plan.actions.map(action=>[action.kind,action.targets,action.incidentKind,action.present])),[['rescue',[3],kind,1]]);
  assert.ok(plan.busy);assert.equal(JSON.stringify(view),before);
});
for(const [start,expected,batchCount] of [[0,102,34],[99,102,1],[100,103,1],[101,101,0]])test(`native rescue: ${start} present, stop after crossing 100`,()=>{
  const view=incident(),state=view.state,base=state.residents[0];
  state.residents=Array.from({length:110},(_,index)=>({...base,id:index+1,name:`成人${index+1}`,roomId:index<start?3:null}));
  let batches=0;
  for(;batches<38;batches++){
    const plan=run(view);if(!plan.actions.length)break;
    assert.deepEqual(normalize(plan.actions.map(action=>action.targets)),[[3]]);
    for(const person of state.residents.filter(person=>person.roomId!==3).slice(0,3))person.roomId=3;
  }
  assert.equal(batches,batchCount);assert.equal(state.residents.filter(person=>person.roomId===3).length,expected);
  assert.equal(run(view).busy,true);state.rooms.find(room=>room.id===3).incident=null;assert.deepEqual(normalize(run(view).actions),[]);
});
test('native rescue: exhausted home roster excludes children, away, deceased and incapacitated residents',()=>{
  const view=incident(),state=view.state;for(const person of state.residents)person.roomId=3;
  for(const [index,change] of [{adultAt:view.serverTime+1},{away:{kind:'explore'}},{deadAt:view.serverTime},{hp:0}].entries())Object.assign(state.residents[index],{roomId:2},change);
  assert.deepEqual(normalize(run(view).actions),[]);
});
test('local incident: keep rescuers while active, then return using the existing journal',()=>{
  const v=incident(),s=v.state;s.residents[3].roomId=3;s.residents[4].roomId=3;
  const r=record({defense:[{id:4,room:3,from:4,at:v.serverTime-1}]});
  assert.ok(!run(v,r).actions.some(a=>a.role==='defense-release'));
  s.rooms.find(r=>r.id===3).incident=null;
  assert.deepEqual(normalize(run(v,r).actions.map(a=>[a.id,a.room,a.role])),[[4,4,'defense-release']]);
});
test('local incident: disabled, unknown kinds and pending native actions do not dispatch new rescuers',()=>{
  assert.equal(run(incident(),record(),{defense:false}).actions.length,0);
  assert.equal(run(incident('unknown')).actions.length,0);
  assert.equal(run(incident(),record({pending:{id:'unknown'}})).actions.length,0);
});
test('local incident: raiders retain priority without pulling people out of another active incident',()=>{
  const v=incident(),s=v.state;s.rooms.push({...s.rooms[0],id:90,type:'door',incident:{kind:'raiders',hp:80,maxHp:80}});
  const p=run(v);assert.deepEqual(normalize(p.actions.map(a=>[a.kind,a.room])),[['rescue',90],['rescue',3]]);
  assert.ok(!p.actions.some(a=>a.id===3));
});
test('manual responder protection leaves urgent healing available without dispatching a native batch',()=>{
  const view=incident('raiders');view.state.residents[2].hp=20;
  const settings={defense:true,medical:true,reserve:2,maintenanceOnly:true};
  const plan=()=>api.campaign(api.model(view),settings,record({defenseManual:[2]}));
  assert.deepEqual(normalize(plan().actions.map(action=>[action.kind,action.id])),[['stimpak',3]]);
  view.state.resources.stimpak=2;assert.deepEqual(normalize(plan().actions),[]);
  view.state.residents[1].roomId=3;
  assert.deepEqual(normalize(plan().actions.map(action=>[action.kind,action.room])),[['rescue',3]]);
});

test('1.20.49 两房事件 194 名在家成人预留生产人员，核对每批三人的上界',()=>{
  const v=incident(),s=v.state;
  s.rooms.push({...s.rooms[0],id:90,type:'door',incident:{kind:'raiders',hp:80,maxHp:80}});
  const producer=s.rooms.find(r=>r.type==='power'&&!r.incident)??s.rooms.find(r=>r.id!==3&&r.id!==90);
  producer.type='power';
  s.residents=Array.from({length:200},(_,i)=>({...s.residents[0],id:i+1,name:'成人'+i,roomId:i===0?3:i>=170&&i<194?producer.id:null,away:i>=194?{kind:'explore'}:null}));
  const next=(power=855,prior=null)=>api.plan({...api.model(v),worldPreview:true,demand:{power:826.875,food:200,water:200},
    production:{power,food:630,water:441}},{defense:true},record(),prior);
  assert.equal(next(0).actions.length,0);
  const first=next();
  const keeper=s.residents[170];keeper.roomId=3;
  const reduced=next(855,first.supplyFloor);
  assert.equal(reduced.actions.length,0);assert.equal(reduced.rescueBudget.stop,'关键岗位已减员');
  keeper.roomId=producer.id;
  let n=0;
  for(;n<70;n++){
    const plan=next(),action=plan.actions[0];
    if(!action)break;
    const pool=s.residents.filter(p=>!p.away&&![3,90].includes(p.roomId));
    for(const person of pool.slice(0,3))person.roomId=action.room;
  }
  assert.ok(n>0&&n<60,'实际批数 '+n);
  assert.equal(s.residents.filter(p=>p.roomId===producer.id).length,24);
  assert.match(next().notes.join(' '),/保供/);
  assert.ok(next().rescueBudget.reserve>=24);
  s.rooms.forEach(r=>r.incident=null);
  assert.equal(next().active,false);
});
