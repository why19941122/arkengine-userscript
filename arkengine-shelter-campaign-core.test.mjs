import {campaignView,fourExplorerView,worldGrowthView,worldScoutReserveView} from './arkengine-shelter-campaign.fixture.mjs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(process.env.ARKENGINE_TEST_SOURCE||new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
const declarations=['shelterRooms','shelterBuildRules','campaignDefaults'].map(name=>source.match(new RegExp(`const ${name} =?[^;]*;`.replace(' =?','\\s*=')))[0]).join('\n');
const code=source.slice(source.indexOf('  function shelterWorkerRate('),source.indexOf('  function readShelter('));
const actions=source.slice(source.indexOf('  function shelterRequestAction('),source.indexOf('  function shelterSubmit('));
const api=vm.runInNewContext(`${declarations}\n${code}\n${actions}\n({model:shelterModel,plan:shelterCampaignPlan,development:shelterDevelopmentPlan,combat:shelterCombat,
  growth:shelterQuestGrowth,value:shelterQuestValue,better:shelterQuestBetter,guard:shelterGuardPlan,defense:shelterDefensePlan,
  adopt:shelterAdoptTrip,worldScout:shelterWorldExplorePlan,tripDelay:shelterWorldTripDelay,slots:shelterExploreSlots,
  order:shelterSodaOffer,trade:shelterSodaTrade,reserves:shelterReserves,policy:shelterConstructionPolicy,
  expedition:shelterWorldExpedition,permille:shelterSodaPermille,wait:shelterOvernightWait,region:shelterScoutRegion,
  sample:shelterScoutSample,history:shelterScoutLedger,validHistory:validShelterScoutHistory,
  efficiency:shelterExploreEfficiency,chance:shelterQuestChance,loadout:shelterCombatLoadout,departure:shelterDepartureLoadout,transfer:shelterWeaponTransferAllowed,defaults:campaignDefaults,proof:shelterCampaignProof,confirmed:shelterCampaignConfirmed,valid:validCampaignPending,record:validCampaignRecord,action:shelterRequestAction,matches:shelterActionMatches,
  income:shelterIncomeReward,manualIncome:shelterManualIncomePending,sodaProof:shelterSodaProof,sodaReceipt:shelterSodaReceipt,sodaQuota:shelterSodaQuota,sodaLedger:shelterSodaLedger,sodaValid:validShelterSodaReceipts})`,{
  objectState:x=>x!==null&&typeof x==='object'&&!Array.isArray(x),shelterResources:{power:'电力',food:'食物',water:'净水',scrap:'废料',parts:'零件',stimpak:'治疗针'}});
const now=2_000_000_000;
test('实收回执按动作取入库数字，忽略任务要求、房间数和失败提示',()=>{
  const parse=vm.runInNewContext(code+'\nshelterDepositAmounts');
  assert.deepEqual({...parse('explore','居民 回家了，实际入库：375 废料、7 零件、1 件装备，回到了餐厅')},
    {避难所废料:375,避难所零件:7,避难所装备:1});
  assert.deepEqual({...parse('daily','完成"收集 3900 废料"：1120 废料、9 零件')},{避难所废料:1120,避难所零件:9});
  assert.deepEqual({...parse('quest-claim','图书馆 完成：750 废料、10 零件、电击棍')},{避难所废料:750,避难所零件:10});
  for(const [kind,message] of [['collect','收取了 4 个房间'],['quest-claim','图书馆 失败了，小队带伤回家'],
    ['daily','完成"收集 300 废料"：预计 20 废料、1 零件'],['explore','图书馆 完成：750 废料、10 零件'],
    ['daily','完成"收集 300 废料"：1,20 废料、1 零件']])assert.equal(parse(kind,message),null);
});
test('赛季实收只认对应回执档位和明确入库数量',()=>{
  const parse=vm.runInNewContext(code+'\nshelterDepositAmounts');
  for(const tier of [1,2,3]){
    const msg=`赛季第 ${tier} 档已领 · 入库 ${60*tier} 废料、1 零件`;
    assert.deepEqual({...parse('season',msg,tier)},{避难所废料:60*tier,避难所零件:1});
    for(const invalid of [msg+'、1 零件',msg+' '+msg,msg.replace('入库','预计入库'),msg.replace('1 零件','1.5 零件')])
      assert.equal(parse('season',invalid,tier),null);
    assert.equal(parse('season',msg,tier+1),null);
    assert.equal(parse('daily',msg,tier),null);
  }
});

const cfg=extra=>({...api.defaults,...extra});
test('事件后普通探险补派：受灾时不出发；平息后重算空位，针量不足仍不派',()=>{
  const view=fourExplorerView(),room=view.state.rooms[0],flags=cfg({defense:true,explore:true,stimpaks:2});
  const starts=()=>api.plan(api.model(view),flags,{},14).actions.filter(action=>action.kind==='explore-start');
  room.incident={kind:'raiders',hp:20,maxHp:20};assert.equal(starts().length,0);
  room.incident=null;assert.ok(starts().length>0);
  view.state.resources.stimpak=0;assert.equal(starts().length,0);
});
test('普通废土名额：27层四人、32层五人，战力优先于幸运并保留守军供给',()=>{
  for(const [depth,count] of [[27,4],[32,5]]){
    const view=fourExplorerView();view.state.depth=depth;
    const plan=api.plan(api.model(view),cfg({explore:true}),{},14);
    const starts=plan.actions.filter(action=>action.kind==='explore-start');
    assert.equal(starts.length,count,plan.notes.join('\n'));
    assert.ok(starts.every(action=>action.id>=5&&action.id<12));
    assert.ok(starts.every(action=>['str','end','agi'].every(stat=>view.state.residents.find(person=>person.id===action.id).stats[stat]===10)));
    assert.ok(!starts.some(action=>action.id===12));
    assert.ok(view.state.residents.length-starts.length>=2);
  }
});

test('普通废土名额：同层原生名额优先，升层后重新核对，拒绝目标不拖住其他出发',()=>{
  const view=fourExplorerView(),flags=cfg({explore:true});
  const record={roles:[],trips:[],attempts:[],heals:[],trainingRest:[],exploreSlots:{depth:27,limit:3},
    rejections:[{kind:'explore-start',id:5,at:view.serverTime-1000,until:view.serverTime+59000,count:1}]};
  assert.equal(api.record(record),true);
  let plan=api.plan(api.model(view),flags,record,14);
  assert.equal(plan.actions.filter(action=>action.kind==='explore-start').length,3);
  assert.ok(!plan.actions.some(action=>action.kind==='explore-start'&&action.id===5));
  assert.ok(plan.events.includes(59000));
  view.state.depth=32;plan=api.plan(api.model(view),flags,record,14);
  assert.equal(plan.actions.filter(action=>action.kind==='explore-start').length,5);
  record.rejections[0].until=view.serverTime;
  assert.ok(api.plan(api.model(view),flags,record,14).actions.some(action=>action.kind==='explore-start'&&action.id===5));
});

test('普通废土召回退避：只跳过被拒绝的行程，其余到期人员照常召回',()=>{
  const view=fourExplorerView(),record={trips:[],rejections:[{kind:'explore-recall',id:11,at:view.serverTime-1000,until:view.serverTime+59000,count:1}]};
  for(const id of [5,6]){
    view.state.residents.find(person=>person.id===id).away={kind:'explore'};
    const explorer={id:id+6,residentId:id,tier:2,abyss:false,startedAt:view.serverTime-6*3600000,recalledAt:null,returnAt:null,stimpaks:2,
      loot:{scrap:0,parts:0,stimpak:0,items:[]}};
    view.state.explorers.push(explorer);record.trips.push({id:explorer.id,resident:id,at:explorer.startedAt,hours:6});
  }
  const plan=api.plan(api.model(view),cfg({explore:true}),record,14);
  assert.equal(plan.choice.kind,'explore-recall');assert.equal(plan.choice.targets[0],12);
  assert.ok(!plan.actions.some(action=>action.kind==='explore-recall'&&action.targets[0]===11));
});

test('日常装备：没有出征也为健康留守成人穿闲置武器，原强武器、外出和幼儿不动',()=>{
  const v=campaignView(),s=v.state;
  s.items=[{id:173,slot:'weapon',damage:[11,18]},{id:169,slot:'weapon',damage:[1,3]},
    {id:171,slot:'weapon',damage:[1,3]},{id:200,slot:'weapon',damage:[99,99]}];
  s.residents[0].weaponId=200;s.residents[4].away={kind:'explore',id:9};s.residents[5].adultAt=v.serverTime+3600000;
  const flags=cfg({development:true,combatGear:true}),changes=[];
  for(let i=0;i<5;i++){
    const snapshot=JSON.stringify(v),a=api.plan(api.model(v),flags,{},14).choice;
    assert.equal(JSON.stringify(v),snapshot);if(!a)break;
    assert.equal(a.kind,'equip');assert.equal(a.slot,'weapon');assert.ok(![1,5,6].includes(a.id));
    assert.ok(!s.residents.some(p=>p.weaponId===a.item));s.residents.find(p=>p.id===a.id).weaponId=a.item;changes.push(a);
  }
  assert.equal(changes.length,3);assert.equal(changes[0].item,173);assert.equal(s.residents[0].weaponId,200);
  assert.equal(api.plan(api.model(v),flags,{},14).choice,null);
  s.residents.find(p=>p.weaponId===173).weaponId=null;
  assert.equal(api.plan(api.model(v),cfg({development:true,combatGear:false}),{},14).choice,null);
  assert.equal(api.plan(api.model(v),flags,{pending:{kind:'equip'}},14).choice,null);
});
test('日常装备：魅力服用于服装工坊，不虚构电台和生育加速，也不降级其他属性',()=>{
  const v=campaignView(),s=v.state;s.rooms.push({...s.rooms[0],id:90,type:'tailor'});s.residents[4].roomId=90;
  s.items=[{id:71,slot:'outfit',bonus:{cha:2}}];
  const run=()=>api.plan(api.model(v),cfg({development:true,combatGear:true}),{},14).choice;
  assert.equal(run().item,71);assert.equal(run().id,5);
  s.rooms.find(r=>r.id===90).type='radio';assert.notEqual(run()?.kind,'equip');
  s.rooms.find(r=>r.id===90).type='tailor';s.items.push({id:100,slot:'outfit',bonus:{end:3}});s.residents[4].outfitId=100;
  assert.equal(run(),null);
});
test('探险装备：同战力优先闲置幸运服，确认后才出发，不把幸运计入汽水或战力',()=>{
  const v=campaignView(),s=v.state;s.items=[{id:136,slot:'outfit',bonus:{lck:1}}];
  const flags=cfg({explore:true,combatGear:true}),first=api.plan(api.model(v),flags,{},14);
  const a=first.actions[0];assert.equal(a.kind,'equip');assert.equal(a.item,136);
  const p=s.residents.find(p=>p.id===a.id),combat=api.combat(s,p);p.outfitId=136;
  assert.equal(api.combat(s,p),combat);assert.equal(api.plan(api.model(v),flags,{},14).actions[0].kind,'explore-start');
});
test('发展工坊补员沿用普通调岗60%健康门槛，外出与其他养成仍需90%',()=>{
  const v=campaignView(),s=v.state;
  for(const p of s.residents){p.xp=300;p.stats.end=6;p.hp=100;}
  s.rooms.push({...s.rooms[0],id:90,type:'workshop',level:1,floor:3,col:2,stored:0});
  const record={roles:[],trips:[],attempts:[],heals:[],trainingRest:[]};
  const run=extra=>api.plan(api.model(v),cfg({development:true,workshop:true,partsTarget:12,workshopScrapReserve:100,...extra}),record,14);
  const before=JSON.stringify(v),planned=run({explore:true,training:true,medical:true,reserve:10});
  assert.ok(planned.actions.some(a=>a.role==='workshop'&&a.room===90),'生产缺口不能因复用外出血量门槛而停工');
  assert.ok(!planned.actions.some(a=>['explore-start','quest-start'].includes(a.kind)||['training','medical'].includes(a.role)));
  assert.equal(JSON.stringify(v),before,'规划不能治疗、降级或修改当前血量');
  assert.ok(!run({development:false}).actions.some(a=>a.role==='workshop'),'非发展模式保留原养成门槛');
  for(const p of s.residents)p.hp=90; // Level 11, END 6 => max HP 150.
  assert.ok(run().actions.some(a=>a.role==='workshop'),'恰好60%仍可正常调岗');
  for(const p of s.residents)p.hp=89;
  assert.ok(!run().actions.some(a=>a.role==='workshop'),'低于普通调岗门槛仍拒绝');
});

test('发展工坊健康可用不绕过供料预算、身份与联合供给检查',()=>{
  for(const blocked of ['feed','identity','supply']){
    const v=campaignView(),s=v.state;
    for(const p of s.residents){p.xp=300;p.stats.end=6;p.hp=100;}
    s.rooms.push({...s.rooms[0],id:90,type:'workshop',level:1,floor:3,col:2,stored:0});
    if(blocked==='feed')s.resources.scrap=100;
    if(blocked==='identity')s.residents[1].id=s.residents[0].id;
    if(blocked==='supply')s.rooms.find(r=>r.type==='water').unpowered=true;
    const result=api.plan(api.model(v),cfg({development:true,workshop:true,partsTarget:12,workshopScrapReserve:100}),{},14);
    assert.ok(!result.actions.some(a=>a.role==='workshop'),blocked);
  }
});

