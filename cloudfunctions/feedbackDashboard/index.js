const { createHash, createHmac, timingSafeEqual } = require('node:crypto');
const cloud = require('wx-server-sdk');
const render = require('./page');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const PAGE_SIZE = 25;
const TOKEN_PATTERN = /^[0-9a-f]{64}$/;
// Public verifier for the initial deployment. The random token is stored on the server.
const DEPLOYED_EDITOR_TOKEN_HASH = '117809dcbac007360adfedc7442c4cf879bda9869830c5cbe646c60801e23269';
const WEBSITE_ORIGIN = 'https://feedback.yueyuntongxing.cloud';
const MAX_REPLY_LENGTH = 500;
const REPLY_FORM_TTL_MS = 2 * 60 * 60 * 1000;
const FEEDBACK_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

function response(statusCode, body, type = 'text/plain', extraHeaders = {}) {
  return {
    statusCode,
    headers: {
      'Content-Type': type + '; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex, nofollow',
      ...extraHeaders
    },
    isBase64Encoded: false,
    body
  };
}

function header(headers, key) {
  const entry = Object.entries(headers || {}).find(([name]) => name.toLowerCase() === key);
  return entry && entry[1];
}

function tokenMatches(provided, expected) {
  return typeof expected === 'string' && TOKEN_PATTERN.test(expected)
    && typeof provided === 'string' && TOKEN_PATTERN.test(provided)
    && timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(provided, 'hex'));
}

function signReplyForm(token, id, expiresAt) {
  return createHmac('sha256', Buffer.from(token, 'hex'))
    .update(['feedback-reply', id, expiresAt].join(':'))
    .digest('hex');
}

async function postReply(event, token) {
  const origin = header(event.headers, 'origin');
  const contentType = header(event.headers, 'content-type') || '';
  if (origin && origin !== 'null' && origin !== WEBSITE_ORIGIN) {
    return response(403, '请从反馈网页提交回复。');
  }
  if (!/^application\/x-www-form-urlencoded(?:;|$)/i.test(contentType)) {
    return response(415, '回复格式无效');
  }
  if (typeof event.body !== 'string' || event.body.length > 16384) return response(400, '回复格式无效');
  const body = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
  const fields = new URLSearchParams(body);
  const id = fields.get('id') || '';
  const expiresAt = Number(fields.get('expiresAt'));
  const now = Date.now();
  if (!FEEDBACK_ID_PATTERN.test(id) || !Number.isSafeInteger(expiresAt)
    || expiresAt <= now || expiresAt > now + REPLY_FORM_TTL_MS
    || !tokenMatches(fields.get('signature'), signReplyForm(token, id, expiresAt))) {
    return response(403, '回复表单无效或已过期，请重新打开反馈网页。');
  }
  const reply = (fields.get('reply') || '').trim();
  if (!reply || reply.length > MAX_REPLY_LENGTH) {
    return response(400, '请选择反馈并填写 1 至 500 字的回复。');
  }

  const command = db.command;
  const result = await db.collection('feedbacks')
    .where({ _id: id, reply: command.or(command.exists(false), command.in(['', null])) })
    .update({ data: { reply, status: 'replied', updatedAt: db.serverDate() } });
  if (result.stats.updated !== 1) return response(409, '该反馈已回复或已移除，请返回列表刷新。');
  return response(303, '', 'text/plain', { Location: '/manage/?replied=1' });
}

exports.main = async function (event = {}) {
  const token = header(event.headers, 'x-feedback-dashboard-token');
  const viewerToken = process.env.FEEDBACK_DASHBOARD_TOKEN;
  const editorToken = process.env.FEEDBACK_DASHBOARD_EDITOR_TOKEN;
  const viewer = tokenMatches(token, viewerToken);
  const editor = !viewer && typeof token === 'string' && TOKEN_PATTERN.test(token)
    && (editorToken
      ? tokenMatches(token, editorToken)
      : tokenMatches(createHash('sha256').update(token).digest('hex'), DEPLOYED_EDITOR_TOKEN_HASH));
  if (!viewer && !editor) return response(403, '访问受限');

  const query = event.queryStringParameters || {};
  const now = Date.now();
  const page = query.page === undefined ? 1 : Number(query.page);
  const before = query.before === undefined ? now : Number(query.before);
  const offset = (page - 1) * PAGE_SIZE;
  try {
    if (event.httpMethod === 'POST' && editor) return await postReply(event, token);
    if (event.httpMethod !== 'GET') return response(405, '此入口不支持提交回复');
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset) || offset > 1000000
      || !Number.isSafeInteger(before) || before <= 0 || before > now) {
      return response(400, '分页链接无效，请返回首页。');
    }
    const fields = { createdAt: true, type: true, rating: true, content: true, _id: false };
    if (editor) Object.assign(fields, { _id: true, reply: true });
    const result = await db.collection('feedbacks')
      .where({ createdAt: db.command.lte(new Date(before)) })
      .orderBy('createdAt', 'desc')
      .orderBy('_id', 'desc')
      .field(fields)
      .skip(offset)
      .limit(PAGE_SIZE + 1)
      .get();
    const expiresAt = now + REPLY_FORM_TTL_MS;
    return response(200, render(result.data.slice(0, PAGE_SIZE), {
      page,
      before,
      hasNext: result.data.length > PAGE_SIZE && offset + PAGE_SIZE <= 1000000,
      editor,
      replyForm: editor ? id => FEEDBACK_ID_PATTERN.test(id)
        ? { expiresAt, signature: signReplyForm(token, id, expiresAt) } : null : null,
      replied: editor && query.replied === '1'
    }), 'text/html');
  } catch (error) {
    console.error('feedbackDashboard database query failed', error.code || error.errCode || 'UNKNOWN');
    return response(503, '反馈服务暂时不可用，请稍后重试。');
  }
};
