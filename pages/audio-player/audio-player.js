var audioCatalog = require("../audio-learning/audio-catalog.js");
var userModule = require("../../utils/user.js");
const audioProgress = require("../../utils/audio-progress");
var learningSyncModule = require("../../utils/learning-sync.js");

var PLAY_MODE_STORAGE_KEY = "audio_play_mode";
var RECORDINGS_STORAGE_KEY = "audio_recordings_v2";
var LEGACY_RECORDINGS_KEY = "parent_child_recordings";
var MAX_TAKES = 5;
var MAX_RECORD_SECONDS = 60;

var PLAY_MODES = [
  {
    value: "sequence",
    text: "顺序播放",
    hint: "播完当前歌曲后播放下一首，最后一首播完后停止",
    icon: "/static/ui/paper/player-list-numbers.svg"
  },
  {
    value: "single",
    text: "单曲循环",
    hint: "播完后重新播放当前歌曲",
    icon: "/static/ui/paper/player-repeat-once.svg"
  },
  {
    value: "random",
    text: "随机播放",
    hint: "播完或点击下一首时随机播放其他歌曲",
    icon: "/static/ui/paper/player-shuffle.svg"
  }
];

function getPlayMode(mode) {
  return PLAY_MODES.find(function(item) { return item.value === mode; }) || PLAY_MODES[0];
}

function formatShortClock(seconds) {
  var total = Math.max(0, Math.floor(Number(seconds) || 0));
  var minutes = Math.floor(total / 60);
  var remainSeconds = total % 60;
  return minutes + ":" + (remainSeconds < 10 ? "0" : "") + remainSeconds;
}

function removeLocalFile(filePath) {
  if (!filePath || !wx.getFileSystemManager) return;
  try {
    wx.getFileSystemManager().unlink({ filePath: filePath, fail: function() {} });
  } catch (e) {}
}