test('手动收入前证据：缺少原状态、原房无整批、已领取奖励或付费档都不能生成领取凭据',()=>{
  const view=campaignView(),request={idempotencyKey:'manual-income-key',action:{type:'collect',roomId:1}};
  assert.equal(api.manualIncome(null,request),null);
  view.state.rooms[0].stored=0;assert.equal(api.manualIncome(api.model(view),request),null);
  view.state.rooms[0].stored=63;assert.equal(api.manualIncome(api.model(view),request).targets[0],1);
  request.action={type:'claim_objective',index:0};assert.ok(api.manualIncome(api.model(view),request));
  view.state.daily.claimed=[0];assert.equal(api.manualIncome(api.model(view),request),null);
  request.action={type:'claim_season',tier:1,premium:true};assert.equal(api.manualIncome(api.model(view),request),null);
  request.action={type:'claim_season',tier:1,premium:false,onlyIfFits:true};assert.equal(api.manualIncome(api.model(view),request).targets[0],1);
  request.action.onlyIfFits=false;assert.equal(api.manualIncome(api.model(view),request),null);
  request.action={type:'upgrade',roomId:1};assert.equal(api.manualIncome(api.model(view),request),null);
});
test('赛季批量实收按当前请求档位入账，错档与缺领取证明不入账',()=>{
  const view=campaignView(),season=view.state.season;
  const p={id:'season-test',kind:'season',targets:[1,2,3],vaultNo:view.vaultNo,before:{month:season.month,serverTime:now-100}};
  const request={idempotencyKey:'season-test-002',action:{type:'claim_season',tier:2,premium:false}};
  const read=tier=>JSON.parse(JSON.stringify(api.income(p,200,request,{view,result:{message:`赛季第 ${tier} 档已领 · 入库 120 废料、1 零件`}})));
  assert.equal(read(2),null);
  season.claimedFree=[1,2];
  assert.deepEqual(read(2),{避难所废料:120,避难所零件:1});
  assert.deepEqual(read(1),{避难所金额待核对:1});
});
test('收入统计核心：只解析原领取回执，支持数字顺序与千分位，不拿错误或预估金额入账',()=>{
  const view=campaignView();view.state.tutorial={claimed:[1]};
  const p={id:'income-one',kind:'tutorial',targets:[1],vaultNo:77,before:{serverTime:now-1000}};
  const request={idempotencyKey:'income-native-key',action:{type:'claim_tutorial',step:1}};
  const read=(message,extra={})=>JSON.parse(JSON.stringify(api.income(p,200,request,{view,result:{message},...extra})));
  assert.deepEqual(read('收到30 废料 · 2 零件'),{'避难所废料':30,'避难所零件':2});
  assert.deepEqual(read('奖励：废料 +1,234 · 零件 2 · 3瓶汽水'),{'避难所废料':1234,'避难所零件':2,'避难所汽水':3});
  for(const message of ['', '成功', '预计收到 30 废料', '收到 1,23 废料', '收到 -30 废料', '收到 30 废料，消耗 2 零件'])
    assert.deepEqual(read(message),{'避难所金额待核对':1},message);
  const body={view,result:{message:'收到 30 废料'}};
  for(const status of [0,503])assert.equal(api.income(p,status,request,body),null);
  assert.equal(read('收到 30 废料',{code:'retry'}),null);
  assert.equal(api.income(p,200,{...request,action:{type:'claim_tutorial',step:2}},body),null);
  assert.equal(api.income(p,200,request,{...body,view:{...view,vaultNo:88}}),null);
  view.state.tutorial.claimed=[];assert.equal(api.income(p,200,request,body),null);
});
const run=(v,c={},record={})=>api.plan(api.model(v),cfg(c),record,14);

test('医疗携针修复：先扣本轮出发携针再决定撤岗，连续派遣不反复派回护士',()=>{
  const v=campaignView(),s=v.state;
  s.rooms.push({...s.rooms[0],id:30,type:'medbay',floor:3,col:2,level:1});
  s.residents[4].roomId=30;s.resources.stimpak=7.8;
  const record={roles:[{id:5,room:30,role:'medical',at:now-1000}]},flags={medical:true,explore:true};
  const first=run(v,flags,record),trip=first.actions.find(a=>a.kind==='explore-start');assert.ok(trip);
  assert.ok(!first.actions.some(a=>a.role==='medical-release'));
  s.resources.stimpak-=trip.targets[2];s.residents.find(p=>p.id===trip.id).away={kind:'explore'};
  s.explorers=[{id:99,residentId:trip.id,startedAt:now,recalledAt:null,returnAt:null,abyss:false,tier:0}];
  const second=run(v,flags,record);assert.ok(!second.actions.some(a=>a.id===5));assert.ok(second.reserved.includes(5));
});

