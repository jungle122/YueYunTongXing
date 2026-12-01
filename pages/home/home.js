const replayPageEntry = require('../../utils/page-entry.js');

Page({
  data: {
    isPageEntering: false,
    chapters: [
      { chapter: "第一章", title: "学习天地", description: "童谣跟读、文化科普", icon: "/static/ui/paper/chapter-learn.svg", url: "/pages/learn/learn" },
      { chapter: "第二章", title: "游戏乐园", description: "趣味闯关、快乐练习", icon: "/static/ui/paper/chapter-games.svg", url: "/pages/games/games" },
      { chapter: "第三章", title: "原创剧场", description: "趣味绘本、课程手册", icon: "/static/ui/paper/chapter-original.svg", url: "/pages/original/original" },
      { chapter: "第四章", title: "我的成长", description: "收藏记录、学习足迹", icon: "/static/ui/paper/chapter-profile.svg", url: "/pages/profile/profile" }
    ]
  },

  onShow() {
    replayPageEntry(this);
  },

  navigateToModule(event) {
    const url = event.currentTarget.dataset.url;
    if (url) wx.switchTab({ url });
  },

  goToCommunity() {
    wx.navigateTo({ url: "/pages/community/community" });
  }
});
