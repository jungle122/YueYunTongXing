const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const audio = { setPageVisible() {}, stopMusic() {}, destroy() {}, playMusic() {}, playEffect() {}, toggleMusic() {}, seekMusic() {} };
const awards = [];
const fixtures = {};

function makePage(name, catalog, overrides = {}, dependencies = {}) {
  const relative = "pages/" + name + "/" + name;
  const timeouts = new Map();
  const intervals = new Map();
  let handle = 0;
  let definition;
  let navigation;
  const context = {
    console,
    Page: page => { definition = page; },
    getApp: () => ({ globalData: {} }),
    require: file => {
      if (Object.hasOwn(dependencies, file)) return dependencies[file];
      if (file.endsWith("game-audio.js") || file.endsWith("audio-catalog.js")) return { createGameAudio: () => audio };
      if (file.endsWith("game-scores.js")) return { addPoints: (game, points) => awards.push([game, points]) };
      if (file.endsWith("game-catalog.js")) return { shuffle: items => items.slice(), ...catalog };
      if (file.endsWith("page-entry.js")) return require(path.join(root, "utils/page-entry.js"));
      throw new Error("Unexpected module " + file);
    },
    wx: {
      getWindowInfo: () => ({ windowWidth: 390, windowHeight: 784 }),
      setNavigationBarTitle({ title }) { navigation = title; },
      navigateTo({ url }) { navigation = url; },
      navigateBack() { navigation = "back"; },
      ...overrides
    },
    setTimeout: fn => { timeouts.set(++handle, fn); return handle; },
    clearTimeout: id => timeouts.delete(id),
    setInterval: fn => { intervals.set(++handle, fn); return handle; },
    clearInterval: id => intervals.delete(id)
  };
  vm.runInNewContext(fs.readFileSync(path.join(root, relative + ".js"), "utf8"), context);
  const page = {
    ...definition,
    data: structuredClone(definition.data),
    setData(patch, callback) {
      for (const [key, value] of Object.entries(patch)) {
        const field = /^(\w+)\[(\d+)\]\.(\w+)$/.exec(key);
        if (field) this.data[field[1]][Number(field[2])][field[3]] = value;
        else this.data[key] = value;
      }
      if (callback) callback();
    }
  };
  return {
    page, relative, navigation: () => navigation,
    tick: () => { for (const fn of [...intervals.values()]) fn(); },
    flush: () => {
      for (const [key, fn] of [...timeouts]) {
        timeouts.delete(key);
        fn();
      }
    },
    timers: () => timeouts.size + intervals.size
  };
}

function event(dataset) {
  return { currentTarget: { dataset } };
}

function record(label, subject) {
  fixtures[label] = { path: subject.relative, data: structuredClone(subject.page.data) };
}

async function checkLeaderboard() {
  const games = [{ id: "chain", title: "童谣接龙", points: 60 }, { id: "match", title: "童谣消消乐", points: 180 },
    { id: "lyrics", title: "歌词挑战", points: 0 }, { id: "picture", title: "绘本拼图", points: 0 },
    { id: "guess-song", title: "听音识曲", points: 0 }, { id: "guess-item", title: "物品猜猜看", points: 0 },
    { id: "translate", title: "粤语译一译", points: 0 }];
  let profile = { nickname: "我的昵称", avatar: "🎵", avatarType: "emoji", cloudProfile: true };
  let syncWorks = true;
  let ranking = {
    myRank: 2,
    entries: [
      { id: "0921d3a9e4bde710", rank: 1, score: 540, bestGame: "picture", isMe: false },
      { id: "efe5317452891330", rank: 2, score: 240, bestGame: "match", isMe: true }
    ]
  };
  const subject = makePage("games", {}, {}, {
    "../../utils/game-scores.js": {
      getSummary: () => ({ games, total: games.reduce((sum, game) => sum + game.points, 0) }),
      syncScores: async () => syncWorks,
      fetchLeaderboard: async () => { if (!ranking) throw new Error("unavailable"); return ranking; }
    },
    "../../utils/user.js": { getCurrentUser: () => profile, getUserKey: key => String(!!profile) + key },
    "../../utils/avatars.js": require("../utils/avatars.js")
  });
  const { page } = subject;
  await page.onShow();
  assert.equal(page.data.myRank, 2);
  record("game-banner", subject);
  page.showScores();
  assert.equal(page.data.showScores, true);
  assert.equal(page.data.leaders[0].name, "粤韵小伙伴 0921D3");
  assert.equal(page.data.leaders[1].tag, "擅长童谣消消乐");
  assert.equal(page.data.leaders[1].isEmoji, true);
  assert.equal(page.data.leaders[1].name, "我的昵称");
  record("leaderboard", subject);
  page.hideScores();
  assert.equal(page.data.showScores, false);
  ranking = null;
  syncWorks = false;
  await page.onShow();
  page.showScores();
  assert.equal(page.data.leaderboardState, "error");
  assert.equal(page.data.leaders.length, 0);
  assert.equal(page.data.scoreStatus, "暂未同步，本机积分已保存");
  record("leaderboard-error", subject);
  ranking = { myRank: 0, entries: [] };
  await page.refreshScores();
  assert.equal(page.data.leaderboardState, "empty");
  record("leaderboard-empty", subject);
  page.onHide();
  assert.equal(page.data.showScores, false);
  profile = null;
  await page.onShow();
  assert.equal(page.data.leaderboardState, "signedOut");
}

