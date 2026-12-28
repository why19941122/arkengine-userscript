import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {worldRushView as shelter,worldLevelStorageView,syncWorldLevel} from './arkengine-shelter-campaign.fixture.mjs';

const source=readFileSync(new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
const tables=['shelterResources','shelterRooms','shelterBuildRules','campaignDefaults'].map(key=>source.match(new RegExp('const '+key+'\\s*=[^;]*;'))[0]);
const logic=source.slice(source.indexOf('  function shelterWorkerRate('),source.indexOf('  function readShelter('));
const api=vm.compileFunction(tables.join('\n')+'\n'+logic+`
return {model:shelterModel,develop:shelterWorldDevelopment,works:shelterPlannedWorks,rank:shelterRankExplorers,receipt:shelterRushReceipt,
  sleep:shelterSleepChoice,proof:shelterSleepEvidence,report:shelterFloorReport,personal:shelterIndividualReport,
  baseline:shelterResidentProgress,summary:shelterLevelReport,jobs:shelterJobReport,health:shelterHealthReport,move:shelterOrganizeSteps,
  plan:shelterWorldPlan,site:shelterBestSite,parse:shelterProtectedFloors,worker:shelterWorldWorker,level:shelterLevelProgress,
  floorText:shelterProtectedFloorText,life:shelterLifePlan,rush:shelterRushProjects,cost:shelterBuildCost,allow:shelterConstructionAllowance,explore:shelterWorldExplorePlan};
`)();
const config={worldGrowth:true,worldStaff:false,worldLife:true,optimize:true,levelAll:true,worldClaims:true,
  build:true,upgrade:true,dig:true,growthMode:'rush',budgetMode:'stock',scrapLimit:0,partsLimit:0,scrapReserve:100,partsReserve:0};

const decide=(view,cfg=config,record={})=>api.develop(api.model(syncWorldLevel(view)),cfg,record,'auto','production');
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
