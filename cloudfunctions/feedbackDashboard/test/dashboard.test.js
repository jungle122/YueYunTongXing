const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const token = 'a'.repeat(64);
const file = path.join(__dirname, '..', 'index.js');
const code = fs.readFileSync(file, 'utf8');

function setup(rows, expected = token) {
  const calls = [];
  const query = { get: async () => ({ data: rows }) };
  for (const name of ['collection', 'where', 'orderBy', 'field', 'skip', 'limit']) {
    query[name] = (...args) => {
      calls.push([name, ...args]);
      return query;
    };
  }
  const exports = {};
  vm.runInNewContext(code, {
    exports,
    process: { env: { FEEDBACK_DASHBOARD_TOKEN: expected } },
    Buffer,
    require: name => name === 'wx-server-sdk' ? {
      init() {},
      database: () => Object.assign(query, { command: { lte: value => value } })
    } : name === './page' ? require('../page') : require(name)
  }, { filename: file });
  return { main: exports.main, calls };
}

const headers = { 'X-Feedback-Dashboard-Token': token };

test('拒绝未授权请求和写入请求，且不读取集合', async () => {
  const { main, calls } = setup([]);
  assert.equal((await main({ httpMethod: 'GET' })).statusCode, 403);
  assert.equal((await main({ httpMethod: 'GET', headers: { 'x-feedback-dashboard-token': 'b'.repeat(64) } })).statusCode, 403);
  assert.equal((await setup([], '').main({ httpMethod: 'GET', headers })).statusCode, 403);
  assert.equal((await main({ httpMethod: 'POST', headers })).statusCode, 405);
  assert.equal(calls.length, 0);
});

test('分页只取展示字段，并以纯文本展示提交的正文', async () => {
  const row = {
    type: 'bug',
    createdAt: new Date('2026-11-27T16:40:00Z'),
    content: '<script>alert(1)</script>\n第二行',
    rating: 4,
    openid: 'private-id'
  };
  const { main, calls } = setup(Array(26).fill(row));
  const before = Date.parse('2026-11-28T00:00:00Z');
  const result = await main({
    httpMethod: 'GET', headers, queryStringParameters: { page: '2', before: String(before) }
  });
  assert.equal(result.statusCode, 200);
  assert.equal(result.headers['Cache-Control'], 'private, no-store');
  assert.equal(result.headers['Content-Type'], 'text/html; charset=utf-8');
  assert.equal(calls.find(([name]) => name === 'where')[1].createdAt.getTime(), before);
  assert.deepEqual(Object.keys(calls.find(([name]) => name === 'field')[1]), ['createdAt', 'type', 'rating', 'content', '_id']);
  assert.deepEqual(calls.at(-2), ['skip', 25]);
  assert.deepEqual(calls.at(-1), ['limit', 26]);
  assert.equal((result.body.match(/<article>/g) || []).length, 25);
  assert.match(result.body, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(result.body, /4 \/ 5 星/);
  assert.match(result.body, new RegExp('page=3&amp;before=' + before));
  assert.doesNotMatch(result.body, /private-id|<script>/);
});

test('显示空列表并拒绝无效页码', async () => {
  const { main, calls } = setup([]);
  assert.equal((await main({ httpMethod: 'GET', headers, queryStringParameters: { page: '-1' } })).statusCode, 400);
  assert.equal(calls.length, 0);
  const result = await main({ httpMethod: 'GET', headers });
  assert.equal(result.statusCode, 200);
  assert.match(result.body, /暂无反馈/);
  assert.doesNotMatch(result.body, /下一页/);
});
