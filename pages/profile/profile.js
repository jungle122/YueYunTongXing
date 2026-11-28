var userModule = require('../../utils/user.js');
var learningSync = require('../../utils/learning-sync.js');
var gameScores = require('../../utils/game-scores.js');
var cloudUser = require('../../utils/cloud-user.js');
var stickerAvatars = require('../../utils/avatars.js').STICKER_AVATARS;

Page({
  data: {
    isPageEntering: false,
    isLoggedIn: false,
    userNickname: "",
    userAvatar: "",
    userAvatarType: "emoji",
    accountEditor: false,
    editorSaving: false,
    editorError: "",
    editorNickname: "",
    editorAvatarIndex: -1,
    stickerAvatars: stickerAvatars,
    stats: {
      learningDays: 0,
      favoriteCount: 0,
      currentStreak: 0
    }
  },
  onLoad() {
    this.checkLoginStatus();
    this.loadStats();
  },
  onShow() {
    this.playEntryAnimation();
    this.checkLoginStatus();
    this.loadStats();
  },
  onHide() {
    this.closeEditor();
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
    this.openEditor();
  },
  goToLogin() {
    this.openEditor();
  },
  openEditor() {
    const profile = userModule.getCurrentUser();
    const avatarIndex = profile ? stickerAvatars.findIndex(item => item.src === profile.avatar) : 0;
    this.setData({
      accountEditor: true,
      editorNickname: profile ? profile.nickname || "" : "",
      editorAvatarIndex: avatarIndex,
      editorError: ""
    });
    wx.hideTabBar({ animation: false, fail() {} });
  },
  closeEditor() {
    if (!this.data.accountEditor) return;
    this.setData({ accountEditor: false });
    wx.showTabBar({ animation: false, fail() {} });
  },
  noop() {},
  editNickname(event) {
    this.setData({ editorNickname: event.detail.value });
  },
  selectEditorAvatar(event) {
    this.setData({ editorAvatarIndex: Number(event.currentTarget.dataset.index) });
  },
  async saveEditor() {
    if (this.data.editorSaving) return;
    const nickname = this.data.editorNickname.trim();
    if (!nickname) {
      this.setData({ editorError: "请输入昵称" });
      return;
    }
    const profile = userModule.getCurrentUser() || {};
    const selected = stickerAvatars[this.data.editorAvatarIndex];
    this.setData({ editorSaving: true, editorError: "" });
    try {
      await cloudUser.saveProfile({
        userId: profile.userId || "",
        nickname,
        avatar: selected ? selected.src : profile.avatar,
        avatarType: selected ? "sticker" : profile.avatarType,
        communityAvatarFileID: selected ? "" : profile.communityAvatarFileID
      });
      wx.removeStorageSync("profileSignedOut");
      if (!profile.cloudProfile) {
        await learningSync.restore().catch(error => console.error("恢复学习数据失败:", error));
      }
      this.checkLoginStatus();
      this.loadStats();
      this.closeEditor();
    } catch (error) {
      this.setData({ editorError: error.message || "资料保存失败，请稍后再试" });
    } finally {
      this.setData({ editorSaving: false });
    }
  },
  goToFeedback() {
    wx.navigateTo({ url: "/pages/feedback/feedback" });
  },
  requestLogout() {
    wx.showModal({
      title: "退出登录",
      content: "退出当前体验账号？",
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
    var favoriteGroups = ["audio_likes", "video_favorites", "text_science_collections", "picture_book_favorites"];
    var favCount = favoriteGroups.reduce(function(total, storageKey) {
      var group = userModule.getUserStorage(storageKey, {});
      return total + Object.keys(group).filter(function(key) { return !!group[key]; }).length;
    }, 0);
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
