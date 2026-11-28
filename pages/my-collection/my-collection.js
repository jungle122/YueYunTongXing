var userModule = require("../../utils/user.js");
var openContent = require("../../utils/content-navigation.js").openContent;
var learningSync = require("../../utils/learning-sync.js");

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
  onLoad() { this.loadFavorites(); },
  onShow() { this.loadFavorites(); },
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
    var favorites = [];
    var self = this;
    try {
      var audioLikes = userModule.getUserStorage("audio_likes", {});
      Object.keys(audioLikes).forEach(function(songId) {
        if (audioLikes[songId] === true) {
          var numId = songId.replace("song", "");
          var audioData = self.getAudioDataById(parseInt(numId) || songId);
          if (audioData) {
            favorites.push({
              id: songId, title: audioData.title, type: "audio",
              icon: self.getItemIcon("audio"), typeName: self.getItemTypeName("audio"),
              dateStr: "",
              favorited_at: ""
            });
          }
        }
      });
    } catch (e) { console.error("读取音频收藏失败:", e); }
    try {
      var videoFavorites = userModule.getUserStorage("video_favorites", {});
      Object.keys(videoFavorites).forEach(function(videoId) {
        if (videoFavorites[videoId] === true) {
          var videoData = self.getVideoDataById(videoId);
          if (videoData) {
            favorites.push({
              id: videoId, title: videoData.title, type: "video",
              icon: self.getItemIcon("video"), typeName: self.getItemTypeName("video"),
              dateStr: "",
              favorited_at: ""
            });
          }
        }
      });
    } catch (e) { console.error("读取视频收藏失败:", e); }
    try {
      var textCollections = userModule.getUserStorage("text_science_collections", {});
      Object.keys(textCollections).forEach(function(articleId) {
        if (textCollections[articleId] === true) {
          favorites.push({
            id: articleId, title: self.getArticleTitleById(articleId), type: "article",
            icon: self.getItemIcon("article"), typeName: self.getItemTypeName("article"),
            dateStr: "",
            favorited_at: ""
          });
        }
      });
    } catch (e) { console.error("读取文章收藏失败:", e); }
    try {
      var pictureBookFavorites = userModule.getUserStorage("picture_book_favorites", {});
      Object.keys(pictureBookFavorites).forEach(function(bookId) {
        var bookFavorite = pictureBookFavorites[bookId];
        if (bookFavorite) {
          var bookData = typeof bookFavorite === "object" ? bookFavorite : {};
          favorites.push({
            id: bookId,
            title: bookData.title || self.getPictureBookTitleById(bookId),
            type: "pictureBook",
            icon: self.getItemIcon("pictureBook"),
            typeName: self.getItemTypeName("pictureBook"),
            dateStr: self.formatDate(bookData.favoritedAt || new Date().toISOString()),
            favorited_at: bookData.favoritedAt || new Date().toISOString()
          });
        }
      });
    } catch (e) { console.error("读取绘本收藏失败:", e); }
    favorites.sort(function(a, b) { return (Date.parse(b.favorited_at) || 0) - (Date.parse(a.favorited_at) || 0); });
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
    this.setData({ favorites: favorites, favoriteCount: favorites.length, summaryText: summaryText, counts: { ...typeCounts, all: favorites.length } });
    this.refreshVisibleFavorites();
  },
  getArticleTitleById(id) {
    var map = { "cantonese-history": "粤语童谣的历史起源", "festival-rhymes": "传统节日的粤语童谣", "language-features": "粤语童谣的语言特色", "modern-development": "现代粤语童谣的发展" };
    return map[id] || "未知文章";
  },
  getPictureBookTitleById(id) {
    var map = { dangdang: "氹氹转", qiqi: "齐齐望过去", yueguang: "月光光", "duizai-kitchen": "堆仔小厨房" };
    return map[id] || "粤语童谣绘本";
  },
  getAudioDataById(id) {
    var numId = typeof id === "string" ? parseInt(id.replace("song", "")) : id;
    var list = [
      { id: 18, title: "月光光" }, { id: 19, title: "落雨大" }, { id: 20, title: "氹氹转" },
      { id: 21, title: "何家公鸡何家猜" }, { id: 22, title: "洗白白" },
      { id: 23, title: "齐齐望过去" }
    ];
    for (var i = 0; i < list.length; i++) { if (list[i].id === numId) return list[i]; }
    return null;
  },
  getVideoDataById(id) {
    var list = [
      { id: "video1", title: "《氹氹转》" }, { id: "video2", title: "《齐齐望过去》" },
      { id: "video3", title: "《月光光》" }, { id: "video4", title: "小猪佩奇洗白白大作战！" },
      { id: "video5", title: "喜羊羊带你齐齐望过去！" }, { id: "video6", title: "火鸡总动员之何家公鸡魔性对决" },
      { id: "video7", title: "海绵宝宝带你扒龙船！" }, { id: "video8", title: "《走进小马宝莉的细小世界》" },
      { id: "video9", title: "当哪吒遇见氹氹转" }, { id: "video10", title: "《当葫芦娃唱起月光光》" },
      { id: "video11", title: "数字人带你看粤剧" }, { id: "video12", title: "数字人介绍齐齐望过去" },
      { id: "video13", title: "数字人介绍粤语童谣" }, { id: "video14", title: "数字人介绍月光光" },
      { id: "video15", title: "氹氹转改编" }, { id: "video16", title: "落雨大改编" },
      { id: "video17", title: "落雨大改编（二）" }, { id: "video18", title: "月光光改编" }
    ];
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) return list[i]; }
    return null;
  },
  getItemIcon(type) { return { audio: "🎵", video: "🎬", article: "📖", pictureBook: "📚" }[type] || "📄"; },
  getItemTypeName(type) { return { audio: "童谣", video: "视频", article: "文章", pictureBook: "绘本" }[type] || "未知"; },
  formatDate(dateString) {
    var date = new Date(dateString);
    var today = new Date();
    var yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    if (date.toDateString() === today.toDateString()) return "今天";
    if (date.toDateString() === yesterday.toDateString()) return "昨天";
    return date.toLocaleDateString("zh-CN");
  }
});
