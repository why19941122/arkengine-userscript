import assert from 'node:assert/strict';
import {test} from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
const part=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end));
function setup(path='/farm'){
  const at=Date.parse('2026-11-19T12:00:00+08:00'),offers=[],navigations=[],storage=new Map();
  const context={clock:at,location:{pathname:path},farmState:{nextAt:at+360000,expeditionAt:at+2400000,expeditionReviewAt:at+3600000},
    farmEnabled:true,farmWritesInFlight:0,shelterEnabled:true,shelterState:{nextAt:at+900000},stockLedger:{nextAt:at+300000},stockFault:false,
    stockEnabled:()=>true,stockCapacityWait:()=>false,stockCanConfirmHere:()=>false,stateFault:()=>false,
    stockHoldReason:()=>context.stockLedger.holdReason||context.stockLedger.note,
    cultivation:{dueAt:()=>at+360000},shelterPending:null,farmPlan:null,plan:null,claimWait:null,
    nativePending:()=>[],shelterReadOnlyWait:()=>false,shelterReload:()=>false,stockReload:()=>false,stockCheckRequested:false,
    stockRecoverRejectedHold:()=>false,stockSending:new Set(),STOCK_VISIT_TIMEOUT:90000,stockManualUntil:0,stockNative:()=>[],shelterExploreManualUntil:0,
    shelterCampaign:{defense:true},shelterDefenseEnabled:settings=>settings.defense,
    cancelQueued(){},cancelStockRead(){},cancelShelterRead(){},schedule(){},say(){},visible:()=>true,
    document:{querySelectorAll:()=>[]},sessionStorage:{removeItem:key=>storage.delete(key)},
    localStorage:{getItem:()=>null},BURST_DAY:'burst',beijingTime:()=>({day:'2026-11-19'}),
    travelLink:path=>({path}),offer:(key,label,callback)=>offers.push({key,label,callback}),
    startNavigation:path=>navigations.push(path),textOf:element=>element.textContent,
    farmStaminaNeed:()=>null,displayedStamina:()=>null};
  context.Date=class extends Date{static now(){return context.clock;}};
  context.saveFarmState=state=>context.farmState=state;
  const api=vm.runInNewContext(part('  function roleDialogs(','  function remainingNativeDialogs(')+
    part('  function rememberExpeditionTime(','  function overduePatrol(')+
    part('  function stockRejectedHoldDue(','  function stockRecoverRejectedHold(')+
    part('  function farmReviewOnly(','  function deferFarmReview(')+
    part('  function scheduledVisits(','  function farmSnapshot(')+
    part('  function stockBack(','  function stockBackgroundCheck(')+part('  function stockVisitAt(','  function readStock(')+part('  function stockLivePolicy(','  function stockActionEnabled(')+
    part('  function maybeVisitShelter(','  function shelterFits(')+
    '\n({finish:finishScheduledVisit,remember:rememberExpeditionTime,stockBack,shelterStandby,visits:scheduledVisits})',context);
  return {context,api,at,offers,navigations};
}
test('1.20.50 自动买入或预测仅缩短原停滞预约，不越过持有、拒单、原单与非空闲预约',()=>{
  const {context,api,at}=setup();
  const nextAt=at+7200000,original={nextAt,idleCheck:{at,delay:7200000}};
  const due=()=>api.visits().find(v=>v.path==='/stock').at;
  context.stockLedger=structuredClone(original);
  context.stockConfig={trade:true,allowBuy:true};
  assert.equal(due(),at+300000);
  assert.deepEqual(context.stockLedger,original);
  context.stockConfig={trade:true,allowPredict:true,predict:true,stake:100,predictionLimit:500};
  assert.equal(due(),at+300000);
  for(const [patch,want] of [[{pending:{id:1}},nextAt],[{rejectionCooldownUntil:at+600000},at+600000],
    [{nextAt:nextAt+1},nextAt+1],[{periodRequest:{}},nextAt],[{accountingWait:{}},nextAt]]){
    context.stockLedger={...original,...patch};assert.equal(due(),want);
  }
  context.stockConfig.observeOnly=true;context.stockLedger=original;assert.equal(due(),nextAt);
});
test('股市旧拒绝：仅明确未成交且无原请求时恢复预约，不在计算预约时写账本',()=>{
  const {context,api,at}=setup();
  const rejected={nextAt:at+5000,hold:true,note:'交易被网站拒绝，未执行',entries:[{result:'rejected'}]};
  const due=()=>api.visits().find(visit=>visit.path==='/stock').at;
  context.stockLedger=structuredClone(rejected);assert.equal(due(),rejected.nextAt);assert.deepEqual(context.stockLedger,rejected);
  for(const change of [{holdReason:'人工暂停'},{note:'等待人工核对'},{entries:[{result:'unknown'}]},{pending:{id:'unresolved'}}]){
    context.stockLedger={...rejected,...change};assert.equal(due(),Infinity);
  }
  context.stockLedger=rejected;context.stockNative=()=>[{}];assert.equal(due(),Infinity);
  context.stockNative=()=>[];context.stockEnabled=()=>false;assert.equal(due(),Infinity);
});

