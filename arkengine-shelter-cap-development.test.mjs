import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {fullRosterAllocationView} from './arkengine-shelter-campaign.fixture.mjs';
import {capTrainingView,capMaterialsView,capMaterialTeamView,capWorkshopInvestmentView} from './arkengine-shelter-cap-development.fixture.mjs';
import {setupPowerInvestment} from './arkengine-shelter-power-investment.fixture.mjs';

const source=readFileSync(process.env.ARKENGINE_TEST_SOURCE||new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
const declarations=['shelterRooms','shelterBuildRules','campaignDefaults'].map(n=>source.match(new RegExp(`const ${n}\\s*=[^;]*;`))[0]).join('\n');
const code=source.slice(source.indexOf('  function shelterWorkerRate('),source.indexOf('  function readShelter('));
const staff=source.slice(source.indexOf('  const staffRoomTypes ='),source.indexOf('  function shelterExploreStep('));
const api=vm.runInNewContext(`${declarations}\n${code}\n${staff}\n({model:shelterModel,development:shelterDevelopmentPlan,
  labor:shelterLaborInvestment,laborContext:shelterLaborInvestmentContext,training:shelterTrainingReturn,plan:shelterCampaignPlan,defaults:campaignDefaults,
  needs:shelterGrowthNeeds,without:shelterProductionWithout,rate:shelterWorkerRate,validMaterials:validShelterMaterials})`,{
  objectState:x=>x!==null&&typeof x==='object'&&!Array.isArray(x),
  shelterResources:{power:'电力',food:'食物',water:'净水',scrap:'废料',parts:'零件',stimpak:'治疗针'}});
const policy={build:true,upgrade:true,dig:false,scrapLimit:100000,partsLimit:10000,scrapReserve:0,partsReserve:0};
const cfg={...api.defaults,development:true,optimize:true,training:true,trainTarget:10};

test('封顶发展：人口和等级目标完成后仍比较实际回收增产，关闭优化不启用持续投资',()=>{
  const v=fullRosterAllocationView(200),s=v.state;
  s.rooms.filter(r=>r.type==='scrap').forEach(r=>r.level=2);s.resources.scrap=10000;s.resources.parts=500;
  const campaign={enabled:true,laborInvestmentEnabled:true,reserved:[],projects:[],constructionPolicy:policy};
  const before=JSON.stringify(v);
  const p=api.development(api.model(v),200,campaign,null);
  assert.ok(p.candidates.some(c=>c.scrapInvestment&&c.economics.gain>0));
  assert.ok(p.notes.some(n=>n.includes('200')));
  assert.equal(JSON.stringify(v),before);
  assert.ok(!api.development(api.model(v),200,{...campaign,laborInvestmentEnabled:false},null).candidates.some(c=>c.scrapInvestment));
});

test('封顶工程优先：制作房缺件或可升级时都不能抢占已验证的供给增产工程',()=>{
  for(const parts of [0,90]){
    const view=capMaterialsView(),s=view.state;
    for(const [id,type] of [[90,'armory'],[91,'tailor']])s.rooms.push({...s.rooms[0],id,type,width:1,level:2,floor:24,col:id===90?4:5});
    s.resources.scrap=10000;s.resources.parts=parts;
    const x=setupPowerInvestment(source,{view,campaign:{...cfg,training:false,surplusGear:true},
      construction:{...policy,build:false,budgetMode:'stock'},state:{families:[],campaign:{roles:[],trips:[],attempts:[],heals:[],trainingRest:[]}}});
    x.context.shelterOptimize=true;x.context.shelterPopulationTarget=200;x.context.shelterLevelTarget=null;
    const p=x.plan();assert.equal(p.development.next.project?.id,3,'先升级餐厅释放人手，不为制作能力提前消费');
    assert.ok(p.development.next.project.laborInvestment?.gain>0);
    if(parts===0){const worker=p.campaign.actions.find(a=>a.role==='workshop');assert.ok(worker);assert.equal(worker.materials?.id,3);}
    else assert.equal(x.api.construction(p.m)?.id,3);
  }
});

test('封顶发展：六格12人供给房可联合评估，多日回本不受24小时截断',()=>{
  const v=capTrainingView(),s=v.state,room=s.rooms.find(r=>r.id===3);room.level=2;
  const workers=s.residents.filter(p=>p.roomId===3);workers.forEach(p=>p.locked=false);
  const m=api.model(v),demand={...api.needs(m).demand,food:170},target=s.rooms.find(r=>r.id===18);
  const c={kind:'upgrade',id:3,level:3,hours:18,cost:{scrap:6000,parts:0},blocks:[]};
  const investment=api.labor(m,c,demand,{pool:new Set(workers.map(p=>p.id)),slots:Array(6).fill(target)});
  assert.ok(investment);assert.ok(investment.paybackHours>24&&investment.paybackHours<=168);
  assert.equal(investment.horizonHours,168);assert.ok(investment.net168>0);
  assert.ok(investment.after.food>=demand.food*1.2);
  assert.equal(new Set(investment.moves.map(p=>p.id)).size,investment.moves.length);
  assert.equal(api.labor(m,{...c,cost:{scrap:1000000,parts:0}},demand,{pool:new Set(workers.map(p=>p.id)),slots:Array(6).fill(target)}),null);
});

test('封顶训练：食物溢出仍可通过替换高耐力供给工增加废料，扣除直接调岗收益',()=>{
  const v=capTrainingView(),s=v.state,m=api.model(v),p=s.residents[0],room=s.rooms.find(r=>r.id===24);
  s.resources.food=m.caps.food;s.rooms.filter(r=>r.type==='diner').forEach(r=>r.stored=100000);
  const a=api.training(api.model(v),p,room,168,{labor:true});
  assert.equal(a.reason,'labor-release-payback');assert.equal(a.eligible,true);
  assert.equal(a.best.labor.id,2);assert.ok(a.best.labor.baselineGain>0);
  assert.ok(a.best.delta<a.best.labor.afterGain*168);
  const plan=api.plan(api.model(v),cfg,{},200),action=plan.actions.find(c=>c.role==='training');
  assert.equal(action?.id,1);assert.match(action.reason,/释放.*2.*废料/);
  assert.ok(!api.training(api.model(v),p,room,168,{labor:false}).eligible);
});

test('封顶训练：供给、锁定、预约、实际空岗及临时活动都必须满足；免费调岗不冒充训练收益',()=>{
  for(const kind of ['supply','locked','held','seats','event','free']){
    const v=capTrainingView(),s=v.state,p=s.residents[0],room=s.rooms.find(r=>r.id===24);
    const options={labor:true};
    if(kind==='supply')s.resources.food=0;
    if(kind==='locked')s.residents[1].locked=true;
    if(kind==='held')options.held=[2];
    if(kind==='seats')s.rooms.filter(r=>r.type==='scrap').forEach(r=>r.upgradeAt=v.serverTime+3600000);
    if(kind==='event')v.env.events=[{kind:'production',percent:150,startsAt:v.serverTime,endsAt:v.serverTime+3600000}];
    if(kind==='free')s.residents[2].stats.agi=10;
    const a=api.training(api.model(v),p,room,168,options);
    assert.ok(!a.best?.labor,kind);
  }
});

test('封顶训练：原期限跨刷新不延长，完成一格后先返原供给岗再允许释放工人',()=>{
  const v=capTrainingView(),s=v.state;
  const choice=api.plan(api.model(v),cfg,{},200).actions.find(c=>c.role==='training');assert.ok(choice);
  const p=s.residents[0];p.roomId=24;p.trainingStat='agi';p.training=.5;
  const role={id:p.id,room:24,role:'training',at:v.serverTime,stat:'agi',base:5,purpose:'production',
    destination:2,until:choice.until,windowEnd:choice.windowEnd};
  const record={roles:[role]};
  for(let i=0;i<2;i++){
    const plan=api.plan(api.model(v),cfg,record,200);
    assert.ok(!plan.actions.some(c=>c.id===1&&c.role==='training-release'));
    assert.ok(!plan.adoptions.some(r=>r.id===1&&r.until>role.until));
  }
  p.stats.agi=6;p.training=0;
  const action=api.plan(api.model(v),cfg,record,200).actions.find(c=>c.id===1);
  assert.equal(action.role,'training-release');assert.equal(action.room,2);
  p.roomId=2;
  const m=api.model(v),after=api.without(m,[2]);assert.ok(after.food>=api.needs(m).demand.food*1.2);
});

test('封顶调岗：单人增产低于全所5%仍接续执行，供给恶化时停止且已完成不反复调动',()=>{
  const v=capTrainingView();v.state.residents[0].stats.agi=6;
  const x=setupPowerInvestment(source,{view:v,campaign:{...cfg,training:false},
    construction:{...policy,build:false,upgrade:false},state:{families:[],campaign:{roles:[],trips:[],attempts:[],heals:[],trainingRest:[]}}});
  x.context.shelterOptimize=true;x.context.shelterPopulationTarget=200;x.context.shelterLevelTarget=null;
  x.f.view.state.residents[0].stats.agi=5;
  assert.notEqual(x.api.staff(x.api.model(x.f.view))?.id,2,'尚未毕业不能提前撤供给工');
  x.f.view.state.residents[0].stats.agi=6;
  const move=x.api.staff(x.api.model(x.f.view));assert.equal(move?.id,2);
  assert.equal(x.f.view.state.rooms.find(r=>r.id===move.room).type,'scrap');
  assert.ok(move.gain<x.api.model(x.f.view).production.scrap*.05);
  x.f.view.state.residents[1].roomId=move.room;
  assert.equal(x.api.staff(x.api.model(x.f.view)),null);
});

test('封顶培养：原常规目标6不让有收益的岗位训练停住，关闭训练或优化仍生效',()=>{
  const v=capTrainingView(),s=v.state;
  s.residents[0].stats.agi=6;s.residents[1].stats.agi=7;s.residents[2].stats.agi=5;
  const plan=flags=>api.plan(api.model(v),{...cfg,trainTarget:6,...flags},{},200);
  const action=plan().actions.find(c=>c.role==='training');
  assert.equal(action?.id,1);assert.equal(action.base,6);assert.ok(action.assessment.best.labor);
  assert.ok(!plan({training:false}).actions.some(c=>c.role==='training'));
  assert.ok(!plan({optimize:false}).actions.some(c=>c.role==='training'));
  assert.equal(JSON.stringify(s.residents[0].stats.agi),'6','规划不得预支训练结果');
});

test('封顶投资：锁定工人不能冒充可免费调岗的人手，阻止其他真实投资',()=>{
  const v=capTrainingView();v.state.residents[0].locked=true;
  const m=api.model(v),context=api.laborContext(m,{},api.needs(m).demand);
  assert.ok(context);assert.ok(context.pool.has(2));assert.equal(context.pool.size,1);
});

test('封顶备料：缺零件的有收益供给升级可提出并绑定工坊，跨刷新不撤销原目标',()=>{
  const x=setupPowerInvestment(source,{view:capMaterialsView(),campaign:{...cfg,training:false},
    construction:{...policy,budgetMode:'stock'},state:{families:[],campaign:{roles:[],trips:[],attempts:[],heals:[],trainingRest:[]}}});
  x.context.shelterOptimize=true;x.context.shelterPopulationTarget=200;x.context.shelterLevelTarget=null;
  const first=x.plan();assert.equal(first.development.next.project?.id,3);
  assert.equal(first.development.next.status,'saving');assert.equal(first.development.partsTarget,90);
  const preparation=first.development.next.project.laborInvestment.materialPreparation;
  assert.ok(Math.abs(preparation.feed-567)<1e-9);assert.ok(preparation.hours>=50);
  assert.ok(Math.abs(first.development.next.project.laborInvestment.materialScrap-4167)<1e-9,'多生产的整批余量也计入投资');
  assert.ok(preparation.lostScrap>0);
  const duty=first.campaign.actions.find(c=>c.role==='workshop');assert.equal(duty?.id,51);assert.ok(api.validMaterials(duty.materials));
  assert.equal(duty.materials.purpose,'production');
  x.f.view.state.residents[50].roomId=duty.room;
  x.context.shelterState.campaign={...x.context.shelterState.campaign,materials:structuredClone(duty.materials),
    roles:[{id:51,room:duty.room,role:'workshop',at:x.f.view.serverTime}]};
  for(let i=0;i<2;i++){
    const p=x.plan();assert.equal(p.development.retainedProject?.id,3);
    assert.ok(!p.campaign.actions.some(c=>c.id===51&&c.role==='workshop-release'));
  }
  x.f.view.state.resources.parts=90;
  assert.equal(x.api.construction(x.api.model(x.f.view))?.id,3);
});

test('封顶备料：关升级、未知原单、供料不足和人手失效不启动假备料',()=>{
  for(const reason of ['disabled','pending','stock','workers','workshop-worker','slow-workshop','blocked-collection']){
    const v=capMaterialsView(),campaign={enabled:true,laborInvestmentEnabled:true,reserved:[],projects:[],constructionPolicy:{...policy,budgetMode:'stock'}};
    if(reason==='disabled')campaign.constructionPolicy.upgrade=false;
    if(reason==='pending')campaign.constructionPolicy.pending=true;
    if(reason==='stock')v.state.resources.scrap=3600;
    if(reason==='workers')v.state.residents.forEach(p=>p.locked=true);
    if(reason==='workshop-worker')v.state.residents[50].locked=true;
    if(reason==='slow-workshop')v.state.rooms.find(r=>r.id===25).level=1;
    if(reason==='blocked-collection')v.state.handies=[];
    const p=api.development(api.model(v),200,campaign,null);
    assert.ok(!p.next.project?.laborInvestment,reason);assert.equal(p.partsTarget,0,reason);
  }
  assert.equal(api.validMaterials({vaultNo:77,id:3,type:'diner',level:3,purpose:'production',targetLevel:null,finalTarget:null}),true);
  assert.equal(api.validMaterials({vaultNo:77,id:3,type:'quarters',level:3,purpose:'production',targetLevel:null,finalTarget:null}),false);
  const exact=capMaterialsView();exact.state.resources.scrap=4167;
  const campaign={enabled:true,laborInvestmentEnabled:true,reserved:[],projects:[],constructionPolicy:{...policy,budgetMode:'stock'}};
  assert.equal(api.development(api.model(exact),200,campaign,null).partsTarget,90,'恰好够整批供料时不受浮点误差阻挡');
  exact.state.resources.scrap-=.01;
  assert.equal(api.development(api.model(exact),200,campaign,null).partsTarget,0,'不把不足的现有废料算作已准备好');
});

test('封顶备料：原工程变化或主人关闭后停止追加备料，不伪造目标或永久占岗',()=>{
  for(const reason of ['vault','level','switch','locked']){
    const v=capMaterialsView();v.state.residents[50].roomId=25;
    const materials={vaultNo:77,id:3,type:'diner',level:3,purpose:'production',targetLevel:null,finalTarget:null};
    if(reason==='vault')materials.vaultNo=78;
    if(reason==='level')v.state.rooms.find(r=>r.id===3).level=3;
    if(reason==='locked')v.state.residents.filter(p=>p.roomId===3).forEach(p=>p.locked=true);
    const x=setupPowerInvestment(source,{view:v,campaign:{...cfg,training:false},
      construction:{...policy,budgetMode:'stock',upgrade:reason!=='switch'},
      state:{families:[],campaign:{materials,roles:[{id:51,room:25,role:'workshop',at:v.serverTime}],trips:[],attempts:[],heals:[],trainingRest:[]}}});
    x.context.shelterOptimize=true;x.context.shelterPopulationTarget=200;x.context.shelterLevelTarget=null;
    const p=x.plan();assert.equal(p.development.retainedProject,null,reason);
    assert.ok(p.campaign.actions.some(c=>c.id===51&&c.role==='workshop-release'),reason);
  }
});

test('封顶协同备料：一级工坊两人可回本时启动，首人到岗后继续补齐并保持原工程',()=>{
  const x=setupPowerInvestment(source,{view:capMaterialTeamView(),campaign:{...cfg,training:false},
    construction:{...policy,budgetMode:'stock'},state:{families:[],campaign:{roles:[],trips:[],attempts:[],heals:[],trainingRest:[]}}});
  x.context.shelterOptimize=true;x.context.shelterPopulationTarget=200;x.context.shelterLevelTarget=null;
  const before=JSON.stringify(x.f.view),first=x.plan();
  assert.equal(first.development.next.project?.id,3,'两人的现实产能能使投资在七天内回本');
  const prep=first.development.next.project.laborInvestment.materialPreparation;
  assert.equal(prep.workers.length,2);assert.ok(prep.hours<51);assert.ok(prep.lostScrap>2500);
  assert.equal(JSON.stringify(x.f.view),before,'预演不改变真实岗位和库存');
  for(const id of [51,52]){
    const plan=x.plan(),action=plan.campaign.actions.find(c=>c.role==='workshop');
    assert.equal(action?.id,id);assert.equal(action.room,25);
    assert.ok(!plan.campaign.actions.some(c=>c.role==='workshop-release'));
    const person=x.f.view.state.residents.find(p=>p.id===id);person.roomId=25;
    const record=x.context.shelterState.campaign;
    x.context.shelterState={...x.context.shelterState,campaign:{...record,materials:structuredClone(action.materials),
      roles:[...record.roles,{id,room:25,role:'workshop',at:x.f.view.serverTime}]}};
  }
  const full=x.plan();assert.equal(full.development.retainedProject?.id,3);
  assert.ok(!full.campaign.actions.some(c=>c.role==='workshop'||c.role==='workshop-release'));
  x.f.view.state.resources.parts=90;
  assert.equal(x.api.construction(x.api.model(x.f.view))?.id,3);
});

test('封顶协同备料：联合离岗、锁定、预约、健康和真实岗位限制不能靠凑人数绕过',()=>{
  for(const reason of ['locked','held','sick','away','seat','joint-supply']){
    const v=capMaterialTeamView(),s=v.state,p=s.residents[51];
    const campaign={enabled:true,laborInvestmentEnabled:true,reserved:[],projects:[],constructionPolicy:{...policy,budgetMode:'stock'}};
    if(reason==='locked')p.locked=true;
    if(reason==='held')campaign.reserved=[52];
    if(reason==='sick')p.hp=59;
    if(reason==='away')p.away={kind:'explore',id:99};
    if(reason==='seat')campaign.trainingDestinations=[{id:53,room:25}];
    if(reason==='joint-supply'){
      for(const id of [51,52])s.residents[id-1].roomId=4;
      for(const id of [15,16])s.residents[id-1].roomId=6;
      s.residents[16].stats.per=1;
      const model=api.model(v),minimum=api.needs(model).demand.water*1.2;
      assert.ok(api.without(model,[51]).water>=minimum&&api.without(model,[52]).water>=minimum);
      assert.ok(api.without(model,[51,52]).water<minimum,'每人单独离岗可行，不能当成两人联合离岗可行');
    }
    const d=api.development(api.model(v),200,campaign,null);
    assert.ok(!d.next.project?.laborInvestment,reason);
  }
});

test('封顶协同备料：临近备齐时只用划算的一人，刷新不能为填满工坊再抽低智回收工',()=>{
  const v=capMaterialTeamView();v.state.resources.parts=84;
  v.state.residents[50].stats.end=1;v.state.residents[51].stats.int=0;
  const x=setupPowerInvestment(source,{view:v,campaign:{...cfg,training:false},
    construction:{...policy,budgetMode:'stock'},state:{families:[],campaign:{roles:[],trips:[],attempts:[],heals:[],trainingRest:[]}}});
  x.context.shelterOptimize=true;x.context.shelterPopulationTarget=200;x.context.shelterLevelTarget=null;
  const first=x.plan();assert.equal(first.development.next.project?.id,3);
  const action=first.campaign.actions.find(c=>c.role==='workshop');assert.equal(action.id,51);
  x.f.view.state.residents[50].roomId=25;
  x.context.shelterState={...x.context.shelterState,campaign:{...x.context.shelterState.campaign,
    materials:structuredClone(action.materials),roles:[{id:51,room:25,role:'workshop',at:v.serverTime}]}};
  for(let i=0;i<2;i++){
    const next=x.plan();assert.equal(next.development.retainedProject?.id,3);
    assert.ok(!next.campaign.actions.some(c=>c.role==='workshop'||c.role==='workshop-release'));
    assert.equal(x.f.view.state.residents[51].roomId,6);
  }
});

test('封顶协同备料：首人到岗后另一人失效，重评回本并释放不再划算的值班',()=>{
  const v=capMaterialTeamView();v.state.residents[50].roomId=25;v.state.residents[51].locked=true;
  const x=setupPowerInvestment(source,{view:v,campaign:{...cfg,training:false},
    construction:{...policy,budgetMode:'stock'},state:{families:[],campaign:{
      materials:{vaultNo:77,id:3,type:'diner',level:3,purpose:'production',targetLevel:null,finalTarget:null},
      roles:[{id:51,room:25,role:'workshop',at:v.serverTime}],trips:[],attempts:[],heals:[],trainingRest:[]}}});
  x.context.shelterOptimize=true;x.context.shelterPopulationTarget=200;x.context.shelterLevelTarget=null;
  const p=x.plan();assert.equal(p.development.retainedProject,null);
  assert.ok(p.campaign.actions.some(c=>c.id===51&&c.role==='workshop-release'));
  assert.ok(!p.campaign.actions.some(c=>c.id===52));
});

function workshopInvestmentSetup(view=capWorkshopInvestmentView(),build=false){
  const x=setupPowerInvestment(source,{view,campaign:{...cfg,training:false},
    construction:{...policy,build,budgetMode:'stock'},state:{families:[],campaign:{
      materials:{vaultNo:77,id:3,type:'diner',level:3,purpose:'production',targetLevel:null,finalTarget:null},
      roles:[51,52].map(id=>({id,room:25,role:'workshop',at:view.serverTime})),trips:[],attempts:[],heals:[],trainingRest:[]}}});
  x.context.shelterOptimize=true;x.context.shelterPopulationTarget=200;x.context.shelterLevelTarget=null;
  return x;
}

test('封顶工坊投入：提速收益不足支付升级时保留原生产，不为省时损失净收益',()=>{
  const v=capWorkshopInvestmentView();v.state.residents[0].stats.agi=5;v.state.residents[1].stats.agi=6;
  const x=workshopInvestmentSetup(v),p=x.plan();
  assert.equal(p.development.next.project?.id,3);assert.equal(p.development.partsTarget,90);
  assert.equal(p.campaign.workshopPreparation,null);assert.equal(x.api.construction(p.m),null);
  assert.ok(!p.campaign.actions.some(c=>c.role==='workshop-release'));
});

test('封顶工坊投入：有净收益的升级绑定原增产工程，施工不撤工，完工后接续餐厅',()=>{
  const x=workshopInvestmentSetup(),first=x.plan(),c=x.api.construction(first.m);
  assert.equal(c?.id,25);assert.equal(c.level,2);
  assert.equal(c.materials?.id,3);assert.equal(c.materials.purpose,'production');
  assert.ok(first.campaign.workshopPreparation.investment.netBenefit>0);
  assert.ok(first.campaign.workshopPreparation.investment.paybackHours<=168);
  const s=x.f.view.state,room=s.rooms.find(r=>r.id===25);
  s.resources.scrap-=c.cost.scrap;room.upgradeAt=x.f.view.serverTime+3600000;
  const during=x.plan();assert.ok(!during.campaign.actions.some(c=>c.role==='workshop-release'));
  assert.equal(x.api.construction(during.m),null);
  x.f.view.serverTime=room.upgradeAt+1;s.lastSettledAt=x.f.view.serverTime;room.upgradeAt=null;room.level=2;
  const after=x.plan();assert.equal(after.development.retainedProject?.id,3);assert.equal(after.development.partsTarget,90);
  assert.ok(!after.campaign.actions.some(c=>c.role==='workshop-release'));
  s.resources.parts=90;assert.equal(x.api.construction(x.api.model(x.f.view))?.id,3);
});

test('封顶工坊投入：扩建备料计入新增工人的回收损失，只有低损失人手时才开工',()=>{
  for(const end of [10,1]){
    const v=capWorkshopInvestmentView();v.state.residents[0].stats.agi=5;v.state.residents[1].stats.agi=6;
    for(const id of [53,54]){const p=v.state.residents[id-1];p.locked=false;p.stats.int=10;p.stats.end=end;}
    const x=workshopInvestmentSetup(v,true),p=x.plan(),c=x.api.construction(p.m);
    if(end===10){assert.equal(p.development.next.project?.id,3);assert.equal(c,null);}
    else {
      assert.equal(c?.kind,'build');assert.equal(c.type,'workshop');assert.equal(c.materials?.id,3);
      assert.ok(p.campaign.workshopPreparation.investment.lostScrap>0);
      assert.ok(p.campaign.workshopPreparation.investment.netBenefit>0);
      assert.ok(!p.campaign.actions.some(a=>[53,54].includes(a.id)),'新工坊完工前人手仍在原岗位');
      const s=x.f.view.state;
      s.resources.scrap-=c.cost.scrap;
      s.rooms.push({id:200,type:'workshop',width:1,level:1,floor:c.floor,col:c.col,stored:0,
        builtAt:x.f.view.serverTime+600000,upgradeAt:null,incident:null,unpowered:false});
      const during=x.plan();assert.equal(during.development.retainedProject?.id,3);
      assert.equal(during.development.partsTarget,90,'新工坊施工不能抹掉原工程的备料目标');
      assert.ok(!during.campaign.actions.some(a=>a.role==='workshop-release'),'施工期间原工坊继续生产');
      assert.ok(!during.campaign.actions.some(a=>[53,54].includes(a.id)),'新房施工不能提前取得新岗位产量');
    }
  }
});

test('封顶工坊投入：升级和扩建都能提速时按净收益选，不能只选更快的扩建',()=>{
  const v=capWorkshopInvestmentView();
  for(const id of [53,54]){const p=v.state.residents[id-1];p.locked=false;p.stats.int=7;}
  const x=workshopInvestmentSetup(v,true),p=x.plan(),c=x.api.construction(p.m);
  assert.equal(c?.kind,'upgrade');assert.equal(c.id,25);
  assert.ok(p.campaign.workshopPreparation.totalHours>30);
  assert.ok(p.campaign.workshopPreparation.investment.netBenefit>300);
});

test('封顶工坊投入：备齐、关闭升级、本金不足或原工程失效时不再投入前置工坊',()=>{
  for(const reason of ['ready','disabled','capital','project']){
    const x=workshopInvestmentSetup(),s=x.f.view.state;
    if(reason==='ready')s.resources.parts=90;
    if(reason==='disabled')x.context.shelterConstruction.upgrade=false;
    if(reason==='capital')s.resources.scrap=5350;
    if(reason==='project')s.residents.filter(p=>p.roomId===3).forEach(p=>p.locked=true);
    const p=x.plan(),c=x.api.construction(p.m);
    assert.equal(p.campaign.workshopPreparation,null,reason);
    assert.notEqual(c?.type,'workshop',reason);
    if(reason==='ready')assert.equal(c?.id,3,'材料齐备直接推进原工程');
    if(reason==='capital')assert.equal(p.development.partsTarget,90,'继续原备料，不动用其本金升级工坊');
  }
});
