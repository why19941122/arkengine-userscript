import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {setupPowerInvestment} from './arkengine-shelter-power-investment.fixture.mjs';
import {continuousLevelSeed,continuousLevelMaterialsSeed} from './arkengine-shelter-continuous-level.fixture.mjs';

const source=readFileSync(process.env.ARKENGINE_TEST_SOURCE||new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
function setup(gap=2){
  const x=setupPowerInvestment(source,continuousLevelSeed(gap));
  x.context.shelterPopulationTarget=200;x.context.shelterLevelTarget='auto';
  return x;
}

function materialsSetup(){
  const x=setupPowerInvestment(source,continuousLevelMaterialsSeed());
  x.context.shelterPopulationTarget=200;x.context.shelterLevelTarget='auto';
  return x;
}

test('持续备料：23级大分差且零件为零，仍为可完成的分段升级派工并接续原项目',()=>{
  const x=materialsSetup(),s=x.f.view.state,before=JSON.stringify(x.f.view),p=x.plan(),d=p.development;
  assert.equal(d.levelProgress.level,23);assert.ok(!d.routes.some(r=>r.complete));
  assert.equal(d.next.project?.id,400,JSON.stringify(d.next));
  assert.equal(d.next.status,'saving');assert.equal(d.next.project.cost.parts,15);
  assert.ok(p.campaign.notes.some(n=>n.includes('15 零件')));
  const action=p.campaign.actions.find(a=>a.role==='workshop');assert.ok(action);
  assert.equal(action.id,51);assert.equal(action.room,500);assert.equal(action.materials.id,400);
  assert.equal(x.context.shelterState.campaign.materials,undefined,'未收到实际调岗回执前不持久确认归属');
  assert.equal(x.api.construction(p.m),null,'零件未到账不得开工');
  assert.equal(JSON.stringify(x.f.view),before);
  s.residents.find(p=>p.id===action.id).roomId=action.room;
  vm.runInContext('recordShelterCampaign',x.context)({kind:'assign',targets:action.targets,
    before:{campaign:{choice:action}},result:{campaignProof:{at:p.m.now}}},p.m);
  let again=x.plan();
  assert.equal(again.development.retainedProject.id,400);
  assert.ok(!again.campaign.actions.some(a=>a.id===51&&a.role==='workshop-release'),'刚调入不会因为材料未齐被调走');
  s.resources.parts=15;again=x.plan();
  assert.equal(x.api.construction(again.m)?.id,400);
  s.resources.parts-=15;s.resources.scrap-=480;s.rooms.find(r=>r.id===400).level=3;
  x.f.view.progress.score++;const finished=x.plan();
  assert.ok(!finished.campaign.actions.some(a=>a.materials?.id===400));
  assert.ok(finished.campaign.actions.some(a=>a.id===51&&a.role==='workshop-release'));
});

test('持续备料：缺供料、无人可派或原操作未知时不制造虚假备料路线',()=>{
  for(const kind of ['worker','capital','pending','switch']){
    const x=materialsSetup(),s=x.f.view.state;
    if(kind==='worker')s.residents.forEach(p=>p.locked=true);
    if(kind==='capital')s.resources.scrap=480;
    if(kind==='pending')x.context.shelterPending={id:'unknown',kind:'upgrade'};
    if(kind==='switch')x.context.shelterConstruction.upgrade=false;
    const p=x.plan();
    assert.ok(!p.campaign.actions.some(a=>a.role==='workshop'),kind);
    assert.equal(x.api.construction(p.m),null,kind);
  }
});

test('持续备料：大分差且废料未齐时保留真实攒料目标，到齐立即开工',()=>{
  const x=setup(65),s=x.f.view.state;s.resources.scrap=0;
  let p=x.plan();assert.equal(p.development.next.status,'saving');
  assert.equal(p.development.next.project?.type,'storage');
  const cost=p.development.next.project.cost.scrap;assert.ok(cost>0);
  assert.equal(x.api.construction(p.m),null);
  s.resources.scrap=cost;p=x.plan();assert.equal(x.api.construction(p.m)?.type,'storage');
});

test('持续备料：本轮未提交的备料意图随目标、账号、工程及开关变化重新核对',()=>{
  for(const kind of ['target','account','finished','switch']){
    const x=materialsSetup(),p=x.plan(),m=p.m,c=p.campaign;
    assert.equal(c.actions.find(a=>a.role==='workshop')?.materials?.id,400);
    let goal='auto';
    if(kind==='target')goal=null;
    if(kind==='account')c.actions.find(a=>a.role==='workshop').materials.vaultNo++;
    if(kind==='finished'){x.f.view.state.rooms.find(r=>r.id===400).level=3;x.f.view.progress.score++;}
    if(kind==='switch')c.constructionPolicy.upgrade=false;
    const d=x.api.development(kind==='finished'?x.api.model(x.f.view):m,200,c,goal);
    if(kind!=='switch')assert.ok(!d.retainedProject,kind);
    else assert.notEqual(d.next.status,'ready');
    assert.equal(x.context.shelterState.campaign.materials,undefined);
  }
});

test('持续备料：未成年人或人口阶段未完成时不借未来材料投入纯等级工程',()=>{
  for(const kind of ['child','growth']){
    const x=materialsSetup(),s=x.f.view.state;
    if(kind==='child')s.residents[0].adultAt=x.f.view.serverTime+3600000;
    else {s.residents.pop();x.f.view.progress.score-=2;}
    const p=x.plan();
    assert.ok(!p.campaign.actions.some(a=>a.materials?.id===400),kind);
    assert.ok(!p.development.candidates.some(c=>c.id===400&&c.levelInvestment),kind);
  }
});

test('持续追级：默认和已保存auto开启，明确关闭及固定终点不被覆盖',()=>{
  const fn=source.slice(source.indexOf('  function levelTarget('),source.indexOf('  let shelterLevelTarget='));
  const read=vm.runInNewContext(fn+'\nlevelTarget',{SHELTER_LEVEL_TARGET:'goal'});
  for(const raw of [null,'auto'])assert.equal(read({getItem:()=>raw}),'auto');
  for(const raw of ['off','broken','0','1.5','9007199254740992'])assert.equal(read({getItem:()=>raw}),null);
  for(const level of [17,25])assert.equal(read({getItem:()=>String(level)}),level);
});

test('持续追级：200人在线比较完整达级路线，十分钟新仓优于固定先升级',()=>{
  const x=setup(),before=JSON.stringify(x.f.view),p=x.plan(),d=p.development;
  assert.equal(p.campaign.runtimeSimple,true);
  assert.equal(d.levelProgress.level,23);
  assert.equal(d.levelProgress.continuous,true);
  assert.equal(d.levelSearch.reason,'continuous-bounded');
  assert.ok(d.routes.some(r=>r.complete),JSON.stringify(d));
  assert.equal(d.next.project?.kind,'build');assert.equal(d.next.project?.type,'storage');
  assert.equal(d.next.project.levelTarget,24);
  assert.ok(d.routes[0].hours<1,'两格仓库20分钟达级，比一格升二级再升三级快');
  assert.ok(d.next.project.levelDecision);
  assert.equal(x.api.construction(p.m)?.kind,'build','实际执行采用已比较的路线首项');
  assert.equal(JSON.stringify(x.f.view),before);
  assert.ok(d.routes[0].search.expanded<=256);
});

test('持续追级：大分差超出八项搜索范围仍执行已核对的增分首项',()=>{
  const x=setup(65),p=x.plan(),d=p.development;
  assert.ok(d.levelSearch.scoreUpperBound<d.levelSearch.targetScore);
  assert.ok(!d.routes.some(r=>r.complete));
  assert.equal(d.next.status,'ready');assert.equal(d.next.project?.type,'storage');
  assert.ok(d.notes.some(n=>n.includes('分段推进')));
  assert.equal(x.api.construction(p.m)?.type,'storage');
});

test('持续追级：计入整批攒料等待，同一布局随实际资金选择升级或新建',()=>{
  const x=setup(1),s=x.f.view.state;
  for(const r of s.rooms)if(r.type==='quarters'&&r.id>400)r.type='storage';
  for(const p of s.residents)p.stats.end=1;
  s.resources.scrap=200;
  let p=x.plan();
  assert.equal(p.development.routes[0].complete,true);
  assert.equal(p.development.next.project?.kind,'upgrade','新仓涨价后的攒料加施工比现有升级更慢');
  assert.equal(p.development.next.project.id,400);
  assert.ok(Math.abs(p.development.routes[0].hours-1)<1e-9);
  assert.equal(x.api.construction(p.m)?.id,400);
  s.resources.scrap=10000;p=x.plan();
  assert.equal(p.development.next.project?.kind,'build','已经备齐本金时较贵的新仓仍更早达级');
  assert.ok(p.development.routes[0].hours<1);
  assert.ok(p.development.next.project.cost.scrap>200);
});

test('持续追级：23级在途分数够时等待，实际升24后自动追25级',()=>{
  const x=setup(1),s=x.f.view.state,r=s.rooms.find(r=>r.id===400);
  r.upgradeAt=x.f.view.serverTime+3600000;
  const p=x.plan();assert.ok(p.development.routes.some(r=>r.kind==='wait'&&r.complete));
  assert.ok(!p.development.candidates.some(c=>c.levelInvestment),'不为已在途的等级重复花钱');
  x.f.view.serverTime=r.upgradeAt;s.lastSettledAt=x.f.view.serverTime;r.upgradeAt=null;r.level=2;
  x.f.view.progress.level=24;x.f.view.progress.score=1221;
  const d=x.plan().development;
  assert.equal(d.levelProgress.targetLevel,25);
  assert.ok(d.next.project?.levelTarget===25,JSON.stringify(d.next));
});

test('持续追级：关闭追级、建设开关、零预算、保留量和未知请求仍生效',()=>{
  for(const kind of ['off','switches','budget','reserve','pending']){
    const x=setup();
    if(kind==='off')x.context.shelterLevelTarget=null;
    if(kind==='switches')Object.assign(x.context.shelterConstruction,{build:false,upgrade:false});
    if(kind==='budget')Object.assign(x.context.shelterConstruction,{budgetMode:'daily',scrapLimit:0,partsLimit:0});
    if(kind==='reserve')x.context.shelterConstruction.scrapReserve=10000;
    if(kind==='pending')x.context.shelterPending={kind:'build',id:'unknown'};
    const p=x.plan();
    assert.ok(!x.api.construction(p.m),kind);
    if(kind==='off')assert.ok(!p.development.candidates.some(c=>c.levelInvestment));
  }
});

test('持续追级：实际废料够下一层时下挖仍覆盖等级路线首项',()=>{
  const x=setup();x.context.shelterConstruction.dig=true;
  x.f.view.state.resources.scrap=100000;
  const p=x.plan();assert.equal(p.development.next.project?.kind,'dig');
  assert.equal(p.development.next.project.continuousDig,true);
  assert.equal(x.api.construction(p.m)?.kind,'dig');
});
