const types = new Map([
  ['suggestion', '建议'],
  ['bug', '问题'],
  ['praise', '表扬'],
  ['other', '其他']
]);

const formatTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  dateStyle: 'short',
  timeStyle: 'short',
  hourCycle: 'h23'
});

function escapeHtml(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return value.replace(/[&<>"']/g, character => entities[character]);
}

function feedbackCard(record, editor, replyForm) {
  const date = new Date(record.createdAt?.$date ?? record.createdAt ?? NaN);
  const time = Number.isFinite(date.getTime())
    ? `<time datetime="${date.toISOString()}">${formatTime.format(date)}</time>`
    : '<span>时间未知</span>';
  const rating = Number.isInteger(record.rating) && record.rating >= 1 && record.rating <= 5
    ? `${record.rating} / 5 星` : '未评分';
  const content = typeof record.content === 'string' && record.content.trim()
    ? escapeHtml(record.content) : '<span class="muted">未填写正文</span>';
  const existingReply = typeof record.reply === 'string' && record.reply.trim();
  let tools = '';
  if (editor && existingReply) {
    tools = `<div class="reply"><strong>已回复</strong><p>${escapeHtml(record.reply)}</p></div>`;
  } else if (replyForm && typeof record._id === 'string') {
    const form = replyForm(record._id);
    const id = escapeHtml(record._id);
    if (form) tools = `<form action="/manage/" method="post">
      <input type="hidden" name="id" value="${id}">
      <input type="hidden" name="expiresAt" value="${form.expiresAt}">
      <input type="hidden" name="signature" value="${form.signature}">
      <label for="reply-${id}">给用户的回复</label>
      <textarea id="reply-${id}" name="reply" rows="3" maxlength="500" required></textarea>
      <button type="submit">发送回复</button>
    </form>`;
  }
  return `<article>
    <div class="meta"><strong>${types.get(record.type) || '其他'}</strong>${time}<span>${rating}</span></div>
    <p>${content}</p>${tools}
  </article>`;
}

module.exports = function render(records, { page, before, hasNext, editor = false, replied = false, replyForm = null }) {
  const root = editor ? '/manage/' : '/';
  const title = editor ? '回复反馈' : '建议反馈';
  return `<!doctype html>
<html lang="zh-CN"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>建议反馈 · 粤韵童行</title>
<style>
:root{color-scheme:light;font-family:system-ui,"Microsoft YaHei",sans-serif;color:#182723;background:#f3f7f5}
*{box-sizing:border-box}
body{margin:0}
main{max-width:49rem;margin:auto;padding:clamp(1.25rem,5vw,3rem)}
header,nav{display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap}
h1{font-size:clamp(1.65rem,5vw,2.25rem);margin:.25rem 0 0;letter-spacing:-.035em}
.muted,time{color:#4d635c}
article,.empty{background:#fff;border:1px solid #cddcd5;border-radius:.85rem;padding:1rem 1.25rem;margin:.75rem 0}
section{margin:1.5rem 0}
.meta{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem 1rem;font-size:.9rem}
.meta strong{color:#174d3a;background:#e2f0e8;padding:.2rem .55rem;border-radius:.35rem}
article p{margin:.85rem 0 0;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.65}
a{color:#174d3a;text-underline-offset:.16em;padding:.5rem 0}
a:focus-visible{outline:2px solid #174d3a;outline-offset:.25rem}
.reply,form{margin-top:1rem;padding:1rem;border-radius:.65rem;background:#eaf3ee}
form label{display:block;font-weight:600}
textarea{display:block;width:100%;margin:.6rem 0;padding:.65rem;border:1px solid #88a99b;border-radius:.4rem;font:inherit;color:inherit;resize:vertical}
button{padding:.55rem .85rem;border:0;border-radius:.4rem;background:#174d3a;color:#fff;font:inherit;cursor:pointer}
</style></head>
<body><main>
<header><div><div class="muted">粤韵童行</div><h1>${title}</h1></div><a href="${root}">查看最新反馈</a></header>
${replied ? '<p class="reply" role="status">回复已发送，用户可在小程序内查看。</p>' : ''}
<section aria-label="反馈列表">${records.length ? records.map(record => feedbackCard(record, editor, replyForm)).join('') : '<p class="empty">暂无反馈</p>'}</section>
${page > 1 || hasNext ? `<nav aria-label="分页">
  ${page > 1 ? `<a href="${root}?page=${page - 1}&amp;before=${before}">上一页</a>` : '<span></span>'}
  <span>第 ${page} 页</span>
  ${hasNext ? `<a href="${root}?page=${page + 1}&amp;before=${before}">下一页</a>` : '<span></span>'}
</nav>` : ''}
</main></body></html>`;
};
