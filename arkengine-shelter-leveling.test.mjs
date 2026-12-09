import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {campaignView,fourExplorerView,fullRosterAllocationView} from './arkengine-shelter-campaign.fixture.mjs';

const source=readFileSync(new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
const declarations=['shelterRooms','shelterBuildRules','campaignDefaults'].map(n=>source.match(new RegExp(`const ${n}\\s*=[^;]*;`))[0]).join('\n');
const code=source.slice(source.indexOf('  function shelterWorkerRate('),source.indexOf('  function readShelter('));
const request=source.slice(source.indexOf('  function shelterRequestAction('),source.indexOf('  function shelterSubmit('));
const staff=source.slice(source.indexOf('  const staffRoomTypes ='),source.indexOf('  function shelterExploreStep('));
const api=vm.runInNewContext(`${declarations}\n${code}\n${request}\n${staff}\n({model:shelterModel,plan:shelterCampaignPlan,defaults:campaignDefaults,consolidate:shelterProductionLeveling,
  growth:shelterExploreGrowth,rank:shelterRankExplorers,xp:shelterDismissalXpChoice,retirement:shelterRetirementAdvice,
  donors:shelterDevelopmentDonors,development:shelterDevelopmentPlan,needs:shelterGrowthNeeds,without:shelterProductionWithout,
  action:shelterRequestAction,proof:shelterCampaignProof,confirmed:shelterCampaignConfirmed,valid:validCampaignPending,record:validCampaignRecord})`,{
  objectState:x=>x!==null&&typeof x==='object'&&!Array.isArray(x),
  shelterResources:{power:'电力',food:'食物',water:'净水',scrap:'废料',parts:'零件',stimpak:'治疗针'}});

test('练级效率：短长途都计返程，满级不虚记经验，跨活动边界逐事件计算',()=>{
  const v=campaignView(),p=v.state.residents[4];p.stats.int=10;p.xp=0;
  const short={hours:2,cycleHours:3,tier:5},long={hours:24,cycleHours:36,tier:5};
  assert.equal(api.growth(api.model(v),p,short,80).rate,18);
  assert.equal(api.growth(api.model(v),p,long,80).rate,18);
  v.env.events=[{kind:'xp',percent:150,startsAt:v.serverTime,endsAt:v.serverTime+3600000}];
  assert.equal(api.growth(api.model(v),p,short,80).xp,63);
  p.xp=7203;assert.equal(api.growth(api.model(v),p,short,80).xp,0);
});

test('练级排序：相近战力选未满级并轮换，高智力弱者不能挤走强者',()=>{
  const v=campaignView(),people=v.state.residents.slice(3);people.forEach(p=>{p.xp=2523;p.stats.int=10;});
  people[0].xp=7203;
  const combat=p=>({4:100,5:95,6:92}[p.id]),trip={hours:2,cycleHours:3,tier:5};
  let rows=api.rank(api.model(v),people,trip,combat,{},true);
  assert.equal(rows[0].p.id,5);assert.equal(rows[0].leveling,true);
  rows=api.rank(api.model(v),people,trip,combat,{levelingVisits:[{id:5,at:v.serverTime-1000,count:1}]},true);
  assert.equal(rows[0].p.id,6);
  assert.equal(api.rank(api.model(v),people,trip,combat,{},false)[0].p.id,4);
  assert.equal(api.rank(api.model(v),people,trip,p=>p.id===4?100:20,{},true)[0].p.id,4);
});

test('经验池：排除锁定/未成年/满级/预约，原生整池分配，上限截断，不花废料',()=>{
  const v=campaignView();v.state.dismissalXp=600;
  const before=JSON.stringify(v),c=api.xp(api.model(v),[],[5]);
  assert.equal(c.id,5);assert.equal(c.amount,600);assert.equal(c.kind,'dismissal-xp');assert.equal(JSON.stringify(v),before);
  v.state.residents[4].xp=7190;const near=api.xp(api.model(v),[],[5]);assert.equal(near.amount,13);
  v.state.residents[4].locked=true;assert.notEqual(api.xp(api.model(v),[],[5])?.id,5);
  assert.equal(api.xp(api.model(v),v.state.residents.map(p=>p.id)),null);
  v.state.dismissalXp=0;assert.equal(api.xp(api.model(v)),null);
});

test('经验分配回执：必须原请求、同账号、经验增加及池扣减同时吻合',()=>{
  const v=campaignView();v.state.dismissalXp=600;const c=api.xp(api.model(v),[],[5]);
  const p={id:'xp-op',kind:c.kind,targets:c.targets,vaultNo:77,campaignKey:'native-xp-key',before:{serverTime:v.serverTime,campaign:{choice:c,ids:[],hp:142}}};
  assert.equal(api.valid(p),true);
  const request={idempotencyKey:p.campaignKey,action:api.action(p.kind,p.targets)};
  assert.equal(api.proof(p,200,request,{view:v}),null);
  v.state.residents[4].xp+=600;assert.equal(api.proof(p,200,request,{view:v}),null);
  v.state.dismissalXp=0;const proof=api.proof(p,200,request,{view:v});assert.ok(proof);
  assert.equal(api.proof(p,200,{...request,action:{...request.action,amount:599}},{view:v}),null);
  assert.equal(api.proof(p,500,request,{view:v}),null);
  assert.equal(api.proof(p,200,request,{view:{...v,vaultNo:78}}),null);
  assert.equal(api.confirmed({...p,result:{campaignProof:proof}},api.model(v)),true);
});

function transferScene(){
  const v=campaignView(),s=v.state;
  s.residents[4].roomId=2;s.residents[5].roomId=4;
  const c={enabled:true,laborInvestmentEnabled:true,reserved:[],parentResidents:[],departureResidents:[],projects:[],
    constructionPolicy:{build:true,upgrade:true,dig:false,scrapLimit:10000,partsLimit:100,scrapReserve:0,partsReserve:0,spent:{scrap:0,parts:0}}};
  return {v,s,c};
}
test('200人发展机制：没有闲人仍能把过剩供给工人纳入新回收站，施工前不搬人',()=>{
  const {v,s,c}=transferScene(),m=api.model(v),before=JSON.stringify(v);
  assert.ok(s.residents.every(p=>p.roomId!==null));
  const plan=api.development(m,14,c),project=plan.candidates.find(p=>p.kind==='build'&&p.type==='scrap');
  assert.ok(project,plan.notes.join('\n'));assert.ok(project.workforce.some(p=>p.transfer));
  assert.ok(project.workforce.every(p=>p.id!==1&&p.id!==3));
  assert.equal(JSON.stringify(v),before);
});
test('扩建人手：联合离岗而非逐人重复用余量，已预约/锁定/在建不会重复留人',()=>{
  const {v,s,c}=transferScene();let m=api.model(v),d=api.needs(m).demand;
  const people=api.donors(m,c,d,'scrap');assert.equal(people.length,1);
  const after=api.without(m,people.map(p=>p.id));assert.ok(after.food>=d.food*1.2);
  c.reserved=[2,5];assert.equal(api.donors(m,c,d,'scrap').length,0);
  c.reserved=[];s.residents.filter(p=>p.roomId===2).forEach(p=>p.locked=true);assert.equal(api.donors(api.model(v),c,d,'scrap').length,0);
  s.residents.forEach(p=>p.locked=false);s.rooms.push({...s.rooms[3],id:90,builtAt:v.serverTime+600000});
  assert.equal(api.donors(api.model(v),c,d,'scrap').length,0);
});
test('优化关闭不消费经验；发展探险带练级证据，退休只作建议',()=>{
  const v=fourExplorerView();v.state.dismissalXp=600;
  const cfg={...api.defaults,development:true,explore:true,optimize:true};
  const plan=api.plan(api.model(v),cfg,{},14);
  assert.ok(plan.actions.some(a=>a.kind==='dismissal-xp'));
  assert.ok(plan.actions.some(a=>a.kind==='explore-start'&&a.growth));
  assert.ok(!api.plan(api.model(v),{...cfg,optimize:false},{},14).actions.some(a=>a.kind==='dismissal-xp'));
  assert.ok(!plan.actions.some(a=>['retire','dismiss','buy_perk'].includes(a.kind)));
  assert.equal(api.record({roles:[],trips:[],attempts:[],heals:[],trainingRest:[],levelingVisits:[{id:5,at:v.serverTime,count:1}]}),true);
});

test('生产练级：集中同级同类半空房保持产量；满级、满仓、返回席位不虚增经验',()=>{
  const v=campaignView(),s=v.state;
  s.rooms.push({...s.rooms[3],id:90,floor:3,col:2});s.residents[4].roomId=90;
  let m=api.model(v),c=api.consolidate(m,[s.residents[4]]);assert.ok(c);assert.equal(c.room,4);
  const production=m.production.scrap;s.residents[4].roomId=c.room;
  assert.equal(api.model(v).production.scrap,production);
  assert.equal(api.consolidate(api.model(v),[s.residents[4]]),null,'不会反向反复调岗');
  s.residents[4].roomId=90;m=api.model(v);m.trainingDestinations=[{id:6,room:4}];
  assert.equal(api.consolidate(m,[s.residents[4]]),null);
  s.resources.scrap=api.model(v).caps.scrap;assert.equal(api.consolidate(api.model(v),[s.residents[4]]),null);
  s.resources.scrap=0;s.residents[3].xp=7203;s.residents[4].xp=7203;
  assert.equal(api.consolidate(api.model(v),[s.residents[4]]),null);
});

test('真实200人规模：供给有余可腾出人手，退休评估保护父母/锁定者且传承满级停止建议',()=>{
  const v=fullRosterAllocationView(200),s=v.state;
  for(const p of s.residents){p.xp=2523;p.stats={str:10,per:10,end:10,cha:10,int:10,agi:10,lck:10};p.hp=303;}
  s.legacy.points=0;const m=api.model(v),before=JSON.stringify(v);
  assert.equal(m.populationCap,200);assert.equal(s.residents.length,200);
  const donors=api.donors(m,{laborInvestmentEnabled:true},api.needs(m).demand,'scrap');assert.equal(donors.length,2);
  const advice=api.retirement(m,[1,2,3]);assert.ok(advice);assert.ok(advice.candidates.length);
  assert.ok(advice.candidates.every(p=>p.id>3&&p.points===2));assert.equal(advice.automatic,false);
  assert.equal(JSON.stringify(v),before);
  s.residents.forEach(p=>p.locked=true);assert.equal(api.retirement(api.model(v)).candidates.length,0);
  s.legacy.perks.production=10;assert.equal(api.retirement(api.model(v)),null);
});
