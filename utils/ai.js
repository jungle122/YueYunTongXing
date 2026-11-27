var unavailableMessage = '讲解暂时不可用，请稍后再试';
var cloudErrorMessages = new Map([
  ['INVALID_CONTENT', '当前内容暂不支持讲解'],
  ['INVALID_QUESTION', '请输入1至200字的问题'],
  ['IDENTITY_UNAVAILABLE', '暂时无法确认微信身份，请重新打开小程序'],
  ['AI_DISABLED', '讲解暂未开放'],
  ['AI_TEST_ONLY', '讲解正在小范围体验中'],
  ['AI_BUSY', '讲解服务繁忙，请稍后再试'],
  ['AI_TIMEOUT', '等待讲解超时，请稍后再试'],
  ['QUESTION_UNSAFE', '请换一个与当前童谣或文章有关的问题'],
  ['ANSWER_UNSAFE', '暂时无法提供合适的讲解，请换个问法'],
  ['DAILY_LIMIT', '今天的讲解次数已用完，明天再来吧'],
  ['RATE_LIMIT', '请稍等几秒，再问一个问题']
]);

function callAI(data) {
  if (!wx.cloud || !wx.cloud.callFunction) return Promise.reject(new Error('当前版本暂不支持讲解'));
  let timer;
  return Promise.race([
    Promise.resolve().then(function() {
      return wx.cloud.callFunction({ name: 'aiExplain', data: data });
    }).catch(function() { throw new Error(unavailableMessage); }),
    new Promise(function(_, reject) { timer = setTimeout(function() { reject(new Error('等待讲解超时，请稍后再试')); }, 45000); })
  ]).then(function(response) {
    var result = response && response.result;
    if (!result || !result.ok) throw new Error(cloudErrorMessages.get(result && result.code) || unavailableMessage);
    return result;
  }).finally(function() { clearTimeout(timer); });
}

module.exports = { callAI: callAI };
