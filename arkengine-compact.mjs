// 从可读源码生成单文件安装件。运行 node --expose-internals arkengine-compact.mjs <输出文件>
// 仅构建时使用 Node 24 自带的 Acorn，不加载或执行用户脚本。
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { Script } from 'node:vm';

const { parse } = createRequire(import.meta.url)('internal/deps/acorn/acorn/dist/acorn');
const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const source = read('arkengine-auto-encounter.user.js');
const tokens = [], tree = parse(source, { ecmaVersion: 'latest', onToken: tokens });
const output = process.argv[2];

// 本地浏览器测试通过原文定位少量入口。只保留定位片段和名称，绝不把探针写入安装件。
const tests = read('arkengine-auto-encounter.test.mjs');
const probes = tests.slice(tests.indexOf('const source = rawSource.replace'), tests.indexOf('const executable ='));
const anchors = [...probes.matchAll(/\.replace\('([^']+)'/g)].map(match => match[1]);
assert.ok(anchors.length && anchors.length === probes.match(/\.replace\(/g).length);
anchors.push(source.match(/const SCRIPT_VERSION = '[^']+';/)[0]);
const fixed = new Set();
for (const anchor of anchors) {
  const at = source.indexOf(anchor);
  assert.ok(at >= 0, anchor);
  for (let i = at + 1; i < at + anchor.length; i++) fixed.add(i);
}

// 只缩写每次出现都能确认在局部作用域内的标识符。属性名、标签和全局名称保留。
// 全文件同名同替换，短名从未出现在原文中，避免引入同名遮蔽。
const reserved = new Set(('arguments eval __proto__ SCRIPT_VERSION ' + probes).match(/[\w$]+/g));
const names = new Set(), refs = new Map(), scopes = [], shorthand = new Map();
function bind(local, pattern) {
  if (!pattern) return;
  switch (pattern.type) {
    case 'Identifier': local.add(pattern.name); break;
    case 'RestElement': bind(local, pattern.argument); break;
    case 'AssignmentPattern': bind(local, pattern.left); break;
    case 'ArrayPattern': for (const item of pattern.elements) bind(local, item); break;
    case 'ObjectPattern': for (const item of pattern.properties) bind(local, item.value ?? item); break;
    case 'VariableDeclaration':
      if (pattern.kind !== 'var') for (const decl of pattern.declarations) bind(local, decl.id);
      break;
  }
}
function scan(node, parent) {
  if (!node?.type) return;
  const { type, name } = node;
  if (type === 'Property' && node.shorthand) shorthand.set(node.key.start, node);
  if (type === 'Identifier') {
    names.add(name);
    if (parent.label === node) reserved.add(name);
    if (!parent.computed && (parent.property === node || parent.key === node)) return;
    if (name === 'eval') throw new Error('动态作用域无法安全缩写');
    if (!scopes.some(scope => scope.has(name))) reserved.add(name);
    if (!refs.has(name)) refs.set(name, []);
    refs.get(name).push(node);
    return;
  }
  const local = new Set();
  if (type === 'BlockStatement') {
    for (const stmt of node.body) {
      if (stmt.type === 'FunctionDeclaration') local.add(stmt.id.name);
      if (stmt.type === 'VariableDeclaration') bind(local, stmt);
    }
  }
  if (node.params) for (const param of node.params) bind(local, param);
  if (type === 'CatchClause') bind(local, node.param);
  if (type === 'ForStatement' || type === 'ForOfStatement' || type === 'ForInStatement') {
    const decl = node.init ?? node.left;
    if (decl?.type === 'VariableDeclaration') bind(local, decl);
  }
  if (local.size) scopes.push(local);
  for (const child of Object.values(node)) {
    if (Array.isArray(child)) for (const entry of child) scan(entry, node);
    else if (child?.type) scan(child, node);
  }
  if (local.size) scopes.pop();
}
scan(tree);
// 大写字母起头，避开关键词。先给使用次数最多的局部名称分配最短的可用名称。
function* aliases() {
  const first = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ$_', rest = first + 'abcdefghijklmnopqrstuvwxyz0123456789';
  for (const a of first) yield a;
  for (const a of first) for (const b of rest) yield a+b;
  for (const a of first) for (const b of rest) for (const c of rest) yield a+b+c;
}
const replacements = new Map(), pool = aliases();
let short, locals = 0, expanded = 0;
for (const [name, uses] of [...refs].sort((a, b) => b[1].length - a[1].length)) {
  if (reserved.has(name) || name.length < 2) continue;
  while (!short || names.has(short) || reserved.has(short)) {
    short = pool.next().value;
    assert.ok(short);
  }
  // 简写对象和解构须保留原键名。只有计入展开为“原键:短名”的成本后更短才改写。
  const fields = uses.filter(node => shorthand.has(node.start)).length;
  if (uses.length * (name.length - short.length) <= fields * (name.length + 1)) continue;
  locals++;
  for (const node of uses) {
    const prop = shorthand.get(node.start);
    if (prop) {
      assert.ok(prop.key !== node && prop.key.name === name && !prop.computed);
      prop.shorthand = false;
      expanded++;
    }
    replacements.set(node.start, prop ? name + ':' + short : short);
    node.name = short;
  }
  short = null;
}

// 只处理词法单元之间的空白，保留换行和行号，字符串、模板、正则和用户脚本头原样保留。
function gap(start, end) {
  if (start === end) return '';
  const raw = source.slice(start, end);
  if (!start || fixed.has(end)) return raw;
  if (/[\r\n\u2028\u2029]/.test(raw)) return raw.replace(/[^\r\n\u2028\u2029]/g, '');
  const left = source[start - 1], right = source[end];
  if (/[\w$\/]/.test(left) && /[\w$]/.test(right)) return ' ';
  if (/[0-9]/.test(left) && right === '.') return ' ';
  if (/[+\-/*<>&|?=!%.]/.test(left) && /[+\-/*<>&|?=!%.]/.test(right)) return ' ';
  return '';
}
let end = 0, compact = '';
for (const token of tokens) {
  compact += gap(end, token.start) + (replacements.get(token.start) ?? source.slice(token.start, token.end));
  end = token.end;
}

// 重新解析，除位置外必须与上面改过局部名称和简写形式的语法树完全一致。
function digest(ast) {
  const json = JSON.stringify(ast, (key, value) =>
    key === 'start' || key === 'end' ? undefined : typeof value === 'bigint' ? String(value) : value);
  return createHash('sha256').update(json).digest('hex');
}
const expected = digest(tree);
assert.equal(digest(parse(compact, { ecmaVersion: 'latest' })), expected);
new Script(compact);
for (const anchor of anchors) assert.ok(compact.includes(anchor), anchor);
assert.ok(compact.startsWith(source.slice(0, tokens[0].start)) && !compact.includes('window.__arkTest'));
if (output) writeFileSync(output, compact, { flag: 'wx' });
console.log(JSON.stringify({ sourceBytes: Buffer.byteLength(source), compactBytes: Buffer.byteLength(compact),
  locals, expanded, anchors: anchors.length, ast: expected, sha256: createHash('sha256').update(compact).digest('hex'), output }, null, 2));
