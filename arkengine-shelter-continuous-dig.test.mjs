import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
const extract=name=>source.match(new RegExp(`^  function ${name}\\([^]*?^  }`,'m'))[0];
const api=vm.runInNewContext(['shelterContinuousDigProject','shelterConstructionAllowance'].map(extract).join('\n')+
  '\n({project:shelterContinuousDigProject,allow:shelterConstructionAllowance})',{
    shelterConstructionCommitments:state=>state.commitments||{scrap:0,parts:0},
  });
const config={build:false,upgrade:false,dig:true,budgetMode:'daily',scrapLimit:0,partsLimit:0,scrapReserve:999999,partsReserve:0};
const model=()=>({state:{depth:50,digging:null,resources:{scrap:100000}}});

test('持续下挖按当前库存准入，不需要空岗、人口增长、填满楼层或日额度',()=>{
  const m=model(),c=api.project(m,config);assert.equal(c.floor,51);assert.equal(c.continuousDig,true);
  assert.equal(api.allow(c,m,config,{},null,0),'');
  m.state.resources.scrap=c.cost.scrap;assert.equal(api.allow(c,m,config,{},null,0),'');
  m.state.resources.scrap--;assert.ok(api.allow(c,m,config,{},null,0));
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
