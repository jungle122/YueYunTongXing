var userModule = require('../../utils/user.js');
var learningSync = require('../../utils/learning-sync.js');
var gameScores = require('../../utils/game-scores.js');
var favoritesUtil = require('../../utils/favorites.js');

Page({
  data: {
    isPageEntering: false,
    isLoggedIn: false,
    userNickname: "",
    userAvatar: "",
    userAvatarType: "emoji",
    stats: {
      learningDays: 0,
      favoriteCount: 0,
      currentStreak: 0
    }
  },
  onLoad() {
    this.pageVisible = true;
    this.checkLoginStatus();
    this.loadStats();
    this.refreshAfterProfileReady();
  },
  onShow() {
    this.pageVisible = true;
    this.playEntryAnimation();
    this.checkLoginStatus();
    this.loadStats();
    this.refreshAfterProfileReady();
  },
  onHide() { this.pageVisible = false; },
  onUnload() { this.pageVisible = false; },
  refreshAfterProfileReady() {
    var app = typeof getApp === 'function' ? getApp() : null;
    var ready = app && app.globalData && app.globalData.profileReady;
    if (!ready || typeof ready.then !== 'function') return;
    var self = this;
    ready.then(function() {
      if (self.pageVisible) {
        self.checkLoginStatus();
        self.loadStats();
      }
    }).catch(function() {});
  },
  playEntryAnimation() {
    this.setData({ isPageEntering: false }, () => {
      this.setData({ isPageEntering: true });
    });
  },
  goToMyCollection() {
    wx.navigateTo({ url: "/pages/my-collection/my-collection" });
  },
  goToHistory() {
    wx.navigateTo({ url: "/pages/history/history" });
  },
  goToLearningStats() {
    wx.navigateTo({ url: "/pages/learning-stats/learning-stats" });
  },
  goToSettings() {
    wx.navigateTo({ url: "/pages/settings/settings" });
  },
  goToLogin() {
    wx.navigateTo({ url: "/pages/login/login" });
  },
  goToFeedback() {
    wx.navigateTo({ url: "/pages/feedback/feedback" });
  },
  requestLogout() {
    wx.showModal({
      title: "退出登录",
      content: "退出后将暂停云端同步，再次登录即可恢复学习资料。确定退出吗？",
      success: async ({ confirm }) => {
        if (!confirm) return;
        await Promise.allSettled([learningSync.syncNow(), gameScores.syncScores()]);
        wx.setStorageSync("profileSignedOut", true);
        userModule.logout();
        this.checkLoginStatus();
        this.loadStats();
      }
    });
  },
  checkLoginStatus() {
    var user = userModule.getCurrentUser();
    if (user) {
      this.setData({
        isLoggedIn: true,
        userNickname: user.nickname || "用户",
        userAvatar: user.avatar || "",
        userAvatarType: user.avatarType || "emoji"
      });
    } else {
      this.setData({ isLoggedIn: false, userNickname: "", userAvatar: "", userAvatarType: "emoji" });
    }
  },
  loadStats() {
    var historyList = userModule.getUserStorage('learningHistory', []);
    if (!Array.isArray(historyList)) historyList = [];

    var learningDaysSet = new Set();
    historyList.forEach(function(item) {
      if (item && item.timestamp) {
        var date = new Date(item.timestamp).toDateString();
        learningDaysSet.add(date);
      }
    });
    var favCount = favoritesUtil.getValidFavoriteCount();
    var currentStreak = this.calculateStreak(historyList);
    this.setData({
      "stats.learningDays": learningDaysSet.size,
      "stats.favoriteCount": favCount,
      "stats.currentStreak": currentStreak
    });
  },
  calculateStreak(historyList) {
    if (!historyList || historyList.length === 0) return 0;
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    var dates = [].concat(Array.from(new Set(historyList.filter(function(item) { return item && item.timestamp; }).map(function(item) {
      var d = new Date(item.timestamp);
      d.setHours(0, 0, 0, 0);
      return d.getTime();
    })))).sort(function(a, b) { return b - a; });
    var streak = 0;
    var currentDate = new Date(today);
    for (var idx = 0; idx < dates.length; idx++) {
      var dateTime = dates[idx];
      var historyDate = new Date(dateTime);
      var diffDays = Math.floor((currentDate - historyDate) / (1000 * 60 * 60 * 24));
      if (diffDays <= 1) {
        streak++;
        currentDate = historyDate;
      } else {
        break;
      }
    }
    return streak;
  },
  onAvatarError() {
    this.setData({ userAvatar: "" });
  }
});
