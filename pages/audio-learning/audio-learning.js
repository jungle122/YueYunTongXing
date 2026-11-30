var audioCatalog = require("./audio-catalog.js");
var userModule = require("../../utils/user.js");
const audioProgress = require("../../utils/audio-progress");
var learningSync = require("../../utils/learning-sync.js");

Page({
  data: {
    songs: [],
    completed: 0,
    mediaLoading: true,
    mediaLoadError: ""
  },

  clearProgress() {
    learningSync.confirmClearProgress("audio", "音频学习", () => this.refreshSongs());
  },

  onLoad(options) {
    this.refreshSongs();
    this.pendingItemId = options && options.itemId ? decodeURIComponent(options.itemId) : "";
    this.loadAudioMedia();
  },

  onShow() {
    this.refreshSongs();
  },

  refreshSongs() {
    var likes = userModule.getUserStorage("audio_likes", {});
    const { positions, completion } = audioProgress.load();
    var songs = audioCatalog.getSongs().map(function(song, index) {
      var progress = Number(positions[song.id]) || 0;
      const completed = audioProgress.isCompleted(song.id, positions, completion);
      return Object.assign({}, song, {
        orderText: (index + 1 < 10 ? "0" : "") + (index + 1),
        isLiked: !!likes[song.id],
        progress: Math.max(0, Math.min(100, progress)),
        completed: completed,
        status: completed ? "已听完" : (progress > 0 ? "学习中" : "未开始")
      });
    });
    this.setData({
      songs: songs,
      completed: songs.filter(function(song) { return song.completed; }).length
    });
  },

  toggleLike(event) {
    var id = event.currentTarget.dataset.id;
    if (!audioCatalog.getSongById(id)) return;
    var likes = userModule.getUserStorage("audio_likes", {});
    likes[id] = !likes[id];
    userModule.setUserStorage("audio_likes", likes);
    learningSync.markDirty();
    this.refreshSongs();
  },

  async loadAudioMedia() {
    this.setData({ mediaLoading: true, mediaLoadError: "" });
    try {
      await audioCatalog.loadCloudSources();
      this.setData({ mediaLoading: false, mediaLoadError: "" });
      this.refreshSongs();
      if (this.pendingItemId) {
        var itemId = this.pendingItemId;
        this.pendingItemId = "";
        this.openSongById(itemId);
      }
    } catch (error) {
      console.error("加载音频资源失败:", error);
      this.setData({
        mediaLoading: false,
        mediaLoadError: error && error.message ? error.message : "音频服务暂时不可用，请稍后重试"
      });
    }
  },

  openSong(event) {
    this.openSongById(event.currentTarget.dataset.id);
  },

  openSongById(id) {
    var song = id ? audioCatalog.getSongById(id) : null;
    if (!song) return;
    if (!song.audioSrc) {
      wx.showToast({ title: this.data.mediaLoadError || "音频正在加载，请稍后重试", icon: "none" });
      return;
    }
    wx.navigateTo({
      url: "/pages/audio-player/audio-player?itemId=" + encodeURIComponent(id)
    });
  }
});
