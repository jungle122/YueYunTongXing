const { createHash } = require("node:crypto");
const cloud = require("wx-server-sdk");

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const PROFILES_COLLECTION = "userProfiles";
const PROFILE_QUERY_BATCH_SIZE = 10;
const GAME_IDS = ["chain", "match", "lyrics", "picture", "guess-song", "guess-item", "translate"];
const MAX_SCORE = 100000000;
const LEADERBOARD_LIMIT = 20;

function groupScores(id) {
  const totals = { _id: id };
  for (const gameId of GAME_IDS) {
    totals[gameId] = db.command.aggregate.sum("$scores." + gameId);
  }
  return totals;
}

function rankedAccounts(collection) {
  const fields = Object.fromEntries(GAME_IDS.map(id => [id, 1]));
  return collection.aggregate()
    .group(groupScores("$openid"))
    .project({ ...fields, score: db.command.aggregate.add(GAME_IDS.map(id => "$" + id)) });
}

async function getProfilesByOpenid(openids) {
  const unique = [];
  for (const id of openids) {
    if (id && unique.indexOf(id) === -1) unique.push(id);
  }
  if (!unique.length) return {};

  const profilesByOpenid = {};
  const tasks = [];
  for (let index = 0; index < unique.length; index += PROFILE_QUERY_BATCH_SIZE) {
    const batch = unique.slice(index, index + PROFILE_QUERY_BATCH_SIZE);
    tasks.push(
      db.collection(PROFILES_COLLECTION)
        .where({ openid: db.command.in(batch) })
        .limit(batch.length)
        .get()
        .catch(() => ({ data: [] }))
    );
  }
  const results = await Promise.all(tasks);
  for (const result of results) {
    for (const profile of (result && result.data) || []) {
      if (profile && profile.openid) profilesByOpenid[profile.openid] = profile;
    }
  }
  return profilesByOpenid;
}

async function resolveAvatarUrls(profilesByOpenid) {
  const fileIDs = [];
  for (const profile of Object.values(profilesByOpenid)) {
    if (
      profile &&
      profile.avatarType === "wechat" &&
      typeof profile.avatar === "string" &&
      profile.avatar.startsWith("cloud://") &&
      fileIDs.indexOf(profile.avatar) === -1
    ) {
      fileIDs.push(profile.avatar);
    }
  }
  if (!fileIDs.length || typeof cloud.getTempFileURL !== "function") return {};
  try {
    const tempResult = await cloud.getTempFileURL({ fileList: fileIDs });
    const urls = {};
    for (const file of (tempResult && tempResult.fileList) || []) {
      if (file && file.status === 0 && file.tempFileURL) urls[file.fileID] = file.tempFileURL;
    }
    return urls;
  } catch (error) {
    console.error("resolveAvatarUrls failed:", error);
    return {};
  }
}

function publicEntry(record, rank, openid, profile, avatarUrls) {
  const isMe = record._id === openid;
  const id = createHash("sha256").update("game-leaderboard:" + record._id).digest("hex").slice(0, 16);
  const bestGame = GAME_IDS.reduce((best, gameId) => record[gameId] > record[best] ? gameId : best);
  const nickname = profile && typeof profile.nickname === "string" ? profile.nickname.trim() : "";
  let avatar = "";
  let avatarType = "";
  if (profile) {
    if (profile.avatarType === "wechat" && profile.avatar && avatarUrls[profile.avatar]) {
      avatar = avatarUrls[profile.avatar];
      avatarType = "wechat";
    } else if (profile.avatarType === "sticker" && typeof profile.avatar === "string" && profile.avatar) {
      avatar = profile.avatar;
      avatarType = "sticker";
    } else if (profile.avatarType === "emoji" && typeof profile.avatar === "string" && profile.avatar) {
      avatar = profile.avatar;
      avatarType = "emoji";
    }
  }
  return { id, rank, score: record.score, bestGame, isMe, nickname, avatar, avatarType };
}

