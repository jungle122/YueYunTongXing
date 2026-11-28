const audioCatalog = require("../audio-learning/audio-catalog");
const articleCatalog = require("../text-science/article-catalog");
const user = require("../../utils/user");

function countCompleted(items, storageKey) {
  const progress = user.getUserStorage(storageKey, {}) || {};
  return items.filter(item => Number(progress[item.id]) >= 100).length;
}

Page({
  data: {
    audioCompleted: 0,
    audioTotal: 0,
    textCompleted: 0,
    textTotal: 0
  },

  onShow() {
    const songs = audioCatalog.getSongs();
    const articles = articleCatalog.getArticles();
    this.setData({
      audioCompleted: countCompleted(songs, "audio_progress"),
      audioTotal: songs.length,
      textCompleted: countCompleted(articles, "text_science_read_progress"),
      textTotal: articles.length
    });
  },

  goAudio() {
    wx.navigateTo({ url: "/pages/audio-learning/audio-learning" });
  },

  goText() {
    wx.navigateTo({ url: "/pages/text-science/text-science" });
  }
});
