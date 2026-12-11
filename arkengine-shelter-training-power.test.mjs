import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {fullPowerPrerequisiteView} from './arkengine-shelter-campaign.fixture.mjs';
import {setupPowerInvestment} from './arkengine-shelter-power-investment.fixture.mjs';

const source=readFileSync(process.env.ARKENGINE_TEST_SOURCE||new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
function setup(){
  // Synthetic continuation of the existing power fixture: reproduce the log's
  // full main plant + one worker/one trainee seat in a level-one secondary plant.
  const v=fullPowerPrerequisiteView(Date.parse('2026-11-15T06:25:00Z')),s=v.state,base=s.rooms[0],person=s.residents[0];
  s.depth=9;
  s.rooms.push({...base,id:3001,type:'power',floor:9,col:2,width:1,level:1},
    {...base,id:3002,type:'quarters',floor:9,col:3,width:2,level:1},
    {...base,id:2009,type:'elevator',floor:9,col:1,width:1,level:1});
  s.rooms.find(r=>r.id===8).trainStat='str';
  for(const [id,roomId] of [[9001,3001],[9002,8],[9003,3002],[9004,3002]])s.residents.push({
    ...structuredClone(person),id,name:'回归居民'+id,roomId,training:id===9002?.5:0,stats:{...person.stats,str:id>=9003?6:3}});
  for(const p of s.residents.filter(p=>p.roomId===1))p.happiness=100;
  s.resources.scrap=6000;s.resources.parts=50;
  const f={view:v,state:{campaign:{roles:[{id:9002,room:8,role:'training',purpose:'production',stat:'str',base:3,
    at:v.serverTime-1800000,until:v.serverTime+7200000,windowEnd:v.serverTime+168*3600000,destination:3001}],
    trips:[],attempts:[],heals:[],trainingRest:[]}},
    campaign:{training:true,explore:false,quests:false,medical:false,radio:false,combatGear:false,dailyGoals:false,
      help:false,craftDaily:false,defense:false},
    construction:{build:true,upgrade:true,dig:false,budgetMode:'stock',scrapLimit:10000,partsLimit:100,scrapReserve:100,partsReserve:0}};
  const x=setupPowerInvestment(source,f,'production');x.context.shelterPopulationTarget=40;
  const m=x.api.model(x.f.view),primary=m.rooms.find(r=>r.id===1).rate,secondary=m.rooms.find(r=>r.id===3001).rate;
  // Current reserve is met, but one additional production room misses it by .6/h.
  const happiness=(((m.demand.power*1.2+.6-secondary)/primary)-.6)/.004;
  assert.ok(happiness>=0&&happiness<=100);
  for(const p of x.f.view.state.residents.filter(p=>p.roomId===1))p.happiness=happiness;
  return x;
}

test('训练期间补电：升级现有发电站后回到就业建设，不提前占岗或中断训练',()=>{
  const x=setup(),s=x.f.view.state,{m,campaign,development}=x.plan(),before=JSON.stringify(x.f);
  assert.ok(m.production.power>=m.demand.power*1.2&&m.production.power<(m.demand.power+1)*1.2);
  assert.equal(campaign.trainingDestinations.length,0);assert.equal(campaign.powerPreparation,null);
  assert.equal(development.next.project?.type,'power');
  const project=x.api.construction(m);
  assert.equal(project?.kind,'upgrade');assert.equal(project.type,'power');assert.equal(project.id,3001);
  assert.equal(x.api.staff(m),null);
  assert.equal(JSON.stringify(x.f),before,'规划不得提前调岗或花费');
  const power=s.rooms.find(room=>room.id===project.id);power.upgradeAt=x.f.view.serverTime+600000;
  s.resources.scrap-=project.cost.scrap;s.resources.parts-=project.cost.parts;
  assert.equal(x.api.construction(x.plan().m),null,'已开工补电不再启动第二项');
  x.f.view.serverTime=power.upgradeAt;s.lastSettledAt=x.f.view.serverTime;power.upgradeAt=null;power.level++;
  const build=x.api.construction(x.api.model(x.f.view));
  assert.equal(build?.kind,'build');assert.equal(build.type,'scrap','补电完工须返回就业目标');
  s.resources.scrap-=build.cost.scrap;s.resources.parts-=build.cost.parts;
  s.rooms.push({...power,id:3004,type:'scrap',floor:build.floor,col:build.col,level:1,width:1,
    stored:0,builtAt:x.f.view.serverTime+600000});
  x.f.view.serverTime+=600000;s.lastSettledAt=x.f.view.serverTime;
  const employed=[];
  for(let seat=0;seat<2;seat++){
    const move=x.api.staff(x.api.model(x.f.view));assert.equal(move?.room,3004);
    employed.push(move.id);s.residents.find(person=>person.id===move.id).roomId=move.room;
  }
  assert.deepEqual(employed.sort(),[9003,9004]);
  assert.equal(s.residents.find(p=>p.id===9002).roomId,8,'已开始的训练保持');
  assert.equal(s.residents.filter(p=>p.roomId===3001).length,1);
});

test('训练返岗占位补电：不预留旧席位，已就绪工程可先执行，原安全门槛保持',()=>{
  const free=setup();free.context.shelterState.campaign.roles[0].destination=4;
  assert.equal(free.plan().campaign.powerPreparation,null);
  assert.equal(free.plan().campaign.trainingDestinations.length,0);
  assert.equal(free.api.construction(free.plan().m)?.id,3001,'the funded existing power upgrade remains executable');
  free.context.shelterConstruction.dig=true;
  assert.equal(free.api.construction(free.plan().m)?.continuousDig,true);
  for(const change of ['construction-off','pending','held','reserve']){
    const x=setup();
    if(change==='construction-off'){x.context.shelterConstruction.upgrade=false;x.context.shelterConstruction.build=false;}
    if(change==='pending')x.context.shelterPending={id:'unknown'};
    if(change==='held'){
      x.context.shelterStaffHold='manual';
      assert.equal(x.plan().campaign.powerPreparation,null,'人工暂停调岗时不新增人手准备');continue;
    }
    if(change==='reserve')x.context.shelterConstruction.scrapReserve=x.f.view.state.resources.scrap;
    assert.equal(x.api.construction(x.plan().m),null,change);
  }
});