test('医疗携针修复：未能实际选出派遣或携针后仍充足时可以释放护士',()=>{
  const v=campaignView(),s=v.state;
  s.rooms.push({...s.rooms[0],id:30,type:'medbay',floor:3,col:2,level:1});s.residents[4].roomId=30;
  const record={roles:[{id:5,room:30,role:'medical',at:now-1000}]};s.resources.stimpak=7.8;
  s.residents[5].away={kind:'explore'};
  s.explorers=[{id:99,residentId:6,startedAt:now,recalledAt:null,returnAt:null,abyss:false,tier:0}];
  const held=run(v,{medical:true,explore:true},record);
  assert.ok(!held.actions.some(a=>a.kind==='explore-start'));assert.ok(held.actions.some(a=>a.role==='medical-release'));
  s.resources.stimpak=10;s.residents[5].away=null;s.explorers=[];
  const enough=run(v,{medical:true,explore:true},record);
  assert.ok(enough.actions.some(a=>a.kind==='explore-start'));assert.ok(enough.actions.some(a=>a.role==='medical-release'));
});
test('组合身份：同名居民按编号规划治疗、防守和外出，DOM层另核对编号',()=>{
  const v=campaignView(),s=v.state,a=s.residents[4],b=s.residents[5];a.name=b.name='吴木木';a.xp=27;a.hp=118;
  let guard=api.guard(api.model(v),cfg({defense:true}),[],[],{},true);
  assert.ok(guard.residents.includes(a.id)&&guard.residents.includes(b.id));
  s.rooms[3].incident={kind:'raiders'};
  const defense=api.defense(api.model(v),cfg({defense:true}));
  assert.deepEqual(Array.from(defense.actions,c=>[c.kind,c.room]),[['rescue',s.rooms[3].id]]);
  s.rooms[3].incident=null;a.hp=20;
  assert.equal(run(v,{medical:true}).actions.find(c=>c.kind==='stimpak')?.id,a.id);
  a.hp=118;
  assert.ok(run(v,{explore:true,quests:true}).actions.some(action=>
    action.kind==='explore-start'&&[a.id,b.id].includes(action.id)||action.kind==='quest-start'&&action.team.some(id=>[a.id,b.id].includes(id))));
  a.xp=b.xp;
  guard=api.guard(api.model(v),cfg({defense:true}),[],[],{},true);
  assert.ok(guard.residents.includes(a.id)&&guard.residents.includes(b.id));
  a.hp=20;assert.ok(run(v,{medical:true}).actions.some(c=>c.kind==='stimpak'&&c.id===a.id));
});
test('收入统计核心：每日与成就必须对应已领取目标，日切后旧每日回执不归入新日奖励',()=>{
  const view=campaignView();view.state.daily.claimed=[0];view.state.achievements=['first'];
  const p={id:'income-daily',kind:'daily',targets:[0],vaultNo:77,before:{serverTime:now-1000,day:'2026-10-10'}};
  const request={idempotencyKey:'income-native-key',action:{type:'claim_objective',index:0}},body={view,result:{message:'收到 160 废料 · 1 零件'}};
  assert.equal(api.income(p,200,request,body)['避难所废料'],160);
  view.state.daily.day='2026-10-11';assert.equal(api.income(p,200,request,body),null);
  p.kind='achievement';p.targets=['first'];request.action={type:'claim_achievement',id:'first'};
  assert.equal(api.income(p,200,request,body)['避难所零件'],1);
  request.action.id='other';assert.equal(api.income(p,200,request,body),null);
});
test('收入统计核心：探险汽水字段与明文不重复相加，部分已知不掩盖其余金额未知',()=>{
  const view=campaignView(),p={id:'income-explore',kind:'explore',targets:[11,5],vaultNo:77,exploreKey:'income-native-key',before:{serverTime:now-1000}};
  const request={idempotencyKey:'income-native-key',action:{type:'explore_claim',explorerId:11}},body={view,result:{message:'探险归来：50 废料 · 1 汽水',sodaDropped:1}};
  let reward=api.income(p,200,request,body);assert.equal(reward['避难所废料'],50);assert.equal(reward['避难所汽水'],1);
  body.result.message='探险归来';reward=api.income(p,200,request,body);
  assert.equal(reward['避难所汽水'],1);assert.equal(reward['避难所金额待核对'],1);
  view.state.residents.find(r=>r.id===5).away={kind:'explore'};assert.equal(api.income(p,200,request,body),null);
});
test('收入统计核心：周任务须原请求和队员释放证据，队伍消失本身不能产生收入',()=>{
  const view=campaignView(),p={id:'income-quest',kind:'quest-claim',targets:[99],vaultNo:77,campaignKey:'income-native-key',
    before:{serverTime:now-1000,campaign:{choice:{team:[5,6]}}}};
  const request={idempotencyKey:'income-native-key',action:{type:'quest_claim',runId:99}},body={view,result:{message:'小队归来：200 废料 · 3 零件'}};
  assert.equal(api.income(p,200,request,body)['避难所废料'],200);
  assert.equal(api.income(p,200,{...request,idempotencyKey:'different-key'},body),null);
  view.state.residents.find(r=>r.id===5).away={kind:'quest'};assert.equal(api.income(p,200,request,body),null);
});
function guardedView() {
  const v=campaignView(),s=v.state;
  for(let i=7;i<=15;i++)s.residents.push({...structuredClone(s.residents[0]),id:i,name:`儿童${i}`,roomId:null,adultAt:now+86400000});
  s.items=[{id:71,slot:'weapon',tier:1,name:'留守武器',damage:[20,20]}];s.residents[4].weaponId=71;
  return v;
}
test('出发前留守：主力不能带走过半力量武器指标，但可改派其他居民且不占生产岗位',()=>{
  const v=guardedView(),p=run(v,{explore:true,defense:true});
  const trip=p.actions.find(a=>a.kind==='explore-start');assert.ok(trip);
  assert.notEqual(trip.id,5);assert.ok(!p.actions.some(a=>a.role==='defense'));
  assert.match(p.notes.join(' '),/留守/);assert.equal(v.state.residents[4].roomId,null);
});
test('全员练级：必须留守的高战力居民不抬高可离岗门槛，仍须达到可离岗最高战力九成',()=>{
  const v=guardedView();
  const trip=()=>run(v,{explore:true,defense:true,levelAll:true,worldLeveling:true}).actions.find(a=>a.kind==='explore-start');
  assert.ok([4,6].includes(trip()?.id));
  Object.assign(v.state.residents[5],{xp:7203,hp:394});
  assert.equal(trip(),undefined);
});
test('探险轮换：留守卡住高收益人选时，选达标的未满级替补而非满级者',()=>{
  const view=guardedView(),{state}=view;
  state.items[0].damage=[4,4];
  Object.assign(state.residents[3],{xp:7203,hp:394});
  Object.assign(state.residents[4],{xp:6912,hp:388});state.residents[4].stats.int=10;
  Object.assign(state.residents[5],{xp:6912,hp:388});state.residents[5].stats.int=1;
  const plan=guardPowerPercent=>run(view,{development:true,optimize:true,explore:true,defense:true,guardPowerPercent});
  const trip=percent=>plan(percent).actions.find(action=>action.kind==='explore-start');
  assert.equal(trip(50)?.id,5);
  assert.equal(trip(75)?.id,6);assert.ok(trip(75).growth);assert.match(plan(75).notes.join(' '),/部分外出候选/);
  assert.equal(trip(100),undefined);
});
test('出发前留守：未满15不套掠夺者门槛，待产计入门槛且人工关闭防守尊重设置',()=>{
  const v=guardedView();v.state.residents.pop();
  assert.equal(run(v,{explore:true,defense:true}).actions.find(a=>a.kind==='explore-start').id,5);
  v.state.births=[{roomId:5,dueAt:now+100000}];
  assert.notEqual(run(v,{explore:true,defense:true}).actions.find(a=>a.kind==='explore-start')?.id,5);
  assert.equal(run(v,{explore:true,defense:false}).actions.find(a=>a.kind==='explore-start').id,5);
});
test('出发前留守：返程人员不算到家，多队共用留守额度而非各自通过',()=>{
  const v=guardedView(),s=v.state;s.residents[4].away={kind:'explore'};
  s.explorers=[{id:11,residentId:5,tier:0,abyss:false,startedAt:now-10000,recalledAt:now-1000,returnAt:now+5000}];
  assert.ok(!run(v,{explore:true,quests:true,defense:true}).actions.some(a=>['explore-start','quest-start'].includes(a.kind)));
  s.residents[4].away=null;s.explorers=[];s.items=[];s.residents[4].weaponId=null;s.depth=24;
  const p=run(v,{explore:true,quests:true,defense:true,stimpaks:0,guardResidents:4,guardPowerPercent:50});
  const departed=p.actions.flatMap(a=>a.kind==='explore-start'?[a.id]:a.kind==='quest-start'?a.team:[]);
  assert.ok(departed.length>0);assert.ok(departed.length<=2);assert.equal(new Set(departed).size,departed.length);
});
test('出发前留守：伤员和其他事故中人员不计可增援人数，低于门槛不阻断治疗',()=>{
  const v=guardedView(),s=v.state;s.residents[4].hp=20;
  const p=run(v,{explore:true,medical:true,defense:true,guardResidents:6});
  assert.ok(!p.actions.some(a=>a.kind==='explore-start'));assert.ok(p.actions.some(a=>a.kind==='stimpak'));
  assert.match(p.notes.join(' '),/留守/);
});
test('施工期间养成：发电站升级且库存足够等到首批电力时，不释放正常训练人选',()=>{
  const v=campaignView(),s=v.state;
  Object.assign(s.rooms[0],{level:1,upgradeAt:now+2*3600000});
  s.rooms.push({...s.rooms[0],id:90,type:'training',trainStat:'agi',level:1,floor:2,col:4,upgradeAt:null});
  Object.assign(s.residents[4],{roomId:90});s.residents[4].stats.agi=3;
  const record={roles:[{id:5,room:90,role:'training',stat:'agi',base:3,at:now-1000}]};
  let p=run(v,{training:true,trainTarget:6},record);
  assert.ok(!p.actions.some(a=>a.role==='training-release'&&a.id===5));assert.ok(p.reserved.includes(5));
  assert.match(p.notes.join(' '),/施工.*首批/);
  s.resources.power=1;p=run(v,{training:true,trainTarget:6},record);
  assert.ok(p.actions.some(a=>a.role==='training-release'&&a.id===5));
  s.resources.power=400;s.residents[0].away={kind:'explore'};
  assert.ok(run(v,{training:true,trainTarget:6},record).actions.some(a=>a.role==='training-release'&&a.id===5),'外出工人不能算完工产能');
});
test('汽水额度回执：仅原领取成功响应可计数，错误请求、旧凭据、错误账号和未知数量不计',()=>{
  const v=campaignView(),p={id:'claim-one',kind:'explore',targets:[11,5],vaultNo:77,exploreKey:'native-key',before:{serverTime:now-1000}};
  const request={idempotencyKey:'native-key',action:{type:'explore_claim',explorerId:11}},body={view:v,result:{sodaDropped:1}};
  const proof=api.sodaProof(p,200,request,body);assert.equal(proof.amount,1);
  p.result={sodaProof:proof,proof};assert.equal(api.sodaReceipt(p).amount,1);
  for(const amount of [undefined,null,-1,1.2,NaN,Infinity,'1'])assert.equal(api.sodaProof(p,200,request,{...body,result:{sodaDropped:amount}}),null);
  for(const status of [503,403,429])assert.equal(api.sodaProof(p,status,request,body),null);
  assert.equal(api.sodaProof(p,200,request,{...body,code:'retry'}),null);
  assert.equal(api.sodaProof(p,200,{...request,idempotencyKey:'wrong-key'},body),null);
  assert.equal(api.sodaProof(p,200,{...request,action:{...request.action,explorerId:12}},body),null);
  assert.equal(api.sodaProof({...p,kind:'quest-claim'},200,request,body),null);
  assert.equal(api.sodaProof(p,200,request,{...body,view:{...v,vaultNo:88}}),null);
  assert.equal(api.sodaProof(p,200,request,{...body,view:{...v,serverTime:now-2000}}),null);
  assert.equal(api.sodaReceipt({...p,exploreKey:'wrong-key'}),null);
  assert.equal(api.sodaReceipt({...p,id:'other-operation'}),null);
  v.state.residents[4].away={kind:'explore'};
  assert.equal(api.sodaProof(p,200,request,body),null,'已有旧成功凭据不能证明本次未释放人员的响应');
  v.state.residents[4].away=null;
  assert.equal(api.sodaProof(p,200,request,{...body,result:{sodaDropped:0}}).amount,0,'明确零瓶可确认，但不能推断为达额');
});
test('汽水额度账本：刷新重放只计一次，损坏记录拒绝，7日裁剪不删未来回执',()=>{
  const receipt={operation:'claim-one',vaultNo:77,explorerId:11,residentId:5,at:now,amount:1};
  const entries=api.sodaLedger([],receipt,now),saved=JSON.parse(JSON.stringify(entries));
  assert.equal(api.sodaLedger(saved,receipt,now+1000).length,1);assert.equal(saved.length,1);
  assert.equal(api.sodaLedger(saved,{...receipt,operation:'zero',amount:0},now).length,1);
  assert.equal(api.sodaLedger(saved,{...receipt,operation:'new',at:now+8*86400000},now+8*86400000).length,1);
  assert.equal(api.sodaLedger(saved,receipt,now-1000).length,1);
  assert.equal(api.sodaValid([...saved,...saved]),false);
  for(const change of [{amount:-1},{amount:1.2},{at:NaN},{vaultNo:0},{operation:''}])assert.equal(api.sodaValid([{...receipt,...change}]),false);
  assert.throws(()=>api.sodaLedger([{...receipt,amount:-1}],receipt,now));
});
const supply={slot:8,difficulty:3,delivered:false,scrap:2880,parts:50,supplies:{itemTier:6,boundSoda:1},canChooseSupplies:true};
test('三星商队：全额叠加工业、投料和未决，重复计算策略不重复叠加',()=>{
  const model=api.model(worldGrowthView()),stock=model.state.resources;
  stock.parts=26;model.sodaOrder=api.order([supply]);
  model.state.rooms=[{type:'smelter',builtAt:0,upgradeAt:null}];
  const stockBudget={budgetMode:'stock',steelTarget:10};
  const policy=api.policy(stockBudget,{},null,now,model.now,model);
  assert.equal(policy.scrapReserve,6656);assert.equal(policy.partsReserve,170);
  assert.equal(api.reserves(model,policy).scrapReserve,6656);
  assert.equal(api.reserves(model,{}).scrapReserve,2976);
  assert.equal(api.reserves(model,stockBudget,{scrap:100,parts:3}).scrapReserve,6768);
  model.sodaOrder=api.order([{...supply,delivered:true}]);assert.equal(api.reserves(model,{}).scrapReserve,0);
  for(const offers of [[],[supply,supply],[{...supply,difficulty:2}],[{...supply,supplies:{itemTier:6}}],[{...supply,parts:-1}]])
    assert.equal(api.order(offers),null);
});
test('三星商队：动态成本、手动留底、预算、仓容和原单独立核对',()=>{
  const model=api.model(campaignView()),stock=model.state.resources;
  model.sodaOrder=api.order([{...supply,scrap:1230,parts:21}]);
  const budget={scrapLimit:1300,partsLimit:21,scrapReserve:20,partsReserve:3};
  stock.scrap=1250;stock.parts=24;
  assert.equal(api.trade(model,budget,{},now),'');
  for(const diff of [{partsReserve:4},{scrapReserve:21},{scrapLimit:1229},{partsLimit:20},{steelTarget:1}])
    assert.ok(api.trade(model,{...budget,...diff},{},now));
  assert.ok(api.trade(model,budget,{caravan:{pending:{}}},now));
  assert.ok(api.trade({...model,itemCap:0},budget,{},now));
  assert.ok(api.trade(model,budget,{constructionLedger:[{at:now,scrap:1,parts:1}]},now));
});
const midnight=Date.parse('2026-12-14T00:00:00+08:00');
const scoutConfig=cfg({explore:true,sodaEfficiency:true,sodaOvernight:true,sodaAdaptive:true});
const scoutModel=()=>{
  const view=campaignView(midnight-12.5*3600000);view.state.depth=50;
  Object.assign(view.drops,{minMinutes:120,droppedToday:2,globalDaily:200,globalDroppedToday:178,
    rules:{baseChancePermille:50,perTenFloorsPermille:20,minExpeditionMinutes:120,maxChancePermille:250,multiplier:1.2}});
  return api.model(view);
};
test('跨日探险：用网页规则复算时长档，规则不明不猜最终掉率',()=>{
  const model=scoutModel(),drops=model.view.drops;
  assert.deepEqual([0,1,2,3,4,5,6,7].map(step=>api.permille(drops,5,120+120*step)),[72,98,124,151,177,204,230,250]);
  assert.equal(api.permille(drops,5,119),0);assert.equal(api.permille({...drops,rules:undefined},5,120),null);
  assert.equal(api.permille({...drops,minMinutes:130},5,120),null);
  drops.rules.maxChancePermille=98;assert.equal(api.expedition(model,scoutConfig,{}).hours,4);
});
test('跨日探险：北京时间满额采用八小时档，临近零点不勉强卡档，昨日回执不触发',()=>{
  const model=scoutModel(),drops=model.view.drops;
  const plan=(config={},record={})=>api.expedition(model,{...scoutConfig,...config},record);
  assert.equal(plan().hours,8);assert.equal(plan().claimAt,midnight);assert.equal(plan().probability,.151);
  assert.equal(plan({sodaOvernight:false}).hours,2);assert.equal(plan({stimpaks:0}).hours,2);
  model.now=midnight-3*3600000;assert.equal(plan().claimAt,undefined);
  model.now=midnight-7*3600000;drops.droppedToday=1;assert.equal(plan().hours,2);
  drops.globalDroppedToday=200;assert.equal(plan().hours,4);
  delete drops.droppedToday;delete drops.globalDroppedToday;
  const receipt={amount:2,vaultNo:77,explorerId:33,residentId:5,operation:'ordinary',at:model.now-1000};
  assert.equal(plan({},{sodaReceipts:[receipt]}).hours,4);
  assert.equal(plan({},{sodaReceipts:[{...receipt,at:midnight-86400001}]}).hours,2);
  assert.equal(plan({},{sodaReceipts:[{...receipt,vaultNo:78}]}).hours,2);
});
test('跨日探险：仅原行程健康准时归队可等，低血、人工、加速、撤权和换日立即释放',()=>{
  const model=scoutModel(),startedAt=model.now,recalledAt=startedAt+8*3600000,quota=api.sodaQuota(model);
  const trip={id:11,resident:5,startedAt,recalledAt,hours:8,claimAt:midnight,vaultNo:77,tier:5,at:startedAt};
  const entry={id:11,residentId:5,tier:5,startedAt,recalledAt,returnAt:recalledAt+4*3600000,abyss:false};
  model.state.explorers=[entry];model.now=entry.returnAt;
  const wait=(changes={},flags={})=>api.wait(model,{...entry,...changes},[trip],{...scoutConfig,...flags},quota);
  assert.equal(wait(),midnight);assert.equal(api.tripDelay(model,[trip],true,scoutConfig,quota),1800000);
  for(const diff of [{rushed:true},{commission:'survey'},{abyss:true},{tier:4},{id:12},{recalledAt:recalledAt-1}])assert.equal(wait(diff),null);
  assert.equal(wait({},{sodaOvernight:false}),null);assert.equal(wait({},{explore:false}),null);
  model.state.residents[4].hp=60;assert.equal(wait(),null);model.state.residents[4].hp=142;
  model.now=midnight;assert.equal(wait(),null);
});
test('自适应区域：仅跟踪核实的普通出发，未知不作零，提前低血和倒下分开、同程去重',()=>{
  const model=scoutModel(),person=model.state.residents[4];model.view.drops.droppedToday=0;person.away={kind:'explore'};
  const startedAt=model.now-3*3600000,entry={id:11,residentId:5,startedAt,recalledAt:startedAt+7200000,tier:5,abyss:false};
  const record={campaign:{trips:[{id:11,resident:5,vaultNo:77,startedAt,tier:5}]}};
  const sample=api.sample(model,entry,record,true),receipt={explorerId:11,residentId:5,vaultNo:77,at:model.now,amount:0};
  assert.equal(api.history([],sample)[0].drop,undefined);assert.equal(api.history([],sample,receipt)[0].drop,0);
  assert.equal(api.history([],sample,{...receipt,amount:1})[0].drop,1);
  assert.equal(api.history([],sample,{...receipt,vaultNo:78})[0].drop,undefined);
  for(const change of [{commission:'survey'},{rushed:true},{abyss:true},{tier:3},{id:22}])assert.equal(api.sample(model,{...entry,...change},record,true),null);
  model.view.drops.droppedToday=2;assert.equal(api.sample(model,entry,record,true).comparable,false);
  person.hp=30;const hurt=api.sample(model,entry,record);assert.equal(hurt.outcome,'hurt');
  person.deadAt=model.now-1;const rows=api.history([hurt],api.sample(model,entry,record));
  assert.equal(rows.length,1);assert.equal(rows[0].outcome,'down');assert.ok(api.validHistory(rows));
  assert.equal(api.validHistory([...rows,...rows]),false);
});
test('自适应区域：近期伤亡降档、连续安全后恢复，少量零掉落不改区，尊重区域上限',()=>{
  const model=scoutModel();model.view.drops.droppedToday=0;
  const row=(index,tier,outcome='safe',drop=0)=>({vaultNo:77,explorerId:index+1,residentId:5,tier,minutes:120,outcome,drop,
    startedAt:model.now-4*3600000-index,at:model.now-100-index});
  const region=rows=>api.region(model,rows,5).tier;
  const danger=row(20,5,'down');assert.equal(region([danger]),4);
  assert.equal(region([{...danger,vaultNo:78}]),5);
  assert.equal(region([row(1,5,'hurt')]),5);assert.equal(region([row(1,5,'hurt'),row(2,5,'hurt')]),4);
  assert.equal(region([danger,...Array.from({length:6},(_,index)=>row(index,4))]),5);
  const results=Array.from({length:48},(_,index)=>index<24?row(index,5):row(index,4,'safe',index%2));
  assert.equal(region(results.slice(1)),5);assert.equal(region(results),4);
  assert.equal(api.expedition(model,{...scoutConfig,tier:3},{scoutHistory:results}).tier,3);
  assert.equal(api.expedition(model,{...scoutConfig,sodaAdaptive:false},{scoutHistory:results}).tier,5);
  model.now+=13*3600000;assert.equal(region(results),5);
});
test('大世界汽水：按本所领取回执的北京时间切日，零点前记录只计滚动统计',()=>{
  const start=Date.parse('2026-12-13T00:00:00+08:00'),model=api.model(campaignView(start+500));
  const receipt={operation:'old',vaultNo:77,explorerId:11,residentId:5,at:start-1,amount:1};
  const entries=[receipt,{...receipt,operation:'new',at:start},{...receipt,operation:'other',at:start,vaultNo:11}];
  const quota=api.sodaQuota(model,entries);
  assert.equal(quota.today,1);assert.equal(quota.observed,2);assert.equal(quota.blocked,false);
  assert.equal(api.sodaQuota({...model,now:start-1},entries).today,null);
  assert.equal(api.sodaQuota({...model,now:start+86400000},entries).today,0);
  assert.equal(api.sodaQuota(model,[receipt,receipt]).today,null);
});
test('周任务保供：极寒峰前和峰中计算相同，当前倍率不叠加，余量或储备不足仍拦截',()=>{
  const v=campaignView(),cfgQuest=cfg({explore:false,quests:true});
  v.env.disaster={type:'deep_freeze',prepEndsAt:now+3600000,peakEndsAt:now+86400000};
  const peak=api.model(v).demand.power*1.6;
  const choose=rate=>{
    const m=api.model(v);
    return api.worldScout({...m,production:{...m.production,power:rate}},cfgQuest,{},14,{quests:true});
  };
  for(const start of [now+3600000,now-3600000]){
    v.env.disaster.prepEndsAt=start;
    const blocked=choose(peak*1.19);
    assert.equal(blocked.choice,null);assert.equal(blocked.questCheck.safe,0);
    assert.match(blocked.questCheck.reason,/电力产量.*20%/);
    assert.ok(Math.abs(blocked.questCheck.shortages[0].required-peak*1.2)<1e-8);
    assert.equal(choose(peak*1.21).choice?.kind,'quest-start');
  }
  v.state.resources.power=1;
  assert.match(choose(peak*1.21).questCheck.reason,/电力两小时储备/);
});
test('周任务保供：已解锁电网稳压，未竣工的两格一级仓库按一份高峰负载预留',()=>{
  const v=campaignView(),settings=cfg({explore:false,quests:true});
  const base=api.model(v).demand.power;
  v.env.unlockedTechs=['tech_grid_stabilizer'];
  v.state.rooms.push({...v.state.rooms.find(r=>r.type==='storage'),id:99,floor:2,col:4,width:2,level:1,builtAt:now+1800000});
  const required=(base+1)*1.35*1.2;
  for(const start of [now+3600000,now-3600000]){
    v.env.disaster={type:'deep_freeze',prepEndsAt:start,peakEndsAt:now+86400000};
    const m=api.model(v);
    const choose=power=>api.worldScout({...m,production:{...m.production,power}},settings,{},14,{quests:true});
    const blocked=choose(required-.01);
    assert.equal(blocked.choice,null);
    assert.ok(Math.abs(blocked.questCheck.shortages.find(row=>row.key==='power').required-required)<1e-8);
    assert.equal(choose(required+.01).choice?.kind,'quest-start');
  }
});
test('大世界汽水：食水有盈余但未达20%，闲人和多人回收岗可出发，电食水岗位不动',()=>{
  const view=worldScoutReserveView(),s=view.state,flags=cfg({explore:true,sodaEfficiency:true});
  const model=api.model(view);
  for(const [key,need] of Object.entries(model.demand)){
    assert.ok(model.production[key]>need&&model.production[key]<1.2*need,key);
  }
  const next=(record={})=>api.worldScout(model,flags,record,200);
  for(const p of s.residents)p.locked=p.id!==200;
  assert.equal(next().choice?.id,200);
  assert.equal(next({familyReserved:[200]}).choice,null);
  assert.equal(api.plan(model,flags,{},200).actions.some(a=>a.kind==='explore-start'),false);
  for(const p of s.residents)p.locked=p.id===200;
  const choice=next().choice;
  assert.equal(choice?.kind,'explore-start');
  const room=s.residents.find(p=>p.id===choice.id).roomId;
  assert.equal(s.rooms.find(r=>r.id===room).type,'scrap');
  for(const p of s.residents)p.locked=!['power','diner','water'].includes(s.rooms.find(r=>r.id===p.roomId)?.type);
  assert.equal(next().choice,null);
});
test('大世界汽水：余量不足20%时仍核对实际供需、全程库存、灾变、留守、药量和最后一名工人',()=>{
  const view=worldScoutReserveView(),s=view.state,model=api.model(view);
  const next=(extra={},flags={})=>api.worldScout({...model,...extra},cfg({explore:true,sodaEfficiency:true,...flags}),{},200);
  assert.equal(next().choice?.kind,'explore-start');
  for(const [key,need] of Object.entries(model.demand)){
    const stop=next({production:{...model.production,[key]:need-1}});
    assert.equal(stop.choice,null);assert.match(stop.notes.join(' '),/产量不足/);
    const stock=s.resources[key];s.resources[key]=5*need-1;
    assert.equal(next().choice,null);s.resources[key]=stock;
  }
  view.env.disaster={type:'acid_rain',prepEndsAt:now+3600000,peakEndsAt:now+14400000};
  assert.equal(next().choice,null);delete view.env.disaster;
  assert.equal(next({},{guardResidents:200}).choice,null);
  view.env.events=[{kind:'production',percent:120,startsAt:now-60000,endsAt:now+3600000}];
  assert.equal(next().choice,null);view.env.events=[];
  s.resources.stimpak=3;assert.equal(next().choice,null);s.resources.stimpak=495;
  for(const p of s.residents)p.locked=p.id!==4;
  assert.equal(next().choice?.id,4);
  assert.equal(next({},{guardPowerPercent:100}).choice,null);
  assert.equal(next({production:{...model.production,scrap:30}}).choice,null);
  for(const p of s.residents)if(p.roomId===4&&p.id!==4)p.roomId=null;
  assert.equal(api.worldScout(api.model(view),cfg({explore:true,sodaEfficiency:true}),{},200).choice,null);
});
test('大世界汽水：200人六个名额逐次重算，优先保值班与留守，深渊裂谷只走普通出发',()=>{
  const view=worldGrowthView(),state=view.state;
  state.depth=50;state.resources.stimpak=495;
  Object.assign(view.drops,{minMinutes:120,tierPermille:[50,70,90,110,130,150]});
  const flags=cfg({explore:true,sodaEfficiency:true,quests:true,combatGear:true,medical:true});
  const record={roles:[{id:200,role:'medical',room:99}],exploreSlots:{depth:50,limit:6}};
  const next=()=>api.worldScout(api.model(view),flags,record,200);
  assert.equal(api.slots(api.model(view)),6);
  for(let slot=0;slot<6;slot++){
    const plan=next(),choice=plan.choice;
    assert.equal(choice?.kind,'explore-start',plan.notes.join(' '));
    assert.ok(![1,2,200].includes(choice.id));assert.equal(choice.hours,2);
    assert.equal(choice.targets[1],5);assert.equal(api.action(choice.kind,choice.targets).abyss,false);
    const person=state.residents.find(row=>row.id===choice.id);
    assert.equal(person.away,null);person.away={kind:'explore'};person.roomId=null;
    state.resources.stimpak-=choice.targets[2];
    state.explorers.push({id:100+slot,residentId:choice.id,abyss:false,tier:5,startedAt:view.serverTime,recalledAt:null,returnAt:null});
  }
  assert.equal(next().choice,null);assert.equal(state.resources.stimpak,483);
});
test('长期发展：大世界探险在相近战力内轮换未满级者，不抢家属和已预约者',()=>{
  const view=worldGrowthView(),{state}=view;
  state.resources.stimpak=40;view.drops.minMinutes=120;
  for(const person of state.residents){
    person.locked=person.id<197;person.xp=person.id===197?7203:3*48**2;
    Object.assign(person.stats,{str:10,agi:10,end:10,int:10});person.hp=person.id===197?443:436;
  }
  const next=(worldLeveling,extra={})=>api.worldScout(api.model(view),cfg({explore:true,sodaEfficiency:true,worldLeveling}),extra,200).choice;
  assert.equal(next(false)?.id,197);
  const record={familyReserved:[198],levelingVisits:[{id:199,at:now-60000,count:1}]};
  assert.equal(next(true,record)?.id,200);
  assert.equal(next(true,{...record,roles:[{id:200,room:10,role:'training'}]})?.id,199);
  assert.equal(next(true,{familyReserved:[198,199,200]})?.id,197);
});
test('探险轮换：大世界按最新经验收尾换人，关闭长期练级、预约或缺针时不抢派',()=>{
  const view=worldGrowthView(),{state}=view;
  state.resources.stimpak=40;view.drops.minMinutes=120;
  for(const person of state.residents){
    person.locked=person.id<198;person.xp=person.id===198?7203:person.id===199?7202:6912;
    Object.assign(person.stats,{str:10,agi:10,end:10,int:10});person.hp=person.id===198?443:436;
  }
  const next=(worldLeveling=true,record={})=>api.worldScout(api.model(view),cfg({explore:true,sodaEfficiency:true,worldLeveling}),record,200).choice;
  assert.equal(next(false)?.id,198);
  const first=next();assert.equal(first?.id,199);assert.equal(first.growth.xp,1);assert.match(first.reason,/预计可达50级/);
  assert.equal(next(true,{familyReserved:[199]})?.id,200);
  Object.assign(state.residents.find(person=>person.id===199),{xp:7203,hp:443});
  assert.equal(next()?.id,200);
  state.resources.stimpak=3;assert.equal(next(),null);
});
test('大世界汽水：人员、携针和灾变供给不足时不派，既有普通行程仍可按时召回',()=>{
  const view=campaignView(),state=view.state,flags=cfg({explore:true,sodaEfficiency:true});
  view.drops.minMinutes=120;
  const model=api.model(view),next=(changes={},record={})=>api.worldScout({...model,...changes},flags,record,200).choice;
  assert.equal(next()?.kind,'explore-start');
  state.resources.stimpak=3;assert.equal(next(),null);state.resources.stimpak=4;
  assert.equal(next({},{assignmentInProgress:true}),null);
  view.env.disaster={type:'acid_rain',prepEndsAt:now+3600000,peakEndsAt:now+14400000};
  const water={...model.production,water:state.residents.length*1.3};
  assert.equal(next({production:water}),null);
  view.env.disaster.type='deep_freeze';
  assert.equal(next({production:{...model.production,power:model.demand.power*1.3}}),null);
  state.residents[4].away={kind:'explore'};
  const startedAt=now-7200000;
  state.explorers=[{id:44,residentId:5,abyss:false,startedAt,recalledAt:null,returnAt:null,tier:0}];
  const trips=[{id:44,resident:5,hours:2,startedAt,vaultNo:77}];
  state.resources.stimpak=0;assert.equal(next({},{trips})?.kind,'explore-recall');
  state.explorers[0].commission='survey';assert.equal(next({},{trips}),null);
});
test('大世界汽水：召回和到家提前预约，不提前套用别的存档、旧出发时间或门票行程',()=>{
  const model=api.model(campaignView()),startedAt=now-7100000;
  const trip={id:9,resident:4,hours:2,startedAt,vaultNo:77};
  const entry={id:9,residentId:4,abyss:false,startedAt,recalledAt:null,returnAt:null};
  model.state.explorers=[entry];
  assert.equal(api.tripDelay(model,[trip],true),100000);
  assert.equal(api.tripDelay(model,[trip],false),Infinity);
  for(const difference of [{vaultNo:72},{startedAt:startedAt-1},{resident:5},{id:10}])
    assert.equal(api.tripDelay(model,[{...trip,...difference}],true),Infinity);
  Object.assign(entry,{recalledAt:now-3000000,returnAt:now+20000});
  assert.equal(api.tripDelay(model,[],false),20000);
  entry.abyss=true;assert.equal(api.tripDelay(model,[trip],true),Infinity);
  entry.abyss=false;entry.commission='survey';assert.equal(api.tripDelay(model,[trip],true),Infinity);
});
test('策略纠正：近24小时领取只作统计提示，不生成等待时间或阻止派遣',()=>{
  const v=campaignView(),receipts=[{operation:'two',vaultNo:77,explorerId:12,residentId:6,at:now-1000,amount:2},
    {operation:'one',vaultNo:77,explorerId:11,residentId:5,at:now-2000,amount:1}];
  const q=api.sodaQuota(api.model(v),receipts);
  assert.equal(q.observed,3);assert.equal(q.blocked,false);assert.equal(q.resumeAt,null);
  assert.equal(q.reason,'observed-limit-advisory');
  v.drops.perUserDaily=3;assert.equal(api.sodaQuota(api.model(v),receipts).blocked,false);
  v.drops.perUserDaily=4;assert.equal(api.sodaQuota(api.model(v),receipts).blocked,false);
  assert.equal(api.sodaQuota(api.model(v),[{}]).reason,'invalid-receipts');
});
test('策略纠正：已确认领取达到上限仍可新派，继续周任务并保留统计',()=>{
  const v=campaignView();v.drops.perUserDaily=1;
  const record={sodaReceipts:[{operation:'claim-one',vaultNo:77,explorerId:11,residentId:5,at:now-1000,amount:1}]};
  let p=run(v,{explore:true,quests:true,sodaEfficiency:true},record);
  assert.ok(p.actions.some(a=>a.kind==='explore-start'));assert.ok(p.actions.some(a=>a.kind==='quest-start'));
  assert.equal(p.sodaQuota.observed,1);assert.match(p.notes.join(' '),/24小时/);
  assert.ok(run(v,{explore:true,sodaEfficiency:false},record).actions.some(a=>a.kind==='explore-start'));
  v.drops.perUserDaily=2;
  assert.ok(run(v,{explore:true,sodaEfficiency:true},record).actions.some(a=>a.kind==='explore-start'));
});
test('汽水额度：零或未知额度不新派汽水探险，未记录领取不冒充已拿满',()=>{
  const v=campaignView();
  for(const limit of [0,undefined,null,-1,NaN,1.5,'1']){
    v.drops.perUserDaily=limit;
    assert.ok(!run(v,{explore:true,sodaEfficiency:true}).actions.some(a=>a.kind==='explore-start'));
  }
  v.drops.perUserDaily=1;
  const p=run(v,{explore:true,sodaEfficiency:true});
  assert.ok(p.actions.some(a=>a.kind==='explore-start'));assert.equal(p.sodaQuota.historyComplete,false);
});
test('策略纠正：日历换日不清领取统计，旧快照仍等待数据同步',()=>{
  const v=campaignView();v.drops.perUserDaily=1;
  const record={sodaReceipts:[{operation:'claim-one',vaultNo:77,explorerId:11,residentId:5,at:now-1000,amount:1}]};
  v.state.daily.day='2099-01-01';
  assert.ok(run(v,{explore:true,sodaEfficiency:true},record).actions.some(a=>a.kind==='explore-start'));
  assert.equal(run(v,{explore:true,sodaEfficiency:true},record).sodaQuota.observed,1);
  v.serverTime=now-2000;
  assert.ok(!run(v,{explore:true,sodaEfficiency:true},record).actions.some(a=>a.kind==='explore-start'),'旧服务器快照不能忽略较新回执');
  v.serverTime=now-1000+86400000;
  assert.ok(run(v,{explore:true,sodaEfficiency:true},record).actions.some(a=>a.kind==='explore-start'));
  v.serverTime=now;record.sodaReceipts[0].vaultNo=88;
  assert.ok(run(v,{explore:true,sodaEfficiency:true},record).actions.some(a=>a.kind==='explore-start'),'其他避难所不占额度');
});
test('策略纠正：历史领取不取消医疗需求和探险扩位，原行程仍召回',()=>{
  const v=campaignView(),s=v.state;v.drops.perUserDaily=1;
  s.resources.stimpak=4;s.rooms.push({id:30,type:'medbay',floor:3,col:2,width:1,level:1,builtAt:0,stored:0,upgradeAt:null,incident:null,unpowered:false});
  s.residents[5].roomId=30;s.residents[4].away={kind:'explore'};
  s.explorers=[{id:11,residentId:5,tier:0,abyss:false,startedAt:now-6*3600000,recalledAt:null,returnAt:null}];
  const record={roles:[{id:6,room:30,role:'medical',at:now-2000}],trips:[{id:11,resident:5,hours:6,at:now-6*3600000}],
    sodaReceipts:[{operation:'claim-one',vaultNo:77,explorerId:10,residentId:4,at:now-1000,amount:1}]};
  const p=run(v,{explore:true,medical:true,sodaEfficiency:true},record);
  assert.ok(p.actions.some(a=>a.kind==='explore-recall'));assert.ok(!p.actions.some(a=>a.role==='medical-release'));
  assert.ok(!p.events.includes(86400000-1000));
  s.resources.stimpak=9;
  assert.ok(run(v,{explore:true,sodaEfficiency:true},record).projects.some(p=>p.type==='elevator'));
});
test('策略纠正：未满级队员的周任务成长收益不能被纯废料亏损筛掉',()=>{
  const v=campaignView(),s=v.state;s.season.points=4500;
  Object.assign(s.rooms.find(r=>r.id===4),{width:2,floor:2,col:5});
  for(const p of s.residents.filter(p=>p.id>=4))p.roomId=4;
  v.env.quests[0].rewards={scrap:0,parts:0,itemTier:null,seasonPoints:0};
  const action=run(v,{quests:true}).actions.find(a=>a.kind==='quest-start');assert.ok(action);
  assert.ok(action.assessment.growth.expectedUsefulXp>0);assert.ok(action.assessment.scrapNetOnSuccess<0);
  assert.match(action.reason,/经验/);assert.match(action.reason,/未计返程和疗伤/);
});
test('策略纠正：经验按逐关概率累计，后续失败不抹掉前关经验',()=>{
  const q={difficulty:1,stages:2,stageMinutes:60},team=[{xp:0}],before=JSON.stringify(team);
  const growth=api.growth(8.8,q,team),first=.5,second=.5/2.05;
  assert.ok(Math.abs(growth.expectedUsefulXp-3*(first+second))<1e-12);
  assert.ok(growth.expectedUsefulXp>6*second,'不能把所有经验都乘以完整通关率');
  assert.equal(growth.usefulXpOnSuccess,6);assert.equal(growth.xpRate,growth.expectedUsefulXp/2);
  assert.equal(JSON.stringify(team),before);
});
test('策略纠正：每名队员分别封顶50级，只差1经验者只计首关1点增长',()=>{
  const q={difficulty:1,stages:2,stageMinutes:60},growth=api.growth(8.8,q,[{xp:0},{xp:7202},{xp:7203},{xp:8000}]);
  assert.ok(Math.abs(growth.expectedUsefulXp-(4*.5+3*.5/2.05))<1e-12);
  assert.equal(growth.usefulXpOnSuccess,7);assert.equal(growth.xpRate,growth.expectedUsefulXp/8);
  assert.equal(api.growth(8.8,q,[{xp:7203}]).expectedUsefulXp,0);
  assert.equal(api.growth(8.8,q,[{xp:7202}]).expectedUsefulXp,.5);
});
test('策略纠正：同等资源才比较经验，不替代积分装备材料优先序',()=>{
  const q={id:'w1',difficulty:1,stages:2,stageMinutes:60,rewards:{scrap:0,parts:0,seasonPoints:0,itemTier:null}};
  const make=(rewards,xp)=>({q,team:[{xp}],cost:0,chance:.8,value:api.value({...q,rewards:{...q.rewards,...rewards}},.8,1,0,0,api.growth(80,q,[{xp}]))});
  const young=make({},0),full=make({},7203);
  assert.equal(api.better(young,full),true);assert.equal(api.better(full,young),false);
  for(const rewards of [{seasonPoints:1},{itemTier:0},{parts:1},{scrap:1}]){
    const resources=make(rewards,7203);assert.equal(api.better(resources,young),true);assert.equal(api.better(young,resources),false);
  }
});
test('策略纠正：经验计算拒绝损坏属性和时间，成长不绕过奖励校验或胜率门槛',()=>{
  const q={difficulty:1,stages:2,stageMinutes:60};
  for(const change of [{difficulty:0},{difficulty:NaN},{stages:0},{stages:51},{stageMinutes:0},{stageMinutes:Infinity}])
    assert.equal(api.growth(80,{...q,...change},[{xp:0}]),null);
  for(const xp of [-1,undefined,Infinity,NaN])assert.equal(api.growth(80,q,[{xp}]),null);
  assert.equal(api.growth(Infinity,q,[{xp:0}]),null);assert.equal(api.growth(80,q,[]),null);
  const v=campaignView();v.env.quests[0].rewards.parts=undefined;
  assert.ok(!run(v,{quests:true}).actions.some(a=>a.kind==='quest-start'));
  v.env.quests[0].rewards.parts=0;v.env.quests[0].difficulty=1000;
  assert.ok(!run(v,{quests:true,chance:99}).actions.some(a=>a.kind==='quest-start'));
});
test('收益完善：短时汽水行程可以持久绑定，半小时到24小时之外仍拒绝',()=>{
  for(const minutes of [30,90,180,360,1440]){
    const v=campaignView();v.drops.minMinutes=minutes;
    const choice=run(v,{explore:true,sodaEfficiency:true}).choice;
    const p={id:'short-trip',kind:choice.kind,targets:choice.targets,vaultNo:77,
      before:{serverTime:now,campaign:{choice,ids:[],hp:142}}};
    assert.equal(choice.hours,minutes/60);assert.equal(api.valid(p),true);
    for(const hours of [0,.49,24.01,NaN,Infinity]){
      assert.equal(api.valid({...p,before:{...p.before,campaign:{...p.before.campaign,choice:{...choice,hours}}}}),false);
    }
  }
});
test('收益完善：满级且满赛季的纯废料任务不抵离岗损失时跳过，空闲人选或有效积分仍可出发',()=>{
  const v=campaignView(),s=v.state;s.season.points=4500;
  for(const p of s.residents){p.xp=7203;p.hp=394;}
  for(const p of s.residents.filter(p=>p.id>=4))p.roomId=4;
  Object.assign(s.rooms.find(r=>r.id===4),{width:2,floor:2,col:5});
  v.env.quests[0].rewards={scrap:1,parts:0,itemTier:null,seasonPoints:20};
  const before=JSON.stringify(v),p=run(v,{quests:true});
  assert.ok(!p.actions.some(a=>a.kind==='quest-start'));assert.match(p.notes.join(' '),/离岗/);
  assert.equal(JSON.stringify(v),before);
  s.residents[4].roomId=null;s.residents[5].roomId=null;
  assert.ok(run(v,{quests:true}).actions.some(a=>a.kind==='quest-start'),'有零废料离岗成本的人选，正收益任务可选');
  for(const p of s.residents.filter(p=>p.id>=4))p.roomId=4;
  s.season.points=1799;assert.ok(run(v,{quests:true}).actions.some(a=>a.kind==='quest-start'),'仍需有效积分时沿用积分优先');
  s.season.points=4500;v.env.quests[0].rewards.parts=1;
  assert.ok(run(v,{quests:true}).actions.some(a=>a.kind==='quest-start'),'未给零件虚构废料兑换价');
});
test('收益完善：满级队伍没有任何可用奖励时不派队，不计一次尝试',()=>{
  const v=campaignView();v.state.season.points=4500;
  for(const p of v.state.residents){p.xp=7203;p.hp=394;}
  v.env.quests[0].rewards={scrap:0,parts:0,itemTier:null,seasonPoints:20};
  assert.equal(run(v,{quests:true}).actions.some(a=>a.kind==='quest-start'),false);
  v.env.quests[0].rewards.itemTier=0;
  assert.equal(run(v,{quests:true}).actions.some(a=>a.kind==='quest-start'),true,'0档装备也是奖励');
});
test('收益完善：失败可能提前结束，不因全程成本减期望奖励为负而拒绝成功时有净废料的任务',()=>{
  const v=campaignView();v.state.season.points=4500;
  v.state.residents[4].roomId=5;v.state.residents[5].roomId=5;
  const q=v.env.quests[0],loss=api.model(v).production.scrap*q.stages*q.stageMinutes/60;
  q.rewards={scrap:Math.ceil(loss)+1,parts:0,itemTier:null,seasonPoints:0};
  const p=run(v,{quests:true,chance:50}).actions.find(a=>a.kind==='quest-start');
  assert.ok(p);assert.deepEqual([...p.team],[4]);
  assert.ok(p.assessment.scrapRate<0);assert.ok(p.assessment.scrapNetOnSuccess>0);
});
test('收益完善：医疗只为有效探险补双程携针，关闭探险或零汽水概率时释放自动护士',()=>{
  const v=campaignView(),s=v.state;s.resources.stimpak=4;
  s.rooms.push({id:30,type:'medbay',floor:3,col:2,width:1,level:1,builtAt:0,stored:0,upgradeAt:null,incident:null,unpowered:false});
  s.residents[4].roomId=30;
  const record={roles:[{id:5,room:30,role:'medical',at:now-1000}]};
  assert.ok(run(v,{medical:true},record).actions.some(a=>a.role==='medical-release'));
  assert.ok(!run(v,{medical:true,explore:true},record).actions.some(a=>a.role==='medical-release'));
  v.drops.tierPermille=[0,0];
  assert.ok(run(v,{medical:true,explore:true,sodaEfficiency:true},record).actions.some(a=>a.role==='medical-release'));
  assert.ok(!run(v,{medical:true},{}).actions.some(a=>a.id===5),'不撤走手动护士');
  s.resources.stimpak=2;
  assert.ok(!run(v,{medical:true},record).actions.some(a=>a.role==='medical-release'),'至少留一支能用于治疗的针');
  s.resources.stimpak=4;s.residents[5].hp=40;
  assert.ok(run(v,{medical:true},record).actions.some(a=>a.role==='medical-release'),'治疗后仍有足够库存时结束补针值班');
});
test('汽水效率收益：零掉落不新派遣或占用队员，仍可做周任务；非效率模式允许收集其他战利品',()=>{
  const v=campaignView();v.drops.tierPermille=[0,0];
  const p=run(v,{explore:true,quests:true,sodaEfficiency:true});
  assert.ok(!p.actions.some(a=>a.kind==='explore-start'));assert.ok(p.actions.some(a=>a.kind==='quest-start'));
  assert.match(p.notes.join(' '),/概率为0/);
  assert.ok(run(v,{explore:true,sodaEfficiency:false}).actions.some(a=>a.kind==='explore-start'));
  v.drops.tierPermille=[0,50];v.state.depth=10;
  assert.ok(run(v,{explore:true,tier:1,sodaEfficiency:true}).actions.some(a=>a.kind==='explore-start'&&a.targets[1]===1));
});
test('培养效率：同样短板优先三级训练室，避免先选一级房；更低短板仍优先',()=>{
  const v=campaignView();
  const room=(id,trainStat,level,col)=>({id,type:'training',trainStat,level,col,floor:3,width:1,builtAt:0,stored:0,upgradeAt:null,incident:null,unpowered:false});
  v.state.rooms.push(room(30,'end',1,2),room(31,'str',3,3));
  const plan=run(v,{training:true,trainTarget:9}),first=plan.actions.find(a=>a.role==='training');
  assert.equal(first.room,31);assert.equal(first.stat,'str');
  v.state.rooms.reverse();assert.equal(run(v,{training:true,trainTarget:9}).actions.find(a=>a.role==='training').room,31);
  for(const p of v.state.residents){p.stats.end=7;p.hp=Math.min(p.hp,138);}
  assert.equal(run(v,{training:true,trainTarget:9}).actions.find(a=>a.role==='training').room,30,'先补更低短板，不盲目追房间等级');
});
test('汽水效率：资格时长随网页变化，包含一半返程；旧自定义时长与原行程不覆盖',()=>{
  const v=campaignView(),c=cfg({explore:true,hours:12,sodaEfficiency:true});
  assert.equal(api.efficiency(api.model(v),c).hours,6);assert.equal(api.efficiency(api.model(v),c).cycleHours,9);
  assert.equal(api.efficiency(api.model(v),{...c,sodaEfficiency:false}).hours,12);
  v.drops.minMinutes=450;assert.equal(api.efficiency(api.model(v),c).hours,7.5);
  v.drops.minMinutes=1500;assert.equal(api.efficiency(api.model(v),c),null);
  v.drops.minMinutes=360;const p=v.state.residents[3];p.away={kind:'explore'};
  v.state.explorers=[{id:11,residentId:4,tier:0,abyss:false,startedAt:now-7*3600000,recalledAt:null,returnAt:null}];
  assert.ok(!api.plan(api.model(v),c,{trips:[{id:11,resident:4,hours:12,at:now-7*3600000}]},14).actions.some(a=>a.kind==='explore-recall'));
});
const adoptionScene=()=>{
  const v=campaignView();v.drops.minMinutes=120;
  v.state.residents[4].away={kind:'explore'};
  const e={id:194,residentId:5,tier:0,abyss:false,startedAt:now-3*3600000,recalledAt:null,returnAt:null};
  v.state.explorers=[e];return {v,e,c:cfg({explore:true,sodaEfficiency:true,hours:6})};
};
test('v136废土委托：不按普通探险接管或提前召回长途勘查',()=>{
  const {v,e,c}=adoptionScene();e.commission='survey';
  const model=api.model(v);
  assert.equal(api.adopt(model,e,c),null);
  const record={trips:[{id:e.id,resident:e.residentId,hours:2,at:e.startedAt,startedAt:e.startedAt,vaultNo:v.vaultNo}]};
  const plan=api.plan(model,c,record,14);
  assert.equal(plan.actions.some(action=>action.kind==='explore-recall'&&action.targets[0]===e.id),false);
  assert.equal(plan.trips.find(trip=>trip.id===e.id).managed,false);
});
test('接管时长：新派遣和接管共同使用网页两小时资格，固定模式也共用规则',()=>{
  const {v,e,c}=adoptionScene(),m=api.model(v);
  for(const sodaEfficiency of [true,false]){
    const flags={...c,sodaEfficiency},trip=api.adopt(m,e,flags);
    assert.equal(trip.hours,api.efficiency(m,flags).hours);assert.equal(trip.hours,sodaEfficiency?2:6);
    const fresh=campaignView();fresh.drops.minMinutes=120;
    assert.equal(api.plan(api.model(fresh),flags,{},14).actions.find(a=>a.kind==='explore-start')?.hours,trip.hours);
    assert.equal(trip.startedAt,e.startedAt);assert.equal(trip.durationPolicy,1);
  }
});
test('接管时长：旧六小时修成两小时后立即到期，保留出发和接管时点且不重复迁移',()=>{
  const {v,e,c}=adoptionScene(),m=api.model(v),old={id:e.id,resident:e.residentId,hours:6,at:e.startedAt+60000,
    startedAt:e.startedAt,vaultNo:v.vaultNo,source:'existing-state'},before=JSON.stringify(old);
  const trip=api.adopt(m,e,c,old);
  assert.equal(trip.hours,2);assert.equal(trip.startedAt,old.startedAt);assert.equal(trip.at,old.at);
  assert.equal(JSON.stringify(old),before);assert.equal(api.adopt(m,e,c,trip),null);
  const plan=api.plan(m,c,{trips:[trip]},14);
  assert.ok(plan.actions.some(a=>a.kind==='explore-recall'&&a.targets[0]===194));
  assert.equal(plan.trips[0].recallAt,e.startedAt+2*3600000);
  assert.equal(api.record({roles:[],trips:[trip],attempts:[],heals:[],trainingRest:[]}),true);
  v.serverTime+=3600000;v.drops.minMinutes=360;
  assert.equal(api.adopt(api.model(v),e,c,trip),null);
  assert.equal(api.adopt(m,e,c,{...old,hours:1}).hours,1,'迁移不得延长旧期限');
});
test('接管时长：有原计划、已返程、深渊、身份不符和不可读规则均不改写',()=>{
  for(const change of ['original','returning','abyss','vault','startedAt','resident','invalid-rules','unknown-policy']){
    const {v,e,c}=adoptionScene(),old={id:e.id,resident:e.residentId,hours:6,at:e.startedAt+60000,
      startedAt:e.startedAt,vaultNo:v.vaultNo,source:'existing-state'};
    if(change==='original')delete old.source;
    if(change==='returning'){e.recalledAt=now-1000;e.returnAt=now+3600000;}
    if(change==='abyss')e.abyss=true;
    if(change==='vault')old.vaultNo++;
    if(change==='startedAt')old.startedAt++;
    if(change==='resident')old.resident++;
    if(change==='invalid-rules')v.drops.enabled=false;
    if(change==='unknown-policy')old.durationPolicy=2;
    const before=JSON.stringify([v,old]);assert.equal(api.adopt(api.model(v),e,c,old),null,change);
    assert.equal(JSON.stringify([v,old]),before);
  }
});
test('普通探险：默认及旧配置0均跟随最高解锁区域；概率并列或封顶不会降档，非零自定义上限仍有效',()=>{
  const v=campaignView();v.state.depth=30;v.drops.tierPermille=[50,80,60,80];
  const m=api.model(v),before=JSON.stringify(v);
  assert.equal(api.efficiency(m,cfg({sodaEfficiency:true,tier:3})).tier,3);
  assert.equal(api.efficiency(m,cfg({sodaEfficiency:true,tier:0})).tier,3);
  assert.equal(api.efficiency(m,cfg({sodaEfficiency:true,tier:2})).tier,2);
  assert.equal(api.efficiency(m,cfg({sodaEfficiency:false,tier:3})).tier,3);
  assert.equal(JSON.stringify(v),before);
  v.state.depth=40;const deep=api.efficiency(api.model(v),cfg({sodaEfficiency:true}));assert.equal(deep.tier,4);assert.equal(deep.probability,.08);
  v.state.depth=7;assert.equal(api.efficiency(api.model(v),cfg({sodaEfficiency:true,tier:3})).tier,0);
});
test('汽水效率：给定相同存活与掉落假设，资格时长方案在可行时长内汽水/占用小时最大',()=>{
  for(const minutes of [30,180,360,450,720,1440]){
    const v=campaignView();v.drops.minMinutes=minutes;
    const result=api.efficiency(api.model(v),cfg({sodaEfficiency:true,hours:24}));
    for(let duration=minutes;duration<=1440;duration+=30)
      assert.ok(result.probability/result.cycleHours>=result.probability/(duration/60*1.5)-1e-12);
  }
});
test('综合发展：全部开关默认关闭，无人员预留和原生操作',()=>{
  const v=campaignView(),before=JSON.stringify(v),plan=run(v);assert.equal(plan.enabled,false);assert.equal(plan.actions.length,0);assert.equal(plan.reserved.length,0);assert.equal(JSON.stringify(v),before);
});
test('综合发展：公开战力和三关成功率，服装封顶且幸运不改变战力',()=>{
  const v=campaignView(),p=v.state.residents[3];assert.equal(api.combat(v.state,p),40);
  assert.ok(Math.abs(api.chance(72,{difficulty:1,stages:3})-.69676)<.002);
  p.stats.lck=1;assert.equal(api.combat(v.state,p),40);
  v.state.items=[{id:1,slot:'weapon',damage:[3,7]},{id:2,slot:'outfit',bonus:{end:20}}];p.weaponId=1;p.outfitId=2;
  assert.equal(api.combat(v.state,p),59);v.state.items[0].damage=[3];assert.equal(api.combat(v.state,p),null);
});
test('综合发展：汽水探险先留人，周任务不占同一人，整组不抽空供应且不改状态',()=>{
  const v=campaignView(),before=JSON.stringify(v),p=run(v,{explore:true,quests:true});
  const e=p.actions.find(a=>a.kind==='explore-start'),q=p.actions.find(a=>a.kind==='quest-start');assert.ok(e);assert.ok(q);
  assert.ok(!q.team.includes(e.id));assert.deepEqual([...e.targets.slice(1)],[0,2]);assert.equal(q.team.length,2);
  assert.ok(!p.reserved.some(id=>id<=3));assert.equal(new Set(p.reserved).size,p.reserved.length);assert.equal(JSON.stringify(v),before);
});
test('综合发展：取同战力时优先低离岗损失，缺供应/缺针/掉落关闭均不新派遣',()=>{
  const v=campaignView(),p=run(v,{explore:true});assert.equal(p.choice.id,5);
  for(const modify of [v=>v.state.resources.stimpak=3,v=>v.drops.enabled=false,v=>v.state.rooms.find(r=>r.type==='diner').unpowered=true]){
    const v=campaignView();modify(v);assert.equal(run(v,{explore:true}).actions.some(a=>a.kind==='explore-start'),false);
  }
});
test('综合发展：正在恋爱的居民、儿童与伤员不出发，不挪手动特殊岗位',()=>{
  const v=campaignView();v.state.residents[3].romance={partnerId:5};v.state.residents[4].romance={partnerId:4};v.state.residents[5].hp=100;
  assert.equal(run(v,{explore:true}).actions.some(a=>a.kind==='explore-start'),false);
  v.state.residents[5].hp=142;v.state.residents[5].adultAt=now+1;assert.equal(run(v,{explore:true}).choice,null);
});
test('综合发展：只召回有原出发记录的普通探险，伤势优先于计划时长',()=>{
  const v=campaignView(),p=v.state.residents[3];p.away={kind:'explore'};p.hp=50;
  v.state.explorers=[{id:11,residentId:p.id,tier:0,abyss:false,startedAt:now-3600000,recalledAt:null,returnAt:null}];
  assert.equal(run(v,{explore:true}).actions.some(a=>a.kind==='explore-recall'),false);
  assert.equal(run(v,{explore:true},{trips:[{id:11,resident:4,hours:6,at:now-3600000}]}).choice.kind,'explore-recall');
  v.state.explorers[0].abyss=true;assert.equal(run(v,{explore:true},{trips:[{id:11,resident:4,hours:6,at:now-3600000}]}).actions.some(a=>a.kind==='explore-recall'),false);
});
test('周任务补选：多人争用同一把闲置武器时，纳入自带武器的居民再核对成功率',()=>{
  const v=campaignView(),s=v.state;
  for(let id=7;id<=23;id++)s.residents.push({...structuredClone(s.residents[4]),id,name:'候选'+id,roomId:id>20?id-20:null});
  for(const r of s.rooms.slice(0,3))Object.assign(r,{width:2,floor:r.id+2});
  for(const id of [19,20]){
    const p=s.residents[id-1];p.weaponId=100+id;p.stats.agi--;
    s.items.push({id:p.weaponId,slot:'weapon',tier:1,name:'自带'+id,damage:[35,35]});
  }
  s.items.push({id:101,slot:'weapon',tier:1,name:'闲置',damage:[40,40]});
  Object.assign(v.env.quests[0],{difficulty:4,stages:4});
  const plan=api.plan({...api.model(v),worldPreview:true},cfg({worldExploreOnly:true,quests:true,combatGear:true,chance:70}),{},20);
  const q=plan.actions.find(a=>a.kind==='quest-start');
  assert.ok(q?.team.includes(19)||q?.team.includes(20),JSON.stringify(plan.questCheck));
  assert.equal(q.team.filter(id=>[19,20].includes(id)).length,1,'主力不能同时离岗');
  assert.ok(plan.questCheck.guard>0);
  assert.ok(q.assessment.chance>=.7);
  assert.equal(plan.actions.filter(a=>a.kind==='equip'&&a.item===101).length,1);
  assert.ok(plan.actions.every(a=>!a.fromOwner));
});
test('周任务上限：最强实际队伍达到理论上限仍不达标时，不反复枚举弱队',()=>{
  const v=campaignView();
  Object.assign(v.env.quests[0],{difficulty:1000,stages:40});
  const search=worldExploreOnly=>run(v,{worldExploreOnly,quests:true,chance:70}).questCheck;
  const full=search(false),quick=search(true);
  assert.ok(full.teams>1);
  assert.equal(quick.bestChance,full.bestChance);assert.equal(quick.teams,1);
  assert.equal(quick.eligible,0);assert.equal(quick.pruned,full.teams-1);
  const {current,required}=quick.combatGap;
  const chance=combat=>Array.from({length:40},(_,i)=>combat/(combat+44*1000/1004*(1+.05*i))).reduce((a,b)=>a*b,1);
  assert.equal(chance(current),quick.bestChance);
  assert.ok(chance(required)>=.7&&chance(required-1)<.7);
  assert.match(quick.reason,/战力还差/);
});
test('夜间周任务：封顶、冷却、已完成和成功率分别记录，不为凑队降低门槛',()=>{
  const v=campaignView(),record={attempts:[{operation:'wait',week:v.env.week,quest:'w1',at:now-10}]};
  const runQuest=changes=>run(v,{quests:true,...changes},record);
  assert.equal(runQuest().questCheck.capped,1);
  const cooling=runQuest({attempts:2});assert.equal(cooling.questCheck.cooling,1);
  assert.equal(cooling.questCheck.retryAt,now-10+21600000);assert.ok(cooling.events.includes(21600000-10));
  record.attempts=[];v.env.quests[0].difficulty=1000;v.env.quests[0].stages=40;
  const hard=runQuest({chance:99});assert.ok(hard.questCheck.belowChance>0);assert.equal(hard.questCheck.eligible,0);
  assert.ok(hard.questCheck.shortlisted<=20);assert.match(hard.questCheck.reason,/成功率不足/);
  assert.equal(hard.actions.some(a=>a.kind==='quest-start'),false);
  v.state.weekly.completed=['w1'];assert.equal(runQuest().questCheck.completed,1);
});
test('综合发展：周任务每周次数及六小时间隔跨刷新约束，新周恢复',()=>{
  const v=campaignView(),record={attempts:[{operation:'abc',week:v.env.week,quest:'w1',at:now-21600001}]};
  assert.equal(run(v,{quests:true},record).actions.length,0);assert.ok(run(v,{quests:true,attempts:2},record).choice);
  record.attempts[0].at=now-100;assert.equal(run(v,{quests:true,attempts:2},record).actions.length,0);
  v.env.week='2026-W46';assert.ok(run(v,{quests:true},record).choice);
});
test('综合发展：训练短板增长后轮换；低进度不超时退出，最近练过的人排在其他候选之后',()=>{
  const v=campaignView(),p=v.state.residents[4];p.stats.end=3;p.hp=120;
  v.state.rooms.push({id:30,type:'training',trainStat:'end',floor:3,col:2,width:1,level:1,builtAt:0,stored:0,upgradeAt:null,incident:null,unpowered:false});
  let plan=run(v,{training:true,trainTarget:9});assert.equal(plan.choice.kind,'assign');assert.equal(plan.choice.room,30);
  const person=v.state.residents.find(r=>r.id===plan.choice.id);person.roomId=30;
  const record={roles:[{id:person.id,room:30,role:'training',stat:'end',base:person.stats.end,at:now-3600000}]};
  plan=run(v,{training:true,trainTarget:9},record);assert.ok(!plan.actions.some(a=>a.id===person.id));assert.ok(plan.reserved.includes(person.id));
  record.roles[0].at=now-10800000;person.training=.5;assert.ok(!run(v,{training:true,trainTarget:9},record).actions.some(a=>a.id===person.id));
  person.training=0;assert.ok(!run(v,{training:true,trainTarget:9},record).actions.some(a=>a.id===person.id));person.training=.5;
  person.stats.end++;plan=run(v,{training:true,trainTarget:9},record);assert.equal(plan.choice.role,'training-release');
  person.roomId=null;record.trainingRest=[{id:person.id,at:now}];record.roles=[];assert.notEqual(run(v,{training:true,trainTarget:9},record).choice?.id,person.id);
  for(const other of v.state.residents)if(other.id!==person.id)other.stats.end=other.stats.str=other.stats.agi=10;
  assert.equal(run(v,{training:true,trainTarget:10},record).choice?.id,person.id,'没有其他培养候选时不必等六小时');
});
test('综合发展：医疗保留线和用针间隔，电台尊重目标与15人防御',()=>{
  const v=campaignView();v.state.residents[4].hp=30;
  const plan=run(v,{medical:true});assert.equal(plan.choice.kind,'stimpak');
  assert.notEqual(run(v,{medical:true},{heals:[{id:5,at:now}]}).choice?.kind,'stimpak');
  v.state.resources.stimpak=2;assert.notEqual(run(v,{medical:true}).choice?.kind,'stimpak');
  v.state.rooms.find(r=>r.type==='scrap').width=2;v.state.residents.slice(4).forEach(p=>p.roomId=4);
  const radio=run(v,{radio:true});assert.ok(radio.projects.some(p=>p.type==='radio'));
  assert.equal(api.plan(api.model(v),cfg({radio:true}),{},6).projects.some(p=>p.type==='radio'),false);
});
test('综合发展：预留人手驱动医疗/训练建设，下挖为探险位不要求房间填满',()=>{
  const v=campaignView();v.state.resources.stimpak=3;
  let campaign=run(v,{medical:true,explore:true}),plan=api.development(api.model(v),14,campaign);
  assert.ok(campaign.projects.some(p=>p.type==='medbay'));assert.equal(plan.next.project.type,'medbay');
  v.state.resources.stimpak=9;campaign=run(v,{explore:true});plan=api.development(api.model(v),14,campaign);
  assert.ok(campaign.projects.some(p=>p.milestone===8));assert.ok(plan.candidates.some(c=>c.kind==='dig'&&c.floor===8));
  const reserved=new Set(campaign.reserved);assert.ok(campaign.projects.filter(p=>p.person).every(p=>!reserved.has(p.person)));
});
test('出征武器交接：生产者持有的好武器优先交给实际探险者，岗位不变且确认后不反复倒手',()=>{
  const v=campaignView();v.state.items=[{id:1,slot:'weapon',damage:[4,8]},{id:2,slot:'weapon',damage:[99,99]}];v.state.residents[0].weaponId=2;
  const before=JSON.stringify(v),plan=run(v,{explore:true,combatGear:true}),a=plan.choice;
  assert.equal(a.kind,'equip');assert.equal(a.slot,'weapon');assert.equal(a.item,2);assert.equal(a.fromOwner,1);
  assert.equal(JSON.stringify(v),before);assert.ok(plan.actions.some(c=>c.kind==='explore-start'&&c.id===a.id));
  v.state.residents[0].weaponId=null;v.state.residents.find(p=>p.id===a.id).weaponId=2;
  const next=run(v,{explore:true,combatGear:true});assert.equal(next.choice.kind,'explore-start');assert.equal(next.choice.id,a.id);
  assert.equal(v.state.residents[0].roomId,1);
});
test('出征武器交接：最强武器影响留守时比较次强武器，原持有者战力必须扣除',()=>{
  const v=guardedView(),s=v.state;s.residents[4].weaponId=null;
  s.items=[{id:10,slot:'weapon',damage:[30,30]},{id:11,slot:'weapon',damage:[5,5]}];
  s.residents[0].weaponId=10;s.residents[1].weaponId=11;
  const team=[s.residents[4]],flags=cfg({defense:true}),m=api.model(v);
  const strong=api.guard(m,flags,[5],[{id:5,slot:'weapon',item:10}],{});
  assert.equal(strong.totalPower,118);assert.equal(strong.power,50);assert.equal(strong.allowed,false);
  const plan=api.departure(m,team,true,[],new Map(),{},[],p=>api.guard(m,flags,[5],p.changes,{}).allowed);
  assert.equal(plan.changes[0].item,11);assert.equal(plan.changes[0].fromOwner,2);
  assert.equal(api.guard(m,flags,[5],plan.changes,{}).power,100);
  assert.ok(api.transfer(m,plan.changes[0],cfg({combatGear:true,defense:true}),{}));
});
test('出征武器交接边界：外出、事件、重复归属、先前出征预留、未知原单及关闭装备均不转交',()=>{
  for(const kind of ['away','incident','duplicate','reserved','pending','off','manual','dead','child']){
    const v=campaignView(),s=v.state;s.items=[{id:10,slot:'weapon',damage:[11,18]}];s.residents[0].weaponId=10;
    const record={},departing=[];
    if(kind==='away')s.residents[0].away={kind:'explore',id:1};
    if(kind==='incident')s.rooms[0].incident={kind:'leak'};
    if(kind==='duplicate')s.residents[1].weaponId=10;
    if(kind==='reserved')departing.push(1);
    if(kind==='pending')record.pending={kind:'equip'};
    if(kind==='manual')record.defenseManual=[1];
    if(kind==='dead')s.residents[0].deadAt=v.serverTime-1;
    if(kind==='child')s.residents[0].adultAt=v.serverTime+3600000;
    const plan=api.departure(api.model(v),[s.residents[4]],kind!=='off',[],new Map(),record,departing,()=>true);
    assert.equal(plan.changes.length,0,kind);
  }
});
test('出征武器交接：闲置最强枪也须通过留守检查，不能挡住更弱但安全的枪',()=>{
  const v=guardedView(),s=v.state;s.residents[4].weaponId=null;s.items=[{id:10,slot:'weapon',damage:[99,99]},{id:11,slot:'weapon',damage:[1,3]}];
  const team=[s.residents[4]],m=api.model(v),flags=cfg({defense:true});
  const result=api.departure(m,team,true,[],new Map(),{},[],p=>api.guard(m,flags,[5],p.changes,{}).allowed);
  assert.equal(result.changes[0].item,11);assert.ok(api.guard(m,flags,[5],result.changes,{}).allowed);
});
test('出征武器交接：同轮前一队已带走的现持武器不得被下一队缓存借用',()=>{
  const v=campaignView(),s=v.state;s.residents[4].weaponId=10;s.items=[{id:10,slot:'weapon',damage:[11,18]}];
  const plan=run(v,{explore:true,quests:true,combatGear:true,chance:75});
  assert.ok(plan.actions.some(a=>a.kind==='explore-start'&&a.id===5));
  assert.ok(!plan.actions.some(a=>a.kind==='equip'&&a.item===10));
});
test('出征武器交接回执：必须确认唯一新归属，重复占用及错误原请求不算成功',()=>{
  const v=campaignView(),s=v.state;s.items=[{id:10,slot:'weapon',damage:[11,18]}];s.residents[0].weaponId=10;
  const choice=run(v,{explore:true,combatGear:true}).choice;
  const p={id:'transfer',kind:'equip',targets:choice.targets,vaultNo:77,campaignKey:'native-key',
    before:{serverTime:now,campaign:{choice,ids:[],hp:142}}};
  assert.ok(api.valid(p));assert.ok(!api.valid({...p,before:{...p.before,campaign:{...p.before.campaign,choice:{...choice,departureTeam:[1,choice.id]}}}}));
  const request={idempotencyKey:'native-key',action:api.action('equip',choice.targets)};
  const receiver=s.residents.find(p=>p.id===choice.id);receiver.weaponId=10;
  assert.equal(api.proof(p,200,request,{view:v}),null,'原持有者未卸下不能确认交接');
  s.residents[0].weaponId=null;
  const proof=api.proof(p,200,request,{view:v});assert.ok(proof);p.result={campaignProof:proof};
  assert.ok(api.confirmed(p,api.model(v)));s.residents[0].weaponId=10;assert.equal(api.confirmed(p,api.model(v)),false);
  assert.equal(api.proof(p,200,{...request,idempotencyKey:'different-key'},{view:v}),null);
});
test('出征武器交接：三人队每枪仅用一次，归来武器可交下一队，出发后不可挪用',()=>{
  const v=campaignView(),s=v.state;
  s.items=[{id:10,slot:'weapon',damage:[11,18]},{id:11,slot:'weapon',damage:[8,10]}];
  s.residents[0].weaponId=10;s.residents[1].weaponId=11;
  const team=s.residents.slice(3),before=JSON.stringify(v);
  const plan=api.departure(api.model(v),team,true,[],new Map(),{},[],()=>true);
  assert.equal(plan.changes.length,2);assert.equal(new Set(plan.changes.map(c=>c.item)).size,2);assert.equal(JSON.stringify(v),before);
  for(const c of plan.changes){s.residents.find(p=>p.id===c.fromOwner).weaponId=null;s.residents.find(p=>p.id===c.id).weaponId=c.item;}
  for(const p of team)p.away={kind:'quest',id:99};
  assert.equal(api.departure(api.model(v),[s.residents[0]],true,[],new Map(),{},[],()=>true).changes.length,0);
  for(const p of team)p.away=null;
  const next=api.departure(api.model(v),[s.residents[0]],true,[],new Map(),{},[],()=>true);
  assert.equal(next.changes[0].item,10);assert.ok(team.some(p=>p.id===next.changes[0].fromOwner));
});

