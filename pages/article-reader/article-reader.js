var articleCatalog = require("../text-science/article-catalog.js");
var userModule = require("../../utils/user.js");
var learningSyncModule = require("../../utils/learning-sync.js");

Page({
  data: {
    article: null,
    ordinal: "",
    readingHeading: "",
    readingHint: "",
    explanationOpen: false,
    collected: false,
    progress: 0,
    progressStyle: "width:0%",
    viewportHeight: 0,
    fitsOnScreen: false,
    showToast: false,
    toastText: ""
  },

  onLoad(options) {
    var articleId = options && options.itemId ? decodeURIComponent(options.itemId) : "cantonese-history";
    var article = articleCatalog.getArticleById(articleId) || articleCatalog.getArticles()[0];
    var collections = userModule.getUserStorage("text_science_collections", {});
    var progressMap = userModule.getUserStorage("text_science_read_progress", {});
    var progress = Math.max(0, Math.min(100, Number(progressMap[article.id]) || 0));
    var index = articleCatalog.getArticles().findIndex(item => item.id === article.id);
    this.setData({
      article: article,
      ordinal: ["第一篇", "第二篇", "第三篇", "第四篇"][index],
      readingHeading: ["口耳相传", "节日里的歌声", "韵律与节奏", "今天的童谣"][index],
      readingHint: [
        "读《月光光》时，找一找插秧、放牛这些生活场景。",
        "读到节日名字时，想想家里会唱哪一首童谣。",
        "把歌词念出声，听听哪两个句尾听起来相似。",
        "想一想，你最近是从谁那里、或在哪个屏幕上学到童谣的。"
      ][index],
      collected: !!collections[article.id],
      progress: progress,
      progressStyle: "width:" + progress + "%"
    });
  },

  onShow() {
    if (!this.data.article || this.readingStartedAt != null) return;
    this.readingStartedAt = Date.now();
    this.recordLearningHistory(this.data.article, 0);
  },

  onHide() {
    this.saveReadingTime();
  },

  onUnload() {
    this.saveReadingTime();
  },

  saveReadingTime() {
    if (this.readingStartedAt == null) return;
    const elapsed = Math.max(0, Date.now() - this.readingStartedAt) + (this.readingRemainder || 0);
    this.readingStartedAt = null;
    this.readingRemainder = elapsed % 1000;
    const seconds = Math.floor(elapsed / 1000);
    if (seconds > 0) this.recordLearningHistory(this.data.article, seconds);
  },

  onReady() {
    this.detectNonScrollableArticle();
  },

  toggleExplanation() {
    this.setData({ explanationOpen: !this.data.explanationOpen }, () => this.detectNonScrollableArticle());
  },

  onResize() {
    this.detectNonScrollableArticle();
  },

  detectNonScrollableArticle() {
    var self = this;
    wx.createSelectorQuery()
      .select(".reader-scroll").boundingClientRect()
      .select(".reader-content").boundingClientRect()
      .exec(function(results) {
        const [viewport, content] = results || [];
        if (!viewport?.height || !content?.height) return;
        self.setData({
          viewportHeight: viewport.height,
          fitsOnScreen: content.height <= viewport.height + 1
        });
      });
  },

  onScroll(event) {
    const { article, viewportHeight, progress: previous } = this.data;
    const { scrollHeight, scrollTop } = event.detail || {};
    if (!article || !viewportHeight || !(scrollHeight > viewportHeight + 1)) return;
    const visibleBottom = Math.max(0, Number(scrollTop) || 0) + viewportHeight;
    if (visibleBottom >= scrollHeight - 1) return this.markArticleComplete();
    const progress = Math.min(99, Math.floor(visibleBottom / scrollHeight * 100));
    if (progress <= previous) return;
    this.setData({ progress: progress, progressStyle: "width:" + progress + "%" });
    this.persistProgress(progress);
  },

  markArticleComplete() {
    if (!this.data.article || this.data.progress >= 100) return;
    this.setData({ progress: 100, progressStyle: "width:100%" });
    this.persistProgress(100);
  },

  toggleCollect() {
    if (!this.data.article) return;
    var collections = userModule.getUserStorage("text_science_collections", {});
    var nextCollected = !this.data.collected;
    collections[this.data.article.id] = nextCollected;
    userModule.setUserStorage("text_science_collections", collections);
    learningSyncModule.markDirty();
    this.setData({
      collected: nextCollected,
      showToast: true,
      toastText: nextCollected ? "已收藏这篇文章" : "已取消收藏"
    });
    var self = this;
    setTimeout(function() { self.setData({ showToast: false }); }, 1500);
  },

  persistProgress(progress) {
    if (!this.data.article) return;
    var progressMap = userModule.getUserStorage("text_science_read_progress", {});
    const id = this.data.article.id;
    progressMap[id] = Math.max(Number(progressMap[id]) || 0, progress);
    userModule.setUserStorage("text_science_read_progress", progressMap);
    learningSyncModule.markDirty();
  },

  recordLearningHistory(article, seconds) {
    try {
      var history = userModule.getUserStorage("learningHistory", []);
      var today = new Date().toDateString();
      var existingIndex = -1;
      for (var i = 0; i < history.length; i++) {
        if (history[i].itemId === article.id && history[i].type === "article" && new Date(history[i].timestamp).toDateString() === today) {
          existingIndex = i;
          break;
        }
      }
      if (existingIndex >= 0) {
        history[existingIndex].timestamp = new Date().toISOString();
        history[existingIndex].duration = (Number(history[existingIndex].duration) || 0) + seconds;
      } else {
        history.push({ type: "article", title: article.title, itemId: article.id, timestamp: new Date().toISOString(), duration: seconds });
      }
      if (history.length > 100) history.splice(0, history.length - 100);
      userModule.setUserStorage("learningHistory", history);
      learningSyncModule.markDirty();
    } catch (error) {
      console.error("记录文章学习历史失败:", error);
    }
  }
});
