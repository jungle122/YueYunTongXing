const audioCatalog = require("../audio-learning/audio-catalog");
const articleCatalog = require("../text-science/article-catalog");
const audioProgress = require("../../utils/audio-progress");
const user = require("../../utils/user");

const replayPageEntry = require('../../utils/page-entry.js');

function countCompleted(items, storageKey) {
  const progress = user.getUserStorage(storageKey, {}) || {};
  return items.filter(item => Number(progress[item.id]) >= 100).length;
}

Page({
  data: {
    isPageEntering: false,
    audioCompleted: 0,
    audioTotal: 0,
    textCompleted: 0,
    textTotal: 0
  },

  onShow() {
    replayPageEntry(this);
    const songs = audioCatalog.getSongs();
    const articles = articleCatalog.getArticles();
    const { positions, completion } = audioProgress.load();
    this.setData({
      audioCompleted: songs.filter(song => audioProgress.isCompleted(song.id, positions, completion)).length,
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
