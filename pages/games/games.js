const { getSummary, syncScores, fetchLeaderboard } = require("../../utils/game-scores.js");
const { getCurrentUser, getUserKey } = require("../../utils/user.js");
const { STICKER_AVATARS } = require("../../utils/avatars.js");

const replayPageEntry = require('../../utils/page-entry.js');

function displayEntries(entries, games, profile) {
  return entries.map(entry => {
    const bestGame = games.find(game => game.id === entry.bestGame);
    const fallbackAvatar = STICKER_AVATARS[parseInt(entry.id.slice(0, 2), 16) % STICKER_AVATARS.length].src;
    const fallbackName = "粤韵小伙伴 " + entry.id.slice(0, 6).toUpperCase();
    const avatarType = entry.isMe
      ? (profile.avatar ? (profile.avatarType || "sticker") : (entry.avatarType || "sticker"))
      : (entry.avatar ? (entry.avatarType || "sticker") : "sticker");
    const avatar = entry.isMe
      ? (profile.avatar || entry.avatar || STICKER_AVATARS[0].src)
      : (entry.avatar || fallbackAvatar);
    const name = entry.isMe
      ? (profile.nickname || entry.nickname || "粤韵小伙伴")
      : (entry.nickname || fallbackName);
    return {
      ...entry,
      name,
      avatar,
      fallbackAvatar,
      isEmoji: avatarType === "emoji" && !!avatar,
      tag: bestGame ? "擅长" + bestGame.title : ""
    };
  });
}

Page({
  data: { isPageEntering: false, games: [], total: 0, leaders: [], myRank: 0, showScores: false, scoreStatus: "", leaderboardState: "loading" },
  onShow() {
    replayPageEntry(this);
    this.visible = true;
    return this.refreshScores();
  },
  async refreshScores() {
    const request = this.scoreRequest = {};
    const isCurrent = () => this.visible && this.scoreRequest === request;
    this.setData({ ...getSummary(), leaderboardState: "loading", leaders: [], myRank: 0, scoreStatus: "" });

    try {
      const app = getApp();
      if (app.globalData.profileReady) await app.globalData.profileReady;
      if (!isCurrent()) return;
      const profile = getCurrentUser();
      if (!profile || !profile.cloudProfile) {
        this.setData({ ...getSummary(), leaderboardState: "signedOut" });
        return;
      }
      const userKey = getUserKey("game_scores");
      const synced = await syncScores().catch(() => false);
      if (!isCurrent() || getUserKey("game_scores") !== userKey) return;
      const summary = getSummary();
      this.setData({ ...summary, scoreStatus: synced ? "" : "暂未同步，本机积分已保存" });

      const { entries, myRank } = await fetchLeaderboard();
      if (!isCurrent() || getUserKey("game_scores") !== userKey) return;
      this.setData({
        leaders: displayEntries(entries, summary.games, profile),
        myRank,
        leaderboardState: entries.length ? "ready" : "empty"
      });
    } catch (error) {
      if (isCurrent()) this.setData({ leaderboardState: "error" });
    }
  },
  onHide() {
    this.visible = false;
    if (this.data.showScores) this.hideScores();
  },
  onUnload() { this.visible = false; },
  openGame(event) {
    const game = this.data.games.find(item => item.id === event.currentTarget.dataset.id);
    if (game) wx.navigateTo({ url: game.url });
  },
  showScores() { this.setData({ showScores: true }); },
  hideScores() { this.setData({ showScores: false }); },
  onLeaderAvatarError(event) {
    const index = Number(event.currentTarget.dataset.index);
    const target = this.data.leaders[index];
    if (!target || target.avatar === target.fallbackAvatar) return;
    this.setData({ ["leaders[" + index + "].avatar"]: target.fallbackAvatar });
  },
  noop() {}
});
