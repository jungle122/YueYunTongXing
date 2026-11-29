const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const token = 'a'.repeat(64);
const file = path.join(__dirname, '..', 'index.js');
const code = fs.readFileSync(file, 'utf8');

const editorToken = 'e'.repeat(64);

function setup(rows, expected = token, updated = 1) {
  const calls = [];
  const query = {
    get: async () => ({ data: rows }),
    update: async ({ data }) => { calls.push(['update', data]); return { stats: { updated } }; }
  };
  for (const name of ['collection', 'where', 'orderBy', 'field', 'skip', 'limit']) {
    query[name] = (...args) => {
      calls.push([name, ...args]);
      return query;
    };
  }
  const exports = {};
  vm.runInNewContext(code, {
    exports,
    process: { env: { FEEDBACK_DASHBOARD_TOKEN: expected, FEEDBACK_DASHBOARD_EDITOR_TOKEN: editorToken } },
    Buffer,
    URLSearchParams,
    require: name => name === 'wx-server-sdk' ? {
      init() {},
      database: () => Object.assign(query, {
        command: { lte: value => value, or: (...values) => values, exists: value => value, in: values => values },
        serverDate: () => 'server-time'
      })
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

test('回复权限独立，拒绝跨站请求并保护既有回复', async () => {
  const { main, calls } = setup([{ _id: 'feedback-1' }]);
  const editorHeaders = { 'X-Feedback-Dashboard-Token': editorToken };
  const page = await main({ httpMethod: 'GET', headers: editorHeaders });
  const expiresAt = page.body.match(/name="expiresAt" value="(\d+)"/)[1];
  const signature = page.body.match(/name="signature" value="([a-f0-9]{64})"/)[1];
  const fields = { id: 'feedback-1', reply: '  已收到  ', expiresAt, signature };
  calls.length = 0;
  const post = {
    httpMethod: 'POST',
    headers: {
      ...editorHeaders,
      'Origin': 'null',
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams(fields).toString()
  };
  assert.equal((await main({ ...post, headers })).statusCode, 405);
  assert.equal((await main({
    ...post, headers: { ...post.headers, Origin: 'https://yueyuntongxing.cloud' }
  })).statusCode, 403);
  assert.equal((await main({ ...post, body: new URLSearchParams({ ...fields, signature: '' }).toString() })).statusCode, 403);
  assert.equal((await main({ ...post, body: new URLSearchParams({ ...fields, id: 'other-feedback' }).toString() })).statusCode, 403);
  assert.equal((await main({ ...post, body: new URLSearchParams({ ...fields, expiresAt: '1' }).toString() })).statusCode, 403);
  assert.equal(calls.length, 0);
  const accepted = await main(post);
  assert.equal(accepted.statusCode, 303);
  assert.equal(accepted.headers.Location, '/manage/?replied=1');
  assert.equal(calls[1][1]._id, 'feedback-1');
  assert.equal(calls.at(-1)[1].reply, '已收到');
  assert.equal(calls.at(-1)[1].status, 'replied');
  assert.equal((await setup([], token, 0).main({
    ...post, headers: { ...editorHeaders, 'Content-Type': 'application/x-www-form-urlencoded' }
  })).statusCode, 409);
});

test('只有回复入口显示回复表单，历史回复按文本呈现', async () => {
  const row = { _id: 'feedback-1', type: 'bug', content: '反馈', reply: '<script>以前的回复</script>' };
  const { main } = setup([row, { ...row, _id: 'feedback-2', reply: '' }]);
  const viewer = await main({ httpMethod: 'GET', headers });
  assert.doesNotMatch(viewer.body, /发送回复|以前的回复/);
  const editor = await main({ httpMethod: 'GET', headers: { 'X-Feedback-Dashboard-Token': editorToken } });
  assert.match(editor.body, /action="\/manage\/" method="post"/);
  assert.match(editor.body, /&lt;script&gt;以前的回复&lt;\/script&gt;/);
  assert.doesNotMatch(editor.body, /<script>/);
});
