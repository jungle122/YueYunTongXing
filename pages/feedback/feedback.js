var userModule = require('../../utils/user.js');

var POSTMARKS = [
  ['粤韵信箱', '寄语', '点按星标，右上角邮戳会随心情变化'],
  ['1 星回执', '细心改', '1 星 · 需改进'],
  ['2 星回执', '再打磨', '2 星 · 一般'],
  ['3 星回执', '续加油', '3 星 · 还不错'],
  ['4 星好评', '很喜欢', '4 星 · 很满意'],
  ['5 星满分', '真棒呀', '5 星 · 非常喜欢']
];

Page({
  data: {
    feedbackTypes: [
      { value: 'suggestion', label: '建议' },
      { value: 'bug', label: '问题' },
      { value: 'praise', label: '表扬' },
      { value: 'other', label: '其他' }
    ],
    selectedType: 'suggestion',
    rating: 0,
    postmarks: POSTMARKS,
    stampRevision: 0,
    ratingOptions: [1, 2, 3, 4, 5],
    feedbackContent: '',
    postcardSent: false,
    isSubmitting: false,
    feedbackHistory: [],
    historyLoading: false,
    historyError: ''
  },

  onShow: function() {
    if (this.checkLogin()) {
      this.loadFeedbackHistory();
    } else {
      this.historyRequest = null;
      this.setData({ feedbackHistory: [], historyLoading: false, historyError: '' });
    }
  },

  onUnload: function() {
    this.historyRequest = null;
  },

  checkLogin: function() {
    if (userModule.isLoggedIn()) return true;

    if (this.loginPromptVisible) return false;
    this.loginPromptVisible = true;

    var self = this;
    wx.showModal({
      title: '提示',
      content: '请先登录后再提交反馈',
      showCancel: false,
      success: function() {
        wx.navigateTo({ url: '/pages/login/login' });
      },
      complete: function() {
        self.loginPromptVisible = false;
      }
    });

    return false;
  },

  selectType: function(e) {
    var value = e.currentTarget.dataset.value;
    if (!this.data.isSubmitting) this.setData({ selectedType: value, postcardSent: false });
  },

  onContentInput: function(e) {
    this.setData({ feedbackContent: e.detail.value, postcardSent: false });
  },

  selectRating: function(e) {
    if (this.data.isSubmitting) return;
    var rating = Number(e.currentTarget.dataset.value);
    this.setData({ rating: rating, postcardSent: false, stampRevision: this.data.stampRevision + 1 });
  },

  clearRating: function() {
    if (!this.data.isSubmitting) this.setData({ rating: 0 });
  },

  feedbackCard: function(item) {
    var type = this.data.feedbackTypes.find(function(option) { return option.value === item.type; });
    var date = new Date(item.createdAt);
    var timeText = item.createdAt && !isNaN(date.getTime())
      ? [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('/') : '';
    return Object.assign({}, item, { typeLabel: type ? type.label : '其他', timeText: timeText });
  },

  loadFeedbackHistory: async function() {
    if (!userModule.isLoggedIn()) return;
    if (!wx.cloud) {
      this.setData({ historyError: '当前版本暂不支持云服务' });
      return;
    }
    var request = {};
    this.historyRequest = request;
    this.setData({ historyLoading: true, historyError: '' });
    try {
      var response = await wx.cloud.callFunction({
        name: 'submitFeedback',
        data: { action: 'listMine' }
      });
      var result = response.result || {};
      if (this.historyRequest !== request) return;
      if (result.ok && Array.isArray(result.feedbacks)) {
        this.setData({ feedbackHistory: result.feedbacks.map(this.feedbackCard, this) });
      } else {
        this.setData({ historyError: '暂时无法读取反馈记录' });
      }
    } catch (error) {
      if (this.historyRequest === request) this.setData({ historyError: '暂时无法读取反馈记录' });
    } finally {
      if (this.historyRequest === request) this.setData({ historyLoading: false });
    }
  },

  submitFeedback: async function() {
    if (this.data.isSubmitting) return;

    var content = this.data.feedbackContent.trim();

    if (!content && !this.data.rating) {
      wx.showToast({ title: '请填写建议或选择评分', icon: 'none' });
      return;
    }
    if (content.length > 500) {
      wx.showToast({ title: '反馈内容不能超过500字', icon: 'none' });
      return;
    }
    if (!userModule.getCurrentUser()) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }
    if (!wx.cloud) {
      wx.showToast({ title: '当前版本暂不支持云服务', icon: 'none', duration: 2500 });
      return;
    }

    this.setData({ isSubmitting: true });
    wx.showLoading({ title: '提交中', mask: true });

    var submitted = false;
    var submitErrorMessage = '';

    try {
      var response = await wx.cloud.callFunction({
        name: 'submitFeedback',
        data: {
          type: this.data.selectedType,
          content: content,
          rating: this.data.rating || null
        }
      });
      var result = response.result || {};

      if (!result.ok) {
        submitErrorMessage = result.message || '提交失败，请稍后再试';
      } else {
        var refreshHistory = this.data.historyLoading || this.data.historyError || !result.feedback || !result.feedback.id;
        var updates = {
          feedbackContent: '',
          postcardSent: true,
          selectedType: 'suggestion',
          rating: 0,
          historyLoading: false,
          historyError: ''
        };
        if (result.feedback && result.feedback.id) {
          var newest = this.feedbackCard(result.feedback);
          updates.feedbackHistory = [newest].concat(this.data.feedbackHistory.filter(function(item) {
            return item.id !== newest.id;
          })).slice(0, 50);
        }
        this.historyRequest = null;
        this.setData(updates);
        if (refreshHistory) this.loadFeedbackHistory();
        submitted = true;
      }
    } catch (error) {
      console.error('提交反馈失败:', error);
      submitErrorMessage = '云服务暂时不可用，请稍后再试';
    } finally {
      wx.hideLoading();
      this.setData({ isSubmitting: false });
    }

    if (submitErrorMessage) {
      wx.showModal({
        title: '提交失败',
        content: submitErrorMessage,
        showCancel: false
      });
      return;
    }

    if (submitted) {
      wx.showToast({ title: '提交成功，感谢反馈！', icon: 'success', duration: 2000 });
    }
  }
});