test('规则纠正：先计入闲置装备再判断任务门槛，关闭装备仍按当前战力',()=>{
  const v=campaignView();v.state.items=[{id:1,slot:'weapon',damage:[10,15]}];
  assert.ok(api.chance(120,v.env.quests[0])<.82);assert.ok(api.chance(145,v.env.quests[0])>.82);
  assert.equal(run(v,{quests:true,chance:82}).choice,null);
  const p=run(v,{quests:true,combatGear:true,chance:82});
  assert.equal(p.choice?.kind,'equip');assert.ok(p.actions.some(a=>a.kind==='quest-start'));
  assert.equal(p.actions.filter(a=>a.kind==='equip').length,1);
  assert.equal(run(v,{quests:true,combatGear:true,chance:85}).choice,null,'一件武器不能同时算给三个队员');
});

test('规则纠正：服装封顶按整个队伍分配，现有装备与先前预留装备均不能挪用',()=>{
  const v=campaignView(),team=v.state.residents.slice(4);team[0].stats.str=10;team[1].stats.str=1;
  v.state.items=[{id:1,slot:'outfit',bonus:{str:10}},{id:2,slot:'outfit',bonus:{end:5}},
    {id:3,slot:'weapon',damage:[50,50]},{id:4,slot:'weapon',damage:[20,20]}];
  v.state.residents[0].weaponId=3;
  const before=JSON.stringify(v),p=api.loadout(v.state,team,true,[4]);
  assert.equal(p.combat,api.combat(v.state,team[0])+api.combat(v.state,team[1])+15);
  assert.deepEqual([...p.changes].map(c=>[c.id,c.item]).sort(),[[5,2],[6,1]]);
  assert.equal(JSON.stringify(v),before);
});