async function readLeaderboard(collection, openid) {
  const [{ list: top }, { list: [own] }] = await Promise.all([
    rankedAccounts(collection).match({ score: db.command.gt(0) })
      .sort({ score: -1, _id: 1 }).limit(LEADERBOARD_LIMIT).end(),
    collection.aggregate().match({ openid }).group(groupScores(null)).end()
  ]);
  let rank = 0;
  const rankedRows = top.map((record, index) => {
    if (index === 0 || record.score !== top[index - 1].score) rank = index + 1;
    return { record, rank };
  });
  let myRank = rankedRows.find(item => item.record._id === openid)?.rank || 0;
  const myScore = own ? GAME_IDS.reduce((sum, id) => sum + own[id], 0) : 0;
  if (!myRank && myScore > 0) {
    const cutoff = rankedRows[rankedRows.length - 1];
    if (cutoff && cutoff.record.score === myScore) {
      myRank = cutoff.rank;
    } else {
      const { list: [ahead] } = await rankedAccounts(collection).match({ score: db.command.gt(myScore) })
        .group({ _id: null, count: db.command.aggregate.sum(1) }).end();
      myRank = (ahead?.count || 0) + 1;
    }
    rankedRows.push({ record: { ...own, _id: openid, score: myScore }, rank: myRank });
  }
  const profilesByOpenid = await getProfilesByOpenid(rankedRows.map(item => item.record._id));
  const avatarUrls = await resolveAvatarUrls(profilesByOpenid);
  const entries = rankedRows.map(({ record, rank: entryRank }) =>
    publicEntry(record, entryRank, openid, profilesByOpenid[record._id], avatarUrls)
  );
  return { entries, myRank };
}

function parseScores(scores) {
  if (!scores || typeof scores !== "object" || Array.isArray(scores)) return null;
  if (!Object.keys(scores).every(id => GAME_IDS.includes(id))) return null;
  const parsed = {};
  for (const id of GAME_IDS) {
    const value = Object.prototype.hasOwnProperty.call(scores, id) ? scores[id] : 0;
    if (!Number.isSafeInteger(value) || value < 0 || value > MAX_SCORE) return null;
    parsed[id] = value;
  }
  return parsed;
}

async function storeScores(collection, id, openid, scores) {
  const record = collection.where({ _id: id, openid });
  const { data } = await record.limit(1).get();
  if (!data.length) {
    try {
      await collection.add({ data: { _id: id, openid, scores, updatedAt: db.serverDate() } });
      return;
    } catch (error) {
      const concurrent = await record.limit(1).get();
      if (!concurrent.data.length) throw error;
    }
  }
  const fields = {};
  for (const gameId of GAME_IDS) {
    fields["scores." + gameId] = db.command.max(scores[gameId]);
  }
  await collection.doc(id).update({ data: { ...fields, updatedAt: db.serverDate() } });
}

exports.main = async function(event) {
  const openid = cloud.getWXContext().OPENID;
  if (!openid) return { ok: false, code: "IDENTITY_UNAVAILABLE" };
  const input = event || {};
  try {
    const collection = db.collection("gameScoreDevices");
    if (input.action === "leaderboard") {
      return { ok: true, ...await readLeaderboard(collection, openid) };
    }
    const { deviceId } = input;
    const scores = parseScores(input.scores);
    if (typeof deviceId !== "string" || !/^[0-9a-f]{32}$/.test(deviceId) || !scores) {
      return { ok: false, code: "INVALID_SCORES" };
    }

    const id = createHash("sha256").update(openid + ":" + deviceId).digest("hex").slice(0, 32);
    if (GAME_IDS.some(gameId => scores[gameId] > 0)) {
      await storeScores(collection, id, openid, scores);
    }

    const result = await collection.aggregate()
      .match({ openid, _id: db.command.neq(id) })
      .group(groupScores(null))
      .end();
    const otherScores = result.list[0] || {};
    delete otherScores._id;
    return { ok: true, otherScores };
  } catch (error) {
    console.error("gameScores failed:", error);
    return { ok: false, code: "SERVICE_UNAVAILABLE" };
  }
};
