import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {setupPowerInvestment} from './arkengine-shelter-power-investment.fixture.mjs';
import {parentPreparationScene} from './arkengine-shelter-parent-preparation.fixture.mjs';

const source=readFileSync(new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
function fixture(){
  const seed=parentPreparationScene();Object.assign(seed.campaign,{surplusGear:true,training:false});
  const setup=setupPowerInvestment(source,seed),state=setup.f.view.state;
  for(const [id,type,level] of [[501,'armory',2],[502,'tailor',1]]){
    state.rooms.push({...state.rooms[0],id,type,level,floor:3,col:id===501?5:6});
    state.residents[id===501?4:5].roomId=id;
  }
  const model=setup.api.model(setup.f.view);state.resources.scrap=model.caps.scrap;
  const craft=vm.runInContext('shelterDailyCraft',setup.context),config=setup.f.campaign,budget=setup.f.construction;
  return {setup,state,config,budget,model,choose:(project,pending)=>craft(model,config,budget,{},pending,model.now,project)};
}
test('余料制作：没有每日目标也能在两间工坊生产，预留两件成品仓位',()=>{
  const {model,state,choose}=fixture();state.items=[];
  const first=choose();assert.ok(first);assert.equal(first.targets[1],Math.min(2*state.rooms.find(room=>room.id===first.id).level,6));
  state.rooms.find(room=>room.id===first.id).craft={tier:first.targets[1],doneAt:model.now+3600000};
  const second=choose();assert.ok(second);assert.notEqual(second.type,first.type);
  model.itemCap=1;assert.equal(choose(),null);
});
test('余料制作：预算保留工程本金，档位下调，关闭、缺料、原单或事件不消费',()=>{
  const {model,state,config,budget,choose}=fixture();budget.partsLimit=12;
  const project={cost:{scrap:100,parts:8}};const craft=choose(project);assert.ok(craft);
  assert.deepEqual([...craft.targets].slice(1),[1]);assert.deepEqual({...craft.cost},{scrap:320,parts:4});
  assert.equal(choose({cost:{scrap:100,parts:90}}).targets[1],0);
  budget.scrapLimit=179;assert.equal(choose(project),null);budget.scrapLimit=10000;
  assert.equal(choose(null,{kind:'craft'}),null);config.surplusGear=false;assert.equal(choose(),null);
  config.surplusGear=true;state.resources.scrap=model.caps.scrap*.8;assert.equal(choose(),null);
  state.resources.scrap=model.caps.scrap;state.rooms[0].incident={};assert.equal(choose(),null);
});