test('规则纠正：同轮探险与任务不能重复使用同一件闲置装备的增益',()=>{
  const v=campaignView();v.state.items=[{id:1,slot:'weapon',damage:[10,15]}];
  const p=run(v,{explore:true,quests:true,combatGear:true,chance:75});
  assert.equal(p.actions.filter(a=>a.kind==='equip').length,1);
  assert.ok(p.actions.some(a=>a.kind==='explore-start'));assert.ok(!p.actions.some(a=>a.kind==='quest-start'));
});

test('规则纠正：三人争用服装的结果与小库存穷举一致，封顶、保留装备和库存顺序不改变最佳战力',()=>{
  const v=campaignView(),team=v.state.residents.slice(3);team[0].stats.str=10;team[1].stats.end=1;team[2].stats.agi=3;
  v.state.items=[{id:1,slot:'outfit',bonus:{str:10}},{id:2,slot:'outfit',bonus:{end:10}},
    {id:3,slot:'outfit',bonus:{agi:10}},{id:4,slot:'outfit',bonus:{str:5,end:5,agi:5}}];
  for(const blocked of [[],[4]]){
    let best=0;
    const ids=[null,...v.state.items.filter(i=>!blocked.includes(i.id)).map(i=>i.id)];
    for(const a of ids)for(const b of ids)for(const c of ids){
      const assigned=[a,b,c],used=assigned.filter(id=>id!==null);if(new Set(used).size!==used.length)continue;
      best=Math.max(best,team.reduce((n,p,i)=>n+api.combat(v.state,{...p,outfitId:assigned[i]}),0));
    }
    assert.equal(api.loadout(v.state,team,true,blocked).combat,best);
    v.state.items.reverse();assert.equal(api.loadout(v.state,team,true,blocked).combat,best);
  }
});