async function checkPicture() {
  const mapping = [1, 2, 3].map(pageNumber => ({
    id: "dangdang-page" + pageNumber, groupId: "dangdang", songId: "song20",
    songTitle: "氹氹转", pageNumber, fallbackRatio: 1.5
  }));
  const pages = mapping.map(item => ({ id: "page" + item.pageNumber, url: "/fixture/page" + item.pageNumber + ".jpg" }));
  const subject = makePage("picture-puzzle-game", {
    getPictureBookMappings: () => mapping
  }, {
    cloud: { callFunction: async () => ({ result: { ok: true, groups: [{ groupId: "dangdang", title: "氹氹转", items: pages }] } }) },
    getImageInfo({ success }) { success({ width: 400, height: 600 }); }
  });
  const { page } = subject;
  page.gameAudio = audio;
  await page.loadGames();
  assert.equal(subject.timers(), 0);
  assert.equal(page.data.previewStyle, "padding-top:150%;");
  for (let round = 0; round < 3; round++) {
    assert.equal(page.data.phase, "preview");
    assert.equal(page.data.previewCountdown, 5);
    page.onPreviewLoad({ ...event({ id: page.data.currentGame.id }), detail: { width: 400, height: round === 1 ? 300 : 600 } });
    assert.equal(page.data.previewStyle, round === 1 ? "padding-top:75%;" : "padding-top:150%;");
    if (!round) record("picture-preview", subject);
    if (!round) {
      for (let tick = 0; tick < 5; tick++) subject.tick();
    } else page.skipPreview();
    assert.equal(page.data.phase, "puzzle");
    assert.equal(page.data.correctCount, 0);
    page.placeTile(event({ index: 0 }));
    assert.equal(page.data.promptText, "已选第 1 格，再选一块");
    if (!round) record("picture-board", subject);
    page.placeTile(event({ index: 0 }));
    assert.equal(page.data.selectedBoardIndex, -1);
    for (let index = 0; index < 9 && page.data.phase === "puzzle"; index++) {
      if (page.data.boardSlots[index].tile.correctIndex === index) continue;
      const matching = page.data.boardSlots.findIndex(cell => cell.tile.correctIndex === index);
      page.placeTile(event({ index }));
      page.placeTile(event({ index: matching }));
    }
    assert.equal(page.data.phase, "roundComplete");
    assert.equal(page.data.correctCount, 9);
    assert.equal(page.data.score, (round + 1) * 35);
    page.checkCompletedBoard();
    assert.equal(page.data.score, (round + 1) * 35);
    if (!round) record("picture-round", subject);
    page.nextRound();
  }
  assert.equal(page.data.showGameOver, true);
  assert.equal(page.data.phase, "finished");
  assert.equal(page.data.currentRound, 2);
  record("picture-result", subject);
  await page.restartGame();
  assert.equal(page.data.score, 0);
  assert.equal(page.data.phase, "preview");
  page.onImageError({ detail: { errMsg: "fixture" } });
  assert.match(page.data.loadError, /请重试/);
  assert.equal(subject.timers(), 0);
  await page.loadGames();
  assert.equal(page.data.phase, "preview");
  page.onPreviewLoad({ ...event({ id: page.data.currentGame.id }), detail: { width: 450, height: 600 } });
  assert.equal(page.data.currentGame.imageRatio, 0.75);
  page.onUnload();
  assert.equal(subject.timers(), 0);
}

