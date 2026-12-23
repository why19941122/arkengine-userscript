import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {worldEconomyView,worldTransferView,worldTransferPoolView,worldSwapView,worldSwapPoolView,worldSwapStandbyView,worldGrowthView,industryView,researchView,syncWorldLevel} from './arkengine-shelter-campaign.fixture.mjs';

const source=readFileSync(new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
const tables=['shelterResources','shelterRooms','shelterBuildRules'].map(name=>source.match(new RegExp(`const ${name}\\s*=[^;]*;`))[0]);
const functions=source.slice(source.indexOf('  function shelterWorkerRate('),source.indexOf('  function readShelter('));
const actions=source.slice(source.indexOf('  function shelterRequestAction('),source.indexOf('  function shelterSubmit('));
const api=vm.compileFunction(`'use strict';\n${tables.join('\n')}\n${functions}\n${actions}\nreturn {model:shelterModel,net:shelterNetScrap,
  policy:shelterConstructionPolicy,allow:shelterConstructionAllowance,develop:shelterWorldDevelopment,
  report:shelterWorldReport,available:shelterConstructionAvailable,trade:shelterSodaTrade,advice:shelterCaravanAdvice,
  recipe:shelterRecipe,forecast:shelterIndustryForecast,text:shelterWorldGrowthText,outlook:shelterLifeOutlook,
  demand:shelterIndustryDemand,steelPlan:worldSteelPlan,research:shelterResearchReport,alert:shelterDisasterPlan,alertText:shelterDisasterText,
  duties:shelterLifeDuties,confirmed:shelterLifeConfirmed,valid:validShelterDuties,scrapBlock:shelterScrapBlock,
  life:shelterLifePlan,works:shelterWorldWorks,moves:shelterLifeMoves,swapOptions:shelterWorldSwapOptions,
  swapConfirmed:shelterWorldSwapConfirmed,swapMatches:shelterWorldSwapMatches,swapProof:shelterWorldSwapProof,
  swapSettled:shelterWorldSwapSettled,protected:shelterLifeProtected};`,['observeShelterIncome'])();
const config={worldGrowth:true,worldStaff:false,build:false,upgrade:true,dig:false,budgetMode:'daily',
  scrapLimit:600,partsLimit:0,scrapReserve:100,partsReserve:0,steelTarget:0};
const staffing={...config,worldStaff:true,worldLife:true,optimize:true,upgrade:false};
const caravanConfig={...config,build:true,upgrade:false,worldStaff:true,worldPriority:'drone_bay',scrapLimit:3000,partsLimit:50};
const order={auto:true,scrap:2880,parts:50,available:true,itemTier:6};
function researchCase(unlocked=['tech_thermal_t1']){
  const view=worldGrowthView();view.env.unlockedTechs=unlocked;
  const world=researchView(view),model=api.model(view);
  model.production.power=2*model.demand.power;
  const report=(worldPriority='')=>api.research(model,{worldPriority},world,{available:{scrap:120}});
  return {report,model,world};
}
test('科技优先级：极寒先稳压、日常缺电看聚变、虫潮转向防灾，已过期灾害不参与',()=>{
  const {model,report}=researchCase();
  const env=model.view.env;
  model.production.power=model.demand.power*1.4;
  env.disaster={type:'deep_freeze',prepEndsAt:model.now+1000,peakEndsAt:model.now+7200000};
  assert.match(report('drone_bay'),/下一项 · 低温电网稳压（可手动研发）[\s\S]*极寒预计耗电/);
  env.disaster.type='insect_swarm';
  assert.match(report('drone_bay'),/目标 · 地表哨塔/);
  env.disaster.peakEndsAt=model.now;
  assert.match(report('drone_bay'),/目标 · 无人机港/);
  model.production.power=0;
  assert.match(report('drone_bay'),/目标 · 核聚变堆/);
});
test('科技优先级：满编练级、前置择优、钢与蓝图缺口分开，工程日额不重复扣',()=>{
  const {model,world,report}=researchCase(['tech_thermal_t1','tech_grid_stabilizer']);
  model.populationCap=200;model.state.residents[0].xp=0;
  const before=structuredClone({world,model}),text=report();
  assert.match(text,/下一项 · 星核装备精工（可手动研发）/);
  assert.match(text,/目标 · 基因觉醒舱，人口 200\/200/);
  assert.match(text,/整条路线含本项共 13 钢、300 信用点、3 蓝图，缺 10 钢/);
  assert.match(text,/首格另需 12 级、1500 废料.*差 1380 废料/);
  assert.deepEqual({world,model},before);
  world.tech.balances.blueprints=0;
  assert.match(report('awakening_pod'),/下一项 · 受控核聚变腔（还缺 1 钢、1 蓝图）/);
  assert.doesNotMatch(report('awakening_pod'),/可手动研发/);
});
test('科技优先级：施工饱和、指定首格、已解锁与库存失效互不混淆',()=>{
  const {world,model,report}=researchCase();
  model.state.rooms[0].damaged=true;
  assert.match(report(),/目标 · 无人机港，施工位已满或设施受损/);
  assert.match(report('mod_bench'),/目标 · 装备改装台/);
  world.tech.nodes[5].canUnlock=false;
  assert.match(report('mod_bench'),/等待游戏确认可研发/);
  model.view.env.unlockedTechs.push('tech_mod_bench');
  assert.match(report('mod_bench'),/暂不推荐/);
  world.tech.nodes[5].unlocked=true;
  assert.match(report('mod_bench'),/指定装备改装台已满足科技条件。首格另需 10 级、900 废料/);
  assert.doesNotMatch(report('mod_bench'),/目标 · 装备改装台/);
  world.tech.balances.alloySteel++;
  assert.match(report(),/暂不推荐/);
  world.tech.balances.alloySteel--;world.serverTime-=61000;
  assert.match(report(),/暂不推荐/);
});
function industryCase(changes={},prepare=()=>{}){
  const settings={...caravanConfig,worldIndustry:true,...changes};
  const view=worldGrowthView(),world=industryView(view);
  prepare(world,view);
  const model=api.model(view);
  const calculate=()=>{
    model.industryPlan=api.demand(model,settings,world);
    return api.policy(settings,{},null,model.now,model.now,model);
  };
  return {model,settings,world,calculate};
}
test('每日炼钢：无研发缺口和高库存不限制生产，扣除今日用量、三星和手动留底',()=>{
  const {model,world,settings,calculate}=industryCase({worldPriority:'',steelTarget:10,budgetMode:'stock',partsReserve:5});
  const product=world.craft.specialties[0];
  world.tech.balances.alloySteel=product.owned=100;product.craftedToday=7;
  model.sodaOrder=order;model.state.resources.parts=91;
  calculate();assert.equal(model.industryPlan.batch.steel,0);
  const next=()=>api.steelPlan(model,settings,{},world,model.now);
  assert.equal(next().until,10);assert.equal(next().partsFloor,55);
  model.state.resources.parts--;assert.equal(next().until,9);
  model.state.resources.parts=66;assert.equal(next(),null);
  model.sodaOrder=null;assert.equal(next(),null);
});
test('每日炼钢：自定义日额只用净余额，不重复锁定本批钢，停炉、过期和配方变化均拒绝',()=>{
  const {model,world,settings,calculate}=industryCase({worldPriority:'',steelTarget:10,partsLimit:35,scrapLimit:3000});
  model.sodaOrder={delivered:true};model.state.resources.parts=120;
  const record={constructionLedger:[{at:model.now,id:'prev',scrap:320,parts:12}]};
  calculate();const next=()=>api.steelPlan(model,settings,record,world,model.now);
  assert.equal(next().until,1);
  settings.partsLimit=36;assert.equal(next().until,2);
  settings.scrapLimit=639;assert.equal(next(),null);settings.scrapLimit=640;assert.equal(next().until,1);
  world.forge.craftEnabled=false;assert.equal(next(),null);world.forge.craftEnabled=true;
  const furnace=model.state.rooms.find(room=>room.type==='smelter');
  furnace.sleeping=true;assert.equal(next(),null);furnace.sleeping=false;
  world.serverTime-=61000;assert.equal(next(),null);world.serverTime+=61000;
  world.craft.specialties[0].shelterRecipe.soda=1;assert.equal(next(),null);
});
test('按需备料：觉醒舱两条路线去重，扣除已研发、背包和今日配额，备齐后释放',()=>{
  const {model,world,calculate}=industryCase({worldPriority:'awakening_pod',steelTarget:5});
  const steel=world.craft.specialties[0],{tech}=world;
  tech.nodes.find(n=>n.key==='tech_grid_stabilizer').unlocked=true;
  model.view.env.unlockedTechs.push('tech_grid_stabilizer');
  tech.balances.alloySteel=steel.owned=3;steel.craftedToday=8;
  const before=structuredClone(world),policy=calculate();
  assert.equal(policy.partsReserve,24);
  assert.equal(policy.scrapReserve,100+2*320);
  assert.match(api.report(model,policy),/科技尚需 13 钢、400 信用点、4 蓝图。\n钢目标 13，背包 3，缺 10，今日余量 2，待做 2 份/);
  assert.deepEqual(world,before);
  steel.craftedToday=10;tech.balances.alloySteel=steel.owned=5;
  const released=calculate();
  assert.equal(released.partsReserve,0);assert.equal(released.scrapReserve,100);
  assert.doesNotMatch(api.report(model,released),/仅试算 10 钢|三星备料/);
  assert.equal(api.develop(model,released,{},'auto','production',{}).available.scrap,3000);
});
test('按需备料：三星先用现货，建设仍须合并当天缺件、补料与手留',()=>{
  const {model,settings,calculate}=industryCase({steelTarget:2});
  model.state.resources.parts=50;model.sodaOrder=order;
  const policy=calculate();
  assert.equal(policy.partsReserve,74);assert.equal(policy.scrapReserve,100+2880+640+4*24);
  assert.equal(api.trade(model,settings,{},model.now),'');
  assert.ok(api.trade(model,{...settings,worldIndustry:false},{},model.now));
  assert.ok(api.trade(model,{...settings,partsReserve:1},{},model.now));
  assert.match(api.allow({worldGrowth:true,kind:'build',cost:{parts:1,scrap:0}},model,
    {...settings,budgetMode:'stock'},{},null,model.now),/保留量/);
});
test('按需备料：只核实有需求的货运站产物，共用已持有汽水，停产时不再锁料',()=>{
  const {world,model,calculate}=industryCase({coreTarget:4,machineTarget:2},(data,view)=>{
    view.state.rooms.push({...view.state.rooms[0],id:2100,type:'freight_hub',width:1,floor:25,col:6});
    data.craft.shelter.freightHubLevel=1;
  });
  const [,core,machine]=world.craft.specialties;
  core.owned=1;core.craftedToday=4;machine.owned=0;
  assert.equal(calculate().partsReserve,2*15+18);
  world.exchange.soda.tradable=0;
  assert.equal(calculate().partsReserve,30);
  model.state.rooms.at(-1).sleeping=true;
  assert.equal(calculate().partsReserve,0);
});
test('按需备料：按仓容分批，两类留底与三星先占位，可手动量只认现货',()=>{
  const {model,calculate,world}=industryCase({steelTarget:10,coreTarget:6,machineTarget:6,partsReserve:5},(world,view)=>{
    view.state.rooms.push({...view.state.rooms[0],id:2100,type:'freight_hub',width:1,floor:25,col:6});
    world.craft.shelter.freightHubLevel=1;
    world.exchange.soda.bound=12;
  });
  model.sodaOrder=order;model.caps.parts=205;model.state.resources.parts=79;
  const policy=calculate(),{industrial}=policy;
  assert.deepEqual([industrial.steel,industrial.cores,industrial.machines],[10,2,0]);
  assert.equal(policy.partsReserve,205);
  assert.match(api.report(model,policy),/分批备料[\s\S]*现货可手动加工 2 钢、0 核心、0 农机/);
  model.caps.scrap=100+2880+320;
  assert.equal(calculate().partsReserve,67);
  model.caps.scrap--;
  assert.equal(calculate().partsReserve,55);
  model.caps.scrap=40000;model.caps.parts=400;
  world.craft.specialties[0].dailyLimit=12;
  assert.equal(calculate().partsReserve,55+318);
});
test('按需备料：共享科技不重复计费，无运行设施或维护时不留空单',()=>{
  const {model,calculate,world}=industryCase({worldPriority:'awakening_pod'});
  assert.match(api.report(model,calculate()),/15 钢、500 信用点、5 蓝图/);
  world.forge.craftEnabled=false;
  assert.equal(calculate().partsReserve,0);
  world.forge.craftEnabled=true;world.craft.shelter.smelterLevel=0;
  assert.equal(calculate().partsReserve,0);
});
test('按需备料：跨日、冲突库存、配方变化、重复报价和循环科技均不放行工程',()=>{
  for(const change of [w=>w.serverTime-=86400000,w=>w.tech.balances.alloySteel++,w=>w.craft.specialties[0].shelterRecipe.parts++,
    w=>w.craft.specialties.push(w.craft.specialties[0]),w=>w.tech.nodes[2].prerequisites.push('tech_awakening_lab')]){
    const {calculate,model}=industryCase({worldPriority:'awakening_pod'},change);
    const policy=calculate();
    assert.equal(Number.isFinite(policy.partsReserve),false);
    assert.equal(api.develop(model,policy,{},'auto','production').choice,undefined);
  }
});
function caravanWorld(settings=caravanConfig,sodaOrder=order,record={},parts=26){
  const view=worldGrowthView();view.state.resources.parts=parts;
  const model=api.model(view);model.sodaOrder=sodaOrder;
  const policy=api.policy(settings,record,null,model.now,model.now,model),preview={};
  const growth=api.develop(model,policy,record,'auto','production',preview);
  return {model,policy,growth,plan:preview.plan};
}
test('三星商队：缺零件时先锁全额日预算，不让建设挤掉交单额度，也不把它扣两次',()=>{
  const {model,policy,growth,plan}=caravanWorld();
  assert.equal(growth.choice,undefined);
  assert.deepEqual(plan.available,{scrap:120,parts:0});
  assert.equal(policy.scrapReserve,100+2880+24*4);
  assert.equal(policy.partsReserve,50);
  assert.equal(api.available(model,caravanConfig,{},null,model.now).scrap,120);
  const project={worldGrowth:true,kind:'build',cost:{scrap:1000,parts:0}};
  assert.match(api.allow(project,model,caravanConfig,{},null,model.now),/三星/);
  const exact={...caravanConfig,scrapLimit:3880};
  assert.equal(caravanWorld(exact).growth.choice.type,'drone_bay');
  assert.equal(api.allow(project,model,exact,{},null,model.now),'');
  model.state.resources.parts=50;
  assert.equal(api.trade(model,exact,{constructionLedger:[{id:'port',at:model.now,...project.cost}]},model.now),'');
});
test('三星商队：只预留材料、库存模式、单笔超总额和已确认交付不额外冻结工程额度',()=>{
  for(const [settings,quote] of [[caravanConfig,{...order,auto:false}],[{...caravanConfig,budgetMode:'stock'},order],
    [{...caravanConfig,partsLimit:49},order],[{...caravanConfig,scrapLimit:2000},order],[caravanConfig,{delivered:true}]]){
    const {growth,policy}=caravanWorld(settings,quote);
    assert.equal(growth.choice?.type,'drone_bay',JSON.stringify([settings,quote,growth]));
    assert.equal(policy.partsReserve,quote.delivered?0:50);
  }
  const record={constructionLedger:[{id:'paid',at:2_000_000_000,scrap:2880,parts:50}]};
  const paid=caravanWorld(caravanConfig,{delivered:true},record);
  assert.deepEqual(paid.growth.available,{scrap:120,parts:0});
  record.constructionLedger[0].at=paid.model.now-86400000;
  assert.equal(caravanWorld(caravanConfig,{delivered:true},record).growth.choice.type,'drone_bay');
});
test('三星商队：只留三星按真实缺口规划，10 钢仅供加工对照，设工业目标后再合并',()=>{
  const {model,policy,plan}=caravanWorld();
  assert.equal(plan.goal,50);assert.equal(plan.gap,Math.max(0,24-plan.baseline.day));
  assert.equal(plan.storage.hard,false);assert.equal(plan.storage.process.parts,120);
  assert.match(api.report(model,policy),/三星.*含保留量 50 零件.*缺 24/);
  assert.equal(caravanWorld({...caravanConfig,steelTarget:10}).plan.goal,170);
});
const offers=[{difficulty:1,scrap:960,parts:16},{difficulty:2,scrap:1920,parts:33}].map(row=>
  ({...row,delivered:false,canChooseSupplies:true,supplies:{itemTier:5}}));
function adviceWorld(parts=60,changes={}){
  const current=caravanWorld({...caravanConfig,budgetMode:'stock',...changes},{delivered:true},{},parts);
  const {model,policy,growth,plan}=current;
  for(const item of model.state.items)Object.assign(item,{slot:'outfit',tier:3});
  return {...current,report:(orders=offers,forecast=plan.baseline)=>api.advice(model,policy,orders,growth,forecast)};
}
test('低星商队：保护工程、手留和工业目标，现货差一也不预支明日入仓或交付返还',()=>{
  const exact=adviceWorld(30,{partsReserve:2,steelTarget:1}),before=structuredClone(exact.model);
  assert.match(exact.report(),/可用 36447 废料、16 零件.*24 小时.*不预支/);
  assert.match(exact.report(),/一星.*可手动考虑/);
  assert.match(exact.report(),/二星.*差 0 废料、17 零件/);
  assert.deepEqual(exact.model,before);
  assert.match(adviceWorld(29,{partsReserve:2,steelTarget:1}).report(),/一星.*差 0 废料、1 零件/);
  assert.match(adviceWorld(60,{budgetMode:'daily',scrapLimit:1959}).report(),/一星.*差 1 废料、0 零件/);
  assert.match(exact.report(offers,{...exact.plan.baseline,day:15}),/一星.*不足以补回/);
  assert.match(exact.report(offers,{...exact.plan.baseline,dayMinimumScrap:2379}),/一星.*差 1 废料/);
});
test('低星商队：二星只在一星已交、扣除在建留底后两仓均满九成且仍缺装备时列为备选',()=>{
  const full=adviceWorld(230),paid=[{...offers[0],delivered:true},offers[1]];
  assert.match(full.report(),/二星.*跳过/);
  assert.match(full.report(paid),/二星.*可手动考虑/);
  assert.match(adviceWorld(230,{partsReserve:15}).report(paid),/二星.*跳过/);
  assert.match(adviceWorld(230,{scrapReserve:500}).report(paid),/二星.*跳过/);
  const {state}=full.model;
  state.items=[];
  for(const person of state.residents)for(const slot of ['outfit','weapon']){
    person[slot+'Id']=state.items.length+1;state.items.push({id:person[slot+'Id'],slot,tier:5});
  }
  assert.match(full.report(),/已够成人配装，跳过/);
  assert.doesNotMatch(full.report(paid),/可手动考虑/);
});
test('低星商队：优先三星，拒绝满仓、异常预测、未知装备以及缺失或重复的报价',()=>{
  const {model,report}=adviceWorld();
  assert.match(report([...offers,offers[0]]),/一星：报价或补给不可核对/);
  assert.match(report([{...offers[0],supplies:null}]),/不可核对/);
  assert.match(report([{...offers[0],canChooseSupplies:false}]),/不可核对/);
  assert.match(report(offers,{day:null}),/暂缓/);
  delete model.state.items[0].tier;assert.match(report(),/装备档次不明/);
  model.itemCap=0;assert.match(report(),/装备仓位不足/);
  model.sodaOrder=order;assert.match(report(),/先交三星/);
});
function decide(view,settings,record={},mode='production'){
  const current=api.model(view),policy=api.policy(settings,record,null,view.serverTime,view.serverTime,current);
  return api.develop(current,policy,record,'auto',mode);
}
const prepConfig={...caravanConfig,worldClaims:true,worldLife:true,budgetMode:'stock'};
function storm(type,before=2,hours=6){
  const view=worldGrowthView(),prepEndsAt=view.serverTime+before*3600000;
  view.env.disaster={type,prepEndsAt,peakEndsAt:prepEndsAt+hours*3600000};
  return view;
}
test('灾前准备：极寒先估整批，临界刻不预支，补岗须让高峰前多收一批',()=>{
  const early=storm('deep_freeze',2.8),later=storm('deep_freeze'),model=api.model(later);
  const event=api.alert(model,prepConfig),before=structuredClone(early);
  assert.equal(event.reserve,3005);
  assert.equal(event.projected,2264);
  assert.equal(event.gap,741);
  const next=structuredClone(later);
  next.env.disaster.prepEndsAt++;
  assert.equal(api.alert(api.model(next),prepConfig).projected,2263);
  assert.equal(decide(later,prepConfig).choice,undefined);
  const result=decide(early,prepConfig);
  assert.equal(result.choice.kind,'assign');assert.equal(result.choice.room,1);
  assert.match(result.reason,/2202 → 2391/);
  assert.deepEqual(early,before);
  assert.equal(decide(early,{...prepConfig,worldStaff:false}).choice,undefined);
  assert.equal(decide(early,{...prepConfig,worldClaims:false}).choice,undefined);
  assert.equal(decide(early,{...prepConfig,worldGrowth:false}).choice,undefined);
  later.env.unlockedTechs.push('tech_grid_stabilizer');
  assert.equal(api.alert(api.model(later),prepConfig).reserve,2536);
  later.env.disaster.prepEndsAt=later.serverTime;
  assert.match(decide(later,prepConfig).reason,/极寒高峰/);
  assert.equal(api.alert(api.model(later),prepConfig).demand,313*1.35);
});
test('灾前准备：极寒保供新建仍核对施工时间、日额、三星和手动留底',()=>{
  const view=storm('deep_freeze'),{state}=view;
  for(const p of state.residents)if(state.rooms.some(r=>r.type==='power'&&r.id===p.roomId)&&p.id%3!==0)p.roomId=null;
  const build=decide(view,prepConfig).choice;
  assert.equal(build.type,'power');assert.equal(build.kind,'build');
  assert.notEqual(decide(view,{...prepConfig,build:false}).choice?.kind,'build');
  assert.notEqual(decide(view,{...prepConfig,scrapReserve:state.resources.scrap}).choice?.kind,'build');
  const daily={...prepConfig,budgetMode:'daily',scrapLimit:build.cost.scrap-1};
  assert.notEqual(decide(view,daily).choice?.kind,'build');
  const model=api.model(view);model.sodaOrder=order;
  const policy=api.policy({...daily,scrapLimit:order.scrap+build.cost.scrap-1},{},null,model.now,model.now,model);
  assert.notEqual(api.develop(model,policy,{},'auto','production').choice?.kind,'build');
  view.env.disaster.prepEndsAt=view.serverTime+600000;
  assert.notEqual(decide(view,prepConfig).choice?.kind,'build');
});
test('灾前准备：酸雨预留净水，持续发展单独开启也会在高峰前给净水站补人',()=>{
  const view=storm('acid_rain'),{state}=view;
  for(const p of state.residents)if(state.rooms.some(r=>r.type==='water'&&r.id===p.roomId)&&p.id%3!==0)p.roomId=null;
  const event=api.alert(api.model(view),prepConfig);
  assert.equal(event.demand,360);assert.equal(event.reserve,978);
  const choice=decide(view,{...prepConfig,worldLife:false}).choice;
  assert.equal(choice.kind,'assign');
  assert.equal(state.rooms.find(room=>room.id===choice.room).type,'water');
  assert.match(choice.reason,/酸雨/);
  assert.equal(api.alert(api.model(view),{worldClaims:false}).reserve,2160);
});
test('灾前准备：净化和哨塔按需优先，已有空岗先值班，不抢未授权和结束后的建设',()=>{
  for(const [type,facility] of [['radiation_storm','air_scrubber'],['acid_rain','air_scrubber'],['insect_swarm','surface_turret']]){
    const view=storm(type),{state}=view;
    view.env.unlockedTechs.push('tech_surface_defense');
    assert.equal(decide(view,prepConfig).choice.type,facility);
    assert.equal(decide(view,{...prepConfig,worldStaff:false}).choice,undefined);
    const later=structuredClone(view);later.env.disaster.peakEndsAt=later.serverTime;later.env.disaster.prepEndsAt-=86400000;
    assert.equal(decide(later,prepConfig).choice.type,'drone_bay');
    state.rooms.push({...state.rooms[0],id:4444,type:facility,width:1,level:1,floor:25,col:6});
    syncWorldLevel(view);
    assert.equal(decide(view,prepConfig).choice.room,4444);
    assert.match(api.alertText(api.model(view),prepConfig),/待核对运行与值班/);
  }
  assert.equal(decide(storm('insect_swarm'),prepConfig).choice.type,'drone_bay');
  assert.equal(decide(storm('radiation_storm',25),prepConfig).choice.type,'drone_bay');
  assert.match(decide(storm('acid_rain',1,-1),prepConfig).reason,/时间无法核对/);
});
function confirmShift(view,record,choice){
  const person=view.state.residents.find(entry=>entry.id===choice.id);
  assert.equal(choice.kind,'assign');assert.equal(person.roomId,choice.from);
  person.roomId=choice.room;
  const receipt={kind:'assign',vaultNo:view.vaultNo,targets:[choice.id,choice.room],before:{room:choice.from,worldDuty:choice.worldDuty}};
  record.worldDuties=structuredClone(api.confirmed(api.model(view),record,receipt));
}
function finishPeak(view,offset=0){
  view.state.lastSettledAt=view.serverTime=view.env.disaster.peakEndsAt+offset;
}
test('灾后恢复：确认临时发电岗，高峰结束前不抽人，缺一单位也不复工，归位后重算预算',()=>{
  const view=storm('deep_freeze',2.8),record={},next=(changes={})=>decide(view,{...prepConfig,...changes},record);
  const shift=next().choice;
  assert.deepEqual(shift.worldDuty,{vaultNo:view.vaultNo,id:200,origin:null,originType:null,room:1,type:'power',
    disaster:'deep_freeze',peakEndsAt:view.env.disaster.peakEndsAt});
  assert.deepEqual(record,{});
  confirmShift(view,record,shift);
  finishPeak(view,-1);assert.match(next().reason,/极寒高峰/);
  finishPeak(view);delete view.env.disaster;
  view.state.resources.power=625;
  assert.equal(next().choice,undefined);assert.match(api.text(next()),/灾后.*电力.*625.*626/);
  view.state.resources.power=626;
  assert.equal(next({worldStaff:false}).choice,undefined);
  const back=next({worldLife:false}).choice;
  assert.deepEqual([back.kind,back.id,back.from,back.room],['assign',200,1,null]);
  assert.match(back.title,/灾后.*待命/);
  confirmShift(view,record,back);assert.deepEqual(record.worldDuties,[]);
  assert.equal(next({budgetMode:'daily',scrapLimit:999}).choice,undefined);
  assert.equal(next().choice.type,'drone_bay');
});
test('灾后恢复：酸雨只归还临时净水岗，原岗必须同类型、空闲且仍授权',()=>{
  const view=storm('acid_rain'),{state}=view,record={},settings={...prepConfig,worldLife:false,build:false};
  const next=(mode='production')=>decide(view,settings,record,mode).choice;
  for(const person of state.residents){
    if(state.rooms.some(room=>room.id===person.roomId&&room.type==='water')&&person.id%3!==0)person.roomId=null;
    if(person.roomId===null)person.locked=true;
  }
  const shift=next();assert.equal(shift.worldDuty.disaster,'acid_rain');assert.equal(shift.worldDuty.originType,'scrap');
  confirmShift(view,record,shift);finishPeak(view);
  const person=state.residents.find(entry=>entry.id===shift.id),origin=state.rooms.find(room=>room.id===shift.from);
  assert.equal(next('off'),undefined);
  assert.deepEqual([next().id,next().room],[shift.id,origin.id]);
  for(const change of [{damaged:true},{sleeping:true},{upgradeQueuedAt:view.serverTime+1},{type:'diner'}]){
    const original={...origin};Object.assign(origin,change);assert.notEqual(next()?.id,shift.id);Object.assign(origin,original);delete origin.upgradeQueuedAt;
  }
  for(const change of [{locked:true},{hp:1},{away:{}},{training:.5}]){
    const original={...person};Object.assign(person,change);assert.notEqual(next()?.id,shift.id);Object.assign(person,original);delete person.training;
  }
  record.campaign={assignmentHolds:[{id:shift.id}]};assert.notEqual(next()?.id,shift.id);delete record.campaign;
  const idle=state.residents.filter(entry=>entry.roomId===null);
  for(const entry of idle.slice(0,2))entry.roomId=origin.id;
  assert.notEqual(next()?.id,shift.id);
  person.roomId=null;assert.deepEqual(api.duties(api.model(view),record),[]);
});
test('灾后恢复：下一轮预警、岗位余量不足及错误回执均不自动撤人',()=>{
  const view=storm('deep_freeze',2.8),record={},settings={...prepConfig,build:false};
  const next=()=>decide(view,settings,record).choice,shift=next(),duty=shift.worldDuty;
  assert.ok(duty);confirmShift(view,record,shift);
  assert.equal(api.valid([duty,duty]),false);
  for(const change of [{peakEndsAt:NaN},{peakEndsAt:0},{disaster:'acid_rain'},{type:'scrap'},{originType:'water'}])
    assert.equal(api.valid([{...duty,...change}]),false);
  const receipt={kind:'assign',targets:[shift.id,shift.room],vaultNo:view.vaultNo,before:{room:4,worldDuty:duty}};
  assert.deepEqual(api.confirmed(api.model(view),{},receipt),[]);
  finishPeak(view);assert.equal(next().id,shift.id);
  view.env.disaster={type:'acid_rain',prepEndsAt:view.serverTime+60000,peakEndsAt:view.serverTime+300000};
  assert.notEqual(next()?.id,shift.id);delete view.env.disaster;
  const power=new Set(view.state.rooms.filter(room=>room.type==='power').map(room=>room.id));
  for(const person of view.state.residents)if(power.has(person.roomId)&&person.id!==shift.id&&person.id>58)person.roomId=null;
  const without=structuredClone(view);without.state.residents.find(person=>person.id===shift.id).roomId=null;
  assert.ok(api.model(view).production.power>313*1.2);
  assert.ok(api.model(without).production.power<313*1.2&&api.model(without).production.power>=313);
  assert.notEqual(next()?.id,shift.id);
  view.vaultNo++;assert.deepEqual(api.duties(api.model(view),record),[]);
});
test('灾后恢复：无临时岗也保护两小时实存，空岗维修靠后，预算不为维修自动扣款',()=>{
  const view=storm('insect_swarm'),{state}=view;
  finishPeak(view);state.resources.water=399;
  const damaged=[state.rooms.find(room=>room.type==='scrap'),state.rooms.find(room=>room.type==='water'),state.rooms.find(room=>room.id===2001)];
  for(const room of damaged)room.damaged=true;
  for(const person of state.residents)if(person.roomId===2001)person.roomId=null;
  const snapshot=structuredClone(view),report=api.report(api.model(view),prepConfig);
  assert.match(report,/手动维修.*净水站.*废料回收站.*精密冶炼炉/);
  assert.deepEqual(view,snapshot);
  assert.equal(decide(view,prepConfig).choice,undefined);
  const record={vaultNo:view.vaultNo,worldPeakEndsAt:view.serverTime};delete view.env.disaster;
  assert.equal(decide(view,prepConfig,record).choice,undefined);
  state.resources.water=400;assert.equal(decide(view,prepConfig,record).choice.type,'drone_bay');
});
test('灾后恢复：受损净水站的账面产量不抵保障需求，优先给可用净水站补人',()=>{
  const view=storm('radiation_storm'),{state}=view;
  finishPeak(view);
  for(const room of state.rooms)if(room.type==='water'&&room.id>7)room.damaged=true;
  const current=api.model(view);
  assert.ok(current.production.water>current.demand.water);
  assert.ok(current.rooms.filter(row=>[3,7].includes(row.id)).reduce((sum,row)=>sum+row.rate,0)<current.demand.water);
  const next=decide(view,prepConfig).choice;
  assert.equal(next.kind,'assign');assert.ok([3,7].includes(next.room));assert.equal(next.worldDuty,undefined);
  assert.equal(decide(view,{...prepConfig,worldStaff:false,upgrade:true,dig:true}).choice,undefined);
});
test('灾后交接：新预警不解除上轮两小时库存，防灾工程和保供仍优先',()=>{
  const view=storm('insect_swarm',23),record={vaultNo:view.vaultNo,worldPeakEndsAt:view.serverTime-600000};
  const next=()=>decide(view,{...prepConfig,dig:true,upgrade:true},record);
  view.state.resources.food=399;
  assert.equal(next().choice,undefined);assert.match(api.text(next()),/食物 399\/400/);
  record.worldLastPeakEndsAt=record.worldPeakEndsAt;record.worldPeakEndsAt=view.env.disaster.peakEndsAt;
  assert.equal(next().choice,undefined);
  view.env.unlockedTechs.push('tech_surface_defense');
  assert.equal(next().choice?.type,'surface_turret');
  view.env.unlockedTechs.pop();view.state.resources.food=400;
  assert.equal(next().choice?.type,'drone_bay');
  view.state.resources.food=399;record.worldLastPeakEndsAt=view.serverTime-86400000;
  assert.equal(next().choice?.type,'drone_bay');
});
test('灾后恢复：常态缺水补人不记临时岗，未确认的调岗不登记，旧高峰不长期拦施工',()=>{
  const view=storm('acid_rain'),{state}=view;
  for(const person of state.residents)if(state.rooms.some(room=>room.id===person.roomId&&room.type==='water'))person.roomId=null;
  const shift=decide(view,prepConfig).choice;
  assert.equal(shift.kind,'assign');assert.equal(shift.worldDuty,undefined);
  const cold=storm('deep_freeze',2.8),{worldDuty}=decide(cold,prepConfig).choice;
  assert.deepEqual(api.confirmed(api.model(cold),{},{kind:'assign',targets:[200,1],vaultNo:cold.vaultNo,before:{room:null,worldDuty}}),[]);
  finishPeak(cold,86400000);cold.state.resources.water=399;
  assert.equal(decide(cold,prepConfig).choice.type,'drone_bay');
});
function simulate(initial,settings,dailySteel=0){
  const view=structuredClone(initial),{state}=view,record={constructionLedger:[]},actions=[],samples=[];
  const rooms=new Map(state.rooms.map(room=>[room.id,room]));
  const daily=api.recipe({steel:dailySteel,cores:0,machines:0});
  let current=api.model(view),review=true;
  for(let tick=0;tick<30*144;tick++){
    if(review||tick%144===0){
      const {choice}=decide(view,settings,record);
      review=choice?.kind==='assign';
      if(choice){
        actions.push([tick,choice.kind,choice.id]);
        if(review){
          const person=state.residents.find(item=>item.id===choice.id);
          assert.equal(person.roomId,choice.from);
          assert.equal(rooms.get(choice.room).type,'scrap');
          person.roomId=choice.room;
        }else{
          assert.equal(choice.kind,'upgrade');
          assert.equal(api.allow(choice,current,settings,record,null,view.serverTime),'');
          const room=rooms.get(choice.id);
          assert.equal(room.upgradeAt,null);
          room.upgradeAt=view.serverTime+choice.hours*3600000;
          record.constructionLedger.push({id:String(tick),at:view.serverTime,...choice.cost});
          for(const key of ['scrap','parts'])state.resources[key]-=choice.cost[key];
        }
        current=api.model(view);
      }
    }
    for(const [key,amount] of Object.entries(current.demand))state.resources[key]-=amount/6;
    for(const row of current.rooms){
      if(!row.batch)continue;
      const room=rooms.get(row.id),key=row.resource;
      const made=Math.min(row.rate/6,16*row.batch-room.stored,row.unitCost?state.resources.scrap/row.unitCost:Infinity);
      if(row.unitCost)state.resources.scrap-=row.unitCost*made;
      room.stored+=made;
      const batch=Math.floor(room.stored/row.batch+1e-9)*row.batch;
      if(room.upgradeAt===null&&state.resources[key]+batch<=current.caps[key]+1e-9){
        state.resources[key]+=batch;
        room.stored=Math.max(0,room.stored-batch);
      }
    }
    view.serverTime+=600000;
    state.lastSettledAt=view.serverTime;
    for(const room of state.rooms)if(room.upgradeAt===view.serverTime){
      room.upgradeAt=null;
      room.level++;
      current=api.model(syncWorldLevel(view));
      review=true;
    }
    if((tick+1)%144===0)for(const key of ['parts','scrap']){
      state.resources[key]-=daily[key];
      assert.ok(state.resources[key]>=settings[key+'Reserve']);
    }
    for(const [key,amount] of Object.entries(state.resources))assert.ok(amount>=-1e-6&&amount<=current.caps[key]+1e-6,key);
    if([144,1008,4320].includes(tick+1))samples.push({...state.resources});
  }
  const blocked=state.rooms.filter(room=>room.type==='scrap').map(room=>{
    const {batch}=current.rooms.find(row=>row.id===room.id);
    return Math.floor(room.stored/batch+1e-9)*batch;
  }).filter(Boolean);
  return {actions,samples,score:view.progress.score,space:Math.round(current.caps.scrap-state.resources.scrap),blocked};
}
const scrapSeries=result=>result.samples.map(row=>Math.round(row.scrap));
test('大世界经济：200 人同价升级按停产后整批净库存择优，逐日复核滚动预算直至第 30 天',context=>{
  const view=worldEconomyView(),before=structuredClone(view);
  const idle=simulate(view,{...config,upgrade:false}),active=simulate(view,config);
  context.diagnostic(JSON.stringify({idle:scrapSeries(idle),active:scrapSeries(active),space:active.space,blocked:active.blocked}));
  assert.deepEqual(view,before);
  const forecast=api.forecast(api.model(view),{partsReserve:0},null,{outlook:true});
  assert.deepEqual(forecast.outlook.map(row=>row.days),[7,30]);
  assert.equal(forecast.outlook[0].scrapBlock,null);
  const blocked=forecast.outlook[1].scrapBlock;
  assert.equal(blocked.amount,Math.min(...idle.blocked));
  assert.equal(blocked.missing,blocked.amount-idle.space);
  assert.ok(api.outlook(api.model(view),config,{}).includes(`回收站 #${blocked.id} 有 ${blocked.amount} 废料未计入库存，整批收取还需腾出 ${blocked.missing} 空间`));
  assert.ok(Math.abs(idle.samples[0].scrap-forecast.dayScrap)<1e-6);
  for(const [index,row] of forecast.outlook.entries())for(const key of ['scrap','parts','power','water','food'])
    assert.ok(Math.abs(idle.samples[index+1][key]-row.stock[key])<1e-6,key);
  assert.deepEqual(idle.actions,[]);
  assert.deepEqual(active.actions,[[0,'upgrade',8],[144,'upgrade',4]]);
  assert.equal(active.score,idle.score+6);
  assert.ok(active.samples[0].scrap<idle.samples[0].scrap);
  assert.ok(active.samples[1].scrap>idle.samples[1].scrap);
  assert.ok(active.samples[2].scrap>=idle.samples[2].scrap);
  assert.deepEqual(active.samples.map(row=>row.parts),idle.samples.map(row=>row.parts));
  assert.ok(active.blocked.length>0&&active.blocked.every(amount=>amount>active.space));
});
for(const daily of [1,3])test(`大世界经济：每日另扣 ${daily} 份合金钢原料，供料、停产和储备按同一份库存核算`,context=>{
  const view=worldEconomyView(),settings={...config,steelTarget:daily};
  const idle=simulate(view,{...settings,upgrade:false},daily),active=simulate(view,settings,daily);
  context.diagnostic(JSON.stringify({idle:scrapSeries(idle),active:scrapSeries(active),space:active.space,blocked:active.blocked}));
  assert.deepEqual(active.actions,[[0,'upgrade',8],[144,'upgrade',4]]);
  assert.deepEqual(active.samples.map(row=>row.parts),idle.samples.map(row=>row.parts));
  assert.ok(active.samples[1].scrap>idle.samples[1].scrap&&active.samples[2].scrap>idle.samples[2].scrap);
  if(daily===1){
    assert.deepEqual(active.blocked,[2160,2160]);
    assert.ok(active.space>0&&active.space<Math.min(...active.blocked));
  }else assert.deepEqual(active.blocked,[]);
});
test('大世界经济：卡仓以单房最小可收整批计算，不计机器人、异常房、零头和刚好能装下的房间',()=>{
  const room={resource:'scrap',batch:45,stored:135};
  const rooms=[{...room,id:1,stored:180},{...room,id:2},{...room,id:3,stored:90,automatic:true},
    {...room,id:4,stored:90,holdManual:true},{...room,id:5,stored:44},{...room,id:6,stored:90,resource:'parts'}];
  const plan={rooms,caps:{scrap:1000},resources:{scrap:912.5}};
  assert.deepEqual(api.scrapBlock(plan),{id:2,amount:135,missing:48});
  plan.resources.scrap=820;
  assert.equal(api.scrapBlock(plan),null);
});
test('同类调岗：没有待命人时按整批库存选回收岗，原岗留人、确认后不往返',()=>{
  const view=worldTransferView(),before=structuredClone(view),initial=api.model(view);
  const next=()=>decide(view,staffing);
  const result=next(),step=result.choice;
  assert.deepEqual(view,before);
  assert.deepEqual([step?.kind,step?.id,step?.from,step?.room],['assign',199,4,12]);
  assert.equal(step.worldDuty,undefined);
  assert.match(api.text(result),/净废料 0\.4 → 13\.6\/时.*24 \/ 72 小时废料库存差 297 \/ 990/);
  view.state.rooms.reverse();view.state.residents.reverse();
  assert.deepEqual(next().choice,step);
  view.state.residents.find(person=>person.id===step.id).roomId=step.room;
  const after=api.model(view);
  assert.equal(after.rooms.find(room=>room.id===4).workers,2);
  assert.ok(Math.abs(api.net(after)-api.net(initial)-13.2)<1e-9);
  for(const key of ['power','food','water','parts'])assert.ok(Math.abs(after.production[key]-initial.production[key])<1e-9);
  assert.equal(next().choice,undefined);
});
function transferShortlist(view,scrapReserve=staffing.scrapReserve){
  const model=api.model(view),policy=api.policy({...staffing,scrapReserve},{},null,model.now,model.now,model);
  const life=api.life(model,policy,{},api.works(model),'production');
  const hot=new Set(model.floors.filter(row=>row.heat>row.cooling).map(row=>row.floor));
  const preview={};
  api.develop(model,policy,{},'auto','production',preview);
  return api.moves(model,life,'scrap',hot,preview.plan);
}
test('同类调岗：四间更早出批的回收站不挤掉三天多收一批的空房，倒序仍只复算四组',()=>{
  const view=worldTransferPoolView(),snapshot=structuredClone(view);
  const shortlist=()=>transferShortlist(view).map(option=>option.room.id);
  const result=decide(view,staffing);
  assert.deepEqual(shortlist(),[12,24,20,16]);
  assert.deepEqual([result.choice?.id,result.choice?.from,result.choice?.room],[199,4,12]);
  assert.match(result.reason,/废料库存差 297 \/ 990/);
  assert.deepEqual(view,snapshot);
  view.state.rooms.reverse();view.state.residents.reverse();
  assert.deepEqual(shortlist(),[12,24,20,16]);
  assert.deepEqual(decide(view,staffing).choice,result.choice);
});
function twoSourceTransfer(occupied=false){
  const view=worldTransferView(),{state}=view,other=state.residents.at(-1);
  Object.assign(state.rooms.find(room=>room.id===8),{level:1,stored:54});
  Object.assign(other,{roomId:8,locked:false,happiness:99});other.stats.end=10;
  const crew=state.residents.filter(person=>person.roomId>=5001);
  for(const [index,person] of crew.splice(0,3).entries()){person.roomId=index?8:4;person.stats.end=0;}
  for(const [index,roomId] of [12,16,20,24].entries()){
    state.rooms.find(room=>room.id===roomId).stored=90+index;
    if(occupied){crew[index].roomId=roomId;crew[index].stats.end=6;}
  }
  return syncWorldLevel(view);
}
test('同类调岗：原房少损一批时，时产增幅较低的回收员也能优先入选',()=>{
  const view=twoSourceTransfer(),result=decide(view,staffing);
  assert.deepEqual([result.choice?.id,result.choice?.from,result.choice?.room],[200,8,24]);
  assert.match(result.reason,/废料库存差 297 \/ 1080/);
  view.state.residents.at(-1).locked=true;
  assert.match(decide(view,staffing).reason,/废料库存差 297 \/ 990/);
});
test('同类调岗：同收益空房留最早出批的一间，给本金更安全的原岗留名额，可能卡仓时分开算',()=>{
  const view=twoSourceTransfer();
  const next=scrapReserve=>decide(view,{...staffing,scrapReserve}).choice;
  assert.equal(next(1424)?.id,200);
  for(const keep of [1425,1464]){
    const step=next(keep);
    assert.deepEqual([step?.id,step?.from,step?.room],[199,4,24]);
  }
  assert.equal(next(1465),undefined);
  const pairs=()=>transferShortlist(view).map(option=>[option.id,option.room.id]);
  assert.deepEqual(pairs(),[[200,24],[199,24],[200,28],[199,28]]);
  view.state.rooms.reverse();view.state.residents.reverse();
  assert.equal(next(1425)?.id,199);
  view.state.resources.scrap=Math.floor(api.model(view).caps.scrap*.899);
  assert.deepEqual(pairs(),[[200,24],[200,20],[200,16],[200,12]]);
});
test('同类调岗：四间在产回收站都赶不上投料时，换另一原岗保住本金，不扩大四组上限',()=>{
  const view=twoSourceTransfer(true),snapshot=structuredClone(view);
  const next=scrapReserve=>decide(view,{...staffing,scrapReserve});
  const pairs=keep=>transferShortlist(view,keep).map(option=>[option.id,option.room.id]);
  assert.deepEqual(pairs(1454),[[200,24],[200,20],[200,16],[200,12]]);
  assert.match(next(1454).reason,/废料库存差 486 \/ 1080/);
  assert.deepEqual(pairs(1455),[[199,24],[199,20],[199,16],[199,12]]);
  const alternative=next(1464);
  assert.deepEqual([alternative.choice?.id,alternative.choice?.from,alternative.choice?.room],[199,4,24]);
  assert.match(alternative.reason,/废料库存差 486 \/ 990/);
  assert.equal(next(1465).choice,undefined);
  assert.deepEqual(view,snapshot);
  view.state.rooms.reverse();view.state.residents.reverse();
  assert.deepEqual(next(1455).choice,alternative.choice);
});
test('同类调岗：同一回收员可换到更早出批的第五间，按投料后入仓前的本金和工业留料判断',()=>{
  const view=worldTransferPoolView(150,92);
  const next=(scrapReserve,steelTarget=0)=>decide(view,{...staffing,scrapReserve,steelTarget});
  assert.equal(next(1454).choice?.room,24);
  for(const result of [next(1455),next(1467),next(1140,1)]){
    assert.equal(result.choice?.room,12,api.text(result));
    assert.match(result.reason,/废料库存差 297 \/ 990/);
  }
  assert.equal(next(1468).choice,undefined);
  assert.equal(next(1148,1).choice,undefined);
  view.state.lastSettledAt-=1;
  assert.equal(next(1464).choice?.room,12);
  assert.equal(next(1465).choice,undefined);
});
test('同类调岗：限时增产按结算起点核算离岗和投料，不用本期新岗产量填本期缺口',()=>{
  const view=twoSourceTransfer(true);
  view.env.events=[{kind:'production',percent:150,startsAt:view.serverTime,endsAt:view.serverTime+600000}];
  const next=scrapReserve=>decide(view,{...staffing,scrapReserve}).choice;
  for(const [elapsed,limit] of [[0,1455],[60000,1452]]){
    view.state.lastSettledAt=view.serverTime-elapsed;
    assert.equal(next(limit)?.id,200);
    assert.equal(next(limit+1)?.id,199);
    assert.equal(next(1462)?.id,199);
    assert.equal(next(1463),undefined);
  }
});
test('同类调岗：后期可能卡仓仍能排除早期越线方案，收益用全所复算值',()=>{
  const view=worldTransferPoolView(150,92);
  view.state.resources.scrap=35000;view.state.lastSettledAt-=60000;
  const next=scrapReserve=>decide(view,{...staffing,scrapReserve});
  const result=next(34960);
  assert.equal(result.choice?.room,12,api.text(result));
  assert.match(result.reason,/废料库存差 297 \/ 423/);
  assert.equal(next(34965).choice,undefined);
});
test('同类调岗：四间早出批的回收站卡仓反而少收，按整批入仓顺序给空房留名额',()=>{
  const view=worldTransferPoolView(150,92);
  view.state.resources.scrap=36309;view.state.lastSettledAt-=60000;
  const snapshot=structuredClone(view),next=scrapReserve=>decide(view,{...staffing,scrapReserve});
  const shortlist=transferShortlist(view).map(option=>[option.room.id,option.day,option.third]);
  assert.deepEqual(shortlist,[[28,297,45],[24,486,-144],[20,486,-144],[16,486,-144]]);
  const result=next(36204);
  assert.equal(result.choice?.room,28,api.text(result));
  assert.match(result.reason,/废料库存差 297 \/ 45/);
  assert.equal(next(36205).choice,undefined);
  assert.deepEqual(view,snapshot);
  view.state.rooms.reverse();
  assert.equal(decide(view,staffing).choice?.room,12);
});
test('同类调岗：开局先收积压，进度相同的空房不能跨入仓顺序合并',()=>{
  const view=worldTransferPoolView(0,92),{state}=view;
  const backlog=state.rooms.find(room=>room.id===40);
  backlog.stored=16*189;
  state.resources.scrap=36496-backlog.stored;state.lastSettledAt-=60000;
  const [early]=state.rooms.splice(state.rooms.findIndex(room=>room.id===36),1);
  state.rooms.unshift(early);
  const result=decide(view,staffing);
  assert.equal(result.choice?.room,36,api.text(result));
  assert.match(result.reason,/废料库存差 297 \/ 45/);
  state.rooms.push(state.rooms.shift());
  assert.equal(decide(view,staffing).choice,undefined);
  assert.equal(transferShortlist(view)[0].third,-144);
});
test('同类调岗：仓容紧张时按管家可收的整数空位和限时倍率排序，不把手动房当成可拆批',()=>{
  const view=worldTransferPoolView(150,92);
  view.state.resources.scrap=36309;view.state.lastSettledAt-=60000;
  view.state.handies=[{floor:view.state.rooms.find(room=>room.id===12).floor}];
  const first=decide(view,staffing);
  assert.equal(first.choice?.room,12,api.text(first));
  assert.match(first.reason,/废料库存差 297 \/ 46/);
  view.state.rooms.reverse();
  view.state.handies=[{floor:view.state.rooms.find(room=>room.id===28).floor}];
  view.env.events=[{kind:'production',percent:150,startsAt:view.serverTime,endsAt:view.serverTime+7200000}];
  const boosted=decide(view,staffing);
  assert.equal(boosted.choice?.room,28,api.text(boosted));
  assert.match(boosted.reason,/废料库存差 297 \/ 66/);
});
test('同类调岗：卡仓时换原岗，三天实收多 36 优先于首日多一批但三天只多 27',()=>{
  const view=twoSourceTransfer(true);
  view.state.resources.scrap=34158;view.state.lastSettledAt-=60000;
  const result=decide(view,staffing);
  assert.deepEqual([result.choice?.id,result.choice?.from,result.choice?.room],[199,4,28]);
  assert.match(result.reason,/废料库存差 297 \/ 36/);
  view.state.residents.find(person=>person.id===199).locked=true;
  assert.match(decide(view,staffing).reason,/废料库存差 486 \/ 27/);
});
test('同类调岗：优先三天增量，三天相同时不让浮点尾差盖过首日多收的一批',()=>{
  const longer=worldTransferPoolView(76,128,5),earlier=worldTransferPoolView(152,130);
  earlier.state.resources.scrap=2000;
  for(const [view,expected,alternative] of [[longer,'297 / 990','486 / 801'],[earlier,'486 / 990','297 / 990']]){
    const result=decide(view,staffing);
    assert.equal(result.choice?.room,12,api.text(result));
    assert.ok(result.reason.endsWith(`废料库存差 ${expected}`),result.reason);
    view.state.rooms.find(room=>room.id===12).stored=0;
    const fallback=decide(view,staffing);
    assert.ok(fallback.reason.endsWith(`废料库存差 ${alternative}`),fallback.reason);
  }
});
test('同类调岗：已开始的结算不换人，限时增产按生效区间算，直调不扣待命时间',()=>{
  const partial=worldTransferPoolView(80,68.1),boost=worldTransferPoolView(74,180);
  partial.state.lastSettledAt-=300000;
  boost.env.events=[{kind:'production',percent:150,startsAt:boost.serverTime,endsAt:boost.serverTime+600000}];
  for(const view of [partial,boost]){
    const result=decide(view,staffing);
    assert.equal(result.choice?.room,12,api.text(result));
    assert.match(result.reason,/废料库存差 297 \/ 990/);
  }
});
test('同类调岗：整批初筛首选触及本金时改选安全房间，全部越线时不调',()=>{
  const view=worldTransferPoolView();
  const next=scrapReserve=>decide(view,{...staffing,scrapReserve});
  assert.equal(next(1411).choice?.room,12);
  const fallback=next(1412);
  assert.equal(fallback.choice?.room,24,api.text(fallback));
  assert.match(fallback.reason,/废料库存差 297 \/ 801/);
  assert.equal(next(1415).choice,undefined);
});
test('同类调岗：比较不同房间的结算时机，不为高时产动用最低本金，九成仓停止',()=>{
  const view=worldTransferView(),{state}=view;
  const next=(settings={})=>decide(view,{...staffing,scrapReserve:1400,...settings}).choice;
  const target=state.rooms.find(room=>room.id===12);
  assert.equal(next().room,12);
  assert.equal(next({scrapReserve:1422}),undefined);
  assert.equal(next({scrapReserve:1421}).room,12);
  target.stored=0;
  assert.equal(next(),undefined);
  assert.equal(next({scrapReserve:1352}).room,8);
  target.stored=90;
  state.rooms.find(room=>room.id===36).stored=175;
  assert.equal(next().room,36);
  state.resources.scrap=api.model(view).caps.scrap*.9;
  assert.equal(next(),undefined);
});
test('同类调岗：尚未到九成仓但整批卡仓，时产提升也不能代替实际入仓',()=>{
  const view=worldTransferView(),{state}=view;
  state.resources.scrap=Math.floor(api.model(view).caps.scrap*.88);
  const workers=state.residents.filter(person=>[5001,5002].includes(person.roomId));
  for(const [index,person] of workers.entries()){
    person.roomId=index%2?16:20;
    person.stats.end=10;
  }
  const before=api.model(view),forecast=model=>api.forecast(model,{partsReserve:0},null,{});
  assert.equal(decide(view,staffing).choice,undefined);
  state.residents.at(-2).roomId=12;
  const after=api.model(view);
  assert.ok(api.net(after)>api.net(before));
  assert.equal(Math.round(forecast(after).thirdScrap-forecast(before).thirdScrap),-621);
});
test('同类调岗：优先有效装备加成，楼层散热也能使同级岗位增产',()=>{
  const view=worldTransferView(),{state}=view,other=state.residents.at(-1);
  other.locked=false;other.stats.end=8;other.outfitId=6000;
  state.items.push({id:6000,bonus:{end:8}});
  assert.equal(decide(view,staffing).choice.id,200);
  other.locked=true;
  state.rooms.find(room=>room.id===4).level=3;
  state.rooms.find(room=>room.id===12).stored=175;
  assert.equal(decide(syncWorldLevel(view),staffing).choice,undefined);
  state.rooms.find(room=>room.id===11).type='cooling_tower';
  const choice=decide(syncWorldLevel(view),staffing).choice;
  assert.deepEqual([choice.id,choice.from,choice.room],[199,4,12]);
});
test('同类调岗：负净产只在最低库存不下降时逐步恢复，正常净产不放行投料断供',()=>{
  const view=worldTransferView(),{state}=view;
  state.residents.at(-1).roomId=null;
  state.residents.at(-2).stats.end=0;
  const result=decide(view,staffing);
  assert.match(api.text(result),/净废料 -11\.6 → -7\.2\/时/);
  assert.deepEqual(decide(view,{...staffing,scrapReserve:1490}).choice,result.choice);
  const starved=worldTransferView();
  starved.state.resources.scrap=60;
  starved.state.rooms.find(room=>room.id===12).stored=0;
  assert.ok(api.net(api.model(starved))>0);
  const stopped=decide(starved,{...staffing,scrapReserve:0});
  assert.equal(stopped.choice,undefined);assert.match(stopped.reason,/废料曾断供/);
});
test('同类调岗：不等缺粮耗尽，先止住缺口，未达到两成余量不报达标',()=>{
  const view=worldTransferView('diner'),{state}=view;
  const workers=state.residents.filter(person=>[2,6,10].includes(person.roomId));
  state.resources.food=625;
  workers.at(-1).roomId=null;
  workers.at(-2).stats.agi=0;
  workers.at(-3).stats.agi=7;
  const before=api.model(view),forecast=model=>api.forecast(model,{partsReserve:0},null,{});
  assert.equal(forecast(before).reason,'食物在等待期间不足');
  const result=decide(view,staffing);
  assert.equal(result.choice?.id,workers[0].id);
  assert.match(api.text(result),/食物 189\.7 → 202\.9\/时.*缺口/);
  assert.doesNotMatch(result.reason,/恢复 20%/);
  workers[0].roomId=result.choice.room;
  const after=api.model(view);
  assert.ok(after.production.food>=after.demand.food&&after.production.food<after.demand.food*1.2);
  assert.ok(forecast(after).third>0);
  assert.equal(decide(view,staffing).choice,undefined);
});
test('同类调岗：有待命人仍先补位，没有待命人先比较原班增产，不提前借走供给工人',()=>{
  const view=worldTransferView(),{state}=view,worker=state.residents.at(-1);
  worker.locked=false;worker.roomId=null;
  assert.equal(decide(view,staffing).choice.from,null);
  worker.roomId=5;
  assert.equal(decide(view,staffing).choice.from,4);
  state.residents.at(-2).locked=true;
  assert.equal(decide(view,staffing).choice.from,5);
});
test('同类调岗：不足九成仓但已达补库目标，培养优先，空闲时可继续增产',()=>{
  const view=worldTransferView(),{state}=view;
  state.resources.scrap=Math.floor(api.model(view).caps.scrap*.7);
  for(const person of state.residents.filter(person=>person.roomId===4))person.stats.end=10;
  state.residents.at(-2).stats.agi=8;
  const next=training=>decide(view,{...staffing,training}).choice;
  assert.equal(next(true)?.worldDuty?.type,'training');
  assert.equal(next(false)?.room,12);
});
for(const [type,key] of [['diner','food'],['water','water'],['power','power']])test(`同类调岗：${key} 不抽其他岗位也能补到两成余量，达标后停止`,()=>{
  const view=worldTransferView(type),{state}=view,initial=api.model(view);
  const target=initial.demand[key]*1.2;
  assert.ok(initial.production[key]>=initial.demand[key]&&initial.production[key]<target);
  assert.equal(decide(view,{...staffing,optimize:false}).choice,undefined);
  const result=decide(view,staffing),step=result.choice;
  assert.equal(step?.kind,'assign',api.text(result));
  const rooms=state.rooms.filter(room=>room.type===type);
  assert.equal(step.from,rooms[0].id);
  assert.equal(rooms.find(room=>room.id===step.room).level,3);
  const people=state.residents.filter(person=>person.roomId===step.from);
  assert.equal(step.id,people[0].id);
  people[0].roomId=step.room;
  const after=api.model(view);
  assert.ok(after.production[key]>=target);
  assert.equal(after.rooms.find(room=>room.id===step.from).workers,1);
  for(const other of ['power','food','water','scrap','parts'])if(other!==key)assert.equal(after.production[other],initial.production[other]);
  assert.equal(decide(view,staffing).choice,undefined);
});
test('同类调岗：关闭授权、岗位锁定、伤员、保留名单、人工改岗、灾变和库存边界均按新状态判断',()=>{
  const view=worldTransferView(),{state}=view,person=state.residents.at(-2);
  const next=(changes={},record={},mode)=>decide(view,{...staffing,...changes},record,mode).choice;
  assert.equal(next()?.id,199);
  for(const settings of [{worldLife:false},{worldStaff:false},{worldGrowth:false},{optimize:false},{worldPriority:'drone_bay'}])assert.equal(next(settings),undefined);
  assert.equal(next({},{},'off'),undefined);
  for(const record of [{familyReserved:[199]},{campaign:{roles:[{id:199}]}},{campaign:{defenseManual:[199]}},
    {campaign:{trainingRest:[{id:199,at:view.serverTime}]}},{swap:{people:[{id:199}]}}])assert.equal(next({},record),undefined);
  for(const fields of [{locked:true},{hp:89},{away:{}},{training:1},{roomId:5014},{adultAt:view.serverTime+1}]){
    const original={...person};Object.assign(person,fields);assert.equal(next(),undefined);
    Object.assign(person,original);
  }
  person.roomId=5;
  const fresh=next();
  assert.deepEqual([fresh.from,fresh.room],[5,8]);
  person.roomId=4;
  state.resources.water=399;assert.equal(next(),undefined);
  state.resources.water=400;assert.equal(next()?.id,199);
  view.env.disaster={type:'insect_swarm',prepEndsAt:view.serverTime+1000,peakEndsAt:view.serverTime+7200000};
  assert.equal(next(),undefined);
});
test('同类调岗：不挤训练返岗席位，不从末人房或异常房调出，不迁往过热楼层',()=>{
  const view=worldTransferView(),{state}=view;
  const source=state.rooms.find(room=>room.id===4),room=state.rooms.find(room=>room.id===12);
  const next=(record={})=>decide(view,{...staffing,scrapReserve:1400},record).choice;
  assert.equal(next()?.room,12);
  for(const current of [source,room])for(const changes of [{sleeping:true},{unpowered:true},{damaged:true},{craft:{}},{upgradeAt:view.serverTime+600000}]){
    Object.assign(current,changes);assert.equal(next(),undefined);
    for(const key of Object.keys(changes))delete current[key];
    current.upgradeAt=null;
  }
  const neighbor=state.rooms.find(other=>other.id===11);
  neighbor.type='munitions_plant';assert.equal(next(),undefined);neighbor.type='water';
  const worldDuties=state.residents.filter(person=>person.roomId===5001).map(person=>({vaultNo:view.vaultNo,id:person.id,
    origin:12,room:5001,type:'training',stat:'end',base:0}));
  assert.equal(worldDuties.length,6);assert.equal(next({worldDuties}),undefined);
  for(const person of state.residents)if(person.roomId===4&&person.id!==199)person.roomId=null;
  assert.equal(next(),undefined);
});
function confirmSwap(view,record,choice){
  const person=view.state.residents.find(item=>item.id===choice.id);
  assert.equal(person.roomId,choice.from);
  const operation={kind:'assign',targets:[choice.id,choice.room],vaultNo:view.vaultNo,
    before:{worldSwap:choice.worldSwap,room:choice.from,serverTime:view.serverTime}};
  person.roomId=choice.room;
  record.worldSwap=api.swapConfirmed(api.model(view),record,operation);
  return operation;
}
for(const [type,key] of [['power','power'],['diner','food'],['water','water']])test(`满员互换：${key} 与回收同时增产，三次确认后停止，不撤空原房`,()=>{
  const view=worldSwapView(type),record={},initial=api.model(view),original=structuredClone(view);
  const room=view.state.rooms.find(entry=>entry.type===type).id;
  const sequence=[[199,4,null],[200,room,4],[199,null,room]];
  for(const [step,move] of sequence.entries()){
    const result=decide(view,staffing,record),choice=result.choice;
    assert.deepEqual([choice?.id,choice?.from,choice?.room],move,api.text(result));
    assert.equal(choice.worldSwap.step,step);
    if(!step){assert.deepEqual(view,original);assert.deepEqual(record,{});assert.match(result.reason,/24 \/ 72 小时废料库存差 378 \/ 1134/);}
    const operation=confirmSwap(view,record,choice),after=api.model(view);
    assert.ok(after.rooms.filter(row=>[room,4].includes(row.id)).every(row=>row.workers>=5&&row.workers<=6));
    assert.ok(api.net(after)>0);
    for(const resource of ['power','food','water'])assert.ok(after.production[resource]>=after.demand[resource]*1.2);
    if(step!==2){
      assert.deepEqual(api.protected(after,record).sort(),[199,200]);
      assert.equal(record.worldSwap.step,step+1);
      assert.deepEqual(api.swapConfirmed(after,record,operation),record.worldSwap);
    }
    view.serverTime+=60000;view.state.lastSettledAt=view.serverTime;
  }
  const final=api.model(view);
  assert.equal(record.worldSwap,undefined);
  const next=decide(view,staffing,record).choice;
  if(next){
    assert.equal(next.worldSwap,undefined);assert.match(next.reason,/集中同类同级生产岗位/);
    const follow=structuredClone(view);follow.state.residents.find(person=>person.id===next.id).roomId=next.room;
    for(const resource of [key,'scrap'])assert.ok(api.model(follow).production[resource]+1e-9>=final.production[resource]);
  }
  assert.ok(Math.abs(api.net(final)-api.net(initial)-16.8)<1e-9);
  assert.ok(final.production[key]>initial.production[key]);
  assert.equal(final.production.parts,initial.production.parts);
  assert.deepEqual(view.state.resources,original.state.resources);
});
function marginalSwap(stored){
  const view=worldSwapView('water');
  view.state.residents.at(-1).stats.end=1;
  view.state.rooms.find(room=>room.id===4).stored=stored;
  return view;
}
test('满员互换：待命两次结算后凑不满第 20 批就不离岗，相邻可行方案仍走完三步',()=>{
  for(const stored of [31,32,33,33.599])assert.equal(decide(marginalSwap(stored),staffing).choice,undefined,String(stored));
  for(const stored of [33.6,34]){
    const view=marginalSwap(stored),record={};
    for(const step of [0,1,2]){
      const result=decide(view,staffing,record);
      assert.equal(result.choice?.worldSwap?.step,step,api.text(result));
      assert.match(result.reason,/24 \/ 72 小时废料库存差 0 \/ 189/);
      confirmSwap(view,record,result.choice);
    }
    assert.deepEqual(view.state.residents.slice(-2).map(person=>person.roomId),[3,4]);
    assert.equal(record.worldSwap,undefined);
  }
});
test('满员互换：面板按等待后的整批分别重算 24、72 小时，不把时间写入操作标识',()=>{
  const view=worldSwapView('water'),room=view.state.rooms.find(item=>item.id===4);
  room.stored=90;
  const first=decide(view,staffing);
  assert.match(api.text(first),/剩余.*20 分钟.*24 \/ 72 小时废料库存差 378 \/ 1323/);
  room.stored=80;
  const second=decide(view,staffing);
  assert.match(api.text(second),/24 \/ 72 小时废料库存差 378 \/ 1134/);
  assert.deepEqual(first.choice,second.choice);
});
test('满员互换：剩余时间跨过一个结算点才扣下一轮，接岗后不再扣回收产量',()=>{
  const view=marginalSwap(34),record={},start=view.serverTime,room=view.state.rooms.find(item=>item.id===4);
  confirmSwap(view,record,decide(view,staffing,record).choice);
  room.stored=32;
  const at=elapsed=>{
    view.serverTime=view.state.lastSettledAt=start+elapsed;
    return decide(view,staffing,record);
  };
  const cancelled=at(599999);
  assert.equal(cancelled.choice,undefined);assert.ok(cancelled.cancelWorldSwap);
  const next=at(600000);
  assert.match(next.reason,/剩余.*10 分钟.*废料库存差 0 \/ 189/);
  assert.deepEqual(at(660000).choice,next.choice);
  confirmSwap(view,record,next.choice);
  room.stored=31;
  const last=at(660000);
  assert.equal(last.choice?.worldSwap?.step,2);
  assert.match(last.reason,/剩余.*9 分钟.*废料库存差 0 \/ 189/);
  room.stored=30;
  assert.ok(at(660000).cancelWorldSwap);
});
test('满员互换：已开始的结算沿用当前排班，限时增产只计入生效的待命区间',()=>{
  const offset=marginalSwap(33.6),boost=marginalSwap(30);
  offset.state.lastSettledAt-=300000;
  boost.env.events=[{kind:'production',percent:150,startsAt:boost.serverTime,endsAt:boost.serverTime+600000}];
  for(const [view,threshold] of [[offset,33.88],[boost,30.1]]){
    assert.equal(decide(view,staffing).choice,undefined);
    view.state.rooms.find(room=>room.id===4).stored=threshold;
    assert.equal(decide(view,staffing).choice?.worldSwap?.step,0);
  }
});
test('满员互换：首选组扣掉等待后没有整批收益，改选仍能多收一批的回收站',()=>{
  const view=worldSwapPoolView();
  for(const person of view.state.residents)if(person.roomId===4&&person.id!==199)person.locked=true;
  const result=decide(view,staffing);
  assert.equal(result.choice?.worldSwap?.scrap,8,api.text(result));
  assert.equal(result.choice.id,8);
  assert.match(result.reason,/废料库存差 0 \/ 189/);
});
test('满员互换：六组更高时产没有整批增量，不挤掉另一间可多收一批的候选',()=>{
  const view=worldSwapPoolView(34,34);
  for(const person of view.state.residents)if(person.roomId===4)person.happiness=99;
  const snapshot=structuredClone(view),result=decide(view,staffing);
  assert.equal(result.choice?.worldSwap?.scrap,8,api.text(result));
  assert.match(result.reason,/废料库存差 0 \/ 189/);
  assert.deepEqual(view,snapshot);
  view.state.rooms.reverse();view.state.residents.reverse();
  assert.deepEqual(decide(view,staffing).choice,result.choice);
});
test('满员互换：先比 72 小时增量，相同时优先让 24 小时已多收的组合进入复算',()=>{
  for(const [first,second,end,expected] of [[40,120,2,'0 / 378'],[34,80,1,'189 / 189']]){
    const view=worldSwapPoolView(first,second);
    view.state.residents.at(-1).stats.end=end;
    const result=decide(view,staffing);
    assert.equal(result.choice?.worldSwap?.scrap,8,api.text(result));
    assert.ok(result.reason.endsWith(`废料库存差 ${expected}`),result.reason);
  }
});
test('满员互换：初筛计入已开始的结算和限时倍率，不能用立即接岗的进度排满四席',()=>{
  const partial=worldSwapPoolView(33.6,33.88),boost=worldSwapPoolView(30,30.1);
  partial.state.lastSettledAt-=300000;
  boost.env.events=[{kind:'production',percent:150,startsAt:boost.serverTime,endsAt:boost.serverTime+600000}];
  for(const view of [partial,boost]){
    const result=decide(view,staffing);
    assert.equal(result.choice?.worldSwap?.scrap,8,api.text(result));
    assert.match(result.reason,/废料库存差 0 \/ 189/);
  }
});
test('满员互换：四组首日多一批但三天卡仓，改选管家能多收的另一站',()=>{
  const view=worldSwapPoolView(80,34),{state}=view;
  state.resources.scrap=36954;state.handies=[{floor:4}];state.lastSettledAt-=60000;
  const snapshot=structuredClone(view),result=decide(view,staffing);
  assert.deepEqual([result.choice?.id,result.choice?.worldSwap?.scrap,result.choice?.worldSwap?.supplier],[8,8,200]);
  assert.match(result.reason,/废料库存差 0 \/ 176/);
  assert.deepEqual(view,snapshot);
  state.residents.find(person=>person.id===8).locked=true;
  assert.equal(decide(view,staffing).choice,undefined);
});
test('满员互换：卡仓复算沿用本期排班，限时增产不能提前算给尚未接岗的工人',()=>{
  const view=worldSwapPoolView(80,34),{state}=view;
  state.resources.scrap=37262;state.handies=[{floor:2}];state.lastSettledAt-=60000;
  view.env.events=[{kind:'production',percent:150,startsAt:view.serverTime,endsAt:view.serverTime+1200000}];
  const result=decide(view,staffing);
  assert.equal(result.choice?.worldSwap?.scrap,8,api.text(result));
  assert.match(result.reason,/废料库存差 0 \/ 60/);
  state.residents.find(person=>person.id===8).locked=true;
  assert.match(decide(view,staffing).reason,/废料库存差 189 \/ 54/);
});
test('满员互换：其他手动站的不同大小整批也占仓，按全所实际入仓差选站',()=>{
  const view=worldSwapPoolView(80,34),{state}=view;
  Object.assign(state.rooms.find(room=>room.id===12),{level:1,stored:45});
  for(const person of state.residents.filter(row=>row.roomId>=5001).slice(0,4)){
    person.roomId=12;person.locked=true;person.stats.end=0;
  }
  state.resources.scrap=33993;state.lastSettledAt-=60000;
  const result=decide(syncWorldLevel(view),staffing);
  assert.equal(result.choice?.worldSwap?.scrap,8,api.text(result));
  assert.match(result.reason,/废料库存差 0 \/ 99/);
});
test('满员互换：等价人选只占一个名额，按本人资格和整段最低库存挑选',()=>{
  const view=worldSwapPoolView(66,40);
  for(const person of view.state.residents)if(person.roomId===4)person.stats.per=10;
  const next=(scrapReserve,record)=>decide(view,{...staffing,scrapReserve},record).choice;
  assert.equal(next(28941)?.id,4);
  assert.equal(next(28941,{familyReserved:[4]})?.id,5);
  assert.equal(next(28942)?.worldSwap?.scrap,8);
  assert.equal(next(28951),undefined);
  view.state.residents.reverse();
  assert.equal(next(28941)?.id,4);
  assert.equal(next(28942)?.id,8);
});
test('满员互换：同站同损失的六组都过不了待命底线时，剩余名额留给另一站',()=>{
  const view=worldSwapPoolView(80,34),original=structuredClone(view);
  const next=(scrapReserve,settings={})=>decide(view,{...staffing,scrapReserve,...settings});
  const first=next(28947);
  assert.equal(first.choice?.worldSwap?.scrap,4);
  assert.match(first.reason,/废料库存差 189 \/ 189/);
  for(const result of [next(28948),next(28957),next(28628,{steelTarget:1})]){
    assert.equal(result.choice?.worldSwap?.scrap,8,api.text(result));
    assert.match(result.reason,/废料库存差 0 \/ 189/);
  }
  assert.equal(next(28958).choice,undefined);
  assert.deepEqual(view,original);
  view.state.rooms.reverse();view.state.residents.reverse();
  assert.equal(next(28948).choice?.worldSwap?.scrap,8);
  assert.deepEqual(next(28947).choice,first.choice);
});
test('满员互换：六种离岗损失均会跌破待命底线时，不挤掉第七组安全人选',()=>{
  const view=worldSwapStandbyView(),snapshot=structuredClone(view);
  const next=(scrapReserve,steelTarget=0)=>decide(view,{...staffing,scrapReserve,steelTarget});
  const first=next(28950);
  assert.equal(first.choice?.id,199);
  assert.match(first.reason,/废料库存差 189 \/ 189/);
  for(const result of [next(28951),next(28960),next(28631,1)]){
    const swap=result.choice?.worldSwap;
    assert.deepEqual([swap?.scrap,swap?.recycler,swap?.supplier],[8,8,200],api.text(result));
    assert.match(result.reason,/废料库存差 0 \/ 189/);
  }
  assert.equal(next(28961).choice,undefined);
  assert.deepEqual(view,snapshot);
  view.state.rooms.reverse();view.state.residents.reverse();
  assert.equal(next(28951).choice?.id,8);
});
test('满员互换：待命初筛按本期排班和限时倍率算，确定越线的离岗组不消耗全所复核名额',()=>{
  const view=worldSwapStandbyView(94);
  view.env.events=[{kind:'production',percent:150,startsAt:view.serverTime,endsAt:view.serverTime+600000}];
  for(const [elapsed,limit] of [[0,28952],[60000,28955]]){
    view.state.lastSettledAt=view.serverTime-elapsed;
    const model=api.model(view),policy=api.policy({...staffing,scrapReserve:limit+1},{},null,model.now,model.now,model);
    const life=api.life(model,policy,{},api.works(model),'production'),preview={};
    const result=api.develop(model,policy,{},'auto','production',preview);
    assert.equal(new Set(life.movers.filter(entry=>entry.source.id===4).map(entry=>entry.loss)).size,6);
    const checked=[];
    const options=api.swapOptions(model,life,{},new Set(),policy,1200000,swap=>{checked.push(swap.recycler);return true;},preview.plan);
    assert.deepEqual(checked,[8]);
    assert.equal(options.length,1);
    assert.equal(result.choice?.id,8,api.text(result));
    assert.equal(decide(view,{...staffing,scrapReserve:limit}).choice?.id,199);
  }
});
test('满员互换：同站离岗损失不同，不能因高损失人选失败而放弃整间回收站',()=>{
  const view=worldSwapView('water'),{residents}=view.state;
  const weaker=residents.find(person=>person.id===4);
  weaker.locked=false;weaker.stats.per=1;
  residents.at(-2).stats.end=3;
  for(const [index,person] of residents.filter(person=>person.roomId===3).entries()){
    person.locked=false;person.stats.per=person.id===200?0:index+5;person.stats.end=person.id===200?2:10;
  }
  const next=scrapReserve=>decide(view,{...staffing,scrapReserve});
  assert.equal(next(28911).choice?.id,199);
  for(const keep of [28912,28918]){
    const result=next(keep),swap=result.choice?.worldSwap;
    assert.deepEqual([swap?.scrap,swap?.recycler,swap?.supplier],[4,4,200],api.text(result));
    assert.match(result.reason,/废料库存差 0 \/ 189/);
  }
  assert.equal(next(28919).choice,undefined);
  weaker.locked=true;
  assert.equal(next(28912).choice,undefined);
});
test('满员互换：待命底线筛出的替补确认后不再改选，复核失败只停后续',()=>{
  const view=worldSwapPoolView(80,34),record={};
  const next=scrapReserve=>decide(view,{...staffing,scrapReserve},record);
  const first=next(28948).choice;
  assert.equal(first?.worldSwap?.scrap,8);
  confirmSwap(view,record,first);
  assert.equal(next(28947).choice?.room,8);
  const stopped=next(28958);
  assert.ok(stopped.cancelWorldSwap);assert.equal(stopped.choice,undefined);
  assert.equal(view.state.residents.find(person=>person.id===8).roomId,null);
});
test('满员互换：200 人满编、3240 种配对只复算四组，后两轮只复核已确认的组合',()=>{
  const view=worldSwapPoolView(),{state}=view,record={};
  const rooms=state.rooms.filter(room=>['power','diner','water'].includes(room.type)||[4,8,12].includes(room.id));
  for(const [index,person] of state.residents.slice(2).entries()){
    const room=rooms[Math.floor(index/6)],scrap=room.type==='scrap';
    person.roomId=room.id;person.locked=false;
    Object.assign(person.stats,{end:scrap?0:1,str:scrap?10:0,per:scrap?10:0,agi:scrap?10:0});
  }
  for(const step of [0,1,2]){
    const model=api.model(view),policy=api.policy(staffing,record,null,model.now,model.now,model);
    const life=api.life(model,policy,record,api.works(model),'production');
    const hot=new Set(model.floors.filter(row=>row.heat>row.cooling).map(row=>row.floor));
    if(!step){
      const recyclers=life.movers.filter(entry=>entry.source.type==='scrap').length;
      assert.equal(recyclers*(life.movers.length-recyclers),3240);
      const rejected=[];
      const blocked=api.swapOptions(model,life,record,hot,policy,1200000,swap=>{rejected.push(swap.scrap);return false;});
      assert.deepEqual(blocked,[]);
      assert.deepEqual(rejected.sort((left,right)=>left-right),[4,8,12]);
      const attempts=[];
      const fallback=api.swapOptions(model,life,record,hot,policy,1200000,swap=>{attempts.push(swap.scrap);return swap.scrap!==12;});
      assert.deepEqual(attempts,[12,8,8,8]);
      assert.equal(fallback.length,3);
    }
    const checked=[];
    const options=api.swapOptions(model,life,record,hot,policy,1200000-step*60000,swap=>{checked.push(swap);return true;});
    assert.equal(checked.length,step?0:4);
    assert.equal(options.length,step?1:4);
    if(!step)assert.equal(new Set(options.map(option=>option.swap.supply)).size,4);
    else assert.deepEqual(options[0].swap,record.worldSwap);
    const result=decide(view,staffing,record);
    assert.equal(result.choice?.worldSwap?.scrap,12,api.text(result));
    confirmSwap(view,record,result.choice);
    view.serverTime+=60000;state.lastSettledAt=view.serverTime;
  }
  assert.equal(record.worldSwap,undefined);
});
test('满员互换：首步确认后新候选即使更优也不能换人，原组合不再增产则停止',()=>{
  const view=worldSwapPoolView(),record={};
  const first=decide(view,staffing,record).choice;
  assert.equal(first?.worldSwap?.scrap,8);
  confirmSwap(view,record,first);
  view.state.rooms.find(room=>room.id===4).stored=80;
  const second=decide(view,staffing,record).choice;
  assert.deepEqual([second.id,second.room,second.worldSwap.recycler],[200,8,8]);
  view.state.rooms.find(room=>room.id===8).stored=31;
  const stopped=decide(view,staffing,record);
  assert.equal(stopped.choice,undefined);assert.ok(stopped.cancelWorldSwap);
});
test('满员互换：只有最终有收益不够，临时离岗的食水电、废料投料和返岗席位也要安全',()=>{
  const view=worldSwapView(),{state}=view;
  const next=(changes={},record={})=>decide(view,{...staffing,...changes},record).choice?.worldSwap;
  assert.ok(next());
  for(const changes of [{optimize:false},{worldStaff:false},{worldLife:false},{worldPriority:'drone_bay'},{scrapReserve:28912}])assert.equal(next(changes),undefined);
  assert.ok(next({scrapReserve:28911}));
  for(const record of [{familyReserved:[199]},{campaign:{roles:[{id:200}]}},{swap:{people:[{id:199}]}}])assert.equal(next({},record),undefined);
  const trainee=state.residents.find(person=>person.roomId===5001);
  const duty={vaultNo:view.vaultNo,id:trainee.id,room:5001,type:'training',stat:'end',base:0};
  for(const origin of [2,4])assert.equal(next({},{worldDuties:[{...duty,origin}]}),undefined);
  assert.ok(next({},{worldDuties:[{...duty,origin:12}]}));
  state.resources.food=399;assert.equal(next(),undefined);state.resources.food=1500;
  state.residents.at(-2).stats.agi=0;state.residents.at(-1).stats.agi=10;
  assert.equal(next(),undefined);
});
test('满员互换：首步后手动变更、撤权、过期、换人、锁定、损坏、灾变和收益反转均放弃旧计划',()=>{
  const initial=worldSwapView(),record={};
  const start=decide(initial,staffing,record).choice;
  assert.ok(start?.worldSwap);confirmSwap(initial,record,start);
  for(const change of [view=>view.state.residents.at(-2).roomId=5,view=>view.state.residents.at(-1).locked=true,
    view=>view.state.residents.at(-2).hp=89,view=>view.state.rooms.find(room=>room.id===4).damaged=true,
    view=>view.state.residents.at(-1).stats.end=0,view=>view.serverTime+=1200001,view=>view.vaultNo++,
    view=>view.state.resources.water=399,view=>view.state.residents.find(person=>person.roomId===5001).roomId=4,
    view=>view.env.disaster={type:'insect_swarm',prepEndsAt:view.serverTime+1000,peakEndsAt:view.serverTime+7200000}]){
    const view=structuredClone(initial);change(view);
    const result=decide(view,staffing,record);
    assert.equal(result.choice,undefined,String(change));assert.ok(result.cancelWorldSwap,String(change));
  }
  for(const changes of [{worldStaff:false},{worldLife:false},{optimize:false},{worldPriority:'drone_bay'}]){
    const result=decide(initial,{...staffing,...changes},record);
    assert.equal(result.choice,undefined);assert.ok(result.cancelWorldSwap);
  }
  assert.equal(decide(initial,staffing,{...record,familyReserved:[199]}).choice,undefined);
  assert.equal(decide(initial,staffing,record).choice.id,200);
});
test('满员互换：原单必须匹配本所、人员、源岗、目标和当前步骤，不能复活已取消的后续步骤',()=>{
  const view=worldSwapView(),record={};
  const first=confirmSwap(view,record,decide(view,staffing,record).choice);
  const saved=structuredClone(record);
  view.serverTime+=60000;view.state.lastSettledAt=view.serverTime;
  const second=confirmSwap(view,record,decide(view,staffing,record).choice),current=api.model(view);
  assert.equal(api.swapMatches(first),true);assert.equal(api.swapMatches(second),true);
  for(const change of [op=>op.kind='collect',op=>op.vaultNo++,op=>op.targets[0]++,op=>op.targets[1]++,
    op=>op.before.room=null,op=>op.before.worldDuty={},op=>op.before.campaign={},op=>op.before.serverTime=saved.worldSwap.at-1,
    op=>op.before.worldSwap.step=3,op=>op.before.worldSwap.type='scrap',op=>op.before.worldSwap.supply=4]){
    const invalid=structuredClone(second);
    change(invalid);
    assert.equal(api.swapMatches(invalid),false,String(change));
    assert.deepEqual(api.swapConfirmed(current,saved,invalid),saved.worldSwap);
  }
  assert.equal(api.swapConfirmed(current,{},second),undefined);
  assert.deepEqual(api.swapConfirmed(current,record,first),record.worldSwap);
  assert.equal(api.swapConfirmed({...current,now:second.before.serverTime-1},saved,second)?.step,1);
  for(const [id,type] of [[2,'water'],[4,'diner']]){
    const changed=structuredClone(view);changed.state.rooms.find(room=>room.id===id).type=type;
    assert.equal(api.swapConfirmed(api.model(changed),saved,second),undefined);
    assert.ok(decide(syncWorldLevel(changed),staffing,record).cancelWorldSwap);
  }
});
test('满员互换：第二步不延长首单的 20 分钟期限，临时席位被预留则终止',()=>{
  const view=worldSwapView(),record={},start=view.serverTime;
  confirmSwap(view,record,decide(view,staffing,record).choice);
  const duty={vaultNo:view.vaultNo,id:view.state.residents.find(person=>person.roomId===5001).id,room:5001,type:'training',stat:'end',base:0};
  const reserved=origin=>decide(view,staffing,{...record,worldDuties:[{...duty,origin}]});
  assert.ok(reserved(4).cancelWorldSwap);
  view.serverTime=view.state.lastSettledAt=start+600000;
  const saved=structuredClone(record),second=confirmSwap(view,record,decide(view,staffing,record).choice);
  assert.equal(record.worldSwap.at,start);assert.ok(reserved(2).cancelWorldSwap);
  view.serverTime=view.state.lastSettledAt=start+1199999;
  assert.equal(decide(view,staffing,record).choice.worldSwap.step,2);
  view.serverTime=view.state.lastSettledAt=start+1200000;
  assert.equal(api.swapConfirmed(api.model(view),saved,second),undefined);
  assert.ok(decide(view,staffing,record).cancelWorldSwap);
});
test('满员互换：绑定原请求、成功回执与回执之后的新快照，不能只看当前岗位',()=>{
  const view=worldSwapView(),record={},before=structuredClone(view);
  const pending=confirmSwap(view,record,decide(view,staffing,record).choice);
  const request={idempotencyKey:'swap-request-1',action:{type:'assign',residentId:199,roomId:null}};
  pending.id='swap-1';pending.lifecycle={phase:'request-bound',requestKey:request.idempotencyKey};
  const proof=api.swapProof(pending,200,request,{view});
  assert.ok(proof);
  for(const [status,original,body] of [[500,request,{view}],[200,request,{view,code:'retry'}],[200,request,{view:before}],
    [200,request,{view:{...view,vaultNo:78}}],[200,request,{view:{...view,serverTime:view.serverTime-1}}],
    [200,{...request,idempotencyKey:'other-key'},{view}],[200,{...request,action:{...request.action,roomId:2}},{view}]])
    assert.equal(api.swapProof(pending,status,original,body),null);
  const after=api.model(view);
  pending.result={status:200,outcome:'ok',responseFinishedAt:1000,proof};
  assert.ok(api.swapSettled(pending,after,1000));
  assert.equal(api.swapSettled(pending,after,999),false);
  assert.equal(api.swapSettled(pending,api.model(before),1001),false);
  for(const change of [op=>delete op.result.proof,op=>op.result.proof.room=4,op=>op.result.proof.id++,op=>op.result.proof.at++,
    op=>op.result.proof.vaultNo++,op=>op.id='different',op=>op.lifecycle.requestKey='other-key',op=>op.result.outcome='network-error']){
    const invalid=structuredClone(pending);change(invalid);
    assert.equal(api.swapSettled(invalid,after,1001),false,String(change));
  }
});
test('满员互换：房间事件、灾后补库或训练归位打断时不能保留旧步骤',()=>{
  const view=worldSwapView(),record={};
  confirmSwap(view,record,decide(view,staffing,record).choice);
  const room=view.state.rooms.find(item=>item.id===4);
  room.incident={kind:'fire'};assert.ok(decide(view,staffing,record).cancelWorldSwap);room.incident=null;
  view.state.resources.food=399;
  assert.ok(decide(view,staffing,{...record,vaultNo:view.vaultNo,worldPeakEndsAt:view.serverTime-1000}).cancelWorldSwap);
  view.state.resources.food=1500;
  const trainee=view.state.residents.find(person=>person.roomId===5001);
  trainee.stats.end=10;trainee.locked=false;
  const worldDuties=[{vaultNo:view.vaultNo,id:trainee.id,room:5001,type:'training',stat:'end',base:8,origin:12}];
  const policy={...staffing,training:true};
  assert.ok(decide(view,policy,{...record,worldDuties}).cancelWorldSwap);
  assert.equal(decide(view,policy,{worldDuties}).choice.id,trainee.id);
});
const portConfig={...staffing,worldClaims:true,build:true,scrapLimit:1000,worldPriority:'drone_bay'};
function portRecoveryView(scrap=1300){
  const view=worldEconomyView(true);
  view.state.resources.scrap=scrap;
  view.state.residents.at(-2).stats.end=5;
  view.state.rooms.find(room=>room.id===12).stored=90;
  return view;
}
test('首格联动：同速不同整批进度，先保住开工后 72 小时最低库存，再重新选值班人',()=>{
  const view=portRecoveryView(),record={},before=structuredClone(view);
  const first=decide(view,portConfig,record);
  assert.deepEqual([first.choice?.kind,first.choice?.id,first.choice?.room],['assign',199,12]);
  assert.deepEqual(first.keepHome,[199,200]);assert.match(api.text(first),/无人机港.*72 小时.*152/);
  assert.deepEqual(view,before);assert.deepEqual(record,{});
  const slower=structuredClone(view);slower.state.residents.at(-2).roomId=8;
  assert.equal(decide(slower,portConfig).choice,undefined);
  confirmShift(view,record,first.choice);
  const next=decide(view,portConfig,record);
  assert.equal(next.choice?.type,'drone_bay');assert.deepEqual(next.keepHome,[200]);
  assert.equal(api.allow(next.choice,api.model(view),portConfig,record,null,view.serverTime),'');
  view.state.residents.at(-1).locked=true;
  assert.equal(decide(view,portConfig,record).choice,undefined);
});
test('首格联动：临界本金、换人、房间顺序及异常房均按新快照复核',()=>{
  const view=portRecoveryView(1352),{state}=view;
  state.rooms.find(room=>room.id===12).stored=0;
  state.residents.at(-2).roomId=8;
  assert.equal(decide(view,portConfig).choice,undefined);
  state.resources.scrap++;assert.equal(decide(view,portConfig).choice?.type,'drone_bay');
  state.resources.scrap=1300;state.residents.at(-2).roomId=null;
  state.residents.at(-2).stats.end=0;state.residents.at(-1).stats.end=5;
  state.rooms.find(room=>room.id===12).stored=90;
  state.rooms.reverse();
  const next=decide(view,portConfig);
  assert.deepEqual([next.choice.id,next.choice.room],[200,12]);assert.deepEqual(next.keepHome,[200,199]);
  state.rooms.find(room=>room.id===12).damaged=true;
  assert.notEqual(decide(view,portConfig).choice?.room,12);
});
test('首格联动：不抢最后一人，赤字可分步恢复，关闭建设后不再预占岗位',()=>{
  const view=worldEconomyView(true),record={};
  const next=(changes={})=>decide(view,{...portConfig,...changes},record);
  const first=next();assert.equal(first.choice?.id,199);confirmShift(view,record,first.choice);
  assert.equal(next().choice,undefined);assert.match(api.text(next()),/值班/);
  const free=next({build:false});assert.equal(free.choice?.id,200);assert.ok(!free.keepHome?.length);
  assert.equal(next({worldPriority:'battery_bank'}).choice?.id,200);
  for(const key of ['worldLife','worldStaff','optimize','worldGrowth'])assert.equal(next({build:false,[key]:false}).choice,undefined);
  view.state.resources.water=399;assert.equal(next({build:false}).choice,undefined);
});
test('首格联动：额度、科技、本金和人员保护独立复核，不因预估收入放行建设',()=>{
  const view=portRecoveryView(1500),record={};
  const next=(settings={})=>decide(view,{...portConfig,...settings},record);
  assert.equal(decide(view,portConfig,{familyReserved:[199,200]}).choice,undefined);
  assert.equal(decide(view,portConfig,{caravan:{pending:{id:'open',cost:{scrap:2,parts:1}}}}).choice,undefined);
  confirmShift(view,record,next().choice);
  assert.match(api.text(next({scrapLimit:999})),/额度.*999/);
  record.constructionLedger=[{id:'spent',at:view.serverTime,scrap:1,parts:0}];
  assert.match(api.text(next()),/剩余.*999/);assert.equal(next().keepHome?.length||0,0);
  record.constructionLedger=[];
  assert.equal(next({scrapReserve:501}).choice,undefined);
  assert.equal(next({steelTarget:2}).choice,undefined);
  view.env.unlockedTechs=[];assert.match(api.text(next()),/tech_drone_network/);
});
test('首格联动：施工中和完工空岗保护唯一候选，有替补、取消目标或关闭补岗时不占人',()=>{
  const view=worldGrowthView(),{state}=view;
  for(const person of state.residents)person.locked=person.id!==200;
  const next=(settings={})=>decide(view,{...portConfig,worldLife:false,...settings});
  assert.deepEqual(next().keepHome,[200]);
  const port={...state.rooms[0],id:4000,type:'drone_bay',floor:25,col:6,width:1,level:1,builtAt:view.serverTime+600000};
  state.rooms.push(port);assert.deepEqual(next().keepHome,[200]);
  assert.ok(!next({worldPriority:undefined}).keepHome?.length);assert.ok(!next({worldStaff:false}).keepHome?.length);
  state.residents.at(-2).locked=false;state.residents.at(-2).roomId=null;
  assert.ok(!next().keepHome?.length);
  state.residents.at(-2).locked=true;port.builtAt=view.serverTime;syncWorldLevel(view);
  const ready=next();assert.equal(ready.choice?.room,4000);assert.deepEqual(ready.keepHome,[200]);
  state.residents.at(-1).roomId=4000;assert.equal(next().slots,4);assert.ok(!next().keepHome?.length);
});
test('大世界经济：废料已负增长也能逐人恢复，首次补岗不要求独力填平缺口',context=>{
  const view=worldEconomyView(true),before=structuredClone(view);
  assert.ok(api.net(api.model(view))<0);
  const idle=simulate(view,{...staffing,optimize:false}),active=simulate(view,staffing);
  context.diagnostic(JSON.stringify({idle:scrapSeries(idle),active:scrapSeries(active)}));
  assert.deepEqual(view,before);
  assert.deepEqual(idle.actions,[]);
  assert.deepEqual(active.actions,[[0,'assign',199],[1,'assign',200]]);
  for(const [index,sample] of active.samples.entries()){
    assert.ok(sample.scrap>idle.samples[index].scrap);
    assert.ok(sample.parts>=idle.samples[index].parts);
    for(const key of ['power','water','food'])assert.equal(sample[key],idle.samples[index][key]);
  }
});
test('大世界经济：赤字只放行增产补岗，逐次复核供给、健康、保留与授权',()=>{
  const view=worldEconomyView(true),{state}=view;
  state.resources.scrap=100;
  const next=(changes={},record={},mode)=>decide(view,{...staffing,...changes},record,mode);
  const first=next();
  assert.match(api.text(first),/净废料 -15\.6 → -7\.2/);
  assert.equal(first.choice.id,199);
  for(const settings of [{worldGrowth:false},{worldStaff:false},{worldLife:false},{optimize:false}])assert.equal(next(settings).choice,undefined);
  assert.equal(next({},{},'off').choice,undefined);
  assert.equal(next({},{caravan:{pending:{id:'pending',cost:{scrap:2,parts:1}}}}).choice,undefined);
  assert.equal(next({},{familyReserved:[199,200]}).choice,undefined);
  state.residents.at(-2).roomId=first.choice.room;
  assert.match(api.text(next()),/净废料 -7\.2 → 1\.2/);
  const last=state.residents.at(-1);
  for(const fields of [{locked:true},{away:{}},{hp:89}]){
    const before={...last};Object.assign(last,fields);
    assert.equal(next().choice,undefined);
    Object.assign(last,before);
  }
  state.resources.water=399;
  assert.equal(next().choice,undefined);
});
test('大世界经济：无待命人时仅在六成仓以下借用富余供给岗，不能抽走最后一名在家工人',()=>{
  const view=worldEconomyView(true),{state}=view,person=state.residents.at(-2);
  state.residents.at(-1).locked=true;
  person.roomId=5;
  const next=()=>decide(view,staffing).choice;
  const first=next();
  assert.deepEqual([first.id,first.from,first.room],[199,5,8]);
  state.resources.scrap=Math.ceil(api.model(view).caps.scrap*.6);
  assert.equal(next(),undefined);
  state.resources.scrap=1500;
  for(const worker of state.residents)if(worker.roomId===5&&worker!==person)worker.away={};
  assert.equal(next(),undefined);
});
test('大世界经济：不依赖房间排列，不挪用预留或在途费用，已停产的高收益房不能参加排序',()=>{
  const view=worldEconomyView(),{state}=view;
  const next=(changes={},record={})=>decide(view,{...config,...changes},record);
  assert.match(api.text(next()),/24 \/ 72 小时废料库存差 -195 \/ 840/);
  state.rooms.reverse();
  assert.equal(next().choice.id,8);
  assert.equal(next({scrapLimit:599}).choice,undefined);
  assert.equal(next({scrapReserve:2401}).choice,undefined);
  assert.equal(next({},{constructionLedger:[{id:'old',at:view.serverTime-1,scrap:1,parts:0}]}).choice,undefined);
  state.rooms.find(room=>room.id===8).upgradeAt=view.serverTime+600000;
  assert.equal(next().choice.id,4);
});
