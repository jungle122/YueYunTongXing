var userModule = require("../../utils/user.js");
var favoritesUtil = require("../../utils/favorites.js");

function buildWeek(history) {
  const weekday = ["日", "一", "二", "三", "四", "五", "六"];
  const counts = Object.create(null);
  history.forEach(item => {
    const day = new Date(item.timestamp).toDateString();
    counts[day] = (counts[day] || 0) + Math.max(0, Number(item.duration) || 0);
  });
  const today = new Date();
  const days = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6 + index);
    const key = day.toDateString();
    return { key, label: index === 6 ? "今" : weekday[day.getDay()], count: Math.floor((counts[key] || 0) / 60), today: index === 6 };
  });
  const maximum = Math.max(1, ...days.map(day => day.count));
  return days.map(day => ({ ...day, height: Math.round(day.count / maximum * 100) }));
}

Page({
  data: {
    week: [],
    weekMinutes: 0,
    distributionCount: 0,
    distributionMinutes: 0,
    ringStyle: "",
    stats: {
      totalHours: 0,
      totalTimeValue: 0,
      totalTimeUnit: "分钟",
      totalLearningDays: 0,
      currentStreak: 0,
      totalFavorites: 0,
      categoryStats: {
        audio: { count: 0, minutes: 0 },
        video: { count: 0, minutes: 0 },
        article: { count: 0, minutes: 0 }
      }
    }
  },
  onLoad() {
    this.pageVisible = true;
    this.calculateStats();
    this.refreshAfterProfileReady();
  },
  onShow() {
    this.pageVisible = true;
    this.calculateStats();
    this.refreshAfterProfileReady();
  },
  onHide() { this.pageVisible = false; },
  onUnload() { this.pageVisible = false; },
  refreshAfterProfileReady() {
    var app = typeof getApp === "function" ? getApp() : null;
    var ready = app && app.globalData && app.globalData.profileReady;
    if (!ready || typeof ready.then !== "function") return;
    var self = this;
    ready.then(function() {
      if (self.pageVisible) self.calculateStats();
    }).catch(function() {});
  },
  goBack() {
    var pages = getCurrentPages();
    if (pages && pages.length > 1) { wx.navigateBack(); }
    else { wx.switchTab({ url: "/pages/profile/profile" }); }
  },
  calculateStats() {
    var history = userModule.getUserStorage("learningHistory", []);
    var totalSeconds = history.reduce(function(total, item) { return total + Math.max(0, Number(item.duration) || 0); }, 0);
    var totalHours = Math.floor(totalSeconds / 3600);
    var totalMinutes = Math.floor(totalSeconds / 60);
    var totalTimeValue = totalMinutes >= 60 ? Number((totalMinutes / 60).toFixed(1)) : totalMinutes;
    var totalTimeUnit = totalMinutes >= 60 ? "小时" : "分钟";
    var learningDaysSet = {};
    history.forEach(function(item) {
      var date = new Date(item.timestamp).toDateString();
      learningDaysSet[date] = true;
    });
    var totalLearningDays = Object.keys(learningDaysSet).length;
    var currentStreak = this.calculateStreak(history);
    var favoriteCount = favoritesUtil.getValidFavoriteCount();
    var catStats = { audio: { count: 0, totalTime: 0 }, video: { count: 0, totalTime: 0 }, article: { count: 0, totalTime: 0 } };
    history.forEach(function(item) {
      if (Object.prototype.hasOwnProperty.call(catStats, item.type)) {
        catStats[item.type].count++;
        catStats[item.type].totalTime += Math.max(0, Number(item.duration) || 0);
      }
    });
    var totalCategoryCount = catStats.audio.count + catStats.video.count + catStats.article.count;
    var duration = catStats.audio.totalTime + catStats.video.totalTime + catStats.article.totalTime;
    var getShare = function(time) {
      return duration ? time / duration * 100 : 0;
    };
    var audioEnd = getShare(catStats.audio.totalTime);
    var videoEnd = audioEnd + getShare(catStats.video.totalTime);
    var week = buildWeek(history);
    this.setData({
      week: week,
      weekMinutes: week.reduce((sum, day) => sum + day.count, 0),
      distributionCount: totalCategoryCount,
      distributionMinutes: Math.floor(duration / 60),
      ringStyle: duration ? "background:conic-gradient(#c48f35 0 " + audioEnd + "%,#c37657 " + audioEnd + "% " + videoEnd + "%,#68805b " + videoEnd + "% 100%);" : "",
      "stats.totalHours": totalHours,
      "stats.totalTimeValue": totalTimeValue,
      "stats.totalTimeUnit": totalTimeUnit,
      "stats.totalLearningDays": totalLearningDays,
      "stats.currentStreak": currentStreak,
      "stats.totalFavorites": favoriteCount,
      "stats.categoryStats.audio.count": catStats.audio.count,
      "stats.categoryStats.audio.minutes": Math.floor(catStats.audio.totalTime / 60),
      "stats.categoryStats.audio.share": Math.round(audioEnd),
      "stats.categoryStats.video.count": catStats.video.count,
      "stats.categoryStats.video.minutes": Math.floor(catStats.video.totalTime / 60),
      "stats.categoryStats.video.share": Math.round(getShare(catStats.video.totalTime)),
      "stats.categoryStats.article.count": catStats.article.count,
      "stats.categoryStats.article.minutes": Math.floor(catStats.article.totalTime / 60),
      "stats.categoryStats.article.share": Math.round(getShare(catStats.article.totalTime))
    });
  },
  calculateStreak(historyList) {
    if (!historyList || historyList.length === 0) return 0;
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    var dateSet = {};
    historyList.forEach(function(item) {
      var d = new Date(item.timestamp);
      d.setHours(0, 0, 0, 0);
      dateSet[d.getTime()] = true;
    });
    var dates = Object.keys(dateSet).map(Number).sort(function(a, b) { return b - a; });
    var streak = 0;
    var currentDate = new Date(today);
    for (var idx = 0; idx < dates.length; idx++) {
      var historyDate = new Date(dates[idx]);
      var diffDays = Math.floor((currentDate - historyDate) / (1000 * 60 * 60 * 24));
      if (diffDays <= 1) { streak++; currentDate = historyDate; }
      else { break; }
    }
    return streak;
  }
});
