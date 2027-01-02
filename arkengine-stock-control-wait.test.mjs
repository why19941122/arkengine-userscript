import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(process.env.ARKENGINE_TEST_SOURCE||new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
const code=source.slice(source.indexOf('  function stockWaitForControl('),source.indexOf('  function stockReconcile('));
function setup(){
  let now=1000;const finished=[],events=[],input={disabled:false,getAttribute:()=> '模型甲 交易数量'},button={disabled:true};
  const ctx={stockUiWait:null,stockEntryAt:1000,Date:{now:()=>now},document:{querySelectorAll:()=>[input]},
    usable:x=>Boolean(x&&!x.disabled),textOf:x=>x?.text||'',layoutDiagnostic:x=>({found:Boolean(x)}),
    log:{add:(type,note,data)=>events.push({type,note,data})},stockFinish:note=>finished.push(note),say:()=>{}};
  const wait=vm.runInNewContext(code+'\nstockWaitForControl',ctx),choice={action:'buy',stockId:1,modelName:'模型甲'};
  return {ctx,finished,events,input,button,choice,wait:(ready=false,a=choice,c={input,button})=>wait(a,c,ready),at:n=>now=n};
}
test('1.20.54 仅后台空页超时可在前台提早复核，诊断与候选不跨轮，原单与冷却优先',()=>{
  let now=50000;
  const saved=new Map(),events=[],ledger={userId:14,nextAt:0,entries:[]};
  const ctx={stockEntryAt:1000,stockUiWait:null,stockLedger:ledger,stockConfig:{trade:true},stockManualUntil:0,
    stockRead:null,stockActions:0,stockCore:{spend:()=>0},stockReload:()=>false,enabled:true,stockCheckRequested:false,
    stockPersist:v=>Object.assign(ledger,v),stockDecisionLog:()=>{},stockHoldReason:()=>null,
    stockLeave:false,inStock:()=>true,cancelStockRead:()=>{},Date:{now:()=>now},
    STOCK_LEDGER:'ledger',sessionStorage:{getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)},
    document:{querySelectorAll:()=>[],visibilityState:'hidden'},usable:()=>false,layoutDiagnostic:()=>({found:false}),
    log:{add:(type,note,data)=>events.push({type,data})}};
  const section=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
  const api=vm.runInNewContext(section('  const stockRenderKey=','  const STOCK_READ_TIMEOUT')+
    section('  function stockFinish(','  function stockRetryChange(')+section('  function stockVisitAt(','  function maybeVisitStock(')+
    code+'\n({wait:stockWaitForControl,due:stockVisitAt,finish:stockFinish})',ctx);
  api.wait({action:'buy',stockId:42,modelName:'甲'},{});
  assert.equal(ctx.stockUiWait,null);assert.equal(events.at(-1).data.ui.visibility,'hidden');
  assert.deepEqual(Object.keys(JSON.parse([...saved.values()][0])),['at','nextAt','userId']);
  assert.equal(api.due(),now+300000);
  ctx.document.visibilityState='visible';assert.equal(api.due(),now);
  for(const [key,value] of Object.entries({pending:{},hold:true,periodRequest:{},accountingWait:'wait',userId:15,rejectionCooldownUntil:now+2000,nextAt:now+8000})){
    const old=ledger[key];ledger[key]=value;assert.equal(api.due(),ledger.nextAt,key);ledger[key]=old;
  }
  ctx.stockManualUntil=now+60000;assert.equal(api.due(),ledger.nextAt);
  now+=600000;assert.equal(api.due(),ledger.nextAt);
  api.finish('没有候选');assert.equal(events.at(-1).data.ui,undefined);assert.equal(saved.size,0);
  ctx.stockConfig={trade:false,predict:true};ctx.document.visibilityState='hidden';
  api.wait({action:'predict',stockId:42,modelName:'甲'},{});
  ctx.document.visibilityState='visible';assert.equal(api.due(),now);
  ctx.stockConfig.observeOnly=true;assert.equal(api.due(),ledger.nextAt);
});
test('1.20.54 只读巡检等候同报价，改价或救援取消，不执行旧回调',()=>{
  const a={action:'buy',stockId:13,shares:2,price:40};
  const ctx={shelterWatchController:{},shelterWatchRaid:false,offered:false,say:()=>{}};
  const api=vm.runInNewContext(source.slice(source.indexOf('  function stockSubmissionKey('),source.indexOf('  function stockStep('))+
    source.slice(source.indexOf('  function stockExecute('),source.indexOf('  // 避难所只在远征组运行'))+
    '\n({run:stockExecute,key:stockSubmissionKey})',ctx);
  ctx.queued={key:api.key(a),dueAt:5000};
  api.run({},a);assert.equal(ctx.offered,true);assert.equal(ctx.queued.dueAt,5000);
  ctx.offered=false;api.run({},{...a,price:41});assert.equal(ctx.offered,false);
  ctx.shelterWatchRaid=true;api.run({},a);assert.equal(ctx.offered,false);
});
test('股市控件期限：输入与按钮分阶段就绪不续期，也不修改原生禁用状态',()=>{
  const x=setup();x.wait(false,x.choice,{input:null,button:null});assert.equal(x.ctx.stockUiWait.at,1000);
  x.at(21000);x.wait();assert.equal(x.ctx.stockUiWait.at,1000);assert.equal(x.events.length,1);
  assert.equal(x.ctx.stockUiWait.diagnostic.phase,'button');assert.equal(x.button.disabled,true);
  x.at(31000);assert.equal(x.wait(),true);assert.equal(x.finished.length,1);
});
test('股市控件期限：期限内全部就绪结束等待，之后新等待拥有独立起点',()=>{
  const x=setup();x.wait();x.at(30999);x.button.disabled=false;
  assert.equal(x.wait(true),false);assert.equal(x.ctx.stockUiWait,null);assert.deepEqual(x.finished,[]);
  x.button.disabled=true;x.wait();assert.equal(x.ctx.stockUiWait.at,30999);assert.equal(x.events.length,2);
});
test('股市控件恢复：30秒前后已经可用均继续核验，原45秒访问界限仍生效',()=>{
  for(const now of [31000,32223,45999]){
    const x=setup();x.wait();x.at(now);x.button.disabled=false;
    assert.equal(x.wait(true),false);assert.equal(x.finished.length,0);assert.equal(x.ctx.stockUiWait,null);
  }
  for(const now of [46000,60000]){
    const x=setup();x.wait();x.at(now);x.button.disabled=false;
    assert.equal(x.wait(true),true);assert.equal(x.finished.length,1);
    assert.match(x.finished[0],/45秒期限/);
  }
});
test('股市控件期限：目标切换可以新建等待，但不能超过整轮45秒控件期限',()=>{
  const x=setup();x.wait();x.at(29000);const next={...x.choice,stockId:2,modelName:'模型乙'};
  x.wait(false,next);assert.equal(x.ctx.stockUiWait.at,29000);
  x.at(45999);x.wait(false,next);assert.deepEqual(x.finished,[]);
  x.at(46000);x.button.disabled=false;assert.equal(x.wait(true,next),true);assert.equal(x.finished.length,1);
});
test('股市控件期限：已经就绪的另一目标不继承旧目标等待，也不产生新等待记录',()=>{
  const x=setup();x.wait();x.at(32000);x.button.disabled=false;
  assert.equal(x.wait(true,{...x.choice,stockId:2}),false);assert.equal(x.ctx.stockUiWait,null);
  assert.equal(x.events.length,1);assert.deepEqual(x.finished,[]);
});
test('股市控件期限：等待期间出现人工搜索筛选，控件恢复仍尊重筛选并退出',()=>{
  const x=setup();x.wait();x.ctx.document.querySelectorAll=()=>[x.input,{getAttribute:()=> '搜索模型',value:'用户筛选'}];
  x.button.disabled=false;assert.equal(x.wait(true),true);
  assert.match(x.finished[0],/保留你的筛选设置/);
});
