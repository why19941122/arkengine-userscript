import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {fullShift,greenhouseFloor,gearPartsView,towerUpgradeView,warmReactorView,hotSmelterView,mixedRushView,worldRushView as shelter,worldGrowthView,worldLevelStorageView,worldSurplusView,worldProductionFloorView,worldRefitView,worldLayoutView,syncWorldLevel} from './arkengine-shelter-campaign.fixture.mjs';
import {applyLayoutFixture} from './arkengine-shelter.fixture.mjs';
import {partialShift,supplyRowsView} from './arkengine-shelter-campaign.fixture.mjs';

const source=readFileSync(new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
const tables=['objectState','shelterResources','shelterRooms','shelterBuildRules','campaignDefaults'].map(key=>source.match(new RegExp('const '+key+'\\s*=[^;]*;'))[0]);
const logic=source.slice(source.indexOf('  function shelterWorkerRate('),source.indexOf('  function readShelter('));
const api=vm.compileFunction(tables.join('\n')+'\n'+logic+`
return {home:shelterHomeGear,outfit:shelterOutfitPlan,six:shelterSixReport,trial:shelterWorldTrial,stock:shelterSixStock,craft:shelterSixCraft,equip:shelterSixEquip,fits:shelterRewardFitsStock,model:shelterModel,develop:shelterWorldDevelopment,works:shelterPlannedWorks,rank:shelterRankExplorers,receipt:shelterRushReceipt,
  timing:shelterWorkshopTiming,sample:shelterWorkshopSample,
  sleep:shelterSleepChoice,proof:shelterSleepEvidence,report:shelterFloorReport,personal:shelterIndividualReport,facilities:shelterFacilityReport,
  baseline:shelterResidentProgress,summary:shelterLevelReport,jobs:shelterJobReport,health:shelterHealthReport,move:shelterOrganizeSteps,
  plan:shelterWorldPlan,site:shelterBestSite,worldSite:shelterWorldSite,net:shelterNetScrap,parse:shelterProtectedFloors,worker:shelterWorldWorker,level:shelterLevelProgress,
  refitBenefit:shelterRefitBenefit,layoutAfter:shelterLayoutAfter,layoutMatches:shelterLayoutMatches,
  floorText:shelterProtectedFloorText,life:shelterLifePlan,rush:shelterRushProjects,cost:shelterBuildCost,allow:shelterConstructionAllowance,explore:shelterWorldExplorePlan};
`)();
const config={worldGrowth:true,worldStaff:false,worldLife:true,optimize:true,levelAll:true,worldClaims:true,
  build:true,upgrade:true,dig:true,growthMode:'rush',budgetMode:'stock',scrapLimit:0,partsLimit:0,scrapReserve:100,partsReserve:0};

const decide=(view,cfg=config,record={})=>api.develop(api.model(syncWorldLevel(view)),cfg,record,'auto','production');
const rich={...config,growthMode:'balanced',worldStaff:true};
test('1.20.54 极寒有周任务缺电时逐人补发电岗，每次重算，关闭、周限、冷却和低库存不放行',()=>{
  const v=worldSurplusView(),s=v.state;
  s.rooms=s.rooms.filter(r=>![6051,6052,6053,6054].includes(r.id));
  s.digging={floor:73,doneAt:v.serverTime+8*3600000};
  const workers=s.residents.filter(p=>s.rooms.some(r=>r.type==='power'&&r.id===p.roomId));
  for(const p of workers.slice(-21))Object.assign(p,{roomId:null,locked:true});
  Object.assign(s.resources,{scrap:142914.81,parts:11498.7,power:82958});
  v.env.disaster={type:'deep_freeze',prepEndsAt:v.serverTime-42000000,peakEndsAt:v.serverTime+130800000};
  const cfg={...rich,growthMode:'rush',quests:true,peakProduction:true};
  cfg.attempts=2;
  const week=v.env.week,quest=v.env.quests[0].id;
  const powerMove=plan=>plan.choice?.kind==='assign'&&s.rooms.some(r=>r.id===plan.choice.room&&r.type==='power');
  for(const key of ['quests','worldStaff','worldLife','peakProduction','optimize','worldClaims'])
    assert.ok(!powerMove(decide(v,{...cfg,[key]:false})),key);
  s.weekly.completed=[quest];assert.ok(!powerMove(decide(v,cfg)));s.weekly.completed=[];
  const attempt={week,quest,at:v.serverTime-30000};
  assert.ok(!powerMove(decide(v,cfg,{campaign:{attempts:[attempt]}})));
  const old={...attempt,at:v.serverTime-86400000};
  assert.ok(!powerMove(decide(v,cfg,{campaign:{attempts:[old,old]}})));
  s.resources.power=200;assert.ok(!powerMove(decide(v,cfg)));s.resources.power=82958;
  let moves=0;
  for(;;){
    const m=api.model(syncWorldLevel(v)),plan=decide(v,cfg);
    if(m.production.power>=1.2*m.demand.power){assert.ok(!powerMove(plan));break;}
    assert.ok(powerMove(plan),plan.reason);
    const worker=s.residents.find(p=>p.id===plan.choice.id);
    assert.ok(!worker.locked&&!worker.away&&worker.roomId===plan.choice.from);
    assert.ok(plan.freezeReserve>0);
    worker.roomId=plan.choice.room;
    assert.ok(++moves<=21);
  }
  assert.ok(moves>1);
});

function addWorldFacility(view,type,floor,changes={}){
  const room={...view.state.rooms.find(r=>r.id===2004),id:8100+floor,type,col:2,floor,...changes};
  view.state.rooms.push(room);
  return room;
}
const productive={...rich,dig:false,upgrade:false};
const armament={...productive,crafting:true,surplusGear:true};
function armamentView(type='armory'){
  const v=worldLayoutView(),s=v.state;
  Object.assign(s.rooms.find(r=>r.id===8132),{type,stored:0});
  v.env.unlockedTechs.push('tech_mod_bench');
  s.resources.parts=500;
  return syncWorldLevel(v);
}
function outfitScene(...ids){
  const v=worldGrowthView(),s=v.state;
  for(const p of s.residents)p.locked=!ids.includes(p.id);
  const m=api.model(v),pick=(blocked=[],ledger=[])=>api.equip(m,new Set(),blocked,{ledger});
  return {v,s,m,pick,person:id=>s.residents.find(p=>p.id===id)};
}
const workwear=(id,str=7)=>({id,slot:'outfit',tier:6,name:'星核工装',bonus:{str,end:3}});
test('岗位留衣：外出期间留最强同款，余量可跨岗，返岗或改岗马上重算',()=>{
  const {s,m,pick,person}=outfitScene(4,5),worker=person(5);
  worker.away={kind:'explore'};
  s.items.push(workwear(991));
  assert.equal(pick(),null);
  s.items.push(workwear(990,6));
  assert.deepEqual([...pick().targets],[4,990]);
  assert.equal(pick([991]),null,'最强件被隔离时应保留下一件');
  worker.away=null;
  assert.deepEqual([...pick().targets],[5,991]);
  assert.deepEqual([...pick([991]).targets],[5,990]);
  worker.away={kind:'explore'};worker.roomId=3;
  assert.equal(api.outfit(m).demand.str,0);
  assert.equal(pick().id,4);
});
test('岗位留衣：已穿六档、锁定、死亡、未成年均不占同款，低档仍按需求留衣',()=>{
  const {s,m,person,pick}=outfitScene(4,5),worker=person(5);
  s.items.push(workwear(990),{...workwear(991),tier:5},{...workwear(992),locked:true});
  worker.away={kind:'explore'};worker.outfitId=991;
  assert.equal(pick(),null);
  assert.equal(api.outfit(m).idle.str,1);
  s.items.find(i=>i.id===991).tier=6;
  for(const change of [{locked:true},{deadAt:m.now-1},{adultAt:m.now+1},{outfitId:991}]){
    Object.assign(worker,{locked:false,deadAt:null,adultAt:0,outfitId:null},change);
    assert.equal(api.outfit(m).demand.str,0);
    assert.deepEqual([...pick().targets],[4,990]);
  }
});
test('岗位留衣：账本仅认同所同房同完工时间，页面款式优先，订单取消即解除等待',()=>{
  const {s,v,m,pick}=outfitScene(3);
  s.items.push({id:991,slot:'outfit',tier:6,name:'星核轻行服',bonus:{agi:7,per:3}});
  const room=addWorldFacility(v,'tailor',33,{craft:{tier:6,doneAt:m.now+60000}});
  const outfit={vault:v.vaultNo,room:room.id,doneAt:room.craft.doneAt,stat:'per'};
  assert.equal(pick([], [{outfit}]),null);
  for(const change of [{vault:8},{room:4},{doneAt:outfit.doneAt-1}]){
    assert.deepEqual([...pick([],[{outfit:{...outfit,...change}}]).targets],[3,991]);
  }
  room.craft.outfitStat='str';
  assert.equal(pick([],[{outfit}]).id,3);
  room.craft.outfitStat='per';
  assert.equal(pick(),null);
  room.craft=null;
  assert.equal(pick([],[{outfit}]).id,3);
});
test('岗位留衣：两人只等一件斗篷时仍补另一人，等候期间照常发武器',()=>{
  const {s,v,m,pick,person}=outfitScene(3,7);
  addWorldFacility(v,'tailor',33,{craft:{tier:6,outfitStat:'per',doneAt:m.now+60000}});
  s.items.push(...[911,912].map(id=>({id,slot:'outfit',tier:6,name:'星核轻行服',bonus:{agi:7,per:3}})));
  const plan=api.outfit(m);
  assert.deepEqual([plan.demand.per,plan.crafting.per,plan.need.per],[2,1,1]);
  const first=pick();assert.equal(first.item,911);
  person(first.id).outfitId=first.item;
  assert.equal(pick(),null);
  s.items.push({id:913,slot:'weapon',tier:6,damage:[10,20]});
  assert.equal(pick().item,913);
});
test('岗位留衣：同款竞争时优先产量不足消耗 1.2 倍的岗位，到线后恢复按收益分配',()=>{
  const {s,m,person,pick}=outfitScene(1,5);
  person(1).outfitId=null;
  person(5).stats.str=10;
  s.items.push(workwear(990));
  m.demand.power=100;m.production.power=119;
  assert.equal(pick().id,5);
  m.production.power=120;
  assert.equal(pick().id,1);
});
test('岗位留衣：在家工坊增产配装也不会占用其他岗位的指定款',()=>{
  const {s,v,m,person}=outfitScene(3,5);
  person(3).away={kind:'explore'};
  person(3).roomId=addWorldFacility(v,'sorter',32).id;
  person(5).roomId=addWorldFacility(v,'tailor',33).id;
  const held=new Set(s.residents.filter(p=>p.locked).map(p=>p.id));
  s.items.push({id:993,slot:'outfit',tier:6,name:'星核幸运夹克',bonus:{lck:7,cha:2}});
  assert.equal(api.home(m,held),null);
  person(3).roomId=null;
  assert.deepEqual([...api.home(m,held).targets],[5,993]);
});
test('岗位留衣：普通工坊配装不把演出服发给锁定居民或已有六档的同岗居民',()=>{
  const {s,v,m,person}=outfitScene(3,5);
  const present=person(5),out=person(3);
  present.roomId=out.roomId=addWorldFacility(v,'tailor',33).id;
  out.away={kind:'explore'};
  s.items.push({id:995,slot:'outfit',tier:6,name:'星核演出服',bonus:{cha:7,lck:3}},
    {id:996,slot:'outfit',tier:6,name:'星核演出服',bonus:{cha:6,lck:2}});
  const regular={...m,worldPreview:false};
  present.locked=true;
  assert.equal(api.home(regular),null);
  present.locked=false;present.outfitId=996;
  assert.equal(api.home(regular),null);
  present.outfitId=null;
  assert.deepEqual([...api.home(regular).targets],[5,995]);
});
test('指定款：七种主属性按岗位分配，无固定岗最后补幸运，已穿六档不追换',()=>{
  const v=worldGrowthView(),s=v.state,p=s.residents[0],room=s.rooms.find(r=>r.id===p.roomId);
  const m={state:s,view:v,now:v.serverTime};
  for(const other of s.residents.slice(1))other.locked=true;
  for(const [type,stat,name] of [
    ['power','str','工装'],['armory','str','工装'],['smelter','str','工装'],
    ['water','per','侦察斗篷'],['hydroponics','per','侦察斗篷'],['fusion_reactor','int','白大褂'],
    ['medbay','int','白大褂'],['tailor','cha','演出服'],['scrap','end','护甲'],['door','end','护甲'],
    ['sorter','lck','幸运夹克'],['diner','agi','轻行服'],['drone_bay','agi','轻行服']
  ]){
    room.type=type;
    const plan=api.outfit(m);
    assert.deepEqual([plan.stat,plan.name,plan.missing],[stat,name,1],type);
  }
  p.roomId=null;
  assert.deepEqual([api.outfit(m).stat,api.outfit(m).missing],['lck',0]);
  p.roomId=room.id;
  s.items.push({id:90,slot:'outfit',tier:6,bonus:{str:7}});p.outfitId=90;
  assert.equal(api.outfit(m).missing,0);
});
test('指定款：闲置同款和在制逐件抵扣，已穿、锁定、低档、他所与前单均不能重复抵扣',()=>{
  const v=worldGrowthView(),s=v.state,m={state:s,view:v,now:v.serverTime};
  const power=s.rooms.find(r=>r.type==='power'),water=s.rooms.find(r=>r.type==='water');
  for(const [i,p] of s.residents.entries()){
    p.roomId=i<5?power.id:water.id;p.locked=i>=7;
  }
  s.items.push({id:90,slot:'outfit',tier:6,bonus:{str:7,end:2}},{id:91,slot:'outfit',name:'星核工装',tier:6},
    {id:92,slot:'outfit',tier:6,bonus:{str:7},locked:true},{id:93,slot:'outfit',tier:5,bonus:{str:7}},
    {id:94,slot:'outfit',tier:6,name:'星核侦察斗篷',bonus:{per:7}});
  s.residents[0].outfitId=94;
  const room=addWorldFacility(v,'tailor',33,{craft:{tier:6,doneAt:m.now+1000}});
  const order={vault:v.vaultNo,room:room.id,doneAt:room.craft.doneAt,stat:'str'};
  for(const change of [{vault:999},{room:998},{doneAt:order.doneAt+1}])
    assert.equal(api.outfit(m,[{outfit:{...order,...change}}]).stat,'str');
  const next=api.outfit(m,[{outfit:order}]);
  assert.deepEqual([next.stat,next.need.str,next.need.per],['per',1,2]);
  room.craft.outfitStat='per';
  assert.equal(api.outfit(m,[{outfit:order}]).stat,'str','服务器返回的在制款式优先');
  assert.deepEqual({...api.six(m).remainingCost},{scrap:200*3920+196*5880,parts:200*24+196*38});
});
test('指定款：工装优先给力量岗，低档升级也优先于给其他岗位穿副属性',()=>{
  const v=worldGrowthView(),s=v.state,m=api.model(v);
  const p=s.residents.find(p=>s.rooms.find(r=>r.id===p.roomId)?.type==='power');
  const other=s.residents.find(p=>s.rooms.find(r=>r.id===p.roomId)?.type==='scrap');
  const held=new Set(s.residents.filter(r=>r!==p&&r!==other).map(r=>r.id));
  s.items.push({id:900,slot:'outfit',name:'工装',tier:6,bonus:{str:7,end:2}},
    {id:901,slot:'outfit',name:'旧衣',tier:3,bonus:{str:2}});
  p.outfitId=901;
  assert.deepEqual([...api.equip(m,held,[]).targets],[p.id,900]);
});
test('指定款：两间服装工坊的备料独立按 76 零件计算，日额少一件时只供一单',()=>{
  const v=gearPartsView(),s=v.state;
  s.rooms.find(r=>r.id===8131).type='tailor';
  // 保留在制武器工坊，排除“补建缺失工坊”对两间服装工坊备料的干扰。
  addWorldFacility(v,'armory',34,{level:3,craft:{tier:6,doneAt:v.serverTime+10000}});
  assert.match(decide(v,armament).reason,/76 零件/);
  assert.match(decide(v,{...armament,budgetMode:'daily',scrapLimit:30000,partsLimit:75}).reason,/38 零件/);
});
test('全员六档：200人按部位盘点，外出和未成年有份，死者持有的装备不作闲置',()=>{
  const v=armamentView(),s=v.state;
  s.residents[2].weaponId=90;s.residents[3].outfitId=91;s.residents[3].deadAt=1;
  s.residents[4].adultAt=v.serverTime+100000;s.residents[5].away='explore';
  s.items.push({id:90,tier:6,slot:'weapon'},{id:91,tier:6,slot:'outfit'},{id:92,tier:6,slot:'outfit'},{id:93,tier:5,slot:'weapon'});
  s.rooms.find(r=>r.id===8132).craft={tier:6,doneAt:v.serverTime+60000};
  const stock=api.stock({state:s});
  assert.equal(stock.population,199);
  assert.deepEqual({...stock.weapon},{type:'armory',need:197,worn:1,idle:0,crafting:1});
  assert.deepEqual({...stock.outfit},{type:'tailor',need:198,worn:0,idle:1,crafting:0});
  s.residents[6].weaponId=90;assert.equal(api.stock({state:s}),null);
});
test('全员六档：缺口、工程本金、零件、在制仓位和保护房间逐单核对',()=>{
  const v=armamentView(),s=v.state,b={scrap:4020,parts:24},project={cost:{scrap:100,parts:0}};
  const tailor=addWorldFacility(v,'tailor',33,{level:3});
  s.residents.at(-1).roomId=tailor.id;
  const m=api.model(syncWorldLevel(v));
  assert.equal(api.craft(m,b,project).id,8132);
  assert.equal(api.craft(m,{...b,scrap:4019},project),null);
  assert.equal(api.craft(m,{...b,parts:23},project),null);
  assert.equal(api.craft(m,b,project,0,[8132]),null);
  const enough={scrap:5980,parts:38};
  for(const key of ['scrap','parts'])assert.equal(api.craft(m,{...enough,[key]:enough[key]-1},project,0,[8132]),null);
  const choice=api.craft(m,enough,project,0,[8132]);
  assert.equal(choice.id,tailor.id);
  assert.equal(choice.targets.length,3);
  assert.deepEqual({...choice.cost},{scrap:5880,parts:38});
  s.rooms.find(r=>r.id===8132).craft={tier:6,doneAt:m.now+5000};
  assert.equal(api.craft({...m,itemCap:2},enough,project,1),null);
  for(let i=0;i<200;i++)s.items.push({id:30000+i,slot:'outfit',tier:6,bonus:{str:1}});
  assert.equal(api.craft({...m,itemCap:500},enough,project),null);
});
for(const type of ['armory','tailor'])test('全员六档：'+type+'六格三级增为五格配改装台和一个独立三级工坊，人员不丢',()=>{
  const v=armamentView(type),s=v.state;
  const step=decide(v,armament);
  assert.equal(step.choice?.action,'split_room',JSON.stringify(step.choice));
  assert.equal(step.choice.layout.target,'mod_bench');
  const dest=step.choice.layout.dest;
  let record=layoutReceipt(v,step.choice),next=decide(v,armament,record).choice;
  assert.equal(next.action,'move_room');
  for(let i=0;i<8&&next.kind==='layout';i++){
    assert.equal(api.allow(next,api.model(v),armament,record,null,0),'');
    record=layoutReceipt(v,next);next=decide(v,armament,record).choice;
  }
  assert.deepEqual([next.kind,next.type,next.floor,next.col],['build','mod_bench',32,7]);
  assert.equal(api.allow(next,api.model(v),armament,record,null,0),'');
  const rooms=s.rooms.filter(r=>r.type===type);
  assert.deepEqual(rooms.map(r=>[r.level,r.width,r.floor]).sort((a,b)=>b[1]-a[1]),[[3,5,32],[3,1,dest]]);
  assert.equal(s.residents.filter(p=>rooms.some(r=>r.id===p.roomId)).length,12);
  assert.ok(rooms.every(r=>s.residents.some(p=>p.roomId===r.id)));
});
test('全员六档：六格工坊缺人时先补岗，新建后升到三级，已有装备不降档',()=>{
  const config={...armament,build:false,upgrade:true};
  for(const type of ['armory','tailor']){
    const v=armamentView(type),s=v.state,room=s.rooms.find(r=>r.id===8132);
    for(const p of s.residents.filter(p=>p.roomId===room.id))p.roomId=null;
    room.level=2;
    const upgrade=decide(v,config);
    assert.equal(upgrade.choice?.kind,'upgrade',JSON.stringify(upgrade.choice));
    assert.equal(upgrade.choice.id,room.id);
    room.level=3;
    const staff=decide(v,config);
    assert.deepEqual([staff.choice?.kind,staff.choice?.room,staff.choice?.from],['assign',room.id,null]);
    const first=s.residents.find(p=>p.id===staff.choice.id);
    first.weaponId=990;first.outfitId=991;
    s.items.push({id:990,slot:'weapon',tier:6,damage:[10,20]},{id:991,slot:'outfit',tier:6,bonus:{cha:1}},
      {id:992,slot:'weapon',tier:6,damage:[20,40]},{id:993,slot:'outfit',tier:6,bonus:{str:7}});
    const held=new Set(s.residents.filter(p=>p!==first).map(p=>p.id));
    assert.equal(api.equip(api.model(v),held,[],true),null);
    first.weaponId=null;
    assert.equal(api.equip(api.model(v),held,[992],true).item,990);
  }
});
test('全员六档：空岗从多人回收站调人，保护回收层时不动',()=>{
  const v=armamentView(),s=v.state;
  const tailor=addWorldFacility(v,'tailor',33,{level:3});
  const decision=decide(v,{...armament,build:false});
  assert.equal(decision.choice?.room,tailor.id,JSON.stringify(decision.choice));
  assert.equal(s.rooms.find(r=>r.id===decision.choice.from)?.type,'scrap');
  const protectedFloors=s.rooms.filter(r=>r.type==='scrap').map(r=>r.floor);
  assert.notEqual(decide(v,{...armament,build:false,protectedFloors}).choice?.room,tailor.id);
});
test('全员六档：仓满不挤在制品，授权后扩仓，已有扩仓工程时不重复占位',()=>{
  const v=armamentView(),s=v.state,limit=api.model(v).itemCap;
  for(let i=0;i<limit-1;i++)s.items.push({id:30000+i,slot:'weapon',tier:1,damage:[2,4]});
  const m=api.model(v);
  assert.equal(api.fits(m,{},1,{},null),true);
  s.rooms.find(r=>r.id===8132).craft={tier:6,doneAt:v.serverTime+60000};
  assert.equal(api.fits(m,{},1,{},null),false);
  s.rooms=s.rooms.filter(r=>r.id!==6053&&r.id!==6054);
  const first=decide(v,armament).choice;
  assert.equal(first?.type,'storage',JSON.stringify(first));
  s.rooms.push({...s.rooms.find(r=>r.id===2004),id:9300,floor:first.floor,col:first.col,builtAt:v.serverTime+600000});
  assert.notEqual(decide(v,armament).choice?.type,'storage');
});
test('全员六档：三名值班人员不借调也能分为两组，另一类已经有改装台仍按实际造价核对',()=>{
  const v=armamentView('tailor'),s=v.state;
  for(const p of s.residents.filter(p=>p.roomId===8132).slice(3))p.roomId=null;
  for(const p of s.residents)if(p.roomId!==8132)p.locked=true;
  addWorldFacility(v,'armory',33,{width:5,level:3});
  addWorldFacility(v,'mod_bench',33,{id:9321,col:7});
  const step=decide(v,armament).choice;
  assert.equal(step?.layout?.price,1080,JSON.stringify(step));
  const next=decide(v,armament,layoutReceipt(v,step)).choice;
  assert.equal(next.action,'move_room');
  assert.ok(s.residents.some(p=>p.roomId===next.id));
});
function compactGearView(bench=false){
  const v=armamentView('tailor'),s=v.state;
  const people=s.residents.filter(p=>p.roomId===8132);
  for(const p of people.slice(3))p.roomId=null;
  const peer=addWorldFacility(v,'armory',33,{level:3,width:1,invested:{scrap:3010,parts:18},stored:0});
  people[3].roomId=peer.id;
  if(bench)addWorldFacility(v,'mod_bench',33,{id:9321,col:3,level:1,width:1,invested:{scrap:900,parts:0},stored:0});
  return syncWorldLevel(v);
}
for(const bench of [false,true])test('全员六档：三人班组共用接收层，保留异类工坊和原有改装台 '+bench,()=>{
  const v=compactGearView(bench),s=v.state;
  const peer=()=>s.rooms.filter(r=>r.floor===33&&[8133,9321].includes(r.id));
  const before=structuredClone(peer()),staff=s.residents.filter(p=>p.roomId===8133).map(p=>p.id);
  let record={},step=decide(v,armament).choice;
  assert.equal(step?.layout?.dest,33);
  for(let i=0;i<9&&step.kind==='layout';i++){
    assert.equal(api.allow(step,api.model(v),armament,record,null,0),'');
    if(step.action==='move_room')assert.equal(s.residents.filter(p=>p.roomId===step.id).length,1);
    record=layoutReceipt(v,step);step=decide(v,armament,record).choice;
  }
  assert.deepEqual([step.kind,step.type,step.floor,step.col],['build','mod_bench',32,7]);
  assert.equal(api.allow(step,api.model(v),armament,record,null,0),'');
  assert.deepEqual(peer(),before);
  assert.deepEqual(s.residents.filter(p=>p.roomId===8133).map(p=>p.id),staff);
  assert.deepEqual(s.rooms.filter(r=>r.type==='tailor').sort((a,b)=>a.floor-b.floor).map(r=>
    [r.floor,r.level,r.width,r.col,s.residents.filter(p=>p.roomId===r.id).length]),[[32,3,5,2,2],[33,3,1,bench?4:3,1]]);
});
test('全员六档：接收层在制、锁定、同类、存量不明或受保护时改选空层，回执不能改变原房',()=>{
  for(const key of ['busy','lock','same','unknown','protected']){
    const v=compactGearView(),s=v.state,config={...armament},peer=s.rooms.find(r=>r.id===8133);
    if(key==='busy')peer.craft={tier:6,doneAt:v.serverTime+20000};
    if(key==='lock')s.residents.find(p=>p.roomId===8133).locked=true;
    if(key==='same')peer.type='tailor';
    if(key==='unknown')delete peer.invested;
    if(key==='protected')config.protectedFloors=[33];
    assert.equal(decide(v,config).choice?.layout?.dest,34,key);
  }
  const v=compactGearView(true),s=v.state,step=decide(v,armament).choice;
  const move=decide(v,armament,layoutReceipt(v,step)).choice;
  assert.equal(move.layout.dest,33);
  applyLayoutFixture(s,{type:move.action,roomId:move.id,floor:33,beforeRoomId:null});
  s.rooms.find(r=>r.id===9321).invested.scrap--;
  assert.equal(api.layoutAfter(api.model(syncWorldLevel(v)),move),null);
});
test('全员六档：只有一个订单时先用相邻改装台的主工坊，主工坊在制后独立工坊能续单',()=>{
  const v=compactGearView(),s=v.state;
  Object.assign(s.rooms.find(r=>r.id===8132),{width:5,type:'armory'});
  addWorldFacility(v,'mod_bench',32,{id:9421,col:7,level:1,width:1});
  s.rooms.sort((a,b)=>Number(b.id===8133)-Number(a.id===8133));
  const m=api.model(syncWorldLevel(v)),funds={scrap:3920,parts:24};
  assert.equal(api.craft(m,funds).id,8132);
  s.rooms.find(r=>r.id===8132).craft={tier:6,doneAt:m.now+10000};
  assert.equal(api.craft(m,funds).id,8133);
});
test('全员六档：未解锁、缺料、保护、原单在制、锁人不拆工坊',()=>{
  for(const key of ['tech','parts','protected','busy','locked','disabled']){
    const v=armamentView(),s=v.state,config={...armament};
    if(key==='tech')v.env.unlockedTechs=[];
    if(key==='parts')s.resources.parts=47;
    if(key==='protected')config.protectedFloors=[32];
    if(key==='busy')s.rooms.find(r=>r.id===8132).craft={tier:6,doneAt:v.serverTime+20000};
    if(key==='locked')s.residents.find(p=>p.roomId===8132).locked=true;
    if(key==='disabled')config.surplusGear=false;
    assert.notEqual(decide(v,config).choice?.layout?.target,'mod_bench',key);
  }
});
function activeGearFactory(type='armory'){
  const v=armamentView(type),s=v.state;
  for(const p of s.residents.filter(p=>p.roomId===8132).slice(3))p.roomId=null;
  for(const p of s.residents)if(p.roomId!==8132)p.locked=true;
  return v;
}
const gearRush={...armament,growthMode:'rush',dig:true,upgrade:true};
const facilityTypes=['freight_hub','battery_bank','smelter','cooling_tower','hydroponics','air_scrubber',
  'radar_station','fusion_reactor','munitions_plant','mod_bench','drone_bay','surface_turret','awakening_pod'];
const staffedTypes=facilityTypes.filter(type=>!['freight_hub','battery_bank','mod_bench'].includes(type));
function unlockedFacilities(){
  const v=shelter(),s=v.state;
  v.env.unlockedTechs=['tech_deep_radar','tech_fusion_core','tech_munitions','tech_mod_bench','tech_drone_network',
    'tech_surface_defense','tech_awakening_lab'];
  Object.assign(s.resources,{scrap:79000,parts:1450,power:12000,food:6000,water:6000});
  return v;
}
test('设施联动：均衡和极速分别从零建齐 13 类、补齐 10 类值班，直供和散热同时生效',()=>{
  for(const growthMode of ['balanced','rush']){
    const v=unlockedFacilities(),s=v.state,cfg={...config,worldStaff:true,growthMode,levelAll:false};
    s.rooms=s.rooms.filter(r=>!['smelter','freight_hub'].includes(r.type));
    for(const p of s.residents)if(p.roomId===2001)p.roomId=null;
    addWorldFacility(v,'armory',32,{level:3,width:3});
    s.residents.find(p=>p.roomId===1).roomId=8132;
    s.digging={floor:s.depth+1,doneAt:v.serverTime+43200000};
    const built=new Set();
    for(let i=0;i<38;i++){
      const g=decide(v,cfg),a=g.choice;
      if(a?.kind==='assign'){s.residents.find(p=>p.id===a.id).roomId=a.room;continue;}
      if(built.size===13)break;
      assert.ok(['build','upgrade'].includes(a?.kind),g.reason||a?.title);
      assert.equal(api.allow(a,api.model(v),cfg,{},null,v.serverTime),'');
      if(a.kind==='build'){
        assert.ok(facilityTypes.includes(a.type),a.title);
        built.add(a.type);
        addWorldFacility(v,a.type,a.floor,{id:9400+i,col:a.col,invested:{...a.cost}});
      }else s.rooms.find(r=>r.id===a.id).level=a.level;
      for(const key of ['parts','scrap'])s.resources[key]-=a.cost[key];
    }
    assert.deepEqual(built,new Set(facilityTypes));
    const m=api.model(syncWorldLevel(v)),w=api.works(m,cfg,{},true);
    for(const type of staffedTypes)assert.ok(s.rooms.some(r=>r.type===type&&w.working(r)),type);
    const oven=s.rooms.find(r=>r.type==='smelter'),core=s.rooms.find(r=>r.type==='fusion_reactor');
    const tower=s.rooms.find(r=>r.type==='cooling_tower'),at=r=>[r.floor,r.col];
    assert.deepEqual([at(core),at(tower)],[[oven.floor,oven.col+1],[oven.floor,oven.col+2]]);
    const climate=x=>x.floors.find(h=>h.floor===oven.floor);
    assert.equal(climate(m).efficiency,1);
    [core.col,tower.col]=[tower.col,core.col];
    const blocked=api.model(v);
    assert.deepEqual(climate(m),climate(blocked));
    assert.ok(blocked.production.parts>0&&Math.abs(m.production.parts-1.2*blocked.production.parts)<1e-8);
  }
});
test('设施联动：13 类设施单独核对两档升级，工业预留不足时拒绝三级炉',()=>{
  for(const level of [1,2])for(const type of facilityTypes){
    const v=unlockedFacilities(),s=v.state,gear=type==='mod_bench';
    const cfg={...config,worldStaff:true,build:false,dig:false,levelAll:false,
      protectedFloors:Array.from({length:s.depth},(_,i)=>i+1).filter(f=>f!==32)};
    if(type==='freight_hub')s.rooms=s.rooms.filter(r=>r.type!==type);
    if(type==='smelter'){
      s.rooms=s.rooms.filter(r=>r.type!==type);
      for(const p of s.residents)if(p.roomId===2001)p.roomId=null;
      s.resources.parts=level===1?0:15;
    }
    const staff=id=>s.residents.find(p=>p.roomId===1).roomId=id;
    if(gear){addWorldFacility(v,'armory',32,{level:3,width:3});staff(8132);}
    const unit=addWorldFacility(v,type,32,{id:9980,col:gear?5:2,level,width:1});
    if(staffedTypes.includes(type))staff(unit.id);
    if(type==='smelter')staff(unit.id);
    if(level===2&&['smelter','fusion_reactor','munitions_plant','awakening_pod'].includes(type)){
      addWorldFacility(v,'cooling_tower',32,{id:9982,col:3,level:3,width:1});
      staff(9982);
    }
    if(type==='cooling_tower')addWorldFacility(v,'smelter',32,{id:9981,col:3,level:3,width:4});
    const g=decide(v,cfg),a=g.choice;
    assert.deepEqual([a?.kind,a?.id,a?.type,a?.level],['upgrade',unit.id,type,level+1],g.reason||a?.title);
    assert.equal(api.allow(a,api.model(v),cfg,{},null,v.serverTime),'');
    if(level===2&&type==='smelter'){
      const reserved={...cfg,steelTarget:10,coreTarget:6,machineTarget:6};
      assert.notEqual(decide(v,reserved).choice?.kind,'upgrade');
      assert.ok(api.allow(a,api.model(v),reserved,{},null,v.serverTime));
    }
  }
});
for(const type of ['armory','tailor'])test('设施联动：指定改装台首格允许先腾位，逐步回读直到建台 '+type,()=>{
  const v=activeGearFactory(type),s=v.state,cfg={...gearRush,worldPriority:'mod_bench'};
  s.digging={floor:s.depth+1,doneAt:v.serverTime+43200000};
  for(const change of [{build:false},{worldStaff:false},{protectedFloors:[32]},{surplusGear:false},{optimize:false}]){
    assert.notEqual(decide(v,{...cfg,...change}).choice?.kind,'layout');
  }
  let record={};
  for(const action of ['split_room','move_room',...Array(6).fill('auto_merge'),'build']){
    const g=decide(v,cfg,record),c=g.choice;
    assert.equal(c?.action??c?.kind,action,g.reason);
    assert.equal(api.allow(c,api.model(v),cfg,record,null,v.serverTime),'');
    if(action==='split_room'){
      const m=api.model(v),report=api.facilities(m,cfg,api.plan(m,cfg),g);
      assert.match(report,/装备改装台 0\/0 · 32 层正在腾位/);
      assert.ok(api.allow(c,m,{...cfg,worldPriority:'air_scrubber'},record,null,v.serverTime));
    }
    if(action==='build')assert.deepEqual([c.type,c.floor,c.col],['mod_bench',32,7]);
    else record=layoutReceipt(v,c);
  }
});
test('设施联动：可用聚变直供先于非紧急塔，塔接在聚变堆右侧',()=>{
  for(const growthMode of ['rush','balanced']){
    const v=shelter(),s=v.state,cfg={...config,worldStaff:true,levelAll:false,growthMode};
    v.env.unlockedTechs.push('tech_fusion_core');
    Object.assign(s.resources,{scrap:79000,parts:1450,power:12000,food:6000,water:6000});
    s.digging={floor:s.depth+1,doneAt:v.serverTime+43200000};
    const oven=s.rooms.find(r=>r.id===2001);oven.width=1;
    const sequence=[];
    for(let i=0;i<20&&sequence.length<2;i++){
      const c=decide(v,cfg).choice;
      if(c?.kind==='assign'){s.residents.find(p=>p.id===c.id).roomId=c.room;continue;}
      assert.equal(c?.kind,'build',c?.title);
      if(c.floor===26)sequence.push([c.type,c.col]);
      addWorldFacility(v,c.type,c.floor,{id:9600+i,col:c.col,invested:{...c.cost}});
      s.resources.scrap-=c.cost.scrap;
    }
    assert.deepEqual(sequence,[['fusion_reactor',3],['cooling_tower',4]]);
  }
});
test('设施联动：已损坏和排队中的塔不再提供增产或散热，报表区分人手与覆盖',()=>{
  const v=hotSmelterView(),s=v.state,t=s.rooms.find(r=>r.id===9981);
  for(const change of [{damaged:true},{damaged:false,upgradeQueuedAt:v.serverTime-1000}]){
    Object.assign(t,change);
    const m=api.model(v),h=m.floors.find(r=>r.floor===32);
    assert.deepEqual([h.boost,h.cooling],[0,8]);
  }
  t.upgradeQueuedAt=null;
  for(const p of s.residents.filter(p=>p.roomId===8132).slice(1))p.roomId=null;
  addWorldFacility(v,'mod_bench',33);
  const m=api.model(syncWorldLevel(v)),report=api.facilities(m,rich,api.plan(m,rich),decide(v,rich));
  assert.match(report,/精密冶炼炉 .*在岗 3\/14/);
  assert.match(report,/装备改装台 1\/1 .*有效邻接 0\/1/);
});
test('设施联动：改装台紧邻在制工坊仍计入覆盖，缺人或停电时停止计入',()=>{
  const v=activeGearFactory(),s=v.state,r=s.rooms.find(r=>r.id===8132);
  r.width=5;r.craft={tier:6,doneAt:v.serverTime+60000};
  addWorldFacility(v,'mod_bench',32,{col:7,id:9955});
  const report=()=>{
    const m=api.model(syncWorldLevel(v));
    return api.facilities(m,rich,api.plan(m,rich));
  };
  assert.match(report(),/装备改装台 1\/1 .*有效邻接 1\/1/);
  r.unpowered=true;
  assert.match(report(),/装备改装台 1\/1 .*有效邻接 0\/1/);
  r.unpowered=false;r.craft=null;
  for(const p of s.residents)if(p.roomId===8132)p.roomId=null;
  assert.match(report(),/装备改装台 1\/1 .*有效邻接 0\/1/);
});
test('设施联动：炉的直供伙伴受损、排队、缺电均不提供 20% 加成',()=>{
  const v=shelter(),s=v.state,r=s.rooms.find(r=>r.id===2001);
  const power=addWorldFacility(v,'power',r.floor,{id:9955,col:r.col+r.width});
  s.residents.find(p=>p.roomId===1).roomId=power.id;
  const rate=()=>api.model(syncWorldLevel(v)).rooms.find(row=>row.id===r.id).rate;
  const full=rate();
  assert.ok(full>0);
  for(const key of ['damaged','unpowered','upgradeQueuedAt']){
    power[key]=key==='upgradeQueuedAt'?v.serverTime-1000:true;
    assert.ok(Math.abs(rate()*1.2-full)<1e-8);
    delete power[key];
  }
});
for(const type of ['armory','tailor'])test('工坊完工：在制不动，远期极寒储电足够时先分流再给两条线接单 '+type,()=>{
  const v=activeGearFactory(type),s=v.state,room=s.rooms.find(r=>r.id===8132),h=3600000;
  v.env.disaster={type:'deep_freeze',prepEndsAt:v.serverTime+36*h,peakEndsAt:v.serverTime+41*h};
  room.craft={tier:6,doneAt:v.serverTime+60000};
  assert.notEqual(decide(v,gearRush).choice?.layout?.target,'mod_bench');
  room.craft=null;
  const snapshot=structuredClone(v);
  let g=decide(v,gearRush),record={};
  assert.deepEqual(v,snapshot);
  assert.ok(g.freezeReserve>0);
  assert.equal(g.choice?.layout?.target,'mod_bench',g.reason);
  assert.ok(g.freezeReserve<=s.resources.power);
  for(const action of ['split_room','move_room',...Array(6).fill('auto_merge'),'build']){
    const c=g.choice;
    assert.equal(c?.action??c?.kind,action,g.reason);
    assert.equal(api.allow(c,api.model(v),gearRush,record,null,v.serverTime),'');
    if(action==='build'){
      assert.equal(c.type,'mod_bench');assert.equal(c.floor,32);assert.equal(c.col,7);
      break;
    }
    record=layoutReceipt(v,c);g=decide(v,gearRush,record);
  }
  assert.deepEqual(s.rooms.filter(r=>r.type===type).map(r=>[r.width,r.level,s.residents.filter(p=>p.roomId===r.id).length]).sort((a,b)=>b[0]-a[0]),[[5,3,2],[1,3,1]]);
});
test('工坊完工：高峰临近、储电只够原布局、无领取授权和灾期不全不放行',()=>{
  for(const key of ['near','low','base','off','invalid']){
    const v=activeGearFactory(),cfg={...gearRush},h=3600000;
    const cold=v.env.disaster={type:'deep_freeze',prepEndsAt:v.serverTime+36*h,peakEndsAt:v.serverTime+41*h};
    if(key==='near')cold.prepEndsAt=v.serverTime+23*h;
    if(key==='off')cfg.worldClaims=false;
    if(key==='invalid')delete cold.peakEndsAt;
    if(key==='low')v.state.resources.power=1;
    if(key==='base'){
      const preview={};
      api.develop(api.model(syncWorldLevel(v)),cfg,{},'auto','production',preview);
      v.state.resources.power=preview.plan.baseline.freezeReserve;
      assert.ok(v.state.resources.power>0);
    }
    const g=decide(v,cfg);
    assert.notEqual(g.choice?.layout?.target,'mod_bench',key);
    assert.equal(g.gearHold,undefined);
  }
});
test('工坊完工：仅在近期确定腾出施工位且能完整支付改造和两单时短留空岗',()=>{
  for(const key of ['ready','queued','long','release','parts','busy','tech','protected','off','no-site','reserve']){
    const v=activeGearFactory(),s=v.state,cfg={...gearRush},until=v.serverTime+240000;
    if(key!=='queued')for(const r of s.rooms)if(r.upgradeQueuedAt!=null){r.upgradeQueuedAt=null;r.upgradeAt=v.serverTime+1800000;}
    const room=addWorldFacility(v,'storage',35,{builtAt:key==='long'?until+3600000:until});
    if(key==='parts')s.resources.parts=47;
    if(key==='busy')s.rooms.find(r=>r.id===8132).craft={tier:6,doneAt:until};
    if(key==='tech')v.env.unlockedTechs=[];
    if(key==='protected')cfg.protectedFloors=[32];
    if(key==='off')cfg.optimize=false;
    if(key==='no-site')cfg.protectedFloors=Array.from({length:s.depth},(_,i)=>i+1).filter(f=>f!==32);
    if(key==='reserve')cfg.gearReserve=api.model(v).itemCap-1;
    if(key==='release')room.builtAt=0;
    const g=decide(v,cfg);
    if(key==='ready'){
      assert.equal(g.choice,undefined);
      assert.deepEqual([g.gearHold?.room,g.gearHold?.floor,g.gearHold?.until],[8132,32,until]);
      assert.deepEqual([g.gearHold.scrap,g.gearHold.parts],[900+2*3920,48]);
      assert.match(g.reason,/32 层.*改装台/);
    }else{
      assert.equal(g.gearHold,undefined,key);
      if(key==='release')assert.equal(g.choice?.layout?.target,'mod_bench');
      else assert.notEqual(g.choice?.kind,'layout',key);
    }
  }
});

function workshopPairView(){
  const v=armamentView(),s=v.state;
  s.rooms.find(r=>r.id===8132).width=5;
  addWorldFacility(v,'tailor',33,{level:3,width:5});
  addWorldFacility(v,'mod_bench',33,{id:9321,col:7,level:1,width:1});
  s.residents.find(p=>p.roomId===8132).roomId=8133;
  return syncWorldLevel(v);
}
test('工坊完工：有待命人员时仍优先短留可分流工坊，超出窗口则正常补岗',()=>{
  const v=compactGearView(),s=v.state;
  for(const r of s.rooms)if(r.upgradeQueuedAt!=null){r.upgradeQueuedAt=null;r.upgradeAt=v.serverTime+1800000;}
  const room=addWorldFacility(v,'storage',35,{builtAt:v.serverTime+600000});
  assert.equal(decide(v,gearRush).gearHold?.room,8132);
  room.builtAt++;
  const next=decide(v,gearRush);
  assert.equal(next.gearHold,undefined);
  assert.equal(next.choice?.kind,'assign');
});
test('工坊配套：极速追级先分出独立队列，有邻位先补台，缺科技继续下挖',()=>{
  const v=compactGearView(),s=v.state;
  const first=decide(v,gearRush);
  assert.equal(first.choice?.layout?.dest,33,first.reason);
  s.rooms.find(r=>r.id===8132).width=5;
  const bench=decide(v,gearRush);
  assert.deepEqual([bench.choice?.type,bench.choice?.floor],['mod_bench',32],bench.reason);
  v.env.unlockedTechs=[];
  const idle=s.residents.filter(p=>p.roomId===null).length;
  let dig=decide(v,gearRush);
  for(let i=0;i<idle&&dig.choice?.kind==='assign';i++){
    const worker=s.residents.find(p=>p.id===dig.choice.id);
    assert.equal(worker.roomId,null);
    worker.roomId=dig.choice.room;
    dig=decide(v,gearRush);
  }
  assert.equal(dig.choice?.kind,'dig',dig.reason);
});
test('工坊配套：另一种工坊有改装台时补齐五格主工坊，预留订单成本，完工不再追加',()=>{
  const v=workshopPairView(),s=v.state,before=structuredClone(v);
  const g=decide(v,armament),c=g.choice;
  assert.deepEqual(v,before);
  assert.deepEqual([c?.type,c?.floor,c?.col,c?.cost.scrap],['mod_bench',32,7,1080]);
  assert.match(g.reason,/武器.*200/);
  assert.equal(api.allow(c,api.model(v),armament,{},null,v.serverTime),'');
  const bench=addWorldFacility(v,'mod_bench',32,{id:9322,col:7,level:1,width:1,builtAt:v.serverTime+480000});
  s.resources.scrap-=1080;
  assert.notEqual(decide(v,armament).choice?.type,'mod_bench');
  bench.builtAt=0;
  const peer=addWorldFacility(v,'armory',34,{id:9323,level:3,width:1});
  s.residents.find(p=>p.roomId===8132).roomId=peer.id;
  assert.notEqual(decide(v,armament).choice?.type,'mod_bench');
});
test('工坊配套：按实际缺口选址，同类优先五格主工坊，左邻已有改装台不重复',()=>{
  const v=workshopPairView(),s=v.state;
  s.rooms=s.rooms.filter(r=>r.id!==9321);
  const peer=addWorldFacility(v,'armory',35,{id:9323,level:3,width:1});
  s.residents.find(p=>p.roomId===8132).roomId=peer.id;
  s.items.push({id:81,tier:6,slot:'weapon'});
  assert.equal(decide(v,armament).choice?.floor,33);
  s.items.push({id:82,tier:6,slot:'outfit'},{id:83,tier:6,slot:'outfit'});
  assert.equal(decide(v,armament).choice?.floor,32);
  const main=s.rooms.find(r=>r.id===8132);
  main.col=3;main.width=4;
  addWorldFacility(v,'mod_bench',32,{id:9322,col:2,level:1,width:1});
  assert.equal(decide(v,armament).choice?.floor,33);
});
test('工坊配套：缺科技、无订单、无值班、缺单件材料、满仓、保护层和并行施工时不增建',()=>{
  for(const key of ['tech','done','empty','parts','space','protect','busy','held','off','pause','slots']){
    const v=workshopPairView(),s=v.state,c={...armament};
    if(key==='tech')v.env.unlockedTechs=[];
    if(key==='done')for(let i=0;i<200;i++)s.items.push({id:30000+i,slot:'weapon',tier:6});
    if(key==='empty')for(const p of s.residents)if(p.roomId===8132)p.roomId=null;
    if(key==='parts')s.resources.parts=23;
    if(key==='space')c.gearReserve=api.model(v).itemCap;
    if(key==='protect')c.protectedFloors=[32];
    if(key==='busy')s.rooms.find(r=>r.id===9321).builtAt=v.serverTime+40000;
    if(key==='held')s.rooms.find(r=>r.id===8132).craft={tier:6,doneAt:v.serverTime+60000};
    if(key==='off')c.surplusGear=false;
    if(key==='pause')c.optimize=false;
    if(key==='slots')addWorldFacility(v,'storage',35,{builtAt:v.serverTime+50000});
    assert.notEqual(decide(v,c).choice?.type,'mod_bench',key);
  }
});
for(const type of ['fusion_reactor','hydroponics'])test('增产升级：'+type+'同价先升高产房，换序不变，保护后回退次选',()=>{
  const v=worldSurplusView(),s=v.state,c={...rich,dig:false,build:false};
  v.env.unlockedTechs.push('tech_fusion_core');
  for(const i of [0,1]){
    const r=addWorldFacility(v,type,31+i,{level:1});
    s.residents[i+4].roomId=r.id;
    if(i)s.residents[6].roomId=r.id;
  }
  const g=decide(v,c);
  assert.equal(g.choice?.id,8132);
  assert.match(g.reason,type==='fusion_reactor'?/净电 \+22\.4/:/食物 \+10\.5/);
  s.rooms.reverse();
  assert.equal(decide(v,c).choice?.id,8132);
  assert.equal(decide(v,{...c,protectedFloors:[32]}).choice?.id,8131);
});
const coolingPlan={...rich,dig:false,protectedFloors:[26],growthMode:'rush'};
test('六档备件：无加工目标也按两间在岗工坊的下一单做直供，补岗后复核到账时间',()=>{
  const v=gearPartsView(),s=v.state,m=api.model(v),before=structuredClone(v);
  const g=decide(v,armament),c=g.choice;
  assert.deepEqual(v,before);
  assert.deepEqual([c?.type,c?.floor,c?.col],['power',26,3]);
  assert.match(g.reason,/六档.*62 零件.*提前/);
  assert.equal(api.allow(c,m,armament,{},null,v.serverTime),'');
  const plan=api.plan(m,armament,{});
  assert.equal(plan.hard,false);
  assert.deepEqual({...g.available},{...plan.available});
  const power=addWorldFacility(v,'power',26,{col:3,builtAt:v.serverTime+600000});
  s.resources.scrap-=c.cost.scrap;
  assert.notEqual(decide(v,armament).choice?.room,power.id);
  power.builtAt=0;
  const job=decide(v,armament).choice;
  assert.deepEqual([job.kind,job.room],['assign',power.id]);
  s.residents.find(p=>p.id===job.id).roomId=power.id;
  const after=api.model(v);
  assert.ok(Math.abs(after.production.parts/m.production.parts-1.2)<1e-9);
  assert.notEqual(decide(v,armament).choice?.type,'power');
});
test('六档备件：缺口只算本轮可接单量，保留制作现货，日额、库存、保护和在制逐项生效',()=>{
  const v=gearPartsView(),s=v.state;
  const direct=(extra={})=>{const g=decide(v,{...armament,...extra});return g.choice?.type==='power'?g.reason:'';};
  assert.match(direct({protectedFloors:[31]}),/38 零件/);
  for(const cfg of [{surplusGear:false},{crafting:false},{optimize:false},{worldStaff:false},{protectedFloors:[26]},
    {protectedFloors:[31,32]},{gearReserve:9999},{budgetMode:'daily',scrapLimit:9000,partsLimit:23}]){
    assert.equal(direct(cfg),'',JSON.stringify(cfg));
  }
  assert.match(direct({budgetMode:'daily',scrapLimit:9000,partsLimit:24}),/24 零件/);
  s.resources.parts=62;
  assert.equal(direct(),'');
  s.resources.parts=24;
  assert.ok(direct());
  assert.ok(api.craft(api.model(v),{scrap:3920,parts:24},null));
  s.rooms.find(r=>r.id===8131).craft={tier:6,doneAt:v.serverTime+900000};
  assert.match(direct(),/38 零件/);
  s.resources.parts=38;
  assert.equal(direct(),'');
  s.resources.parts=0;
  assert.match(direct(),/38 零件/);
  for(let i=0;i<200;i++)s.items.push({id:92000+i,tier:6,slot:'outfit'});
  assert.equal(direct(),'');
});
test('六档备件：炉内还有空岗时先补一人，现货够或同一批就能备齐则不再调人',()=>{
  const v=gearPartsView(),s=v.state,oven=s.rooms.find(r=>r.id===2001);
  oven.width=2;
  const job=decide(v,armament).choice;
  assert.deepEqual([job.kind,job.room],['assign',2001]);
  assert.match(job.reason,/62 零件.*提前 9 小时/);
  for(const [stock,stored] of [[62,0],[61,7.8],[61,8]]){
    s.resources.parts=stock;oven.stored=stored;
    const step=decide(v,armament).choice;
    assert.notEqual(step?.room,2001);
    assert.notEqual(step?.type,'power');
  }
  s.resources.parts=0;oven.stored=0;
  oven.locked=true;
  assert.notEqual(decide(v,armament).choice?.room,2001);
});
test('原塔升档：三级塔和三级堆合计要 60 零件，仅开升级也能做，差一件不提前动工',()=>{
  const v=towerUpgradeView(),s=v.state,c={...coolingPlan,build:false};
  s.rooms.find(r=>r.id===8131).width=3;
  Object.assign(s.rooms.find(r=>r.id===8999),{level:2,col:5});
  s.resources.parts=45+15+45;
  const g=decide(v,c),first=g.choice;
  assert.deepEqual([first.kind,first.id,first.level,first.cost.scrap,first.cost.parts],['upgrade',8999,3,3900,15]);
  assert.match(g.reason,/热量 36.*散热 38/);
  s.resources.parts--;
  assert.notEqual(decide(v,c).choice?.id,8999);
  s.resources.parts++;
  // 日额计排队的 10550，另 100 废料为库存底线，不计入支出。
  const total=10550+3900+19800;
  for(const [scrapLimit,partsLimit,expect] of [[total,105,true],[total-1,105,false],[40000,104,false]]){
    const plan=decide(v,{...c,budgetMode:'daily',scrapLimit,partsLimit});
    assert.equal(plan.choice?.id===8999,expect);
  }
});
test('原塔升档：现有发电有余量，但不够覆盖三级堆停工时，保留原塔',()=>{
  const v=towerUpgradeView(),s=v.state,c={...coolingPlan,build:false};
  s.rooms.find(r=>r.id===8131).width=3;
  Object.assign(s.rooms.find(r=>r.id===8999),{level:2,col:5});
  const stations=new Set(s.rooms.filter(r=>r.type==='power').map(r=>r.id));
  const crew=s.residents.filter(p=>stations.has(p.roomId));
  for(const p of crew.slice(13,17))p.roomId=8131;
  for(const p of crew.slice(17))Object.assign(p,{roomId:null,locked:true});
  s.resources.power=920;
  const m=api.model(syncWorldLevel(v));
  assert.ok(m.production.power>1.2*m.demand.power&&s.resources.power>2*m.demand.power);
  assert.ok(m.production.power-m.rooms.find(r=>r.id===8131).rate<m.demand.power);
  assert.notEqual(decide(v,c).choice?.id,8999);
  s.resources.power=2000;
  assert.equal(decide(v,c).choice?.id,8999);
});
test('原塔升档：同层炉停塔时降效，第一天持平但三天少收一批也不提前升塔',()=>{
  const v=towerUpgradeView(),s=v.state,c={...coolingPlan,build:false};
  const tower=s.rooms.find(r=>r.id===8999);
  tower.level=2;
  Object.assign(s.rooms.find(r=>r.id===2001),{floor:31,col:5,width:2,level:1,stored:0});
  const m=api.model(syncWorldLevel(v)),plan=api.plan(m,c,{}),target={partsReserve:plan.goal};
  const first=api.trial(m,target,{kind:'upgrade',room:tower,hours:2.4,cost:{scrap:3900,parts:15},inspectUpgrade:true});
  const room=first.after.state.rooms.find(r=>r.id===8131);
  const next=api.trial(m,target,{kind:'upgrade',room,hours:7.2,cost:{scrap:17100,parts:45},
    preparation:{during:first.during,hours:2.4},inspectUpgrade:true},first.after);
  assert.deepEqual([next.heat.heat,next.heat.cooling],[30,38]);
  assert.ok(next.power>0&&first.during.production.parts<m.production.parts);
  assert.deepEqual([plan.baseline.day,plan.baseline.third],[120,376]);
  assert.deepEqual([next.forecast.day,next.forecast.third],[120,368]);
  assert.notEqual(decide(v,c).choice?.id,8999);
});
test('原塔升档：二格二级堆先升已有塔，完工再升堆，热量和两次费用分别复核',()=>{
  const v=towerUpgradeView(),s=v.state,initial=api.model(v),snapshot=structuredClone(v);
  const g=decide(v,coolingPlan),c=g.choice;
  assert.deepEqual(v,snapshot);
  assert.deepEqual([c?.kind,c?.id,c?.level,c?.cost.scrap,c?.cost.parts],['upgrade',8999,2,1625,0]);
  assert.match(g.reason,/核聚变堆 #8131.*热量 24.*散热 28.*两步后净电 \+28\.53.*仅升塔后净电 -0\.5/);
  assert.equal(api.allow(c,initial,coolingPlan,{},null,v.serverTime),'');
  const tower=s.rooms.find(r=>r.id===8999);
  tower.upgradeAt=v.serverTime+2880000;s.resources.scrap-=1625;
  const pending=decide(v,coolingPlan);
  assert.equal(pending.used+pending.queued,5);
  // 其余层仍可免费调岗，不能占第六个施工位或调走堆、塔的值班员。
  assert.equal(pending.choice?.kind,'assign');
  assert.ok([pending.choice.from,pending.choice.room].every(id=>![8131,8999].includes(id)));
  tower.level=2;tower.upgradeAt=null;
  const step=decide(v,coolingPlan).choice;
  assert.deepEqual([step.kind,step.id,step.level,step.cost.scrap,step.cost.parts],['upgrade',8131,3,13200,30]);
  s.rooms.find(r=>r.id===8131).level=3;
  const after=api.model(syncWorldLevel(v)),floor=after.floors.find(f=>f.floor===31);
  assert.deepEqual([floor.heat,floor.cooling],[24,28]);
  assert.equal((after.production.power-after.demand.power-initial.production.power+initial.demand.power).toFixed(2),'28.53');
  assert.notEqual(decide(v,coolingPlan).choice?.id,8999);
});
test('原塔升档：缺材料、施工位、值班、供给、科技或授权时不做预备升级',()=>{
  for(const key of ['fee','parts','slots','tower','reactor','tech','protect','power','held','wait','staff','off','upgrade','enough','stillHot']){
    const v=towerUpgradeView(),s=v.state,c={...coolingPlan},record={};
    if(key==='fee')s.resources.scrap=10650+1625+13200-1;
    if(key==='parts')s.resources.parts=45+30-1;
    if(key==='slots')s.rooms.find(r=>r.id===8132).upgradeAt=v.serverTime+3600000;
    if(key==='tower'||key==='reactor')for(const p of s.residents)if(p.roomId===(key==='tower'?8999:8131))p.roomId=null;
    if(key==='tech')v.env.unlockedTechs=[];
    if(key==='protect')c.protectedFloors=[26,31];
    if(key==='power')s.resources.power=1;
    if(key==='held')record.worldDuties=[{origin:8999,room:8132,vaultNo:v.vaultNo,id:10,type:'training',stat:'int',base:3}];
    if(key==='wait')c.hiddenUpgradeWait=true;
    if(key==='staff')c.worldStaff=false;
    if(key==='off')c.optimize=false;
    if(key==='upgrade')c.upgrade=false;
    if(key==='enough')s.rooms.find(r=>r.id===8131).level=1;
    if(key==='stillHot'){
      s.rooms.find(r=>r.id===8131).width=4;s.rooms.find(r=>r.id===8131).level=1;
      s.rooms.find(r=>r.id===8999).col=6;
    }
    assert.notEqual(decide(v,c,record).choice?.id,8999,key);
  }
});
test('预留散热：在岗二级堆先建塔，完工才调人，再按实况升三级',()=>{
  const v=warmReactorView(),s=v.state,before=structuredClone(v),initial=api.model(v);
  const g=decide(v,coolingPlan),c=g.choice;
  assert.deepEqual(v,before);
  assert.deepEqual([c.kind,c.type,c.floor,c.col,c.cost.scrap],['build','cooling_tower',31,3,650]);
  assert.match(g.reason,/核聚变堆 #8131 可升 3 级.*热量 12.*散热 18.*净电 \+33\.91/);
  assert.equal(api.allow(c,initial,coolingPlan,{},null,v.serverTime),'');
  const tower=addWorldFacility(v,'cooling_tower',31,{col:3,id:8888,builtAt:v.serverTime+480000});
  s.resources.scrap-=650;
  assert.equal(decide(v,coolingPlan).choice,undefined);
  tower.builtAt=0;
  const job=decide(v,coolingPlan).choice;
  assert.deepEqual([job.kind,job.room],['assign',8888]);
  s.residents.find(p=>p.id===job.id).roomId=tower.id;
  const next=decide(v,coolingPlan).choice;
  assert.deepEqual([next.kind,next.id,next.level,next.cost.scrap,next.cost.parts],['upgrade',8131,3,6600,15]);
  s.rooms.find(r=>r.id===8131).level=3;
  const after=api.model(syncWorldLevel(v)),climate=after.floors.find(r=>r.floor===31);
  assert.deepEqual([climate.heat,climate.cooling],[12,18]);
  assert.equal((after.production.power-after.demand.power-initial.production.power+initial.demand.power).toFixed(2),'33.91');
  assert.notEqual(decide(v,coolingPlan).choice?.type,'cooling_tower');
});
test('预留散热：两步资金需可用，缺授权、科技、在岗人员或安全位置时不预建',()=>{
  for(const key of ['fee','parts','tech','protect','empty','workers','upgrade','wait','staff','off','blocked','unneeded']){
    const v=warmReactorView(),s=v.state,c={...coolingPlan};
    if(key==='fee')s.resources.scrap=10650+650+6600-1;
    if(key==='parts')s.resources.parts=45+15-1;
    if(key==='tech')v.env.unlockedTechs=[];
    if(key==='protect')c.protectedFloors=[26,31];
    if(key==='empty')for(const p of s.residents)if(p.roomId===8131)p.roomId=null;
    if(key==='workers')for(const p of s.residents)p.locked=true;
    if(key==='upgrade')c.upgrade=false;
    if(key==='wait')c.hiddenUpgradeWait=true;
    if(key==='staff')c.worldStaff=false;
    if(key==='off')c.optimize=false;
    if(key==='blocked')addWorldFacility(v,'storage',31,{col:3,width:5,id:8890});
    if(key==='unneeded')s.rooms.find(r=>r.id===8131).level=1;
    const g=decide(v,c);
    assert.notEqual(g.choice?.type,'cooling_tower',key+' '+JSON.stringify(g.choice));
  }
});
function rushRecord(v,floor=33){
  return {rushFloors:[{vault:v.vaultNo,floor,signature:api.works(api.model(v),config,{}).rows.get(floor).signature}]};
}
const tidy={...config,worldStaff:true};
test('1.20.54 混建层逐项报告整理条件，原岗、原投入和手工保护仍阻止移动',()=>{
  const {v,record}=mixedRushView(),s=v.state;
  const check=(cfg=tidy)=>decide(v,cfg,record).efficiency.sleep.mixedChecks.find(x=>x.floor===33).reason;
  assert.match(check(),/有同类或空层空间/);
  assert.match(check({...tidy,protectedFloors:[33]}),/保护/);
  s.rooms.find(r=>r.id===6101).invested=null;
  assert.match(check(),/原投入/);
  s.residents[0].roomId=6101;
  assert.match(check(),/人员或原岗/);
});
test('1.20.50 极寒空岗混建移入同类专层，提交时复核储电、归属、人员、保护和授权',()=>{
  const {v,record}=mixedRushView();
  productionCold(v,-8,10);
  const cfg={...tidy,worldClaims:true,peakProduction:true},g=decide(v,cfg,record),c=g.choice;
  assert.equal(c?.action,'move_room',g.reason);
  assert.deepEqual([c.floor,c.id,c.layout.dest,c.cost.scrap,c.cost.parts],[33,6101,32,0,0]);
  const allow=(policy=cfg,ledger=record)=>api.allow(c,api.model(v),policy,ledger,null,v.serverTime);
  assert.equal(allow(),'');
  for(const change of [{peakProduction:false},{worldClaims:false},{protectedFloors:[32]},{protectedFloors:[33]}])
    assert.ok(allow({...cfg,...change}));
  assert.ok(allow(cfg,{}));
  const person=v.state.residents[0],prior=person.roomId;
  person.roomId=6101;assert.ok(allow());person.roomId=prior;
  v.state.resources.power=1;assert.ok(allow());
  assert.notEqual(decide(v,cfg,record).choice?.action,'move_room');
});
test('专层整理：优先整间移到同类专层，合并与保留原房号两种回执都能续建',()=>{
  for(const merge of [true,false]){
    const {v,record}=mixedRushView(),s=v.state;
    s.digging={floor:37,doneAt:v.serverTime+43200000};
    const original=structuredClone(v),g=decide(v,tidy,record),c=g.choice;
    assert.deepEqual([c.kind,c.action,c.floor,c.id,c.width,c.layout?.dest],['layout','move_room',33,6101,2,32]);
    assert.deepEqual(v,original);
    assert.equal(api.allow(c,api.model(v),tidy,record,null,v.serverTime),'');
    assert.equal(g.rushStatus.mixed,1);
    assert.equal(api.layoutAfter(api.model(v),c),null);
    applyLayoutFixture(s,{type:c.action,roomId:c.id,floor:32,beforeRoomId:null},merge);
    const m=api.model(syncWorldLevel(v));
    assert.ok(api.layoutAfter(m,c));
    const next={rushFloors:api.receipt(m,record,c)},works=api.works(m,tidy,next);
    assert.equal(next.rushFloors.length,4);
    assert.deepEqual([33,32].map(f=>[works.rows.get(f).rush,works.rows.get(f).cells]),[[true,1],[true,4]]);
    assert.deepEqual([31,30].map(f=>next.rushFloors.find(r=>r.floor===f)),record.rushFloors.slice(2));
    const build=decide(v,config,next).choice;
    assert.deepEqual([build.kind,build.type,build.floor,build.col],['build','water',32,6]);
    assert.equal(decide(v,tidy,next).rushStatus.mixed,0);
    assert.deepEqual(api.receipt(m,{rushFloors:record.rushFloors.slice(1)},c),record.rushFloors.slice(1));
  }
});
test('专层整理：下挖中整理四层后，逐笔补齐六格、升满三级，仅休眠有回执的类型',()=>{
  const {v,record}=mixedRushView(),s=v.state;
  s.digging={floor:37,doneAt:v.serverTime+43200000};
  const c=decide(v,tidy,record).choice;
  assert.equal(c.action,'move_room');
  applyLayoutFixture(s,{type:c.action,roomId:c.id,floor:c.layout.dest,beforeRoomId:null},true);
  record.rushFloors=api.receipt(api.model(syncWorldLevel(v)),record,c);
  // 关闭人员补岗，单独验证后续工程。每次模拟完工，并用新回执重算下一步。
  s.resources.parts=1000;s.resources.scrap=100000;
  const policy={...config,sleep:true,sleepProofs:['diner','water'].map(type=>
    ({action:'set_room_sleeping',type,vault:v.vaultNo,at:v.serverTime}))};
  const counts={build:0,upgrade:0,sleep:0};
  for(let i=0;i<26;i++){
    const step=decide(v,policy,record).choice;
    assert.ok(step&&[30,31,32,33].includes(step.floor),step?.title);
    const r=s.rooms.find(r=>r.floor===step.floor&&r.col===2);
    assert.equal(r.type,step.type);
    assert.equal(api.allow(step,api.model(v),policy,record,null,v.serverTime),'');
    counts[step.kind]++;
    if(step.kind==='sleep'){
      assert.equal(r.level,3);assert.notEqual(r.type,'power');r.sleeping=true;
      continue;
    }
    if(step.kind==='upgrade'){
      assert.equal(r.width,6);assert.equal(r.level+1,step.level);r.level++;
    }else{
      assert.equal(step.kind,'build');assert.equal(r.level,1);assert.equal(r.width+2,step.col);r.width++;
    }
    for(const key of ['scrap','parts'])s.resources[key]-=step.cost[key];
    const m=api.model(syncWorldLevel(v));
    record.rushFloors=api.receipt(m,record,step);
    assert.ok(api.works(m,policy,record).rows.get(r.floor).rush);
  }
  assert.deepEqual(counts,{build:15,upgrade:8,sleep:3});
  for(const r of s.rooms.filter(r=>r.floor>=30&&r.floor<=33&&r.col===2))
    assert.deepEqual([r.width,r.level,r.sleeping],[6,3,r.type!=='power']);
});
test('专层整理：没有同类落点时移最小一间到非预留空层，缺少归属时绝不借用人工层',()=>{
  const {v,record}=mixedRushView(),s=v.state;
  record.rushFloors=record.rushFloors.filter(r=>![31,32].includes(r.floor));
  s.rooms=s.rooms.filter(r=>r.id!==6103);
  const c=decide(v,tidy,record).choice;
  assert.deepEqual([c.action,c.id,c.layout?.dest],['move_room',6100,31]);
  applyLayoutFixture(s,{type:c.action,roomId:c.id,floor:31,beforeRoomId:null},false);
  const m=api.model(syncWorldLevel(v)),next=api.receipt(m,record,c);
  assert.deepEqual(next.map(r=>r.floor).sort(),[30,31,33]);
  assert.deepEqual(JSON.parse(next.find(r=>r.floor===33).signature),[[6101,'water',2,2,1,false]]);
  assert.deepEqual(JSON.parse(next.find(r=>r.floor===31).signature),[[6100,'power',2,1,1,false]]);
});
test('专层整理：保护、授权、岗位、在建、库存、归属或报价变化均不提交，其他层可继续',()=>{
  const {v,record}=mixedRushView(),c=decide(v,tidy,record).choice;
  assert.equal(c.action,'move_room');
  for(const change of [{build:false},{optimize:false},{worldStaff:false},{worldLife:false},{growthMode:'balanced'},
      {protectedFloors:[32]},{protectedFloors:[33]}]){
    const cfg={...tidy,...change};
    assert.ok(api.allow(c,api.model(v),cfg,record,null,v.serverTime));
    assert.notEqual(decide(v,cfg,record).choice?.action,'move_room');
  }
  for(const mutate of [
    (r,s,rec)=>rec.rushFloors.shift(),(r,s,rec)=>rec.rushFloors[1].vault++,
    (r,s,rec)=>rec.campaign={roles:[{original:6101}]},(r,s)=>s.residents[0].roomId=r.id,
    r=>r.upgradeQueuedAt=v.serverTime,r=>r.builtAt=v.serverTime+1000,r=>r.sleeping=true,r=>r.stored=1,
    r=>r.invested=null,r=>r.locked=true,r=>r.unpowered=true,r=>r.damaged=true,r=>r.separate=true,
    r=>r.incident={kind:'fire'},r=>r.level=2,r=>r.width=5]){
    const w=structuredClone(v),rec=structuredClone(record);
    mutate(w.state.rooms.find(r=>r.id===6102),w.state,rec);
    assert.ok(api.allow(c,api.model(syncWorldLevel(w)),tidy,rec,null,w.serverTime));
  }
  for(const change of [{id:6100},{action:'split_room'},{cost:{scrap:1,parts:0}},{level:3},{score:c.score+1}])
    assert.ok(api.allow({...c,...change},api.model(v),tidy,record,null,v.serverTime));
  assert.ok(api.allow(c,api.model(v),tidy,record,{},v.serverTime));
  const g=decide(v,config,record);
  assert.equal(g.choice.kind,'build');
  assert.notEqual(g.choice.floor,33);
  assert.match(api.summary(api.model(v),api.works(api.model(v),config,record),g,config),/混建/);
});
test('专层整理：六格三种房型按回执逐次重算，移动后不会来回搬',()=>{
  const {v,record}=mixedRushView(),s=v.state;
  addWorldFacility(v,'diner',33,{id:6105,width:3,col:5,level:2,invested:{scrap:3000,parts:0},sleeping:false});
  record.rushFloors[0]=rushRecord(v).rushFloors[0];
  const moves=[];
  for(let i=0;i<2;i++){
    const c=decide(v,tidy,record).choice;
    assert.equal(c.action,'move_room');
    moves.push([c.id,c.width,c.layout.dest]);
    applyLayoutFixture(s,{type:c.action,roomId:c.id,floor:c.layout.dest,beforeRoomId:null},false);
    record.rushFloors=api.receipt(api.model(syncWorldLevel(v)),record,c);
  }
  assert.deepEqual(moves,[[6101,2,32],[6105,3,31]]);
  const after=decide(v,tidy,record);
  assert.equal(after.rushStatus.mixed,0);
  assert.notEqual(after.choice?.action,'move_room');
  assert.deepEqual(s.rooms.filter(r=>r.floor===31&&r.col>=2).map(r=>[r.col,r.level,r.width]),[[2,1,2],[4,2,3]]);
});
test('专层整理：同类放不下也没有空层时不碰预留，仍可续建或下挖',()=>{
  const {v,record}=mixedRushView(),s=v.state;
  s.rooms.find(r=>r.id===6102).width=5;
  record.rushFloors[1]=rushRecord(v,32).rushFloors[0];
  const m=api.model(syncWorldLevel(v)),works=api.works(m,tidy,record);
  assert.deepEqual([...works.reserve].sort(),[34,35,36]);
  assert.equal(decide(v,tidy,record).rushStatus.mixed,1);
  assert.notEqual(decide(v,tidy,record).choice?.kind,'layout');
  assert.equal(api.rush(m,works,tidy,m.demand,{scrap:200000,parts:400},api.level(m))[0].room.floor,32);
  assert.equal(decide(v,{...config,build:false,upgrade:false},record).choice?.kind,'dig');
});

test('专层整理：回执中房号、投入、存量、等级或人员变化时保留两层旧记录',()=>{
  const {v,record}=mixedRushView(),c=decide(v,tidy,record).choice;
  assert.equal(c.action,'move_room');
  applyLayoutFixture(v.state,{type:c.action,roomId:c.id,floor:32,beforeRoomId:null},true);
  for(const mutate of [r=>r.id=9300,r=>r.level++,r=>r.width--,r=>r.invested.scrap--,r=>r.invested.parts++,r=>r.stored++,
    r=>r.separate=true,(r,s)=>s.residents[0].roomId=r.id,(r,s)=>s.rooms.find(x=>x.id===6100).invested.scrap--]){
    const w=structuredClone(v);
    mutate(w.state.rooms.find(r=>r.id===6102),w.state);
    const m=api.model(syncWorldLevel(w));
    assert.equal(api.layoutAfter(m,c),null);
    assert.deepEqual(api.receipt(m,record,c),record.rushFloors);
  }
});

test('专层接续：第二格在开工或完工时合并，重载后仍能逐格补齐并认领下一笔',()=>{
  for(const timing of ['finish','immediate','newId']){
    const v=shelter(),s=v.state,first=decide(v).choice;
    let record=begin(v,first);
    const room=s.rooms.at(-1);room.builtAt=0;
    for(let col=3;col<=7;col++){
      const next=decide(v,config,record).choice;
      assert.deepEqual([next?.kind,next?.type,next?.floor,next?.col],['build',first.type,first.floor,col],timing+' '+col);
      if(timing==='finish')s.rooms.push({...room,width:1,col,id:7000+col,builtAt:v.serverTime+600000});
      else {room.width++;if(timing==='newId')room.id=7000+col;}
      record=JSON.parse(JSON.stringify({rushFloors:api.receipt(api.model(v),record,next)}));
      if(timing==='finish'){s.rooms.pop();room.width++;}
      const row=api.works(api.model(v),config,record).rows.get(first.floor);
      assert.equal(row.rush,true,timing+' '+col);assert.equal(row.cells,col-1);
    }
  }
});
test('专层接续：旧回执只接纳同层同级相邻合并，人工增格、换房、改级和保护仍拦截',()=>{
  const v=shelter(),a=addWorldFacility(v,'water',33,{id:6101}),b=addWorldFacility(v,'water',33,{id:6102,col:3});
  const record=rushRecord(v);v.state.rooms.pop();a.width=2;
  const allowed=(cfg=config,r=record)=>api.works(api.model(v),cfg,r).rushSites.some(s=>s.floor===33);
  assert.ok(allowed());a.id=b.id;assert.ok(allowed());
  for(const change of [{width:3},{level:2},{type:'power'},{separate:true},{locked:true},{stored:1},{damaged:true},{sleeping:true},{id:7999}]){
    const original={...a};Object.assign(a,change);assert.equal(allowed(),false,JSON.stringify(change));
    for(const k of Object.keys(change))if(!(k in original))delete a[k];Object.assign(a,original);
  }
  assert.equal(allowed({...config,protectedFloors:[33]}),false);
  assert.equal(allowed(config,{rushFloors:[{...record.rushFloors[0],signature:'invalid'}]}),false);
  assert.equal(allowed(config,{rushFloors:[{...record.rushFloors[0],vault:v.vaultNo+1}]}),false);
  v.state.residents.at(-1).roomId=a.id;assert.equal(allowed(),false);
});
test('专层接续：先补最接近整层的同类，整层升二级再升三级，费用和开关独立核对',()=>{
  const v=shelter(),s=v.state;
  s.resources.parts=500;
  addWorldFacility(v,'power',30,{width:6,level:3}); // 保证两级升级都还有追级缺口。
  const a=addWorldFacility(v,'water',33,{width:5}),b=addWorldFacility(v,'diner',32,{width:2});
  const rec=()=>({rushFloors:[...rushRecord(v).rushFloors,...rushRecord(v,32).rushFloors]});
  const cfg={...config,dig:false};
  let c=decide(v,cfg,rec()).choice;
  assert.deepEqual([c.floor,c.type,c.col],[33,'water',7]);
  a.width=6;
  c=decide(v,cfg,rec()).choice;
  assert.deepEqual([c.floor,c.type,c.col],[32,'diner',4]);
  b.builtAt=v.serverTime+600000;
  let record=rec();
  for(const level of [2,3]){
    c=decide(v,cfg,record).choice;
    assert.deepEqual([c.kind,c.id,c.level,c.cost.scrap,c.cost.parts],['upgrade',a.id,level,level===2?1500:3600,level===2?0:90]);
    assert.notEqual(decide(v,{...cfg,upgrade:false},record).choice?.kind,'upgrade');
    if(level===3){s.resources.parts=89;assert.notEqual(decide(v,cfg,record).choice?.id,a.id);s.resources.parts=500;}
    a.level=level;record={rushFloors:api.receipt(api.model(v),record,c)};
  }
  assert.notEqual(decide(v,cfg,record).choice?.id,a.id);
});
test('专层接续：下挖期间仍可升级和休眠已升满的空层，同层在建或缺回执不操作',()=>{
  const v=shelter(),s=v.state;
  const room=addWorldFacility(v,'water',33,{level:2,width:6,sleeping:false});
  s.resources.parts=500;s.digging={floor:37,doneAt:v.serverTime+43200000};
  const cfg={...config,sleep:true,sleepProof:{action:'set_room_sleeping',type:'water',vault:v.vaultNo,at:v.serverTime}};
  const initial=decide(v,cfg,rushRecord(v)),upgrade=initial.choice;
  assert.equal(initial.progress.remaining,2);
  assert.equal(initial.progress.committed-initial.progress.score,3);
  assert.equal(initial.target,initial.progress.level+2);
  assert.equal(initial.progress.next,1023,'报表仍显示实际下一级');
  const fixed=api.develop(api.model(v),{...cfg,sleep:false},rushRecord(v),initial.progress.level+1,'production');
  assert.equal(fixed.choice,undefined);
  assert.match(fixed.reason,/在途/);
  assert.deepEqual([upgrade?.kind,upgrade?.level],['upgrade',3]);
  room.level=3;
  addWorldFacility(v,'power',32,{builtAt:v.serverTime+600000});
  const record=rushRecord(v),pick=(p=cfg)=>decide(v,p,record).choice;
  assert.equal(pick()?.kind,'sleep');assert.notEqual(pick({...cfg,sleepProof:null})?.kind,'sleep');
  room.upgradeAt=v.serverTime+3600000;assert.notEqual(pick()?.kind,'sleep');
});
test('大世界持续追级：在途已够跨级时继续下挖，仍按实际等级解锁并遵守固定终点',()=>{
  for(const growthMode of ['rush','balanced']){
    const v=shelter(),cfg={...config,growthMode,build:false,upgrade:false};
    addWorldFacility(v,'power',31,{width:5,level:3,builtAt:v.serverTime+600000});
    const g=decide(v,cfg),p=g.progress;
    assert.ok(p.committed>=p.next);
    assert.equal(g.target,p.level+2);
    assert.equal(g.choice?.kind,'dig');
    assert.ok(g.choice.unitCost>0&&Number.isFinite(g.choice.unitCost));
    assert.equal(api.develop(api.model(v),cfg,{},p.level+1,'production').choice,undefined);
    assert.equal(api.develop(api.model(v),cfg,{},p.level+2,'production').choice?.kind,'dig');
    assert.equal(decide(v,{...cfg,dig:false}).choice,undefined);
    assert.equal(decide(v,{...cfg,protectedFloors:[37]}).choice,undefined);
    assert.equal(decide(v,{...cfg,growthMode:'economy'}).choice,undefined);
    assert.match(api.summary(api.model(v),api.works(api.model(v),cfg,{}),g,cfg),/在途.*继续追/);
  }
});
test('极寒前施工：储电可覆盖等待期、整个高峰和缓冲时补层，低电量、临峰、跨峰升级不放行',()=>{
  const v=shelter(),s=v.state,h=3600000;
  const room=addWorldFacility(v,'water',33,{width:3}),pick=()=>decide(v,{...config,dig:false},rushRecord(v)).choice;
  const cold=v.env.disaster={type:'deep_freeze',prepEndsAt:v.serverTime+10*h,peakEndsAt:v.serverTime+15*h};
  s.resources.power=15000;
  const c=pick();assert.deepEqual([c?.kind,c?.floor,c?.col],['build',33,5]);
  s.resources.power=2500;assert.equal(pick(),undefined);
  s.resources.power=15000;cold.prepEndsAt=v.serverTime+h;assert.equal(pick(),undefined);
  cold.prepEndsAt=v.serverTime+5*h;room.width=6;
  assert.notEqual(pick()?.kind,'upgrade');
  cold.prepEndsAt=v.serverTime;assert.equal(pick(),undefined);
});
test('极寒前施工：常态供电有余而高峰产量不足，逐项核实新增和未完工用电',()=>{
  const v=shelter(),s=v.state,h=3600000;
  addWorldFacility(v,'water',33,{width:3});
  v.env.disaster={type:'deep_freeze',prepEndsAt:v.serverTime+10*h,peakEndsAt:v.serverTime+15*h};
  for(const p of s.residents)if([1,5,9,13,17,21].includes(p.roomId))p.roomId=null;
  const record=rushRecord(v),pick=(cfg={},r=record)=>decide(v,{...config,dig:false,...cfg},r);
  const m=api.model(v);
  assert.ok(m.production.power>1.2*(m.demand.power+1)&&m.production.power<1.6*m.demand.power);
  s.resources.power=Math.ceil((m.demand.power+1)*(10+5*1.6+2));
  assert.equal(pick().choice?.kind,'build');assert.equal(pick().freezeReserve,s.resources.power);
  for(const cfg of [{worldClaims:false},{protectedFloors:[33]},{budgetMode:'daily',scrapLimit:1},{build:false}])
    assert.equal(pick(cfg).choice,undefined,JSON.stringify(cfg));
  assert.equal(pick({},{}).choice,undefined,'没有专层回执不能借极寒例外开新层');
  s.resources.power--;assert.equal(pick().choice,undefined);s.resources.power++;
  addWorldFacility(v,'water',31,{width:2,builtAt:v.serverTime+600000});
  assert.equal(pick().choice,undefined);
  s.resources.power+=40;assert.equal(pick().choice?.kind,'build');
  for(const p of s.residents)if(p.roomId===25)p.roomId=null;
  assert.equal(pick().choice,undefined,'常态供电也不够时不能只看库存');
});
test('极寒前施工：足额现货才允许无额外耗电的下挖，保护、授权、额度和临峰仍有效',()=>{
  const v=shelter(),s=v.state,h=3600000,cold=v.env.disaster={type:'deep_freeze',prepEndsAt:v.serverTime+10*h,peakEndsAt:v.serverTime+15*h};
  const pick=(cfg={})=>decide(v,{...config,build:false,upgrade:false,...cfg}).choice;
  s.resources.power=15000;
  assert.equal(pick()?.kind,'dig');
  for(const cfg of [{protectedFloors:[37]},{worldClaims:false},{dig:false},{budgetMode:'daily',scrapLimit:18821},{scrapReserve:20000}])
    assert.equal(pick(cfg),undefined,JSON.stringify(cfg));
  s.resources.power=1000;assert.equal(pick(),undefined);
  s.resources.power=15000;cold.prepEndsAt=v.serverTime+2*h;assert.equal(pick(),undefined);
});
test('专层接续：升级完工时同级合并仍归属原层，不接受同时改了别的格',()=>{
  const v=shelter(),room=addWorldFacility(v,'water',33,{width:3,level:2});
  addWorldFacility(v,'water',33,{id:6250,col:5,width:3});
  const record=rushRecord(v),choice=decide(v,{...config,dig:false},record).choice;
  assert.deepEqual([choice.kind,choice.id,choice.level],['upgrade',6250,2]);
  v.state.rooms.pop();room.id=6250;room.width=6;
  assert.deepEqual(api.receipt(api.model(v),record,choice)[0].signature,JSON.stringify([[6250,'water',2,6,2,false]]));
  room.width=5;
  assert.deepEqual(api.receipt(api.model(v),record,choice),record.rushFloors);
});
test('专层接续：已开工时优先下挖再排长升级，库存刚够下挖时不先花掉',()=>{
  const v=shelter(),s=v.state;
  addWorldFacility(v,'water',33,{width:6});
  const rec=rushRecord(v);
  assert.equal(decide(v,config,rec).choice?.kind,'upgrade');
  const busy=addWorldFacility(v,'power',31,{builtAt:v.serverTime+600000});
  assert.equal(decide(v,config,rec).choice?.kind,'dig');
  s.digging={floor:37,doneAt:v.serverTime+3600000};
  assert.equal(decide(v,config,rec).choice?.kind,'upgrade');
  s.digging=null;busy.builtAt=0;
  s.resources.scrap=18822+100+40;
  assert.equal(decide(v,config,rec).choice?.kind,'dig');
});
test('专层续建：富余时补齐同类，额度紧时按报价另开空层，旧专层不混建',()=>{
  const v=shelter(),s=v.state;
  const signatures=[];
  for(const [floor,width] of [[32,5],[33,1]]){
    addWorldFacility(v,'water',floor,{width,level:1});
    const signature=api.works(api.model(v),config,{}).rows.get(floor).signature;
    signatures.push({vault:v.vaultNo,floor,signature});
  }
  const record={rushFloors:signatures},m=api.model(syncWorldLevel(v)),works=api.works(m,config,record);
  const choose=scrap=>api.rush(m,works,config,m.demand,{scrap,parts:500},api.level(m))[0];
  assert.ok(api.cost('water',s.rooms).scrap>api.cost('storage',s.rooms).scrap);
  const merge=choose(200000),cheap=choose(500);
  assert.deepEqual([merge.room.floor,merge.room.type,merge.merge],[32,'water',true]);
  assert.deepEqual([cheap.room.floor,cheap.room.type,cheap.merge],[31,'storage',false]);
  const fallback=choose(300);
  assert.deepEqual([fallback.kind,fallback.room.id,fallback.cost.scrap],['upgrade',8133,250]);
  assert.equal(choose(249),undefined);
});
test('生产配套：两层无热源回收站择优，扣调岗后增产，整批入仓覆盖工程费',()=>{
  const v=worldProductionFloorView(),s=v.state,before=structuredClone(v),m=api.model(before),g=decide(v,productive);
  assert.deepEqual(v,before);
  assert.deepEqual([g.choice.type,g.choice.floor,g.choice.col,g.choice.cost.scrap],['cooling_tower',32,6,650]);
  assert.match(g.reason,/同层增产 8%.*净废料 \+10.21.*净电 -0.5.*净水 -8.4/);
  const built=addWorldFacility(v,'cooling_tower',32,{id:9300,col:6,builtAt:v.serverTime+480000});
  s.resources.scrap-=650;
  assert.notEqual(decide(v,productive).choice?.type,'cooling_tower');
  built.builtAt=0;
  const shift=decide(v,productive).choice;
  assert.equal(shift.room,built.id);
  s.residents.find(p=>p.id===shift.id).roomId=shift.room;
  const after=api.model(v);
  assert.ok(api.net(after)>api.net(m)+10);
  assert.ok(after.production.water>=after.demand.water*1.2);
  assert.equal(after.demand.power-m.demand.power,.5);
  assert.ok(api.plan(after,productive,{}).baseline.thirdScrap>api.plan(m,productive,{}).baseline.thirdScrap);
});
test('生产配套：保护、调岗授权、预算、无候选和满仓不会触发回收层加塔',()=>{
  const v=worldProductionFloorView(),s=v.state;
  const next=(cfg={})=>decide(v,{...productive,...cfg}).choice;
  const blocked=cfg=>assert.notEqual(next(cfg)?.floor,32);
  for(const cfg of [{protectedFloors:[32]},{worldLife:false},{worldStaff:false},{build:false},
      {budgetMode:'daily',scrapLimit:10550+649,partsLimit:45}])blocked(cfg);
  assert.equal(next({budgetMode:'daily',scrapLimit:10550+650,partsLimit:45}).floor,32);
  const money=s.resources.scrap;s.resources.scrap=api.model(v).caps.scrap;blocked({});s.resources.scrap=money;
  for(const person of s.residents)person.locked=true;
  blocked({});
});
test('生产配套：在岗一级塔续建不抢第二名工人，三格封顶，休眠和空岗不叠建',()=>{
  const v=worldProductionFloorView(),s=v.state,room=s.rooms.find(r=>r.id===8132);
  room.width=3;
  const crew=s.residents.filter(p=>p.roomId===8132);
  for(const p of crew){p.stats.end=10;p.xp=7203;p.hp=443;p.locked=true;}
  const tower=addWorldFacility(v,'cooling_tower',32,{id:9300,col:5});
  crew[6].roomId=tower.id;crew[7].roomId=1000;
  for(const p of s.residents)p.locked=true;
  const next=()=>decide(v,productive).choice;
  let choice=next();
  assert.deepEqual([choice?.type,choice?.floor,choice?.col,choice?.cost.scrap],['cooling_tower',32,6,780]);
  tower.sleeping=true;assert.notEqual(next()?.type,'cooling_tower');tower.sleeping=false;
  crew[6].roomId=1000;assert.notEqual(next()?.type,'cooling_tower');crew[6].roomId=tower.id;
  tower.width=2;choice=next();
  assert.deepEqual([choice?.type,choice?.floor,choice?.col,choice?.cost.scrap],['cooling_tower',32,7,910]);
  tower.width=3;room.width=2;tower.col=4;crew[4].roomId=crew[5].roomId=1001;
  assert.equal(api.model(v).floors.find(f=>f.floor===32).boost,.24);
  assert.notEqual(next()?.type,'cooling_tower');
});
test('生产配套：工坊转炉节料，原岗留人，锁定、原岗预留、目标达成与禁用优化时不调',()=>{
  const v=shelter(),s=v.state,cfg={...productive,build:false,steelTarget:10};
  const room=addWorldFacility(v,'workshop',31,{level:2});
  for(const p of s.residents.slice(5,7)){p.roomId=room.id;p.stats.int=6;p.stats.str=6;}
  const next=(extra={},record={})=>decide(v,{...cfg,...extra},record).choice;
  const step=next();
  assert.deepEqual([step.kind,step.id,step.from,step.room],['assign',6,room.id,2001]);
  assert.match(step.reason,/每件投料 6 → 4/);
  for(const extra of [{optimize:false},{worldStaff:false},{protectedFloors:[26]},{protectedFloors:[31]}])
    assert.notEqual(next(extra)?.from,room.id);
  assert.notEqual(next({},{campaign:{roles:[{id:199,original:room.id}]}})?.from,room.id);
  s.resources.parts=130;assert.notEqual(next()?.from,room.id);s.resources.parts=26;
  s.residents[5].locked=s.residents[6].locked=true;assert.notEqual(next()?.from,room.id);
  s.residents[5].locked=s.residents[6].locked=false;
  const m=api.model(v);s.residents[5].roomId=2001;
  const after=api.model(v);assert.ok(after.production.parts>m.production.parts&&api.net(after)>api.net(m)+1.5);
  assert.notEqual(next()?.from,room.id);
});
test('主动配套：食物余量不足三成，温室先补相邻空岗，无邻居时才建餐厅，回读后不重复',()=>{
  for(const partner of ['diner','water',null]){
    const v=greenhouseFloor(),s=v.state;
    const attach=()=>addWorldFacility(v,partner||'diner',31,{id:8991,col:3});
    if(partner)attach();
    const before=api.model(syncWorldLevel(v));
    assert.ok(before.production.food>1.2*before.demand.food&&before.production.food<1.3*before.demand.food);
    if(!partner){
      const g=decide(v,productive),c=g.choice;
      assert.deepEqual([c?.kind,c?.floor,c?.col,c?.type],['build',31,3,'diner'],g.reason);
      assert.match(g.reason,/温室产量 \+15%.*食物 \+/);
      assert.equal(api.allow(c,api.model(v),productive,{},null,v.serverTime),'');
      attach();
    }
    const c=decide(v,productive).choice;
    assert.deepEqual([c?.kind,c?.room],['assign',8991],c?.title);
    assert.match(c.reason,/温室产量 \+15%/);
    s.residents.find(p=>p.id===c.id).roomId=c.room;
    const after=api.model(v);
    assert.ok(after.production.food>before.production.food);
    assert.ok(after.production.water>=1.2*after.demand.water);
    assert.ok(Math.abs(after.rooms.find(r=>r.id===8131).rate/before.rooms.find(r=>r.id===8131).rate-1.15)<1e-9);
    assert.doesNotMatch(decide(v,productive).choice?.title||'',/温室产量|新建餐厅/);
  }
});
test('主动配套：食物充足、停岗、保护、关优化、施工中、预算不足时不为温室花费',()=>{
  for(const key of ['full','idle','protected','off','life','staff','busy','budget','power','adjacent']){
    const v=greenhouseFloor(),s=v.state,cfg={...productive};
    if(key==='full')s.rooms.find(r=>r.id===14).level=3;
    if(key==='idle')s.residents.at(-1).roomId=null;
    if(key==='protected')cfg.protectedFloors=[31];
    if(key==='off')cfg.optimize=false;
    if(key==='life')cfg.worldLife=false;
    if(key==='staff')cfg.worldStaff=false;
    if(key==='busy')s.rooms.find(r=>r.id===8131).upgradeAt=v.serverTime+60000;
    if(key==='budget')cfg.scrapReserve=s.resources.scrap;
    if(key==='power')s.resources.power=1;
    if(key==='adjacent')addWorldFacility(v,'water',31,{id:8991,col:3,sleeping:true});
    const g=decide(v,cfg);
    assert.ok(!(g.choice?.floor===31&&['diner','water'].includes(g.choice.type)),key);
  }
});
test('主动配套：建设预测显示工坊在制、科技、接收层、空岗和可补位置，保护层不列为可建',()=>{
  const v=activeGearFactory(),s=v.state,r=s.rooms.find(r=>r.id===8132);
  const report=(cfg=gearRush)=>{
    const m=api.model(syncWorldLevel(v));
    return api.facilities(m,cfg,api.plan(m,cfg,{}),decide(v,cfg));
  };
  r.craft={tier:6,doneAt:v.serverTime+60000};
  assert.match(report(),/32 层武器工坊.*制作中.*完工/);
  r.craft=null;
  assert.match(report(),/32 层武器工坊.*改装台.*接收层/);
  assert.match(report({...gearRush,protectedFloors:[32]}),/32 层武器工坊.*保护/);
  v.env.unlockedTechs=v.env.unlockedTechs.filter(t=>t!=='tech_mod_bench');
  assert.match(report(),/32 层武器工坊.*改装台.*科技/);
  const a=greenhouseFloor(),text=()=>{const m=api.model(syncWorldLevel(a));return api.facilities(m,productive,api.plan(m,productive,{}));};
  assert.match(text(),/31 层水培温室.*第 3 列.*餐厅/);
  addWorldFacility(a,'water',31,{id:8991,col:3});
  assert.match(text(),/31 层水培温室.*净水站.*未生效/);
  a.state.residents[12].roomId=8991;
  assert.doesNotMatch(text(),/31 层水培温室.*未生效/);
});
test('主动配套：远期极寒重算过热分流的储电，储电不足禁止拆炉',()=>{
  const v=hotSmelterView(),cfg={...productive,protectedFloors:[31]};
  v.env.disaster={type:'deep_freeze',prepEndsAt:v.serverTime+36*3600000,peakEndsAt:v.serverTime+41*3600000};
  const g=decide(v,cfg);
  assert.equal(g.choice?.layout?.divert,true,g.reason);
  assert.ok(g.freezeReserve>0);
  v.state.resources.power=1;
  assert.notEqual(decide(v,cfg).choice?.layout?.divert,true);
});
test('生产配套：满员炉缺件时反向补电站，完工后补岗，原有直供不会重复建',()=>{
  const v=shelter(),s=v.state,cfg={...productive,steelTarget:10};
  s.rooms.find(r=>r.id===2001).width=1;s.resources.parts=0;
  s.residents.at(-1).roomId=addWorldFacility(v,'drone_bay',33).id;
  for(const p of s.residents.slice(0,2)){p.stats.str=4;p.outfitId=null;}
  const next=(extra={})=>decide(v,{...cfg,...extra}).choice;
  const m=api.model(v),step=next();
  assert.deepEqual([step.type,step.floor,step.col],['power',26,3]);
  assert.notEqual(next({protectedFloors:[26]})?.type,'power');
  assert.notEqual(next({steelTarget:0})?.type,'power');
  const power=addWorldFacility(v,'power',26,{col:3});
  const staff=next();
  assert.equal(staff.room,power.id);
  s.residents.find(p=>p.id===staff.id).roomId=power.id;
  const after=api.model(v);
  assert.ok(Math.abs(after.production.parts/m.production.parts-1.2)<1e-9);
  assert.ok(after.production.power>m.production.power);
  assert.notEqual(next()?.type,'power');
});
test('生产配套：双向邻接优先、已有加成不重算，杂房避开制作工坊和炉尾',()=>{
  const v=shelter(),s=v.state;
  for(const [i,type] of ['radar_station','hydroponics','drone_bay','tailor'].entries()){
    const r=addWorldFacility(v,type,30+i);
    if(i<3)s.residents[10+i].roomId=r.id;
  }
  const choose=type=>{
    const m=api.model(syncWorldLevel(v)),works=api.works(m,productive,{});
    return api.worldSite(works,new Map(m.floors.map(h=>[h.floor,h])),type);
  };
  for(const [type,floor] of [['surface_turret',30],['water',31],['storage',32],['mod_bench',33]]){
    const site=choose(type);assert.equal(site.floor,floor);assert.ok(site.linked);
  }
  v.state.residents[10].roomId=null;assert.ok(!choose('surface_turret').linked);
  s.rooms.find(r=>r.id===8131).col=3;
  s.residents[14].roomId=addWorldFacility(v,'diner',31,{id:9370}).id;
  assert.ok(!choose('water').linked);
  const open=worldProductionFloorView(),air=decide(open,{...productive,worldPriority:'air_scrubber'}).choice;
  assert.equal(air.type,'air_scrubber');assert.equal(air.col,2);
  assert.ok(air.floor>=36&&air.floor<=40);
});
test('整体布局：基础房先续同类，避开无增益的混建，保留配套和唯一保供位置',()=>{
  for(const [type,other] of [['water','power'],['power','diner'],['diner','water']]){
    const v=shelter(),first=addWorldFacility(v,other,30,{width:2});
    const pick=(floors,policy=productive)=>{
      const m=api.model(syncWorldLevel(v)),w=api.works(m,policy,{});
      w.sites=w.sites.filter(s=>floors.includes(s.floor));
      const site=api.site(w,type,w.sites),advanced=api.worldSite(w,new Map(m.floors.map(h=>[h.floor,h])),type);
      assert.equal(advanced.floor,site.floor);
      return site.floor;
    };
    assert.equal(pick([30,31]),31,type);
    assert.equal(pick([30,31],{...productive,optimize:false}),30);
    assert.equal(pick([30]),30);
    const tail=addWorldFacility(v,type,30,{id:8320,col:4,width:2,level:1});
    addWorldFacility(v,type,32,{level:1});
    assert.equal(pick([30,31,32]),32);
    v.state.rooms=v.state.rooms.filter(r=>r!==tail);
    addWorldFacility(v,type,33,{width:5,level:3});
    assert.equal(pick([30,31,32,33]),33);
    first.type=type==='power'?'smelter':'hydroponics';
    v.state.residents[1].roomId=first.id;
    assert.equal(pick([30,31,32,33]),30);
  }
});
test('整体布局：楼层报告区分基础供给混建、普通层和有效配套，不擅自接管',()=>{
  const {v,record}=mixedRushView(),s=v.state;
  const base=s.rooms.find(r=>r.id===6103);
  s.rooms.push({...base,id:9810,type:'water',col:4});
  record.rushFloors=record.rushFloors.filter(r=>r.floor!==31);
  const greenhouse=addWorldFacility(v,'hydroponics',30,{id:9811,col:4});
  s.residents[1].roomId=greenhouse.id;s.residents[2].roomId=6104;
  const m=api.model(syncWorldLevel(v)),w=api.works(m,tidy,record);
  const report=api.report(m,w,record),g=decide(v,tidy,record);
  assert.equal(g.space.supplyMix,12); // 原夹具另有十层满格、有人值班的基础供给。
  assert.equal(g.space.idleSupplyMix,2);
  assert.deepEqual(g.space.idleSupplyFloors,[31,33]);
  assert.match(report,/31 层 · [^\n]*基础供给混建[^\n]*无专层回执/);
  assert.match(report,/33 层 · [^\n]*混建待整理/);
  assert.match(report,/30 层 · [^\n]*温室产量 \+15%/);
  assert.doesNotMatch(report,/30 层 · [^\n]*基础供给混建/);
  assert.equal(w.rows.get(31).tracked,false);
});
test('配套选址：新工坊留出改装台位置和热量，已有可用改装台时两侧都能用',()=>{
  const v=worldLayoutView(),s=v.state;
  v.env.unlockedTechs.push('tech_mod_bench');
  const medical=addWorldFacility(v,'medbay',36,{width:5});
  const step=decide(v,armament).choice;
  assert.deepEqual([step.type,step.floor,step.col],['armory',37,2]);
  assert.equal(api.allow(step,api.model(v),armament,{},null,v.serverTime),'');
  const place=(type,floors)=>{
    const m=api.model(syncWorldLevel(v)),w=api.works(m,armament,{});
    return api.site(w,type,w.sites.filter(x=>floors.includes(x.floor)));
  };
  assert.equal(place('tailor',[36]).floor,36);
  medical.width=1;medical.col=3;
  const hot=addWorldFacility(v,'munitions_plant',36,{id:9005,level:2});
  addWorldFacility(v,'storage',35);
  assert.equal(place('tailor',[35,36]).floor,35);
  hot.level=1;hot.type='armory';medical.type='mod_bench';
  assert.equal(place('tailor',[36,37]).floor,36);
  const m=api.model(syncWorldLevel(v)),w=api.works(m,armament,{});
  assert.match(api.worldSite(w,new Map(m.floors.map(r=>[r.floor,r])),'tailor').linked,/改装台/);
});
test('配套选址：同层冷却加成不会挤掉工坊、炉和温室的配套，有左邻或唯一落点时仍可建',()=>{
  for(const [anchor,partner] of [['armory','mod_bench'],['tailor','mod_bench'],['smelter','power'],['hydroponics','water']]){
    const v=worldLayoutView(),s=v.state;
    const tower=addWorldFacility(v,'cooling_tower',36);
    const main=addWorldFacility(v,anchor,36,{id:9200,col:3});
    s.residents[1].roomId=tower.id;s.residents[2].roomId=main.id;
    const choose=(type,floors)=>{
      const m=api.model(syncWorldLevel(v)),w=api.works(m,armament,{});
      w.sites=w.sites.filter(r=>floors.includes(r.floor));
      return api.worldSite(w,new Map(m.floors.map(h=>[h.floor,h])),type);
    };
    const type=anchor==='hydroponics'?'smelter':'hydroponics';
    assert.equal(choose(type,[36,37]).floor,37,anchor);
    assert.equal(choose(type,[36]).floor,36,anchor);
    assert.ok(choose(partner,[36,37]).linked,anchor);
    main.col=4;
    const paired=addWorldFacility(v,partner,36,{id:9201,col:3});
    if(partner!=='mod_bench')s.residents[3].roomId=paired.id;
    assert.equal(choose(type,[36,37]).floor,36,anchor);
  }
});
test('配套选址：增产塔有回本的其他选址时让出工坊邻位，其他层不回本时仍可增产',()=>{
  const v=worldProductionFloorView(),s=v.state;
  addWorldFacility(v,'armory',32,{id:9132,level:3,col:6});
  v.env.unlockedTechs.push('tech_mod_bench');
  const crew=s.residents.filter(p=>p.roomId%4===0&&p.roomId<41).slice(0,6);
  const origins=crew.map(p=>p.roomId);
  for(const p of crew)p.roomId=8131;
  const next=cfg=>decide(v,{...productive,...cfg}).choice;
  const c=next();
  assert.deepEqual([c.type,c.floor,c.col],['cooling_tower',31,6]);
  assert.equal(next({protectedFloors:[31]}).floor,32);
  crew.forEach((p,i)=>p.roomId=origins[i]);
  assert.equal(next().floor,32);
});
test('配套选址：二级堆升档需要塔时留出末格，不需要时仍能同区续建',()=>{
  const v=worldLayoutView(),s=v.state;
  addWorldFacility(v,'storage',37);
  const reactor=addWorldFacility(v,'fusion_reactor',36,{level:2});
  addWorldFacility(v,'workshop',36,{id:9020,col:3,width:4});
  s.residents[2].roomId=reactor.id;
  const place=()=>{
    const m=api.model(syncWorldLevel(v)),w=api.works(m,rich,{});
    return api.site(w,'medbay',w.sites.filter(x=>[36,37].includes(x.floor))).floor;
  };
  assert.equal(place(),37);
  reactor.level=1;
  assert.equal(place(),36);
});
function soleTowerDonor(v){
  for(const p of v.state.residents)if(![8131,8132].includes(p.roomId))p.locked=true;
  Object.assign(v.state.residents.find(p=>p.id===56),{locked:false,roomId:8131});
}
test('改造备选：接收层占用唯一可调塔工时改用普通空层，仍逐步复核人员和回本',()=>{
  const v=worldLayoutView();
  soleTowerDonor(v);
  const g=decide(v,productive),c=g.choice;
  assert.deepEqual([c.action,c.floor,c.layout?.dest],['split_room',32,33]);
  assert.match(g.reason,/7 天净增 295 废料/);
  assert.equal(api.allow(c,api.model(v),productive,{},null,v.serverTime),'');
  assert.equal(decide(v,{...productive,protectedFloors:[33]}).choice.layout.dest,34);
  const after=layoutReceipt(v,c);
  const move=decide(v,productive,after).choice;
  assert.deepEqual([move.action,move.layout.dest],['move_room',33]);
  for(const p of v.state.residents)if(p.roomId===8131)p.locked=true;
  assert.equal(decide(v,productive,after).choice.action,'auto_merge');
});
test('改造备选：六连同产量先看整批入仓，第一层七天未回本可改另一层，两层都亏时不拆',()=>{
  const v=worldLayoutView(),s=v.state,a=s.rooms.find(r=>r.id===8132),b=s.rooms.find(r=>r.id===8131);
  b.width=6;a.stored=100;
  const crew=s.residents.filter(p=>p.roomId===8132);
  for(const p of crew.slice(4,7))p.roomId=8131;
  for(const p of crew.slice(7))p.roomId=p.id;
  s.residents.filter(p=>p.roomId===8131).forEach((p,i)=>{
    const q=crew[i];Object.assign(p,{stats:{...q.stats},happiness:q.happiness,xp:q.xp,outfitId:null});
  });
  const result=decide(v,productive);
  assert.deepEqual([result.choice.action,result.choice.floor],['split_room',32]);
  assert.match(result.reason,/7 天净增 169 废料/);
  a.stored=0;
  assert.notEqual(decide(v,productive).choice?.kind,'layout');
});
test('改造备选：闲置末格按实际七十二小时回本选择，失败层不遮住其他满层',()=>{
  const v=worldRefitView(),s=v.state,b=s.rooms.find(r=>r.id===8131);
  b.width=5;b.stored=40;
  s.rooms.push({...s.rooms.find(r=>r.id===9000),floor:31,id:9001});
  addWorldFacility(v,'storage',36);
  const crew=s.residents.filter(p=>p.roomId===8132);
  crew[9].roomId=4;
  for(const p of s.residents.filter(p=>p.roomId%4===1&&p.roomId<100).slice(0,8))p.roomId=8131;
  s.residents.filter(p=>p.roomId===8131).forEach((p,i)=>{
    const q=crew[i];Object.assign(p,{stats:{...q.stats},happiness:q.happiness,xp:q.xp,outfitId:null});
  });
  const result=decide(v,productive),step=result.choice;
  assert.deepEqual([step.kind,step.floor,step.id],['demolish',32,9000]);
  assert.match(result.reason,/72 小时净增 295 废料/);
  assert.equal(api.allow(step,api.model(v),productive,{},null,v.serverTime),'');
  assert.notEqual(decide(v,{...productive,protectedFloors:[32]}).choice?.kind,'demolish');
});
function layoutReceipt(v,step){
  applyLayoutFixture(v.state,{type:step.action,roomId:step.id,floor:step.layout.dest,beforeRoomId:null},step.layout.whole?false:undefined);
  const route=api.layoutAfter(api.model(syncWorldLevel(v)),step);
  assert.ok(route,step.title);
  return {worldLayout:structuredClone(route)};
}
for(const [type,key] of [['scrap','scrap'],['hydroponics','food']]){
  test('整体布局：五格生产房整间并入已有配套，腾出原层，不再另建 '+type,()=>{
    const v=partialShift(type),before=api.model(v),snapshot=structuredClone(v),g=decide(v,productive),c=g.choice;
    assert.deepEqual([c?.action,c?.id,c?.floor,c?.width,c?.layout?.target,c?.layout?.dest],
      ['move_room',8132,32,5,'reuse',33],c?.title||g.reason);
    assert.deepEqual(v,snapshot);
    assert.equal(api.allow(c,before,productive,{},null,v.serverTime),'');
    assert.equal(c.cost.scrap,0);
    const record=layoutReceipt(v,c),m=api.model(v),w=api.works(m,productive,record);
    assert.equal(w.rows.get(32).cells,0);
    assert.equal(w.rows.get(33).cells,6);
    assert.equal(w.rows.get(33).row.at(-1).id,8132);
    assert.ok(m.production[key]>before.production[key]);
    assert.equal(v.progress.score,snapshot.progress.score);
    assert.deepEqual(v.state.residents,snapshot.state.residents);
    assert.equal(decide(v,productive,record).cancelLayout,true);
    assert.notEqual(decide(v,productive).choice?.action,'move_room');
    v.state.rooms.find(r=>r.id===8132).stored++;
    assert.equal(api.layoutAfter(api.model(v),c),null);
  });
}
test('整体布局：中间生产房可移入已有塔，右侧原房前移，回执逐间核对',()=>{
  const v=partialShift(),s=v.state,main=s.rooms.find(r=>r.id===8132);
  main.col=3;main.width=4;
  const side=[2,7].map((col,i)=>({...main,col,id:9800+i,width:1,type:i?'water':'power',stored:0}));
  s.rooms.push(...side);
  for(const [i,p] of s.residents.filter(p=>p.roomId===main.id).slice(8).entries())p.roomId=side[i].id;
  const before=api.model(syncWorldLevel(v)),c=decide(v,productive).choice;
  assert.deepEqual([c?.action,c?.id,c?.col,c?.layout?.dest],['move_room',8132,3,33],c?.title);
  assert.equal(api.allow(c,before,productive,{},null,v.serverTime),'');
  assert.deepEqual(layoutReceipt(v,c).worldLayout.rows[0].map(r=>[r[0],r[2]]),[[9800,2],[9801,3]]);
  side[1].invested={...side[1].invested,parts:0};
  assert.equal(api.layoutAfter(api.model(v),c),null);
});
test('整体布局：保护、在制、预留、投入、自动收取或人员变化时不放行原搬迁',()=>{
  const v=partialShift(),c=decide(v,productive).choice;
  for(const policy of [{protectedFloors:[32]},{protectedFloors:[33]},{optimize:false},{build:false},{worldLife:false},{worldStaff:false}])
    assert.ok(api.allow(c,api.model(v),{...productive,...policy},{},null,v.serverTime));
  const duty={vaultNo:v.vaultNo,origin:8133,room:8000,id:48,type:'training',stat:'end',base:3};
  for(const record of [{campaign:{roles:[{original:8132}]}},{worldDuties:[duty]},rushRecord(v,32),{swap:{}}])
    assert.ok(api.allow(c,api.model(v),productive,record,null,v.serverTime));
  for(const mutate of [
    (r,d,s)=>s.handies=[{id:1,floor:32}],r=>r.locked=true,r=>r.separate=true,r=>r.invested=null,
    r=>r.craft={endAt:v.serverTime+60000},(r,d)=>d.upgradeQueuedAt=v.serverTime,
    (r,d,s)=>s.residents.find(p=>p.roomId===r.id).locked=true,
    (r,d,s)=>s.residents.find(p=>p.roomId===d.id).roomId=null,
    (r,d)=>d.sleeping=true,(r,d)=>d.damaged=true,(r,d)=>d.unpowered=true]){
    const w=structuredClone(v),s=w.state;
    mutate(s.rooms.find(r=>r.id===8132),s.rooms.find(r=>r.id===8133),s);
    assert.ok(api.allow(c,api.model(syncWorldLevel(w)),productive,{},null,w.serverTime),String(mutate));
    assert.notEqual(decide(w,productive).choice?.layout?.whole,8132,String(mutate));
  }
});
test('整体布局：取走中间房会合并两侧或破坏温室配套时不搬',()=>{
  for(const type of ['water','hydroponics']){
    const v=partialShift(),s=v.state,main=s.rooms.find(r=>r.id===8132);
    main.col=3;main.width=4;
    const side=[2,7].map((col,i)=>({...main,col,id:9800+i,width:1,type:i?'water':type,stored:0}));
    s.rooms.push(...side);
    for(const [i,p] of s.residents.filter(p=>p.roomId===main.id).slice(8).entries())p.roomId=side[i].id;
    if(type==='hydroponics'){
      main.type='water';side[1].type='scrap';
      for(const p of s.residents.filter(p=>s.rooms.find(r=>r.id===p.roomId)?.type==='water'&&p.roomId!==main.id)){
        p.roomId=null;p.locked=true;
        if(api.model(v).production.water<1.30*api.model(v).demand.water)break;
      }
    }
    assert.notEqual(decide(v,productive).choice?.layout?.whole,8132);
  }
});
function pairedShift(type,partner){
  const v=['armory','tailor'].includes(type)?armamentView(type):fullShift(type,partner),s=v.state;
  const left=s.rooms.find(r=>r.id===8132);
  Object.assign(left,{width:3,invested:{scrap:14301,parts:46}});
  s.rooms.push({...left,id:9756,col:5,stored:0,invested:{scrap:13000,parts:45}});
  for(const p of s.residents.filter(p=>p.roomId===8132).slice(6))p.roomId=9756;
  return syncWorldLevel(v);
}
for(const [type,target] of [['armory','mod_bench'],['tailor','mod_bench'],['hydroponics','diner'],['scrap','cooling_tower']]){
  test('全所空间：两间三连满层保留两班原岗，整间搬迁后按实际空列配套 '+type,()=>{
    const v=pairedShift(type),s=v.state,cfg=target==='mod_bench'?{...armament,worldPriority:target}:productive;
    const before=api.model(v),snapshot=structuredClone(v),g=decide(v,cfg),c=g.choice;
    assert.deepEqual(v,snapshot);
    assert.equal(c?.action,'move_room',g.reason||c?.title);
    assert.deepEqual([c.width,c.id,c.layout.target,c.cost.scrap],[3,9756,target,0]);
    assert.equal(api.allow(c,before,cfg,{},null,v.serverTime),'');
    const record=layoutReceipt(v,c);
    assert.deepEqual(s.residents,snapshot.state.residents);
    assert.equal(v.progress.score,snapshot.progress.score);
    const build=decide(v,cfg,record).choice;
    assert.deepEqual([build?.kind,build?.type,build?.floor,build?.col],['build',target,32,5]);
    assert.equal(api.allow(build,api.model(v),cfg,record,null,v.serverTime),'');
    assert.ok(api.allow({...build,col:7},api.model(v),cfg,record,null,v.serverTime));
    s.resources.scrap=0;
    assert.notEqual(decide(v,cfg,record).choice?.kind,'build');
  });
}
test('设施联动：极速追级有充足现货时同层比较免费分流和新建餐厅，保留下一层资金',()=>{
  for(const [changes,target] of [[{},'diner'],[{growthMode:'balanced'},'reuse'],[{scrapReserve:90000},'reuse']]){
    const v=fullShift('hydroponics','diner'),s=v.state,cfg={...config,worldStaff:true,...changes};
    s.digging={floor:s.depth+1,doneAt:v.serverTime+43200000};
    const g=decide(v,cfg);
    assert.equal(g.choice?.layout?.target,target,g.reason);
    if(target==='diner')assert.match(g.reason,/免费分流/);
  }
});
test('全所空间：混合满层可移动末端二级房，保留其他两间房的列、原岗和投入',()=>{
  const v=pairedShift('scrap','cooling_tower'),s=v.state;
  const left=s.rooms.find(r=>r.id===8132),tail=s.rooms.find(r=>r.id===9756);
  tail.level=2;
  left.width=2;
  const middle={...left,id:9760,width:1,type:'water',col:4,stored:0};
  s.rooms.push(middle);
  for(const p of s.residents.filter(p=>p.roomId===left.id).slice(4))p.roomId=middle.id;
  const original=structuredClone([left,middle,s.residents]),g=decide(v,productive),c=g.choice;
  assert.deepEqual([c?.action,c?.id,c?.level,c?.layout?.target],['move_room',9756,2,'reuse'],g.reason);
  assert.ok(api.allow({...c,level:3},api.model(v),productive,{},null,v.serverTime));
  const record=layoutReceipt(v,c);
  assert.deepEqual([left,middle,s.residents],original);
  assert.equal(decide(v,productive,record).cancelLayout,true);
  tail.col++;
  assert.equal(api.layoutAfter(api.model(v),c),null);
});
test('全所空间：三连温室整间移至在岗餐厅右侧，原层不再扣费',()=>{
  const v=pairedShift('hydroponics','diner'),m=api.model(v),c=decide(v,productive).choice;
  assert.deepEqual([c?.action,c?.layout?.target,c?.layout?.dest],['move_room','reuse',33]);
  assert.equal(api.allow(c,m,productive,{},null,v.serverTime),'');
  const record=layoutReceipt(v,c);
  assert.ok(api.model(v).production.food>m.production.food);
  assert.equal(decide(v,productive,record).cancelLayout,true);
  const moved=v.state.rooms.find(r=>r.id===c.id);
  moved.invested.scrap--;
  assert.equal(api.layoutAfter(api.model(v),c),null);
});
test('全所空间：双工坊满层遇到在制、锁人、楼层保护或改选首格，禁止腾位',()=>{
  const v=pairedShift('armory'),cfg={...armament,worldPriority:'mod_bench'},c=decide(v,cfg).choice;
  assert.equal(c?.action,'move_room');
  for(const changes of [{protectedFloors:[32]},{worldPriority:'radar_station'},{surplusGear:false}]){
    assert.notEqual(decide(v,{...cfg,...changes}).choice?.kind,'layout');
    assert.ok(api.allow(c,api.model(v),{...cfg,...changes},{},null,v.serverTime));
  }
  for(const modify of [
    s=>s.rooms.find(r=>r.id===8132).craft={tier:6,doneAt:v.serverTime+60000},
    s=>s.residents.find(p=>p.roomId===9756).locked=true,
    s=>s.rooms.find(r=>r.id===9756).damaged=true,
    s=>delete s.rooms.find(r=>r.id===9756).invested
  ]){
    const copy=structuredClone(v);modify(copy.state);
    assert.notEqual(decide(copy,cfg).choice?.kind,'layout');
    assert.ok(api.allow(c,api.model(copy),cfg,{},null,v.serverTime));
  }
});
test('全所空间：满层温室给餐厅让一格，完工后补岗并核实五格受益',()=>{
  const v=fullShift('hydroponics'),s=v.state,before=api.model(v);
  let record={};
  for(const action of ['split_room','move_room',...Array(6).fill('auto_merge')]){
    const g=decide(v,productive,record),c=g.choice;
    assert.equal(c?.action,action,g.reason||c?.title);
    assert.equal(c.layout.target,'diner');
    assert.equal(api.allow(c,api.model(v),productive,record,null,v.serverTime),'');
    record=layoutReceipt(v,c);
  }
  const c=decide(v,productive,record).choice;
  assert.deepEqual([c.kind,c.type,c.col,c.floor],['build','diner',7,32]);
  assert.equal(api.allow(c,api.model(v),productive,record,null,v.serverTime),'');
  addWorldFacility(v,c.type,32,{id:9191,col:7});
  s.resources.scrap-=c.cost.scrap;
  const shift=decide(v,productive).choice;
  assert.deepEqual([shift.kind,shift.room],['assign',9191]);
  s.residents.find(p=>p.id===shift.id).roomId=shift.room;
  const after=api.model(v);
  assert.ok(after.production.food>before.production.food);
  assert.match(api.report(after,api.works(after,productive,{}),{}),/温室产量 \+15%/);
});
for(const [type,partner,key,divert] of [['hydroponics','diner','food'],['fusion_reactor','cooling_tower','power'],
    ['scrap','cooling_tower','scrap'],['smelter','cooling_tower','parts',true]]){
  test('全所空间：满层'+type+'分一格到已有配套层，不多花钱，不丢人员、存量和投入',()=>{
    const v=fullShift(type,partner,divert),s=v.state,before=api.model(v),score=v.progress.score;
    const original=structuredClone(s.rooms.find(r=>r.id===8133));
    const people=()=>s.residents.filter(p=>s.rooms.find(r=>r.id===p.roomId)?.type===type).map(p=>p.id);
    const ids=people();
    let record={};
    for(const action of ['split_room','move_room',...Array(divert?5:6).fill('auto_merge')]){
      const g=decide(v,productive,record),c=g.choice;
      assert.equal(c?.action,action,g.reason||c?.title);
      assert.deepEqual([c.layout.dest,c.layout.target,c.layout.price,c.cost.scrap],[33,'reuse',0,0]);
      assert.equal(api.allow(c,api.model(v),productive,record,null,v.serverTime),'');
      record=layoutReceipt(v,c);
    }
    const after=api.model(v);
    assert.equal(v.progress.score,score);
    assert.deepEqual(people(),ids);
    assert.deepEqual(s.rooms.find(r=>r.id===8133),original);
    assert.ok(s.rooms.some(r=>r.floor===33&&r.col===3&&r.type===type&&r.width===1&&!r.separate));
    assert.ok(after.production[key]>before.production[key]);
    assert.equal(decide(v,productive,record).cancelLayout,true);
  });
}
test('全所空间：半层已有同类房和塔时补满，保护或布局变化时不搬',()=>{
  const v=fullShift('scrap','cooling_tower'),s=v.state;
  Object.assign(s.rooms.find(r=>r.id===8133),{floor:31,col:6});
  const g=decide(v,productive),c=g.choice;
  assert.deepEqual([c.layout.target,c.layout.dest],['reuse',31]);
  assert.ok(g.space.fullProduction>0&&g.space.production>=g.space.fullProduction);
  assert.ok(g.space.openTail>0&&g.space.spare>=g.space.openTail&&g.space.tailExamples.some(([f,n])=>f===31&&n===1));
  const m=api.model(v),text=api.report(m,api.works(m,productive,{}),{});
  assert.match(text,/生产或制作中 .*其中满层/);
  assert.match(text,/31 层 · .*尾部余 1 格.*已有值班冷却塔/);
  assert.match(text,/32 层 · .*满层按两层净收益/);
  assert.ok(api.allow(c,m,{...productive,protectedFloors:[31]}, {},null,v.serverTime));
  const record=layoutReceipt(v,c),move=decide(v,productive,record).choice;
  assert.equal(move.action,'move_room');
  assert.equal(api.allow(move,api.model(v),productive,record,null,v.serverTime),'');
  const wrong=structuredClone(v);
  wrong.state.rooms.find(r=>r.id===8133).invested.parts++;
  assert.ok(api.allow(move,api.model(wrong),productive,record,null,v.serverTime));
  const next=layoutReceipt(v,move);
  assert.equal(next.worldLayout.rows[1].at(-1)[2],7);
  for(const change of [{stored:1},{level:1},{id:8888},{col:7}]){
    const copy=structuredClone(v);
    Object.assign(copy.state.rooms.find(r=>r.id===8133),change);
    assert.equal(api.layoutAfter(api.model(copy),move),null);
  }
});
test('全所空间：热炉迁入冷却塔和电站同层，必须同时通过散热与直供入仓复核',()=>{
  const v=fullShift('smelter','cooling_tower',true),s=v.state;
  const power=addWorldFacility(v,'power',33,{id:9201,col:3,width:4,level:3,invested:{scrap:12100,parts:30}});
  s.residents.find(p=>p.roomId===3).roomId=power.id;
  const tower=s.rooms.find(r=>r.id===8133);
  const before=api.model(syncWorldLevel(v));
  let record={};
  for(const action of ['split_room','move_room',...Array(5).fill('auto_merge')]){
    const g=decide(v,productive,record),c=g.choice;
    assert.deepEqual([c.action,c.layout?.target,c.layout?.dest],[action,'reuse',33],g.reason||c.title);
    record=layoutReceipt(v,c);
  }
  const after=api.model(v),works=api.works(after,productive,{});
  assert.ok(after.production.parts>before.production.parts);
  assert.equal(works.rows.get(33).cells,6);
  assert.equal(works.rows.get(33).hot,false);
  assert.equal(tower.col,2);
  assert.match(api.report(after,works,{}),/33 层 · .*冶炼直供 \+20%/);
});
test('全所空间：接收层缺人、施工、超热、锁定、停机和投入不明均不能借用，收益消失先恢复',()=>{
  const v=fullShift('fusion_reactor','cooling_tower'),first=decide(v,productive).choice;
  for(const change of [{locked:true},{sleeping:true},{unpowered:true},{damaged:true},{separate:true},
    {invested:null},{upgradeAt:v.serverTime+60000},{type:'power'}]){
    const copy=structuredClone(v);
    Object.assign(copy.state.rooms.find(r=>r.id===8133),change);
    assert.notEqual(decide(copy,productive).choice?.layout?.target,'reuse');
    assert.ok(api.allow(first,api.model(copy),productive,{},null,v.serverTime));
  }
  for(const change of [{locked:true},{roomId:null}]){
    const copy=structuredClone(v);
    Object.assign(copy.state.residents.find(p=>p.roomId===8133),change);
    assert.notEqual(decide(copy,productive).choice?.layout?.target,'reuse');
    assert.ok(api.allow(first,api.model(copy),productive,{},null,v.serverTime));
  }
  const record=layoutReceipt(v,first);
  v.state.resources.power=api.model(v).caps.power;
  assert.equal(decide(v,productive,record).choice?.action,'auto_merge');
});
for(const hot of [false,true])test('全所空间：过热核聚变堆找不到现成配套，接收层建塔后实测净电增加 '+hot,()=>{
  const v=fullShift('fusion_reactor',null,hot),s=v.state,before=api.model(v);
  const cost=api.cost('cooling_tower',s.rooms,650);
  assert.notEqual(decide(v,{...productive,scrapReserve:s.resources.scrap-cost.scrap+1}).choice?.kind,'layout');
  let record={};
  for(const action of ['split_room','move_room',...Array(hot?5:6).fill('auto_merge')]){
    const g=decide(v,productive,record),c=g.choice;
    assert.equal(c?.action,action,g.reason||c?.title);
    assert.equal(api.allow(c,api.model(v),productive,record,null,v.serverTime),'');
    record=layoutReceipt(v,c);
  }
  const c=decide(v,productive,record).choice;
  assert.deepEqual([c.kind,c.type,c.floor,c.col,c.cost.scrap],['build','cooling_tower',33,3,cost.scrap]);
  assert.equal(api.allow(c,api.model(v),productive,record,null,v.serverTime),'');
  assert.ok(api.allow({...c,floor:32,col:7},api.model(v),productive,record,null,v.serverTime));
  addWorldFacility(v,c.type,c.floor,{col:3,id:9922});
  s.resources.scrap-=c.cost.scrap;
  const staff=decide(v,productive).choice;
  assert.deepEqual([staff.kind,staff.room],['assign',9922]);
  s.residents.find(p=>p.id===staff.id).roomId=staff.room;
  const after=api.model(v);
  assert.ok(after.production.power-after.demand.power>before.production.power-before.demand.power);
  assert.ok(after.floors.find(h=>h.floor===32).heat<before.floors.find(h=>h.floor===32).heat);
  assert.ok(after.floors.some(h=>h.floor===33&&h.heat<=h.cooling));
});
test('全所空间：高级设施按需续接同类，不挤占配套或造成过热',()=>{
  const v=shelter(),r=addWorldFacility(v,'hydroponics',31,{width:3,level:1});
  const pick=()=>{
    const m=api.model(syncWorldLevel(v)),w=api.works(m,productive,{},true);
    return api.worldSite(w,new Map(m.floors.map(h=>[h.floor,h])),r.type,true);
  };
  assert.deepEqual([pick().floor,pick().col],[31,5]);
  r.level=3;
  assert.notEqual(pick().floor,31);
  r.type='battery_bank';
  assert.equal(pick().floor,31);
  r.type='fusion_reactor';
  assert.notEqual(pick().floor,31);
});

test('整体布局：四格专层中的三连可补满另一层三连，余下一格不反向搬回',()=>{
  const {v,record}=mixedRushView(),s=v.state;
  const a=s.rooms.find(r=>r.id===6103),b=s.rooms.find(r=>r.id===6104);
  a.width=3;b.width=3;
  s.rooms.push({...a,id:6110,col:5,width:1,level:2});
  record.rushFloors=[...rushRecord(v,31).rushFloors,...rushRecord(v,30).rushFloors];
  const c=decide(v,tidy,record).choice;
  assert.deepEqual([c?.action,c?.id,c?.layout?.dest],['move_room',6103,30]);
  assert.equal(api.allow(c,api.model(v),tidy,record,null,v.serverTime),'');
  applyLayoutFixture(s,{type:c.action,roomId:c.id,floor:30,beforeRoomId:null},true);
  const m=api.model(syncWorldLevel(v));
  record.rushFloors=api.receipt(m,record,c);
  assert.deepEqual([30,31].map(f=>api.works(m,tidy,record).rows.get(f).cells),[6,1]);
  assert.notEqual(decide(v,tidy,record).choice?.action,'move_room');
});
test('全所空间：只有同类回执可合拢，源层搬空后释放归属，不反向迁回',()=>{
  for(const merge of [true,false]){
    const {v,record}=mixedRushView(),s=v.state;
    record.rushFloors=record.rushFloors.slice(2);
    const r=s.rooms.find(r=>r.id===6103);
    r.width=4;record.rushFloors[0]=rushRecord(v,31).rushFloors[0];
    const c=decide(v,tidy,record).choice;
    assert.deepEqual([c.action,c.floor,c.id,c.layout?.dest],['move_room',30,6104,31]);
    assert.equal(api.allow(c,api.model(v),tidy,record,null,v.serverTime),'');
    assert.ok(api.allow(c,api.model(v),tidy,{rushFloors:[record.rushFloors[1]]},null,v.serverTime));
    assert.ok(api.allow(c,api.model(v),{...tidy,protectedFloors:[31]},record,null,v.serverTime));
    applyLayoutFixture(s,{type:c.action,roomId:c.id,floor:31,beforeRoomId:null},merge);
    const m=api.model(syncWorldLevel(v)),next={rushFloors:api.receipt(m,record,c)},works=api.works(m,tidy,next);
    assert.deepEqual([next.rushFloors.length,works.rows.get(31).cells,works.rows.get(31).rush,works.rows.get(30).tracked],[1,6,true,false]);
    assert.ok(works.sites.some(r=>r.floor===30));
    assert.notEqual(decide(v,tidy,next).choice?.action,'move_room');
  }
});

test('六连改造：三级十二人和十人回收层都可以移位，带存量，先选同级紧凑层，拆后按真实班组重排',()=>{
  for(const size of [12,10]){
    const v=worldLayoutView(),s=v.state;
    for(const p of s.residents.filter(p=>p.roomId===8132).slice(size))p.roomId=p.id;
    const original=structuredClone(v),g=decide(v,rich),step=g.choice;
    assert.deepEqual(v,original);
    assert.deepEqual([step.action,step.width,step.level,step.layout.dest,step.layout.target,step.cost.scrap],
      ['split_room',6,3,31,'cooling_tower',0]);
    assert.equal(api.allow(step,api.model(v),rich,{},null,v.serverTime),'');
    const record=layoutReceipt(v,step),move=decide(v,rich,record).choice;
    assert.equal(move.action,'move_room');
    assert.equal(s.residents.filter(p=>p.roomId===move.id).length,size-10);
    if(size===12)assert.ok(move.col>2&&move.col<7);
    assert.ok(api.allow(move,api.model(v),rich,{},null,v.serverTime));
    assert.notEqual(decide(v,rich).choice?.kind,'layout');
    const after=layoutReceipt(v,move);
    assert.equal(after.worldLayout.phase,'moved');
    assert.equal(v.progress.score,original.progress.score);
    assert.equal(s.rooms.find(r=>r.id===move.id).floor,31);
    assert.equal(api.layoutAfter(api.model(v),step),null);
  }
});
test('六连改造：同级房受保护时选空层，普通位置全满可用底部空层，全部受保护则不拆分',()=>{
  // 保留满层的 1 层供给岗作为调人来源，单独测试是否有可用落点。
  const v=worldLayoutView(),floors=Array.from({length:72},(_,i)=>i+1).filter(f=>f!==32&&f!==1);
  const next=protectedFloors=>decide(v,{...productive,protectedFloors}).choice;
  assert.equal(next([31]).layout.dest,33);
  assert.equal(next(floors.filter(f=>f<70)).layout.dest,70);
  assert.notEqual(next(floors)?.kind,'layout');
});
test('六连改造：保护、施工、预留、缺人、未授权、满仓和收益不足时不拆分，提交前复核两层',()=>{
  const v=worldLayoutView(),c=decide(v,productive).choice;
  for(const config of [{optimize:false},{worldStaff:false},{worldLife:false},{build:false},{protectedFloors:[32]},
    {budgetMode:'daily',scrapLimit:10550+649,partsLimit:45}]){
    const cfg={...productive,...config};
    assert.notEqual(decide(v,cfg).choice?.kind,'layout');
    assert.ok(api.allow(c,api.model(v),cfg,{},null,v.serverTime));
  }
  for(const change of [{locked:true},{level:2},{separate:true},{damaged:true},{upgradeQueuedAt:v.serverTime-1}]){
    const copy=structuredClone(v);
    Object.assign(copy.state.rooms.find(r=>r.id===8132),change);
    assert.notEqual(decide(copy,productive).choice?.kind,'layout');
    assert.ok(api.allow(c,api.model(copy),productive,{},null,v.serverTime));
  }
  for(const id of [8131,8132]){
    const copy=structuredClone(v);
    copy.state.residents.find(p=>p.roomId===id).locked=true;
    assert.ok(api.allow(c,api.model(copy),productive,{},null,v.serverTime));
  }
  assert.notEqual(decide(v,productive,{worldDuties:[{vaultNo:v.vaultNo,origin:8132,room:8000,id:48,type:'training',stat:'end',base:3}]}).choice?.kind,'layout');
  assert.notEqual(decide(v,productive,{layoutRetry:{floor:32,until:v.serverTime+90000}}).choice?.kind,'layout');
  const s=v.state;
  s.resources.scrap=api.model(v).caps.scrap;
  assert.notEqual(decide(v,productive).choice?.kind,'layout');
  s.resources.scrap=106000;
  for(const p of s.residents.filter(p=>p.roomId===8132).slice(4))p.roomId=p.id;
  // 原存量下比维持原状多 106，却比只搬少 20。改变存量让两组对照都在七天内实际回本。
  assert.notEqual(decide(v,productive).choice?.kind,'layout');
  s.rooms.find(r=>r.id===8132).stored=100;
  const paid=decide(v,productive);
  assert.equal(paid.choice?.action,'split_room');
  assert.match(paid.reason,/72 小时净减 83 废料，7 天净增 43 废料/);
  s.rooms.find(r=>r.id===8132).stored=2.4;
  for(const p of s.residents.filter(p=>p.roomId===8132).slice(2))p.roomId=p.id;
  assert.notEqual(decide(v,productive).choice?.kind,'layout');
});
test('六连改造：七天按整批入仓核对仓容，库存接近上限时不拆，拆后涨库恢复合并',()=>{
  const v=worldLayoutView(),s=v.state,first=decide(v,productive);
  assert.match(first.reason,/72 小时净增 421 废料，7 天净增 1744 废料/);
  for(const n of [280000,307000,313499]){
    s.resources.scrap=n;
    assert.notEqual(decide(v,productive).choice?.kind,'layout');
  }
  s.resources.scrap=106000;
  const record=layoutReceipt(v,first.choice);
  s.resources.scrap=280000;
  assert.equal(decide(v,productive,record).choice?.action,'auto_merge');
  const moved=worldLayoutView(),completed=layoutProgress(moved);
  moved.state.resources.scrap=280000;
  assert.equal(decide(moved,productive,completed).cancelLayout,true);
  assert.notEqual(decide(moved,productive).choice?.floor,32);
});
test('六连改造：拆、搬、合分别校验原料、投入和未参与格，正常两单间生产不阻塞',()=>{
  const v=worldLayoutView(),s=v.state;
  const split=decide(v,productive).choice,orig=s.rooms.find(r=>r.id===8132);
  const input=orig.invested;
  delete orig.invested;
  assert.notEqual(decide(v,productive).choice?.kind,'layout');
  assert.ok(api.allow(split,api.model(v),productive,{},null,v.serverTime));
  orig.invested=input;
  const record=layoutReceipt(v,split);
  const single=s.rooms.find(r=>r.separate);
  for(const [obj,key] of [[single,'stored'],[single.invested,'scrap'],[single.invested,'parts']]){
    const old=obj[key];obj[key]=0;
    assert.equal(api.layoutAfter(api.model(v),split),null);
    obj[key]=old;
  }
  assert.equal(api.layoutAfter(api.model(v),{...split,contents:undefined}),null);
  single.stored+=1;
  const move=decide(v,productive,record).choice;
  assert.equal(move.action,'move_room');
  assert.equal(api.allow(move,api.model(v),productive,record,null,v.serverTime),'');
  const moved=layoutReceipt(v,move),newRoom=s.rooms.find(r=>r.id===move.id),oldRoom=s.rooms.find(r=>r.id===8131);
  newRoom.invested.scrap--;oldRoom.invested.scrap++;
  assert.equal(api.layoutAfter(api.model(v),move),null);
  newRoom.invested.scrap++;oldRoom.invested.scrap--;
  const merge=decide(v,productive,moved).choice;
  const after=layoutReceipt(v,merge),join=decide(v,productive,after).choice;
  layoutReceipt(v,join);
  const joined=s.rooms.find(r=>r.floor===32&&r.width===2);
  assert.ok(joined);
  joined.invested.parts--;newRoom.invested.parts++;
  assert.equal(api.layoutAfter(api.model(v),join),null);
});
function layoutProgress(v,n=8){
  let record={};
  for(let i=0;i<n;i++)record=layoutReceipt(v,decide(v,productive,record).choice);
  return record;
}
test('六连改造：合并完成后回到水、电、食物补岗或指定首格，未移动时先恢复，超时保留现场',()=>{
  const v=worldLayoutView(),record=layoutProgress(v);
  for(const type of ['power','diner','water']){
    const copy=structuredClone(v),key=type==='diner'?'food':type;
    let m=api.model(copy);
    for(const p of copy.state.residents){
      if(m.production[key]<1.19*m.demand[key])break;
      if(copy.state.rooms.find(r=>r.id===p.roomId)?.type===type){p.roomId=null;m=api.model(copy);}
    }
    assert.equal(decide(copy,rich,record).cancelLayout,true);
    const c=decide(copy,rich).choice;
    assert.equal(c.kind,'assign');assert.equal(copy.state.rooms.find(r=>r.id===c.room)?.type,type);
  }
  for(const worldPriority of ['air_scrubber','cooling_tower']){
    const config={...rich,worldPriority};
    assert.equal(decide(v,config,record).cancelLayout,true);
    assert.equal(decide(v,config).choice.type,worldPriority);
  }
  const w=worldLayoutView(),r=layoutProgress(w,1);
  assert.equal(decide(w,{...productive,worldPriority:'air_scrubber'},r).choice.action,'auto_merge');
  w.serverTime+=1800000;w.state.lastSettledAt=w.serverTime;
  assert.equal(decide(w,productive,r).choice.action,'auto_merge');
  w.state.rooms.find(q=>q.separate).sleeping=true;
  assert.equal(decide(w,productive,r).cancelLayout,true);
});
test('六连改造：拆分受损格依授权和预算维修，停电、锁定、保护或非本轮手动拆分不接管',()=>{
  const v=worldLayoutView(),rec=layoutProgress(v,1),r=v.state.rooms.find(q=>q.separate);
  r.damaged=true;
  const g=decide(v,rich,rec),repair=g.choice;
  assert.deepEqual([repair.kind,repair.id,repair.cost.scrap,repair.cost.parts],['repair',r.id,270,7]);
  assert.equal(api.allow(repair,api.model(v),rich,rec,null,v.serverTime),'');
  assert.ok(api.allow(repair,api.model(v),rich,{},null,v.serverTime));
  for(const changes of [{upgrade:false},{protectedFloors:[31]},{optimize:false},{budgetMode:'daily',scrapLimit:10819,partsLimit:52}]){
    const cfg={...rich,...changes};
    assert.notEqual(decide(v,cfg,rec).choice?.kind,'repair');
    assert.ok(api.allow(repair,api.model(v),cfg,rec,null,v.serverTime));
  }
  for(const k of ['sleeping','unpowered','locked']){
    r[k]=true;
    assert.notEqual(decide(v,rich,rec).choice?.kind,'repair');
    assert.ok(api.allow(repair,api.model(v),rich,rec,null,v.serverTime));
    r[k]=false;
  }
  r.damaged=false;
  assert.equal(decide(v,rich,rec).choice?.action,'move_room');
});
test('六连改造：移动后只合并本轮单格，回执变更人员、编号、等级或目标楼层时拒绝续接',()=>{
  const v=worldLayoutView(),s=v.state,split=decide(v,productive).choice,record=layoutReceipt(v,split);
  const move=decide(v,productive,record).choice;
  const wrong=structuredClone(v);
  applyLayoutFixture(wrong.state,{type:move.action,roomId:move.id,floor:33,beforeRoomId:null});
  assert.equal(api.layoutAfter(api.model(wrong),move),null);
  const after=layoutReceipt(v,move),merge=decide(v,productive,after).choice;
  assert.equal(merge.action,'auto_merge');
  const updated=layoutReceipt(v,merge);
  const person=s.residents.find(p=>p.roomId===move.id);
  person.roomId=merge.id;
  assert.equal(api.layoutAfter(api.model(v),merge),null);
  assert.equal(decide(v,productive,updated).choice,undefined);
  person.roomId=move.id;
  const room=s.rooms.find(r=>r.id===move.id);
  room.id++;
  assert.equal(api.layoutMatches({state:s,view:v},updated.worldLayout),false);
  room.id--;room.level=2;
  assert.equal(api.layoutAfter(api.model(v),merge),null);
});
for(const type of ['power','water','diner']){
  test('六连改造：'+type+'供给充足时不动，余量偏低时加塔，实际值班增益覆盖调岗和用电',()=>{
    const v=worldLayoutView(),s=v.state,key=type==='diner'?'food':type;
    s.rooms.find(r=>r.id===8132).type=type;
    assert.notEqual(decide(v,productive).choice?.kind,'layout');
    let before=api.model(v);
    for(const p of s.residents){
      if(before.production[key]<1.3*(before.demand[key]+(key==='power'?6:0)))break;
      if(p.roomId!==8132&&s.rooms.find(r=>r.id===p.roomId)?.type===type){
        p.roomId=null;p.locked=true;before=api.model(v);
      }
    }
    let record={};
    for(const action of ['split_room','move_room',...Array(6).fill('auto_merge')]){
      const step=decide(v,productive,record).choice;
      assert.equal(step.action,action);
      record=layoutReceipt(v,step);
    }
    const c=decide(v,productive,record).choice;
    assert.deepEqual([c.kind,c.type,c.floor,c.col],['build','cooling_tower',32,7]);
    addWorldFacility(v,c.type,c.floor,{id:9901,col:c.col});
    s.resources.scrap-=c.cost.scrap;
    const staff=decide(v,productive).choice;
    assert.deepEqual([staff.kind,staff.room],['assign',9901]);
    s.residents.find(p=>p.id===staff.id).roomId=staff.room;
    const after=api.model(v),change=k=>after.production[k]-after.demand[k]-before.production[k]+before.demand[k];
    assert.ok(change(key)>0);
    assert.ok(Object.keys(before.demand).reduce((sum,k)=>sum+change(k)/before.demand[k],0)>0);
    assert.ok(api.net(after)>=api.net(before));
  });
}
for(const type of ['workshop','smelter']){
  test('六连改造：'+type+'有明确缺件才增产，五连配套开工、完工并补岗，零件提前入仓',()=>{
    const v=worldLayoutView(),s=v.state;
    s.rooms.find(r=>r.id===8132).type=type;
    s.rooms.find(r=>r.id===2001).locked=true;
    s.resources.parts=0;
    const cfg={...productive,steelTarget:10,coreTarget:6,machineTarget:6,partsReserve:300};
    assert.notEqual(decide(v,productive).choice?.kind,'layout');
    const before=api.model(v),base=api.plan(before,cfg,{}).baseline;
    let record={};
    for(const action of ['split_room','move_room',...Array(6).fill('auto_merge')]){
      const c=decide(v,cfg,record).choice;
      assert.equal(c.action,action);
      assert.equal(api.allow(c,api.model(v),cfg,record,null,v.serverTime),'');
      record=layoutReceipt(v,c);
    }
    const c=decide(v,cfg,record).choice;
    assert.deepEqual([c.kind,c.type,c.floor,c.col],['build',type==='smelter'?'power':'cooling_tower',32,7]);
    assert.equal(api.allow(c,api.model(v),cfg,record,null,v.serverTime),'');
    assert.ok(api.allow(c,api.model(v),cfg,{},null,v.serverTime));
    addWorldFacility(v,c.type,c.floor,{id:9901,col:c.col});
    s.resources.scrap-=c.cost.scrap;
    const staff=decide(v,cfg).choice;
    assert.deepEqual([staff.kind,staff.room],['assign',9901]);
    s.residents.find(p=>p.id===staff.id).roomId=staff.room;
    const after=api.model(v),forecast=api.plan(after,cfg,{}).baseline;
    assert.ok(after.production.parts>before.production.parts);
    assert.ok(forecast.goalAt<base.goalAt&&forecast.day>base.day&&forecast.third>base.third);
    assert.ok(api.net(after)>0);
  });
}
test('满层换建：高产回收层拆前预留全价，施工间短减一分，刷新后只原位补建',()=>{
  const v=worldRefitView(),s=v.state,before=structuredClone(v),g=decide(v,productive),step=g.choice;
  assert.deepEqual(v,before);
  assert.deepEqual([step.kind,step.type,step.floor,step.id,step.refit.type,step.refit.scrap],['demolish','water',32,9000,'cooling_tower',650]);
  assert.equal(step.productionGain,'scrap');
  assert.match(g.reason,/扣除工程费后 72 小时净增 295 废料/);
  assert.match(g.reason,/同层增产 8%.*净废料 \+13.17/);
  const m=api.model(v);
  assert.equal(api.allow(step,m,productive,{},null,v.serverTime),'');
  assert.match(api.allow({...step,productionGain:undefined},m,productive,{},null,v.serverTime),/增产/);
  for(const cfg of [{worldGrowth:false},{build:false},{worldStaff:false},{worldLife:false},{protectedFloors:[32]},
    {budgetMode:'daily',scrapLimit:10550+649,partsLimit:45}]){
    assert.notEqual(decide(v,{...productive,...cfg}).choice?.kind,'demolish');
    assert.ok(api.allow(step,m,{...productive,...cfg},{},null,v.serverTime));
  }
  assert.ok(api.allow(step,m,productive,{}, {id:'held'},v.serverTime));
  assert.equal(decide(v,{...productive,budgetMode:'daily',scrapLimit:10550+650,partsLimit:45}).choice.kind,'demolish');
  s.rooms=s.rooms.filter(r=>r.id!==9000);
  const record={vaultNo:v.vaultNo,worldRefit:structuredClone(step.refit)};
  const next=(cfg={})=>decide(v,{...productive,...cfg},record).choice;
  const replacement=next({dig:true,upgrade:true});
  assert.deepEqual([replacement.kind,replacement.floor,replacement.col,replacement.type,replacement.cost.scrap],['build',32,7,'cooling_tower',650]);
  assert.equal(v.progress.score,before.progress.score-1);assert.equal(v.progress.level,before.progress.level);
  assert.equal(api.allow(replacement,api.model(v),productive,record,null,v.serverTime),'');
  assert.ok(!next({build:false}));assert.ok(!next({protectedFloors:[32]}));
  assert.ok(!next({budgetMode:'daily',scrapLimit:10550+649,partsLimit:45}));
  s.rooms.find(r=>r.id===8132).level=2;
  assert.ok(api.allow(replacement,api.model(v),productive,record,null,v.serverTime));
});
function staffedRefit(ids=[3],type='water'){
  const v=worldRefitView(),s=v.state;
  s.rooms.find(r=>r.id===9000).type=type;
  for(const id of ids)s.residents.find(p=>p.id===id).roomId=9000;
  return v;
}
test('满层换建：两人都有真实去处才开始，调完再核对空房，旧拆单不能跳过任何一次调岗',()=>{
  const v=staffedRefit([3,7]),s=v.state,before=structuredClone(v),old=decide(worldRefitView(),productive).choice;
  for(const id of [3,7]){
    const g=decide(v,rich),c=g.choice;
    assert.deepEqual(v,before);
    assert.deepEqual([c.kind,c.id,c.from,c.room,c.refit],['assign',id,9000,3,undefined]);
    assert.match(g.reason,/比现状和只调岗均预计扣除工程费后 72 小时净增 295 废料/);
    assert.ok(api.allow(old,api.model(v),rich,{},null,v.serverTime));
    s.residents.find(p=>p.id===id).roomId=c.room;
    before.state.residents.find(p=>p.id===id).roomId=c.room;
  }
  assert.equal(s.residents.filter(p=>p.roomId===3).length,6);
  assert.ok(s.residents.every(p=>p.roomId!==null));
  assert.deepEqual(decide(v,rich).choice,old);
  assert.equal(api.allow(old,api.model(v),rich,{},null,v.serverTime),'');
  s.rooms.find(r=>r.id===9000).stored=.01;
  assert.notEqual(decide(v,rich).choice?.kind,'demolish');
  assert.ok(api.allow(old,api.model(v),rich,{},null,v.serverTime));
});
test('满层换建：单独核算调岗和换建，调岗的收益不能填补建塔亏损',()=>{
  for(const count of [10,8]){
    const v=staffedRefit([48],'scrap'),s=v.state;
    s.residents.filter(p=>p.roomId===8132).slice(count).forEach((p,i)=>p.roomId=[8,12][i]);
    const before=api.plan(api.model(v),productive,{}).baseline.thirdScrap;
    const {choice:c,reason}=decide(v,productive);
    assert.deepEqual([c.kind,c.id,c.from,c.room],['assign',48,9000,4]);
    assert.match(reason,count===10?/比现状预计.*净增 859 废料.*比只调岗预计.*净增 295 废料/:/仅调岗/);
    s.residents.find(p=>p.id===48).roomId=c.room;
    const after=api.plan(api.model(v),productive,{}).baseline.thirdScrap;
    assert.equal(Math.round(after-before),564);
    const next=decide(v,productive).choice;
    assert.equal(next?.kind==='demolish',count===10);
  }
});
test('满层换建：岗位不足、原岗受保护或调岗授权关闭时不先抽人',()=>{
  const v=staffedRefit([3,7]),s=v.state;
  const guard=(x,policy={},record={})=>{
    const c=decide(x,{...productive,...policy},record).choice;
    assert.notEqual(c?.kind,'demolish');
    assert.notEqual(c?.from,9000,JSON.stringify(c));
  };
  for(const cfg of [{optimize:false},{worldStaff:false},{worldLife:false},{protectedFloors:[32]}])guard(v,cfg);
  for(const cfg of [{build:false},{budgetMode:'daily',scrapLimit:10550+649,partsLimit:45}]){
    guard(staffedRefit(),cfg);
    // 关闭建造或工程预算不足仍允许正常补岗，从双人岗抽一人去回收，不清空原房。
    const c=decide(v,{...productive,...cfg}).choice;
    assert.deepEqual([c.kind,c.from,c.room],['assign',9000,8]);
    assert.match(c.reason,/补齐.*回收站/);
  }
  for(const record of [{familyReserved:[7]},{campaign:{defenseManual:[7]}},{campaign:{roles:[{id:7,room:9000}]}},
    {campaign:{trainingRest:[{id:7,at:v.serverTime}]}},{campaign:{roles:[{id:66,original:9000}]}}])guard(v,{},record);
  for(const change of [{locked:true},{away:{}},{adultAt:v.serverTime+10000},{hp:1},{training:.25},{outfitId:999999}]){
    const x=structuredClone(v);Object.assign(x.state.residents.find(p=>p.id===7),change);
    guard(x);
  }
  const restricted={protectedFloors:[2,4,6,8,10,12,14,16,18]};
  // 只剩 20 层的一个空岗，不能把两人算到同一位置上。
  guard(v,restricted);
  s.residents.find(p=>p.id===7).roomId=7;
  assert.equal(decide(v,{...productive,...restricted}).choice.room,39);
  guard(v,restricted,{campaign:{roles:[{id:66,original:39}]}});
  const room=s.rooms.find(r=>r.id===39);
  for(const change of [{locked:true},{damaged:true},{unpowered:true},{sleeping:true},{stored:1000},{upgradeAt:v.serverTime+50000}]){
    const x=structuredClone(v);Object.assign(x.state.rooms.find(r=>r.id===room.id),change);guard(x,restricted);
  }
  s.lastSettledAt=v.serverTime-600000;
  assert.ok(api.model(v).rooms.find(r=>r.id===9000).storedUpper>0);
  guard(v);
});
test('满层换建：按居民属性选择高产温室和核聚变堆，避开受保护楼层',()=>{
  for(const [basic,advanced,id] of [['diner','hydroponics',2],['power','fusion_reactor',1]]){
    const v=staffedRefit([id],basic),s=v.state,p=s.residents.find(p=>p.id===id);
    p.stats.int=10;p.stats.per=10;p.outfitId=null;
    addWorldFacility(v,advanced,34,{id:9900,level:advanced==='hydroponics'?3:2});
    s.residents.find(p=>p.id===80).roomId=9900;
    const c=decide(v,rich).choice;
    assert.deepEqual([c.kind,c.id,c.from,c.room],['assign',id,9000,9900]);
    const fallback=decide(v,{...rich,protectedFloors:[34]}).choice;
    assert.deepEqual([fallback.kind,fallback.id,fallback.from,fallback.room],['assign',id,9000,id]);
    const key=basic==='power'?'power':'food';
    p.roomId=fallback.room;
    const ordinary=api.model(v).production[key];
    p.roomId=c.room;
    assert.ok(api.model(v).production[key]>ordinary);
  }
});
test('满层换建：高产楼层的值班员无法调动时，仍能找到另一层可回本的空房',()=>{
  const v=worldRefitView(),s=v.state;
  s.rooms.find(r=>r.id===8131).width=5;
  addWorldFacility(v,'water',31,{id:8999,col:7});
  Object.assign(s.residents.find(p=>p.id===3),{roomId:8999,locked:true});
  for(const p of s.residents.filter(p=>p.roomId>0&&p.roomId<=40&&p.roomId%4===0).slice(0,9)){
    p.roomId=8131;p.stats.end=10;p.xp=7203;
  }
  s.rooms.find(r=>r.id===2004).level=2;
  const output=api.model(v).rooms;
  assert.ok(output.find(r=>r.id===8131).rate>output.find(r=>r.id===8132).rate);
  const c=decide(v,productive).choice;
  assert.deepEqual([c.kind,c.floor,c.id],['demolish',32,9000]);
});
test('满层换建：炉旁在岗水工先调岗，缺件才换建直供或冷却塔',()=>{
  for(const hot of [false,true]){
    const v=shelter(),s=v.state,cfg={...productive,steelTarget:10};
    Object.assign(s.rooms.find(r=>r.id===2001),{width:hot?3:1,col:hot?4:6});
    s.resources.parts=0;
    addWorldFacility(v,'storage',26,{id:9380,width:hot?2:4});
    s.residents.find(p=>p.id===3).roomId=addWorldFacility(v,'water',26,{id:9381,col:7}).id;
    s.residents.at(-1).roomId=addWorldFacility(v,'drone_bay',33).id;
    for(const p of s.residents.slice(0,2)){p.stats.str=4;p.outfitId=null;}
    assert.notEqual(decide(v,productive).choice?.from,9381);
    const {choice:c,reason}=decide(v,cfg);
    assert.deepEqual([c.kind,c.from,c.room],['assign',9381,3]);
    assert.match(reason,/比现状和只调岗均预计零件.*提前/);
    s.residents.find(p=>p.id===c.id).roomId=c.room;
    const step=decide(v,cfg).choice;
    assert.deepEqual([step.kind,step.productionGain,step.refit.type],['demolish','parts',hot?'cooling_tower':'power']);
    assert.notEqual(decide(v,productive).choice?.kind,'demolish');
  }
});
test('满层换建：非满层、合并、高级、库存、施工、居民、原岗及保护层不可拆',()=>{
  const v=worldRefitView(),step=decide(v,productive).choice;
  const checks=[r=>r.level=2,r=>r.stored=.01,r=>r.locked=true,r=>r.separate=true,r=>r.sleeping=true,r=>r.unpowered=true,
    r=>r.damaged=true,r=>r.upgradeAt=v.serverTime+60000,r=>r.upgradeQueuedAt=v.serverTime-10000,
    (r,s)=>s.residents[0].roomId=r.id,(r,s)=>s.rooms.find(i=>i.id===8132).width=4,
    (r,s)=>{r.col=6;r.width=2;s.rooms.find(i=>i.id===8132).width=4;},
    (r,s)=>{s.rooms=s.rooms.filter(i=>i!==r);},r=>r.type='quarters',r=>r.type='battery_bank'];
  for(const mutate of checks){
    const x=structuredClone(v),s=x.state;
    mutate(s.rooms.find(r=>r.id===9000),s);
    assert.notEqual(decide(x,productive).choice?.kind,'demolish',String(mutate));
    assert.ok(api.allow(step,api.model(x),productive,{},null,x.serverTime),String(mutate));
  }
  for(const record of [{campaign:{roles:[{id:199,original:9000}]}},{rushFloors:[{vault:v.vaultNo,floor:32,signature:'old'}]}]){
    assert.notEqual(decide(v,productive,record).choice?.kind,'demolish');
    assert.ok(api.allow(step,api.model(v),productive,record,null,v.serverTime));
  }
});
test('满层换建：合并批次不回本、拆后会掉级或仓容溢出均保留旧房',()=>{
  const low=worldRefitView();
  low.state.residents.filter(p=>p.roomId===8132).slice(-2).forEach(p=>p.roomId=4);
  assert.notEqual(decide(low,productive).choice?.kind,'demolish');
  const edge=worldRefitView(),s=edge.state;
  s.rooms=s.rooms.filter(r=>!(r.id>=7045&&r.id<=7049));
  Object.assign(s.rooms.find(r=>r.id===7050),{width:3,level:2});
  addWorldFacility(edge,'storage',50,{id:9250,col:5});
  assert.notEqual(decide(edge,productive).choice?.kind,'demolish');
  assert.equal(edge.progress.score,1221);
  const store=worldRefitView();
  store.state.rooms.find(r=>r.id===9000).type='storage';
  const step=decide(store,productive).choice;
  assert.equal(step.kind,'demolish');
  store.state.resources.water=api.model(store).caps.water-1;
  assert.notEqual(decide(store,productive).choice?.kind,'demolish');
  assert.ok(api.allow(step,api.model(store),productive,{},null,store.serverTime));
});
test('满层换建：整批未增、调岗抵消、未回本和备料延误均不足以拆房',()=>{
  const model={production:{parts:3}},baseline={day:60,third:200,thirdScrap:3000,goalAt:45};
  const plan={baseline,hard:true,gap:60};
  const benefit=(changes,net=400,rate=3)=>api.refitBenefit(model,plan,{forecast:{...baseline,...changes},net,rate},400);
  assert.equal(benefit({thirdScrap:3000},420),null);
  assert.equal(benefit({thirdScrap:3100}),null);
  assert.equal(benefit({thirdScrap:3100,day:59},420),null);
  assert.equal(benefit({thirdScrap:3100,third:199},420),null);
  assert.equal(benefit({thirdScrap:3100,goalAt:46},420),null);
  assert.equal(benefit({thirdScrap:3100,third:null},420),null);
  assert.equal(benefit({thirdScrap:3100},420).resource,'scrap');
  assert.equal(benefit({day:70,third:205},390,4),null);
  assert.equal(benefit({day:70,third:205,goalAt:40},390,3),null);
  assert.equal(benefit({day:70,third:205,goalAt:40},390,4).resource,'parts');
  baseline.goalAt=null;
  assert.equal(benefit({day:70},390,4),null);
  assert.equal(benefit({day:70,third:205},390,4).resource,'parts');
  plan.hard=false;
  assert.equal(benefit({day:70,third:205},390,4),null);
});
test('满层换建：炉旁优先降温或补电站，原位接续后才补岗',()=>{
  for(const hot of [false,true]){
    const v=shelter(),s=v.state,cfg={...productive,steelTarget:10};
    const furnace=s.rooms.find(r=>r.id===2001);
    furnace.width=hot?3:1;furnace.col=hot?4:6;s.resources.parts=0;
    addWorldFacility(v,'storage',26,{id:9380,width:hot?2:4});
    const tail=addWorldFacility(v,'water',26,{id:9381,col:7});
    s.residents.at(-1).roomId=addWorldFacility(v,'drone_bay',33).id;
    for(const p of s.residents.slice(0,2)){p.stats.str=4;p.outfitId=null;}
    const noDemand=decide(v,{...cfg,steelTarget:0});
    assert.notEqual(noDemand.choice?.kind,'demolish');
    const {choice:step,reason}=decide(v,cfg);
    assert.equal(step.productionGain,'parts');
    assert.match(reason,hot?/多入仓 12 \/ 24，提前 5 小时 40 分钟/:/多入仓 12 \/ 40，提前 7 小时 40 分钟/);
    assert.deepEqual([step.kind,step.id,step.refit.type],['demolish',9381,hot?'cooling_tower':'power']);
    s.rooms=s.rooms.filter(r=>r!==tail);
    const replacement=decide(v,cfg,{worldRefit:step.refit}).choice;
    assert.deepEqual([replacement.kind,replacement.type,replacement.col],['build',step.refit.type,7]);
    const site=addWorldFacility(v,replacement.type,26,{col:7});
    const staff=decide(v,cfg).choice;
    assert.deepEqual([staff.kind,staff.room],['assign',site.id]);
    const before=api.model(v);
    s.residents.find(p=>p.id===staff.id).roomId=staff.room;
    const after=api.model(v);
    assert.ok(after.production.parts>before.production.parts);
    if(hot)assert.equal(after.floors.find(r=>r.floor===26).efficiency,1);
    else assert.ok(Math.abs(after.production.parts/before.production.parts-1.2)<1e-9);
  }
});
test('满层换建：只省维修费不拆房，旧版已拆的港口旁仍原位补仓',()=>{
  const v=worldRefitView(),s=v.state;
  s.rooms=s.rooms.filter(r=>![6053,6054].includes(r.id));
  Object.assign(s.rooms.find(r=>r.id===8132),{type:'drone_bay',level:1});
  assert.notEqual(decide(v,productive).choice?.kind,'demolish');
  assert.equal(api.works(api.model(v),productive,{}).repairFactor,.75);
  // 复现 1.20.25 已确认拆除时保存的原位补建记录。
  const refit={vaultNo:v.vaultNo,oldId:9000,floor:32,col:7,type:'storage',scrap:1248,signature:'[[8132,"drone_bay",2,5,1,false]]'};
  s.rooms=s.rooms.filter(r=>r.id!==9000);
  const build=decide(v,productive,{worldRefit:refit}).choice;
  assert.deepEqual([build.kind,build.type,build.floor,build.col],['build','storage',32,7]);
  const empty=structuredClone(v);
  empty.state.residents.filter(p=>p.roomId===8132).forEach(p=>p.roomId=null);
  const resume=decide(empty,productive,{worldRefit:refit}).choice;
  assert.deepEqual([resume.kind,resume.type,resume.floor,resume.col],['build','storage',32,7]);
  empty.state.rooms.find(r=>r.id===8132).damaged=true;
  assert.equal(decide(empty,productive,{worldRefit:refit}).choice,undefined);
  addWorldFacility(v,'storage',32,{id:9382,col:7});
  assert.equal(api.works(api.model(syncWorldLevel(v)),productive,{}).repairFactor,.75*.85);
  assert.notEqual(decide(v,productive).choice?.kind,'demolish');
});
test('均衡余量：高库存持续下挖，其他生产和升级无可选项时补追级工程，独立核验授权',()=>{
  const v=fiveSites(),s=v.state;
  s.digging={floor:73,doneAt:v.serverTime+43200000};
  addWorldFacility(v,'battery_bank',41,{level:3,width:3});
  const cfg={...rich,upgrade:false,protectedFloors:[31,32]};
  for(const r of s.rooms)if(r.type!=='elevator'&&r.type!=='door')r.locked=true;
  for(const p of s.residents)p.locked=true;
  const result=decide(v,cfg),c=result.choice;
  assert.equal(c?.kind,'build',result.reason);
  assert.ok(c.rush?.balanced&&c.floor<70);
  assert.equal(api.allow(c,api.model(v),cfg,{},null,v.serverTime),'');
  for(const change of [{growthMode:'economy'},{build:false},{worldLife:false},{optimize:false}]){
    assert.ok(api.allow(c,api.model(v),{...cfg,...change},{},null,v.serverTime));
    assert.equal(decide(v,{...cfg,...change}).choice?.rush,undefined);
  }
});
test('过热分流：五连三级炉与满级塔 45/38，保留原塔和班组，按回执分一格到新层并配塔',()=>{
  const v=hotSmelterView(),s=v.state,before=api.model(v);
  assert.ok(before.floors.some(r=>r.floor===32&&r.heat===45&&r.cooling===38));
  let record={};
  const cfg={...productive,protectedFloors:[31]};
  for(const action of ['split_room','move_room',...Array(5).fill('auto_merge'),'build']){
    const g=decide(v,cfg,record),c=g.choice;
    assert.equal(c?.action??c?.kind,action,JSON.stringify([c?.title,g.reason]));
    assert.equal(api.allow(c,api.model(v),cfg,record,null,v.serverTime),'');
    if(action==='build'){
      assert.deepEqual([c.type,c.floor,c.col],['cooling_tower',record.worldLayout.dest,3]);
      addWorldFacility(v,c.type,c.floor,{id:9999,col:3,width:1,level:1});
      const next=decide(v,cfg);assert.equal(next.choice?.room,9999,next.reason);
      s.residents.find(p=>p.id===next.choice.id).roomId=9999;
      const after=api.model(v);
      assert.ok(after.production.parts>before.production.parts);
      assert.ok(after.floors.filter(h=>[32,c.floor].includes(h.floor)).every(h=>h.heat<=h.cooling));
      assert.equal(s.rooms.find(r=>r.id===9981).col,6);
      assert.equal(s.residents.filter(p=>s.rooms.some(r=>r.type==='smelter'&&r.id===p.roomId&&[32,c.floor].includes(r.floor))).length,10);
    }else record=layoutReceipt(v,c);
  }
});
test('过热分流：保护层、锁人、停电、预算不足及不增产时不拆，收益消失恢复合并',()=>{
  const cfg={...productive,protectedFloors:[31]};
  for(const changes of [{protectedFloors:[31,32]},{optimize:false},{worldLife:false},{worldStaff:false},
      {budgetMode:'daily',scrapLimit:1,partsLimit:1}]){
    assert.notEqual(decide(hotSmelterView(),{...cfg,...changes}).choice?.layout?.divert,true,JSON.stringify(changes));
  }
  for(const mutate of [s=>s.residents.find(p=>p.roomId===9981).locked=true,
      s=>s.rooms.find(r=>r.id===9981).unpowered=true,s=>s.residents.find(p=>p.roomId===8132).locked=true]){
    const v=hotSmelterView();mutate(v.state);
    assert.notEqual(decide(v,cfg).choice?.layout?.divert,true,String(mutate));
  }
  const v=hotSmelterView(),s=v.state,split=decide(v,cfg).choice,record=layoutReceipt(v,split);
  s.resources.parts=api.model(v).caps.parts;
  assert.equal(decide(v,cfg,record).choice?.action,'auto_merge');
  const full=hotSmelterView();full.state.resources.parts=api.model(full).caps.parts;
  assert.notEqual(decide(full,cfg).choice?.layout?.divert,true);
});
test('过热分流：原塔投入或工厂库存丢失、分流标志异常时拒绝接续',()=>{
  for(const mutate of [s=>s.rooms.find(r=>r.id===9981).invested.scrap--,
      s=>s.rooms.filter(r=>r.floor===32&&r.type==='smelter').forEach(r=>r.stored=0)]){
    const v=hotSmelterView(),cfg={...productive,protectedFloors:[31]},step=decide(v,cfg).choice;
    const bad=structuredClone(step);bad.layout.divert='true';
    assert.ok(api.allow(bad,api.model(v),cfg,{},null,v.serverTime));
    layoutReceipt(v,step);mutate(v.state);
    assert.equal(api.layoutAfter(api.model(v),step),null);
  }
});
for(const growthMode of ['rush','balanced'])for(const full of [true,false])
test('1.20.51 下挖独立于施工位，'+growthMode+(full?'五项在建':'极寒峰中')+'核验预算、保护层和重复',()=>{
  const v=fiveSites(),s=v.state,cfg={...rich,growthMode,peakProduction:true,build:false,upgrade:false};
  if(full){
    for(let i=0;i<5;i++){
      const c=decide(v,{...rich,dig:false}).choice;
      addWorldFacility(v,c.type,c.floor,{id:9300+i,col:c.col,builtAt:v.serverTime+480000});
      s.resources.scrap-=c.cost.scrap;
    }
  }else productionCold(v,-1,4);
  const g=decide(v,cfg);
  assert.equal(g.used,full?5:0);
  assert.equal(g.choice?.kind,'dig',g.reason);
  assert.equal(g.digPlan.floor,73);
  assert.ok(g.digPlan.available>=g.choice.cost.scrap);
  assert.equal(api.allow(g.choice,api.model(v),cfg,{},null,v.serverTime),'');
  for(const extra of [{dig:false},{protectedFloors:[73]},{budgetMode:'daily',scrapLimit:g.choice.cost.scrap-1},...full?[]:[{peakProduction:false}]])
    assert.notEqual(decide(v,{...cfg,...extra}).choice?.kind,'dig');
  s.digging={floor:73,doneAt:v.serverTime+3600000};
  assert.notEqual(decide(v,cfg).choice?.kind,'dig');
});
test('1.20.51 峰中发电余量不足20%，仅保供通过且离岗不降电食水才补派',()=>{
  const v=productionCold(worldSurplusView(),-1,4),s=v.state;
  s.resources.stimpak=374;Object.assign(v.drops,{minMinutes:120,tierPermille:[50,70,90,110,130,150]});
  const m=api.model(v),policy={...rich,peakProduction:true};
  const settings={explore:true,sodaEfficiency:true,stimpaks:2,reserve:2,tier:0,hours:6,guardResidents:2,guardPowerPercent:50};
  m.production.power=m.demand.power*1.04;
  const next=peakPolicy=>api.explore(m,settings,{},200,{peakPolicy}).choice;
  assert.equal(next(undefined),null);
  assert.equal(next({...policy,peakProduction:false}),null);
  const c=next(policy);
  assert.equal(c?.kind,'explore-start');
  const worker=s.residents.find(p=>p.id===c.id);
  assert.ok(worker.roomId===null||s.rooms.some(r=>r.id===worker.roomId&&r.type==='scrap'));
  const power=s.resources.power;s.resources.power=4*m.demand.power;
  assert.equal(next(policy),null);
  s.resources.power=power;m.production.power=m.demand.power-.5;
  assert.equal(next(policy),null);
});
function fiveSites(){
  const v=worldSurplusView();
  v.state.rooms=v.state.rooms.filter(r=>![6051,6052,6053,6054].includes(r.id));
  return syncWorldLevel(v);
}
for(const growthMode of ['balanced','rush'])test('五位并行：'+growthMode+'无排队时连续填满五个独立楼层，不发第六单，完工补位',()=>{
  const v=fiveSites(),s=v.state,cfg={...rich,dig:false,growthMode},started=[],floors=new Set();
  for(let i=0;i<5;i++){
    const g=decide(v,cfg),c=g.choice;
    assert.deepEqual([g.used,g.queued,g.slots,c?.kind],[i,0,5,'build'],g.reason);
    assert.equal(api.allow(c,api.model(v),cfg,{},null,v.serverTime),'');
    assert.equal(floors.has(c.floor),false);
    assert.equal(new Set(g.keepHome).size,Math.min(3,i));
    floors.add(c.floor);started.push(c);
    addWorldFacility(v,c.type,c.floor,{id:9300+i,col:c.col,builtAt:v.serverTime+480000});
    s.resources.scrap-=c.cost.scrap;
    assert.ok(api.allow(c,api.model(v),cfg,{},null,v.serverTime));
  }
  const full=decide(v,cfg);
  assert.equal(full.used,5);
  assert.equal(full.choice,undefined);
  assert.match(full.reason,/施工位已满/);
  const stale={...started[0],floor:39};
  assert.match(api.allow(stale,api.model(v),cfg,{},null,v.serverTime),/施工位已满/);
  s.rooms.find(r=>r.id===9303).builtAt=0;
  const next=decide(v,cfg);
  assert.equal(next.used,4);
  assert.ok(['build','upgrade'].includes(next.choice?.kind),next.reason);
  assert.equal(api.allow(next.choice,api.model(v),cfg,{},null,v.serverTime),'');
  const port=s.rooms.find(r=>r.id===6050);
  for(const field of ['damaged','sleeping']){
    port[field]=true;
    assert.equal(decide(v,cfg).slots,4);
    assert.match(api.allow(next.choice,api.model(v),cfg,{},null,v.serverTime),/施工位已满/);
    port[field]=false;
  }
  s.builderHired=false;
  assert.equal(decide(v,cfg).slots,4);
  assert.match(api.allow(next.choice,api.model(v),cfg,{},null,v.serverTime),/施工位已满/);
});
for(const growthMode of ['balanced','rush'])test('五位并行：'+growthMode+'持续下挖期间仍可排满五项建筑，费用逐单扣除',()=>{
  const v=fiveSites(),s=v.state,cfg={...rich,growthMode,dig:true},floors=new Set();
  for(let i=0;i<6;i++){
    const g=decide(v,cfg),c=g.choice;
    assert.deepEqual([g.slots,g.used,g.queued],[5,floors.size,0]);
    assert.ok(c,g.reason);
    assert.equal(api.allow(c,api.model(v),cfg,{},null,v.serverTime),'');
    if(c.kind==='dig'){
      assert.equal(s.digging==null,true);
      assert.equal(c.floor,73);
      s.digging={floor:c.floor,doneAt:v.serverTime+3600000};
    }else{
      assert.equal(c.kind,'build');
      assert.equal(floors.has(c.floor),false);
      floors.add(c.floor);
      addWorldFacility(v,c.type,c.floor,{id:9300+i,col:c.col,builtAt:v.serverTime+480000});
    }
    s.resources.scrap-=c.cost.scrap;s.resources.parts-=c.cost.parts;
    assert.ok(s.resources.scrap>=0&&s.resources.parts>=0);
  }
  const full=decide(v,cfg);
  assert.deepEqual([s.digging?.floor,floors.size,full.used,full.slots,full.choice],[73,5,5,5,undefined]);
  assert.match(full.reason,/施工位已满/);
});
test('五位并行：仅一名值班人选时留给在建项目，仍可安排独立无人工程',()=>{
  const v=fiveSites(),s=v.state;
  for(const p of s.residents)if(p.id!==12)p.locked=true;
  const first=decide(v,productive).choice;
  assert.equal(first.type,'air_scrubber');
  addWorldFacility(v,first.type,first.floor,{id:9300,col:first.col,builtAt:v.serverTime+480000});
  s.resources.scrap-=first.cost.scrap;
  const next=decide(v,productive);
  assert.deepEqual(Array.from(next.keepHome),[12]);
  assert.equal(next.choice.kind,'build');
  assert.ok(['battery_bank','storage'].includes(next.choice.type));
  assert.notEqual(next.choice.floor,first.floor);
});
test('均衡托管先建首港，回执确认后有余额就能并行开挖',()=>{
  const v=worldGrowthView(),c={...rich,steelTarget:10,optimize:false};
  const first=decide(v,c).choice;
  assert.equal(first.type,'drone_bay');
  addWorldFacility(v,first.type,first.floor,{col:first.col,builtAt:v.serverTime+600000});
  v.state.resources.scrap-=first.cost.scrap;
  assert.equal(decide(v,c).choice.kind,'dig');
});
test('高库存均衡发展：两项在建、两项已核价排队和空层并存时挖第73层，确认后继续建房',()=>{
  const v=worldSurplusView(),m=api.model(v),g=decide(v,rich);
  assert.deepEqual([g.used,g.queued,g.slots,g.queue.scrap,g.queue.parts],[2,2,5,10550,45]);
  assert.deepEqual([g.choice?.kind,g.choice?.floor,g.choice?.points],['dig',73,3]);
  assert.equal(api.allow(g.choice,m,rich,{},null,m.now),'');
  assert.match(api.summary(m,api.works(m,rich,{}),g,rich),/排队已超 24 小时.*42 层.*41 层/);
  v.state.digging={floor:73,doneAt:v.serverTime+43200000};
  const after=decide(v,rich);
  assert.equal(after.choice?.kind,'build');
  assert.equal(after.progress.committed,g.progress.committed+3);
});
test('并行下挖仍核对预留、排队、日额、授权、灾变、库存、目标层和等级',()=>{
  const v=worldSurplusView(),only={...rich,worldStaff:false,build:false,upgrade:false};
  const cost=Math.ceil(120*73**1.4);
  const daily={...only,budgetMode:'daily',scrapLimit:cost+10550};
  assert.equal(decide(v,daily).choice?.kind,'dig');
  for(const extra of [{...daily,spent:{scrap:1}},{growthMode:'economy'},{dig:false},{protectedFloors:[73]},{scrapReserve:250000}])
    assert.equal(decide(v,{...only,...extra}).choice,undefined,JSON.stringify(extra));
  assert.equal(api.develop(api.model(v),only,{},null,'production').choice,undefined);
  v.env.disaster={type:'acid_rain',prepEndsAt:v.serverTime+60000,peakEndsAt:v.serverTime+900000};
  assert.equal(decide(v,only).choice,undefined);delete v.env.disaster;
  v.state.resources.power=1;assert.equal(decide(v,only).choice,undefined);v.state.resources.power=6000;
  v.state.builderHired=false;assert.equal(decide(v,only).choice,undefined);v.state.builderHired=true;
  v.state.rooms.find(r=>r.id===6051).upgradeQueuedAt=v.serverTime;
  assert.equal(decide(v,only).choice,undefined);
});
test('持续下挖：只够一层且远低于六成仓也开工，差一份投料即等到账，完工重算第74层',()=>{
  const v=worldSurplusView(),s=v.state,opts={...rich,worldStaff:false,build:false,upgrade:false};
  const cost=Math.ceil(120*73**1.4);
  s.resources.scrap=10550+100+cost+39;
  const wait=decide(v,opts);
  assert.equal(wait.choice,undefined);assert.equal(wait.digPlan.available,cost-1);
  assert.match(wait.digPlan.reason,/投料还差 1/);
  s.resources.scrap++;
  assert.ok(s.resources.scrap<api.model(v).caps.scrap*.2);
  const first=decide(v,opts);
  assert.equal(first.choice.floor,73);assert.equal(first.choice.cost.scrap,cost);
  s.resources.scrap-=cost;
  s.digging={floor:73,doneAt:v.serverTime+3600000};
  assert.equal(decide(v,opts).choice,undefined);
  s.resources.scrap+=Math.ceil(120*74**1.4);
  assert.equal(decide(v,opts).choice,undefined);
  s.depth++;s.rooms.push({...s.rooms.find(r=>r.type==='elevator'),id:3073,floor:73});s.digging=null;
  const next=decide(v,opts);
  assert.equal(next.choice.floor,74);assert.equal(next.choice.cost.scrap,Math.ceil(120*74**1.4));
});
test('设施报表：13 种设施按格盘点，区分未解锁、无邻位、排队和缺人',()=>{
  const v=worldSurplusView();
  addWorldFacility(v,'radar_station',31);
  const read=()=>{
    const g=decide(v,rich),m=api.model(v);
    return api.facilities(m,rich,api.plan(m,rich,{}),g);
  };
  const report=read();
  assert.equal(report.split('\n').filter(line=>/^[^ ]+ \d+\/\d+ · /.test(line)).length,13);
  assert.match(report,/精密冶炼炉 2\/7 .*排队 5/);
  assert.match(report,/深空雷达站 0\/1 .*缺人 1/);
  assert.match(report,/装备改装台 0\/0 .*tech_mod_bench/);
  v.env.unlockedTechs.push('tech_mod_bench');
  assert.match(read(),/装备改装台 0\/0 .*紧邻/);
});
for(const sleeping of [true,false])test('空炉启停：'+(sleeping?'达标节电':'缺料唤醒')+'须有免费同向回执、人员和楼层复核',()=>{
  const v=shelter(),s=v.state,r=s.rooms.find(r=>r.id===2001);
  r.sleeping=!sleeping;r.width=1;
  s.residents[0].roomId=s.residents[1].roomId=1000;s.residents.at(-1).locked=true;
  s.resources.parts=sleeping?150:0;
  const m=api.model(syncWorldLevel(v)),action={type:'set_room_sleeping',roomId:r.id,sleeping},after=structuredClone(v);
  after.state.rooms.find(a=>a.id===r.id).sleeping=sleeping;
  const proof=api.proof(m,{action},200,{view:after});
  assert.equal(proof.sleeping,sleeping);
  after.state.resources.scrap--;assert.equal(api.proof(m,{action},200,{view:after}),null);
  const params={...rich,dig:false,build:false,upgrade:false,furnaceCycle:true,steelTarget:10,furnaceProof:proof};
  const select=(extra={},record={})=>decide(v,{...params,...extra},record).choice;
  const c=select();
  assert.deepEqual([c.kind,c.id,c.sleeping],['sleep',r.id,sleeping]);
  assert.equal(api.allow(c,m,params,{},null,m.now),'');
  assert.match(api.allow({...c,worldGrowth:false},m,params,{},null,m.now),/授权/);
  for(const extra of [{furnaceCycle:false},{worldStaff:false},{protectedFloors:[26]},{furnaceProof:null},
      {furnaceProof:{...proof,at:m.now-86400001}},{furnaceProof:{...proof,sleeping:!sleeping}},{furnaceProof:{...proof,vault:999999}}])
    assert.notEqual(select(extra)?.kind,'sleep');
  assert.notEqual(select({},{campaign:{roles:[{original:r.id}]}})?.kind,'sleep');
  r.stored=1;assert.notEqual(select()?.kind,'sleep');r.stored=0;
  r.locked=true;assert.notEqual(select()?.kind,'sleep');r.locked=false;
  s.residents.at(-1).roomId=r.id;assert.notEqual(select()?.kind,'sleep');
  assert.match(api.allow(c,api.model(v),params,{},null,m.now),/人员/);
});
test('高库存追级：改装台优先使用制作工坊相邻空位，科技、热量和保护层不可跳过',()=>{
  const v=worldSurplusView(),c={...rich,dig:false,upgrade:false,crafting:false};
  addWorldFacility(v,'tailor',31);
  v.env.unlockedTechs.push('tech_mod_bench');
  const choice=decide(v,c).choice;
  assert.deepEqual([choice?.type,choice?.floor,choice?.col],['mod_bench',31,3]);
  assert.notEqual(decide(v,{...c,protectedFloors:[31]}).choice?.type,'mod_bench');
  v.env.unlockedTechs=[];assert.notEqual(decide(v,c).choice?.type,'mod_bench');
  v.env.unlockedTechs=['tech_mod_bench'];
  addWorldFacility(v,'smelter',31,{id:9998,level:3});
  v.state.rooms.find(r=>r.type==='tailor').col=3;
  assert.notEqual(decide(v,c).choice?.type,'mod_bench');
});
test('均衡追级：有回收余量时提前给核聚变堆补第二人，保留最后一名回收员和返岗席位',()=>{
  const v=worldSurplusView(),s=v.state,unit=addWorldFacility(v,'fusion_reactor',31);
  v.env.unlockedTechs.push('tech_fusion_core');
  const crew=s.residents.filter(p=>s.rooms.some(r=>r.type==='power'&&r.id===p.roomId));
  for(const [i,p] of crew.slice(0,27).entries())p.roomId=1000+Math.floor(i/6);
  crew[27].roomId=unit.id;
  const c={...rich,dig:false,build:false,upgrade:false};
  const m=api.model(v),g=decide(v,c);
  assert.ok(m.production.power>(m.demand.power+7)*1.2&&m.production.power<(m.demand.power+7)*1.3,JSON.stringify([m.production.power,m.demand.power]));
  assert.equal(g.choice?.room,unit.id);
  assert.equal(s.rooms.find(r=>r.id===g.choice.from)?.type,'scrap');
  assert.ok(s.residents.filter(p=>p.roomId===g.choice.from).length>1);
  assert.notEqual(decide(v,{...c,protectedFloors:[31]}).choice?.room,unit.id);
  assert.notEqual(decide(v,{...c,worldStaff:false}).choice?.room,unit.id);
  const training=addWorldFacility(v,'training',32,{trainStat:'int'});
  crew[0].roomId=training.id;
  assert.notEqual(decide(v,c,{campaign:{roles:[{id:crew[0].id,role:'training',purpose:'production',destination:unit.id,room:training.id,returning:true}]}}).choice?.room,unit.id);
});
test('高库存追级：功能建筑可凭实际等级分升级，科技、值班、授权和过热限制仍有效',()=>{
  const v=worldSurplusView(),r=addWorldFacility(v,'radar_station',31),c={...rich,dig:false,build:false};
  v.env.unlockedTechs.push('tech_deep_radar');
  v.state.residents[4].roomId=r.id;
  assert.equal(decide(v,c).choice?.id,r.id);
  assert.notEqual(decide(v,{...c,protectedFloors:[31]}).choice?.id,r.id);
  assert.notEqual(decide(v,{...c,growthMode:'economy'}).choice?.id,r.id);
  v.env.unlockedTechs=[];
  assert.notEqual(decide(v,c).choice?.id,r.id);
  v.env.unlockedTechs=['tech_deep_radar'];r.type='awakening_pod';
  v.env.unlockedTechs.push('tech_awakening_lab');r.level=2;
  assert.notEqual(decide(v,c).choice?.id,r.id);
});
test('均衡发展：施工后逐项补齐五种缺少的高级设施，值班候选确认后才开下一项',()=>{
  const v=worldSurplusView(),s=v.state,c={...rich,upgrade:false,dig:false};
  v.env.unlockedTechs.push('tech_fusion_core');
  const built=[];
  for(let i=0;i<5;i++){
    const project=decide(v,c).choice;
    assert.equal(project.kind,'build');
    const {type,floor,col,cost}=project;
    assert.ok(!built.includes(type));
    s.resources.scrap-=cost.scrap;
    const room=addWorldFacility(v,type,floor,{id:9200+i,col,builtAt:v.serverTime+480000});
    built.push(type);
    assert.notEqual(decide(v,c).choice?.type,type);
    room.builtAt=0;
    if(type==='battery_bank')continue;
    const staff=decide(v,c).choice;
    assert.equal(staff?.kind,'assign');assert.equal(staff.room,room.id);
    s.residents.find(p=>p.id===staff.id).roomId=room.id;
  }
  assert.deepEqual(built.sort(),['air_scrubber','battery_bank','cooling_tower','fusion_reactor','hydroponics']);
});
test('无人机港停工会失去最后一个可用施工位时先做其他工程',()=>{
  const v=worldSurplusView(),s=v.state,c={...rich,build:false,dig:false};
  const port=s.rooms.find(r=>r.id===6050);port.level=1;
  assert.notEqual(decide(v,c).choice?.id,port.id);
  s.rooms.find(r=>r.id===6053).builtAt=0;
  assert.equal(decide(v,c).choice?.id,port.id);
});
test('保护层支持连续范围、去重及错误输入拒绝',()=>{
  assert.deepEqual(api.parse('1, 3-6，5、88'),[1,3,4,5,6,88]);
  assert.deepEqual(api.parse(''),[]);
  assert.deepEqual(api.parse('12，14 至 16、18 ～ 19 21–22'),[12,14,15,16,18,19,21,22]);
  const existing=[16,14,12,15,14];
  assert.equal(api.floorText(existing),'12,14-16');assert.deepEqual(existing,[16,14,12,15,14]);
  assert.equal(api.floorText(api.parse('1 至 1000')),'1-1000');assert.equal(api.floorText([]),'');
  for(const bad of ['0','2-1','1,1001','1,,--','a','1 至','1-2-3','12 ~ ~ 15'])assert.equal(api.parse(bad),null);
});
test('200 人排队待核价仍免费补岗，锁定、原岗及仓容不足均不得强派',()=>{
  const v=shelter(),s=v.state,idle=s.residents.at(-1),cfg={...config,worldStaff:true};
  s.rooms.find(r=>r.id===2004).upgradeQueuedAt=v.serverTime-1;
  const r=decide(v,cfg);
  assert.equal(r.queue.ready,false);assert.equal(r.choice.kind,'assign');
  assert.equal(r.choice.id,idle.id);assert.equal(r.choice.from,null);assert.match(r.reason,/不耗材料/);
  idle.locked=true;
  assert.notEqual(decide(v,cfg).choice?.id,idle.id);
  idle.locked=false;idle.hp=1;
  assert.notEqual(decide(v,cfg).choice?.id,idle.id);
  idle.hp=100;
  assert.notEqual(decide(v,cfg,{campaign:{roles:[{id:idle.id,room:1,from:null,role:'training'}]}}).choice?.id,idle.id);
  assert.equal(decide(v,{...cfg,worldStaff:false}).choice,undefined);
  const caps=api.model(v).caps;
  for(const k of ['power','scrap','water','food'])s.resources[k]=caps[k];
  assert.notEqual(decide(v,cfg).choice?.id,idle.id);
});
test('回收站无可用席位时选有仓容的生产岗，不使用过热、休眠或手动保护层',()=>{
  const v=shelter(),s=v.state,cfg={...config,worldStaff:true};
  // 把部分多人供给岗的冗余员工移到回收站，保持全所废料净增长。
  const staff=s.residents.filter(p=>s.rooms.find(r=>r.id===p.roomId)?.type==='power');
  for(const r of s.rooms.filter(r=>r.type==='scrap')){
    while(s.residents.filter(p=>p.roomId===r.id).length<r.width*2){
      const person=staff.shift();
      if(s.residents.filter(p=>p.roomId===person.roomId).length>2)person.roomId=r.id;
    }
  }
  assert.ok(s.rooms.filter(r=>r.type==='scrap').every(r=>s.residents.filter(p=>p.roomId===r.id).length===r.width*2));
  const choice=decide(v,cfg).choice;
  assert.equal(choice.kind,'assign');assert.equal(choice.from,null);
  const room=s.rooms.find(r=>r.id===choice.room);
  assert.ok(['water','diner','power'].includes(room.type));
  const next=decide(v,{...cfg,protectedFloors:[room.floor]}).choice;
  assert.notEqual(s.rooms.find(r=>r.id===next?.room)?.floor,room.floor);
});
test('练级缺战力时，只把闲置六档武器优先给本轮可离岗的候选，不动受保护者',()=>{
  const v=worldGrowthView(),s=v.state;
  const pair=s.residents.filter(p=>p.roomId===null).slice(0,2);
  if(pair.length<2)pair.splice(0,pair.length,...s.residents.slice(-2));
  for(const p of pair){p.roomId=null;p.weaponId=null;}
  const held=new Set(s.residents.filter(p=>!pair.includes(p)).map(p=>p.id));
  s.items.push({id:19001,slot:'weapon',tier:6,name:'六档武器',damage:[20,30]});
  const m=api.model(v),ids=pair.map(p=>p.id).sort((a,b)=>a-b);
  assert.equal(api.equip(m,held,[]).id,ids[0]);
  assert.equal(api.equip(m,held,[],{trainees:[ids[1]]}).id,ids[1]);
  held.add(ids[1]);assert.equal(api.equip(m,held,[],{trainees:[ids[1]]}).id,ids[0]);
  assert.equal(api.equip(m,held,[19001],{trainees:ids}),null);
});
test('全员 50 级模式普通探险按 2+4，满级和不足最强战力九成者不能占席',()=>{
  const m=api.model(shelter()),people=m.state.residents.slice(0,10),record={trips:[],levelingVisits:[]};
  people.forEach((p,i)=>{p.xp=[7203,7100,7000,90,99,105,110,1,120,90][i];p.stats.int=10;});
  const trip={hours:2,cycleHours:3,tier:2},combat=p=>p.id===people[7].id?89:100;
  const pick=()=>api.rank(m,people.filter(p=>!record.trips.some(t=>t.resident===p.id)),trip,combat,record,'all')[0];
  record.levelingVisits=[{id:people[3].id,at:m.now-3600000,count:10}];
  for(let i=0;i<6;i++){
    const row=pick(),t={id:80+i,tier:2,resident:row.p.id,startedAt:m.now,vaultNo:m.view.vaultNo,lane:row.growth.lane};
    record.trips.push(t);m.state.explorers.push({...t,residentId:t.resident});
  }
  const lane=k=>record.trips.filter(t=>t.lane===k).map(t=>t.resident);
  assert.deepEqual(lane('sprint'),people.slice(1,3).map(p=>p.id));
  assert.deepEqual(lane('catchup'),[9,4,5,6].map(i=>people[i].id));
  assert.equal(api.rank(m,[people[0],people[7]],trip,combat,{},'all').length,0);
  assert.equal(api.rank(m,[people[0]],trip,combat,{},false).length,1);
});
test('补岗后备路径也保留待收批次、归队仓容，条件恢复后重新选岗',()=>{
  const view=shelter(),cfg={...config,build:false,upgrade:false,dig:false,worldStaff:true};
  const model=api.model(view),rows=new Map(model.rooms.map(row=>[row.id,row]));
  const resident=view.state.residents.at(-1).id;
  for(const room of view.state.rooms){
    const row=rows.get(room.id);
    if(row.batch>0)room.stored=row.batch;
  }
  assert.notEqual(decide(view,cfg).choice?.id,resident,'每间都有一批待收时不再补人');
  const open=view.state.rooms.find(room=>room.id===8);
  open.stored=0;
  const free=model.caps.scrap-view.state.resources.scrap;
  const batch=rows.get(open.id).batch;
  const assign=reserved=>decide(view,{...cfg,explorerReserve:{scrap:reserved}}).choice;
  assert.notEqual(assign(free-batch+1)?.id,resident,'可用仓容少一单位也不能放入整批');
  const choice=assign(free-batch);
  assert.deepEqual([choice?.kind,choice?.id,choice?.room],['assign',resident,open.id]);
});
test('零产量恢复回收只派往可入仓的空站，待收、归队预留和保护层都生效',()=>{
  const view=shelter(),{residents,rooms,resources}=view.state,stations=rooms.filter(r=>r.type==='scrap');
  const cfg={...config,build:false,upgrade:false,dig:false,worldStaff:true,worldClaims:false};
  for(const p of residents)if(stations.some(room=>room.id===p.roomId)){p.roomId=null;p.locked=true;}
  for(const room of stations)room.stored=189;
  const model=api.model(view),target=stations.find(r=>r.id===8),batch=model.rooms.find(r=>r.id===8).batch;
  assert.equal(model.production.scrap,0);
  assert.equal(decide(view,cfg).choice,undefined,'零产量时也不能把人派入待收的回收站');
  target.stored=0;
  const space=model.caps.scrap-resources.scrap-batch;
  const run=(reserve,options={})=>decide(view,{...cfg,explorerReserve:{scrap:reserve},...options});
  for(const options of [{},{optimize:false},{worldLife:false}]){
    assert.equal(run(space+1,options).choice,undefined,'放不下归队物资和一整批废料');
    assert.equal(run(space,{...options,protectedFloors:[target.floor]}).choice,undefined);
    const choice=run(space,options).choice;
    assert.deepEqual([choice?.kind,choice?.id,choice?.room],['assign',200,8]);
  }
  const defense=residents.filter(p=>p.roomId!==null).slice(0,target.width*2)
    .map(p=>({id:p.id,room:p.roomId,from:target.id,at:view.serverTime-60000}));
  for(const worldLife of [false,true]){
    const inspect=()=>decide(view,{...cfg,worldLife},{campaign:{defense}});
    assert.equal(inspect().choice,undefined,'关掉长期发展也不能占用增援人员的返岗空席');
    const last=defense.pop();
    assert.equal(inspect().choice?.room,8);
    defense.push(last);
  }
});
test('回收空岗按席位分别统计返岗预留、待收和仓容不足，腾出仓容后重新核算',()=>{
  const view=shelter(),{rooms,residents,resources}=view.state;
  for(const room of rooms.filter(r=>r.type==='scrap'))room.stored=[8,12].includes(room.id)?0:189;
  const guard=residents.find(p=>p.roomId===4);
  guard.roomId=1;
  const record={campaign:{defense:[{id:guard.id,room:1,from:8,at:view.serverTime-60000}]}};
  const model=api.model(view),free=model.caps.scrap-resources.scrap-model.rooms.find(r=>r.id===12).batch;
  const jobs=reserved=>{
    const cfg={...config,worldStaff:true,worldClaims:false,explorerReserve:{scrap:reserved}};
    return api.jobs(model,api.works(model,cfg,record,true),decide(view,cfg,record));
  };
  assert.match(jobs(free+1),/回收站空岗 12 · 返岗预留 1 · 整批待收 10 · 仓容不足 1 · 可复核 0/);
  assert.match(jobs(free),/回收站空岗 12 · 返岗预留 1 · 整批待收 10 · 仓容不足 0 · 可复核 1/);
});
test('返岗已确认时给学员留最后一席，普通在训或撤回返岗后可补岗',()=>{
  const view=shelter(),{rooms,residents}=view.state,target=rooms.find(r=>r.id===8);
  const trainee=residents.find(p=>p.roomId===4),training={...target,id:6600,type:'training',width:1,level:1,floor:30,col:2,trainStat:'end'};
  rooms.push(training);trainee.roomId=training.id;
  for(const room of rooms.filter(r=>r.type==='scrap'))room.stored=room===target?0:189;
  assert.equal(residents.filter(p=>p.roomId===target.id).length,target.width*2-1);
  const cfg={...config,worldStaff:true,worldClaims:false,build:false,upgrade:false,dig:false};
  const course={id:trainee.id,room:training.id,role:'training',purpose:'production',destination:target.id,stat:'end',base:9};
  const run=(roles,change={})=>decide(view,cfg,{campaign:{roles,...change}}).choice;
  for(const roles of [[],[course],[{...course,returning:false}]]){
    const choice=run(roles);assert.deepEqual([choice?.id,choice?.room],[200,8]);
  }
  const returning={...course,returning:true};
  assert.notEqual(run([returning])?.room,target.id);
  const defense=[{id:trainee.id,room:training.id,from:target.id,at:view.serverTime-60000}];
  assert.notEqual(run([],{defense})?.room,target.id,'仍在增援岗位的居民保留原岗');
  assert.equal(run([],{defense,defenseManual:[trainee.id]})?.room,target.id,'人工接管后释放预留席');
  assert.equal(run([],{defense:[{...defense[0],room:9999}]})?.room,target.id,'旧增援记录与现岗不匹配时释放');
  residents.find(p=>p.roomId===target.id).roomId=4;
  assert.equal(run([returning],{defense})?.room,target.id,'多份记录中的同一人只保留一席');
});
test('满级优先值班，未满级优先可收取整批的生产席',()=>{
  const m=api.model(shelter()),pool=[m.state.residents[0],m.state.residents[2]].map(person=>({person,loss:0}));
  assert.equal(api.worker(m,{type:'drone_bay'},pool,true).person.xp,7203);
  const r=m.state.rooms.find(r=>r.type==='power');
  assert.ok(api.worker(m,r,pool,true).person.xp<7203);
});
test('个人进度不跨日或跨号外推，首检一小时后按实际经验计算',()=>{
  const v=shelter(),m=api.model(v),first=api.baseline(m).baseline;
  assert.match(api.personal(m,undefined,{},true),/速度待采样/);
  m.now+=3600000;m.state.residents[2].xp+=100;
  assert.match(api.personal(m,first,{},true),/今日 \+100 · 100.00 经验\/时 · 预计/);
  assert.doesNotMatch(api.personal(m,{...first,vaultNo:9e5},{},true),/今日 \+100/);
  m.now+=86400000;assert.doesNotMatch(api.personal(m,first,{},true),/今日 \+100/);
});
test('三种模式区别、三层预留、同类总宽计价及热量复核',()=>{
  const v=shelter(),m=api.model(v),works=api.works(m,config,{});
  assert.deepEqual([...works.reserve],[36,35,34]);
  const fast=decide(v),c=fast.choice;
  assert.equal(c.kind,'build');assert.equal(c.floor,33);assert.equal(c.hours,1/6);assert.equal(c.points,1);
  assert.deepEqual(c.cost,api.cost(c.type,v.state.rooms));assert.equal(c.rush.before,'[]');
  assert.equal(decide(v,{...config,growthMode:'economy'}).choice,undefined);
  assert.equal(decide(v,{...config,growthMode:'balanced'}).choice.kind,'upgrade');
  assert.equal(decide(v,{...config,protectedFloors:[33]}).choice.floor,32);
  assert.match(api.allow(c,m,{...config,protectedFloors:[33]}, {},null,m.now),/保护/);
  assert.match(api.allow(c,m,{...config,growthMode:'economy'}, {},null,m.now),/授权/);
  m.floors.push({floor:33,heat:45,cooling:38});
  assert.equal(api.works(m,config,{}).rushSites[0].floor,32);
});
test('均衡追级能找到另一层的单格高级仓库，续建后或受保护时不再追加',()=>{
  const v=worldLevelStorageView(),rooms=v.state.rooms,store=rooms.find(r=>r.id===4001);
  rooms.find(r=>r.id===2004).level=1;
  const cfg={...config,growthMode:'balanced',worldClaims:false,worldProduction:false,worldLife:false,steelTarget:0,upgrade:false,dig:false};
  const step=decide(v,cfg).choice;
  assert.deepEqual([step?.kind,step?.type,step?.floor,step?.col],['build','storage',27,4]);
  assert.equal(decide(v,{...cfg,protectedFloors:[27]}).choice,undefined);
  assert.equal(decide(v,{...cfg,growthMode:'economy'}).choice,undefined);
  const existing=rooms.filter(r=>r.type==='storage').length;
  rooms.push({...store,id:7700,col:4,level:1});assert.equal(decide(v,cfg).choice,undefined);
  assert.equal(rooms.filter(r=>r.type==='storage').length,existing+1);
});
test('排队分只计可核对的计分房间，开工、完工和取消都不重复计分',()=>{
  const v=shelter(),rooms=v.state.rooms,room=rooms.find(r=>r.id===2004),now=v.serverTime;
  const initial=decide(v).progress;
  for(const other of rooms.filter(r=>['door','elevator'].includes(r.type)))other.upgradeQueuedAt=now;
  for(const invalid of [now+1,0,-1,'待核价']){
    room.upgradeQueuedAt=invalid;
    assert.equal(decide(v).progress.committed,initial.committed);
  }
  room.upgradeQueuedAt=now;
  const queued=decide(v);
  assert.equal(queued.progress.score,initial.score);assert.equal(queued.queuedPoints,room.width);
  assert.equal(queued.progress.committed,initial.committed+room.width);
  delete room.upgradeQueuedAt;
  assert.equal(decide(v).progress.committed,initial.committed);
  room.upgradeQueuedAt=now;room.upgradeAt=now+600000;
  const running=decide(v);
  assert.equal(running.queuedPoints,undefined);assert.equal(running.progress.committed,queued.progress.committed);
  delete room.upgradeQueuedAt;room.upgradeAt=null;room.level++;
  const finished=decide(v).progress;
  assert.equal(finished.score,initial.score+room.width);assert.equal(finished.committed,queued.progress.committed);
});
test('只有阻塞原因或成人快照无法核对时，报表保留原因并等待数据',()=>{
  const m=api.model(shelter()),w=api.works(m,config,{}),why='工业报价待核对';
  const summary=api.summary(m,w,{reason:why},config);
  assert.match(summary,/施工位和排队数待核对/);assert.ok(summary.includes(why));assert.doesNotMatch(summary,/undefined|NaN/);
  const baseline=api.baseline(m).baseline;
  for(const people of [[],[m.state.residents[0],m.state.residents[0]]]){
    m.state.residents=people;
    const text=api.personal(m,baseline,{},true);
    assert.match(text,/等待可核对的新快照/);assert.doesNotMatch(text,/已满级|预计/);
  }
});
function begin(v,c){
  v.state.rooms.push({...v.state.rooms.find(r=>r.id===2004),id:6000,type:c.type,floor:c.floor,col:c.col,builtAt:v.serverTime+600000});
  return {rushFloors:api.receipt(api.model(v),{},c)};
}
test('按原回执归属专层，异层并行、提交后重算造价和施工位、人工改动冻结',()=>{
  const v=shelter(),c=decide(v).choice,record=begin(v,c);
  assert.equal(record.rushFloors.length,1);
  const next=decide(v,config,record).choice;
  assert.ok(next.rush);assert.notEqual(next.floor,c.floor);
  assert.ok(next.cost.scrap>c.cost.scrap);
  v.state.rooms.at(-1).builtAt=0;
  const merge=decide(v,config,record).choice;
  assert.equal(merge.floor,c.floor);assert.equal(merge.col,3);
  const room=v.state.rooms.at(-1);room.width++;
  const locked=api.works(api.model(v),config,record);
  assert.equal(locked.rows.get(c.floor).rush,false);assert.ok(!locked.sites.some(site=>site.floor===c.floor));
  assert.ok(!locked.rushSites.some(site=>site.floor===c.floor));assert.equal(locked.active(room),false);
  assert.deepEqual(api.receipt(api.model(v),{},c),[]);
});
test('专层升级只接受原房已开工或正好到达目标等级的回执',()=>{
  const v=shelter(),first=decide(v).choice,record=begin(v,first),room=v.state.rooms.at(-1);
  room.builtAt=0;
  const upgrade={worldGrowth:true,kind:'upgrade',type:room.type,id:room.id,floor:room.floor,level:2,rush:{before:record.rushFloors[0].signature}};
  const receipt=()=>api.receipt(api.model(v),record,upgrade);
  assert.deepEqual(receipt(),record.rushFloors,'未开工时保留原归属');
  room.upgradeAt=v.serverTime-1;assert.deepEqual(receipt(),record.rushFloors,'逾期且等级未变，等待新快照');
  room.upgradeAt=v.serverTime+600000;const running=receipt();
  assert.notDeepEqual(running,record.rushFloors);
  room.level=2;room.upgradeAt=null;assert.deepEqual(receipt(),running);
  room.level=3;assert.deepEqual(receipt(),record.rushFloors,'人工追加升级后不能据旧回执接管');
});
test('预算、灾害、电力、已覆盖固定目标、排队和已关闭建造不能触发极速消费',()=>{
  const v=shelter(),m=api.model(v),w=api.works(m,config,{});
  const rush=(scrap=1500)=>api.rush(m,w,config,m.demand,{scrap,parts:100},api.level(m));
  assert.equal(rush(20).length,0);
  m.production.power=m.demand.power*1.2;
  assert.deepEqual(rush().map(p=>p.room.type),['power']);
  m.production.power--;assert.equal(rush().length,0);
  assert.equal(decide(v,{...config,build:false}).choice?.rush,undefined);
  assert.equal(decide(v,{...config,budgetMode:'daily',scrapLimit:1}).choice,undefined);
  v.env.disaster={type:'acid_rain',prepEndsAt:m.now+1000,peakEndsAt:m.now+3600000};
  assert.equal(decide(v).choice?.rush,undefined);delete v.env.disaster;
  const s=v.state;s.rooms.find(r=>r.id===2004).upgradeQueuedAt=v.serverTime;
  assert.equal(decide(v).choice,undefined);
  delete s.rooms.find(r=>r.id===2004).upgradeQueuedAt;
  s.rooms.push({...s.rooms.find(r=>r.id===2004),id:8000,width:5,floor:31,col:2,level:3,builtAt:m.now+600000});
  const ongoing=decide(v);
  assert.ok(ongoing.progress.committed>=ongoing.progress.next);
  const enough=api.develop(api.model(v),config,{},ongoing.progress.level+1,'production');
  assert.ok(enough.progress.committed>=enough.progress.next);assert.equal(enough.choice,undefined);
  assert.equal(ongoing.choice?.kind,'build');
  assert.ok(ongoing.choice.rush&&Number.isFinite(ongoing.choice.unitCost)&&ongoing.choice.unitCost>0);
  assert.notEqual(ongoing.choice.floor,31);
  assert.equal(decide(v,{...config,budgetMode:'daily',scrapLimit:1}).choice,undefined);
  assert.equal(api.develop(api.model(v),config,{},null,'production').choice,undefined);
});
test('报表展示实际房间、楼层、岗位、等级分、时长和阻塞，展开时不改动模型',()=>{
  const v=shelter(),m=api.model(v),w=api.works(m,config,{}),b=structuredClone(m),g=decide(v);
  assert.match(api.report(m,w,{}),/预留 3\/3 层[\s\S]*#2001 精密冶炼炉×2/);
  assert.match(api.jobs(m,w,g),/待命 1/);
  assert.match(api.summary(m,w,g,config),/本项约 10 分钟/);
  assert.match(api.health(m,{kind:'build'},null,{},g),/等待回执/);
  assert.deepEqual(m,b);
});
test('按实际热量复算不同拆分宽度、冷却塔和电力，仅给出可行且增产的人工步骤',()=>{
  const v=shelter(),s=v.state,furnace=s.rooms.find(r=>r.type==='smelter');
  Object.assign(furnace,{level:3,width:5});
  s.rooms.push({...furnace,id:8888,col:7,type:'cooling_tower',width:1});
  const staff=s.residents.filter(p=>s.rooms.some(r=>r.id===p.roomId&&r.type==='scrap'));
  for(const p of staff.slice(0,10-s.residents.filter(q=>q.roomId===furnace.id).length))p.roomId=furnace.id;
  staff.at(-1).roomId=8888;
  const report=(policy=config)=>{
    const m=api.model(syncWorldLevel(v));
    assert.ok(m.floors.some(f=>f.heat===45&&f.cooling===38));
    return api.report(m,api.works(m,policy,{}),{});
  };
  syncWorldLevel(v);
  const before=structuredClone(v);
  assert.match(report(),/人工试算，26 层 #2001 保留 3 格，拆 2 格到 30 层.*新建一级冷却塔.*理论日增 126/);
  assert.deepEqual(v,before);
  assert.doesNotMatch(report({...config,protectedFloors:[26]}),/人工试算/);
  s.rooms.push({...s.rooms.at(-1),id:7001,floor:31,col:2});
  staff.at(-2).roomId=7001;
  assert.match(report(),/利用在岗冷却塔 #7001.*新建约 700 废料/);
  s.rooms.at(-1).sleeping=true;
  assert.doesNotMatch(report(),/利用在岗冷却塔/);
});
test('整体布局：59–62 层无归属时只预览同类归拢，有回执才自动搬两笔腾一层',()=>{
  const {v,record}=supplyRowsView(),s=v.state;
  const m=api.model(v),before=structuredClone(v);
  const preview=(policy=tidy,rec={})=>api.move(m,api.works(m,policy,rec)).join('\n');
  assert.match(preview(),/59 层末尾净水站 #6101 → 62 层第 4 列/);
  assert.match(preview(),/60 层末尾餐厅 #6104 → 61 层第 4 列/);
  assert.doesNotMatch(preview(),/→ 41 层/);
  assert.doesNotMatch(preview({...tidy,protectedFloors:[61,62]}),/→ (61|62) 层/);
  assert.doesNotMatch(preview(tidy,{campaign:{roles:[{original:6102}]}}),/→ 62 层/);
  assert.doesNotMatch(preview(tidy,record),/#610[0-4]/);
  assert.notEqual(decide(v,tidy,{}).choice?.action,'move_room');
  assert.deepEqual(v,before);
  for(const [id,dest] of [[6101,62],[6104,61]]){
    const c=decide(v,tidy,record).choice;
    assert.deepEqual([c.action,c.id,c.layout.dest],['move_room',id,dest]);
    assert.ok(api.allow(c,api.model(v),tidy,{},null,v.serverTime));
    applyLayoutFixture(s,{type:c.action,roomId:id,floor:dest,beforeRoomId:null},true);
    record.rushFloors=api.receipt(api.model(syncWorldLevel(v)),record,c);
  }
  const w=api.works(api.model(v),tidy,record);
  assert.deepEqual([59,60,61,62].map(f=>w.rows.get(f).row.map(r=>[r.type,r.width])),
    [[['power',1]],[],[['diner',4]],[['water',4]]]);
  assert.equal(w.rows.get(60).tracked,false);
  assert.equal(v.progress.score,before.progress.score);
});
test('整理建议避开人工保护和原岗，不在待核对期间提出搬迁',()=>{
  const v=shelter(),s=v.state;
  s.rooms=s.rooms.filter(r=>r.id!==5100);
  const m=api.model(syncWorldLevel(v)),before=structuredClone(m);
  const move=(policy=config,record={})=>api.move(m,api.works(m,policy,record)).join('\n');
  assert.match(move(),/21 层末尾宿舍 #1001 → 27 层/);
  assert.doesNotMatch(move({...config,protectedFloors:[27]}),/→ 27 层/);
  assert.doesNotMatch(move(config,{campaign:{roles:[{original:1001}]}}),/#1001/);
  assert.doesNotMatch(move(config,null),/→/);
  assert.deepEqual(m,before);
});
test('自动休眠需同号同类原回执及独立授权，保护、工作中、变动或损失分数即停止',()=>{
  const v=shelter(),s=v.state,room={...s.rooms.find(r=>r.id===2004),id:6100,col:2,type:'water',width:6,floor:33,sleeping:false};
  s.rooms.push(room);syncWorldLevel(v);
  const m=api.model(v),action={type:'set_room_sleeping',roomId:room.id,sleeping:true},after=structuredClone(v);
  after.state.rooms.at(-1).sleeping=true;
  const proof=api.proof(m,{action},200,{view:after});
  assert.equal(proof.type,'water');
  const r={rushFloors:[{vault:v.vaultNo,floor:room.floor,signature:api.works(m,config,{}).rows.get(room.floor).signature}]};
  const cfg={...config,sleep:true,sleepProof:proof};
  const select=(policy=cfg,record=r)=>api.sleep(m,api.works(m,policy,record),policy,record);
  assert.equal(select().kind,'sleep');assert.equal(select().points,0);
  assert.equal(select({...cfg,sleep:false}),null);assert.equal(select({...cfg,sleepProof:null}),null);
  assert.equal(select({...cfg,protectedFloors:[33]}),null);assert.equal(select(cfg,{}),null);
  assert.equal(select({...cfg,sleepProof:{...proof,type:'diner'}}),null);
  assert.equal(select(cfg,{...r,worldDuties:[{id:30,room:1,origin:room.id}]}),null);
  assert.equal(api.proof(m,{action:{...action,type:'toggle'}},200,{view:after}),null);
  assert.equal(api.proof(m,{action},500,{view:after}),null);
  after.progress.score--;assert.equal(api.proof(m,{action},200,{view:after}),null);
  room.upgradeQueuedAt=m.now;assert.equal(select(),null);delete room.upgradeQueuedAt;
  room.stored=1;assert.equal(select(),null);room.stored=0;
  s.residents.at(-1).roomId=room.id;assert.equal(select(),null);
});

function productionCold(v,before=3.75,duration=48) {
  v.env.disaster={type:'deep_freeze',prepEndsAt:v.serverTime+before*3600000,peakEndsAt:v.serverTime+(before+duration)*3600000};
  v.state.resources.power=Math.min(93870,api.model(syncWorldLevel(v)).caps.power);
  return v;
}
function productionSleeper(level=1,type='water'){
  const v=shelter(),room=addWorldFacility(v,type,33,{width:6,level,sleeping:false});
  v.state.resources.parts=500;
  const cfg={...tidy,sleep:true,sleepProof:{action:'set_room_sleeping',type,vault:v.vaultNo,at:v.serverTime}};
  return {v,room,cfg,record:rushRecord(v)};
}
for(const before of [null,23,3.75,0,-1])test('生产优先：整层完工即可按回执节电，优先于冲级 '+before,()=>{
  const {v,cfg,record}=productionSleeper(1,before===0?'diner':'water');
  if(before!==null)productionCold(v,before);
  const g=decide(v,cfg,record);
  assert.equal(g.choice?.kind,'sleep',g.reason);
  assert.equal(g.choice.floor,33);
  assert.equal(api.allow(g.choice,api.model(v),cfg,record,null,v.serverTime),'');
  assert.equal(g.choice.points,0);
  assert.ok(g.efficiency.sleep.saving>0);
  assert.equal(g.efficiency.sleep.status,'可节电');
});
test('生产优先：不借极寒放宽手动证据、房间和储备校验',()=>{
  for(const key of ['disabled','expired','foreign','missing','power','busy','protected','partial','staff','event','layout','unconfirmed','low','stored','other']){
    const {v,room,cfg,record}=productionSleeper(2,key==='power'?'power':'water');
    productionCold(v);
    if(key==='disabled')cfg.sleep=false;
    if(key==='expired')cfg.sleepProof.at-=86400001;
    if(key==='foreign')cfg.sleepProof.vault++;
    if(key==='missing')delete cfg.sleepProof;
    if(key==='busy')room.upgradeQueuedAt=v.serverTime;
    if(key==='protected')cfg.protectedFloors=[33];
    if(key==='partial')room.width=4;
    if(key==='staff')v.state.residents.at(-1).roomId=room.id;
    if(key==='event')room.incident={type:'fire'};
    if(key==='layout')record.worldRefit={floor:33};
    if(key==='unconfirmed')delete record.rushFloors;
    if(key==='low')v.state.resources.power=1;
    if(key==='stored')room.stored=1;
    if(key==='other')v.env.disaster.type='acid_rain';
    assert.notEqual(decide(v,cfg,record).choice?.kind,'sleep',key);
  }
});
for(const type of ['armory','tailor'])test('生产优先：极寒储电足额，先给满工坊腾位，逐步复核到建台 '+type,()=>{
  const v=productionCold(activeGearFactory(type));
  let record={};
  for(const action of ['split_room','move_room',...Array(6).fill('auto_merge'),'build']){
    const g=decide(v,gearRush,record),c=g.choice;
    assert.equal(c?.action??c?.kind,action,g.reason);
    assert.equal(api.allow(c,api.model(v),gearRush,record,null,v.serverTime),'');
    if(action==='build'){
      assert.deepEqual([c.type,c.floor,c.col],['mod_bench',32,7]);
      assert.ok(g.freezeReserve>0&&g.freezeReserve<=v.state.resources.power);
      break;
    }
    if(action==='split_room'){
      assert.ok(g.efficiency.support.some(p=>p.type===type&&!p.paired&&p.reason));
      const low=structuredClone(v);
      low.state.resources.power=g.freezeReserve-1;
      assert.notEqual(api.allow(c,api.model(low),gearRush,record,null,v.serverTime),'');
      assert.notEqual(decide(low,gearRush).choice?.layout?.target,'mod_bench');
    }
    record=layoutReceipt(v,c);
  }
});
test('生产优先：极寒前空邻位直接建台，锁定一单费用和仓位',()=>{
  const v=activeGearFactory('armory');
  v.state.rooms.find(r=>r.id===8132).width=5;
  productionCold(v);
  const g=decide(v,gearRush);
  assert.deepEqual([g.choice?.kind,g.choice?.type,g.choice?.floor],['build','mod_bench',32],g.reason);
  assert.equal(api.allow(g.choice,api.model(v),gearRush,{},null,v.serverTime),'');
  for(const p of [{worldClaims:false},{worldStaff:false},{optimize:false},{surplusGear:false},{protectedFloors:[32]},{partsReserve:v.state.resources.parts}]){
    assert.notEqual(decide(v,{...gearRush,...p}).choice?.type,'mod_bench',JSON.stringify(p));
  }
});
test('生产优先：极寒前施工仍须完整预测、两小时缓冲、两单费用及科技',()=>{
  for(const key of ['late','active','invalid','low','off','protect','locked','budget','tech','craft','other']){
    const v=productionCold(activeGearFactory(),key==='late'?2.01:key==='active'?0:23),cfg={...gearRush};
    if(key==='invalid')delete v.env.disaster.peakEndsAt;
    if(key==='low')v.state.resources.power=6000;
    if(key==='off')cfg.worldClaims=false;
    if(key==='protect')cfg.protectedFloors=[32];
    if(key==='locked')v.state.residents.find(p=>p.roomId===8132).locked=true;
    if(key==='budget')cfg.partsReserve=v.state.resources.parts;
    if(key==='tech')v.env.unlockedTechs=v.env.unlockedTechs.filter(t=>t!=='tech_mod_bench');
    if(key==='craft')v.state.rooms.find(r=>r.id===8132).craft={tier:6,doneAt:v.serverTime+60000};
    if(key==='other')v.env.disaster.type='acid_rain';
    const g=decide(v,cfg);
    assert.notEqual(g.choice?.layout?.target,'mod_bench',key);
    assert.notEqual(g.choice?.type,'mod_bench',key);
  }
});

for(const before of [26,23,3.75])test('生产优先：45/38 分流到配塔补岗，复核净增产后才继续冲级 '+before,()=>{
  const v=productionCold(hotSmelterView(),before),s=v.state,cfg={...gearRush,protectedFloors:[31]};
  const initial=api.model(v);
  let record={};
  for(const action of ['split_room','move_room',...Array(5).fill('auto_merge'),'build']){
    const g=decide(v,cfg,record),c=g.choice;
    if(action==='split_room')assert.ok(g.efficiency.thermal.some(h=>h.heat===45&&h.cooling===38&&h.netPercent===1.04));
    assert.equal(c?.action??c?.kind,action,g.reason);
    assert.equal(api.allow(c,api.model(v),cfg,record,null,v.serverTime),'');
    if(action!=='build'){record=layoutReceipt(v,c);continue;}
    assert.equal(c.type,'cooling_tower');
    assert.ok(g.freezeReserve<=s.resources.power);
    addWorldFacility(v,c.type,c.floor,{id:9999,col:3,width:1,level:1});
    const staffed=decide(v,cfg);
    assert.deepEqual([staffed.choice?.kind,staffed.choice?.room],['assign',9999],staffed.reason);
    s.residents.find(p=>p.id===staffed.choice.id).roomId=9999;
    const after=api.model(v);
    assert.ok(after.production.parts>initial.production.parts);
    assert.ok(after.floors.filter(h=>[32,c.floor].includes(h.floor)).every(h=>h.heat<=h.cooling));
    assert.equal(s.residents.filter(p=>s.rooms.some(r=>r.type==='smelter'&&r.id===p.roomId&&[32,c.floor].includes(r.floor))).length,10);
  }
});
test('生产优先：改造期间储电或窗口变动只恢复合并，原料无人为消耗',()=>{
  for(const stage of ['low','deadline','noTech','off']){
    const v=productionCold(activeGearFactory()),cfg={...gearRush},record=layoutReceipt(v,decide(v,cfg).choice);
    if(stage==='low')v.state.resources.power=1;
    if(stage==='deadline')v.env.disaster.prepEndsAt=v.serverTime+2*3600000;
    if(stage==='off')cfg.surplusGear=false;
    if(stage==='noTech')v.env.unlockedTechs=v.env.unlockedTechs.filter(t=>t!=='tech_mod_bench');
    const g=decide(v,cfg,record);
    assert.equal(g.choice?.action,'auto_merge',g.reason);
    assert.deepEqual(g.choice.cost,{scrap:0,parts:0});
  }
});

for(const [name,make] of [['回收',worldLayoutView],['聚变',warmReactorView]])test('生产优先：有在建工程仍先做有净收益的'+name+'配套，再考虑下挖',()=>{
  const v=make(),cfg={...gearRush,crafting:false,surplusGear:false};
  v.state.resources.parts=500;
  const first=decide(v,cfg),noDig=decide(v,{...cfg,dig:false});
  assert.ok(first.used>0);
  assert.equal(noDig.choice?.layout?.target||noDig.choice?.type,'cooling_tower');
  assert.deepEqual(first.choice,noDig.choice);
  assert.match(first.reason,/净增|净电/);
  const resume=decide(v,{...cfg,build:false,upgrade:false});
  assert.equal(resume.choice?.kind,'dig');
});
test('生产优先：已有足额六档零件仍核算冶炼直供的整批增益，禁用优化时保留原策略',()=>{
  const v=gearPartsView(),cfg={...gearRush,surplusGear:false,crafting:false};
  v.state.resources.parts=500;
  const g=decide(v,cfg);
  assert.equal(g.choice?.type,'power');
  assert.match(g.reason,/直供.*零件 \+/);
  assert.notEqual(decide(v,{...cfg,optimize:false}).choice?.type,'power');
});
test('生产优先：紧邻改装台施工时先留空，完工后才接单',()=>{
  const v=activeGearFactory(),r=v.state.rooms.find(r=>r.id===8132);
  r.width=5;
  const bench=addWorldFacility(v,'mod_bench',r.floor,{id:9411,col:7,builtAt:v.serverTime+240000});
  const craft=()=>api.craft(api.model(syncWorldLevel(v)),{scrap:9999,parts:9999});
  assert.equal(craft(),null);
  bench.builtAt=0;
  assert.equal(craft()?.id,r.id);
});

test('生产优先：六档回执只比较同所同房同班组和同款式，按区间保守报告改装收益',()=>{
  const v=activeGearFactory('tailor'),s=v.state,r=s.rooms.find(r=>r.id===8132),ledger=[];
  r.width=5;
  const model=()=>api.model(syncWorldLevel(v));
  const sample=(done,lag=1000,stat='per')=>{
    const now=v.serverTime;
    r.craft={tier:6,outfitStat:stat,doneAt:now+done};
    const timing=api.sample(model(),r,stat,now-lag);
    r.craft=null;
    return timing;
  };
  const check=(stat='per')=>api.timing(model(),r,stat,ledger);
  assert.equal(check().samples,0);
  assert.equal(sample(3600000,360001),null);
  for(let i=0;i<2;i++){ledger.push({timing:sample(3600000)});v.serverTime+=3600000;}
  const b=addWorldFacility(v,'mod_bench',32,{col:7,id:9210});
  assert.equal(check().samples,0);
  for(let i=0;i<2;i++){ledger.push({timing:sample(2700000)});v.serverTime+=2700000;}
  assert.equal(check().samples,2);
  assert.equal(check().savedSeconds,899);
  assert.equal(check().seconds[0],2700);
  assert.equal(check('str').samples,0);
  b.unpowered=true;
  assert.equal(check().samples,2);
  assert.equal(check().savedSeconds,undefined);
  b.unpowered=false;
  s.residents.find(p=>p.roomId===r.id).roomId=null;
  assert.equal(check().samples,0);
  assert.equal(check().savedSeconds,undefined);
});
test('生产优先：可比多次六档回执显著更快时优先开快工坊，样本不足按邻接和宽度',()=>{
  const v=activeGearFactory(),s=v.state,r=s.rooms.find(r=>r.id===8132),ledger=[];
  const second=addWorldFacility(v,'armory',33,{id:9310,width:1,level:3});
  s.residents.find(p=>p.roomId===r.id).roomId=second.id;
  const model=()=>api.model(syncWorldLevel(v));
  const next=()=>api.craft(model(),{scrap:9999,parts:999},null,0,[],ledger).id;
  assert.equal(next(),r.id);
  for(let i=0;i<2;i++){
    for(const room of [r,second]){
      room.craft={tier:6,doneAt:v.serverTime+(room===r?3600000:3000000)};
      ledger.push({timing:api.sample(model(),room,null,v.serverTime-1000)});
      room.craft=null;
    }
    if(!i)assert.equal(next(),r.id);
    v.serverTime+=3600000;
  }
  assert.equal(next(),second.id);
  v.serverTime+=8*86400000;
  assert.equal(next(),r.id);
});

test('生产优先：极寒临界点不再预扣第二次工期，峰中和两小时内仍不接单',()=>{
  for(const before of [0,1.99,2,2.05,23,26]){
    const v=productionCold(activeGearFactory(),before);
    const g=decide(v,gearRush);
    assert.equal(!!g.efficiency.cold?.craft,before>2,String(before));
    if(before<=2.05)assert.notEqual(g.choice?.layout?.target,'mod_bench');
    assert.ok(g.efficiency.support.some(s=>s.type==='armory'&&!s.paired));
  }
});
test('生产优先：26 小时后开始持续 48 小时的高峰，改造提交前再次核验全段电量',()=>{
  const v=productionCold(activeGearFactory(),26),cfg=gearRush;
  const g=decide(v,cfg);
  assert.equal(g.choice?.layout?.target,'mod_bench');
  assert.equal(api.allow(g.choice,api.model(v),cfg,{},null,v.serverTime),'');
  v.state.resources.power=g.efficiency.cold.reserve-1;
  assert.notEqual(api.allow(g.choice,api.model(v),cfg,{},null,v.serverTime),'');
  const denied=decide(v,cfg);
  assert.notEqual(denied.choice?.layout?.target,'mod_bench');
  assert.equal(denied.efficiency.cold.ready,false);
  assert.match(denied.efficiency.cold.stop,/储电/);
});
test('生产优先：休眠早返回也记录配套和过热；只报告同层塔、冶炼直供的核算值',()=>{
  const {v,cfg,record}=productionSleeper();
  const g=decide(v,cfg,record);
  assert.equal(g.choice.kind,'sleep');
  assert.ok(g.efficiency.support.length);
  const hot=decide(productionCold(hotSmelterView()),gearRush);
  const floor=hot.efficiency.thermal.find(h=>h.heat===45&&h.cooling===38);
  assert.equal(floor.lossPercent,6.45);
  assert.equal(floor.netPercent,1.04);
});

const peakConfig={...gearRush,peakProduction:true,protectedFloors:[31]};
for(const kind of ['armory','tailor','smelter'])test('1.20.49 峰中按剩余时长核电并完成 '+kind+' 改造',()=>{
  const heat=kind==='smelter',v=productionCold(heat?hotSmelterView():activeGearFactory(kind),-8.4,48),s=v.state;
  const power=s.rooms.filter(r=>['power','fusion_reactor'].includes(r.type));
  for(const p of s.residents.filter(p=>power.some(r=>r.id===p.roomId))){
    const m=api.model(v);
    if(m.production.power<m.demand.power*1.05)break;
    p.roomId=null;p.locked=true;
  }
  const m=api.model(v),start=decide(v,peakConfig),target=heat?'cooling_tower':'mod_bench';
  assert.ok(m.production.power>m.demand.power&&m.production.power<1.05*m.demand.power);
  assert.equal(start.choice?.layout?.target,target,start.reason);
  const factor=v.env.unlockedTechs.includes('tech_grid_stabilizer')?1.35:1.6;
  const queued=s.rooms.filter(r=>!r.sleeping&&!['door','elevator','battery_bank','power','fusion_reactor'].includes(r.type)&&
    (r.builtAt>v.serverTime||r.upgradeAt!=null||r.upgradeQueuedAt!=null));
  const pending=queued.reduce((n,r)=>n+(r.builtAt>v.serverTime?r.level:1)*r.width*(['storage','quarters','training'].includes(r.type)?.5:1),0);
  assert.equal(start.efficiency.cold.reserve,Math.ceil((m.demand.power+factor*pending)*(39.6+2/factor)),JSON.stringify(queued.map(r=>[r.type,r.width,r.level])));
  assert.ok(start.freezeReserve<=s.resources.power);
  for(const key of ['low','build','worldClaims','worldLife','worldStaff','optimize','peakProduction','protect','invalid','event','materials']){
    const next=structuredClone(v),cfg={...peakConfig};
    if(key==='low')next.state.resources.power=start.efficiency.cold.reserve-1;
    else if(key==='protect')cfg.protectedFloors=[31,32];
    else if(key==='invalid')delete next.env.disaster.peakEndsAt;
    else if(key==='event')next.state.rooms[0].incident={kind:'fire'};
    else if(key==='materials')cfg.scrapReserve=next.state.resources.scrap;
    else cfg[key]=false;
    assert.notEqual(decide(next,cfg).choice?.layout?.target,target,key);
  }
  let record={};
  for(const stage of ['split_room','move_room',...Array(heat?5:6).fill('auto_merge'),'build']){
    const g=decide(v,peakConfig,record),c=g.choice;
    assert.equal(c?.action??c?.kind,stage,g.reason);
    assert.equal(api.allow(c,api.model(v),peakConfig,record,null,v.serverTime),'');
    const low=structuredClone(v);low.state.resources.power=1;
    assert.ok(api.allow(c,api.model(low),peakConfig,record,null,v.serverTime));
    if(stage!=='build')record=layoutReceipt(v,c);
    else {
      assert.equal(c.type,target);
      if(heat){
        addWorldFacility(v,c.type,c.floor,{id:9999,col:3,width:1,level:1});
        const pick=decide(v,peakConfig).choice;
        assert.equal(pick?.kind,'assign');assert.equal(pick.room,9999);
        s.residents.find(p=>p.id===pick.id).roomId=9999;
        const after=api.model(v);
        assert.ok(after.production.parts>m.production.parts);
        assert.ok(after.floors.filter(f=>[32,c.floor].includes(f.floor)).every(f=>f.heat<=f.cooling));
      }
    }
  }
});
test('1.20.49 峰中六档接单与未授权保护',()=>{
  const v=productionCold(activeGearFactory(),-8);
  v.state.rooms.find(r=>r.id===8132).width=5;
  const g=decide(v,peakConfig);
  assert.equal(g.choice?.type,'mod_bench',g.reason);
  assert.ok(g.efficiency.cold.craft);
  for(const flag of ['peakProduction','worldClaims','worldGrowth','worldStaff','worldLife','surplusGear','optimize'])
    assert.ok(!decide(v,{...peakConfig,[flag]:false}).efficiency?.cold?.craft,flag);
});


test('1.20.49 峰中满层追级升级，关闭授权、库存不足或保护楼层时停止',()=>{
  const {v,cfg,record}=productionSleeper(2);productionCold(v,-8.4);
  v.state.digging={floor:37,doneAt:v.serverTime+43200000};
  const settings={...cfg,sleep:false,peakProduction:true,worldClaims:true,upgrade:true,build:false,dig:false};
  const g=decide(v,settings,record);
  assert.equal(g.choice?.kind,'upgrade',g.reason);
  assert.equal(g.choice.floor,33);assert.equal(g.choice.level,3);
  assert.equal(api.allow(g.choice,api.model(v),settings,record,null,v.serverTime),'');
  assert.deepEqual(Array.from(g.efficiency.sleep.missing,x=>x.floor),[]);
  for(const c of [{upgrade:false},{peakProduction:false},{worldClaims:false},{protectedFloors:[33]}])
    assert.notEqual(decide(v,{...settings,...c},record).choice?.kind,'upgrade');
  const missing=decide(v,{...settings,sleepProof:null},record).efficiency.sleep;
  assert.equal(missing.missing[0].floor,33);assert.equal(missing.missing[0].type,'water');
  v.state.resources.power=1;
  assert.notEqual(decide(v,settings,record).choice?.kind,'upgrade');
});
