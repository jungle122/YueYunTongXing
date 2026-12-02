const replayPageEntry = require('../../utils/page-entry.js');
const userModule = require('../../utils/user.js');

const HOME_LOGIN_DISMISSED_KEY = 'home_login_prompt_dismissed';

Page({
  data: {
    isPageEntering: false,
    showLoginBanner: false,
    chapters: [
      { chapter: "第一章", title: "学习天地", description: "童谣跟读、文化科普", icon: "/static/ui/paper/chapter-learn.svg", url: "/pages/learn/learn" },
      { chapter: "第二章", title: "游戏乐园", description: "趣味闯关、快乐练习", icon: "/static/ui/paper/chapter-games.svg", url: "/pages/games/games" },
      { chapter: "第三章", title: "原创剧场", description: "趣味绘本、课程手册", icon: "/static/ui/paper/chapter-original.svg", url: "/pages/original/original" },
      { chapter: "第四章", title: "我的成长", description: "收藏记录、学习足迹", icon: "/static/ui/paper/chapter-profile.svg", url: "/pages/profile/profile" }
    ]
  },

  onShow() {
    this.pageVisible = true;
    replayPageEntry(this);
    this.refreshLoginBanner();
  },

  onHide() {
    this.pageVisible = false;
  },

  onUnload() {
    this.pageVisible = false;
  },

  async refreshLoginBanner() {
    const request = this.bannerRequest = {};
    if (userModule.isLoggedIn() || wx.getStorageSync(HOME_LOGIN_DISMISSED_KEY)) {
      if (this.data.showLoginBanner) this.setData({ showLoginBanner: false });
      return;
    }
    const app = typeof getApp === 'function' ? getApp() : null;
    const ready = app && app.globalData && app.globalData.profileReady;
    if (ready && typeof ready.then === 'function') {
      try { await ready; } catch (error) {}
    }
    if (!this.pageVisible || this.bannerRequest !== request) return;
    const shouldShow = !userModule.isLoggedIn() && !wx.getStorageSync(HOME_LOGIN_DISMISSED_KEY);
    if (this.data.showLoginBanner !== shouldShow) {
      this.setData({ showLoginBanner: shouldShow });
    }
  },

  goToLogin() {
    wx.navigateTo({ url: "/pages/login/login" });
  },

  dismissLoginBanner() {
    try { wx.setStorageSync(HOME_LOGIN_DISMISSED_KEY, true); } catch (error) {}
    this.setData({ showLoginBanner: false });
  },

  navigateToModule(event) {
    const url = event.currentTarget.dataset.url;
    if (url) wx.switchTab({ url });
  },

  goToCommunity() {
    wx.navigateTo({ url: "/pages/community/community" });
  }
});