const lyricCatalog = {
  getSortPuzzles: () => Array.from({ length: 3 }, () => ({
    songTitle: "月光光", songId: "song18", pieces: ["月光光，照地堂", "阿爷睇牛佢上山岗喔", "虾仔你乖乖瞓落床", "月光光，照地堂"]
  })),
  getLyricTapChallenges: () => Array.from({ length: 3 }, () => ({
    songTitle: "月光光", songId: "song18", phrases: ["月光光", "照地堂", "阿爷睇牛"], distractors: ["鸡", "龙", "船", "光"]
  }))
};

function checkTap() {
  const subject = makePage("puzzle-game", lyricCatalog);
  const { page } = subject;
  page.onLoad({});
  record("lyrics-picker", subject);
  page.chooseMode(event({ mode: "tap" }));
  assert.match(subject.navigation(), /mode=tap$/);
  page.onLoad({ mode: "tap" });
  assert.equal(subject.navigation(), "歌词点字");
  assert.deepEqual(Array.from(page.data.characterCards, card => card.text).sort(), ["月", "光", "光", "鸡", "龙", "船"].sort());
  record("lyrics-tap", subject);
  const wrong = page.data.characterCards.findIndex(card => card.text === "鸡");
  page.selectCharacter(event({ index: wrong }));
  assert.match(page.data.tapPrompt, /这个字不在这里/);
  assert.equal(page.data.matchedCharacterCount, 0);
  record("lyrics-tap-wrong", subject);
  page.showTapHint();
  assert.equal(page.data.characterCards[page.data.tapHintIndex].text, "月");
  record("lyrics-tap-hint", subject);
  for (let round = 0; round < 3; round++) {
    for (let phrase = 0; phrase < 3; phrase++) {
      for (const expected of page.data.currentPhrase) {
        const index = page.data.characterCards.findIndex(card => card.text === expected && !card.used);
        page.selectCharacter(event({ index }));
      }
      assert.equal(page.data.isPhraseComplete, true);
      subject.flush();
    }
    assert.equal(page.data.showResultModal, true);
    if (!round) record("lyrics-tap-round", subject);
    page.nextPuzzle();
  }
  assert.equal(page.data.showGameOverModal, true);
  assert.equal(page.data.score, 105);
  record("lyrics-tap-result", subject);
  page.restartGame();
  assert.equal(page.data.score, 0);
  page.backToModes();
  assert.equal(subject.navigation(), "back");
  page.onUnload();
  assert.equal(subject.timers(), 0);
}

function checkSort() {
  const subject = makePage("puzzle-game", lyricCatalog);
  const { page } = subject;
  page.onLoad({ mode: "sort" });
  assert.equal(subject.navigation(), "整句排序");
  record("lyrics-sort", subject);
  const place = (from, to) => {
    page.selectPiece(event({ index: from }));
    page.placePiece(event({ position: to }));
  };
  place(0, 0);
  place(1, 2);
  page.checkAnswer();
  assert.equal(page.data.puzzleSlots[0].locked, true);
  assert.equal(page.data.puzzleSlots[2].locked, false);
  assert.match(page.data.sortHintText, /已固定 1 句/);
  page.showSortHint();
  assert.equal(page.data.hintSlotId, "slot-2");
  assert.match(page.data.sortHintText, /先从第 3 句取回/);
  record("lyrics-sort-lock-hint", subject);
  page.resetPuzzle();
  assert.equal(page.data.puzzleSlots[0].locked, true);
  assert.equal(page.data.puzzleSlots[2].content, "");
  page.showSortHint();
  assert.equal(page.data.hintPieceId, "piece-1");
  const finishRound = () => {
    for (let slot = 0; slot < page.data.puzzleSlots.length; slot++) {
      const row = page.data.puzzleSlots[slot];
      if (row.locked) continue;
      const index = page.data.availablePieces.findIndex(piece => !piece.used && piece.text === row.expected);
      place(index, slot);
    }
    page.checkAnswer();
    assert.equal(page.data.showResultModal, true);
    page.nextPuzzle();
  };
  finishRound();
  page.nextPuzzle();
  finishRound();
  assert.equal(page.data.showGameOverModal, true);
  assert.equal(page.data.score, 70);
  record("lyrics-sort-result", subject);
  page.restartGame();
  assert.equal(page.data.score, 0);
  page.onUnload();
  assert.equal(subject.timers(), 0);
}

