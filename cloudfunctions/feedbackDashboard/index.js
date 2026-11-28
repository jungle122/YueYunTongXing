const { timingSafeEqual } = require('node:crypto');
const cloud = require('wx-server-sdk');
const render = require('./page');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const PAGE_SIZE = 25;
const TOKEN_PATTERN = /^[0-9a-f]{64}$/;

function response(statusCode, body, type = 'text/plain') {
  return {
    statusCode,
    headers: {
      'Content-Type': type + '; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex, nofollow'
    },
    isBase64Encoded: false,
    body
  };
}

function authorized(headers) {
  const expected = process.env.FEEDBACK_DASHBOARD_TOKEN;
  const entry = Object.entries(headers || {}).find(([name]) => name.toLowerCase() === 'x-feedback-dashboard-token');
  const provided = entry && entry[1];
  return typeof expected === 'string' && TOKEN_PATTERN.test(expected)
    && typeof provided === 'string' && TOKEN_PATTERN.test(provided)
    && timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(provided, 'hex'));
}

exports.main = async function (event = {}) {
  if (!authorized(event.headers)) return response(403, '访问受限');
  if (event.httpMethod !== 'GET') return response(405, '仅支持查看反馈');

  const query = event.queryStringParameters || {};
  const now = Date.now();
  const page = query.page === undefined ? 1 : Number(query.page);
  const before = query.before === undefined ? now : Number(query.before);
  const offset = (page - 1) * PAGE_SIZE;
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset) || offset > 1000000
    || !Number.isSafeInteger(before) || before <= 0 || before > now) {
    return response(400, '分页链接无效，请返回首页。');
  }

  try {
    const result = await db.collection('feedbacks')
      .where({ createdAt: db.command.lte(new Date(before)) })
      .orderBy('createdAt', 'desc')
      .orderBy('_id', 'desc')
      .field({ createdAt: true, type: true, rating: true, content: true, _id: false })
      .skip(offset)
      .limit(PAGE_SIZE + 1)
      .get();
    return response(200, render(result.data.slice(0, PAGE_SIZE), {
      page,
      before,
      hasNext: result.data.length > PAGE_SIZE && offset + PAGE_SIZE <= 1000000
    }), 'text/html');
  } catch (error) {
    console.error('feedbackDashboard database query failed', error.code || error.errCode || 'UNKNOWN');
    return response(503, '暂时无法加载反馈，请稍后刷新。');
  }
};
