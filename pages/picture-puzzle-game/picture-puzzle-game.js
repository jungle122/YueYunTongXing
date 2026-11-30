var gameCatalog = require("../games/game-catalog.js");
var gameAudioModule = require("../audio-learning/audio-catalog.js");

var MEDIA_TYPE = "pictureBook";
var GRID_SIZE = 3;
var TILE_COUNT = GRID_SIZE * GRID_SIZE;
var ROUND_COUNT = 3;

function getLoadError(error) {
  var message = error && (error.message || error.errMsg) ? String(error.message || error.errMsg) : "";
  if (message.indexOf("FUNCTION_NOT_FOUND") !== -1 || message.indexOf("-501000") !== -1) {
    return "媒体服务尚未部署，请联系管理员";
  }
  return "绘本拼图加载失败，请检查网络后重试";
}

function pictureMatStyle(ratio) {
  return "padding-top:" + 100 / ratio + "%;";
}

function createShuffledTiles(imageUrl) {
  var tiles = [];
  for (var index = 0; index < TILE_COUNT; index++) {
    var row = Math.floor(index / GRID_SIZE);
    var column = index % GRID_SIZE;
    tiles.push({
      id: "tile-" + index,
      correctIndex: index,
      imageUrl: imageUrl,
      boardImageStyle: "left:" + -column * 100 + "%;top:" + -row * 100 + "%;"
    });
  }
  var shuffledTiles = [];
  for (var attempt = 0; attempt < 20; attempt++) {
    shuffledTiles = gameCatalog.shuffle(tiles);
    if (shuffledTiles.every(function(tile, position) { return tile.correctIndex !== position; })) {
      return shuffledTiles;
    }
  }
  return tiles.slice(1).concat(tiles[0]);
}

function createShuffledBoard(imageUrl) {
  return createShuffledTiles(imageUrl).map(function(tile, index) {
    return { index: index, tile: tile, selected: false };
  });
}

function countCorrectSlots(slots) {
  return slots.filter(function(slot, index) {
    return slot.tile && slot.tile.correctIndex === index;
  }).length;
}

const { addPoints } = require("../../utils/game-scores.js");

