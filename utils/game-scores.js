const user = require("./user.js");

const SCORE_KEY = "game_scores";
const OTHER_SCORES_KEY = "game_scores_other_devices";
const DEVICE_KEY = "game_scores_device";
const MAX_SCORE = 100000000;
let pendingSync = null;
const GAMES = [
  { id: "chain", title: "童谣接龙", description: "接出下一句童谣", detail: "难度 3 / 3", url: "/pages/chain-game/chain-game" },
  { id: "match", title: "童谣消消乐", description: "翻牌配对相同词语", detail: "难度 2 / 3", url: "/pages/elimination-game/elimination-game" },
  { id: "lyrics", title: "歌词挑战", description: "歌词点字与整句排序", detail: "难度 2 / 3", url: "/pages/puzzle-game/puzzle-game" },
  { id: "picture", title: "绘本拼图", description: "还原绘本中的画面", detail: "难度 2 / 3", url: "/pages/picture-puzzle-game/picture-puzzle-game" },
  { id: "guess-song", title: "听音识曲", description: "听旋律选童谣歌名", detail: "6 题 · 听歌猜名", url: "/game-quiz/play/play?kind=guess-song" },
  { id: "guess-item", title: "物品猜猜看", description: "看童谣词语选对应图", detail: "6 题 · 图词配对", url: "/game-quiz/play/play?kind=guess-item" },
  { id: "translate", title: "粤语译一译", description: "看日常粤语词选普通话意思 · 配例句提示", detail: "20 词题库 · 每局 5 题", url: "/game-quiz/play/play?kind=translate" }
];

function getSummary() {
  const stored = user.getUserStorage(SCORE_KEY, {}) || {};
  const remote = user.getUserStorage(OTHER_SCORES_KEY, {}) || {};
  const games = GAMES.map(game => ({
    ...game,
    points: Math.max(0, Number(stored[game.id]) || 0) + Math.max(0, Number(remote[game.id]) || 0)
  }));
  return { games, total: games.reduce((sum, game) => sum + game.points, 0) };
}

function addPoints(id, points) {
  if (!GAMES.some(game => game.id === id) || !Number.isSafeInteger(points) || points <= 0) return;
  const scores = user.getUserStorage(SCORE_KEY, {}) || {};
  user.setUserStorage(SCORE_KEY, { ...scores, [id]: Math.min(MAX_SCORE, (Number(scores[id]) || 0) + points) });
}

function readRawGuestScores() {
  try {
    const raw = wx.getStorageSync(SCORE_KEY);
    if (raw === "" || raw === undefined || raw === null) return null;
    if (typeof raw === "string") {
      try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
      } catch (e) {
        return null;
      }
    }
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : null;
  } catch (e) {
    return null;
  }
}

function migrateGuestScores() {
  const currentUser = user.getCurrentUser();
  if (!currentUser || !currentUser.userId) return false;
  const guestScores = readRawGuestScores();
  if (!guestScores) return false;
  const scopedScores = user.getUserStorage(SCORE_KEY, {}) || {};
  const merged = { ...scopedScores };
  let migrated = false;
  for (const game of GAMES) {
    const delta = Math.floor(Number(guestScores[game.id]) || 0);
    if (delta > 0) {
      merged[game.id] = Math.min(MAX_SCORE, Math.max(0, Number(merged[game.id]) || 0) + delta);
      migrated = true;
    }
  }
  if (migrated) {
    user.setUserStorage(SCORE_KEY, merged);
  }
  try {
    wx.removeStorageSync(SCORE_KEY);
  } catch (e) {}
  return migrated;
}

function getDeviceId() {
  let id = wx.getStorageSync(DEVICE_KEY);
  if (typeof id !== "string" || !/^[0-9a-f]{32}$/.test(id)) {
    id = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
    wx.setStorageSync(DEVICE_KEY, id);
  }
  return id;
}

async function syncScores() {
  const profile = user.getCurrentUser();
  if (!profile || !profile.cloudProfile || !wx.cloud || !wx.cloud.callFunction) return false;
  const targetKey = user.getUserKey(OTHER_SCORES_KEY);
  if (pendingSync && pendingSync.key === targetKey) return pendingSync.promise;
  const scores = user.getUserStorage(SCORE_KEY, {}) || {};
  const request = {
    key: targetKey,
    promise: wx.cloud.callFunction({ name: "gameScores", data: { deviceId: getDeviceId(), scores } })
      .then(({ result }) => {
        if (!result || !result.ok) throw new Error("游戏积分暂时无法同步");
        if (user.getUserKey(OTHER_SCORES_KEY) === targetKey) {
          user.setUserStorage(OTHER_SCORES_KEY, result.otherScores || {});
        }
        return true;
      })
      .finally(() => {
        if (pendingSync === request) pendingSync = null;
      })
  };
  pendingSync = request;
  return request.promise;
}

async function fetchLeaderboard() {
  const { result } = await wx.cloud.callFunction({ name: "gameScores", data: { action: "leaderboard" } });
  if (!result || !result.ok || !Array.isArray(result.entries)) throw new Error("游戏积分排行榜暂时无法加载");
  return result;
}

module.exports = { getSummary, addPoints, migrateGuestScores, syncScores, fetchLeaderboard };