test('家庭外出承诺：待产父母、未确认父母的待产房间与正在恋爱的另一对均保护',()=>{
  const v=campaignView();v.state.births=[{id:1,roomId:5,parents:[5,6],dueAt:now+3600000}];
  for(const p of v.state.residents.filter(p=>p.id>=5)){p.roomId=5;p.familyCooldownUntil=now+3600000;}
  assert.equal(run(v,{explore:true}).choice?.id,4);
  v.state.births[0].parents=undefined;assert.equal(run(v,{explore:true}).choice?.id,4);
  v.state.births[0].parents=[1,2];v.state.residents[4].romance={partnerId:6};v.state.residents[5].romance={partnerId:5};
  assert.equal(run(v,{explore:true}).choice?.id,4);
});

test('规则纠正：启用训练时派遣不能拿走全部候选，单开训练使用两人房间的实际空位',()=>{
  const v=campaignView();v.state.rooms.push({id:30,type:'training',trainStat:'end',floor:3,col:2,width:1,level:1,builtAt:0,stored:0,upgradeAt:null,incident:null,unpowered:false});
  const p=run(v,{training:true,trainTarget:9,explore:true,quests:true});
  const train=p.actions.find(a=>a.role==='training'),trip=p.actions.find(a=>a.kind==='explore-start');
  assert.ok(train);assert.ok(trip);assert.notEqual(train.id,trip.id);
  assert.ok(!p.actions.some(a=>a.team?.includes(train.id)));
  const only=run(v,{training:true,trainTarget:9});assert.equal(only.actions.filter(a=>a.role==='training').length,2);
});
test('指定款：原请求、回执、再回读逐一核对款式，保留旧价随机在途订单',()=>{
  const v=campaignView(),room={...v.state.rooms[0],id:90,type:'tailor',level:3,floor:3,col:2,craft:{tier:6,doneAt:now+60000}};
  v.state.rooms.push(room);
  const make=(targets=[90,6,'int'],cost={scrap:5880,parts:38},type='tailor')=>{
    const choice={kind:'craft',id:90,type,targets,cost,surplusGear:true};
    return {kind:'craft',id:'operation',campaignKey:'native-key',vaultNo:77,targets,before:{serverTime:now,campaign:{choice,ids:[],hp:0}}};
  };
  const p=make(),request={idempotencyKey:p.campaignKey,action:api.action('craft',p.targets)};
  assert.deepEqual({...request.action},{type:'craft',roomId:90,tier:6,outfitStat:'int'});
  assert.equal(api.valid(p),true);
  for(const bad of [make([90,6,'bad']),make([90,5,'int']),make(undefined,{scrap:5880,parts:37}),
    make(undefined,{scrap:3920,parts:24}),make(undefined,undefined,'armory'),make([90,6])])assert.equal(api.valid(bad),false);
  for(const action of [api.action('craft',[90,6]),{...request.action,outfitStat:'cha'},{...request.action,other:1}]){
    assert.equal(api.proof(p,200,{...request,action},{view:v}),null);
  }
  assert.equal(api.confirmed(p,api.model(v)),false);
  const proof=api.proof(p,200,request,{view:v});
  assert.deepEqual({...proof.outfit},{stat:'int',vault:77,room:90,doneAt:now+60000});
  p.result={campaignProof:proof};
  assert.equal(api.confirmed(p,api.model(v)),true);
  room.craft.outfitStat='cha';
  assert.equal(api.proof(p,200,request,{view:v}),null);
  assert.equal(api.confirmed(p,api.model(v)),false);
  room.craft.outfitStat='int';
  assert.equal(api.confirmed(p,api.model(v)),true);
  const old=make([90,6],{scrap:3920,parts:24});
  delete room.craft.outfitStat;
  assert.equal(api.valid(old),true);
  const oldAction=api.action('craft',old.targets);
  assert.deepEqual({...oldAction},{type:'craft',roomId:90,tier:6});
  assert.ok(api.proof(old,200,{...request,action:oldAction},{view:v}));
  room.craft=null;v.serverTime=now+70000;
  assert.equal(api.confirmed(p,api.model(v)),true);
});
test('综合发展：新出发需要原请求回执，错误账号、键、目标和过早状态不确认',()=>{
  const v=campaignView(),choice=run(v,{explore:true}).choice;
  const p={id:'operation',kind:choice.kind,targets:choice.targets,vaultNo:77,campaignKey:'native-key',before:{serverTime:now,campaign:{choice,ids:[],hp:142}}};
  const action=api.action(p.kind,p.targets),request={idempotencyKey:'native-key',action};
  v.state.explorers=[{id:99,residentId:choice.id,tier:0,abyss:false,startedAt:now,stimpaks:2}];v.state.residents.find(r=>r.id===choice.id).away={kind:'explore'};
  assert.equal(api.confirmed(p,api.model(v)),false);assert.equal(api.valid(p),true);
  const proof=api.proof(p,200,request,{view:v});assert.ok(proof);p.result={campaignProof:proof};assert.equal(api.confirmed(p,api.model(v)),true);
  assert.equal(api.proof(p,200,{...request,idempotencyKey:'wrong-key'},{view:v}),null);
  assert.equal(api.proof(p,200,{...request,action:{...action,abyss:true}},{view:v}),null);
  assert.equal(api.proof(p,503,request,{view:v}),null);
  v.serverTime--;assert.equal(api.confirmed(p,api.model(v)),false);v.serverTime++;v.vaultNo=78;assert.equal(api.confirmed(p,api.model(v)),false);
});
test('综合发展：周任务按同一人员集合绑定，原生勾选顺序不同可通过，重复队员或换人拒绝',()=>{
  const expected={type:'quest_start',questId:'w1',team:[6,4]};
  assert.equal(api.matches({...expected,team:[4,6]},expected),true);
  for(const team of [[4,4],[4,5],[4],[4,6,7],['4',6]])assert.equal(api.matches({...expected,team},expected),false);
});
test('综合发展：未知周任务领取不凭列表消失确认，有回执后不要求队员永远闲置',()=>{
  const v=campaignView(),choice={kind:'quest-claim',targets:[22],team:[4,5]},p={id:'claim',kind:choice.kind,targets:choice.targets,vaultNo:77,campaignKey:'native-key',
    before:{serverTime:now,campaign:{choice,ids:[],hp:0}}};
  assert.equal(api.confirmed(p,api.model(v)),false);
  const request={idempotencyKey:'native-key',action:api.action(p.kind,p.targets)},proof=api.proof(p,200,request,{view:v});assert.ok(proof);
  p.result={campaignProof:proof};v.state.residents[3].away={kind:'quest'};assert.equal(api.confirmed(p,api.model(v)),true);
  assert.equal(api.proof(p,200,request,{view:v}),null);
});
test('小队认领：原回执须能逐人证明释放，损坏或互相矛盾的名单不能记账',()=>{
  const view=campaignView(),choice={kind:'quest-claim',targets:[91],team:[5,6]},pending={id:'claim-91',kind:choice.kind,targets:choice.targets,
    vaultNo:view.vaultNo,campaignKey:'original-claim',before:{serverTime:now,campaign:{choice,ids:[],hp:0}}};
  const request={idempotencyKey:pending.campaignKey,action:api.action(pending.kind,pending.targets)};
  const receipt=value=>({view:value,result:{message:'小队归来：30 废料'}});
  const proof=api.proof(pending,200,request,receipt(view));assert.ok(proof);
  const independent=structuredClone(view);independent.state.quests.push({id:92,team:[1]});independent.state.residents[0].away={kind:'quest'};
  independent.state.explorers.push({id:10,residentId:2});independent.state.residents[1].away={kind:'explore'};
  assert.equal(api.income(pending,200,request,receipt(independent))['避难所废料'],30);
  for(const mutate of [s=>s.residents.push({...s.residents[4],away:{kind:'quest'}}),s=>s.quests.push({id:92,team:[5]}),
    s=>s.explorers.push({id:10,residentId:6}),s=>s.quests.push(null),s=>s.quests.push({id:92,team:[1]},{id:92,team:[2]}),
    s=>s.quests.push({id:92}),s=>{delete s.explorers;},s=>s.residents.splice(4,1)]){
    const next=structuredClone(view);mutate(next.state);
    assert.equal(api.proof(pending,200,request,receipt(next)),null);
    assert.equal(api.income(pending,200,request,receipt(next)),null);
  }
  for(const team of [[],[5,5],[5,'6'],[1,2,3,4]]){
    const bad=structuredClone(pending);bad.before.campaign.choice.team=team;
    assert.equal(api.valid(bad),false);assert.equal(api.proof(bad,200,request,receipt(view)),null);
  }
  pending.result={campaignProof:proof};view.state.quests=[null];assert.equal(api.confirmed(pending,api.model(view)),false);
  view.state.quests=[{id:92,team:[5]}];view.state.residents[4].away={kind:'quest'};assert.equal(api.confirmed(pending,api.model(view)),true);
});
test('小队认领：人工收入观察只接受领取前真实且唯一的队员归属',()=>{
  const view=campaignView(),request={action:{type:'quest_claim',runId:91},idempotencyKey:'manual-claim-91'};
  view.state.quests=[{id:91,team:[5,6]}];for(const member of view.state.residents.slice(4))member.away={kind:'quest'};
  assert.deepEqual(Array.from(api.manualIncome(api.model(view),request).before.campaign.choice.team),[5,6]);
  for(const mutate of [s=>{delete s.quests;},s=>s.quests.unshift(null),s=>s.quests.push({id:91,team:[2]}),s=>{s.quests[0].team=[];},
    s=>{s.quests[0].team=[5,5];},s=>s.quests.push({id:92,team:[5]}),s=>s.explorers.push({id:12,residentId:5}),s=>{s.residents[4].away=null;}]){
    const next=structuredClone(view);mutate(next.state);assert.equal(api.manualIncome(api.model(next),request),null);
  }
});
test('综合发展：医疗留人先于新派遣，装备准备不能延误受伤探险召回',()=>{
  const v=campaignView();v.state.resources.stimpak=5;
  v.state.rooms.push({id:30,type:'medbay',floor:3,col:2,width:1,level:1,builtAt:0,stored:0,upgradeAt:null,incident:null,unpowered:false});
  let plan=run(v,{medical:true,explore:true});assert.equal(plan.choice.role,'medical');
  const nurse=plan.choice.id,trip=plan.actions.find(a=>a.kind==='explore-start');assert.ok(trip);assert.notEqual(trip.id,nurse);
  v.state.depth=8;v.state.residents[3].away={kind:'explore'};v.state.residents[3].hp=40;
  v.state.explorers=[{id:11,residentId:4,tier:0,abyss:false,startedAt:now-3600000,recalledAt:null,returnAt:null}];
  v.state.items=[{id:1,slot:'weapon',damage:[4,8]}];v.state.resources.stimpak=9;
  plan=run(v,{explore:true,combatGear:true},{trips:[{id:11,resident:4,hours:6,at:now-3600000}]});assert.equal(plan.choice.kind,'explore-recall');
});
test('综合发展：损坏的训练、治疗和任务记录不可被默认设置覆盖',()=>{
  const valid={roles:[],trips:[],attempts:[],heals:[],trainingRest:[]};assert.equal(api.record(valid),true);
  assert.equal(api.record({...valid,attempts:[{at:now,week:'week'}]}),false);
  assert.equal(api.record({...valid,roles:[{id:1,room:30,at:now,role:'training',stat:'unknown',base:3}]}),false);
  assert.equal(api.record({...valid,heals:[{id:1,at:-1}]}),false);
});
test('综合发展：电台招募预留新增一人口的口粮，不能只按现有人口刚好够用',()=>{
  const v=campaignView(),m=api.model(v);
  m.production.food=m.production.water=7.5; // 当前6人1.2余量够，新增1人需8.4。
  const plan=api.plan(m,cfg({radio:true}),{},14);
  assert.equal(plan.projects.some(p=>p.type==='radio'),false);
  assert.equal(plan.actions.some(a=>a.role==='radio'),false);
});

