var userModule = require("./user.js");
var communityModule = require("./community.js");
var favoritesUtil = require("./favorites.js");
var gameScores = require("./game-scores.js");

var TIER_BADGES = ["", "1星", "2星", "3星", "4星"];
var TIER_LABELS = ["未解锁", "1星印章", "2星印章", "3星印章", "4星满星"];
var RECORDINGS_STORAGE_KEY = "audio_recordings_v2";
var LEGACY_RECORDINGS_KEY = "parent_child_recordings";

var ACHIEVEMENT_SERIES = [
  {
    id: "study_time",
    seriesName: "粤韵学时",
    icon: "/static/ui/paper/badge-study_60.svg",
    unit: "分钟",
    tiers: [
      { level: 1, target: 1, title: "初启粤韵", desc: "累计学习 1 分钟" },
      { level: 2, target: 30, title: "乐在其中", desc: "累计学习 30 分钟" },
      { level: 3, target: 120, title: "小时学者", desc: "累计学习 120 分钟" },
      { level: 4, target: 300, title: "粤语大师", desc: "累计学习 300 分钟" }
    ]
  },
  {
    id: "checkin_streak",
    seriesName: "连日留印",
    icon: "/static/ui/paper/badge-checkin_3.svg",
    unit: "天",
    tiers: [
      { level: 1, target: 1, title: "初次留印", desc: "连续打卡 1 天" },
      { level: 2, target: 3, title: "三日坚持", desc: "连续打卡 3 天" },
      { level: 3, target: 7, title: "一周达人", desc: "连续打卡 7 天" },
      { level: 4, target: 30, title: "月度之星", desc: "连续打卡 30 天" }
    ]
  },
  {
    id: "checkin_total",
    seriesName: "岁时集印",
    icon: "/static/ui/paper/badge-checkin_7.svg",
    unit: "天",
    tiers: [
      { level: 1, target: 3, title: "初养习惯", desc: "累计打卡 3 天" },
      { level: 2, target: 10, title: "日积月累", desc: "累计打卡 10 天" },
      { level: 3, target: 30, title: "满月集印", desc: "累计打卡 30 天" },
      { level: 4, target: 100, title: "百日传唱", desc: "累计打卡 100 天" }
    ]
  },
  {
    id: "collection",
    seriesName: "岭南藏珍",
    icon: "/static/ui/paper/badge-collect_5.svg",
    unit: "项",
    tiers: [
      { level: 1, target: 1, title: "心头之好", desc: "收藏 1 项内容" },
      { level: 2, target: 5, title: "小收藏家", desc: "收藏 5 项内容" },
      { level: 3, target: 15, title: "满目藏书", desc: "收藏 15 项内容" },
      { level: 4, target: 30, title: "满屋藏珍", desc: "收藏 30 项内容" }
    ]
  },
  {
    id: "game_score",
    seriesName: "游园积分",
    icon: "/static/ui/paper/badge-study_300.svg",
    unit: "分",
    tiers: [
      { level: 1, target: 100, title: "初入游园", desc: "游戏累计 100 分" },
      { level: 2, target: 500, title: "游园熟手", desc: "游戏累计 500 分" },
      { level: 3, target: 1500, title: "游戏达人", desc: "游戏累计 1500 分" },
      { level: 4, target: 3000, title: "游园状元", desc: "游戏累计 3000 分" }
    ]
  },
  {
    id: "game_variety",
    seriesName: "七艺全通",
    icon: "/static/ui/paper/badge-game_variety.svg",
    unit: "种",
    tiers: [
      { level: 1, target: 1, title: "初试身手", desc: "在 1 种游戏中得分" },
      { level: 2, target: 3, title: "三艺小成", desc: "在 3 种游戏中得分" },
      { level: 3, target: 5, title: "五艺全能", desc: "在 5 种游戏中得分" },
      { level: 4, target: 7, title: "七艺满星", desc: "玩遍全部 7 种游戏" }
    ]
  },
  {
    id: "community_share",
    seriesName: "乡音传唱",
    icon: "/static/ui/paper/badge-first_message.svg",
    unit: "条",
    tiers: [
      { level: 1, target: 1, title: "首次分享", desc: "发布 1 条成长分享" },
      { level: 2, target: 5, title: "热心书友", desc: "发布 5 条成长分享" },
      { level: 3, target: 15, title: "社区之星", desc: "发布 15 条成长分享" },
      { level: 4, target: 30, title: "粤韵大使", desc: "发布 30 条成长分享" }
    ]
  },
  {
    id: "audio_recording",
    seriesName: "童声留韵",
    icon: "/static/ui/paper/badge-audio_recording.svg",
    unit: "条",
    tiers: [
      { level: 1, target: 1, title: "初试新声", desc: "保存 1 条童谣录音" },
      { level: 2, target: 5, title: "童声悦耳", desc: "保存 5 条童谣录音" },
      { level: 3, target: 12, title: "小小歌者", desc: "保存 12 条童谣录音" },
      { level: 4, target: 20, title: "留声名家", desc: "保存 20 条童谣录音" }
    ]
  },
  {
    id: "module_explore",
    seriesName: "博学四方",
    icon: "/static/ui/paper/badge-module_explore.svg",
    unit: "类",
    tiers: [
      { level: 1, target: 1, title: "初识一角", desc: "体验 1 类学习内容" },
      { level: 2, target: 2, title: "两全其美", desc: "体验 2 类学习内容" },
      { level: 3, target: 3, title: "三面开花", desc: "体验 3 类学习内容" },
      { level: 4, target: 4, title: "四方通达", desc: "听歌、视频、文章、绘本全体验" }
    ]
  },
  {
    id: "study_sessions",
    seriesName: "学海足迹",
    icon: "/static/ui/paper/badge-first_learn.svg",
    unit: "次",
    tiers: [
      { level: 1, target: 3, title: "初学起步", desc: "累计 3 次学习记录" },
      { level: 2, target: 15, title: "步步向前", desc: "累计 15 次学习记录" },
      { level: 3, target: 50, title: "学海行舟", desc: "累计 50 次学习记录" },
      { level: 4, target: 100, title: "百练成章", desc: "累计 100 次学习记录" }
    ]
  }
];

