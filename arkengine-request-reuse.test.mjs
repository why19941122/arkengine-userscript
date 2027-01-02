import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(process.env.ARKENGINE_TEST_SOURCE || new URL('./arkengine-auto-encounter.user.js', import.meta.url), 'utf8');
const start = source.indexOf('    const originalFetch = window.fetch;');
const end = source.indexOf('\n    };\n  }', start);
assert.ok(start > 0 && end > start);
function sample(input, change) {
  const calls=[], parsed=[], document={baseURI:'https://fixture.invalid/'};
  const response=Promise.resolve({});
  const window={fetch(...args){calls.push(args);change?.(document);return response;}};
  const context={window, document, Request, location:{origin:'https://fixture.invalid',pathname:'/board'},
    URL:class extends URL {constructor(value,base){super(value,base);parsed.push(this.href);}},
    observeAuctionRequest:null,captureExpeditionClaim:null,captureShelterAction:null,
    awaitingShelterConfirmation:null,continueShelterAction:null,captureStockAction:null,
    captureShelterCaravan:null,captureShelterHelp:null,observeStockPost:()=>{},observeShelterPost:()=>{},
    observeShelterIncome:null,observeStockIncome:null,observeDungeonPost:null,paths:new Set(),pageGroup:()=>true};
  vm.runInNewContext(source.slice(start,end+7),context);
  const options={method:'GET'};
  for(let i=0;i<2;i++) {
    assert.equal(window.fetch(input,options),response);
    assert.equal(calls.length,i+1);
    assert.equal(calls[i][0],input);
    assert.equal(calls[i][1],options);
  }
  return parsed;
}
test('地址解析只在单次请求内复用，字符串和 Request 原样转交',()=>{
  const path='https://fixture.invalid/read';
  for(const input of ['/read',new Request(path)])assert.deepEqual(sample(input),[path,path]);
});
test('同一次转发中基址变化后必须重新解析',()=>{
  const first='https://fixture.invalid/read',next='https://fixture.invalid/after/read';
  assert.deepEqual(sample('read',document=>document.baseURI='https://fixture.invalid/after/'),[first,next,next]);
});
test('原单读取仅检查指定类型，保留多单歧义及读取错误',()=>{
  const extract=source.match(/^  function nativeRecords\([^]*?^  }/m)[0];
  const values=new Map([['other','{'],['one','{"n":1}'],['two','{"n":2}']]);
  const sessionStorage={get length(){return values.size;},key:i=>[...values.keys()][i],getItem:k=>values.get(k)};
  const read=vm.runInNewContext(extract+'\nnativeRecords',{sessionStorage});
  assert.equal(JSON.stringify(read(k=>k!=='other')),JSON.stringify([{key:'one',value:{n:1}},{key:'two',value:{n:2}}]));
  assert.throws(()=>read(()=>true),{name:'SyntaxError'});
});
