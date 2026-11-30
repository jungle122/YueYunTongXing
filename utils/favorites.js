var userModule = require("./user.js");

var AUDIO_CATALOG = [
  { id: 18, title: "月光光" },
  { id: 19, title: "落雨大" },
  { id: 20, title: "氹氹转" },
  { id: 21, title: "何家公鸡何家猜" },
  { id: 22, title: "洗白白" },
  { id: 23, title: "齐齐望过去" }
];

var VIDEO_CATALOG = [
  { id: "video1", title: "《氹氹转》" },
  { id: "video2", title: "《齐齐望过去》" },
  { id: "video3", title: "《月光光》" },
  { id: "video4", title: "小猪佩奇洗白白大作战！" },
  { id: "video5", title: "喜羊羊带你齐齐望过去！" },
  { id: "video6", title: "火鸡总动员之何家公鸡魔性对决" },
  { id: "video7", title: "海绵宝宝带你扒龙船！" },
  { id: "video8", title: "《走进小马宝莉的细小世界》" },
  { id: "video9", title: "当哪吒遇见氹氹转" },
  { id: "video10", title: "《当葫芦娃唱起月光光》" },
  { id: "video11", title: "数字人带你看粤剧" },
  { id: "video12", title: "数字人介绍齐齐望过去" },
  { id: "video13", title: "数字人介绍粤语童谣" },
  { id: "video14", title: "数字人介绍月光光" },
  { id: "video15", title: "氹氹转改编" },
  { id: "video16", title: "落雨大改编" },
  { id: "video17", title: "落雨大改编（二）" },
  { id: "video18", title: "月光光改编" }
];

var ARTICLE_MAP = {
  "cantonese-history": "粤语童谣的历史起源",
  "festival-rhymes": "传统节日的粤语童谣",
  "language-features": "粤语童谣的语言特色",
  "modern-development": "现代粤语童谣的发展"
};

var BOOK_MAP = {
  dangdang: "氹氹转",
  qiqi: "齐齐望过去",
  yueguang: "月光光",
  "duizai-kitchen": "堆仔小厨房"
};

function getAudioById(id) {
  var numId = typeof id === "string" ? parseInt(id.replace("song", ""), 10) : id;
  for (var i = 0; i < AUDIO_CATALOG.length; i++) {
    if (AUDIO_CATALOG[i].id === numId) return AUDIO_CATALOG[i];
  }
  return null;
}

function getVideoById(id) {
  for (var i = 0; i < VIDEO_CATALOG.length; i++) {
    if (VIDEO_CATALOG[i].id === id) return VIDEO_CATALOG[i];
  }
  return null;
}

function formatDate(dateString) {
  var date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return "";
  var today = new Date();
  var yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "今天";
  if (date.toDateString() === yesterday.toDateString()) return "昨天";
  return date.toLocaleDateString("zh-CN");
}

function getValidFavorites() {
  var favorites = [];
  try {
    var audioLikes = userModule.getUserStorage("audio_likes", {});
    Object.keys(audioLikes || {}).forEach(function(songId) {
      if (audioLikes[songId] === true) {
        var audioData = getAudioById(songId);
        if (audioData) {
          favorites.push({
            id: songId,
            title: audioData.title,
            type: "audio",
            icon: "🎵",
            typeName: "童谣",
            dateStr: "",
            favorited_at: ""
          });
        }
      }
    });
  } catch (e) { console.error("读取音频收藏失败:", e); }

  try {
    var videoFavorites = userModule.getUserStorage("video_favorites", {});
    Object.keys(videoFavorites || {}).forEach(function(videoId) {
      if (videoFavorites[videoId] === true) {
        var videoData = getVideoById(videoId);
        if (videoData) {
          favorites.push({
            id: videoId,
            title: videoData.title,
            type: "video",
            icon: "🎬",
            typeName: "视频",
            dateStr: "",
            favorited_at: ""
          });
        }
      }
    });
  } catch (e) { console.error("读取视频收藏失败:", e); }

  try {
    var textCollections = userModule.getUserStorage("text_science_collections", {});
    Object.keys(textCollections || {}).forEach(function(articleId) {
      if (textCollections[articleId] === true && Object.prototype.hasOwnProperty.call(ARTICLE_MAP, articleId)) {
        favorites.push({
          id: articleId,
          title: ARTICLE_MAP[articleId],
          type: "article",
          icon: "📖",
          typeName: "文章",
          dateStr: "",
          favorited_at: ""
        });
      }
    });
  } catch (e) { console.error("读取文章收藏失败:", e); }

  try {
    var bookFavorites = userModule.getUserStorage("picture_book_favorites", {});
    Object.keys(bookFavorites || {}).forEach(function(bookId) {
      var bookFav = bookFavorites[bookId];
      if (bookFav && Object.prototype.hasOwnProperty.call(BOOK_MAP, bookId)) {
        var bookData = typeof bookFav === "object" ? bookFav : {};
        var favoritedAt = bookData.favoritedAt || "";
        favorites.push({
          id: bookId,
          title: bookData.title || BOOK_MAP[bookId],
          type: "pictureBook",
          icon: "📚",
          typeName: "绘本",
          dateStr: favoritedAt ? formatDate(favoritedAt) : "",
          favorited_at: favoritedAt
        });
      }
    });
  } catch (e) { console.error("读取绘本收藏失败:", e); }

  favorites.sort(function(a, b) {
    return (Date.parse(b.favorited_at) || 0) - (Date.parse(a.favorited_at) || 0);
  });
  return favorites;
}

function getValidFavoriteCount() {
  return getValidFavorites().length;
}

module.exports = {
  getValidFavorites: getValidFavorites,
  getValidFavoriteCount: getValidFavoriteCount,
  getAudioById: getAudioById,
  getVideoById: getVideoById
};