test('发展决策：相同耗时和难度优先高积分奖励，任务列表顺序不影响选择',()=>{
  const v=campaignView(),q=v.env.quests[0];v.env.quests=[{...q,id:'low'},
    {...q,id:'high',title:'高积分任务',rewards:{...q.rewards,seasonPoints:100}}];
  assert.equal(run(v,{quests:true}).choice.targets[0],'high');
  v.env.quests.reverse();assert.equal(run(v,{quests:true}).choice.targets[0],'high');
});

test('发展决策：比较成功率、已知关卡耗时和人数后的积分效率，满赛季改选装备',()=>{
  const v=campaignView(),q=v.env.quests[0];v.env.quests=[{...q,id:'slow',stageMinutes:600,rewards:{...q.rewards,seasonPoints:100}},
    {...q,id:'fast',title:'短程积分',rewards:{...q.rewards,seasonPoints:50}},
    {...q,id:'gear',title:'装备任务',rewards:{...q.rewards,seasonPoints:0,itemTier:3}}];
  assert.equal(run(v,{quests:true}).choice.targets[0],'fast');
  v.state.season.points=4500;assert.equal(run(v,{quests:true}).choice.targets[0],'gear');
  v.env.quests=[{...q,id:'unknown',rewards:undefined},v.env.quests[2]];
  assert.equal(run(v,{quests:true}).choice.targets[0],'gear','奖励缺失的任务不能假定有收益');
});

