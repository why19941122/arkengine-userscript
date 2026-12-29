import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {setupPowerInvestment} from './arkengine-shelter-power-investment.fixture.mjs';
import {parentPreparationScene} from './arkengine-shelter-parent-preparation.fixture.mjs';
import {capTrainingView} from './arkengine-shelter-cap-development.fixture.mjs';

const source=readFileSync(process.env.ARKENGINE_TEST_SOURCE||new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
function fixture(){
  const seed=parentPreparationScene();Object.assign(seed.campaign,{surplusGear:true,training:false});
  const setup=setupPowerInvestment(source,seed),state=setup.f.view.state;
  for(const [id,type,level] of [[501,'armory',3],[502,'tailor',3]]){
    state.rooms.push({...state.rooms[0],id,type,level,floor:3,col:id===501?5:6});
    state.residents[id===501?4:5].roomId=id;
  }
  state.residents[6].roomId=1; // Two power workers cover the training rooms and both craft rooms.
  const model=setup.api.model(setup.f.view);state.resources.scrap=model.caps.scrap;
  const {craft,staffing,release,campaign}=vm.runInContext('({craft:shelterDailyCraft,staffing:shelterDailyCraftStaffing,release:shelterWorkshopReleasePlan,campaign:shelterCampaignPlan})',setup.context),config=setup.f.campaign,budget=setup.f.construction;
  const plan=()=>campaign(model,config,setup.f.state.campaign);
  return {setup,state,config,budget,model,choose:(project,pending)=>craft(model,config,budget,{},pending,model.now,project),
    staff:(p=plan())=>{staffing(model,p);return p;},release:p=>release(model,p),
    prepare:(project=null)=>craft(model,config,budget,setup.context.shelterState,null,model.now,project,true),plan};
}
test('指定款：余料按可付的六档缺口开单，双部位都齐全时不消耗库存',()=>{
  const {state,model,choose,budget}=fixture();
  state.items=[{id:900,slot:'weapon',tier:6,damage:[20,30]}];
  budget.partsLimit=37;assert.equal(choose().type,'armory');
  budget.partsLimit=38;
  const order=choose();
  assert.equal(order.type,'tailor');
  assert.deepEqual({...order.cost},{scrap:5880,parts:38});
  assert.equal(order.targets.length,3);
  for(let i=0;i<state.residents.length;i++)state.items.push({id:1000+i,slot:'outfit',tier:6},{id:2000+i,slot:'weapon',tier:6});
  model.itemCap=state.items.length+1;
  assert.equal(choose(),null);
});
test('余料制作：没有每日目标也能在两间工坊生产，预留两件成品仓位',()=>{
  const {model,state,choose}=fixture();state.items=[];
  const first=choose();assert.ok(first);assert.equal(first.targets[1],6);
  assert.deepEqual({...first.cost},{scrap:3920,parts:24});
  state.rooms.find(room=>room.id===first.id).craft={tier:first.targets[1],doneAt:model.now+3600000};
  const second=choose();assert.ok(second);assert.notEqual(second.type,first.type);
  model.itemCap=1;assert.equal(choose(),null);
});
test('余料制作：只做六档，预算保留工程本金，关闭、缺料、原单或事件不消费',()=>{
  const {model,state,config,budget,choose}=fixture();budget.partsLimit=12;
  const project={cost:{scrap:100,parts:8}};assert.equal(choose(project),null);
  budget.partsLimit=31;assert.equal(choose(project),null);
  budget.partsLimit=32;assert.equal(choose(project).targets[1],6);
  assert.equal(choose({cost:{scrap:100,parts:90}}),null);
  budget.scrapLimit=4019;assert.equal(choose(project),null);budget.scrapLimit=10000;
  assert.equal(choose(null,{kind:'craft'}),null);config.surplusGear=false;assert.equal(choose(),null);
  config.surplusGear=true;state.resources.scrap=model.caps.scrap*.8;assert.equal(choose(),null);
  state.resources.scrap=model.caps.scrap;state.rooms[0].incident={};assert.equal(choose(),null);
});

test('余料制作：有人的低级工坊不能挡住三级工坊，未达三级时不消耗低档配方',()=>{
  const {state,choose,staff}=fixture();state.rooms.find(r=>r.id===501).level=2;
  assert.equal(choose().id,502);
  state.rooms.find(r=>r.id===502).level=2;
  assert.equal(choose(),null);
  assert.ok(staff().actions.every(a=>a.role==='craftDaily-release'));
});

for(const reason of ['余料不足','零件不足','额度不足','仓位不足','关闭制作'])test(`制作返岗：${reason}时释放两类工坊的历史居民，无需临时工记录`,()=>{
  const {state,config,budget,model,staff}=fixture();
  if(reason==='余料不足')state.resources.scrap=model.caps.scrap*.8;
  if(reason==='零件不足')state.resources.parts=23;
  if(reason==='额度不足')budget.scrapLimit=3919;
  if(reason==='仓位不足')model.itemCap=0;
  if(reason==='关闭制作')config.surplusGear=false;
  const p=staff();assert.equal(p.actions.filter(a=>a.role==='craftDaily-release').length,2);
  assert.deepEqual(Array.from(p.actions,a=>a.id).sort(),[5,6]);
  assert.ok(p.actions.every(a=>a.room===null));
});

test('制作返岗：实际制作中留岗，完工无下一单直接回生产，不把到时估计当成完工',()=>{
  const {setup,state,model,staff,release}=fixture();state.resources.scrap=1000;
  const room=state.rooms.find(r=>r.id===501);room.craft={tier:6,doneAt:model.now-1};
  setup.f.state.campaign.roles=[{id:5,room:501,role:'craftDaily',at:model.now-3600000}];
  assert.ok(!staff().actions.some(a=>a.id===5));
  room.craft=null;
  const plan=staff();release(plan);
  assert.equal(plan.choice.role,'craftDaily-release');
  assert.equal(plan.choice.id,5);
  assert.equal(state.rooms.find(r=>r.id===plan.choice.room)?.type,'scrap');
  assert.deepEqual([...plan.choice.targets],[plan.choice.id,plan.choice.room]);
});

test('制作返岗：能接下一单时保留该工坊人员，另一空闲工坊释放',()=>{
  const {choose,staff}=fixture(),craft=choose(),plan=staff();
  assert.ok(!plan.actions.some(a=>a.from===craft.id));
  assert.equal(plan.actions.filter(a=>a.role==='craftDaily-release').length,1);
});

test('制作调度：不调动锁定、外出、未成年或有原单的居民',()=>{
  const {setup,state,model,staff}=fixture();state.resources.scrap=1000;
  state.residents[4].locked=true;state.residents[5].away={kind:'explore'};
  assert.equal(staff().actions.length,0);
  state.residents[5].away=null;state.residents[5].adultAt=model.now+1;
  assert.equal(staff().actions.length,0);
  state.residents[4].locked=false;state.residents[5].adultAt=0;
  setup.context.shelterPending={kind:'craft'};assert.equal(staff().actions.length,0);
  setup.context.shelterPending=null;setup.context.shelterStaffMode='off';assert.equal(staff().actions.length,0);
});

test('六档补员：只有锁定居民可离岗时不抽人',()=>{
  const {state,staff}=fixture();
  for(const p of state.residents)if([501,502].includes(p.roomId))p.roomId=null;
  assert.ok(staff().actions.some(a=>a.role==='craftDaily'));
  for(const p of state.residents)p.locked=true;
  assert.ok(!staff().actions.some(a=>a.role==='craftDaily'));
});

test('制作返岗：历史居民的家庭、预留和救援用途优先，不抢其他任务',()=>{
  const {setup,state,config,staff}=fixture();config.surplusGear=false;
  setup.f.state.families=[{a:5,b:6,room:501}];assert.equal(staff().actions.length,0);
  setup.f.state.families=[];
  const blocked={actions:[],reserved:[5,6],dailyReserved:[],notes:[],defense:{busy:false}};
  assert.equal(staff(blocked).actions.length,0);
  const rescue={actions:[],reserved:[],dailyReserved:[],notes:[],defense:{busy:true}};
  assert.equal(staff(rescue).actions.length,0);
  for(const r of state.rooms.filter(r=>[501,502].includes(r.id)))r.craft={tier:6,doneAt:0};
  assert.equal(staff().actions.length,0);
});

test('制作返岗：记录中的锁定临时工也不能被释放',()=>{
  const {setup,state,config,model,staff}=fixture();config.surplusGear=false;
  setup.f.state.campaign.roles=[{id:5,room:501,role:'craftDaily',at:model.now-1000}];state.residents[4].locked=true;
  assert.ok(!staff().actions.some(a=>a.id===5));
});

test('制作返岗：召回、任务结算与治疗先执行，再调走空闲制作人员',()=>{
  const {config,staff}=fixture();config.surplusGear=false;
  const actions=[{kind:'explore-recall',id:100},{kind:'quest-claim',id:101},{kind:'stimpak',id:3}];
  const plan=staff({actions:[...actions],reserved:[],dailyReserved:[],notes:[],defense:{busy:false}});
  assert.deepEqual(plan.actions.slice(0,3),actions);
  assert.equal(plan.actions.slice(3).filter(a=>a.role==='craftDaily-release').length,2);
});

test('制作轮换：装备较少的空工坊优先补员，执行阶段不能跳回有人的另一类',()=>{
  const {state,choose,prepare}=fixture();state.residents[5].roomId=4;
  state.items=[{id:900,slot:'weapon',tier:6,name:'六档武器',damage:[20,30]}];
  assert.equal(prepare().id,502);
  assert.equal(choose(),null,'服装缺员时先补员，不直接在武器工坊开另一单');
  state.residents[5].roomId=502;
  assert.equal(choose().id,502);
});

test('制作轮换：已穿戴装备与在制订单均计入供给，数量相同时保留现有人手',()=>{
  const {state,prepare,model}=fixture();state.residents[5].roomId=4;
  state.items=[{id:900,slot:'weapon',tier:6,name:'六档武器',damage:[20,30]}];state.residents[0].weaponId=900;
  assert.equal(prepare().id,502);
  state.rooms.push({...state.rooms.find(r=>r.id===502),id:503,craft:{tier:6,doneAt:model.now+3600000}});
  assert.equal(prepare().id,501,'在制服装计入后数量相同，不为平衡而空转调岗');
});

test('制作轮换：本轮已开工或暂停时不再招临时工，保留原订单和可接单岗位',()=>{
  for(const flag of ['shelterConstructionDone','shelterConstructionHeld']){
    const {setup,state,model,staff}=fixture();
    state.items=[{id:900,slot:'weapon',tier:6,name:'六档武器',damage:[20,30]}];
    state.residents[5].roomId=4;
    assert.ok(staff().actions.some(a=>a.role==='craftDaily'&&a.room===502));
    setup.context[flag]=true;
    assert.ok(!staff().actions.some(a=>a.role==='craftDaily'),flag);
    state.residents[5].roomId=502;
    state.rooms.find(r=>r.id===501).craft={tier:6,doneAt:model.now+3600000};
    assert.ok(!staff().actions.some(a=>a.role==='craftDaily-release'),flag);
    setup.context[flag]=false;state.residents[5].roomId=4;
    assert.ok(staff().actions.some(a=>a.role==='craftDaily'&&a.room===502));
  }
});

test('制作轮换：空闲工坊唯一可用居民直接交接，更新用途并在重读后开工',()=>{
  const {setup,state,model,staff,choose}=fixture();
  state.items=[{id:900,slot:'weapon',tier:6,name:'六档武器',damage:[20,30]}];
  state.residents[5].roomId=4;
  for(const p of state.residents)p.locked=p.id!==5;
  setup.f.state.campaign.roles=[{id:5,room:501,role:'craftDaily',at:model.now-1000}];
  const plan=staff(),move=plan.choice;
  assert.equal(move?.role,'craftDaily');assert.equal(move.id,5);assert.equal(move.from,501);assert.equal(move.room,502);
  assert.deepEqual([...move.targets],[5,502]);assert.equal(move.surplusGear,true);
  assert.equal(plan.actions.filter(a=>a.id===5).length,1);assert.ok(plan.reserved.includes(5));
  assert.equal(choose(),null);
  state.residents[4].roomId=502;
  vm.runInContext('recordShelterCampaign',setup.context)({kind:'assign',targets:move.targets,
    before:{campaign:{choice:move}},result:{campaignProof:{at:model.now}}},model);
  assert.deepEqual(Array.from(setup.context.shelterState.campaign.roles,r=>[r.id,r.room,r.role]),[[5,502,'craftDaily']]);
  assert.equal(choose().id,502);
});

test('制作轮换：交接不能挪用进行中订单、锁定居民或家庭人手',()=>{
  for(const reason of ['制作中','锁定','家庭','预留']){
    const {setup,state,model,staff,plan:basePlan}=fixture();state.residents[5].roomId=4;
    state.items=[{id:900,slot:'weapon',tier:6,name:'六档武器',damage:[20,30]}];
    for(const p of state.residents)p.locked=p.id!==5;
    if(reason==='制作中')state.rooms.find(r=>r.id===501).craft={tier:6,doneAt:model.now+3600000};
    if(reason==='锁定')state.residents[4].locked=true;
    if(reason==='家庭')setup.f.state.families=[{a:5,b:6,room:501}];
    const prior=basePlan();if(reason==='预留')prior.reserved.push(5);
    const plan=staff(prior);
    assert.ok(!plan.actions.some(a=>a.id===5),reason);
  }
});

test('制作轮换：交接前预算或成品仓位不足时取消补员，不能绕过六档预算',()=>{
  for(const reason of ['预算','仓位']){
    const {state,model,budget,staff}=fixture();state.residents[5].roomId=4;
    state.items=[{id:900,slot:'weapon',tier:6,name:'六档武器',damage:[20,30]}];
    for(const p of state.residents)p.locked=p.id!==5;
    if(reason==='预算')budget.partsLimit=23;else model.itemCap=1;
    const plan=staff();assert.equal(plan.choice.role,'craftDaily-release');assert.equal(plan.choice.id,5);
    assert.equal(plan.choice.room,null);assert.ok(!plan.actions.some(a=>a.role==='craftDaily'));
  }
});

test('制作轮换：200人无闲置时用完工人员接续另一工坊，基础产量不下降',()=>{
  const seed=parentPreparationScene();seed.view=capTrainingView();seed.state.families=[];
  Object.assign(seed.campaign,{surplusGear:true,training:false});
  const s=seed.view.state;
  for(const [id,type] of [[501,'armory'],[502,'tailor']])s.rooms.push({...s.rooms[0],id,type,width:1,floor:24,col:id===501?3:4});
  for(const p of s.residents)p.locked=p.id!==51;
  s.residents[50].roomId=501;
  s.items=[{id:900,slot:'weapon',tier:6,name:'六档武器',damage:[20,30]}];s.resources.parts=100;
  const x=setupPowerInvestment(source,seed),m=x.api.model(x.f.view);x.context.shelterPopulationTarget=200;x.context.shelterLevelTarget=null;
  x.f.view.state.resources.scrap=m.caps.scrap;
  const {plan,staff,without}=vm.runInContext('({plan:shelterCampaignPlan,staff:shelterDailyCraftStaffing,without:shelterProductionWithout})',x.context);
  const p=plan(m,x.f.campaign,x.f.state.campaign,200);staff(m,p);
  assert.equal(m.state.residents.length,200);assert.equal(m.state.residents.filter(p=>p.roomId===null).length,0);
  assert.deepEqual([...p.choice.targets],[51,502]);assert.equal(p.choice.role,'craftDaily');
  const before=without(m,[]);m.state.residents[50].roomId=502;
  assert.deepEqual({...without(m,[])},{...before});
});

test('制作轮换：目标席位被外出居民占满时先做可执行的另一类，不占岗空等',()=>{
  const {state,prepare,choose}=fixture();
  state.items=[{id:900,slot:'weapon',tier:6,name:'六档武器',damage:[20,30]}];
  state.residents[5].away={kind:'explore'};
  state.residents.push({...structuredClone(state.residents[5]),id:100,name:'外出占位居民'});
  assert.equal(prepare().id,501);assert.equal(choose().id,501);
  state.residents[5].away=null;
  assert.equal(prepare().id,502);assert.equal(choose().id,502);
});