Page({
  data: {
    isLoading: true,
    loadError: "",
    rounds: [],
    currentRound: 0,
    currentGame: {},
    phase: "preview",
    previewReady: false,
    previewCountdown: 5,
    boardSlots: [],
    selectedBoardIndex: -1,
    correctCount: 0,
    previewStyle: "",
    promptText: "记住完整画面",
    score: 0,
    showGameOver: false,
    musicLoading: false,
    musicAvailable: false,
    musicPlaying: false
  },

  onLoad() {
    var self = this;
    this.gameAudio = gameAudioModule.createGameAudio({
      onMusicStateChange: function(state) {
        self.setData({ musicLoading: state.loading, musicAvailable: state.available, musicPlaying: state.playing });
      }
    });
    this.loadGames();
  },

  onShow() {
    if (this.gameAudio) this.gameAudio.setPageVisible(true);
  },
  toggleMusic() { if (this.gameAudio) this.gameAudio.toggleMusic(); },

  onHide() {
    if (this.gameAudio) this.gameAudio.setPageVisible(false);
  },

  onUnload() {
    this.disposed = true;
    this.clearPreviewTimer();
    if (this.gameAudio) this.gameAudio.destroy();
  },

  async loadGames() {
    if (this.isLoadingGames) return;
    this.isLoadingGames = true;
    this.setData({ isLoading: true, loadError: "" });
    try {
      var response = await wx.cloud.callFunction({
        name: "getMediaAssets",
        data: { mediaType: MEDIA_TYPE }
      });
      var result = response && response.result;
      if (!result || !result.ok) {
        throw new Error(result && result.message ? result.message : "暂时无法加载绘本资源");
      }
      var mappings = gameCatalog.getPictureBookMappings();
      var groups = result.groups || [];
      var games = mappings.map(function(mapping) {
        var group = groups.find(function(item) { return item.groupId === mapping.groupId; });
        if (!group) return null;
        var imageItem = (group.items || []).find(function(item) {
          return item.id === "page" + mapping.pageNumber;
        });
        var imageUrl = imageItem && imageItem.url;
        if (!imageUrl) return null;
        return Object.assign({}, mapping, {
          imageUrl: imageUrl,
          bookTitle: group.title || mapping.songTitle
        });
      }).filter(Boolean);
      if (games.length !== mappings.length) throw new Error("部分绘本拼图资源暂时不可用");
      this.pictureGamePool = games;
      var rounds = await this.prepareRandomRounds(games);
      if (this.disposed) return;
      this.setData({
        rounds: rounds,
        currentRound: 0,
        score: 0,
        isLoading: false,
        loadError: "",
        showGameOver: false
      });
      this.startRound();
    } catch (error) {
      console.error("加载绘本拼图失败:", error);
      if (!this.disposed) this.setData({ isLoading: false, loadError: getLoadError(error) });
    } finally {
      this.isLoadingGames = false;
    }
  },

  retryLoad() {
    this.loadGames();
  },

  prepareRandomRounds(games) {
    var selectedGames = gameCatalog.shuffle(games).slice(0, ROUND_COUNT);
    return Promise.all(selectedGames.map(this.prepareGameLayout.bind(this)));
  },

  prepareGameLayout(game) {
    return new Promise(function(resolve) {
      wx.getImageInfo({
        src: game.imageUrl,
        success: function(info) {
          resolve(Object.assign({}, game, {
            imageRatio: info.width > 0 && info.height > 0 ? info.width / info.height : 1 / game.fallbackRatio
          }));
        },
        fail: function() {
          resolve(Object.assign({}, game, {
            imageRatio: 1 / game.fallbackRatio
          }));
        }
      });
    });
  },

  startRound() {
    this.clearPreviewTimer();
    var game = this.data.rounds[this.data.currentRound];
    if (!game) {
      this.finishGame();
      return;
    }
    if (this.gameAudio) this.gameAudio.stopMusic();
    var slots = createShuffledBoard(game.imageUrl);
    this.setData({
      currentGame: game,
      phase: "preview",
      previewReady: false,
      previewCountdown: 5,
      boardSlots: slots,
      selectedBoardIndex: -1,
      correctCount: 0,
      previewStyle: pictureMatStyle(game.imageRatio),
      promptText: "记住完整画面"
    });
    if (this.gameAudio && this.data.currentGame.songId) {
      this.gameAudio.playMusic(this.data.currentGame.songId);
    }
  },

  onPreviewLoad(event) {
    const game = this.data.currentGame;
    if (this.data.phase !== "preview" || this.data.previewReady || event.currentTarget.dataset.id !== game.id) return;
    const { width, height } = event.detail;
    const ratio = width > 0 && height > 0 ? width / height : game.imageRatio;
    this.setData({
      currentGame: { ...game, imageRatio: ratio },
      previewStyle: pictureMatStyle(ratio),
      previewReady: true
    });
    this.startPreviewTimer();
  },

  startPreviewTimer() {
    var self = this;
    var countdown = 5;
    this.previewTimer = setInterval(function() {
      countdown -= 1;
      if (countdown <= 0) {
        self.clearPreviewTimer();
        self.enterPuzzle();
        return;
      }
      self.setData({ previewCountdown: countdown });
    }, 1000);
  },

  clearPreviewTimer() {
    if (this.previewTimer) clearInterval(this.previewTimer);
    this.previewTimer = null;
  },

  enterPuzzle() {
    var correctCount = countCorrectSlots(this.data.boardSlots);
    this.setData({
      phase: "puzzle",
      previewCountdown: 0,
      correctCount: correctCount,
      promptText: "点两块拼图，交换位置"
    });
  },

  placeTile(e) {
    if (this.data.phase !== "puzzle") return;
    var slotIndex = Number(e.currentTarget.dataset.index);
    var slot = this.data.boardSlots[slotIndex];
    if (!slot || !slot.tile) return;

    if (this.gameAudio) this.gameAudio.playEffect("select");
    if (this.data.selectedBoardIndex < 0) {
      this.setData({
        selectedBoardIndex: slotIndex,
        ["boardSlots[" + slotIndex + "].selected"]: true,
        promptText: "已选第 " + (slotIndex + 1) + " 格，再选一块"
      });
      return;
    }
    if (this.data.selectedBoardIndex === slotIndex) {
      this.setData({
        selectedBoardIndex: -1,
        ["boardSlots[" + slotIndex + "].selected"]: false,
        promptText: "点两块拼图，交换位置"
      });
      return;
    }
    this.swapBoardTiles(this.data.selectedBoardIndex, slotIndex);
  },

  swapBoardTiles(firstIndex, secondIndex) {
    var slots = this.data.boardSlots.slice();
    var firstTile = slots[firstIndex].tile;
    slots[firstIndex] = Object.assign({}, slots[firstIndex], { tile: slots[secondIndex].tile, selected: false });
    slots[secondIndex] = Object.assign({}, slots[secondIndex], { tile: firstTile, selected: false });
    var correctCount = countCorrectSlots(slots);
    this.setData({
      boardSlots: slots,
      selectedBoardIndex: -1,
      correctCount: correctCount,
      promptText: correctCount === TILE_COUNT ? "画面拼好了" : "点两块拼图，交换位置"
    }, () => this.checkCompletedBoard());
  },

  checkCompletedBoard() {
    if (this.data.phase !== "puzzle") return;
    var isCorrect = this.data.boardSlots.every(function(slot, index) {
      return slot.tile && slot.tile.correctIndex === index;
    });
    if (isCorrect) {
      addPoints("picture", 100);
      if (this.gameAudio) this.gameAudio.playEffect("complete");
      this.setData({
        phase: "roundComplete",
        correctCount: TILE_COUNT,
        promptText: "画面拼好了",
        score: this.data.score + 100
      });
      return;
    }
  },

  nextRound() {
    if (this.data.phase !== "roundComplete" || this.data.showGameOver) return;
    if (this.gameAudio) this.gameAudio.playEffect("select");
    if (this.data.currentRound + 1 >= this.data.rounds.length) {
      this.finishGame();
    } else {
      this.setData({ currentRound: this.data.currentRound + 1 });
      this.startRound();
    }
  },

  skipPreview() {
    if (this.data.phase !== "preview" || !this.data.previewReady) return;
    this.clearPreviewTimer();
    this.enterPuzzle();
  },

  finishGame() {
    this.clearPreviewTimer();
    if (this.gameAudio) {
      this.gameAudio.stopMusic();
      this.gameAudio.playEffect("complete");
    }
    this.setData({ phase: "finished", showGameOver: true });
  },

  async restartGame() {
    if (this.isRestarting || !this.pictureGamePool || this.pictureGamePool.length < ROUND_COUNT) return;
    this.isRestarting = true;
    this.clearPreviewTimer();
    if (this.gameAudio) this.gameAudio.stopMusic();
    this.setData({ isLoading: true, loadError: "", showGameOver: false });
    try {
      var rounds = await this.prepareRandomRounds(this.pictureGamePool);
      if (this.disposed) return;
      this.setData({
        rounds: rounds,
        currentRound: 0,
        score: 0,
        isLoading: false
      }, () => this.startRound());
    } catch (error) {
      console.error("重新抽取绘本拼图失败:", error);
      if (!this.disposed) this.setData({ isLoading: false, loadError: getLoadError(error) });
    } finally {
      this.isRestarting = false;
    }
  },

  onStickerError() { this.setData({ stickerFailed: true }); },

  onImageError(e) {
    console.error("绘本拼图图片加载失败:", e);
    if (this.data.loadError || this.disposed) return;
    this.clearPreviewTimer();
    if (this.gameAudio) this.gameAudio.stopMusic();
    this.setData({ loadError: "绘本暂时无法加载，请重试。" });
  }
});
