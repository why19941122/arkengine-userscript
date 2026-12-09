import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync,writeFileSync} from 'node:fs';
import vm from 'node:vm';
import {setupPowerInvestment} from './arkengine-shelter-power-investment.fixture.mjs';
import {levelEfficiencySeed} from './arkengine-shelter-level-efficiency.fixture.mjs';
import {createShelterResourceSimulation} from './arkengine-shelter-resource-simulation.mjs';

const source=readFileSync(process.env.ARKENGINE_TEST_SOURCE||new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
function setup(scrap=1200){
  const x=setupPowerInvestment(source,levelEfficiencySeed({scrap}));
  x.context.shelterPopulationTarget=200;x.context.shelterLevelTarget='auto';
  return x;
}
const sim=createShelterResourceSimulation(),base={scrap:80,storage:80,quarters:120,power:100,diner:100,water:100,
  medbay:300,workshop:500,training:400,radio:800,armory:600,tailor:600};
function replay(seed,route,onFinish,waitHours=0){
  let v=structuredClone(seed),spent={scrap:0,parts:0},completed=0,minimum=Infinity;
  const start=v.serverTime,levels={},score=()=>2*v.state.residents.filter(p=>p.deadAt===null).length+
    3*v.state.depth+v.state.rooms.filter(r=>r.builtAt<=v.serverTime&&!['elevator','door'].includes(r.type))
    .reduce((n,r)=>n+r.width*r.level,0);
  const collect=()=>{
    for(const r of [...v.state.rooms]){
      if(!['power','diner','water','scrap','workshop'].includes(r.type))continue;
      const resource={power:'power',diner:'food',water:'water',scrap:'scrap',workshop:'parts'}[r.type],
        batch={power:30,diner:25,water:25,scrap:30,workshop:3}[r.type]*r.width*[0,1,1.5,2.1][r.level],
        amount=Math.floor((r.stored+1e-9)/batch)*batch;
      if(amount>0&&v.state.resources[resource]+amount<=sim.capacities(v)[resource]+1e-9)v=sim.collect(v,r.id).view;
    }
  };
  const until=hours=>{
    const at=start+Math.round(hours*3600000);
    while(v.serverTime+1<at){
      const next=sim.settleTick(v);v=next.view;
      for(const k of ['power','food','water'])assert.equal(next.ledger.unserved[k],0,'基础供给不能透支');
      minimum=Math.min(minimum,...Object.values(v.state.resources));
      for(const r of v.state.rooms)if(r.upgradeAt!==null&&r.upgradeAt<=v.serverTime){r.upgradeAt=null;r.level++;completed++;}
      collect();
      const level=1+Math.floor(Math.sqrt((score()-30))/1.5);
      for(let target=24;target<=level;target++)levels[target]??=(v.serverTime-start)/3600000;
    }
  };
  until(waitHours);
  for(const step of route.steps){
    until(step.startHours);const c=step.project,s=v.state;
    const room=c.kind==='upgrade'?s.rooms.find(r=>r.id===c.id):null;
    if(c.kind==='upgrade')assert.ok(room&&room.type===c.type&&room.level+1===c.level);
    else assert.ok(c.kind==='build'&&!s.rooms.some(r=>r.floor===c.floor&&r.col<=c.col&&c.col<r.col+r.width));
    const initialScore=score();
    const cost=c.kind==='upgrade'?{scrap:Math.ceil(base[room.type]*room.width*(room.level===1?2.5:6)),parts:room.level===2?15*room.width:0}:
      {scrap:Math.ceil(base[c.type]*(1+.2*s.rooms.filter(r=>r.type===c.type).reduce((n,r)=>n+r.width,0))),parts:0};
    assert.deepEqual({...c.cost},cost,'每次按实际宽度和已建数量重新计价 '+c.kind+' '+c.type);
    for(const k of ['scrap','parts']){assert.ok(s.resources[k]+1e-7>=cost[k],`${k}库存不足`);s.resources[k]-=cost[k];spent[k]+=cost[k];}
    const finish=start+Math.round(step.finishHours*3600000);
    if(room){assert.equal(room.upgradeAt,null);room.upgradeAt=finish;}
    else s.rooms.push({id:`new:${c.floor}:${c.col}`,type:c.type,floor:c.floor,col:c.col,width:1,level:1,
      builtAt:finish,upgradeAt:null,stored:0,incident:null,unpowered:false});
    until(step.finishHours);
    if(!room){
      const added=v.state.rooms.find(r=>r.id===`new:${c.floor}:${c.col}`),left=v.state.rooms.find(r=>r!==added&&r.floor===added.floor&&
        r.col+r.width===added.col&&r.type===added.type&&!r.separate&&r.level===1&&r.width<6&&r.upgradeAt===null);
      if(left){left.width++;v.state.rooms=v.state.rooms.filter(r=>r!==added);}
      completed++;
    }
    assert.equal(score()-initialScore,c.levelGain,'实际完工分数与路线报价');
  }
  if(onFinish){
    let nextId=Math.max(...v.state.rooms.map(r=>Number.isSafeInteger(r.id)?r.id:0))+1;
    for(const room of v.state.rooms)if(typeof room.id==='string')room.id=nextId++;
    v.progress={...v.progress,score:score(),level:1+Math.floor(Math.sqrt(score()-30)/1.5)};
    onFinish(v);
  }
  return {hours:(v.serverTime-start)/3600000,levels,spent,completed,minimum,score:score(),
    scrapRate:v.state.rooms.filter(r=>r.type==='scrap').reduce((n,r)=>n+sim.rate(v,r,v.serverTime),0),resources:v.state.resources};
}

test('连续两级效率：同样200人和材料，独立结算验证两种首步到24和25级的耗时',()=>{
  const comparisons=[];
  for(const scrap of [1200,4500]){
    const x=setup(scrap),before=JSON.stringify(x.f.view),p=x.plan(),d=p.development;
    assert.equal(d.levelProgress.level,23);assert.equal(d.next.project.levelComparison?.targetLevel,25);
    assert.ok(d.routes.length>=2&&d.routes.length<=3);assert.ok(d.routes.every(r=>r.following?.targetScore===1326));
    assert.ok(d.routes.some(r=>r.steps[0].project.type==='scrap')&&d.routes.some(r=>r.steps[0].project.type==='storage'));
    assert.equal(d.next.project.type,scrap===1200?'scrap':'storage','首步随实际可用资金改变');
    const runs=d.routes.map(r=>replay(x.f.view,r));
    for(let i=0;i<runs.length;i++){
      assert.equal(runs[i].score,d.routes[i].score);
      assert.ok(runs[i].score>=1326&&runs[i].score-d.routes[i].steps.at(-1).project.levelGain<1326);
      assert.ok(runs[i].minimum>=-1e-7);
      assert.ok(Math.abs(runs[i].levels[24]-d.routes[i].following.nextHours)<1/6+1e-7);
      assert.ok(Math.abs(runs[i].levels[25]-d.routes[i].hours)<1/6+1e-7);
      assert.ok(d.routes[i].search.expanded<=4096);assert.ok(d.routes[i].search.maxProjects<=192);
    }
    const total=r=>r.levels[24]+r.levels[25];
    for(const other of runs.slice(1))assert.ok(total(runs[0])<=total(other)+1e-8,'两个里程碑的实际等待时间之和');
    assert.equal(JSON.stringify(x.f.view),before,'预测和独立结算不修改真实状态');
    comparisons.push({scrap,first:d.next.project.type,runs});
  }
  if(process.env.ARKENGINE_EFFICIENCY_REPORT)writeFileSync(process.env.ARKENGINE_EFFICIENCY_REPORT,JSON.stringify(comparisons,null,2));
});

test('连续两级效率：备料只覆盖当前选定的近期工程，不冻结远期全部预算',()=>{
  const x=setup(4500),p=x.plan(),d=p.development,c=d.next.project;
  assert.ok(c.levelComparison);assert.ok(c.levelDecision);
  const material=vm.runInContext('shelterDevelopmentMaterialProject',x.context)(d),route=d.routes[0];
  const prefix=route.steps.filter(s=>s.finishHours<=route.following.nextHours+1e-9);
  assert.equal(material.materialProjects.length,prefix.length);
  assert.ok(material.materialProjects.length<route.steps.length);
  assert.equal(material.cost.scrap,prefix.reduce((n,s)=>n+s.project.cost.scrap,0));
  const executable=x.api.construction(p.m);
  for(const key of ['kind','type','id','floor','col','level'])assert.equal(executable?.[key],c[key]);
  assert.deepEqual({...executable.cost},{...c.cost});
  const trace=vm.runInContext('shelterDevelopmentTrace',x.context)(undefined,p.m,d);
  assert.ok(vm.runInContext('validShelterDevelopmentTrace',x.context)(trace));
  assert.ok(trace.active.start.route.steps.length<=8);
  assert.ok(Math.abs(trace.active.start.route.hours-route.following.nextHours)<1e-8);
  assert.equal(trace.active.start.route.score,route.following.nextScore,'近期阶段不能误写成25级的时间和分数');
  assert.ok(vm.runInContext('shelterDevelopmentText',x.context)(d).length<12000,'界面不会输出上百项预测工程');
});

test('连续两级效率：生产加成结束后调整预计收入，按独立事件结算仍可支付全程',()=>{
  const x=setup();x.f.view.env.events=[{kind:'production',percent:150,startsAt:x.f.view.serverTime-3600000,
    endsAt:x.f.view.serverTime+3600000}];
  const p=x.plan(),r=p.development.routes[0];assert.ok(r.following);
  const result=replay(x.f.view,r);assert.ok(Math.abs(result.levels[25]-r.hours)<1/6+1e-7);
  assert.ok(result.minimum>=-1e-7);
});

for(const merged of [false,true])test('仓库后续升级：'+(merged?'合并后按原仓位置和两格费用比较':'独立新仓在72小时比较中保留标识'),()=>{
  const x=setup(1200),view=x.f.view,floor=merged?23:24,col=merged?3:2;
  for(const [key,cap] of Object.entries(sim.capacities(view)))view.state.resources[key]=Math.min(view.state.resources[key],cap);
  const manual=x.api.model(view);
  view.state.handies=[1,2,3,5].map(floor=>({floor}));
  const m=x.api.model(view);
  const build={kind:'build',type:'storage',floor,col,hours:1/6,cost:{scrap:96,parts:0},
    levelInvestment:true,levelGain:1,blocks:[]};
  const upgrade={kind:'upgrade',type:'storage',id:merged?23:`new:${floor}:${col}`,floor,col:2,level:2};
  const routes=vm.runInContext('shelterLevelRoutes',x.context)(m,[build],view.progress.score+(merged?3:2),build,
    {routeSteps:[build,upgrade],campaign:{constructionPolicy:x.f.construction}});
  const route=routes.find(r=>r.complete);
  assert.ok(route,'两项工程按完工后的真实坐标组成完整路线');
  const quoted=route.steps[1].project;
  assert.deepEqual([quoted.id,quoted.floor,quoted.col,quoted.cost.scrap,quoted.hours],
    [upgrade.id,floor,2,merged?400:200,merged?2:1]);
  const independent=replay(view,route);
  const project=vm.runInContext('shelterDevelopmentRouteProjection',x.context);
  const result=project(m,route,x.f.construction);
  assert.equal(result.comparable,true,result.reason);
  assert.deepEqual({...result.paid},independent.spent);
  const manualResult=project(manual,route,x.f.construction);
  assert.equal(manualResult.comparable,false);assert.equal(manualResult.reason,'window-supply');
  for(const changes of [{id:999999},{col:4},{cost:{scrap:1,parts:0}}]){
    const stale=structuredClone(route);Object.assign(stale.steps[1].project,changes);
    assert.equal(project(m,stale,x.f.construction).comparable,false);
  }
});

test('连续扩仓：每次按已完工格数核价，拒绝旧价、重叠和楼层空洞',()=>{
  const x=setup(1200),v=x.f.view;
  for(const [key,cap] of Object.entries(sim.capacities(v)))v.state.resources[key]=Math.min(v.state.resources[key],cap);
  v.state.handies=[1,2,3,5].map(floor=>({floor}));
  const m=x.api.model(v),policy=x.f.construction;
  const first={kind:'build',type:'storage',floor:23,col:3,cost:{scrap:96,parts:0},hours:1/6,levelGain:1,
    levelInvestment:true,layout:{mergeInto:23,targetWidth:2},blocks:[]};
  const routes=vm.runInContext('shelterLevelRoutes',x.context),project=vm.runInContext('shelterDevelopmentRouteProjection',x.context);
  for(const [floor,col,mergeInto,targetWidth] of [[23,4,23,3],[24,2,null,1]]){
    const route=routes(m,[first],v.progress.score+2,first,{campaign:{constructionPolicy:policy},
      routeSteps:[first,{kind:'build',type:'storage',floor,col}]}).find(r=>r.complete);
    assert.ok(route);const next=route.steps[1].project;
    assert.equal(next.cost.scrap,112);assert.deepEqual({...next.layout},{mergeInto,targetWidth});
    const checked=project(m,route,policy);assert.ok(checked.comparable,checked.reason);
    assert.deepEqual({...checked.paid},replay(v,route).spent);assert.equal(checked.paid.scrap,208);
    for(const [change,reason] of [[{cost:{scrap:96,parts:0}},'route-cost-changed'],
      [{layout:first.layout},'route-room-changed'],
      [{floor:23,col:3},'route-room-changed'],[{floor:24,col:3},'route-room-changed'],
      [{floor:v.state.depth+1,col:2},'route-room-changed']]){
      const stale=structuredClone(route);Object.assign(stale.steps[1].project,change);
      assert.equal(project(m,stale,policy).reason,reason);
    }
  }
});

test('生产活动在结算周期中途切换时，工程按实际首个可领取的整批开工',()=>{
  for(const ending of [false,true]){
    const x=setup(1190),v=x.f.view,room=v.state.rooms.find(r=>r.id===4),now=v.serverTime;
    const baseRate=sim.rate(v,room,now);
    room.stored=180-1.25*baseRate/6;
    v.env.events=[{kind:'production',percent:150,startsAt:now+(ending?-1:1)*300000,endsAt:now+(ending?1:12)*300000}];
    const m=x.api.model(v),score=v.progress.score,project={kind:'upgrade',type:'scrap',id:4,level:2,hours:6,
      levelGain:6,cost:{scrap:1200,parts:0},blocks:[]};
    const routes=vm.runInContext('shelterLevelRoutes',x.context)(m,[project],score+1,project,
      {followingScore:score+6,campaign:{constructionPolicy:x.f.construction}});
    let live=v;
    while(live.state.resources.scrap<project.cost.scrap){
      live=sim.collect(sim.settleTick(live).view,room.id).view;
      assert.ok(live.serverTime<=now+1200000);
    }
    assert.ok(routes[0]?.following);
    const forecast=vm.runInContext('shelterMaterialForecast',x.context)(m)(project.cost);
    assert.equal(Math.round(forecast.hours*3600000),live.serverTime-now,'面板整批时间');
    assert.equal(Math.round(routes[0].steps[0].startHours*3600000),live.serverTime-now,ending?'活动结束':'活动开始');
  }
});

test('逐栋重算：200人按最新库存决定下一栋，独立结算实际跨过24级和25级',()=>{
  const records=[];
  for(const scrap of [1200,4500]){
    const x=setup(scrap),start=x.f.view.serverTime,spent={scrap:0,parts:0},levels={},steps=[];
    const caps=sim.capacities(x.f.view);
    for(const [k,cap] of Object.entries(caps))x.f.view.state.resources[k]=Math.min(x.f.view.state.resources[k],cap);
    while(x.f.view.progress.level<25){
      const {development:d}=x.plan(),c=d.next.project;
      assert.ok(c,'连续追级停在 '+JSON.stringify({score:x.f.view.progress.score,next:d.next,steps:steps.slice(-2)}));
      const route=d.routes.find(r=>r.steps[0]&&['kind','type','id','floor','col'].every(k=>r.steps[0].project[k]===c[k]));
      assert.ok(route,'执行动作必须有实际路线 '+JSON.stringify({type:c.type,kind:c.kind,title:c.title,score:x.f.view.progress.score}));
      const prev=x.f.view.progress,step=route.steps[0];
      const result=replay(x.f.view,{steps:[step]},v=>{x.f.view=v;});
      assert.ok(x.f.view.progress.score>prev.score);
      if(x.f.view.progress.level>prev.level)levels[x.f.view.progress.level]=(x.f.view.serverTime-start)/3600000;
      steps.push({kind:c.kind,type:c.type,id:c.id,score:result.score,hours:(x.f.view.serverTime-start)/3600000});
      spent.scrap+=result.spent.scrap;spent.parts+=result.spent.parts;
      assert.ok(steps.length<200);
    }
    assert.ok(levels[25]>levels[24]&&levels[24]>0);
    records.push({scrap,levels,spent,completed:steps.length,first:steps[0],last:steps.at(-1)});
    if(process.env.ARKENGINE_ROLLING_REPORT)writeFileSync(process.env.ARKENGINE_ROLLING_REPORT,JSON.stringify(records,null,2));
  }
});

test('执行入口：攒料后重新读取库存，每栋都通过正式建设选择再付款，连续升到25级',()=>{
  const records=[];
  for(const scrap of [1200,4500]){
    const x=setup(scrap),start=x.f.view.serverTime,caps=sim.capacities(x.f.view),levels={},spent={scrap:0,parts:0};
    for(const [k,cap] of Object.entries(caps))x.f.view.state.resources[k]=Math.min(x.f.view.state.resources[k],cap);
    let completed=0,waits=0;
    while(x.f.view.progress.level<25){
      const {m,development:d}=x.plan(),c=d.next.project;
      assert.ok(c,JSON.stringify({next:d.next,score:x.f.view.progress.score,completed,waits}));
      const choice=x.api.construction(m);
      if(!choice){
        assert.equal(d.next.status,'saving',JSON.stringify({note:x.context.shelterConstructionNote,next:d.next.title,completed,waits}));
        const hours=d.routes.find(r=>r.steps[0]&&['kind','id','floor','col','type'].every(k=>r.steps[0].project[k]===c[k]))?.steps[0].startHours;
        assert.ok(hours>0&&Number.isFinite(hours),'缺料需要有明确的下一次开工检查时间');
        replay(x.f.view,{steps:[]},v=>{x.f.view=v;},hours);
        assert.ok(++waits<300);
        continue;
      }
      for(const k of ['kind','type','id','floor','col','level'])assert.equal(choice[k],c[k]);
      assert.deepEqual({...choice.cost},{...c.cost});
      const prev=x.f.view.progress.level;
      const result=replay(x.f.view,{steps:[{project:c,startHours:0,finishHours:c.hours}]},v=>{x.f.view=v;});
      spent.scrap+=result.spent.scrap;spent.parts+=result.spent.parts;
      if(x.f.view.progress.level>prev)levels[x.f.view.progress.level]=(x.f.view.serverTime-start)/3600000;
      assert.ok(++completed<200);
    }
    assert.ok(waits>0&&levels[25]>levels[24]);
    records.push({scrap,completed,waits,levels,spent,finalScore:x.f.view.progress.score,scrapRate:x.api.model(x.f.view).production.scrap});
    if(process.env.ARKENGINE_ADMISSION_REPORT)writeFileSync(process.env.ARKENGINE_ADMISSION_REPORT,JSON.stringify(records,null,2));
  }
});

test('连续两级效率：无法完成共同目标时回退已有近期计划，已开工或连续下挖优先',()=>{
  for(const mode of ['parts','started','dig','off']){
    const x=setup(),s=x.f.view.state;
    if(mode==='parts'){s.resources.parts=0;x.context.shelterConstruction.build=false;}
    if(mode==='started')s.rooms.find(r=>r.id===4).upgradeAt=x.f.view.serverTime+6*3600000;
    if(mode==='dig'){s.resources.scrap=200000;x.context.shelterConstruction.dig=true;}
    if(mode==='off')x.context.shelterLevelTarget=null;
    const p=x.plan();
    if(mode==='dig')assert.equal(p.development.next.project?.kind,'dig');
    else if(mode==='started'||mode==='off')assert.ok(!p.development.next.project?.levelComparison);
    else {assert.ok(p.development.next.project);assert.ok(!p.development.routes.some(r=>r.following));}
  }
});
