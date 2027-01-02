import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {setupPowerInvestment} from './arkengine-shelter-power-investment.fixture.mjs';
import {readyCampaignConstructionScene,growthInvestmentScene} from './arkengine-shelter-growth-investment.fixture.mjs';
import {worldLifeView,worldRushView,syncWorldLevel} from './arkengine-shelter-campaign.fixture.mjs';

const source=readFileSync(process.env.ARKENGINE_TEST_SOURCE||new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
function setup(fixture=readyCampaignConstructionScene()){
  const {api,context:c,f}=setupPowerInvestment(source,fixture);
  // These scenarios verify admitted building projects; continuous digging has
  // its own priority/continuation coverage and is disabled for this fixture.
  c.shelterConstruction={...c.shelterConstruction,dig:false};
  let local=f.view.serverTime;
  Object.assign(c,{structuredClone,claimPageId:'execution-page',shelterEnabled:true,shelterPopulationContinuous:false,shelterExploreManualUntil:0,
    shelterExecutionDeferrals:new Map(),
    Date:class extends Date{static now(){return local;}}});
  const api2=vm.runInContext(source.slice(source.indexOf('  function shelterExecutionFacts('),source.indexOf('  function shelterWorkStep('))+
    '\n({capture:shelterExecutionCapture,current:shelterExecutionCurrent,defer:shelterExecutionDefer,deferred:shelterExecutionDeferred,recheck:shelterRecheckExpiredWork})',c);
  const model=()=>{const m=api.model(f.view);c.shelterRead={model:m,at:local};return m;};
  const choice={kind:'upgrade',id:4,type:'scrap',level:2,cost:{scrap:400,parts:0},priority:1};
  const capture=(selected=choice)=>{
    if(selected.kind==='dig')c.shelterConstruction.dig=true;
    // A healing proposal is only admitted for an injured resident.
    if(selected.kind==='stimpak')f.view.state.residents.find(p=>p.id===selected.id).hp=30;
    const m=model();return {project:selected,execution:api2.capture(m,selected,['craft','stimpak','explore-start','quest-start'].includes(selected.kind)?selected:null)};
  };
  const advance=ms=>{local+=ms;f.view.serverTime+=ms;};
  return {c,f,api:api2,native:api,model,capture,advance,local:ms=>local+=ms};
}

test('专层报价：重选同一工程时允许房间存量自然增加，减少或人员变化仍撤单',()=>{
  for(const change of ['increase','decrease','resident']){
    const x=setup({...readyCampaignConstructionScene(),view:worldRushView()});
    Object.assign(x.c,{shelterState:{campaign:{roles:[]}},shelterCampaign:{},worldDecisionCache:null,shelterLevelTarget:'auto',
      shelterConstruction:{worldGrowth:true,worldStaff:false,worldLife:true,optimize:true,levelAll:true,worldClaims:true,
        build:true,upgrade:true,dig:true,growthMode:'rush',budgetMode:'stock',scrapLimit:0,partsLimit:0,scrapReserve:100,partsReserve:0}});
    const s=x.f.view.state,room=s.rooms.find(r=>r.type==='scrap');room.stored=1;
    const order={scrap:0,parts:0};
    Object.assign(x.c,{shelterOptimize:true,shelterSodaOrderCurrent:()=>order,shelterRewardPeriodCurrent:()=>true});
    const model=()=>Object.assign(x.model(),{sodaOrder:order});
    const plan=x.c.shelterWorldDecision(model()),choice=plan.choice;
    assert.ok(choice?.rush&&choice.kind==='build',choice?.title||plan.reason);
    const work={project:choice,execution:x.api.capture(model(),choice,null)};
    room.stored+=change==='decrease'?-.01:.01;
    if(change==='resident')s.residents[0].hp--;
    const result=x.api.current(model(),work);
    assert.equal(Boolean(result),change==='increase',JSON.stringify(work.executionFailure));
  }
});

test('1.20.54 专层升级只接纳同一探险的战斗进度，回退、伤亡、人员、库存、改选仍撤单',()=>{
  for(const change of ['battle','loss','regress','home','death','loot','return','identity','log','inventory','choice','unknown']){
    const x=setup({...readyCampaignConstructionScene(),view:worldRushView()}),s=x.f.view.state;
    const v=x.f.view,p=s.residents.at(-1);
    s.rooms.push({...s.rooms.find(r=>r.id===2004),id:1977,type:'power',floor:33,col:2,width:6,level:2,stored:0});
    Object.assign(s.resources,{scrap:70000,power:32000,parts:5000});
    v.env.disaster={type:'deep_freeze',prepEndsAt:v.serverTime-3600000,peakEndsAt:v.serverTime+3600000};
    syncWorldLevel(v);
    const order={scrap:0,parts:0};
    Object.assign(x.c,{shelterState:{campaign:{roles:[]},rushFloors:[{floor:33,vault:v.vaultNo,signature:'[[1977,"power",2,6,2,false]]'}]},
      shelterOptimize:true,shelterSodaOrderCurrent:()=>order,shelterRewardPeriodCurrent:()=>true,
      shelterCampaign:{},worldDecisionCache:null,shelterLevelTarget:'auto',shelterConstruction:{worldGrowth:true,worldStaff:true,
        worldLife:true,optimize:true,peakProduction:true,levelAll:true,worldClaims:true,build:false,upgrade:true,dig:false,
        growthMode:'rush',budgetMode:'stock',scrapLimit:0,partsLimit:0,scrapReserve:100,partsReserve:0}});
    Object.assign(p,{roomId:null,away:{kind:'explore',id:71},hp:70,xp:10});
    s.stats.wins=10;s.daily.counters={win:4};s.season.points=42;
    const trip={id:71,residentId:p.id,startedAt:x.f.view.serverTime-5000,recalledAt:null,returnAt:null,
      log:['出发'],events:2,wins:1,losses:1,nextEventAt:x.f.view.serverTime,loot:{scrap:1}};
    s.explorers=[trip];
    const model=()=>Object.assign(x.model(),{sodaOrder:order});
    const plan=x.c.shelterWorldDecision(model()),choice=plan.choice;
    assert.ok(choice?.rush&&choice.kind==='upgrade'&&choice.id===1977,JSON.stringify([choice,plan.reason]));
    const work={project:choice,execution:x.api.capture(model(),choice,null)};x.advance(5000);
    trip.events++;trip.nextEventAt+=60000;trip.log.push('遭遇');trip.loot.scrap++;s.season.points++;p.xp++;p.hp--;
    if(change==='loss')trip.losses++;
    else {trip.wins++;s.stats.wins++;s.daily.counters.win++;}
    if(change==='regress')trip.wins=0;
    if(change==='home')s.residents[0].hp--;
    if(change==='death')p.hp=0;
    if(change==='loot')trip.loot.scrap=0;
    if(change==='return')trip.returnAt=x.f.view.serverTime+15000;
    if(change==='identity')trip.id++;
    if(change==='log')trip.log[0]='changed';
    if(change==='inventory')s.resources.scrap--;
    if(change==='choice')x.c.shelterConstruction.protectedFloors=[33];
    if(change==='unknown')trip.extra=true;
    assert.equal(Boolean(x.api.current(model(),work)),['battle','loss'].includes(change),change+JSON.stringify(work.executionFailure));
  }
});

function completedReturn(){
  const x=setup(),p=x.f.view.state.residents.find(p=>p.id===5);
  Object.assign(p,{roomId:90,training:0});p.stats.end=2;
  x.c.shelterState.campaign.roles=[{id:5,room:90,role:'training',purpose:'production',stat:'end',base:1,
    at:x.f.view.serverTime-3600000,until:x.f.view.serverTime+603000,windowEnd:x.f.view.serverTime+86400000,destination:4}];
  return {...x,returnChoice:{kind:'assign',id:5,room:4,from:90,role:'training-release'}};
}

function trainingWindow(mode='entry',prepare=()=>{}){
  const x=setup({...readyCampaignConstructionScene(),view:worldLifeView(true)}),view=x.f.view,s=view.state,person=s.residents.at(-2);
  for(const p of s.residents.slice(0,-2))p.locked=true;
  Object.assign(x.c,{shelterState:{campaign:{roles:[]}},shelterCampaign:{training:true},worldDecisionCache:null,shelterLevelTarget:'auto',
    shelterConstruction:{worldGrowth:true,worldStaff:true,worldLife:true,budgetMode:'stock',scrapReserve:100,partsReserve:0}});
  if(mode!=='entry'){person.roomId=5001;person.stats.end=10;}
  if(mode==='transfer'){person.stats.int=9;s.rooms.push({...s.rooms.at(-1),id:5002,col:3,trainStat:'int'});syncWorldLevel(view);}
  if(mode==='standby')for(const r of s.rooms.filter(r=>r.type==='scrap'))r.damaged=true;
  s.lastSettledAt=view.serverTime-590000;s.ticks=123;s.stats.wins=12;s.stats.incidents=2;s.daily.counters={incident:1};
  view.drops={globalDaily:200,globalDroppedToday:9};s.explorers=[{id:700,residentId:80,losses:1}];
  s.materialHistory={parts:[],scrap:Array.from({length:100},(_,i)=>({at:s.lastSettledAt-(99-i)*600000,
    delta:-4,balance:s.resources.scrap+(99-i)*4,reason:'冶炼零件'}))};
  prepare(x,s);const model=x.model(),choice=x.c.shelterWorldDecision(model).choice;
  assert.deepEqual([choice?.kind,choice?.id,choice?.room],['assign',199,mode==='entry'?5001:mode==='transfer'?5002:mode==='standby'?null:s.rooms.find(r=>r.id===choice?.room&&r.type==='scrap')?.id],mode);
  const work=x.capture(choice),ev=[];x.c.log={add:(key,_,data)=>{if(key==='shelter-execution-evidence')ev.push(data);}};
  const check=(order=null)=>{
    const m=x.model();
    if(order){m.sodaOrder=order;x.c.shelterSodaOrderCurrent=()=>order;x.c.shelterRewardPeriodCurrent=()=>true;}
    return x.api.current(m,work)===work.execution;
  };
  const tick=(history='roll')=>{
    x.advance(14000);s.lastSettledAt+=600000;s.ticks++;
    for(const key of ['power','food','water'])s.resources[key]-=model.demand[key]/6;
    let cost=0;
    for(const row of model.rooms.filter(r=>r.resource==='parts')){
      const room=s.rooms.find(r=>r.id===row.id),rate=history==='mid-boost'?row.rate/1.5:row.rate;
      const made=Math.min(rate/6,16*row.batch-room.stored);
      cost+=made*row.unitCost;room.stored+=made;
    }
    s.resources.scrap-=cost;
    if(!cost||!s.materialHistory)return;
    const records=s.materialHistory.scrap,record={at:s.lastSettledAt,delta:-cost,balance:s.resources.scrap,reason:'冶炼零件'};
    if(history==='workshop')record.reason='生产零件';
    if(history==='merge'){record.delta+=records.at(-1).delta;records.pop();}
    if(records.length===100)records.shift();records.push(record);
  };
  return {x,view,s,person,work,check,tick,ev};
}
for(const mode of ['entry','transfer','return','standby'])test('大世界训练调岗：'+mode+' 按相同计划接续其他探险进度和统计增长',()=>{
  const {s,view,x,check}=trainingWindow(mode);x.advance(3000);
  s.stats.wins++;s.stats.incidents++;s.daily.counters.incident++;s.explorers[0].losses++;view.drops.globalDroppedToday++;
  assert.equal(check(),true);assert.equal(check(),true);
});
for(const mode of ['entry','return'])for(const flow of ['roll','merge','append','food-only','capacity','workshop'])
  test('大世界训练调岗：'+mode+' 单次结算 '+flow+' 与实际入库、房内零件和预留相符',()=>{
    const {tick,check,s}=trainingWindow(mode,(_,s)=>{
      if(flow==='append')s.materialHistory.scrap.splice(0,90);
      const room=s.rooms.find(r=>r.id===2001);
      if(flow==='food-only')room.stored=128;
      if(flow==='capacity')room.stored=127.8;
      if(flow==='workshop'){
        const other=s.rooms.find(r=>r.id===2004);Object.assign(other,{type:'workshop'});s.residents[2].roomId=other.id;
      }
    });
    tick(flow);s.stats.wins++;const saved=JSON.stringify(s);
    assert.equal(check(),true);assert.equal(check(),true);assert.equal(JSON.stringify(s),saved);
  });
test('大世界训练调岗：生产加成在结算周期中途生效，按周期起点核对投料',()=>{
  const {tick,check}=trainingWindow('entry',(fixture,vault)=>{
    fixture.f.view.env.events.push({kind:'production',percent:150,startsAt:vault.lastSettledAt+300000,endsAt:vault.lastSettledAt+3600000});
  });
  tick('mid-boost');assert.equal(check(),true);
});
for(const issue of ['缺失流水','其他用途','连续非生产支出'])test('大世界训练调岗：废料数额恰好匹配但'+issue+'仍撤单',()=>{
  const {tick,check,s}=trainingWindow('entry',(_,vault)=>{
    if(issue==='缺失流水')delete vault.materialHistory;
    if(issue==='连续非生产支出')vault.materialHistory.scrap.at(-1).reason='建造房间';
  });
  tick(issue==='连续非生产支出'?'merge':'roll');
  if(s.materialHistory)s.materialHistory.scrap.at(-1).reason='建造房间';
  assert.equal(check(),false);
});
test('大世界训练调岗：统计回退、非法计数、跨日、本人探险、隐蔽未知字段仍撤单',()=>{
  for(const issue of ['losses','wins','incident','drops','invalid','missing','overflow','day','midnight','own','unknown','injury','identity','occupancy','manual','pending','pause']){
    const {x,s,view,person,check}=trainingWindow('entry',(x,s)=>{
      if(issue==='unknown')for(let i=0;i<10;i++)s.explorers.push({id:800+i,residentId:100+i,losses:1});
      if(issue==='midnight'){x.f.view.serverTime=7*86400000-8*3600000-1000;s.lastSettledAt=x.f.view.serverTime-20000;}
    });
    x.advance(3000);s.stats.wins++;s.explorers[0].losses++;view.drops.globalDroppedToday++;
    if(issue==='losses')s.explorers[0].losses=0;
    if(issue==='wins')s.stats.wins=1;
    if(issue==='incident')s.daily.counters.incident=0;
    if(issue==='drops')view.drops.globalDroppedToday=8;
    if(issue==='invalid')s.stats.wins=12.5;
    if(issue==='missing')delete s.stats.incidents;
    if(issue==='overflow')view.drops.globalDroppedToday=201;
    if(issue==='day')s.daily.day='next';
    if(issue==='own')s.explorers[0].residentId=199;
    if(issue==='unknown'){for(const trip of s.explorers)trip.losses++;s.unexpected=true;}
    if(issue==='injury')person.hp--;
    if(issue==='identity')person.stats.agi--;
    if(issue==='occupancy')s.residents[2].roomId=5001;
    if(issue==='manual')x.c.shelterExploreManualUntil=view.serverTime+10000;
    if(issue==='pending')x.c.shelterPending={kind:'assign'};
    if(issue==='pause')x.c.shelterStaffHold=true;
    assert.equal(check(),false,issue);
  }
});
test('大世界训练调岗：无结算证明、耗料超额、流水异常、预留和两小时供给不足均撤单',()=>{
  for(const issue of ['no-tick','extra-tick','clock','ticks','short','scrap','food','missing-output','balance','delta','old-row','new-key','unrelated','other','reserve','soda','low','injury','mixed']){
    const {x,s,tick,person,check}=trainingWindow('return',(x,s)=>{
      if(issue==='reserve')x.c.shelterConstruction.scrapReserve=Math.floor(s.resources.scrap)-1;
      if(issue==='low')s.resources.food=410;
    });
    tick();const rows=s.materialHistory.scrap,last=rows.at(-1);
    if(issue==='no-tick')s.lastSettledAt-=600000;
    if(issue==='extra-tick'){s.lastSettledAt+=600000;x.advance(600000);}
    if(issue==='clock')last.at+=600000;
    if(issue==='ticks')s.ticks++;
    if(issue==='short'){s.resources.scrap+=.5;last.delta+=.5;last.balance+=.5;}
    if(issue==='scrap'){s.resources.scrap-=50;last.delta-=50;last.balance-=50;}
    if(issue==='food')s.resources.food-=10;
    if(issue==='missing-output')s.rooms.find(r=>r.id===2001).stored=0;
    if(issue==='balance')last.balance++;
    if(issue==='delta')last.delta++;
    if(issue==='old-row')rows[7].reason='changed';
    if(issue==='new-key')last.unknown=true;
    if(issue==='unrelated')s.materialHistory.parts.push({delta:1});
    if(issue==='other')s.resources.parts--;
    if(issue==='injury')person.hp--;
    if(issue==='mixed'){s.resources.scrap+=68;last.delta+=68;last.balance+=68;}
    assert.equal(check(issue==='soda'?{scrap:37806,parts:0}:null),false,issue);
  }
});
test('大世界训练调岗：真实改选时只记录新目标编号并撤回原人选',()=>{
  const {person,check,work,ev}=trainingWindow();person.locked=true;
  assert.equal(check(),false);assert.equal(work.executionFailure.reason,'world-changed');
  assert.deepEqual(structuredClone(ev[0].replacement),{kind:'assign',id:200,from:null,room:5001});
});

test('v170快照：普通调岗允许结算和其他探险进展，资源下降与未知字段仍撤销',()=>{
  for(const change of ['passive','resource','unknown','injury','regressed']){
    const x=setup(),person=x.f.view.state.residents.find(p=>p.id===5),s=x.f.view.state;
    s.ticks=100;s.daily.counters={win:1};s.explorers=[{id:700,residentId:99,wins:1,events:1,nextEventAt:x.f.view.serverTime+1000,log:['first'],loot:{scrap:5}}];
    const w=x.capture({kind:'assign',id:5,from:person.roomId,room:4});x.advance(5000);
    s.ticks++;s.lastSettledAt=x.f.view.serverTime;s.season.points++;s.daily.counters.win++;
    s.explorers[0].wins++;s.explorers[0].events++;s.explorers[0].nextEventAt+=1000;s.explorers[0].log.push('next');s.explorers[0].loot.scrap++;
    if(change==='resource')s.resources.food--;
    if(change==='unknown')s.explorers[0].unknown='changed';
    if(change==='injury')person.hp--;
    if(change==='regressed')s.daily.counters.win=0;
    assert.equal(x.api.current(x.model(),w),change==='passive'?w.execution:null,change);
  }
});
test('v170工程：赛季积分自然增加不撤销已核对工程，回退仍拦截',()=>{
  for(const selected of [undefined,{kind:'craft',id:4,targets:[4,0],cost:{scrap:80,parts:0}}]){
    const x=setup();x.f.view.state.season.points=10;const work=x.capture(selected);
    x.f.view.state.season.points=11;assert.equal(x.api.current(x.model(),work),work.execution);
    x.f.view.state.season.points=9;assert.equal(x.api.current(x.model(),work),null);
  }
});
test('完成返岗期限修复：不受原训练减十分钟、他人冷却或正常结算取消，保持固定目标',()=>{
  const x=completedReturn();x.f.view.state.lastSettledAt=x.f.view.serverTime-590000;
  x.f.view.state.residents[0].familyCooldownUntil=x.f.view.serverTime+605000;
  const w=x.capture(x.returnChoice),saved=structuredClone(w.execution.choice);
  x.advance(11000);x.f.view.state.lastSettledAt=x.f.view.serverTime;
  assert.equal(x.api.current(x.model(),w),w.execution);
  assert.deepEqual(structuredClone(w.execution.choice),saved);
});
test('回收接班返岗：已完成的收尾格按真实原岗交接，不能放宽其他房间或忽略新格进度',()=>{
  for(const change of ['normal','other','occupied','sleeping','supply','new-progress']){
    const context=completedReturn(),state=context.f.view.state,resident=state.residents.find(person=>person.id===5);
    const role=context.c.shelterState.campaign.roles[0];
    delete role.destination;delete role.windowEnd;
    Object.assign(role,{purpose:'current',coveredScrap:4,finishCurrent:true});
    if(change==='other')context.returnChoice.room=2;
    if(change==='sleeping')state.rooms.find(room=>room.id===4).sleeping=true;
    const work=context.capture(context.returnChoice);
    assert.equal(Boolean(work.execution.returning),!['other','sleeping'].includes(change),change);
    context.advance(11000);state.lastSettledAt=context.f.view.serverTime;
    if(change==='occupied')state.residents[0].roomId=4;
    if(change==='supply')state.resources.food--;
    if(change==='new-progress')resident.training=.95;
    assert.equal(context.api.current(context.model(),work),change==='normal'?work.execution:null,change);
  }
});
test('完成返岗期限修复：岗位占用、属性回退、供给下降、人工操作和未知原单仍撤销',()=>{
  for(const change of ['occupancy','stats','supply','manual','pending','clock']){
    const x=completedReturn(),w=x.capture(x.returnChoice);x.advance(4000);
    if(change==='occupancy')x.f.view.state.residents[0].roomId=4;
    if(change==='stats')x.f.view.state.residents.find(p=>p.id===5).stats.end=1;
    if(change==='supply')x.f.view.state.resources.food--;
    if(change==='manual')x.c.shelterExploreManualUntil=x.f.view.serverTime+60000;
    if(change==='pending')x.c.shelterPending={id:'unknown'};
    if(change==='clock')x.f.view.state.lastSettledAt--;
    assert.equal(x.api.current(x.model(),w),null,change);
  }
});

test('完成返岗独立复核：他人练完一格及日常计数增长不撤销固定生产岗',()=>{
  const context=completedReturn(),other=context.f.view.state.residents.find(person=>person.id!==5);
  other.training=.99;
  context.f.view.state.ticks=100;context.f.view.state.radioProgress=.1;
  context.f.view.state.daily.counters={train:1};
  const work=context.capture(context.returnChoice),original=structuredClone(work.execution.choice);
  context.advance(7000);other.stats.agi++;other.training=0;
  context.f.view.state.ticks++;context.f.view.state.radioProgress=.2;
  context.f.view.state.daily.counters.train++;context.f.view.state.season.points++;
  assert.equal(context.api.current(context.model(),work),work.execution);
  assert.deepEqual(structuredClone(work.execution.choice),original);
});
test('v136训练确认：他人按属性结算不撤销固定返岗，本人当前90%仍保护',()=>{
  const context=completedReturn(),other=context.f.view.state.residents.find(person=>person.id!==5);
  Object.assign(other,{trainingStat:'agi',training:.99,trainingByStat:{agi:.99,end:.4}});
  const work=context.capture(context.returnChoice);
  other.stats.agi++;other.training=0;other.trainingByStat.agi=0;
  assert.equal(context.api.current(context.model(),work),work.execution);
  context.c.shelterCampaign.training=true;
  const person=context.f.view.state.residents.find(person=>person.id===5);
  Object.assign(person,{trainingStat:'agi',training:0,trainingByStat:{end:.9,agi:0}});
  context.c.shelterState.campaign.roles[0].finishCurrent=true;
  const protectedWork=context.capture(context.returnChoice);
  assert.equal(context.api.current(context.model(),protectedWork),null);
  assert.equal(protectedWork.executionFailure.reason,'training-in-progress');
});
test('v136训练确认：属性进度连续增长可交接，回退或未知属性变化仍撤销',()=>{
  for(const change of ['increase','decrease','unknown']){
    const context=setup(),person=context.f.view.state.residents[0];
    Object.assign(person,{trainingStat:'agi',training:.5,trainingByStat:{agi:.5,end:.2}});
    const work=context.capture({kind:'explore-start',id:5,targets:[5,0,2]});
    if(change==='increase'){person.training=.6;person.trainingByStat.agi=.6;}
    if(change==='decrease')person.trainingByStat.end=.1;
    if(change==='unknown')person.trainingByStat.unknown=.5;
    assert.equal(context.api.current(context.model(),work),change==='increase'?work.execution:null,change);
  }
});

for(const field of ['stat','health','room','equipment','counter','unknown'])test('完成返岗独立复核：'+field+'安全条件变化仍撤销',()=>{
  const context=completedReturn(),other=context.f.view.state.residents.find(person=>person.id!==5);
  context.f.view.state.daily.counters={train:2};
  const work=context.capture(context.returnChoice);context.advance(7000);
  if(field==='stat')other.stats.agi--;
  if(field==='health')other.hp--;
  if(field==='room')other.roomId=4;
  if(field==='equipment')other.weaponId=10000;
  if(field==='counter')context.f.view.state.daily.counters.train--;
  if(field==='unknown')context.f.view.state.unknownActionConstraint=true;
  assert.equal(context.api.current(context.model(),work),null);
});

test('跨格训练保护：返岗最终确认发现当前格已到90%则撤销旧动作',()=>{
  const context=completedReturn();context.c.shelterCampaign.training=true;
  context.c.shelterState.campaign.roles[0].finishCurrent=true;
  const work=context.capture(context.returnChoice);
  context.advance(4000);context.f.view.state.residents.find(person=>person.id===5).training=.9;
  assert.equal(context.api.current(context.model(),work),null);
  assert.equal(work.executionFailure.reason,'training-in-progress');
});

test('训练室升级保护：旧返岗意图在最终确认遇到90%升级训练必须撤销',()=>{
  const context=completedReturn();context.c.shelterCampaign.training=true;
  const person=context.f.view.state.residents.find(person=>person.id===5),room=context.f.view.state.rooms.find(room=>room.id===90);
  const role=context.c.shelterState.campaign.roles[0];
  Object.assign(role,{base:person.stats.end,finishCurrent:true,until:context.f.view.serverTime+3600000});
  person.training=.9;room.upgradeAt=context.f.view.serverTime+3*3600000;
  const work=context.capture(context.returnChoice);
  assert.equal(context.api.current(context.model(),work),null);
  assert.equal(work.executionFailure.reason,'training-in-progress');
});

test('手动训练最终确认：没有自动用途记录的零进度或25%训练不能被旧离岗意图发送',()=>{
  for(const progress of [0,.25]){
    const context=completedReturn();context.c.shelterCampaign.training=true;context.c.shelterState.campaign.roles=[];
    const person=context.f.view.state.residents.find(person=>person.id===5),room=context.f.view.state.rooms.find(room=>room.id===90);
    room.trainStat='int';room.level=3;person.stats.int=7;person.training=progress;
    const work=context.capture(context.returnChoice);
    assert.equal(context.api.current(context.model(),work),null);
    assert.equal(work.executionFailure.reason,'training-in-progress');
  }
});

test('训练连续生命周期：旧返岗确认遇到已保存的当前90%训练也必须撤销',()=>{
  const context=completedReturn();context.c.shelterCampaign.training=true;
  const person=context.f.view.state.residents.find(entry=>entry.id===5),role=context.c.shelterState.campaign.roles[0];
  Object.assign(role,{base:person.stats.end,finishCurrent:true,until:context.f.view.serverTime+3600000});
  const work=context.capture(context.returnChoice);context.advance(4000);person.training=.9;
  assert.equal(context.api.current(context.model(),work),null);
  assert.equal(work.executionFailure.reason,'training-in-progress');
  assert.equal(context.c.shelterState.campaign.roles[0].until,role.until);
});

test('等级工程缺口：仅提示当前额度可负担的达级备选，未到账不作为已选工程',()=>{
  for(const variant of ['available','disabled','below-limit','committed','capacity']){
    const fixture=growthInvestmentScene();fixture.view.state.resources.scrap=299;
    Object.assign(fixture.construction,{dig:false,upgrade:variant!=='disabled',scrapLimit:variant==='below-limit'?199:200});
    if(variant==='committed')fixture.state.constructionLedger=[{id:'paid',at:fixture.view.serverTime-1000,scrap:1,parts:0}];
    if(variant==='capacity')fixture.construction.scrapReserve=20000;
    const {context,plan}=setupPowerInvestment(source,fixture,'population');
    context.shelterPopulationTarget=200;context.shelterLevelTarget=5;
    const {development}=plan();
    assert.equal(development.next.reason.includes('达级备选'),variant==='available',variant);
    if(variant==='available'){
      assert.match(development.next.reason,/达级备选「[^」]*仓库[^」]*」尚缺 1 废料.*保留量/);
      assert.equal(development.next.status,'blocked');assert.equal(development.next.project.type,'scrap');
    }
  }
});
test('等级工程交接：保留实际完整路线依据，正常产出增长后仍可确认原工程',()=>{
  const x=setup(growthInvestmentScene());x.c.shelterPopulationTarget=7;x.c.shelterLevelTarget=5;
  x.c.shelterConstruction.scrapLimit=200;
  const m=x.model(),project=x.native.construction(m);
  assert.equal(project.type,'storage');assert.equal(project.levelInvestment,true);
  assert.ok(project.levelDecision?.cost.scrap>=project.cost.scrap);
  const w=x.capture(project),deadline=w.execution.deadline;
  for(const k of ['scrap','parts','power','food','water'])x.f.view.state.resources[k]+=.001;
  for(const r of x.f.view.state.rooms)r.stored+=.001;
  for(const p of x.f.view.state.residents)p.xp+=.001;
  x.advance(1000);
  assert.equal(x.api.current(x.model(),w),w.execution);
  assert.equal(w.execution.deadline,deadline);
});

test('三天工程交接：增产路线不会因普通产出增长撤销或延长期限',()=>{
  const x=setup(growthInvestmentScene());x.c.shelterPopulationTarget=7;x.c.shelterLevelTarget=5;
  const project=x.native.construction(x.model());assert.equal(project.type,'scrap');assert.equal(project.id,4);
  const w=x.capture(project),deadline=w.execution.deadline;
  for(const k of ['scrap','parts','power','food','water'])x.f.view.state.resources[k]+=.001;
  for(const r of x.f.view.state.rooms)r.stored+=.001;
  for(const p of x.f.view.state.residents)p.xp+=.001;
  x.advance(1000);assert.equal(x.api.current(x.model(),w),w.execution);assert.equal(w.execution.deadline,deadline);
});

test('等级工程交接：预算、资源、人员、施工条件变化仍阻止原投资',()=>{
  for(const change of [x=>x.f.view.state.resources.scrap=0,x=>x.c.shelterConstruction.scrapLimit=0,
    x=>x.f.view.state.residents[0].roomId=4,x=>x.f.view.state.rooms.find(r=>r.id===100).upgradeAt=x.f.view.serverTime+3600000,
    x=>x.c.shelterPopulationTarget=100,x=>x.f.view.state.residents[0].hp--]){
    const x=setup(growthInvestmentScene());x.c.shelterPopulationTarget=7;x.c.shelterLevelTarget=5;
    const w=x.capture(x.native.construction(x.model()));change(x);
    assert.equal(x.api.current(x.model(),w),null);assert.ok(w.executionFailure.reason);
  }
});

test('等级工程交接：缺少完整路线依据或仍有库存需求的仓库保持严格复核',()=>{
  for(const variant of ['no-decision','no-purpose','capacity']){
    const x=setup(growthInvestmentScene());x.c.shelterPopulationTarget=7;x.c.shelterLevelTarget=5;
    x.c.shelterConstruction.scrapLimit=200;
    const p=x.native.construction(x.model());
    assert.equal(p.type,'storage');
    if(variant==='no-decision')delete p.levelDecision;
    if(variant==='no-purpose')delete p.levelInvestment;
    if(variant==='capacity')p.storageDemand={resources:['scrap']};
    const w=x.capture(p);x.f.view.state.resources.scrap++;
    assert.equal(x.api.current(x.model(),w),null,variant);
  }
});

test('执行依据：只增加服务器时间的新读取可复核，原请求记录不增加凭据',()=>{
  const x=setup(),original=JSON.stringify(x.c.shelterState),w=x.capture();x.advance(1000);
  assert.ok(x.api.current(x.model(),w));assert.equal(JSON.stringify(x.c.shelterState),original);assert.equal(x.c.shelterPending,null);
});

test('执行依据：对象字段顺序变化不撤销训练返岗，真实变化仍撤销',()=>{
  const x=setup(),w=x.capture({kind:'assign',id:5,from:90,room:null});
  const reorder=v=>Array.isArray(v)?v.map(reorder):v&&typeof v==='object'?
    Object.fromEntries(Object.entries(v).reverse().map(([k,x])=>[k,reorder(x)])):v;
  x.f.view=reorder(x.f.view);x.c.shelterState=reorder(x.c.shelterState);
  assert.equal(x.api.current(x.model(),w),w.execution);
  x.f.view.state.residents[0].stats.cha++;
  assert.equal(x.api.current(x.model(),w),null);
  assert.ok(w.executionFailure.fields.some(p=>p.endsWith('stats.cha')));
});

for(const key of ['note','advice','development','operations','populationAdvice','populationEvaluation',
  'campaignNote','constructionNote','exploreNote'])test('执行依据展示隔离：'+key+'更新不撤销原调岗或延长期限',()=>{
  const x=setup(),w=x.capture({kind:'assign',id:5,from:90,room:null}),before=structuredClone(w.execution);
  x.c.shelterState[key]=key==='populationEvaluation'?{at:x.f.view.serverTime,mode:'population',target:14,note:'检查完成'}:'检查已更新';
  x.advance(1000);
  assert.equal(x.api.current(x.model(),w),w.execution);
  assert.deepEqual(structuredClone(w.execution),before);
});

for(const [key,value] of Object.entries({pair:{a:6,b:7,room:5,step:1},nextAt:12345,
  constructionLedger:[{id:'other',at:1,scrap:1,parts:0}],unknownExecutionConstraint:true}))
test('执行依据展示隔离：'+key+'仍是实际条件，变化后撤销',()=>{
  const x=setup(),w=x.capture({kind:'assign',id:5,from:90,room:null});
  x.c.shelterState[key]=value;
  assert.equal(x.api.current(x.model(),w),null);
  assert.ok(w.executionFailure.fields.some(p=>p.startsWith('1.'+key)));
});

test('执行依据：已发送动作的正常收尾不再记作首次失效',()=>{
  const x=setup(),events=[];x.c.log={add:(type,detail,data)=>events.push({type,data})};
  const w=x.capture();w.submitted=true;
  assert.equal(x.api.current(x.model(),w),null);
  assert.equal(w.executionFailure.reason,'operation-ended');
  assert.equal(events.length,0);
  const changed=x.capture();x.f.view.state.residents[0].hp--;
  assert.equal(x.api.current(x.model(),changed),null);
  assert.equal(events.length,1);assert.equal(events[0].type,'shelter-execution-evidence');
  const cancelled=x.capture();cancelled.submitted=true;cancelled.cancelReason='fixture actual cancellation';
  assert.equal(x.api.current(x.model(),cancelled),null);
  assert.equal(events.length,2,'an explicit cancellation must retain its evidence');
});
for(const [name,change] of Object.entries({
  resources:x=>x.f.view.state.resources.scrap=0,
  roster:x=>x.f.view.state.residents[0].hp--,
  room:x=>x.f.view.state.rooms[0].unpowered=true,
  obligations:x=>x.c.shelterState.campaign.roles.push({id:5,room:90,role:'training'}),
  policy:x=>x.c.shelterConstruction.scrapLimit=0,
  pending:x=>x.c.shelterPending={id:'unknown'},
  manual:x=>x.c.shelterExploreManualUntil=x.f.view.serverTime+60000,
  disabled:x=>x.c.shelterEnabled=false,
  serverRollback:x=>x.f.view.serverTime--,
  localRollback:x=>x.local(-1)
}))test('执行依据变更撤销：'+name,()=>{
  const x=setup(),w=x.capture();change(x);assert.equal(x.api.current(x.model(),w),null);
});
for(const [name,prepare] of Object.entries({
  adulthood:x=>x.f.view.state.residents[0].adultAt=x.f.view.serverTime+5000,
  cooldown:x=>x.f.view.state.residents[0].familyCooldownUntil=x.f.view.serverTime+5000,
  cooldownBuffer:x=>x.f.view.state.residents[0].familyCooldownUntil=x.f.view.serverTime+605000,
  settlement:x=>x.f.view.state.lastSettledAt=x.f.view.serverTime-595000,
  event:x=>x.f.view.env.events=[{kind:'production',startsAt:x.f.view.serverTime+5000,endsAt:x.f.view.serverTime+3600000,percent:20}],
  training:x=>x.c.shelterState.campaign.roles=[{id:5,room:90,role:'training',until:x.f.view.serverTime+5000}],
  healing:x=>x.c.shelterState.campaign.heals=[{id:5,at:x.f.view.serverTime-1795000}],
  budget:x=>{x.c.shelterConstruction.scrapLimit=401;x.c.shelterState.constructionLedger=[{id:'old',at:x.f.view.serverTime-86395000,scrap:1,parts:0}];},
  midnight:x=>{x.f.view.serverTime=86400000-8*3600000-5000;x.f.view.state.lastSettledAt=x.f.view.serverTime;}
}))test('时间边界：'+name+'仅在与工程相关时使原动作到期',()=>{
  const x=setup();prepare(x);const w=x.capture();x.advance(4999);assert.ok(x.api.current(x.model(),w));
  x.advance(1);assert.equal(x.api.current(x.model(),w),['event','budget'].includes(name)?null:w.execution);
});
test('复核考虑读取后的本地耗时，不让旧serverTime延长有效期',()=>{
  const x=setup();x.f.view.env.events=[{kind:'production',startsAt:x.f.view.serverTime+5000,endsAt:x.f.view.serverTime+3600000,percent:20}];
  const w=x.capture(),m=x.model();x.local(5000);assert.equal(x.api.current(m,w),null);
});

test('最终确认复用真实业务边界，只允许本页同一未发送准备通过pending门槛',()=>{
  const x=setup(),choice={kind:'assign',id:5,room:5,from:4,targets:[5,5]};
  x.f.view.env.events=[{kind:'production',startsAt:x.f.view.serverTime+30000,endsAt:x.f.view.serverTime+3600000,percent:20}];
  const w=x.capture(choice);
  w.submitted=true;
  const p={id:'prepared',kind:'assign',targets:[5,5],lifecycle:{phase:'prepared',page:'execution-page'}};
  x.c.shelterPending=p;
  assert.equal(x.api.current(x.model(),w),null);
  assert.equal(x.api.current(x.model(),w,p),w.execution);
  p.lifecycle.phase='request-bound';assert.equal(x.api.current(x.model(),w,p),null);
  p.lifecycle.phase='prepared';p.lifecycle.page='other-page';assert.equal(x.api.current(x.model(),w,p),null);
  p.lifecycle.page='execution-page';x.advance(30000);assert.equal(x.api.current(x.model(),w,p),null);
});
test('供给增长保留当前动作及原期限，任何下降仍须重新规划',()=>{
  const x=setup(),w=x.capture({kind:'assign',id:5,from:90,room:4,role:'training-release'}),deadline=w.execution.deadline;
  for(let i=0;i<5;i++){
    for(const k of ['power','food','water'])x.f.view.state.resources[k]+=.001;
    x.advance(1000);assert.equal(x.api.current(x.model(),w),w.execution);
    assert.equal(w.execution.deadline,deadline);
  }
  x.f.view.state.resources.water=w.execution.supply.water-.001;
  assert.equal(x.api.current(x.model(),w),null);
});
for(const choice of [
  {kind:'stimpak',id:5,targets:[5]},
  {kind:'assign',id:5,room:4,from:90,role:'training-release'},
  {kind:'equip',id:6,item:80},
  {kind:'explore-start',id:5,targets:[5,0,2]},
  {kind:'quest-start',targets:['w1',4,5,6]}
])test('固定居民操作：'+choice.kind+'接受物资增加但保持原目标和期限',()=>{
  const x=setup();
  if(choice.role==='training-release'){
    Object.assign(x.f.view.state.residents.find(p=>p.id===5),{roomId:90});
    x.c.shelterState.campaign.roles=[{id:5,room:90,role:'training',stat:'end',base:0}];
  }
  const w=x.capture(choice),saved=structuredClone(w.execution);
  for(let i=0;i<3;i++){
    for(const key of ['power','food','water','scrap','parts','stimpak'])x.f.view.state.resources[key]+=1;
    x.advance(1000);assert.equal(x.api.current(x.model(),w),w.execution);
  }
  assert.deepEqual(structuredClone(w.execution),saved,'复核不重设目标、用量、点击或业务截止时间');
});

test('固定居民操作：废料零件治疗针下降仍撤销，未知资源保持精确',()=>{
  for(const key of ['scrap','parts','stimpak','unknown']){
    const x=setup();x.f.view.state.resources[key]=10;
    const w=x.capture({kind:'explore-start',id:5,targets:[5,0,2]});
    x.f.view.state.resources[key]+=key==='unknown'?1:-1;
    assert.equal(x.api.current(x.model(),w),null,key);
    assert.ok(w.executionFailure.fields.some(p=>p.endsWith('resources.'+key)),key);
  }
});

test('物资敏感操作：备料补岗、训练装备和制作目标仍按原库存重评',()=>{
  for(const choice of [
    {kind:'assign',id:5,room:4,from:90,role:'workshop'},
    {kind:'assign',id:5,room:4,from:90,role:'training-release'},
    {kind:'assign',id:5,room:4,from:90,role:'training-release',materials:{id:4}},
    {kind:'equip',id:6,item:80,strategy:'reserve'},
    {kind:'equip',id:6,item:80,storageDemand:{resources:['parts']}},
    {kind:'equip',id:5,item:80},
    {kind:'craft',id:4,targets:[4,0],cost:{scrap:80,parts:0}}
  ]){
    const x=setup();x.f.view.state.residents.find(p=>p.id===5).roomId=90;
    if(choice.role==='training-release')x.c.shelterState.campaign.roles=[{id:5,room:90,role:'training',stat:'end',base:choice.materials?0:1}];
    const w=x.capture(choice);x.f.view.state.resources.parts++;
    assert.equal(x.api.current(x.model(),w),null,JSON.stringify(choice));
  }
});

test('普通建设：物资与正常生产进度增长保留原项目和期限',()=>{
  const x=setup(),w=x.capture(),deadline=w.execution.deadline;
  for(const key of ['scrap','parts','stimpak'])x.f.view.state.resources[key]++;
  x.f.view.state.rooms[0].stored+=.001;
  x.f.view.state.residents[0].xp=.001;
  x.f.view.state.residents[0].training=.001;
  x.f.view.lastReadAt=x.f.view.serverTime;
  x.advance(1000);
  assert.equal(x.api.current(x.model(),w),w.execution);
  assert.equal(w.execution.deadline,deadline);
});

test('建设提交复核：可用废料刚够下挖时撤销未发升级，不占用自己的预备单',()=>{
  for(const phase of ['window','prepared']){
    const x=setup(),stock=x.f.view.state.resources;
    x.c.shelterConstruction.dig=true;stock.scrap=2204;
    const project=x.native.construction(x.model());assert.equal(project.kind,'upgrade');assert.equal(project.id,4);
    const work=x.capture(project),prepared=phase==='prepared'?{id:'upgrade-prepared',kind:'upgrade',targets:[4],
      before:{construction:{project}},lifecycle:{page:'execution-page',phase:'prepared'}}:null;
    x.c.shelterPending=prepared;
    stock.scrap=2206;assert.equal(x.api.current(x.model(),work,prepared),work.execution);
    stock.scrap=2305;assert.equal(x.api.current(x.model(),work,prepared),work.execution);
    stock.scrap=2306;assert.equal(x.api.current(x.model(),work,prepared),null,phase);
    assert.equal(work.executionFailure.reason,'continuous-dig-ready');assert.equal(x.c.shelterPending,prepared);
    x.c.shelterPending=null;assert.equal(x.native.construction(x.model()).floor,8);
  }
});

test('大世界建设提交复核：零件入库释放投料后才够下挖，不沿用未发送的旧升级',()=>{
  const current=setup(),stock=current.f.view.state.resources;
  Object.assign(current.c.shelterConstruction,{dig:true,steelTarget:1});
  Object.assign(stock,{scrap:2626,parts:11});
  const work=current.capture();stock.parts=12;
  assert.equal(current.api.current(current.model(),work),null);
  assert.equal(work.executionFailure.reason,'continuous-dig-ready');
  assert.equal(current.native.construction(current.model()).floor,8);
});
test('大世界建设提交复核：确认窗口出现后布局转为新建筑，不继续旧开工',()=>{
  const current=setup(),work=current.capture();
  current.f.view.state.rooms[0].damaged=true;
  assert.equal(current.api.current(current.model(),work),null);
  assert.equal(work.executionFailure.reason,'world-preview');
});
test('建设提交复核：下挖关闭、已经在挖或废料仍有原单占用时，继续原升级',()=>{
  for(const condition of ['disabled','digging','reserved']){
    const x=setup(),s=x.f.view.state;
    x.c.shelterConstruction.dig=condition!=='disabled';s.resources.scrap=2205;
    if(condition==='digging')s.digging={floor:8,doneAt:x.f.view.serverTime+3600000};
    if(condition==='reserved'){
      x.c.shelterConstruction.scrapLimit=402;x.c.shelterState.caravan={pending:{id:'order',cost:{scrap:2,parts:0}}};
    }
    const project=x.native.construction(x.model());assert.equal(project.kind,'upgrade');
    const work=x.capture(project);s.resources.scrap=2307;
    assert.equal(x.api.current(x.model(),work),work.execution,condition);
    if(condition==='reserved'){
      s.resources.scrap=2308;assert.equal(x.api.current(x.model(),work),null);
      assert.equal(work.executionFailure.reason,'continuous-dig-ready');
    }
  }
});

test('下挖仅为普通生产腾位置时接受存量增长，特殊或未知用途保持严格',()=>{
  for(const type of ['power','diner','water','scrap','storage','training','medbay',undefined]){
    const x=setup(),choice={kind:'dig',type:'elevator',floor:4,cost:{scrap:240,parts:0},purpose:type?{type,gain:10}:undefined};
    const w=x.capture(choice),ordinary=['power','diner','water','scrap'].includes(type);
    assert.equal(Boolean(w.execution.construction),ordinary);
    x.f.view.state.rooms[0].stored+=.001;
    assert.equal(x.api.current(x.model(),w),ordinary?w.execution:null);
  }
});
test('普通建设：库存下降复核同一工程，资金不足或岗位产物下降仍撤销',()=>{
  const x=setup(),project=x.native.construction(x.model());assert.ok(project);
  const w=x.capture(project);x.f.view.state.resources.scrap-=.01;
  assert.equal(x.api.current(x.model(),w),w.execution);
  assert.equal(w.execution.choice.id,project.id);
  x.f.view.state.resources.scrap=0;assert.equal(x.api.current(x.model(),w),null);
  const y=setup();y.f.view.state.rooms[0].stored=1;const work=y.capture();y.f.view.state.rooms[0].stored=0;
  assert.equal(y.api.current(y.model(),work),null);
  assert.ok(work.executionFailure.fields.includes('rooms.1.stored'));
});
test('普通建设：基础库存跌破两小时需求直接撤销，不在已开窗口重复规划',()=>{
  for(const resource of ['power','food','water']){
    const context=setup(),project=context.native.construction(context.model()),work=context.capture(project);
    const demand=context.native.growth(context.model()).demand;
    context.f.view.state.resources[resource]=2*demand[resource]-.01;
    context.c.shelterCampaignSchedule=()=>assert.fail('紧急库存不能等待全局重算');
    assert.equal(context.api.current(context.model(),work),null);
    assert.equal(work.executionFailure.reason,'construction-safety-bound');
    assert.deepEqual([...work.executionFailure.fields],[`resources.${resource}`]);
  }
});
test('普通建设：库存小降但复核耗时超过提交时限，撤销而非反复规划',()=>{
  for(const elapsed of [1500,1501]){
    const context=setup(),work=context.capture(context.native.construction(context.model()));
    context.f.view.state.resources.scrap-=.01;
    const schedule=context.c.shelterCampaignSchedule;
    context.c.shelterCampaignSchedule=model=>{context.local(elapsed);return schedule(model);};
    assert.equal(context.api.current(context.model(),work),elapsed===1500?work.execution:null);
    if(elapsed>1500){
      assert.equal(work.executionFailure.reason,'construction-stock-recheck');
      assert.deepEqual([...work.executionFailure.fields],['resources.scrap']);
    }
  }
});
test('普通建设：真实施工名额、预留人手、身份和规则变化均重新规划',()=>{
  for(const change of [
    x=>x.f.view.state.rooms.push({...x.f.view.state.rooms[0],id:901,builtAt:x.f.view.serverTime+3600000}),
    x=>x.f.view.state.residents[4].roomId=90,
    x=>x.f.view.state.residents[4].hp=20,
    x=>x.f.view.state.residents[4].name='另一个人',
    x=>x.f.view.state.residents[4].happiness=40,
    x=>x.f.view.state.residents[4].stats.end++,
    x=>x.f.view.state.rooms[0].incident={kind:'fire'},
    x=>x.f.view.state.rooms[3].width=3,
    x=>x.f.view.switches.frozen=true,
    x=>x.f.view.env.events=[{kind:'production',startsAt:x.f.view.serverTime-1000,endsAt:x.f.view.serverTime+3600000,percent:-20}]
  ]){
    const x=setup(),w=x.capture();change(x);
    assert.equal(x.api.current(x.model(),w),null);
    assert.ok(w.executionFailure.reason);
    assert.ok(w.executionFailure.reason);
  }
});
test('物资增长不放宽训练、仓库用途、特殊策略或未知资源',()=>{
  for(const choice of [
    {kind:'upgrade',id:4,type:'storage',level:2,cost:{scrap:400,parts:0}},
    {kind:'build',type:'medbay',floor:3,col:3,cost:{scrap:300,parts:0}},
    {kind:'upgrade',id:4,type:'scrap',level:2,cost:{scrap:400,parts:0},strategy:{person:5}},
    {kind:'assign',id:5,room:90,from:4}
  ]){
    const x=setup(),w=x.capture(choice);x.f.view.state.resources.scrap++;
    assert.equal(x.api.current(x.model(),w),null);
  }
  for(const key of ['unknown']){
    const x=setup(),w=x.capture();x.f.view.state.resources[key]=(x.f.view.state.resources[key]||0)+1;
    assert.equal(x.api.current(x.model(),w),null,key);
  }
});
test('训练收益上限及仓库储备需求仍按完整库存重新核对',()=>{
  for(const choice of [{kind:'assign',id:5,room:90,from:4},{kind:'upgrade',id:4,type:'scrap',level:2,cost:{scrap:400,parts:0},storageDemand:{resources:['water']}}]){
    const x=setup(),w=x.capture(choice);assert.ok(x.api.current(x.model(),w));
    x.f.view.state.resources.water+=1;assert.equal(x.api.current(x.model(),w),null);
  }
});
for(const choice of [
  {id:5,room:5,from:4}, {kind:'equip',id:5,item:80}, {kind:'stimpak',id:5,targets:[5]},
  {kind:'craft',id:4,targets:[4,0],cost:{scrap:80,parts:0}},
  {kind:'explore-start',id:5,targets:[5,0,2]}, {kind:'quest-start',targets:['w1',4,5,6]}
])test('动作绑定：'+(choice.kind||'assign'),()=>{
  const x=setup(),w=x.capture(choice);assert.ok(x.api.current(x.model(),w));
  w.project={...choice,targets:['different']};assert.equal(x.api.current(x.model(),w),null);
});

for(const choice of [
  {id:5,room:5,from:4},{kind:'equip',id:5,item:80},{kind:'stimpak',id:5,targets:[5]},
  {kind:'craft',id:4,targets:[4,0],cost:{scrap:80,parts:0}},
  {kind:'explore-start',id:5,targets:[5,0,2]},{kind:'quest-start',targets:['w1',4,5,6]}
])test('响应版本变化不作废业务依据：'+(choice.kind||'assign'),()=>{
  const x=setup();x.f.view.revision=1;const w=x.capture(choice),deadline=w.execution.deadline;
  for(let i=0;i<3;i++){x.f.view.revision++;x.advance(1000);assert.equal(x.api.current(x.model(),w),w.execution);}
  assert.equal(w.execution.deadline,deadline);
  x.f.view.state.residents[4].hp--;
  assert.equal(x.api.current(x.model(),w),null,'actual resident changes still invalidate');
});
test('排除revision不放行未知业务字段或治疗针库存变化',()=>{
  for(const change of [x=>x.f.view.unknownRule=true,x=>x.f.view.state.resources.stimpak--]){
    const x=setup(),w=x.capture({kind:'stimpak',id:5,targets:[5]});x.f.view.revision=200;change(x);
    assert.equal(x.api.current(x.model(),w),null);
  }
});

for(const choice of [
  {kind:'assign',id:5,room:4,from:90,targets:[5,4],role:'training-release'},
  {kind:'equip',id:5,item:80},{kind:'stimpak',id:5,targets:[5]},
  {kind:'craft',id:4,targets:[4,0],cost:{scrap:80,parts:0}},
  {kind:'explore-start',id:5,targets:[5,0,2]},{kind:'quest-start',targets:['w1',4,5,6]}
])test('公共进度契约：'+choice.kind+'接受连续产出和未完成进度，原期限不延长',()=>{
  const x=setup();x.f.view.state.residents[0].romance={partnerId:2,progress:.1};
  const w=x.capture(choice),deadline=w.execution.deadline;
  for(let i=0;i<4;i++){
    for(const r of x.f.view.state.rooms)r.stored+=.001;
    for(const p of x.f.view.state.residents){p.xp+=.001;p.training+=.001;}
    x.f.view.state.residents[0].romance.progress+=.001;
    x.advance(1000);assert.equal(x.api.current(x.model(),w),w.execution);
    assert.equal(w.execution.deadline,deadline);
  }
});
test('公共进度契约：状态不被改写，进度回退、完成边界和未知字段仍撤销',()=>{
  for(const change of [
    x=>x.f.view.state.rooms[0].stored--,
    x=>x.f.view.state.residents[0].xp--,
    x=>x.f.view.state.residents[0].xp=3,
    x=>x.f.view.state.residents[0].training=1,
    x=>x.f.view.state.residents[0].stats.end++,
    x=>x.f.view.state.residents[0].hp--,
    x=>x.f.view.state.rooms[0].unknown=true
  ]){
    const x=setup();x.f.view.state.rooms[0].stored=1;x.f.view.state.residents[0].xp=1;
    const choice={kind:'explore-start',id:5,targets:[5,0,2]},before=JSON.stringify(x.f.view),w=x.capture(choice);
    assert.equal(JSON.stringify(x.f.view),before);change(x);
    assert.equal(x.api.current(x.model(),w),null);
  }
});
test('公共进度契约：自然恢复到九成不再打针，返岗接受供给增长',()=>{
  const x=setup(),w=x.capture({kind:'stimpak',id:5,targets:[5]});
  x.f.view.state.residents[4].hp=89;assert.equal(x.api.current(x.model(),w),w.execution);
  x.f.view.state.residents[4].hp=90;assert.equal(x.api.current(x.model(),w),null);
  assert.equal(w.executionFailure.reason,'healing-no-longer-needed');
  const y=completedReturn();
  const returned=y.capture(y.returnChoice);
  y.f.view.state.resources.water++;assert.equal(y.api.current(y.model(),returned),returned.execution);
});
test('取消让路：只延后已撤销且未发送的同一动作，其他动作和未知原单不受影响',()=>{
  const x=setup(),choice={kind:'assign',id:5,room:4,from:90};
  x.f.view.env.events=[{kind:'production',startsAt:x.f.view.serverTime+30000,endsAt:x.f.view.serverTime+3600000,percent:20}];
  const w=x.capture(choice);
  x.api.defer(w);assert.equal(x.api.deferred(choice),false);
  x.advance(30000);assert.equal(x.api.current(x.model(),w),null);
  x.api.defer(w);x.api.defer(w);assert.equal(x.c.shelterExecutionDeferrals.size,1);
  assert.equal(x.api.deferred(choice),true);assert.equal(x.api.deferred({...choice,id:6}),false);
  assert.equal(x.api.deferred({...choice,room:null}),true,'同一居民不能靠换目标绕过本轮取消');
  assert.equal(x.api.deferred({kind:'explore-start',id:5,targets:[5,0,2]}),true);
  assert.equal(x.api.deferred({kind:'quest-start',targets:['w1',4,5,6]}),true);
  assert.equal(x.api.deferred({kind:'quest-start',targets:['w1',6,7,8]}),false);
  assert.equal(x.api.deferred({kind:'stimpak',id:5,targets:[5]}),false,'仍可救治受伤居民');
  x.c.shelterExecutionDeferrals.clear();w.submitted=true;x.api.defer(w);assert.equal(x.api.deferred(choice),false);
  w.submitted=false;x.c.shelterPending={id:'unknown'};x.api.defer(w);assert.equal(x.api.deferred(choice),false);
});

test('大世界医疗和装备：已撤销动作只允许在新快照重选一次，未知原单、人工操作和其他变更不自动重试',()=>{
  for(const [kind,field] of [['equip','0.state.materialHistory.scrap.0.delta'],['stimpak','0.drops.globalDroppedToday']]){
    for(const mode of ['ready','manual','pending','submitted','different']){
      const x=setup(),choice=kind==='equip'?{kind,id:5,item:900,targets:[5,900]}:{kind,id:5,targets:[5]};
      const w=x.capture(choice);w.execution.worldActivity=true;
      w.executionFailure={reason:'facts',fields:[mode==='different'?'0.state.residents.0.hp':field]};
      if(mode==='manual')w.manual=true;
      if(mode==='pending')x.c.shelterPending={id:'hold'};
      if(mode==='submitted')w.submitted=true;
      assert.equal(Boolean(x.api.defer(w)),mode==='ready');
      if(mode!=='ready')continue;
      assert.ok(x.api.deferred(choice));const fresh=x.model();x.c.shelterRead.startedAt=fresh.now;
      x.api.recheck(fresh);assert.equal(x.api.deferred(choice),false);
      assert.equal(x.api.defer(w),false);assert.equal(x.api.deferred(choice),true);
    }
  }
});
test('读档更新：整段废料流水变更只能重新规划一次，不能遮住后面的居民变更',()=>{
  for(const extra of [false,true]){
    const x=setup(),s=x.f.view.state,choice={kind:'equip',id:5,item:900,targets:[5,900]};
    s.materialHistory={scrap:Array.from({length:100},(_,i)=>({delta:i,balance:i}))};
    const w=x.capture(choice);w.execution.worldActivity=true;
    x.c.shelterWorldActivityAllowed=()=>true;
    s.materialHistory.scrap.shift();s.materialHistory.scrap.push({delta:30,balance:130});
    if(extra)s.unknownAfterHistory=1;
    const m=x.model();m.worldPreview=true;
    assert.equal(x.api.current(m,w),null);assert.equal(w.executionFailure.reason,'facts');
    assert.equal(Boolean(x.api.defer(w)),!extra);
    assert.equal(x.api.deferred(choice),true);
  }
});
test('大世界出发与换装：读档变化须先作废原动作，完整重选一次，保留未决和手动保护',()=>{
  for(const [kind,fields] of [
    ['explore-start',['0.state.explorers.0.losses','0.state.daily.counters.train']],
    ['explore-start',['0.state.daily.counters.craft','0.state.items.332','0.state.rooms.51.craft','0.state.stats.crafted','0.state.nextId','0.state.season.points']],
    ['equip',['0.state.stats.wins','0.state.residents.150.xp','0.state.materialHistory.scrap']],
    ['equip',['0.state.daily.counters.incident','0.state.stats.incidents','0.state.explorers.1.loot.items.0']],
    ['quest-start',['0.state.residents.22.stats.per']],
    ['equip',['0.state.rooms.151.width','0.state.rooms.151.invested.scrap','0.state.rooms.152','0.state.rooms.153','0.progress.score','0.progress.units']]
  ])for(const mode of ['ready','manual','pending','submitted','unknown']){
    const x=setup(),choice=kind==='quest-start'?{kind,targets:['w1',4,5,6]}:
      kind==='explore-start'?{kind,id:5,targets:[5,0,2]}:{kind,id:5,item:900,targets:[5,900]};
    const w=x.capture(choice);w.execution[kind==='explore-start'?'worldExplore':'worldActivity']=true;
    w.executionFailure={reason:'facts',fields:mode==='unknown'?[...fields,'0.state.resources.parts']:fields};
    if(mode==='manual')w.manual=true;
    if(mode==='pending')x.c.shelterPending={id:'hold'};
    if(mode==='submitted')w.submitted=true;
    assert.equal(Boolean(x.api.defer(w)),mode==='ready');
    if(mode!=='ready')continue;
    assert.equal(x.api.deferred(choice),true);
    const fresh=x.model();x.c.shelterRead.startedAt=fresh.now;x.api.recheck(fresh);
    assert.equal(x.api.deferred(choice),false);assert.equal(x.api.defer(w),false);
    assert.equal(x.api.deferred(choice),true);
  }
});
test('闲置调岗：废料变化撤销旧单，仅允许新快照重新选人一次，不沿用旧决定',()=>{
  const sample=setup(),choice={kind:'assign',id:5,from:90,room:4,idleEmployment:true};
  const work=sample.capture(choice);sample.f.view.state.resources.scrap+=100;
  const changed=sample.model();assert.equal(sample.api.current(changed,work),null);sample.api.defer(work);
  assert.equal(sample.api.deferred(choice),true);
  const fresh=sample.model();sample.c.shelterRead.startedAt=sample.f.view.serverTime;
  sample.c.shelterPending={id:'pending'};sample.api.recheck(fresh);assert.equal(sample.api.deferred(choice),true);
  sample.c.shelterPending=null;sample.api.recheck(fresh);assert.equal(sample.api.deferred(choice),false);
  assert.equal(sample.api.current(fresh,work),null);sample.api.defer(work);sample.api.recheck(sample.model());
  assert.equal(sample.api.deferred(choice),true);
});
test('闲置补供给：仅其他供给工人的在岗属性变化允许新快照重选一次，旧单始终失效',()=>{
  for(const mode of ['other','self','room','unrelated','settings','manual','pending','sent','not-idle']){
    const sample=setup(),state=sample.f.view.state,person=state.residents.find(row=>row.id===5);
    person.roomId=mode==='not-idle'?4:null;
    const choice={kind:'assign',id:5,from:person.roomId,room:3,idleEmployment:true};
    const work=sample.capture(choice);
    state.residents[1].stats.agi=0;state.residents[2].stats.per=3;
    if(mode==='self')person.stats.per++;
    if(mode==='room')state.residents[2].roomId=null;
    if(mode==='unrelated')state.residents[1].stats.lck++;
    if(mode==='settings')sample.c.shelterOptimize=!sample.c.shelterOptimize;
    const changed=sample.model();assert.equal(sample.api.current(changed,work),null,mode);
    if(mode==='manual')work.manual=true;
    if(mode==='pending')sample.c.shelterPending={id:'original'};
    if(mode==='sent')work.submitted=true;
    sample.api.defer(work);
    if(mode==='pending'||mode==='sent'){assert.equal(sample.c.shelterExecutionDeferrals.size,0);continue;}
    assert.ok(sample.api.deferred(choice));
    const fresh=sample.model();sample.c.shelterRead.startedAt=sample.f.view.serverTime;
    sample.api.recheck(fresh);
    assert.equal(sample.api.deferred(choice),mode!=='other',mode);
    assert.equal(sample.api.current(fresh,work),null,mode);
    sample.api.defer(work);sample.api.recheck(sample.model());assert.ok(sample.api.deferred(choice));
  }
});
test('执行耗时：合法导航和慢读取超过30秒仍续接，真实结算边界仍撤销',()=>{
  const x=setup();x.f.view.state.lastSettledAt=x.f.view.serverTime;
  x.f.view.env.events=[{kind:'production',startsAt:x.f.view.serverTime+120000,endsAt:x.f.view.serverTime+3600000,percent:20}];
  const w=x.capture({kind:'assign',id:5,room:5,from:4,targets:[5,5]}),deadline=w.execution.deadline;
  for(let i=0;i<8;i++){x.advance(10000);assert.equal(x.api.current(x.model(),w),w.execution);}
  assert.equal(w.execution.deadline,deadline,'没有靠重复续期改写真实业务期限');
  x.advance(deadline-x.f.view.serverTime);
  assert.equal(x.api.current(x.model(),w),null);assert.equal(w.executionFailure.reason,'deadline');
});
test('过期动作只在新读取越过边界后重新选一次，重复过期或存在原单时不放行',()=>{
  for(const kind of ['assign','stimpak']){
    const x=setup(),choice=kind==='assign'?{kind,id:5,room:4,from:90}:{kind,id:5,targets:[5]};
    x.f.view.env.events=[{kind:'production',startsAt:x.f.view.serverTime+5000,endsAt:x.f.view.serverTime+3600000,percent:20}];
    const w=x.capture(choice);let reads=0;
    x.c.readShelter=()=>{reads++;x.c.shelterController={};};x.c.shelterController=null;
    x.advance(w.execution.deadline-x.f.view.serverTime);const old=x.model();
    assert.equal(x.api.current(old,w),null);x.api.defer(w);assert.ok(x.api.deferred(choice));
    assert.ok(x.api.recheck(old));assert.ok(x.api.recheck(old));assert.equal(reads,1);
    const fresh=x.model();x.c.shelterRead.startedAt=x.f.view.serverTime;x.c.shelterController=null;
    x.c.shelterPending={id:'unknown'};x.api.recheck(fresh);assert.ok(x.api.deferred(choice));
    x.c.shelterPending=null;x.api.recheck(fresh);assert.equal(x.api.deferred(choice),false);
    assert.equal(x.api.current(fresh,w),null);x.api.defer(w);assert.ok(x.api.deferred(choice));
    x.api.recheck(fresh);assert.equal(reads,1);
  }
});
