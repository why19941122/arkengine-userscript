import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(process.env.ARKENGINE_TEST_SOURCE||new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
const model=source.slice(source.indexOf('  function farmRound('),source.indexOf('  function bestFarmSeed('));
const selectSeed=model+source.match(/^  function bestFarmSeed\([^]*?^  }/m)[0];
const {farmWorldAnalysis,farmWorldReport,farmRotation}=vm.runInNewContext(model+'({farmWorldAnalysis,farmWorldReport,farmRotation})');
function setup(plantingSource='safe',count=3,plots=1) {
  const seeds=Array.from({length:count},(_,index)=>({id:index+1,key:`crop-${index}`,name:`作物${index}`,growSeconds:3600,yieldQuantity:10}));
  const data={seeds,prices:seeds.map(seed=>({seedId:seed.id,priceMilli:1000})),
    crops:[],plots:Array.from({length:plots},(_,plotIndex)=>({plotIndex,growthPct:0,yieldPct:0})),stamina:{current:100,regenMinutes:4},seedPouch:{},
    inventory:seeds.map(seed=>({seedKey:seed.key,quality:'normal',quantity:10}))};
  const buttons=seeds.map(seed=>({textContent:'免费 · 存货 10',querySelector(selector){
    return selector==='span.font-semibold'?{textContent:seed.name}:{title:'种植消耗 1 体力'};
  }}));
  const labels=plantingSource===null?[]:[{textContent:'种源与品质',querySelector:()=>({value:plantingSource})}];
  const dialog={querySelectorAll:selector=>selector==='label'?labels:buttons};
  const context={farmMarket:{data},farmCrop:'auto',usable:()=>true,textOf:element=>element?.textContent||''};
  const choose=vm.runInNewContext(selectSeed+'\nbestFarmSeed',context);
  return {data,context,buttons,choose:(supply=false)=>choose(dialog,{entries:[],empty:Array.from({length:plots},()=>({})),total:plots},supply)};
}

test('补给选种：体力富余选快熟小麦，体力紧张比品质产量，不覆盖原指定作物',()=>{
  const {data,choose,context}=setup('safe',3,10);
  data.seeds.forEach((seed,index)=>Object.assign(seed,{name:['小麦','玉米','葡萄'][index],
    growSeconds:[720,3600,25920][index],yieldQuantity:[6,9,10][index]}));
  data.prices[2].priceMilli=1000000;
  context.farmCrop='葡萄';
  assert.equal(choose(true).name,'小麦');
  data.stamina.current=10;
  assert.equal(choose(true).name,'玉米');
  data.seeds[0].qualityChances={fine:.34,rare:.1};
  assert.equal(choose(true).name,'小麦');
  assert.equal(choose().name,'葡萄');
});

test('补给选种：不足整轮不买种、不扣高品质，免费种袋仍可用',()=>{
  const {data,choose,context}=setup('safe',1,10);
  context.farmCrop='作物0';data.seeds[0].buyPriceTokens=1;
  data.inventory[0].quality='rare';
  assert.equal(choose(true).retry,true);
  data.seedPouch['crop-0']=10;
  assert.equal(choose(true).seedCost,0);
  for(const source of ['rare','fine','shop'])assert.equal(setup(source).choose(true).retry,true);
});

test('大世界农场：逐地块额外产量上取整且封顶，使用作物加速、活动价和供给系数',()=>{
  const {data,choose}=setup('safe',1,3);
  Object.assign(data.seeds[0],{yieldQuantity:12,growSpeedMultiplier:2,saleValueMultiplier:1.25});
  data.growSpeedMultiplier=3;data.outputFactor=.8;
  data.plots.forEach((plot,index)=>plot.yieldPct=[-1,1,20][index]);
  assert.equal(choose().income,(12+13+14-3)*2);
  data.seeds[0].yieldQuantity=10;
  assert.equal(choose().income,(10+11+11-3)*2);
});

test('大世界农场：从空田逐次扣种收体力，慢作满槽不结转；制汁只算普通果且留一轮',()=>{
  const {data}=setup('safe',3,12);
  data.stamina.max=100;data.stamina.current=22;
  data.seeds.forEach((seed,index)=>Object.assign(seed,{name:['小麦','黄金苹果','葡萄'][index],growSeconds:[720,34560,25920][index],
    qualityChances:{fine:.18,rare:.04}}));
  data.prices[0].priceMilli=5000;
  data.inventory.forEach((item,index)=>item.quantity=[12,1032,791][index]);
  data.inventory.push({seedKey:'crop-2',quality:'fine',quantity:401},{seedKey:'crop-1',quality:'rare',quantity:66});
  const snapshot=structuredClone(data),analysis=farmWorldAnalysis(data);
  assert.equal(analysis.juiceLimit,194);assert.equal(analysis.juiceCost,6);
  assert.equal(analysis.free.drinks,0);assert.equal(analysis.free.crops[0].rounds,15);
  assert.ok(analysis.boosted.value>analysis.free.value);assert.ok(analysis.boosted.drinks<=194);
  assert.match(farmWorldReport(data),/优 401 \/ 稀 66.*2 天/);
  assert.doesNotMatch(farmWorldReport(data),/概率缺失/);assert.deepEqual(data,snapshot);
  data.inventory[2].quantity=15;assert.equal(farmWorldAnalysis(data).juiceLimit,0);
  data.inventory[2].quantity=791;data.prices[2].priceMilli=10000000;
  data.seeds[2].minSoilLevel=1;
  assert.equal(farmWorldAnalysis(data).boosted,null);
  delete data.seeds[0].qualityChances;data.prices[2].priceMilli=1000;
  assert.match(farmWorldReport(data),/概率缺失/);
  delete data.inventory[0].quality;assert.equal(farmWorldAnalysis(data),null);
});

test('大世界农场：混种按实际成熟与恢复刻结算，先留稀有药剂再用多余稀有补口粮',()=>{
  const clock={count:12,regen:240000,maximum:100,start:72,firstTick:240000};
  const slow={name:'慢',fine:0,rare:10,value:2,income:120,growth:288*60000};
  const fast={...slow,name:'快',growth:48*60000};
  const plan=farmRotation(fast,slow,4,clock,0,0);
  assert.equal(plan.drinks,0);assert.equal(plan.rare,150);assert.equal(plan.covers,true);
  assert.equal(plan.value,15*120-134*4);
  assert.equal(farmRotation(fast,slow,4,{...clock,start:12},0,0).rare,140);
  assert.equal(farmRotation(fast,slow,4,{...clock,start:12},0,0,true).rare,150);
  const capped=farmRotation(slow,null,1,{...clock,start:100},0,0);
  assert.equal(capped.crops[0].rounds,4);
});

test('大世界农场：不花最后一轮种子，按实报祝福概率估算额外价值，无效上限不给建议',()=>{
  const {data}=setup('safe',1,1);
  data.stamina.max=100;
  const seed=data.seeds[0];
  seed.qualityChances={fine:.4,rare:.13};seed.fertilizedChances={fine:.45,rare:.15};
  const result=farmWorldAnalysis(data);
  assert.equal(result.free.assumed,false);assert.equal(result.free.fine,92);
  assert.ok(Math.abs(result.fertilizer.bonus-.375)<1e-9);
  seed.fertilizedChances.rare=.16;assert.equal(farmWorldAnalysis(data).fertilizer,undefined);
  data.inventory[0].quality='rare';assert.equal(farmWorldAnalysis(data).free,null);
  data.seedPouch[seed.key]=1;assert.ok(farmWorldAnalysis(data).free);
});

test('新作物：指定作物按缺少份数补买并种满十二块地',()=>{
  const state=setup('safe',1,12);state.context.farmCrop='作物0';
  state.data.seeds[0].buyPriceTokens=12;
  state.data.inventory[0].quantity=2;state.buttons[0].textContent='免费 · 存货 2';
  const choice=state.choose();assert.ok(choice.button);assert.equal(choice.count,12);assert.equal(choice.seedCost,120);
});

test('新作物：首次无库存可买满空地，土壤未达标仍等待解锁',()=>{
  const state=setup('safe',1,12);state.context.farmCrop='作物0';
  state.data.seeds[0].buyPriceTokens=12;
  state.data.inventory[0].quantity=0;state.buttons[0].textContent='12 代币';
  let choice=state.choose();assert.equal(choice.count,12);assert.equal(choice.seedCost,144);
  state.data.seeds[0].minSoilLevel=6;state.data.soilLevel=5;
  choice=state.choose();assert.equal(choice.retry,true);assert.match(choice.error,/沃土.*6.*5/);
});

test('新作物：自动收益模式不买种，指定作物仍遵守仅库存的种源设置',()=>{
  for(const mode of ['safe','normal','fine','rare','inventory']){
    const state=setup(mode,1,12);state.data.seeds[0].buyPriceTokens=12;
    state.data.inventory[0].quantity=0;state.buttons[0].textContent='12 代币';
    if(mode!=='safe')state.context.farmCrop='作物0';
    assert.equal(state.choose().button,undefined,mode);
  }
});

test('农场选种：当前种源分别核对品质与种子袋，库存不足不点击',()=>{
  const scenarios=[['safe','normal',0,true],['safe','rare',0,false],['safe','rare',1,true],
    ['normal','normal',0,true],['normal','fine',1,false],['fine','fine',0,true],['fine','rare',1,false],
    ['rare','rare',0,true],['rare','fine',1,false],['shop','normal',1,false],
    ['auto','rare',0,true],['inventory','fine',0,true],[null,'rare',0,true]];
  for(const [mode,quality,pouch,allowed] of scenarios) {
    const state=setup(mode,1);state.data.inventory[0].quality=quality;state.data.seedPouch['crop-0']=pouch;
    assert.equal(Boolean(state.choose().button),allowed,JSON.stringify({mode,quality,pouch}));
  }
});

test('农场选种：最高收益与同收益顺序保持，指定作物不被自动替换',()=>{
  const state=setup();assert.equal(state.choose().name,'作物0');
  state.data.prices[2].priceMilli=2000;assert.equal(state.choose().name,'作物2');
  state.context.farmCrop='作物1';assert.equal(state.choose().name,'作物1');
  state.data.inventory[1].quantity=0;assert.match(state.choose().error,/购买种子价格无法核对/);
});

test('农场选种：按未舍入的次优值解释成熟与体力瓶颈，不改变同收益顺序',()=>{
  const state=setup('safe',3,3);
  assert.match(state.choose().description,/作物0.*可售 27 份.*成熟时间约 60 分钟.*与作物1同收益/);
  state.data.prices[1].priceMilli=2000;state.data.prices[2].priceMilli=1700;
  assert.match(state.choose().description,/作物1.*比作物2约多 8.1 代币\/小时/);
  for(const seed of state.data.seeds)seed.growSeconds=300;
  assert.match(state.choose().description,/体力恢复约 24 分钟/);
  state.context.farmCrop='作物0';assert.doesNotMatch(state.choose().description,/代币\/小时|体力恢复/);
});

test('农场选种：价格、地块、种子或数量不可信时不建议种植，库存错误不能抵消为补买',()=>{
  for(const change of [data=>data.prices.push({...data.prices[0],priceMilli:999999}),
    data=>data.plots[1].plotIndex=0,data=>data.seeds[0].id=data.seeds[1].id,
    data=>data.seeds[0].key=data.seeds[1].key,data=>data.seedPouch['crop-0']=-1,
    data=>data.inventory.push({...data.inventory[0],quantity:-1})]){
    const state=setup('safe',2,2);change(state.data);
    assert.ok(state.choose().error);assert.equal(state.choose().button,undefined);
  }
  const state=setup('shop',1,2);state.context.farmCrop='作物0';
  state.data.seeds[0].buyPriceTokens=Number.MAX_SAFE_INTEGER;
  state.buttons[0].textContent=`${state.data.seeds[0].buyPriceTokens} 代币`;
  assert.match(state.choose().error,/补种总价无法核对/);
});

test('农场选种：同名种子、缺价与地块变化仍不猜测',()=>{
  for(const mode of ['duplicate','price','plot']) {
    const state=setup();
    if(mode==='duplicate')state.data.seeds.push({...state.data.seeds[0],id:30});
    if(mode==='price')state.data.prices=[];
    if(mode==='plot')state.data.crops.push({plotIndex:0});
    assert.equal(state.choose().button,undefined,mode);
    assert.ok(state.choose().error,mode);
  }
});

test('农场选种：指定补买要能核对缺口，不能按冲突的按钮库存估价',()=>{
  const state=setup('safe',1,12);state.context.farmCrop='作物0';
  state.data.seeds[0].buyPriceTokens=7;state.data.inventory[0].quantity=5;
  for(const text of ['免费 · 存货 12','免费 · 存货 4','7 代币']){
    state.buttons[0].textContent=text;
    assert.equal(state.choose().button,undefined);assert.match(state.choose().error,/库存.*核对/);
  }
  state.buttons[0].textContent='免费 · 存货 5';assert.equal(state.choose().seedCost,49);
  state.data.inventory[0].quantity=12;state.buttons[0].textContent='免费 · 存货 14';
  assert.equal(state.choose().seedCost,0);
});

test('农场选种：不把缺失标识、字符串报价或小数库存当作有效信号',()=>{
  for(const change of [data=>delete data.seeds[0].key,data=>delete data.seeds[0].id,
    data=>data.prices[0].priceMilli='2000',data=>data.inventory[0].quantity=.5]){
    const state=setup();change(state.data);
    assert.equal(state.choose().button,undefined);assert.ok(state.choose().error);
  }
});

test('农场精简：每轮库存和作物目录各遍历一次，作物增加不重复全表匹配',testContext=>{
  const state=setup('safe',80),counts={inventory:0,seeds:0};
  for(const [field,key] of [['inventory','seedKey'],['seeds','name']]) {
    for(const item of state.data[field]) {
      const value=item[key];Object.defineProperty(item,key,{get(){counts[field]++;return value;}});
    }
  }
  assert.equal(state.choose().name,'作物0');
  testContext.diagnostic(JSON.stringify(counts));
  assert.ok(counts.inventory<=160,`inventory reads: ${counts.inventory}`);
  assert.ok(counts.seeds<=240,`seed name reads: ${counts.seeds}`);
});
