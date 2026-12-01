const gameAudioModule = require("../audio-learning/audio-catalog.js");
const gameCatalog = require("../games/game-catalog.js");
const { addPoints } = require("../../utils/game-scores.js");

function createTargetCharacters(text, matchedCount) {
  return text.split("").map(function(character, index) {
    return {
      id: "target-" + index,
      text: index < matchedCount ? character : "",
      state: index < matchedCount ? "matched" : (index === matchedCount ? "current" : "pending")
    };
  });
}

function createCharacterCards(text, distractors) {
  var answers = text.split("");
  var extra = gameCatalog.shuffle(distractors.filter(function(character) {
    return answers.indexOf(character) === -1;
  })).slice(0, 3);
  return gameCatalog.shuffle(answers.concat(extra).map(function(character, index) {
    return {
      id: "char-" + index + "-" + character,
      text: character,
      used: false
    };
  }));
}

Page({
  data: {
    selectedMode: "",
    selectedPuzzles: [],
    currentPuzzle: 0,
    score: 0,
    startTime: 0,
    elapsedTime: 0,
    currentPuzzleData: {},
    puzzleSlots: [],
    availablePieces: [],
    selectedPiece: null,
    selectedPieceIndex: -1,
    sortHintSlotIndex: -1,
    sortHintSourceSlotIndex: -1,
    sortHintPieceIndex: -1,
    sortHintText: "点已放入的句子可取回",
    tapChallenges: [],
    currentPhraseIndex: 0,
    currentPhrase: "",
    targetCharacters: [],
    characterCards: [],
    matchedCharacterCount: 0,
    isPhraseComplete: false,
    wrongCharacterId: "",
    tapPrompt: "按顺序点字",
    tapHintIndex: -1,
    showResultModal: false,
    showGameOverModal: false,
    musicAvailable: false,
    musicPlaying: false,
    musicLoading: false,
    hintPieceId: "",
    hintSlotId: "",
    bankHeight: 220
  },

  onLoad(options) {
    var self = this;
    this.gameAudio = gameAudioModule.createGameAudio({
      onMusicStateChange: function(state) { self.setData({ musicAvailable: state.available, musicPlaying: state.playing, musicLoading: state.loading }); }
    });
    var mode = options && options.mode;
    if (mode === "tap" || mode === "sort") wx.setNavigationBarTitle({ title: mode === "tap" ? "歌词点字" : "整句排序" });
    if (mode === "tap" || mode === "sort") {
      this.setData({
        selectedMode: mode,
        currentPuzzle: 0,
        score: 0,
        elapsedTime: 0,
        startTime: Date.now()
      });
      if (mode === "tap") this.initTapGame();
      else this.initSortGame();
      this.startTimer();
    }
  },

  onResize() {
    this.resizeBanks();
  },

  resizeBanks() {
    const { windowHeight, windowWidth } = wx.getWindowInfo();
    const maxHeight = Math.min(380, Math.max(220, (windowHeight + 58) * 0.43));
    const bankWidth = (Math.min(460, windowWidth) - (windowWidth <= 350 ? 34 : 50)) / 2;
    const charsPerRow = Math.max(3, Math.floor((bankWidth - 40) / 15));
    const contentHeight = this.data.puzzleSlots.reduce((height, slot) => {
      const lines = Math.ceil(slot.expected.length / charsPerRow);
      return height + Math.max(48, lines * 22.5 + 16) + 6;
    }, 0);
    this.setData({ bankHeight: Math.min(maxHeight, Math.max(54, contentHeight)) });
  },

  onShow() {
    if (this.gameAudio) this.gameAudio.setPageVisible(true);
  },

  onHide() {
    if (this.gameAudio) this.gameAudio.setPageVisible(false);
  },

  onUnload() {
    this.clearGameTimer();
    clearTimeout(this.tapAdvanceTimer);
    clearTimeout(this.tapWrongTimer);
    if (this.gameAudio) this.gameAudio.destroy();
  },

  toggleMusic() {
    if (this.gameAudio) this.gameAudio.toggleMusic();
  },

  chooseMode(event) {
    const mode = event.currentTarget.dataset.mode;
    if (mode === "tap" || mode === "sort") {
      wx.navigateTo({ url: "/pages/puzzle-game/puzzle-game?mode=" + mode });
    }
  },

  backToModes() {
    wx.navigateBack({
      fail() { wx.redirectTo({ url: "/pages/puzzle-game/puzzle-game" }); }
    });
  },

  initSortGame() {
    var selected = gameCatalog.shuffle(gameCatalog.getSortPuzzles()).slice(0, 3);
    this.setData({ selectedPuzzles: selected, currentPuzzle: 0 });
    this.loadSortPuzzle();
  },

  loadSortPuzzle() {
    if (this.data.currentPuzzle >= this.data.selectedPuzzles.length) {
      this.finishGame();
      return;
    }
    var puzzle = this.data.selectedPuzzles[this.data.currentPuzzle];
    var slots = puzzle.pieces.map(function(piece, position) {
      return { content: "", pieceIndex: -1, expected: piece, locked: false, position };
    });
    var pieces = gameCatalog.shuffle(puzzle.pieces).map(function(piece, index) {
      return { text: piece, index: index, used: false, selected: false };
    });
    this.setData({
      currentPuzzleData: puzzle,
      puzzleSlots: slots,
      availablePieces: pieces,
      selectedPiece: null,
      selectedPieceIndex: -1,
      sortHintSlotIndex: -1,
      sortHintSourceSlotIndex: -1,
      sortHintPieceIndex: -1,
      sortHintText: "点已放入的句子可取回",
      hintPieceId: "",
      hintSlotId: ""
    });
    this.resizeBanks();
    if (this.gameAudio) this.gameAudio.playMusic(puzzle.songId || "");
  },

  selectPiece(e) {
    var index = Number(e.currentTarget.dataset.index);
    var piece = this.data.availablePieces[index];
    if (!piece || piece.used) return;
    if (this.gameAudio) this.gameAudio.playEffect("select");
    var changes = {};
    if (this.data.selectedPieceIndex >= 0) {
      changes["availablePieces[" + this.data.selectedPieceIndex + "].selected"] = false;
    }
    if (this.data.selectedPieceIndex === index) {
      changes.selectedPiece = null;
      changes.selectedPieceIndex = -1;
    } else {
      changes.selectedPiece = piece.text;
      changes.selectedPieceIndex = index;
      changes["availablePieces[" + index + "].selected"] = true;
    }
    this.setData(changes);
  },

  placePiece(e) {
    var slotIndex = Number(e.currentTarget.dataset.position);
    var slot = this.data.puzzleSlots[slotIndex];
    if (!slot || slot.locked) return;

    if (!this.data.selectedPiece || this.data.selectedPieceIndex < 0) {
      if (!slot.content || slot.pieceIndex < 0) return;
      if (this.gameAudio) this.gameAudio.playEffect("select");
      var returnChanges = {
        selectedPiece: null,
        selectedPieceIndex: -1,
        sortHintSlotIndex: -1,
        sortHintSourceSlotIndex: -1,
        sortHintPieceIndex: -1,
        sortHintText: this.sortInstruction()
      };
      returnChanges["puzzleSlots[" + slotIndex + "].content"] = "";
      returnChanges["puzzleSlots[" + slotIndex + "].pieceIndex"] = -1;
      returnChanges["availablePieces[" + slot.pieceIndex + "].used"] = false;
      this.setData(returnChanges);
      return;
    }

    if (this.gameAudio) this.gameAudio.playEffect("select");
    var selectedPieceIndex = this.data.selectedPieceIndex;
    var changes = {
      selectedPiece: null,
      selectedPieceIndex: -1,
      sortHintSlotIndex: -1,
      sortHintSourceSlotIndex: -1,
      sortHintPieceIndex: -1,
      sortHintText: this.sortInstruction()
    };
    if (slot.content && slot.pieceIndex >= 0) {
      changes["availablePieces[" + slot.pieceIndex + "].used"] = false;
    }
    changes["puzzleSlots[" + slotIndex + "].content"] = this.data.selectedPiece;
    changes["puzzleSlots[" + slotIndex + "].pieceIndex"] = selectedPieceIndex;
    changes["availablePieces[" + selectedPieceIndex + "].used"] = true;
    changes["availablePieces[" + selectedPieceIndex + "].selected"] = false;
    this.setData(changes);
  },

  sortInstruction() {
    return this.data.puzzleSlots.some(slot => slot.locked) ? "未固定的句子可以取回" : "点已放入的句子可取回";
  },

  showSortHint() {
    this.setData({ hintPieceId: "", hintSlotId: "" });
    var targetIndex = this.data.puzzleSlots.findIndex(function(slot) {
      return slot.content !== slot.expected;
    });
    if (targetIndex < 0) {
      this.setData({
        sortHintSlotIndex: -1,
        sortHintSourceSlotIndex: -1,
        sortHintPieceIndex: -1,
        sortHintText: "顺序已经排好，可以检查答案啦"
      });
      return;
    }

    var expected = this.data.puzzleSlots[targetIndex].expected;
    var pieceIndex = this.data.availablePieces.findIndex(function(piece) {
      return !piece.used && piece.text === expected;
    });
    var sourceSlotIndex = pieceIndex >= 0 ? -1 : this.data.puzzleSlots.findIndex(function(slot) {
      return !slot.locked && slot.content === expected && slot.content !== slot.expected;
    });
    if (this.gameAudio) this.gameAudio.playEffect("select");
    this.setData({
      sortHintSlotIndex: targetIndex,
      sortHintSourceSlotIndex: sourceSlotIndex,
      sortHintPieceIndex: pieceIndex,
      hintPieceId: pieceIndex >= 0 ? "piece-" + pieceIndex : "",
      hintSlotId: "slot-" + (sourceSlotIndex >= 0 ? sourceSlotIndex : targetIndex),
      sortHintText: (sourceSlotIndex >= 0 ? "先从第 " + (sourceSlotIndex + 1) + " 句取回" : "先选") +
        "「" + expected + "」，再放到第 " + (targetIndex + 1) + " 句。"
    });
  },

  checkAnswer() {
    if (this.data.showResultModal || this.data.showGameOverModal) return;
    var slots = this.data.puzzleSlots;
    var correct = 0;
    var changes = {
      sortHintSlotIndex: -1,
      sortHintSourceSlotIndex: -1,
      sortHintPieceIndex: -1
    };
    slots.forEach(function(slot, index) {
      if (!slot.content || slot.content !== slot.expected) return;
      correct += 1;
      changes["puzzleSlots[" + index + "].locked"] = true;
    });
    if (slots.length > 0 && correct === slots.length) {
      if (this.gameAudio) this.gameAudio.playEffect("correct");
      addPoints("lyrics", 35);
      changes.score = this.data.score + 35;
      changes.showResultModal = true;
      changes.sortHintText = "";
    } else {
      if (this.gameAudio) this.gameAudio.playEffect(correct ? "select" : "wrong");
      changes.sortHintText = correct ? "已固定 " + correct + " 句，继续调整其余位置。" : "再排一排，然后检查顺序。";
    }
    this.setData(changes);
  },

  resetPuzzle() {
    if (this.gameAudio) this.gameAudio.playEffect("select");
    var changes = {
      selectedPiece: null,
      selectedPieceIndex: -1,
      sortHintSlotIndex: -1,
      sortHintSourceSlotIndex: -1,
      sortHintPieceIndex: -1,
      sortHintText: this.sortInstruction()
    };
    this.data.puzzleSlots.forEach(function(slot, index) {
      if (slot.locked || slot.pieceIndex < 0) return;
      changes["puzzleSlots[" + index + "].content"] = "";
      changes["puzzleSlots[" + index + "].pieceIndex"] = -1;
      changes["availablePieces[" + slot.pieceIndex + "].used"] = false;
    });
    if (this.data.selectedPieceIndex >= 0) {
      changes["availablePieces[" + this.data.selectedPieceIndex + "].selected"] = false;
    }
    this.setData(changes);
  },

  initTapGame() {
    var challenges = gameCatalog.shuffle(gameCatalog.getLyricTapChallenges()).slice(0, 3).map(function(challenge) {
      return Object.assign({}, challenge, {
        phrases: gameCatalog.shuffle(challenge.phrases).slice(0, Math.min(3, challenge.phrases.length))
      });
    });
    this.setData({ tapChallenges: challenges, currentPuzzle: 0, currentPhraseIndex: 0 });
    this.loadTapChallenge();
  },

  loadTapChallenge() {
    if (this.data.currentPuzzle >= this.data.tapChallenges.length) {
      this.finishGame();
      return;
    }
    var challenge = this.data.tapChallenges[this.data.currentPuzzle];
    this.setData({ currentPuzzleData: challenge, currentPhraseIndex: 0 });
    if (this.gameAudio) this.gameAudio.playMusic(challenge.songId || "");
    this.loadTapPhrase();
  },

  loadTapPhrase() {
    clearTimeout(this.tapWrongTimer);
    var challenge = this.data.tapChallenges[this.data.currentPuzzle];
    if (!challenge || this.data.showResultModal || this.data.showGameOverModal) return;
    var phrase = challenge.phrases[this.data.currentPhraseIndex];
    if (!phrase) {
      if (this.gameAudio) this.gameAudio.playEffect("correct");
      addPoints("lyrics", 35);
      this.setData({ score: this.data.score + 35, showResultModal: true });
      return;
    }
    this.setData({
      currentPhrase: phrase,
      targetCharacters: createTargetCharacters(phrase, 0),
      characterCards: createCharacterCards(phrase, challenge.distractors),
      matchedCharacterCount: 0,
      isPhraseComplete: false,
      wrongCharacterId: "",
      tapHintIndex: -1,
      tapPrompt: "按顺序点字"
    });
  },

  selectCharacter(e) {
    if (this.data.isPhraseComplete || this.data.showResultModal || this.data.showGameOverModal) return;
    var cardIndex = Number(e.currentTarget.dataset.index);
    var card = this.data.characterCards[cardIndex];
    if (!card || card.used) return;
    var expected = this.data.currentPhrase[this.data.matchedCharacterCount];
    if (card.text !== expected) {
      if (this.gameAudio) this.gameAudio.playEffect("wrong");
      this.setData({ wrongCharacterId: card.id, tapPrompt: "这个字不在这里，再试一次" });
      var self = this;
      clearTimeout(this.tapWrongTimer);
      this.tapWrongTimer = setTimeout(function() {
        if (self.data.wrongCharacterId === card.id) self.setData({ wrongCharacterId: "" });
      }, 650);
      return;
    }
    if (this.gameAudio) this.gameAudio.playEffect("select");
    var nextCount = this.data.matchedCharacterCount + 1;
    var changes = {
      matchedCharacterCount: nextCount,
      isPhraseComplete: nextCount >= this.data.currentPhrase.length,
      targetCharacters: createTargetCharacters(this.data.currentPhrase, nextCount),
      tapHintIndex: -1,
      wrongCharacterId: ""
    };
    changes["characterCards[" + cardIndex + "].used"] = true;
    if (nextCount < this.data.currentPhrase.length) {
      changes.tapPrompt = "已找到 " + nextCount + " / " + this.data.currentPhrase.length + " 个字";
    } else {
      changes.tapPrompt = "这一句完成啦";
    }
    this.setData(changes);
    if (nextCount >= this.data.currentPhrase.length) {
      if (this.gameAudio) this.gameAudio.playEffect("correct");
      var self = this;
      this.tapAdvanceTimer = setTimeout(function() {
        self.setData({ currentPhraseIndex: self.data.currentPhraseIndex + 1 });
        self.loadTapPhrase();
      }, 650);
    }
  },

  showTapHint() {
    if (this.data.isPhraseComplete || this.data.showResultModal || this.data.showGameOverModal) return;
    var expected = this.data.currentPhrase[this.data.matchedCharacterCount];
    var index = this.data.characterCards.findIndex(function(card) {
      return !card.used && card.text === expected;
    });
    if (index < 0) return;
    if (this.gameAudio) this.gameAudio.playEffect("select");
    this.setData({ tapHintIndex: index, wrongCharacterId: "", tapPrompt: "提示：找「" + expected + "」" });
  },

  nextPuzzle() {
    if (this.data.showGameOverModal) return;
    clearTimeout(this.tapAdvanceTimer);
    clearTimeout(this.tapWrongTimer);
    if (this.gameAudio) this.gameAudio.playEffect("select");
    this.setData({
      currentPuzzle: this.data.currentPuzzle + 1,
      showResultModal: false
    });
    if (this.data.selectedMode === "tap") this.loadTapChallenge();
    else this.loadSortPuzzle();
  },

  finishGame() {
    this.clearGameTimer();
    if (this.gameAudio) {
      this.gameAudio.stopMusic();
      this.gameAudio.playEffect("complete");
    }
    this.setData({ showGameOverModal: true });
  },

  restartGame() {
    if (this.gameAudio) this.gameAudio.playEffect("select");
    this.setData({
      currentPuzzle: 0,
      score: 0,
      elapsedTime: 0,
      startTime: Date.now(),
      showGameOverModal: false
    });
    if (this.data.selectedMode === "tap") this.initTapGame();
    else this.initSortGame();
    this.startTimer();
  },

  startTimer() {
    this.clearGameTimer();
    var self = this;
    this.gameTimer = setInterval(function() {
      self.setData({ elapsedTime: Math.floor((Date.now() - self.data.startTime) / 1000) });
    }, 1000);
  },

  clearGameTimer() {
    clearInterval(this.gameTimer);
    this.gameTimer = null;
  },

  noop() {},
  onStickerError() { this.setData({ stickerFailed: true }); }
});