Page({
  data: {
    song: null,
    audio: null,
    playing: false,
    isLoading: false,
    isLiked: false,
    currentTime: 0,
    duration: 0,
    currentTimeText: "00:00",
    durationText: "--:--",
    progress: 0,
    playStartedAt: 0,
    singingTips: [],
    lyricLines: [],
    folio: "",
    tipsOpen: false,
    recorder: null,
    isRecording: false,
    recordSeconds: 0,
    recordTimerText: "",
    takes: [],
    selectedTakeId: "",
    replayTimerText: "",
    recordNotice: "",
    recordingAudio: null,
    playingRecording: false,
    hasRecording: false,
    isSavingRecording: false,
    loadError: "",
    playModeIcon: PLAY_MODES[0].icon,
    playMode: "sequence",
    playModeText: "顺序播放",
    playModeHint: "播完当前歌曲后播放下一首，最后一首播完后停止"
  },

  onLoad(options) {
    var songId = options && options.itemId ? decodeURIComponent(options.itemId) : "song18";
    var playMode = getPlayMode(userModule.getUserStorage(PLAY_MODE_STORAGE_KEY, "sequence"));
    this.currentSongId = songId;
    this.setData({
      playMode: playMode.value,
      playModeIcon: playMode.icon,
      playModeText: playMode.text,
      playModeHint: playMode.hint
    });
    this.initRecorder();
    this.loadSong(songId);
  },

  async loadSong(songId, force, playbackOptions) {
    playbackOptions = playbackOptions || {};
    var loadToken = (this.songLoadToken || 0) + 1;
    this.songLoadToken = loadToken;
    this.setData({ isLoading: true, loadError: "" });
    try {
      await audioCatalog.loadCloudSources(!!force);
    } catch (error) {
      if (loadToken !== this.songLoadToken) return;
      console.error("加载音频资源失败:", error);
      this.setData({
        isLoading: false,
        loadError: error && error.message ? error.message : "音频服务暂时不可用，请稍后重试"
      });
      return;
    }
    if (loadToken !== this.songLoadToken) return;

    var song = audioCatalog.getSongById(songId) || audioCatalog.getSongs()[0];
    if (!song || !song.audioSrc) {
      this.setData({ isLoading: false, loadError: "音频资源暂时不可用，请稍后重试" });
      return;
    }
    var likes = userModule.getUserStorage("audio_likes", {});
    var progressMap = userModule.getUserStorage("audio_progress", {});
    var progress = Number(progressMap[song.id]) || 0;
    var visibleProgress = playbackOptions.restoreProgress === false ? 0 : progress;
    var catalog = audioCatalog.getSongs();
    var position = catalog.findIndex(item => item.id === song.id) + 1;
    var takes = this.loadTakesForSong(song.id);
    var selectedTakeId = takes.length ? takes[0].id : "";

    this.setData({
      song: song,
      isLiked: !!likes[song.id],
      progress: Math.max(0, Math.min(100, visibleProgress)),
      currentTime: 0,
      duration: 0,
      currentTimeText: "00:00",
      durationText: "--:--",
      singingTips: song.tips || [],
      lyricLines: song.lyrics.map((text, id) => ({ text, id })),
      folio: String(position).padStart(2, "0") + " / " + String(catalog.length).padStart(2, "0"),
      tipsOpen: false,
      takes: takes,
      selectedTakeId: selectedTakeId,
      hasRecording: takes.length > 0,
      replayTimerText: takes.length && takes[0].seconds ? formatShortClock(takes[0].seconds) : "",
      recordNotice: ""
    });
    this.currentSongId = song.id;
    this.initAudio(song, playbackOptions);
  },

  retryAudioMedia() {
    this.loadSong(this.currentSongId || "song18", true);
  },

  onHide() {
    if (this.data.audio && this.data.playing) {
      this.data.audio.pause();
    }
    if (this.data.recordingAudio && this.data.playingRecording) {
      this.data.recordingAudio.pause();
    }
    if (this.data.recorder && this.data.isRecording) {
      this.stopRecording();
    }
  },

  onUnload() {
    this.clearRecordTimer();
    this.disposeAudio();
    this.disposeRecordingAudio();
    if (this.data.recorder && this.data.isRecording) {
      try { this.data.recorder.stop(); } catch (e) {}
    }
  },

  initAudio(song, playbackOptions) {
    var self = this;
    var audio = wx.createInnerAudioContext();
    var shouldAutoPlay = !!playbackOptions.autoPlay;
    var shouldRestoreProgress = playbackOptions.restoreProgress !== false;
    audio.volume = 1;
    audio.loop = false;
    audio._restoredPosition = !shouldRestoreProgress;
    audio._autoPlayPending = shouldAutoPlay;
    audio._isDisposing = false;
    const saved = audioProgress.load().completion[song.id];
    this.listenedThrough = Math.max(0, Number(saved?.listenedThrough) || 0);
    this.playbackPosition = 0;
    this.seekTarget = null;

    audio.onSeeked(function() {
      if (self.data.audio !== audio || audio._isDisposing) return;
      self.playbackPosition = Number(audio.currentTime) || 0;
      self.seekTarget = null;
    });

    audio.onCanplay(function() {
      setTimeout(function() {
        if (self.data.audio !== audio || audio._isDisposing) return;
        var duration = Number(audio.duration) || 0;
        self.setData({
          isLoading: false,
          duration: duration,
          durationText: self.formatTime(duration)
        });
        if (!audio._restoredPosition && duration > 0 && self.data.progress > 0 && self.data.progress < 100) {
          audio._restoredPosition = true;
          try { self.seekAudio(duration * self.data.progress / 100); } catch (e) {}
        }
        if (audio._autoPlayPending) {
          audio._autoPlayPending = false;
          try { audio.play(); } catch (e) {
            self.setData({ isLoading: false });
          }
        }
      }, 120);
    });

    audio.onPlay(function() {
      if (audio._isDisposing) return;
      self.setData({ playing: true, isLoading: false, playStartedAt: Date.now() });
      self.recordLearningHistory();
    });

    audio.onPause(function() {
      if (audio._isDisposing) return;
      self.commitListeningDuration();
      self.persistProgress(self.data.progress);
      self.setData({ playing: false, isLoading: false });
    });

    audio.onStop(function() {
      if (audio._isDisposing) return;
      self.commitListeningDuration();
      self.persistProgress(self.data.progress);
      self.setData({ playing: false, isLoading: false });
    });

    audio.onEnded(function() {
      if (audio._isDisposing) return;
      self.commitListeningDuration();
      const duration = Number(audio.duration) || self.data.duration;
      const completed = self.seekTarget === null && duration > 0 &&
        self.listenedThrough > 0 && duration - self.listenedThrough <= 1;
      self.persistProgress(0, completed);
      self.setData({
        playing: false,
        isLoading: false,
        currentTime: 0,
        currentTimeText: "00:00",
        progress: 100
      });
      self.handlePlaybackEnded();
    });

    audio.onTimeUpdate(function() {
      if (audio._isDisposing || self.data.audio !== audio) return;
      var duration = Number(audio.duration) || self.data.duration || 0;
      var currentTime = Number(audio.currentTime) || 0;
      if (self.seekTarget === null && self.data.playing) {
        if (self.playbackPosition <= self.listenedThrough && currentTime >= self.playbackPosition) {
          self.listenedThrough = Math.max(self.listenedThrough, currentTime);
        }
        self.playbackPosition = currentTime;
      }
      var progress = duration > 0 ? Math.min(99, Math.floor(currentTime / duration * 100)) : 0;
      self.setData({
        currentTime: currentTime,
        duration: duration,
        currentTimeText: self.formatTime(currentTime),
        durationText: duration > 0 ? self.formatTime(duration) : "--:--",
        progress: progress
      });
    });

    audio.onError(function(error) {
      if (audio._isDisposing) return;
      console.error("音频播放失败:", error);
      self.setData({ playing: false, isLoading: false });
      wx.showToast({ title: "音频暂时无法播放", icon: "none" });
    });

    audio.src = song.audioSrc;
    this.setData({ audio: audio });
  },

  togglePlay() {
    var audio = this.data.audio;
    if (!audio || this.data.isSavingRecording) return;
    if (this.data.isRecording) {
      wx.showToast({ title: "请先结束当前录音", icon: "none" });
      return;
    }
    if (this.data.recordingAudio && this.data.playingRecording) {
      this.data.recordingAudio.pause();
    }
    if (this.data.playing) {
      audio.pause();
      return;
    }
    this.setData({ isLoading: true });
    try { audio.play(); } catch (e) {
      this.setData({ isLoading: false });
    }
  },

  playPrevious() {
    if (this.data.isRecording || this.data.isSavingRecording) return;
    this.openAdjacentSong(-1, true);
  },

  playNext() {
    if (this.data.isRecording || this.data.isSavingRecording) return;
    if (this.data.playMode === "random") {
      this.openRandomSong(true);
      return;
    }
    this.openAdjacentSong(1, true);
  },

  cyclePlayMode() {
    var index = PLAY_MODES.findIndex(item => item.value === this.data.playMode);
    var nextMode = PLAY_MODES[(index + 1) % PLAY_MODES.length];
    userModule.setUserStorage(PLAY_MODE_STORAGE_KEY, nextMode.value);
    this.setData({
      playMode: nextMode.value,
      playModeIcon: nextMode.icon,
      playModeText: nextMode.text,
      playModeHint: nextMode.hint
    });
    wx.showToast({ title: "已切换为" + nextMode.text, icon: "none" });
  },

  toggleTips() {
    this.setData({ tipsOpen: !this.data.tipsOpen });
  },

  handlePlaybackEnded() {
    if (!this.data.song) return;
    if (this.data.playMode === "single") {
      var audio = this.data.audio;
      if (!audio) return;
      this.setData({ currentTime: 0, currentTimeText: "00:00", progress: 0, isLoading: true });
      try {
        this.seekAudio(0);
        audio.play();
      } catch (e) {
        this.setData({ isLoading: false });
      }
      return;
    }

    var songs = audioCatalog.getSongs();
    var currentId = this.data.song.id;
    var currentIndex = songs.findIndex(function(item) { return item.id === currentId; });
    if (currentIndex < 0 || !songs.length) return;

    if (this.data.playMode === "random") {
      this.openRandomSong(true);
      return;
    }

    if (currentIndex < songs.length - 1) {
      this.switchSong(songs[currentIndex + 1].id, true, false);
    }
  },

  openRandomSong(autoPlay) {
    if (!this.data.song) return;
    var currentId = this.data.song.id;
    var candidates = audioCatalog.getSongs().filter(function(item) {
      return item.id !== currentId;
    });
    if (!candidates.length) candidates = audioCatalog.getSongs();
    if (!candidates.length) return;
    var randomSong = candidates[Math.floor(Math.random() * candidates.length)];
    this.switchSong(randomSong.id, !!autoPlay, false);
  },

  openAdjacentSong(offset, autoPlay) {
    if (!this.data.song) return;
    var songs = audioCatalog.getSongs();
    var currentId = this.data.song.id;
    var currentIndex = songs.findIndex(function(item) {
      return item.id === currentId;
    });
    if (currentIndex < 0) return;
    var nextSong = songs[(currentIndex + offset + songs.length) % songs.length];
    this.switchSong(nextSong.id, !!autoPlay, true);
  },

  switchSong(songId, autoPlay, restoreProgress) {
    this.clearRecordTimer();
    this.disposeAudio();
    this.disposeRecordingAudio();
    this.currentSongId = songId;
    this.loadSong(songId, false, {
      autoPlay: !!autoPlay,
      restoreProgress: restoreProgress !== false
    });
  },

  handleSliderChange(event) {
    if (this.data.isRecording || this.data.isSavingRecording) return;
    this.seekTo(Number(event.detail.value) || 0);
  },

  seekTo(seconds) {
    if (!this.data.audio) return;
    try { this.seekAudio(seconds); } catch (e) { return; }
    var duration = this.data.duration || 0;
    var progress = duration > 0 ? Math.min(99, Math.floor(seconds / duration * 100)) : 0;
    this.setData({
      currentTime: seconds,
      currentTimeText: this.formatTime(seconds),
      progress: progress
    });
    this.persistProgress(progress);
  },

  toggleLike() {
    var song = this.data.song;
    if (!song) return;
    var likes = userModule.getUserStorage("audio_likes", {});
    var nextLiked = !this.data.isLiked;
    likes[song.id] = nextLiked;
    userModule.setUserStorage("audio_likes", likes);
    learningSyncModule.markDirty();
    this.setData({ isLiked: nextLiked });
    wx.showToast({ title: nextLiked ? "已收藏这首歌" : "已取消收藏", icon: "none" });
  },

  initRecorder() {
    var self = this;
    var recorder = wx.getRecorderManager();
    recorder.onStop(function(result) {
      self.clearRecordTimer();
      var filePath = result && result.tempFilePath;
      var durationSec = result && result.duration
        ? Math.max(1, Math.round(result.duration / 1000))
        : Math.max(1, self.data.recordSeconds || 1);
      self.setData({ isRecording: false, recordTimerText: "" });
      if (!filePath || !self.data.song) return;
      self.setData({ isSavingRecording: true, recordNotice: "正在保存录音…" });
      self.saveRecording(self.data.song.id, filePath, durationSec);
    });
    recorder.onError(function(error) {
      console.error("录音失败:", error);
      self.clearRecordTimer();
      self.setData({
        isRecording: false,
        recordTimerText: "",
        isSavingRecording: false,
        recordNotice: "无法录音，请允许小程序使用麦克风后重试"
      });
    });
    this.setData({ recorder: recorder });
  },

  clearRecordTimer() {
    if (this.recordTimer) {
      clearInterval(this.recordTimer);
      this.recordTimer = null;
    }
  },

  startRecordTimer() {
    var self = this;
    this.clearRecordTimer();
    this.recordStartedAt = Date.now();
    this.setData({ recordSeconds: 0, recordTimerText: "0:00" });
    this.recordTimer = setInterval(function() {
      var elapsed = Math.min(MAX_RECORD_SECONDS, Math.floor((Date.now() - self.recordStartedAt) / 1000));
      self.setData({ recordSeconds: elapsed, recordTimerText: formatShortClock(elapsed) });
      if (elapsed >= MAX_RECORD_SECONDS) {
        self.stopRecording();
      }
    }, 1000);
  },

  toggleRecording() {
    if (!this.data.recorder || this.data.isSavingRecording || !this.data.song) return;
    if (this.data.isRecording) {
      this.stopRecording();
      return;
    }
    if (this.data.takes.length >= MAX_TAKES) {
      this.setData({ recordNotice: "最多保存 5 条录音" });
      wx.showToast({ title: "最多保存 5 条录音", icon: "none" });
      return;
    }
    if (this.data.audio && this.data.playing) this.data.audio.pause();
    if (this.data.recordingAudio && this.data.playingRecording) this.data.recordingAudio.pause();
    this.setData({ isRecording: true, recordNotice: "" });
    this.startRecordTimer();
    try {
      var systemInfo = wx.getSystemInfoSync();
      var isIOS = (systemInfo.platform || "").toLowerCase() === "ios";
      this.data.recorder.start({
        duration: MAX_RECORD_SECONDS * 1000,
        sampleRate: isIOS ? 44100 : 16000,
        numberOfChannels: 1,
        encodeBitRate: isIOS ? 128000 : 96000,
        format: isIOS ? "aac" : "mp3"
      });
    } catch (e) {
      this.data.recorder.start({
        duration: MAX_RECORD_SECONDS * 1000,
        sampleRate: 16000,
        numberOfChannels: 1,
        encodeBitRate: 96000,
        format: "mp3"
      });
    }
  },

  stopRecording() {
    if (!this.data.recorder || !this.data.isRecording) return;
    this.clearRecordTimer();
    try {
      this.data.recorder.stop();
    } catch (e) {
      this.setData({ isRecording: false, recordTimerText: "" });
    }
  },

  noop() {},

  getSelectedTake() {
    var takes = this.data.takes || [];
    if (!takes.length) return null;
    var selectedId = this.data.selectedTakeId;
    for (var i = 0; i < takes.length; i++) {
      if (takes[i].id === selectedId) return takes[i];
    }
    return takes[0];
  },

  playRecording() {
    var take = this.getSelectedTake();
    if (!take) {
      wx.showToast({ title: "还没有录音，先唱一遍吧", icon: "none" });
      return;
    }
    this.toggleTakePlayback(take);
  },

  playTake(event) {
    var takeId = event && event.currentTarget && event.currentTarget.dataset ? event.currentTarget.dataset.id : "";
    var take = (this.data.takes || []).find(function(item) { return item.id === takeId; });
    if (take) this.toggleTakePlayback(take);
  },

  toggleTakePlayback(take) {
    if (!this.data.song || this.data.isRecording || this.data.isSavingRecording) {
      if (this.data.isRecording) wx.showToast({ title: "请先结束当前录音", icon: "none" });
      return;
    }
    if (this.data.selectedTakeId === take.id && this.data.recordingAudio && this.data.playingRecording) {
      this.data.recordingAudio.pause();
      return;
    }
    if (this.data.audio && this.data.playing) this.data.audio.pause();
    if (this.data.recordingAudio && this.data.playingRecording) {
      try { this.data.recordingAudio.stop(); } catch (e) {}
    }
    this.setData({
      selectedTakeId: take.id,
      replayTimerText: take.seconds ? formatShortClock(take.seconds) : "",
      recordNotice: ""
    });
    this.playRecordingFile(take);
  },

  playRecordingFile(take) {
    var self = this;
    if (!this.data.recordingAudio) {
      var recordingAudio = wx.createInnerAudioContext();
      recordingAudio.volume = 1;
      recordingAudio.loop = false;
      recordingAudio.onPlay(function() { self.setData({ playingRecording: true }); });
      recordingAudio.onPause(function() { self.setData({ playingRecording: false }); });
      recordingAudio.onStop(function() { self.setData({ playingRecording: false }); });
      recordingAudio.onEnded(function() {
        var current = self.getSelectedTake();
        self.setData({
          playingRecording: false,
          replayTimerText: current && current.seconds ? formatShortClock(current.seconds) : ""
        });
      });
      recordingAudio.onTimeUpdate(function() {
        if (!self.data.playingRecording) return;
        var current = self.getSelectedTake();
        if (!current || !current.seconds) return;
        var remain = Math.max(0, current.seconds - Math.floor(Number(recordingAudio.currentTime) || 0));
        self.setData({ replayTimerText: formatShortClock(remain) });
      });
      recordingAudio.onError(function(error) {
        console.error("回听录音失败:", error);
        self.setData({ playingRecording: false, recordNotice: "回听失败，请重试" });
        wx.showToast({ title: "录音暂时无法播放", icon: "none" });
      });
      this.setData({ recordingAudio: recordingAudio });
    }
    this.data.recordingAudio.src = take.path;
    try {
      this.data.recordingAudio.play();
    } catch (e) {
      this.setData({ playingRecording: false, recordNotice: "回听失败，请重试" });
      wx.showToast({ title: "录音暂时无法播放", icon: "none" });
    }
  },

  deleteTake(event) {
    if (this.data.isRecording || this.data.isSavingRecording || !this.data.song) return;
    var takeId = event && event.currentTarget && event.currentTarget.dataset ? event.currentTarget.dataset.id : "";
    var currentList = this.data.takes || [];
    var target = currentList.find(function(item) { return item.id === takeId; });
    if (!target) return;

    if (this.data.selectedTakeId === takeId && this.data.recordingAudio) {
      try { this.data.recordingAudio.stop(); } catch (e) {}
    }
    removeLocalFile(target.path);

    var nextList = currentList.filter(function(item) { return item.id !== takeId; });
    this.persistTakesForSong(this.data.song.id, nextList);
    var nextSelected = this.data.selectedTakeId === takeId
      ? (nextList.length ? nextList[0].id : "")
      : this.data.selectedTakeId;
    var activeTake = nextList.find(function(item) { return item.id === nextSelected; }) || nextList[0] || null;
    this.setData({
      takes: nextList,
      selectedTakeId: activeTake ? activeTake.id : "",
      hasRecording: nextList.length > 0,
      playingRecording: this.data.selectedTakeId === takeId ? false : this.data.playingRecording,
      replayTimerText: activeTake && activeTake.seconds ? formatShortClock(activeTake.seconds) : "",
      recordNotice: ""
    });
  },

  saveRecording(songId, filePath, durationSec) {
    var self = this;
    var existing = this.loadTakesForSong(songId);
    if (existing.length >= MAX_TAKES) {
      this.setData({ isSavingRecording: false, recordNotice: "最多保存 5 条录音" });
      return;
    }

    var onSaved = function(savedPath) {
      var list = self.loadTakesForSong(songId);
      if (list.length >= MAX_TAKES) {
        removeLocalFile(savedPath);
        self.setData({ isSavingRecording: false, recordNotice: "最多保存 5 条录音" });
        return;
      }
      var maxNumber = list.reduce(function(max, item) { return Math.max(max, Number(item.number) || 0); }, 0);
      var take = {
        id: "take_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
        number: maxNumber + 1,
        path: savedPath,
        seconds: Math.max(1, durationSec || 1),
        durationText: formatShortClock(Math.max(1, durationSec || 1)),
        created: Date.now()
      };
      var nextList = [take].concat(list).slice(0, MAX_TAKES);
      self.persistTakesForSong(songId, nextList);
      self.setData({
        takes: nextList,
        selectedTakeId: take.id,
        hasRecording: true,
        isSavingRecording: false,
        replayTimerText: take.durationText,
        recordNotice: nextList.length >= MAX_TAKES ? "最多保存 5 条录音" : ""
      });
    };

    var onFail = function(error) {
      console.error("保存录音失败:", error);
      self.setData({ isSavingRecording: false, recordNotice: "保存失败，请检查存储空间或录音数量" });
      wx.showToast({ title: "录音保存失败", icon: "none" });
    };

    if (wx.getFileSystemManager) {
      wx.getFileSystemManager().saveFile({
        tempFilePath: filePath,
        success: function(result) { onSaved(result.savedFilePath || filePath); },
        fail: onFail
      });
    } else {
      wx.saveFile({
        tempFilePath: filePath,
        success: function(result) { onSaved(result.savedFilePath || filePath); },
        fail: onFail
      });
    }
  },

  loadAllTakesMap() {
    var map = userModule.getUserStorage(RECORDINGS_STORAGE_KEY, null);
    if (!map || typeof map !== "object") map = {};
    return map;
  },

  loadTakesForSong(songId) {
    try {
      var map = this.loadAllTakesMap();
      var list = Array.isArray(map[songId]) ? map[songId] : [];
      if (!list.length) {
        var legacy = wx.getStorageSync(LEGACY_RECORDINGS_KEY) || {};
        if (legacy && typeof legacy[songId] === "string" && legacy[songId]) {
          list = [{
            id: "legacy_" + songId,
            number: 1,
            path: legacy[songId],
            seconds: 0,
            durationText: "--:--",
            created: Date.now()
          }];
          map[songId] = list;
          userModule.setUserStorage(RECORDINGS_STORAGE_KEY, map);
        }
      }
      return list.slice(0, MAX_TAKES).map(function(item, idx) {
        var sec = Math.max(0, Number(item.seconds) || 0);
        return {
          id: item.id || ("take_" + idx),
          number: Number(item.number) || (list.length - idx),
          path: item.path || "",
          seconds: sec,
          durationText: sec ? formatShortClock(sec) : "--:--",
          created: Number(item.created) || 0
        };
      }).filter(function(item) { return !!item.path; });
    } catch (e) {
      return [];
    }
  },

  persistTakesForSong(songId, list) {
    try {
      var map = this.loadAllTakesMap();
      map[songId] = (list || []).slice(0, MAX_TAKES);
      userModule.setUserStorage(RECORDINGS_STORAGE_KEY, map);
    } catch (e) {
      console.error("写入录音记录失败:", e);
    }
  },

  disposeRecordingAudio() {
    if (!this.data.recordingAudio) return;
    try { this.data.recordingAudio.stop(); } catch (e) {}
    try { this.data.recordingAudio.destroy(); } catch (e) {}
    this.setData({ recordingAudio: null, playingRecording: false });
  },

  disposeAudio() {
    if (!this.data.audio) return;
    this.data.audio._isDisposing = true;
    this.commitListeningDuration();
    this.persistProgress(this.data.progress);
    try { this.data.audio.stop(); } catch (e) {}
    try { this.data.audio.destroy(); } catch (e) {}
    this.setData({ audio: null, playing: false, isLoading: false });
  },

  seekAudio(seconds) {
    this.seekTarget = seconds;
    try {
      this.data.audio.seek(seconds);
    } catch (error) {
      this.seekTarget = null;
      throw error;
    }
  },

  persistProgress(progress, completed = false) {
    if (!this.data.song) return;
    const id = this.data.song.id;
    const { positions, completion } = audioProgress.load();
    completion[id] = {
      completed: completed || audioProgress.isCompleted(id, positions, completion),
      listenedThrough: Math.max(this.listenedThrough || 0, completion[id]?.listenedThrough || 0)
    };
    positions[id] = progress >= 100 ? 0 : Math.max(0, Math.floor(progress || 0));
    userModule.setUserStorage("audio_completion", completion);
    userModule.setUserStorage("audio_progress", positions);
    learningSyncModule.markDirty();
  },

  formatTime(seconds) {
    var total = Math.max(0, Math.floor(Number(seconds) || 0));
    var minutes = Math.floor(total / 60);
    var remainSeconds = total % 60;
    return (minutes < 10 ? "0" : "") + minutes + ":" + (remainSeconds < 10 ? "0" : "") + remainSeconds;
  },

  recordLearningHistory() {
    var song = this.data.song;
    if (!song) return;
    try {
      var history = userModule.getUserStorage("learningHistory", []);
      var today = new Date().toDateString();
      var existingIndex = -1;
      for (var i = 0; i < history.length; i++) {
        if (history[i].itemId === song.id && history[i].type === "audio" && new Date(history[i].timestamp).toDateString() === today) {
          existingIndex = i;
          break;
        }
      }
      if (existingIndex >= 0) {
        history[existingIndex].timestamp = new Date().toISOString();
      } else {
        history.push({ type: "audio", title: song.title, itemId: song.id, timestamp: new Date().toISOString(), duration: 0 });
      }
      if (history.length > 100) history.splice(0, history.length - 100);
      userModule.setUserStorage("learningHistory", history);
      learningSyncModule.markDirty();
    } catch (e) {
      console.error("记录学习历史失败:", e);
    }
  },

  commitListeningDuration() {
    if (!this.data.song || !this.data.playStartedAt) return;
    var seconds = Math.max(0, Math.floor((Date.now() - this.data.playStartedAt) / 1000));
    this.setData({ playStartedAt: 0 });
    if (!seconds) return;
    try {
      var history = userModule.getUserStorage("learningHistory", []);
      for (var i = history.length - 1; i >= 0; i--) {
        if (history[i].itemId === this.data.song.id && history[i].type === "audio") {
          history[i].duration = (history[i].duration || 0) + seconds;
          break;
        }
      }
      userModule.setUserStorage("learningHistory", history);
      learningSyncModule.markDirty();
    } catch (e) {
      console.error("更新学习时长失败:", e);
    }
  }
});