test('股市离场：无新任务时返回避难所，短空档或关闭救援回远征，人工与原单优先',()=>{
  for(const [condition,expected] of [['normal','/shelter'],['short','/activities/expedition'],['disabled','/activities/expedition'],
    ['manual',null],['sending',null],['dialog',null]]){
    const {context,api,at,offers,navigations}=setup('/stock');
    if(condition==='short')context.farmState.nextAt=at+59000;
    if(condition==='disabled')context.shelterCampaign.defense=false;
    if(condition==='manual')context.stockManualUntil=at+60000;
    if(condition==='sending')context.stockSending.add({at});
    if(condition==='dialog')context.document.querySelectorAll=()=>[{}];
    api.stockBack();assert.equal(offers.length,expected?1:0,condition);
    if(expected){offers[0].callback();assert.deepEqual(navigations,[expected]);}
  }
});
test('避难所驻留：农场长空档交给巡检，不在避难所反复跳转或改写普通预约',()=>{
  const {context,api,offers,navigations}=setup(),before=JSON.stringify(context.shelterState);
  api.finish('farm',api.shelterStandby);offers[0].callback();assert.deepEqual(navigations,['/shelter']);
  context.location.pathname='/shelter';api.finish('shelter');assert.equal(offers.length,1);
  assert.equal(JSON.stringify(context.shelterState),before);
});
test('页面预约：远征四十分钟后归来，无到期任务不切换、不推迟原预约',()=>{
  const state=setup(),before=JSON.stringify(state.context.farmState);
  for(let index=0;index<20;index++){state.api.finish('farm');state.context.clock+=1000;}
  assert.equal(state.offers.length,0);assert.equal(JSON.stringify(state.context.farmState),before);
  state.context.clock=state.at+2400000-15001;state.context.farmEnabled=false;state.context.shelterEnabled=false;
  state.context.stockEnabled=()=>false;state.context.cultivation.dueAt=()=>Infinity;
  state.api.finish('farm');assert.equal(state.offers.length,0);
  state.context.clock++;state.api.finish('farm');state.offers[0].callback();
  assert.deepEqual(state.navigations,['/activities/expedition']);
});

test('避难所等待预约时显示本次撤销原因，不把未执行动作报成本轮完成',()=>{
  const {api,context}=setup('/shelter');let message;
  context.say=text=>{message=text;};context.shelterState.note='已撤销动作本轮先让路，一分钟内重新核对';
  api.finish('shelter');assert.ok(message.includes(context.shelterState.note));assert.doesNotMatch(message,/本轮完成/);
});

test('页面预约：到期奇遇直接从农场进入，跨页不清空归来时间',()=>{
  const state=setup();state.context.cultivation.dueAt=()=>state.context.clock;
  state.api.finish('farm');assert.equal(state.offers.length,1);state.offers[0].callback();
  assert.deepEqual(state.navigations,['/cultivate']);assert.equal(state.context.farmState.expeditionAt,state.at+2400000);
});

test('页面预约：人工窗口和未决原请求不会被普通奇遇访问越过',()=>{
  for(const condition of ['dialog','shelter','farm','stock']){
    const state=setup();state.context.cultivation.dueAt=()=>state.context.clock;
    if(condition==='dialog')state.context.document.querySelectorAll=()=>[{}];
    if(condition==='shelter')state.context.shelterPending={id:'original'};
    if(condition==='farm')state.context.farmPlan={id:'original'};
    if(condition==='stock')state.context.stockLedger.pending={id:'original'};
    state.api.finish('farm');assert.equal(state.offers.length,0,condition);
  }
});

test('页面预约：当前页面到期可重新检查，无需绕远征刷新访问',()=>{
  const state=setup('/shelter');state.context.shelterState.nextAt=state.at;
  state.context.shelterEntryAt=state.at-1000;state.context.shelterLeave=true;
  state.api.finish('shelter');assert.equal(state.context.shelterEntryAt,0);assert.equal(state.context.shelterLeave,false);
  assert.equal(state.offers.length,0);
});

test('页面预约：远征页面读取实际完整到达时间，并保留跨日核对预约',()=>{
  const state=setup('/activities/expedition'),arrival=new Date(state.at+2400000);
  const text=arrival.getFullYear()+'/'+(arrival.getMonth()+1)+'/'+arrival.getDate()+' '+arrival.toTimeString().slice(0,8);
  state.context.farmState={nextAt:state.at+60000};state.api.remember({querySelectorAll:()=>[{textContent:'完整到达: '+text}]});
  assert.equal(state.context.farmState.expeditionAt,state.at+2400000);
  assert.equal(state.context.farmState.expeditionReviewAt,state.at+3600000);
  state.context.location.pathname='/stock';state.api.remember(null);
  assert.equal(state.context.farmState.expeditionAt,state.at+2400000);
});

test('八小时远征：已派突发且归期明确，不因旧的整点预约返回；临近归来仍唤醒',()=>{
  const state=setup('/activities/expedition'),arrival=new Date(state.at+8*3600000);
  const text=arrival.getFullYear()+'/'+(arrival.getMonth()+1)+'/'+arrival.getDate()+' '+arrival.toTimeString().slice(0,8);
  state.context.localStorage.getItem=()=>state.context.beijingTime().day;
  state.api.remember({querySelectorAll:()=>[{textContent:'完整到达: '+text}]});
  assert.equal(state.context.farmState.expeditionReviewAt,arrival.getTime());
  state.context.location.pathname='/stock';state.context.clock+=3600000;
  state.context.farmEnabled=false;state.context.shelterEnabled=false;state.context.cultivation.dueAt=()=>Infinity;
  state.context.stockLedger.nextAt=arrival.getTime();state.api.finish('stock');assert.equal(state.offers.length,0);
  state.context.clock=arrival.getTime()-15000;state.api.finish('stock');state.offers[0].callback();assert.deepEqual(state.navigations,['/activities/expedition']);
});