function checkChain() {
  const subject = makePage("chain-game", {});
  const { page } = subject;
  page.onLoad();
  record("chain-start", subject);
  page.showHint();
  assert.ok(page.data.hintAnswer);
  record("chain-hint", subject);
  page.handleFeedbackAction();
  const wrong = page.data.currentOptions.findIndex(option => !option.isCorrect);
  page.onSelectOption(event({ index: wrong }));
  page.submitAnswer();
  assert.equal(page.data.showWrongModal, true);
  record("chain-wrong", subject);
  page.handleFeedbackAction();
  for (let round = 0; round < 3; round++) {
    while (!page.data.showNextBtn) {
      const index = page.data.currentOptions.findIndex(option => option.isCorrect);
      page.onSelectOption(event({ index }));
      page.submitAnswer();
      assert.equal(page.data.showResultModal, true);
      if (round === 0 && page.data.currentChainIndex === 1) {
        assert.equal(page.data.displayedChain.length, 2);
        record("chain-correct", subject);
      }
      page.handleFeedbackAction();
    }
    page.nextRound();
  }
  assert.equal(page.data.showGameOverModal, true);
  assert.ok(page.data.score > 0);
  record("chain-result", subject);
  page.handleFeedbackAction();
  assert.equal(page.data.score, 0);
  page.onUnload();
}

function checkMatch() {
  const subject = makePage("elimination-game", {});
  const { page } = subject;
  page.onLoad();
  record("match-preview", subject);
  for (let tick = 0; tick < 10; tick++) subject.tick();
  assert.equal(page.data.isGameActive, true);
  page.showHint();
  assert.equal(page.data.gameBoard.filter(card => card.flipped).length, 2);
  record("match-hint", subject);
  subject.flush();
  assert.equal(page.data.hintActive, false);
  page.selectCell(event({ index: 0 }));
  page.selectCell(event({ index: 1 }));
  subject.flush();
  assert.equal(page.data.messageClass, "error");
  for (let index = 0; index < 8; index++) {
    page.selectCell(event({ index }));
    page.selectCell(event({ index: index + 8 }));
    subject.flush();
  }
  assert.equal(page.data.gameWon, true);
  assert.equal(page.data.score, 80);
  record("match-result", subject);
  page.startNewGame();
  assert.equal(page.data.score, 0);
  for (let tick = 0; tick < 70; tick++) subject.tick();
  assert.equal(page.data.showGameOver, true);
  assert.equal(page.data.gameWon, false);
  record("match-timeout", subject);
  page.onUnload();
  assert.equal(subject.timers(), 0);
}

async function main() {
  await checkLeaderboard();
  await checkPicture();
  checkTap();
  checkSort();
  assert.equal(awards.filter(([id]) => id === "picture").length, 3);
  assert.equal(awards.filter(([id]) => id === "lyrics").length, 5);
  assert.ok(awards.every(([, points]) => points === 35));
  checkChain();
  checkMatch();
  if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(fixtures));
  console.log("Passed leaderboard display, anonymization, failure, retry, empty state and sign-out");
  console.log("Passed picture preview, three rounds, scoring, restart and retry");
  console.log("Passed both lyrics modes, including hints, wrong answers, locked slots, skip, totals and restart");
  console.log("Passed rhyme chain feedback, history, three rounds and restart");
  console.log("Passed matching hints, mismatch, score, timeout, victory and restart");
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
