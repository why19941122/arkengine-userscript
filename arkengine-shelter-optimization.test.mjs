import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {worldRushView as shelter,worldGrowthView,worldLevelStorageView,worldSurplusView,worldProductionFloorView,worldRefitView,worldLayoutView,syncWorldLevel} from './arkengine-shelter-campaign.fixture.mjs';
import {applyLayoutFixture} from './arkengine-shelter.fixture.mjs';

const source=readFileSync(new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
const tables=['shelterResources','shelterRooms','shelterBuildRules','campaignDefaults'].map(key=>source.match(new RegExp('const '+key+'\\s*=[^;]*;'))[0]);
const logic=source.slice(source.indexOf('  function shelterWorkerRate('),source.indexOf('  function readShelter('));
const api=vm.compileFunction(tables.join('\n')+'\n'+logic+`
return {model:shelterModel,develop:shelterWorldDevelopment,works:shelterPlannedWorks,rank:shelterRankExplorers,receipt:shelterRushReceipt,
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
function addWorldFacility(view,type,floor,changes={}){
  const room={...view.state.rooms.find(r=>r.id===2004),id:8100+floor,type,col:2,floor,...changes};
  view.state.rooms.push(room);
  return room;
}
const productive={...rich,dig:false,upgrade:false};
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
function layoutReceipt(v,step){
  applyLayoutFixture(v.state,{type:step.action,roomId:step.id,floor:step.layout.dest,beforeRoomId:null});
  const route=api.layoutAfter(api.model(syncWorldLevel(v)),step);
  assert.ok(route,step.title);
  return {worldLayout:structuredClone(route)};
}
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
test('预算、灾害、电力、在途分已够、排队和已关闭建造不能触发极速消费',()=>{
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
  const enough=decide(v);assert.ok(enough.progress.committed>=enough.progress.next);assert.equal(enough.choice,undefined);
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