function countRecordings(v2Map, legacyMap) {
  var total = 0;
  var countedSongs = {};
  if (v2Map && typeof v2Map === "object") {
    Object.keys(v2Map).forEach(function(songId) {
      var list = v2Map[songId];
      if (Array.isArray(list)) {
        var validCount = list.filter(function(item) { return item && item.path; }).length;
        if (validCount > 0) {
          total += validCount;
          countedSongs[songId] = true;
        }
      }
    });
  }
  if (legacyMap && typeof legacyMap === "object") {
    Object.keys(legacyMap).forEach(function(songId) {
      if (!countedSongs[songId] && legacyMap[songId]) total += 1;
    });
  }
  return total;
}

function hasAnyTruthyKey(obj) {
  if (!obj || typeof obj !== "object") return false;
  return Object.keys(obj).some(function(key) { return !!obj[key]; });
}

function countExploredModules(history, audioProgress, textProgress, audioLikes, videoFavorites, textCollections, bookFavorites, booksRead, gameSummary) {
  var modules = {};
  (history || []).forEach(function(item) {
    if (!item || !item.type) return;
    if (item.type === "audio" || item.type === "video" || item.type === "article" || item.type === "pictureBook") {
      modules[item.type] = true;
    }
  });
  if (hasAnyTruthyKey(audioProgress) || hasAnyTruthyKey(audioLikes)) modules.audio = true;
  if (hasAnyTruthyKey(videoFavorites)) modules.video = true;
  if (hasAnyTruthyKey(textProgress) || hasAnyTruthyKey(textCollections)) modules.article = true;
  if (hasAnyTruthyKey(bookFavorites) || hasAnyTruthyKey(booksRead)) modules.pictureBook = true;
  if (gameSummary && Array.isArray(gameSummary.games)) {
    var playedPicture = gameSummary.games.some(function(g) { return g && g.id === "picture" && g.points > 0; });
    if (playedPicture) modules.pictureBook = true;
  }
  return Object.keys(modules).length;
}

function calculateCheckinStreak(checkins, todayStr, yesterdayStr) {
  if (!Array.isArray(checkins) || checkins.length === 0) return 0;
  var sorted = checkins.slice().sort().reverse();
  if (sorted[0] !== todayStr && sorted[0] !== yesterdayStr) return 0;
  var streak = 1;
  for (var i = 1; i < sorted.length; i += 1) {
    var prev = new Date(sorted[i - 1]);
    var curr = new Date(sorted[i]);
    if ((prev - curr) / (1000 * 60 * 60 * 24) === 1) streak += 1;
    else break;
  }
  return streak;
}

function formatDateOffset(offsetDays) {
  var date = new Date(Date.now() + offsetDays * 86400000);
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
}

