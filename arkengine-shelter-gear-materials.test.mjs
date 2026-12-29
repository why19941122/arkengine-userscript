import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {campaignView} from './arkengine-shelter-campaign.fixture.mjs';
import {parentPreparationScene} from './arkengine-shelter-parent-preparation.fixture.mjs';
import {setupPowerInvestment} from './arkengine-shelter-power-investment.fixture.mjs';

const source=readFileSync(process.env.ARKENGINE_TEST_SOURCE||new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
function fixture(){
  const seed=parentPreparationScene();seed.view=campaignView();seed.state.families=[];
  Object.assign(seed.campaign,{surplusGear:true,training:false});
  const s=seed.view.state;s.rooms.find(r=>r.id===4).width=3;s.rooms.find(r=>r.id===6).floor=2;
  for(const [id,type,level] of [[90,'armory',3],[91,'tailor',3],[92,'workshop',1]])
    s.rooms.push({...s.rooms[0],id,type,level,floor:3,col:id===90?2:id===91?4:6});
  for(const p of s.residents){p.locked=p.id!==5;if(p.id>=5)p.roomId=4;}
  Object.assign(s.resources,{scrap:8800,parts:0});
  seed.construction.scrapReserve=100;seed.construction.partsReserve=2;
  const x=setupPowerInvestment(source,seed);x.context.shelterLevelTarget=null;x.context.shelterPopulationTarget=200;
  const m=()=>x.api.model(x.f.view),run=()=>x.api.schedule(m());
  const apply=a=>{x.f.view.state.residents.find(p=>p.id===a.id).roomId=a.room;
    vm.runInContext('recordShelterCampaign',x.context)({kind:'assign',targets:a.targets,before:{campaign:{choice:a}},result:{campaignProof:{at:m().now}}},m());};
  return {x,s:x.f.view.state,m,run,apply};
}

test('装备备料：没有工程时先派现有零件工坊，跨快照继续值班且不让制作房占人',()=>{
  const {x,s,m,run,apply}=fixture(),plan=run(),a=plan.actions.find(a=>a.role==='workshop');
  assert.ok(a);assert.equal(a.id,5);assert.equal(a.room,92);assert.ok(!plan.actions.some(a=>a.role==='craftDaily'));
  assert.equal(plan.gearMaterials.parts,26);assert.equal(plan.gearMaterials.scrap,4020);
  apply(a);const again=run();assert.ok(again.reserved.includes(5));assert.ok(!again.actions.some(a=>a.id===5));
  s.resources.scrap=.9*m().caps.scrap-10;s.rooms.find(r=>r.id===92).stored=1;
  assert.ok(run().reserved.includes(5),'供料后短暂跌破九成仓不反复撤补备料工');
  assert.equal(x.api.construction(m())?.kind==='craft',false);
});

test('装备备料：一单零件备齐立即转去六档制作，未收取整批不能当成已入库开工',()=>{
  const {x,s,m,run,apply}=fixture();const a=run().actions.find(a=>a.role==='workshop');assert.ok(a);apply(a);
  s.resources.parts=23;s.rooms.find(r=>r.id===92).stored=3;
  const waiting=run();assert.ok(waiting.actions.some(a=>a.id===5&&a.role==='workshop-release'));
  assert.ok(!waiting.actions.some(a=>a.role==='craftDaily'));assert.notEqual(x.api.construction(m())?.kind,'craft');
  s.resources.parts=26;s.rooms.find(r=>r.id===92).stored=0;
  const ready=run();assert.deepEqual([...ready.choice.targets],[5,90]);assert.equal(ready.choice.role,'craftDaily');
  assert.equal(ready.actions.filter(a=>a.id===5).length,1);apply(ready.choice);
  const craft=x.api.construction(m());assert.equal(craft.kind,'craft');assert.equal(craft.targets[1],6);
  assert.deepEqual({...craft.cost},{scrap:3920,parts:24});
});

for(const change of ['关闭','零件预算','废料预算','供料不足','低级制作房','无零件工坊','仓满','供给不足','锁定','暂停','原单'])
test(`装备备料：${change}时不新增装备备料`,()=>{
  const {x,s,run}=fixture();s.resources.parts=2;
  if(change==='关闭')x.f.campaign.surplusGear=false;
  if(change==='零件预算')x.f.construction.partsLimit=23;
  if(change==='废料预算')x.f.construction.scrapLimit=3919;
  if(change==='供料不足')s.resources.scrap=4020;
  if(change==='低级制作房')s.rooms.filter(r=>['armory','tailor'].includes(r.type)).forEach(r=>r.level=2);
  if(change==='无零件工坊')s.rooms=s.rooms.filter(r=>r.type!=='workshop');
  if(change==='仓满')s.items=Array.from({length:500},(_,i)=>({id:1000+i,slot:'weapon',name:'库存武器',damage:[1,2]}));
  if(change==='供给不足')s.resources.food=0;
  if(change==='锁定')s.residents[4].locked=true;
  if(change==='暂停')x.context.shelterStaffMode='off';
  if(change==='原单')x.context.shelterPending={kind:'assign',targets:[5,92],before:{}};
  const p=run();assert.ok(!p.actions.some(a=>a.role==='workshop'),JSON.stringify(p.actions));
  assert.ok(!p.projects.some(p=>p.type==='workshop'),'不为单件装备扩建零件工坊');
});

test('装备备料：关闭余料制作后结束备料，直接回生产且不修改旧工程用途',()=>{
  const {x,s,run,apply}=fixture(),a=run().actions.find(a=>a.role==='workshop');assert.ok(a);apply(a);
  x.f.campaign.surplusGear=false;s.resources.parts=2;
  const p=run();assert.equal(p.choice.role,'workshop-release');assert.equal(p.choice.room,4);
  assert.equal(x.context.shelterState.campaign.materials,undefined);
});

test('装备备料：工程和装备的零件目标相加，整批供料不能动任一笔本金',()=>{
  const {x,s,m}=fixture(),target=vm.runInContext('shelterGearMaterialTarget',x.context);
  const policy={...x.f.construction,budgetMode:'daily',scrapLimit:10000,partsLimit:100,partsReserve:2,spent:{scrap:0,parts:0}};
  const project={kind:'upgrade',id:4,cost:{scrap:1000,parts:15}};
  const p=target(m(),x.f.campaign,policy,project,17);
  assert.equal(p.parts,41);assert.equal(p.scrap,5020);assert.equal(p.feed,252);
  s.resources.scrap=5271;assert.equal(target(m(),x.f.campaign,policy,project,17),null);
  s.resources.scrap=5272;assert.equal(target(m(),x.f.campaign,policy,project,17).parts,41);
  policy.partsLimit=38;assert.equal(target(m(),x.f.campaign,policy,project,17),null);
  policy.partsLimit=39;assert.ok(target(m(),x.f.campaign,policy,project,17));
  policy.spent.parts=1;assert.equal(target(m(),x.f.campaign,policy,project,17),null);
});

test('装备备料：只为一单启动一名工人，达到目标后停止，不凑满工坊',()=>{
  const {s,run,apply}=fixture();s.residents[5].locked=false;
  const a=run().actions.find(a=>a.role==='workshop');assert.ok(a);apply(a);
  const p=run();assert.ok(!p.actions.some(a=>a.role==='workshop'));
  s.resources.scrap=7000;s.resources.parts=26;
  const done=run();assert.ok(done.actions.some(a=>a.id===5&&a.role==='workshop-release'));
  assert.ok(!done.actions.some(a=>a.role==='craftDaily'),'备齐后废料未到九成仓，不提前开始制作');
});

test('装备备料：有在制品或待收成品占满仓位，不再预备下一单材料',()=>{
  const {x,s,m}=fixture(),target=vm.runInContext('shelterGearMaterialTarget',x.context),model=m();
  model.itemCap=1;s.rooms.find(r=>r.id===91).craft={tier:6,doneAt:model.now+3600000};
  assert.equal(target(model,x.f.campaign,x.f.construction),null);
});

test('工程优先：完整路线累计多栋升级费用，下挖先行仍保留全部零件，完工后滚动扣减',()=>{
  const {x,s,m}=fixture(),select=vm.runInContext('shelterDevelopmentMaterialProject',x.context),
    gear=vm.runInContext('shelterGearMaterialTarget',x.context),craft=vm.runInContext('shelterDailyCraft',x.context);
  const projects=[{kind:'upgrade',type:'scrap',id:4,level:3,cost:{scrap:1440,parts:45},levelDecision:{}},
    {kind:'upgrade',type:'storage',id:6,level:3,cost:{scrap:1440,parts:45}},
    {kind:'upgrade',type:'diner',id:2,level:3,cost:{scrap:600,parts:15}}];
  const dig={kind:'dig',type:'elevator',floor:8,cost:{scrap:2206,parts:0}};
  const development={selectedProject:projects[0],next:{project:dig},routes:[{complete:true,steps:projects.map(project=>({project}))}]};
  const combined=select(development);assert.equal(combined.cost.parts,105);assert.equal(combined.cost.scrap,5686);
  Object.assign(s.rooms.find(r=>r.id===6),{width:6,floor:5,col:2});s.resources.scrap=m().caps.scrap;
  const policy={...x.f.construction,budgetMode:'stock'};
  assert.equal(gear(m(),x.f.campaign,policy,combined).parts,131);
  s.resources.parts=106;assert.equal(craft(m(),x.f.campaign,policy,{},null,m().now,combined,true),null);
  s.resources.parts=131;assert.equal(craft(m(),x.f.campaign,policy,{},null,m().now,combined,true).targets[1],6);
  const next=select({selectedProject:projects[1],next:{project:projects[1]},routes:[{complete:true,steps:projects.slice(1).map(project=>({project}))}]});
  assert.equal(next.cost.parts,45,'没有被选定的完整路线时，只保留当前已确定项目，不累加备选');
  projects[1].levelDecision={};
  const remaining=select({selectedProject:projects[1],next:{project:projects[1]},routes:[{complete:true,steps:projects.slice(1).map(project=>({project}))}]});
  assert.equal(remaining.cost.parts,60);assert.equal(gear(m(),x.f.campaign,policy,remaining).parts,86);
});

test('工程优先：多栋升级连续推进，材料只够工程时不启动装备，装备额度不足不影响建筑备料',()=>{
  const {x,s,m,run}=fixture();x.f.construction.upgrade=true;
  s.rooms.find(r=>r.id===4).level=2;s.residents[0].stats.str=10;s.residents[0].xp=7203;
  s.rooms.push({...s.rooms.find(r=>r.id===4),id:93,width:2,floor:4,col:2});s.residents[5].roomId=93;
  s.resources.parts=77;s.resources.scrap=9000;
  assert.ok(!run().actions.some(a=>['workshop','craftDaily'].includes(a.role)),'工程已备齐，不为装备先抽生产者');
  const first=x.api.construction(m());assert.equal(first.kind,'upgrade');assert.ok([4,93].includes(first.id));
  const r=s.rooms.find(r=>r.id===first.id);r.level=3;s.resources.parts-=first.cost.parts;s.resources.scrap-=first.cost.scrap;
  const second=x.api.construction(m());assert.equal(second.kind,'upgrade');assert.ok([4,93].includes(second.id));assert.notEqual(second.id,first.id);
  s.resources.parts=0;x.f.construction.partsLimit=45;
  assert.ok(run().actions.some(a=>a.role==='workshop'));
});

test('制作房升级备料：缺零件仍选择三级工程，供料跌破九成仓继续备料，实际到账后升级',()=>{
  const {x,s,m,run,apply}=fixture();x.f.construction.upgrade=true;
  s.rooms.filter(r=>['armory','tailor'].includes(r.type)).forEach(r=>r.level=2);
  const first=x.plan();assert.equal(first.development.next.project?.level,3);
  assert.ok(['armory','tailor'].includes(first.development.next.project.type));
  const id=first.development.next.project.id,worker=run().actions.find(a=>a.role==='workshop');
  assert.ok(worker);apply(worker);
  // A full first batch only satisfies the reserve; it must not end upgrade duty.
  s.resources.parts=3;s.resources.scrap=.9*m().caps.scrap-10;
  const during=run();assert.ok(!during.actions.some(a=>a.id===worker.id&&a.role==='workshop-release'));
  assert.equal(x.plan().development.next.project?.id,id);assert.notEqual(x.api.construction(m())?.kind,'craft');
  s.resources.parts=17;
  const upgrade=x.api.construction(m());assert.equal(upgrade?.kind,'upgrade');assert.equal(upgrade.id,id);assert.equal(upgrade.level,3);
});

test('制作房升级备料：四栋依次重评并升级，施工中不重复扣费，全部完成后才用余量制作',()=>{
  const {x,s,m,run}=fixture();x.f.construction.upgrade=true;
  s.rooms.filter(r=>['armory','tailor'].includes(r.type)).forEach(r=>r.level=2);
  s.rooms.push({...s.rooms.find(r=>r.id===90),id:94,floor:4,col:2},
    {...s.rooms.find(r=>r.id===91),id:95,floor:4,col:4});
  s.residents[0].stats.str=10;s.residents[0].xp=7203;
  // 一格仓上限 8,880，无法同时覆盖服装房升级、指定款、保留量和整批供料。
  Object.assign(s.rooms.find(r=>r.id===6),{width:2,floor:5,col:2});
  const upgraded=[];
  for(let i=0;i<4;i++){
    s.resources.parts=2;s.resources.scrap=m().caps.scrap;
    assert.ok(run().actions.some(a=>a.role==='workshop'));
    const planned=x.plan().development.next.project;assert.equal(planned.level,3);
    assert.ok(!upgraded.includes(planned.id));assert.notEqual(x.api.construction(m())?.kind,'craft');
    s.resources.parts=17;
    const c=x.api.construction(m());assert.equal(c?.id,planned.id);assert.equal(c.kind,'upgrade');
    const room=s.rooms.find(r=>r.id===c.id);
    s.resources.scrap-=c.cost.scrap;s.resources.parts-=c.cost.parts;room.upgradeAt=m().now+10800000;
    assert.notEqual(x.api.construction(m())?.id,c.id,'施工中的房间不能再次升级');
    x.f.view.serverTime=room.upgradeAt+1;s.lastSettledAt=x.f.view.serverTime;
    room.upgradeAt=null;room.level=3;upgraded.push(c.id);
  }
  assert.equal(new Set(upgraded).size,4);
  s.resources.scrap=m().caps.scrap;s.resources.parts=26;
  const staffing=run().actions.find(a=>a.role==='craftDaily');assert.ok(staffing);
  s.residents.find(p=>p.id===staffing.id).roomId=staffing.room;
  const craft=x.api.construction(m());assert.equal(craft.kind,'craft');assert.equal(craft.targets[1],6);
});

test('指定款：升级服装工坊还要留足指定款本金、库存底线和整批供料',()=>{
  const {x,s,m,run}=fixture();x.f.construction.upgrade=true;
  Object.assign(s.rooms.find(r=>r.id===6),{width:2,floor:5,col:2});
  s.rooms=s.rooms.filter(r=>r.id!==90);
  s.rooms.find(r=>r.id===91).level=2;
  s.resources.parts=2;
  const minimum=3600+5880+100+90;
  assert.ok(minimum<m().caps.scrap*.9);
  s.resources.scrap=minimum-1;
  assert.ok(!run().actions.some(a=>a.role==='workshop'));
  assert.equal(x.plan().development.next?.project,undefined);
  s.resources.scrap=minimum;
  assert.ok(run().actions.some(a=>a.role==='workshop'));
  assert.equal(x.plan().development.next.project.id,91);
  assert.notEqual(x.api.construction(m())?.kind,'craft');
});

test('制作房升级备料：六格房按90零件计算整批供料，本金不足一单位不能启动',()=>{
  const {x,s,m,run}=fixture();x.f.construction.upgrade=true;
  s.rooms=s.rooms.filter(r=>r.id!==91);
  Object.assign(s.rooms.find(r=>r.id===90),{level:2,width:6,floor:4,col:2});
  Object.assign(s.rooms.find(r=>r.id===6),{width:6,floor:5,col:2,level:3});
  s.residents[0].stats.str=10;s.residents[0].xp=7203;s.resources.parts=2;
  // 21,600 upgrade + 100 reserve + 3,920 gear principal + 540 whole-batch feed.
  s.resources.scrap=26159;assert.ok(s.resources.scrap<m().caps.scrap);
  assert.ok(!run().actions.some(a=>a.role==='workshop'));
  s.resources.scrap=26160;
  const p=x.plan();assert.equal(p.development.next.project?.cost.parts,90);
  assert.ok(p.campaign.actions.some(a=>a.role==='workshop'));
  assert.notEqual(x.api.construction(m())?.kind,'craft');
});

test('制作房升级备料：中途关闭升级即释放备料工，恢复原生产而非停在空制作房',()=>{
  const {x,s,run,apply}=fixture();x.f.construction.upgrade=true;
  s.rooms.filter(r=>['armory','tailor'].includes(r.type)).forEach(r=>r.level=2);
  const worker=run().actions.find(a=>a.role==='workshop');assert.ok(worker);apply(worker);
  s.resources.parts=2;x.f.construction.upgrade=false;
  const release=run().actions.find(a=>a.id===worker.id);assert.equal(release.role,'workshop-release');assert.equal(release.room,4);
});

function blockedCollectionFixture(upgrade=false){
  const f=fixture(),{x,s,m}=f;
  Object.assign(x.f.construction,{build:true,upgrade:true,budgetMode:'stock'});
  Object.assign(s.rooms.find(r=>r.id===92),{level:3,stored:100.8});
  if(upgrade)s.rooms.filter(r=>['armory','tailor'].includes(r.type)).forEach(r=>r.level=2);
  const cap=m().caps.parts;x.f.construction.partsReserve=cap-30;
  s.resources.parts=cap-29;s.resources.scrap=8200;
  return f;
}

for(const upgrade of [false,true])test(`整批入库：${upgrade?'制作房升级':'六档装备'}缺件且待领整批放不下时先扩仓，保留主工程目标`,()=>{
  const {x,s,m,run}=blockedCollectionFixture(upgrade),p=x.plan();
  assert.ok(s.resources.parts<m().caps.parts,'仓库本身尚未满');
  assert.equal(p.development.next.project?.type,'storage','材料已生产但无法收取，必须处理实际入库瓶颈');
  assert.ok(p.development.next.project.storageDemand.required.parts>=435.8);
  assert.ok(!run().actions.some(a=>['workshop','craftDaily'].includes(a.role)),'等待已有材料入库时不额外占生产人手');
  const c=x.api.construction(m());assert.equal(c?.type,'storage');assert.equal(c.kind,'build');
  if(upgrade)assert.ok(['armory','tailor'].includes(p.development.collectionProject?.type));
});

test('整批入库：已开工的仓容足够就等待，实际完工收取后再制作，不重复扩仓',()=>{
  const {x,s,m,run}=blockedCollectionFixture();
  const pending={...s.rooms.find(r=>r.id===6),id:94,floor:4,col:2,width:2,level:1,builtAt:m().now+600000};
  s.rooms.push(pending);
  assert.equal(m().caps.parts,364,'尚未建成的仓库不冒充可用仓容');
  assert.notEqual(x.api.construction(m())?.type,'storage');
  assert.ok(!run().actions.some(a=>['workshop','craftDaily'].includes(a.role)));
  x.f.view.serverTime=pending.builtAt+1;s.lastSettledAt=x.f.view.serverTime;
  assert.equal(m().caps.parts,484);
  s.resources.parts+=100.8;s.rooms.find(r=>r.id===92).stored=0;
  s.resources.scrap=.91*m().caps.scrap;
  const worker=run().actions.find(a=>a.role==='craftDaily');assert.ok(worker);
  s.residents.find(p=>p.id===worker.id).roomId=worker.room;
  assert.equal(x.api.construction(m())?.kind,'craft');
});

test('整批入库：有可执行工程时先消费材料推进工程，不为下一件装备提前扩仓',()=>{
  const {x,s,m}=blockedCollectionFixture();
  s.rooms.push({...s.rooms.find(r=>r.id===6),id:94,floor:4,col:2,level:1});
  s.rooms.find(r=>r.id===4).level=2;s.resources.parts=380;s.resources.scrap=.91*m().caps.scrap;
  const c=x.api.construction(m());assert.equal(c?.kind,'upgrade');assert.equal(c.id,4);
});

for(const reason of ['无需求','可领取','机器人','已备齐','关闭建设','预算不足','本金不足','未知原单','已有两项施工'])
test(`整批入库：${reason}不为堵住的存量扩仓`,()=>{
  const {x,s,m}=blockedCollectionFixture();
  if(reason==='无需求'){x.f.campaign.surplusGear=false;x.f.construction.partsReserve=0;}
  if(reason==='可领取')s.rooms.find(r=>r.id===92).stored=25.2;
  if(reason==='机器人')s.handies=[{floor:3}];
  if(reason==='已备齐')s.resources.parts=358;
  if(reason==='关闭建设')Object.assign(x.f.construction,{build:false,upgrade:false});
  if(reason==='预算不足')Object.assign(x.f.construction,{budgetMode:'daily',scrapLimit:4000});
  if(reason==='本金不足')s.resources.scrap=4020;
  if(reason==='未知原单')x.context.shelterPending={kind:'build',targets:['storage',4,2],before:{}};
  if(reason==='已有两项施工')for(const id of [4,5])s.rooms.find(r=>r.id===id).upgradeAt=m().now+3600000;
  assert.notEqual(x.api.construction(m())?.type,'storage');
});

for(const reason of ['关闭升级','关闭装备','本金不足','预算不足','无工坊','仓满','供给不足','无可用居民','原单'])
test(`制作房升级备料：${reason}不新增升级备料`,()=>{
  const {x,s,run}=fixture();x.f.construction.upgrade=true;s.resources.parts=2;
  s.rooms.filter(r=>['armory','tailor'].includes(r.type)).forEach(r=>r.level=2);
  if(reason==='关闭升级')x.f.construction.upgrade=false;
  if(reason==='关闭装备')x.f.campaign.surplusGear=false;
  if(reason==='本金不足')s.resources.scrap=3700;
  if(reason==='预算不足')x.f.construction.partsLimit=14;
  if(reason==='无工坊')s.rooms=s.rooms.filter(r=>r.type!=='workshop');
  if(reason==='仓满')s.items=Array.from({length:500},(_,i)=>({id:1000+i,slot:'weapon',name:'库存武器',damage:[1,2]}));
  if(reason==='供给不足')s.resources.food=0;
  if(reason==='无可用居民')s.residents[4].locked=true;
  if(reason==='原单')x.context.shelterPending={kind:'assign',targets:[5,92],before:{}};
  assert.ok(!run().actions.some(a=>a.role==='workshop'));
});
