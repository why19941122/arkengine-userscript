import {campaignView} from './arkengine-shelter-campaign.fixture.mjs';
import {setupPowerInvestment} from './arkengine-shelter-power-investment.fixture.mjs';
import vm from 'node:vm';
import {createShelterResourceSimulation} from './arkengine-shelter-resource-simulation.mjs';
import {createShelterFamilySimulation} from './arkengine-shelter-family-simulation.mjs';

export function finishParentStats(view,ids=[7,8]){
  for(const person of view.state.residents.filter(person=>ids.includes(person.id)))
    for(const stat of Object.keys(person.stats))person.stats[stat]=10;
}

// All existing adults already work; one uncommitted recycler seat can receive
// one child. This deliberately excludes the separate idle-adult employment issue.
export function parent72Scene(){
  const view=campaignView(),s=view.state;
  s.rooms.find(r=>r.id===4).width=3;s.resources.scrap=1000;
  for(const id of [7,8])s.residents.push({...structuredClone(s.residents[3]),id,name:'父母候选'+id,parents:[]});
  for(const p of s.residents){
    p.training=0;p.xp=0;p.hp=100;
    if(p.id<5){p.familyCooldownUntil=view.serverTime+24*3600000;continue;}
    p.roomId=4;p.stats=Object.fromEntries(Object.keys(p.stats).map(k=>[k,p.id>=7?5:3]));
    p.stats.cha=p.id>=7?1:9;p.familyCooldownUntil=0;
  }
  return {view,state:{families:[],campaign:{roles:[],trips:[],attempts:[],heals:[],trainingRest:[]}},
    campaign:{training:false,radio:false,explore:false,quests:false,dailyGoals:false,medical:false,help:false,combatGear:false},
    construction:{build:false,upgrade:false,dig:false,budgetMode:'stock',scrapLimit:10000,partsLimit:100,scrapReserve:100,partsReserve:0}};
}
// 离线比较遗传上下界。在线配对只使用当前属性与保供结果。
function shelterParentDevelopmentProjection(m,pair) {
  const unknown=reason=>({comparable:false,hours:72,reason}),s=m.state,assessment=shelterParentAssessment(m,pair);
  if(!assessment||pair.some(p=>!s.rooms.some(r=>r.id===p.roomId&&r.type==='scrap')))
    return unknown('parent-return-job-needs-continuation');
  // Only compare one new child and existing, actually staffed parental jobs.
  // Other idle adults, children, ongoing training and events need a joint plan;
  // never treat their future employment or progress as zero to favor a pair.
  if(s.births.length||s.digging||s.rooms.some(r=>r.builtAt>m.now||r.upgradeAt!==null||r.incident||r.unpowered)||
      s.residents.some(p=>p.deadAt!==null||p.away!==null||p.adultAt>m.now||p.romance||p.roomId===null||
        s.rooms.find(r=>r.id===p.roomId)?.type==='training'))return unknown('existing-work-needs-continuation');
  if((m.view.env?.events||[]).some(e=>e.kind==='production'&&[e.startsAt,e.endsAt].some(t=>t>m.now&&t<m.now+72*3600000)))
    return unknown('production-event-needs-continuation');
  if(!Number.isFinite(s.lastSettledAt)||s.lastSettledAt>m.now||m.now-s.lastSettledAt>=600000)
    return unknown('unsettled-clock');
  const available=s.rooms.filter(r=>r.type==='scrap'&&s.residents.filter(p=>p.roomId===r.id).length<shelterStaffCapacity(m,r))
    .sort((a,b)=>b.level-a.level||a.id-b.id),destination=available[0];
  if(!destination)return unknown('no-backed-child-job');
  const nextTick=Math.max(0,(s.lastSettledAt+600000-m.now)/3600000);
  if(!Number.isFinite(nextTick)||nextTick>1/6+1e-9)return unknown('unknown-settlement-clock');
  // Conditional public rules: one settlement to form romance, base CHA only,
  // three-hour pregnancy + three-hour childhood; one tick for each job handoff.
  const conception=nextTick+Math.ceil(120/assessment.charm-1e-9)/6,
    returnHours=conception+1/6,childWorkHours=conception+6+1/6;
  if(childWorkHours>=72)return unknown('child-outside-window');
  const ids=new Set(pair.map(p=>p.id)),without=shelterModel({...m.view,state:{...s,
    residents:s.residents.map(p=>ids.has(p.id)?{...p,roomId:null}:p)}});
  const simulate=bound=>{
    const p=shelterPlanningStock(m),minimum={power:Infinity,food:Infinity,water:Infinity},checkpoints={};
    // Reserve a full adult mouth from the start. This conservatively covers
    // pregnancy/childhood instead of inventing extra usable supply income.
    p.demand.food++;p.demand.water++;
    if(Object.keys(minimum).some(k=>without.production[k]<p.demand[k]*1.2-1e-9))return null;
    for(const row of p.rooms)row.rate=without.rooms.find(r=>r.id===row.id).rate;
    const child={...pair[0],xp:0,happiness:100,stats:assessment.inheritance[bound],outfitId:null,weaponId:null},
      childRate=shelterWorkerRate(s,m.now,m.view.env,child,destination);
    let returned=false,working=false;
    const sample=()=>Object.fromEntries(Object.keys(p.resources).map(k=>[k,p.resources[k]+
      p.rooms.filter(r=>r.resource===k).reduce((n,r)=>n+r.stored,0)]));
    while(p.hours<72-1e-9){
      const next=Math.min(72,p.hours+1/6,...[returnHours,childWorkHours,24].filter(h=>h>p.hours+1e-9));
      for(const k of Object.keys(minimum)){
        const margin=p.resources[k]-p.demand[k]*(next-p.hours)-2*p.demand[k];
        minimum[k]=Math.min(minimum[k],margin);if(margin<-1e-7)return null;
      }
      if(!shelterAdvancePlanningStock(m,p,next-p.hours))return null;
      if(!returned&&p.hours>=returnHours-1e-9){
        for(const row of p.rooms)row.rate=m.rooms.find(r=>r.id===row.id).rate;returned=true;
      }
      if(!working&&p.hours>=childWorkHours-1e-9){p.rooms.find(r=>r.id===destination.id).rate+=childRate;working=true;}
      if([24,72].some(h=>Math.abs(p.hours-h)<1e-8))checkpoints[Math.round(p.hours)]=sample();
    }
    return {end:sample(),minimumSupply:minimum,checkpoints,childRate,
      scrapRate:p.rooms.filter(r=>r.resource==='scrap').reduce((n,r)=>n+r.rate,0)};
  };
  const lower=simulate('lower'),upper=simulate('upper');
  if(!lower||!upper)return unknown('window-supply');
  return {comparable:true,hours:72,conceptionHours:conception,parentReturnHours:returnHours,childWorkHours,
    childRoom:destination.id,lower,upper,inheritance:assessment.inheritance,
    conditions:'仅一名子女，已有回收空岗；父母孕后回原岗，其他人不调动；固定心情/经验，新生儿按100心情/0经验，无装备；按公开遗传±1范围而非概率，持续整批收取，不计后续生育或训练'};
}