function collectMetrics(overrideMetrics) {
  if (overrideMetrics) return overrideMetrics;
  var checkins = userModule.getUserStorage("checkins", []);
  if (!Array.isArray(checkins)) checkins = [];
  var todayStr = formatDateOffset(0);
  var yesterdayStr = formatDateOffset(-1);
  var streak = calculateCheckinStreak(checkins, todayStr, yesterdayStr);
  var learningStats = communityModule.getLearningStats();
  var history = userModule.getUserStorage("learningHistory", []);
  if (!Array.isArray(history)) history = [];
  var postsSent = Math.max(0, Number(userModule.getUserStorage("community_posts_sent", 0)) || 0);
  var favCount = favoritesUtil.getValidFavoriteCount();
  var gameSummary = gameScores.getSummary();
  var gamesPlayed = (gameSummary.games || []).filter(function(g) { return g && g.points > 0; }).length;
  var recordingCount = countRecordings(
    userModule.getUserStorage(RECORDINGS_STORAGE_KEY, {}),
    userModule.getUserStorage(LEGACY_RECORDINGS_KEY, {})
  );
  var exploredModules = countExploredModules(
    history,
    userModule.getUserStorage("audio_progress", {}),
    userModule.getUserStorage("text_science_read_progress", {}),
    userModule.getUserStorage("audio_likes", {}),
    userModule.getUserStorage("video_favorites", {}),
    userModule.getUserStorage("text_science_collections", {}),
    userModule.getUserStorage("picture_book_favorites", {}),
    userModule.getUserStorage("picture_books_read", {}),
    gameSummary
  );

  return {
    study_time: Math.max(0, Number(learningStats.totalMinutes) || 0),
    checkin_streak: streak,
    checkin_total: checkins.length,
    collection: favCount,
    game_score: Math.max(0, Number(gameSummary.total) || 0),
    game_variety: gamesPlayed,
    community_share: postsSent,
    audio_recording: recordingCount,
    module_explore: exploredModules,
    study_sessions: history.length
  };
}

function evaluateSeries(series, rawValue) {
  var value = Math.max(0, Math.floor(Number(rawValue) || 0));
  var tiers = series.tiers;
  var tierCount = tiers.length;
  var currentTier = 0;
  for (var i = 0; i < tierCount; i += 1) {
    if (value >= tiers[i].target) currentTier = tiers[i].level;
    else break;
  }
  var unlocked = currentTier > 0;
  var isMaxed = currentTier >= tierCount;
  var activeTierObj = unlocked ? tiers[currentTier - 1] : null;
  var nextTierObj = isMaxed ? tiers[tierCount - 1] : tiers[currentTier];
  var displayCurrent = Math.min(value, nextTierObj.target);
  var progressPercent = nextTierObj.target > 0
    ? Math.min(100, Math.round((displayCurrent / nextTierObj.target) * 100))
    : 0;

  var milestones = tiers.map(function(tier) {
    var reached = value >= tier.target;
    var isNext = !isMaxed && tier.level === nextTierObj.level;
    return {
      level: tier.level,
      badge: TIER_BADGES[tier.level] || (tier.level + "星"),
      title: tier.title,
      desc: tier.desc,
      target: tier.target,
      reached: reached,
      isNext: isNext,
      statusText: reached ? "已达成" : (isNext ? (value + "/" + tier.target) : "未解锁")
    };
  });

  var pips = tiers.map(function(tier) {
    return { level: tier.level, active: tier.level <= currentTier };
  });

  return {
    id: series.id,
    seriesName: series.seriesName,
    icon: series.icon,
    unit: series.unit,
    displayName: activeTierObj ? activeTierObj.title : series.seriesName,
    cardDesc: isMaxed ? activeTierObj.desc : nextTierObj.desc,
    currentValue: value,
    current: displayCurrent,
    target: nextTierObj.target,
    progressLabel: isMaxed ? "满星" : (displayCurrent + "/" + nextTierObj.target),
    progressPercent: progressPercent,
    tier: currentTier,
    tierCount: tierCount,
    tierBadge: TIER_BADGES[currentTier] || "",
    tierLabel: TIER_LABELS[currentTier] || (currentTier + "星"),
    nextTierTitle: nextTierObj.title,
    nextTarget: nextTierObj.target,
    unlocked: unlocked,
    isMaxed: isMaxed,
    pips: pips,
    milestones: milestones
  };
}

function evaluateAchievements(overrideMetrics) {
  var metrics = collectMetrics(overrideMetrics);
  var items = ACHIEVEMENT_SERIES.map(function(series) {
    return evaluateSeries(series, metrics[series.id]);
  });
  var unlockedTierCount = items.reduce(function(sum, item) { return sum + item.tier; }, 0);
  var totalTierCount = items.reduce(function(sum, item) { return sum + item.tierCount; }, 0);
  var unlockedSeriesCount = items.filter(function(item) { return item.unlocked; }).length;
  return {
    items: items,
    unlockedTierCount: unlockedTierCount,
    totalTierCount: totalTierCount,
    unlockedSeriesCount: unlockedSeriesCount,
    totalSeriesCount: items.length
  };
}

module.exports = {
  ACHIEVEMENT_SERIES: ACHIEVEMENT_SERIES,
  evaluateAchievements: evaluateAchievements,
  evaluateSeries: evaluateSeries,
  countRecordings: countRecordings
};
