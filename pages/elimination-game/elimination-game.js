var gameAudioModule = require("../audio-learning/audio-catalog.js");
var addPoints = require("../../utils/game-scores.js").addPoints;
var shuffle = require("../games/game-catalog.js").shuffle;

Page({
  data: {
    words: ["小星星", "亮晶晶", "三只小猪", "起间屋", "氹氹转", "菊花圆", "炒米饼", "糯米团"],
    gameBoard: [],
    selectedCells: [],
    score: 0,
    matches: 0,
    timeLeft: 60,
    timeProgress: 100,
    gameTimer: null,
    previewTimer: null,
    isGameActive: false,
    isPreviewing: true,
    previewCountdown: 10,
    hintActive: false,
    messageText: "记住卡片位置",
    messageClass: "",
    musicLoading: false,
    musicAvailable: false,
    musicPlaying: false,
    showGameOver: false,
    gameWon: false
  },
  onLoad() {
    var self = this;
    this.gameAudio = gameAudioModule.createGameAudio({
      onMusicStateChange: function(state) {
        self.setData({ musicLoading: state.loading, musicAvailable: state.available, musicPlaying: state.playing });
      }
    });
    this.initGame();
  },
  onShow() { if (this.gameAudio) this.gameAudio.setPageVisible(true); },
  toggleMusic() { if (this.gameAudio) this.gameAudio.toggleMusic(); },
  onHide() { if (this.gameAudio) this.gameAudio.setPageVisible(false); },
  onUnload() {
    this.clearPendingFlips();
    if (this.data.gameTimer) { clearInterval(this.data.gameTimer); }
    if (this.data.previewTimer) { clearInterval(this.data.previewTimer); }
    if (this.gameAudio) this.gameAudio.destroy();
  },
  initGame() {
    this.clearPendingFlips();
    var self = this;
    if (self.data.gameTimer) { clearInterval(self.data.gameTimer); }
    if (self.data.previewTimer) { clearInterval(self.data.previewTimer); }
    var pairedWords = shuffle(self.data.words.concat(self.data.words));
    var board = pairedWords.map(function(word, index) {
      return { word: word, matched: false, flipped: false, selected: false, index: index };
    });
    self.setData({
      gameBoard: board,
      selectedCells: [],
      score: 0,
      matches: 0,
      timeLeft: 60,
      timeProgress: 100,
      isGameActive: false,
      isPreviewing: true,
      previewCountdown: 10,
      hintActive: false,
      messageText: "记住卡片位置",
      messageClass: "",
      showGameOver: false,
      gameWon: false
    });
    if (self.gameAudio) self.gameAudio.playMusic("song20");
    self.startPreview();
  },
  startPreview() {
    var self = this;
    var countdown = 10;
    self.setData({ isPreviewing: true, previewCountdown: countdown });
    if (self.data.previewTimer) { clearInterval(self.data.previewTimer); }
    var tick = setInterval(function() {
      countdown--;
      if (countdown <= 0) {
        clearInterval(tick);
        self.setData({ isPreviewing: false, previewCountdown: 0 });
        self.startGame();
        return;
      }
      self.setData({ previewCountdown: countdown });
    }, 1000);
    self.setData({ previewTimer: tick });
  },
  startGame() {
    var self = this;
    self.setData({ isGameActive: true, messageText: "翻开两张相同的卡片", messageClass: "" });
    self.startTimer();
  },
  selectCell(e) {
    var index = e.currentTarget.dataset.index;
    if (!this.data.isGameActive || this.data.isPreviewing || this.data.selectedCells.length >= 2) return;
    if (!this.data.gameBoard[index]) return;
    if (this.data.gameBoard[index].matched || this.data.gameBoard[index].flipped) return;
    if (this.gameAudio) this.gameAudio.playEffect("select");
    var self = this;
    if (self.data.selectedCells.length === 0) {
      self.setData({
        ["gameBoard[" + index + "].flipped"]: true,
        ["gameBoard[" + index + "].selected"]: true,
        selectedCells: [index]
      });
    } else if (self.data.selectedCells.length === 1) {
      if (self.data.selectedCells[0] === index) return;
      self.setData({
        ["gameBoard[" + index + "].flipped"]: true,
        ["gameBoard[" + index + "].selected"]: true,
        selectedCells: [self.data.selectedCells[0], index]
      });
      this.matchTimer = setTimeout(function() { self.checkMatch(); }, 700);
    }
  },
  checkMatch() {
    if (!this.data.isGameActive || this.data.selectedCells.length !== 2) return;
    var idx1 = this.data.selectedCells[0];
    var idx2 = this.data.selectedCells[1];
    var cell1 = this.data.gameBoard[idx1];
    var cell2 = this.data.gameBoard[idx2];
    if (cell1.word === cell2.word) {
      addPoints("match", 100);
      var nextMatches = this.data.matches + 1;
      if (this.gameAudio) this.gameAudio.playEffect("correct");
      this.setData({
        ["gameBoard[" + idx1 + "].matched"]: true,
        ["gameBoard[" + idx2 + "].matched"]: true,
        score: this.data.score + 100,
        matches: nextMatches,
        messageText: "配对成功！",
        messageClass: "success"
      });
      if (nextMatches === 8) { this.endGame(true); }
    } else {
      if (this.gameAudio) this.gameAudio.playEffect("wrong");
      this.setData({
        ["gameBoard[" + idx1 + "].flipped"]: false,
        ["gameBoard[" + idx1 + "].selected"]: false,
        ["gameBoard[" + idx2 + "].flipped"]: false,
        ["gameBoard[" + idx2 + "].selected"]: false,
        messageText: "这两张不同，再试一次",
        messageClass: "error"
      });
    }
    this.setData({ selectedCells: [] });
    if (this.data.isGameActive) {
      var self = this;
      clearTimeout(this.messageTimer);
      this.messageTimer = setTimeout(function() {
        if (self.data.isGameActive && !self.data.isPreviewing) {
          self.setData({ messageText: "翻开两张相同的卡片", messageClass: "" });
        }
      }, 1500);
    }
  },
  startTimer() {
    var self = this;
    if (self.data.gameTimer) { clearInterval(self.data.gameTimer); }
    var timer = setInterval(function() {
      if (self.data.isGameActive) {
        var nextTime = Math.max(0, self.data.timeLeft - 1);
        self.setData({ timeLeft: nextTime, timeProgress: Math.round(nextTime / 60 * 100) });
        if (nextTime <= 0) { self.endGame(false); }
      }
    }, 1000);
    self.setData({ gameTimer: timer });
  },
  endGame(won) {
    if (this.data.showGameOver) return;
    this.clearPendingFlips();
    this.setData({
      isGameActive: false,
      showGameOver: true,
      gameWon: !!won,
      hintActive: false,
      messageText: won ? "全部配对完成！" : "时间到，本轮挑战结束",
      messageClass: won ? "success" : "error"
    });
    if (this.data.gameTimer) { clearInterval(this.data.gameTimer); }
    if (this.gameAudio) {
      this.gameAudio.stopMusic();
      this.gameAudio.playEffect(won ? "complete" : "wrong");
    }
  },
  startNewGame() {
    if (this.gameAudio) this.gameAudio.playEffect("select");
    this.initGame();
  },
  showHint() {
    if (!this.data.isGameActive || this.data.isPreviewing || this.hintTimer || this.data.selectedCells.length >= 2) return;
    if (this.gameAudio) this.gameAudio.playEffect("select");
    var board = this.data.gameBoard;
    for (var i = 0; i < board.length; i++) {
      if (!board[i].matched && !board[i].flipped) {
        for (var j = i + 1; j < board.length; j++) {
          if (!board[j].matched && !board[j].flipped && board[j].word === board[i].word) {
            clearTimeout(this.messageTimer);
            this.setData({
              ["gameBoard[" + i + "].flipped"]: true,
              ["gameBoard[" + j + "].flipped"]: true,
              hintActive: true,
              messageText: "这两张是相同的",
              messageClass: "hint"
            });
            var self = this;
            var idxI = i, idxJ = j;
            this.hintTimer = setTimeout(function() {
              self.hintTimer = null;
              self.setData({
                ["gameBoard[" + idxI + "].flipped"]: false,
                ["gameBoard[" + idxJ + "].flipped"]: false,
                hintActive: false
              });
              if (self.data.messageClass === "hint") {
                self.setData({ messageText: "翻开两张相同的卡片", messageClass: "" });
              }
            }, 2000);
            return;
          }
        }
      }
    }
  },
  clearPendingFlips() {
    clearTimeout(this.matchTimer);
    clearTimeout(this.messageTimer);
    clearTimeout(this.hintTimer);
    this.hintTimer = null;
  },
  noop() {},
  onStickerError() { this.setData({ stickerFailed: true }); }
});
