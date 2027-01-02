import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
const extract=name=>source.match(new RegExp(`^  function ${name}\\([^]*?^  }`,'m'))[0];
const numbers=source.match(/^  function nonnegativeSafeInt\(.+$/m)[0];
const api=vm.runInNewContext(numbers+'\n'+['shelterRecipe','shelterIndustryEnabled','shelterIndustryBatch','shelterReserves',
  'shelterContinuousDigProject','shelterConstructionAllowance','shelterConstructionPolicy',
  'shelterConstructionSpent','shelterConstructionBudgetCalendar','shelterUsesStockBudget','shelterConstructionBalance','shelterConstructionAvailable'].map(extract).join('\n')+
  '\n({project:shelterContinuousDigProject,allow:shelterConstructionAllowance,policy:shelterConstructionPolicy,available:shelterConstructionAvailable})',{
    shelterResources:{scrap:'废料',parts:'零件'},
    shelterConstructionCommitments:state=>state.commitments||{scrap:0,parts:0},
  });
const config={build:false,upgrade:false,dig:true,budgetMode:'daily',scrapLimit:0,partsLimit:0,scrapReserve:0,partsReserve:0};
const model=()=>({state:{depth:50,digging:null,resources:{scrap:100000}}});

test('持续下挖按当前库存准入，不需要空岗、人口增长、填满楼层或日额度',()=>{
  const m=model(),c=api.project(m,config);assert.equal(c.floor,51);assert.equal(c.continuousDig,true);
  assert.equal(api.project(m,{...config,scrapReserve:999999}),null);
  assert.equal(api.allow(c,m,config,{},null,0),'');
  m.state.resources.scrap=c.cost.scrap;assert.equal(api.allow(c,m,config,{},null,0),'');
  m.state.resources.scrap--;assert.ok(api.allow(c,m,config,{},null,0));
});
test('大世界：持续下挖、规划与提交只扣一次设置、未决订单和缺件投料，库存变化立即重算',()=>{
  const current=model(),settings={...config,steelTarget:10,scrapReserve:200,partsReserve:5};
  const state={commitments:{scrap:20,parts:1}},stock=current.state.resources;
  current.now=100;current.state.rooms=[{type:'smelter',builtAt:0,upgradeAt:null}];stock.parts=26;
  const policy=api.policy(settings,state,null,0,0,current),project=api.project(current,policy);
  assert.equal(policy.scrapReserve,3820);assert.equal(policy.partsReserve,126);
  stock.scrap=project.cost.scrap+3820;
  assert.equal(api.project(current,policy).floor,51);assert.equal(api.allow(project,current,settings,state,null,0),'');
  stock.scrap--;assert.equal(api.project(current,policy),null);assert.match(api.allow(project,current,settings,state,null,0),/预留/);
  stock.parts++;assert.equal(api.project(current,policy).floor,51);
  current.state.rooms.push({type:'workshop',builtAt:0,upgradeAt:null});assert.equal(api.project(current,policy),null);
  stock.parts=126;assert.equal(api.project(current,policy).floor,51);
  stock.parts=NaN;assert.equal(api.project(current,policy),null);
});
test('大世界：建造、制作与商队使用同一可用余额，日额仍独立核对',()=>{
  const current=model(),settings={...config,build:true,steelTarget:2,scrapReserve:10,partsReserve:3,budgetMode:'stock'};
  const state={commitments:{scrap:20,parts:2}},project={kind:'build',cost:{scrap:200,parts:5}};
  Object.assign(current.state.resources,{scrap:870,parts:34});
  const available=api.available(current,settings,state,null,0);
  assert.equal(available.scrap,200);assert.equal(available.parts,5);
  assert.equal(api.allow(project,current,settings,state,null,0),'');
  assert.match(api.allow(project,current,{...settings,budgetMode:'daily'},state,null,0),/额度/);
  for(const key of ['scrap','parts']){
    current.state.resources[key]--;assert.match(api.allow(project,current,settings,state,null,0),/工业备料/);current.state.resources[key]++;
  }
});
test('大世界：混合工单只留选定份数和缺件补料，不推定汽水库存或自动消费',()=>{
  const current=model(),stock=current.state.resources,settings={...config,steelTarget:2,coreTarget:1,machineTarget:3,budgetMode:'stock'};
  stock.parts=83;stock.scrap=2650;
  const reserve=api.policy(settings,{},null,0,0,current);
  assert.equal(reserve.partsReserve,93);assert.equal(reserve.scrapReserve,2650);
  assert.equal(reserve.industrial.feed,60);assert.equal(api.available(current,settings,{},null,0).scrap,0);
  stock.parts=93;assert.equal(api.available(current,settings,{},null,0).scrap,60);
  for(const invalid of [{coreTarget:7},{machineTarget:1.5},{steelTarget:-1}]){
    assert.equal(api.project(current,{...settings,...invalid}),null);
    assert.ok(Number.isNaN(api.available(current,{...settings,...invalid},{},null,0).scrap));
  }
});
test('持续下挖仍保护原单、未决预留、进行中工程、开关和费用核对',()=>{
  const m=model(),c=api.project(m,config);
  assert.ok(api.allow(c,m,config,{}, {id:'unknown'},0));
  assert.equal(api.project(m,{...config,pending:true}),null);
  assert.equal(api.project(m,{...config,dig:false}),null);
  assert.equal(api.project(m,{...config,commitments:{scrap:NaN}}),null);
  assert.equal(api.project({state:{...m.state,resources:{scrap:NaN}}},config),null);
  assert.ok(api.allow(c,m,{...config,dig:false},{},null,0));
  assert.ok(api.allow({...c,cost:{scrap:1,parts:0}},m,config,{},null,0));
  m.state.resources.scrap=c.cost.scrap;
  assert.ok(api.allow(c,m,config,{commitments:{scrap:1,parts:0}},null,0));
  m.state.digging={floor:51};assert.equal(api.project(m,config),null);
  m.state.digging=null;m.state.depth=51;assert.ok(api.allow(c,m,config,{},null,0));
  m.state.depth=1000;assert.equal(api.project(m,config),null);
});
