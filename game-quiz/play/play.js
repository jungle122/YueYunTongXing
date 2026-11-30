const { SONG_QUESTIONS, ITEM_QUESTIONS, CANTONESE_QUESTIONS } = require("./questions.js");
const { getSongById, loadCloudSources, createGameAudio } = require("../../pages/audio-learning/audio-catalog.js");
const { shuffle } = require("../../pages/games/game-catalog.js");
const { addPoints } = require("../../utils/game-scores.js");

const GAMES = {
  "guess-song": { title: "听音识曲", questions: SONG_QUESTIONS, color: "gold", threshold: 4, titles: ["多听几遍更熟悉", "听音小达人", "满分粤韵金耳朵"] },
  "guess-item": { title: "物品猜猜看", questions: ITEM_QUESTIONS, color: "green", threshold: 4, titles: ["再来认认童谣物品", "识物小能手", "满分辨物小状元"] },
  translate: { title: "粤语译一译", questions: CANTONESE_QUESTIONS, limit: 5, color: "blue", threshold: 3, titles: ["多看例句记得更牢", "粤语翻译小能手", "满分粤语通"] }
};
const LETTERS = ["A", "B", "C", "D"];
const POINTS = 15;
const CLIP_SECONDS = 15;

Page({
  data: {
    kind: "", color: "", title: "", index: 0, total: 0, score: 0, correct: 0,
    resultTitle: "", resultPassed: false, stickerFailed: false, options: [], answered: false, finished: false, hintRevealed: false,
    clipPlaying: false, clipBusy: false, clipError: "", imageError: false,
    word: "", hint: "", song: "", feedback: ""
  },

  onLoad(options) {
    const kind = options.kind || "";
    const game = Object.prototype.hasOwnProperty.call(GAMES, kind) && GAMES[kind];
    if (!game) {
      wx.showToast({ title: "未找到游戏", icon: "none" });
      return;
    }
    this.game = game;
    this.audioEffects = createGameAudio();
    wx.setNavigationBarTitle({ title: game.title });
    this.setData({ kind, title: game.title, color: game.color });
    this.startRound();
  },

  onHide() {
    this.stopClip();
    if (this.audioEffects) this.audioEffects.setPageVisible(false);
  },

  onShow() {
    if (this.audioEffects) this.audioEffects.setPageVisible(true);
  },

  onUnload() {
    this.releaseClip();
    if (this.audioEffects) this.audioEffects.destroy();
  },

  startRound() {
    if (!this.game) return;
    this.deck = shuffle(this.game.questions).slice(0, this.game.limit || this.game.questions.length);
    this.setData({ index: 0, total: this.deck.length, score: 0, correct: 0, finished: false, resultPassed: false, stickerFailed: false });
    this.showQuestion();
  },

  showQuestion() {
    this.releaseClip();
    const question = this.deck[this.data.index];
    const options = question.options.map((option, index) => {
      const image = this.data.kind === "guess-item";
      const label = image ? option.label : option;
      return { id: index, letter: LETTERS[index], label, picture: image ? "/game-quiz/assets/" + option.slug + ".png" : "", slug: image ? option.slug : "" };
    });
    this.rightIndex = typeof question.answer === "number" ? question.answer
      : options.findIndex(option => (option.slug || option.label) === question.answer);
    this.setData({ options, word: question.word || "", hint: question.hint || "", song: question.song || "", answered: false, hintRevealed: false, feedback: "", clipPlaying: false, clipBusy: false, clipError: "", imageError: false });
  },

  choose(event) {
    if (this.data.answered || this.data.finished) return;
    const picked = Number(event.currentTarget.dataset.index);
    const correctOption = this.data.options[this.rightIndex];
    if (!this.data.options[picked] || !correctOption) return;
    const correct = picked === this.rightIndex;
    this.stopClip();
    this.setData({
      answered: true,
      options: this.data.options.map(option => ({ ...option, result: option.id === this.rightIndex ? "right" : (option.id === picked ? "wrong" : "") })),
      score: this.data.score + (correct ? POINTS : 0),
      correct: this.data.correct + (correct ? 1 : 0),
      feedback: correct ? "答对了（+" + POINTS + " 分）"
        : this.data.kind === "translate" ? "" : "正确答案是「" + correctOption.label + "」"
    });
    if (correct) addPoints(this.data.kind, POINTS);
    this.audioEffects.playEffect(correct ? "correct" : "wrong");
  },

  next() {
    if (!this.data.answered || this.data.finished) return;
    if (this.data.index + 1 >= this.deck.length) {
      this.releaseClip();
      const level = this.data.correct === this.data.total ? 2 : Number(this.data.correct >= this.game.threshold);
      this.setData({ finished: true, resultPassed: level >= 1, resultTitle: this.game.titles[level], clipPlaying: false, clipBusy: false });
      this.audioEffects.playEffect("complete");
    } else {
      this.setData({ index: this.data.index + 1 });
      this.showQuestion();
    }
  },

  revealHint() {
    this.setData({ hintRevealed: true });
  },

  markImageError() {
    this.setData({ imageError: true });
  },

  onStickerError() {
    this.setData({ stickerFailed: true });
  },

  async toggleClip() {
    if (this.data.clipPlaying || this.data.clipBusy) {
      this.stopClip();
      return;
    }
    if (!this.deck || this.data.kind !== "guess-song" || this.data.finished) return;
    const token = this.clipRequest = (this.clipRequest || 0) + 1;
    const retry = !!this.data.clipError;
    const songId = this.deck[this.data.index].id;
    this.setData({ clipBusy: true, clipError: "" });
    try {
      await loadCloudSources(retry);
      if (this.clipRequest !== token) return;
      const song = getSongById(songId);
      if (!song || !song.audioSrc) throw new Error("音频暂不可用");
      this.destroyAudio();
      const audio = this.clip = wx.createInnerAudioContext();
      audio.onPlay(() => {
        if (this.clipRequest !== token) return;
        clearTimeout(this.clipTimer);
        this.setData({ clipPlaying: true, clipBusy: false });
        this.clipTimer = setTimeout(() => this.stopClip(), CLIP_SECONDS * 1000);
      });
      audio.onEnded(() => { if (this.clipRequest === token) this.stopClip(); });
      audio.onError(() => { if (this.clipRequest === token) this.failClip(); });
      this.clipTimer = setTimeout(() => { if (this.clipRequest === token) this.failClip(); }, 12000);
      audio.src = song.audioSrc;
      audio.play();
    } catch (error) {
      if (this.clipRequest === token) this.failClip();
    }
  },

  failClip() {
    this.stopClip();
    this.setData({ clipError: "片段暂时无法播放，请重试。" });
  },

  stopClip() {
    this.releaseClip();
    if (this.data.clipPlaying || this.data.clipBusy) this.setData({ clipPlaying: false, clipBusy: false });
  },

  destroyAudio() {
    if (!this.clip) return;
    const clip = this.clip;
    this.clip = null;
    clip.destroy();
  },

  releaseClip() {
    this.clipRequest = (this.clipRequest || 0) + 1;
    clearTimeout(this.clipTimer);
    this.destroyAudio();
  }
});
