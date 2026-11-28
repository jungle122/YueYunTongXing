const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function feedbackFunction(recent = []) {
  const writes = [];
  const query = { where() { return this; }, orderBy() { return this; }, limit() { return this; }, get: async () => ({ data: recent }), add: async ({ data }) => { writes.push(data); return { _id: 'new-id' }; } };
  const db = { collection: () => query, serverDate: () => 'server-date' };
  const sdk = { init() {}, DYNAMIC_CURRENT_ENV: 'test', database: () => db, getWXContext: () => ({ OPENID: 'actual-user' }) };
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../index.js'), 'utf8'), { require: () => sdk, exports: module.exports, console, Date });
  return { handler: module.exports.main, writes };
}

test('评分必须是整数1至5，无效评分不入库', async () => {
  for (const rating of [0, 6, -1, 2.5, '5', true, {}, []]) {
    const { handler, writes } = feedbackFunction();
    assert.equal((await handler({ type: 'suggestion', content: '建议', rating })).code, 'INVALID_RATING');
    assert.equal(writes.length, 0);
  }
});

test('允许只评分或旧客户端只提交建议，身份与时间由服务端决定', async () => {
  const rated = feedbackFunction();
  assert.equal((await rated.handler({ type: 'suggestion', content: '', rating: 5, openid: 'fake-user', status: 'resolved' })).ok, true);
  assert.equal(rated.writes[0].rating, 5);
  assert.equal(rated.writes[0].openid, 'actual-user');
  assert.equal(rated.writes[0].status, 'new');
  const legacy = feedbackFunction();
  const legacyResult = await legacy.handler({ type: 'suggestion', content: '建议', contact: '过往版本的回信资料', reply: '客户端回复' });
  assert.equal(legacyResult.ok, true);
  assert.equal(legacy.writes[0].rating, null);
  for (const key of ['contact', 'reply']) {
    assert.equal(Object.hasOwn(legacy.writes[0], key), false);
    assert.equal(Object.hasOwn(legacyResult.feedback, key), false);
  }
  assert.equal((await legacy.handler({ type: 'suggestion', content: '' })).code, 'EMPTY_CONTENT');
});

test('重复提交检查包含评分，不把所有纯评分混为一条', async () => {
  const recent = [{ type: 'suggestion', content: '', rating: 4, createdAt: new Date(Date.now() - 10000) }];
  assert.equal((await feedbackFunction(recent).handler({ type: 'suggestion', content: '', rating: 4 })).code, 'DUPLICATE_FEEDBACK');
  assert.equal((await feedbackFunction(recent).handler({ type: 'suggestion', content: '', rating: 5 })).ok, true);
});
