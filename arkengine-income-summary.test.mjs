import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(process.env.ARKENGINE_TEST_SOURCE||new URL('./arkengine-auto-encounter.user.js',import.meta.url),'utf8');
const text=vm.runInNewContext(source.match(/^  function logIncomeText\([^]*?^  }/m)[0]+'\nlogIncomeText');
const details=vm.runInNewContext(source.match(/^  function logIncomeBreakdown\([^]*?^  }/m)[0]+'\nlogIncomeBreakdown');
const day='2026-11-20';
test('收益明细：区分入库、成本和已结算盈亏，不累加旧日、无效数据或预测产出',()=>{
  const groups={cultivate:{day,totals:{修为:500,灵力:9,秘境金额待核对:1}},expedition:{day,totals:{
    避难所废料:63.5,避难所零件:0,避难所治疗针:NaN,避难所金额待核对:2,避难所商队代币:10,
    股市已实现盈亏:-22,股市预测净盈亏:2,股市返还:190,股市卖出到账:170,股市买入支出:100,预测产出:9999,代币:220}}};
  const report=details(groups,day);
  assert.match(report,/废料 63.5 · 零件 0 · 商队代币 10/);
  assert.match(report,/修为 500 · 灵力 9/);assert.match(report,/股票已核对实现盈亏 -22 · 预测结算净盈亏 2/);
  assert.match(report,/买入支出 100 · 卖出到账 170 · 股市返还合计 190/);
  assert.match(report,/避难所 2[\s\S]*秘境 1/);assert.doesNotMatch(report,/9999|NaN|治疗针/);
  assert.match(text(groups,day),/避难所：汽水 0（部分待核对）[\s\S]*已实现盈亏 -20 代币\n远征\/农场：钻石 0 · 代币 20/);
  assert.doesNotMatch(details(groups,'2026-11-21'),/废料|修为|买入支出|待核对/);
});
test('统一收益：汽水拍卖记录代币支出，不混入股市盈亏或远征收益',()=>{
  const summary=text({expedition:{day,totals:{避难所汽水:2,汽水拍卖支出:399999}}},day);
  assert.match(summary,/避难所：汽水 2 · 拍卖支出 399999 代币/);
  assert.match(summary,/股市：已实现盈亏 0 代币/);
  assert.match(summary,/远征\/农场：钻石 0 · 代币 0/);
});
test('统一收益：来源明细属于原有代币入账，不重复累计、不从旧汇总推断卖菜收入',()=>{
  const totals={代币:308.5,远征代币:150,农场卖出代币:33.5,股市返还:100,避难所商队代币:25};
  const groups={expedition:{day,totals}};
  assert.match(details(groups,day),/已含在摘要.*远征及里程碑 150 · 农场手动卖出 33.5/);
  assert.match(text(groups,day),/远征\/农场：钻石 0 · 代币 183.5/);
  assert.doesNotMatch(details({expedition:{day,totals:{代币:700}}},day),/手动卖出|远征及里程碑/);
});
test('统一收益：两组同日汇总，汽水、修仙货币和已实现盈亏只记一次',()=>{
  const groups={cultivate:{day,totals:{钻石:260,代币:6.25,修为:192180,秘境扫荡钻石:260}},
    expedition:{day,totals:{代币:1250,股市返还:1000,避难所商队代币:50,钻石:12,避难所汽水:2,避难所零件:100,
      股市已实现盈亏:-22,股市预测净盈亏:5}}};
  assert.equal(text(groups,day),'今日收益\n避难所：汽水 2\n修仙：钻石 260 · 代币 6.25\n股市：已实现盈亏 -17 代币\n远征/农场：钻石 12 · 代币 200');
});
test('统一收益：旧日不混入今日，缺失和存储异常保留简短提示',()=>{
  const groups={cultivate:{day:'2026-11-19',totals:{钻石:999},failed:true},
    expedition:{day,totals:{股市已实现盈亏:12,股市卖出成本待核对:1}}};
  assert.match(text(groups,day),/修仙：钻石 0 · 代币 0/);
  assert.match(text(groups,day),/已实现盈亏 \+12 代币（部分待核对）/);
  assert.match(text(groups,day),/日志存储失败/);
  assert.equal(text({},day).split('\n').length,5);
});
