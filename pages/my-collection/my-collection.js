var userModule = require("../../utils/user.js");
var openContent = require("../../utils/content-navigation.js").openContent;
var learningSync = require("../../utils/learning-sync.js");
var favoritesUtil = require("../../utils/favorites.js");

const videoGate = require("../../utils/original-video");

Page({
  data: {
    favorites: [],
    visibleFavorites: [],
    filter: "all",
    counts: {},
    filters: [
      { id: "all", label: "全部" },
      { id: "audio", label: "童谣" },
      { id: "video", label: "视频" },
      { id: "article", label: "文章" },
      { id: "pictureBook", label: "绘本" }
    ],
    favoriteCount: 0,
    summaryText: ""
  },
  onLoad() {
    this.pageVisible = true;
    this.loadFavorites();
    this.refreshAfterProfileReady();
  },
  onShow() {
    videoGate.check(this, true);
    this.pageVisible = true;
    this.loadFavorites();
    this.refreshAfterProfileReady();
  },
  onHide() { videoGate.invalidate(this); this.pageVisible = false; },
  onUnload() { videoGate.invalidate(this); this.pageVisible = false; },
  refreshAfterProfileReady() {
    var app = typeof getApp === "function" ? getApp() : null;
    var ready = app && app.globalData && app.globalData.profileReady;
    if (!ready || typeof ready.then !== "function") return;
    var self = this;
    ready.then(function() {
      if (self.pageVisible) self.loadFavorites();
    }).catch(function() {});
  },
  goVideo() { return videoGate.navigate(this); },
  openRecord: openContent,
  removeFavorite(event) {
    const { type, id } = event.currentTarget.dataset;
    const key = { audio: "audio_likes", video: "video_favorites", article: "text_science_collections", pictureBook: "picture_book_favorites" }[type];
    if (!key || !id) return;
    const saved = userModule.getUserStorage(key, {});
    if (!saved[id]) return;
    delete saved[id];
    userModule.setUserStorage(key, saved);
    learningSync.markDirty();
    this.loadFavorites();
  },
  changeFilter(event) {
    this.setData({ filter: event.currentTarget.dataset.id });
    this.refreshVisibleFavorites();
  },
  refreshVisibleFavorites() {
    const filter = this.data.filter;
    this.setData({
      visibleFavorites: filter === "all" ? this.data.favorites : this.data.favorites.filter(item => item.type === filter)
    });
  },
  goBack() {
    var pages = getCurrentPages();
    if (pages && pages.length > 1) { wx.navigateBack(); }
    else { wx.switchTab({ url: "/pages/profile/profile" }); }
  },
  loadFavorites() {
    var favorites = favoritesUtil.getValidFavorites();
    var typeCounts = { audio: 0, video: 0, pictureBook: 0, article: 0 };
    favorites.forEach(function(item) {
      if (typeCounts[item.type] !== undefined) typeCounts[item.type]++;
    });
    var labels = { audio: "音频", video: "视频", pictureBook: "绘本", article: "文章" };
    var summaryText = ["audio", "video", "pictureBook", "article"].filter(function(type) {
      return typeCounts[type] > 0;
    }).map(function(type) {
      return labels[type] + " " + typeCounts[type];
    }).join(" · ");
    this.setData({
      favorites: favorites,
      favoriteCount: favorites.length,
      summaryText: summaryText,
      counts: { ...typeCounts, all: favorites.length }
    });
    this.refreshVisibleFavorites();
  }
});