test('发展决策：积分效率显示可复算且不把满档后的溢出积分当收益，0档装备归来可领取',()=>{
  const v=campaignView();v.state.season.points=1795;
  const p=run(v,{quests:true}).choice,a=p.assessment;
  assert.equal(a.hours,3);assert.equal(a.personHours,a.hours*p.team.length);
  assert.equal(a.seasonRate,a.chance*5/a.personHours);assert.equal(a.nextSodaPoints,1800);
  assert.match(p.reason,/未计返程和疗伤/);
  const team=[5,6];for(const id of team)v.state.residents.find(p=>p.id===id).away={kind:'quest'};
  v.state.quests=[{id:99,team,status:'returning',returnAt:now-1,questId:'w1',snapshot:{...v.env.quests[0],rewards:{scrap:1,parts:0,itemTier:0}}}];
  assert.equal(run(v,{quests:true}).choice?.kind,'quest-claim');
});

test('发展决策：宿舍已满时保留电台心情值班，有空床但目标已满时释放，停电或扩容中不保留',()=>{
  const v=campaignView();v.state.rooms.find(r=>r.type==='quarters').width=1;v.state.rooms.find(r=>r.type==='quarters').level=2;
  v.state.rooms.push({id:30,type:'radio',floor:3,col:2,width:1,level:1,builtAt:0,stored:0,upgradeAt:null,incident:null,unpowered:false});
  v.state.residents[4].roomId=30;
  const record={roles:[{id:5,room:30,role:'radio',at:now-1000}]};
  let p=api.plan(api.model(v),cfg({radio:true}),record,6);
  assert.ok(!p.actions.some(a=>a.role==='radio-release'));assert.ok(p.reserved.includes(5));assert.match(p.notes.join(' '),/心情/);
  v.state.rooms.find(r=>r.type==='quarters').level=3;
  assert.ok(api.plan(api.model(v),cfg({radio:true}),record,6).actions.some(a=>a.role==='radio-release'));
  v.state.rooms.find(r=>r.type==='quarters').level=2;v.state.rooms.find(r=>r.id===30).unpowered=true;
  assert.ok(api.plan(api.model(v),cfg({radio:true}),record,6).actions.some(a=>a.role==='radio-release'));
  v.state.rooms.find(r=>r.id===30).unpowered=false;v.state.rooms.find(r=>r.type==='quarters').upgradeAt=now+3600000;
  assert.ok(api.plan(api.model(v),cfg({radio:true}),record,6).actions.some(a=>a.role==='radio-release'));
  assert.ok(!api.plan(api.model(v),cfg({radio:true}),{},6).actions.some(a=>a.id===5),'手动值班不自动撤走');
});

test('发展决策：第10层区域解锁按设置和概率规划，同时列明累计下挖成本',()=>{
  const v=campaignView();v.state.depth=9;
  let p=run(v,{explore:true,tier:1}),project=p.projects.find(p=>p.type==='elevator');
  assert.equal(project?.milestone,10);assert.equal(project?.purpose,'region');
  assert.equal(project?.totalScrap,Math.ceil(120*10**1.4));
  assert.ok(!run(v,{explore:true,tier:0}).projects.some(p=>p.purpose==='region'));
  v.drops.tierPermille[1]=10;assert.ok(!run(v,{explore:true,tier:1}).projects.some(p=>p.purpose==='region'));
});

test('发展决策：第20层下挖先核对医务室、针和留守武器，不把预留出发者算成守卫',()=>{
  const v=campaignView();v.state.depth=19;v.state.resources.scrap=12000;
  const goal={type:'elevator',priority:40,person:5,milestone:20,purpose:'region',benefit:'解锁区域2'};
  const plan=(reserved=[])=>api.development(api.model(v),14,{projects:[goal],reserved});
  const dig=()=>plan().candidates.find(c=>c.kind==='dig');
  assert.ok(dig().blocks.some(x=>x.includes('野兽')));
  v.state.rooms.push({id:30,type:'medbay',floor:3,col:2,width:1,level:1,builtAt:0,stored:0,upgradeAt:null,incident:null,unpowered:false});
  v.state.residents[5].roomId=30;v.state.items=[{id:1,slot:'weapon',damage:[2,3]}];v.state.residents[4].weaponId=1;
  assert.ok(!dig().blocks.some(x=>x.includes('野兽')));
  assert.ok(plan([5]).candidates.find(c=>c.kind==='dig').blocks.some(x=>x.includes('野兽')));
  v.state.resources.stimpak=0;assert.ok(dig().blocks.some(x=>x.includes('野兽')));
});

test('发展决策：满床电台不抽走生产者，留守时仍保留正常生产调度空间',()=>{
  const v=campaignView();const room=v.state.rooms.find(r=>r.type==='quarters');room.width=1;room.level=2;
  v.state.rooms.push({id:30,type:'radio',floor:3,col:2,width:1,level:1,builtAt:0,stored:0,upgradeAt:null,incident:null,unpowered:false});
  for(const p of v.state.residents.filter(p=>p.id>=5))p.roomId=4;
  assert.ok(!api.plan(api.model(v),cfg({radio:true}),{},6).actions.some(a=>a.role==='radio'));
  v.state.residents[4].roomId=null;
  assert.equal(api.plan(api.model(v),cfg({radio:true}),{},6).choice?.id,5);
});