export function setupParent72(source){
  const x=setupPowerInvestment(source,parent72Scene(),'population');
  x.context.shelterPopulationTarget=9;x.context.shelterLevelTarget=8;
  Object.assign(x.api,vm.runInContext(`({population:shelterPopulationPlan,assessment:shelterParentAssessment,
    projection:${shelterParentDevelopmentProjection}})`,x.context));
  x.choose=()=>x.api.population(x.api.model(x.f.view),x.context.shelterState.families,
    {eligible:p=>p.id>=5&&p.familyCooldownUntil<=x.f.view.serverTime,home:()=>true,healthy:()=>true},true);
  return x;
}

// Independent tick transitions. Inheritance offsets are explicit scenarios,
// never random samples or an assumed probability distribution.
export function replayParent72(seed,ids,offset,destination=4){
  const resources=createShelterResourceSimulation(),family=createShelterFamilySimulation(),hour=3600000,tick=600000;
  let view=structuredClone(seed.view);const start=view.serverTime,end=start+72*hour;
  const parents=ids.map(id=>view.state.residents.find(p=>p.id===id)),origins=parents.map(p=>p.roomId);
  const child={...structuredClone(parents[0]),id:999,name:'明确情景子女',roomId:5,parents:[...ids],xp:0,hp:100,happiness:100,
    adultAt:0,training:0,romance:null,away:null,deadAt:null,familyCooldownUntil:0,outfitId:null,weaponId:null,
    stats:Object.fromEntries(Object.keys(parents[0].stats).map(k=>[k,
      Math.min(10,Math.max(1,Math.floor((parents[0].stats[k]+parents[1].stats[k])/2)+offset))]))};
  let plans=[{key:'one-child',source:'explicit conditional first-child comparison',parents:[...ids],roomId:5,stage:'planned',child}];
  const rules={romance:'base-charm-sum-per-120-per-tick',pregnancyMs:3*hour,childhoodMs:3*hour,cooldownMs:6*hour,
    source:'cached public family text; fixed mood/XP and tick handoffs are explicit scenario assumptions'};
  parents.forEach(p=>p.roomId=5);
  let outcome=null,returned=false,working=false;const timeline=[],checkpoints={},minimum={power:Infinity,food:Infinity,water:Infinity};
  while(view.serverTime<end){
    if(plans[0].stage==='planned'||plans[0].stage==='romance'){
      const step=family.prepare(view,plans,rules);assertNoBlocked(step);plans=step.plans;
      const produced=resources.settleTick(view);view=produced.view;
      for(const k of Object.keys(minimum)){minimum[k]=Math.min(minimum[k],produced.ledger.minimumInventory[k]);
        if(produced.ledger.unserved[k])throw Error('Unserved supply in parent comparison');}
      for(const u of step.updates)Object.assign(view.state.residents.find(p=>p.id===u.id),u);
      view.state.births.push(...step.births);if(step.outcomes.length)outcome=step.outcomes[0];
      timeline.push(...step.events);
    }else{
      const produced=resources.settleTick(view);view=produced.view;
      for(const k of Object.keys(minimum)){minimum[k]=Math.min(minimum[k],produced.ledger.minimumInventory[k]);
        if(produced.ledger.unserved[k])throw Error('Unserved supply in parent comparison');}
    }
    if(plans[0].conceivedAt&&!returned&&view.serverTime>=plans[0].conceivedAt+tick){
      ids.forEach((id,i)=>view.state.residents.find(p=>p.id===id).roomId=origins[i]);returned=true;
      timeline.push({kind:'parents-return',at:view.serverTime});
    }
    if(outcome&&view.serverTime>=outcome.dueAt&&!view.state.residents.some(p=>p.id===child.id)){
      view.state.births=[];view.state.residents.push(structuredClone(outcome.resident));plans[0].stage='born';
      timeline.push({kind:'birth',at:view.serverTime});
    }
    if(outcome&&!working&&view.serverTime>=outcome.resident.adultAt+tick){
      if(view.state.rooms.find(r=>r.id===destination).width*2<=view.state.residents.filter(p=>p.roomId===destination).length)
        throw Error('Child job is occupied');
      view.state.residents.find(p=>p.id===child.id).roomId=destination;working=true;
      timeline.push({kind:'child-work',at:view.serverTime});
    }
    view=resources.collect(view).view;
    const elapsed=(view.serverTime-start)/hour;
    if([24,72].includes(elapsed))checkpoints[elapsed]={resources:{...view.state.resources},stored:resources.storedTotals(view)};
  }
  return {parents:ids,offset,childStats:child.stats,timeline:timeline.map(e=>({...e,hours:(e.at-start)/hour})),
    checkpoints,minimum,population:view.state.residents.length,
    people:view.state.residents.map(p=>({id:p.id,room:p.roomId,training:p.training})),
    conditions:'one child; public family timing; fixed mood/XP, newborn100 mood/0XP, explicit genetic offset, existing job, one-tick handoffs, no subsequent births/training/unknown rewards'};
}
function assertNoBlocked(step){if(step.blocked.length||step.paused.length)throw Error(JSON.stringify({blocked:step.blocked,paused:step.paused}));}
