const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync(require.resolve("../index.js"), "utf8");
const value = (record, key) => key.split(".").reduce((item, part) => item?.[part], record);
const expression = (record, field) => typeof field === "string" && field.startsWith("$")
  ? value(record, field.slice(1)) : field;

function loadFunction(records, openid, profiles = [], tempUrls = {}) {
  let writes = 0;
  function matches(record, filters) {
    return Object.entries(filters).every(([key, filter]) => {
      const val = value(record, key);
      if (filter?.op === "gt") return val > filter.arg;
      if (filter?.op === "neq") return val !== filter.arg;
      if (filter?.op === "in") return Array.isArray(filter.arg) && filter.arg.includes(val);
      return val === filter;
    });
  }

  const profileCollection = {
    where(filters) {
      return {
        limit(n) {
          return {
            async get() {
              return { data: profiles.filter(row => matches(row, filters)).slice(0, n) };
            }
          };
        }
      };
    }
  };

  const collection = {
    where(filters) { return { limit: () => ({ get: async () => ({ data: records.filter(row => matches(row, filters)).slice(0, 1) }) }) }; },
    async add({ data }) { writes++; records.push(data); },
    doc(id) {
      return { async update({ data }) {
        writes++;
        const row = records.find(record => record._id === id);
        for (const [key, update] of Object.entries(data)) {
          if (key.startsWith("scores.")) {
            assert.equal(update.op, "max");
            const game = key.slice(7);
            row.scores[game] = Math.max(row.scores[game] || 0, update.arg);
          }
        }
      } };
    },
    aggregate() {
      let rows = records.slice();
      return {
        match(filters) { rows = rows.filter(row => matches(row, filters)); return this; },
        group(fields) {
          const groups = new Map();
          for (const row of rows) {
            const id = expression(row, fields._id);
            if (!groups.has(id)) groups.set(id, { _id: id });
            const result = groups.get(id);
            for (const [key, field] of Object.entries(fields)) {
              if (key === "_id") continue;
              assert.equal(field.op, "sum");
              result[key] = (result[key] || 0) + (expression(row, field.arg) || 0);
            }
          }
          rows = [...groups.values()];
          return this;
        },
        project(fields) {
          rows = rows.map(row => {
            const result = { _id: row._id };
            for (const [key, field] of Object.entries(fields)) {
              result[key] = field === 1 ? row[key] : field.arg.reduce((sum, val) => sum + expression(row, val), 0);
            }
            return result;
          });
          return this;
        },
        sort() { rows.sort((a, b) => b.score - a.score || a._id.localeCompare(b._id)); return this; },
        limit(n) { rows = rows.slice(0, n); return this; },
        async end() { return { list: rows }; }
      };
    }
  };
  const command = op => arg => ({ op, arg });
  const cloud = {
    init() {},
    getWXContext: () => ({ OPENID: openid }),
    async getTempFileURL({ fileList }) {
      return {
        fileList: fileList.map(fileID => (
          tempUrls[fileID]
            ? { fileID, status: 0, tempFileURL: tempUrls[fileID] }
            : { fileID, status: -1 }
        ))
      };
    },
    database: () => ({
      collection: name => {
        if (name === "gameScoreDevices") return collection;
        if (name === "userProfiles") return profileCollection;
        assert.fail("Unexpected collection: " + name);
      },
      serverDate: () => new Date(),
      command: { gt: command("gt"), neq: command("neq"), in: command("in"), max: command("max"), aggregate: { sum: command("sum"), add: command("add") } }
    })
  };
  const exports = {};
  vm.runInNewContext(source, { exports, console, require: name => name === "wx-server-sdk" ? cloud : require(name) });
  return { call: async event => structuredClone(await exports.main(event)), writes: () => writes };
}

function device(openid, scores) { return { _id: openid + JSON.stringify(scores), openid, scores }; }
const leaderboard = { action: "leaderboard" };
const deviceId = "1".repeat(32);

test("按微信账号累加设备积分，同分并列，榜单只返回匿名字段", async () => {
  const sdk = loadFunction([
    device("my-wechat-id", { picture: 200 }), device("my-wechat-id", { chain: 35, picture: 40 }),
    device("a", { match: 275 }), device("b", { chain: 100 }), device("zero", { chain: 0 })
  ], "my-wechat-id");
  const result = await sdk.call({ ...leaderboard, openid: "a", scores: { picture: 9000 } });
  assert.equal(result.ok, true);
  assert.equal(result.myRank, 1);
  assert.deepEqual(result.entries.map(entry => [entry.rank, entry.score]), [[1, 275], [1, 275], [3, 100]]);
  const me = result.entries.find(entry => entry.isMe);
  assert.equal(me.bestGame, "picture");
  assert.match(me.id, /^[0-9a-f]{16}$/);
  assert.ok(!JSON.stringify(result).includes("my-wechat-id"));
  assert.equal(sdk.writes(), 0);
});

test("榜外仍显示本人真实名次，跨越展示上限的同分保持并列", async () => {
  const records = Array.from({ length: 24 }, (_, index) => device("a" + index, { chain: index < 19 ? 30 : 20 }));
  records.push(device("reader", { picture: 10 }));
  const lower = await loadFunction(records, "reader").call(leaderboard);
  assert.equal(lower.entries.length, 21);
  assert.equal(lower.myRank, 25);
  assert.equal(lower.entries.at(-1).isMe, true);
  const tied = await loadFunction(records.concat(device("z", { chain: 20 })), "z").call(leaderboard);
  assert.equal(tied.myRank, 20);
  assert.equal(tied.entries.at(-1).rank, 20);
});

test("同步写入可重试，榜单只统计云端保存的有效分数", async () => {
  const sdk = loadFunction([device("reader", { chain: 40 }), device("other", { picture: 99 })], "reader");
  assert.deepEqual(await sdk.call({ deviceId, scores: { unknown: 999 } }), { ok: false, code: "INVALID_SCORES" });
  await sdk.call({ deviceId, scores: { picture: 100 } });
  const retry = await sdk.call({ deviceId, scores: { picture: 10 } });
  assert.equal(retry.otherScores.chain, 40);
  const result = await sdk.call(leaderboard);
  assert.equal(result.entries.find(entry => entry.isMe).score, 140);
  assert.equal(result.entries.length, 2);
  assert.deepEqual(await loadFunction([], "reader").call(leaderboard), { ok: true, entries: [], myRank: 0 });
  assert.deepEqual(await loadFunction([], "").call(leaderboard), { ok: false, code: "IDENTITY_UNAVAILABLE" });
});

test("榜单实时联查最新昵称与头像（含微信头像临时链接），无资料时留空兜底且不泄露 openid", async () => {
  const profiles = [
    { openid: "player-a", nickname: "阿霖同学", avatarType: "wechat", avatar: "cloud://env/community-avatars/a.jpg" },
    { openid: "player-b", nickname: "小粤", avatarType: "sticker", avatar: "/static/avatars/sticker-03.jpg" }
  ];
  const sdk = loadFunction(
    [
      device("player-a", { chain: 200 }),
      device("player-b", { match: 150 }),
      device("player-legacy", { picture: 100 })
    ],
    "player-b",
    profiles,
    { "cloud://env/community-avatars/a.jpg": "https://temp.example/a.jpg" }
  );

  const first = await sdk.call(leaderboard);
  assert.equal(first.ok, true);
  assert.equal(first.entries[0].nickname, "阿霖同学");
  assert.equal(first.entries[0].avatar, "https://temp.example/a.jpg");
  assert.equal(first.entries[0].avatarType, "wechat");
  assert.equal(first.entries[1].nickname, "小粤");
  assert.equal(first.entries[1].avatar, "/static/avatars/sticker-03.jpg");
  assert.equal(first.entries[1].avatarType, "sticker");
  assert.equal(first.entries[2].nickname, "");
  assert.equal(first.entries[2].avatar, "");
  assert.ok(!JSON.stringify(first).includes("player-a"));
  assert.ok(!JSON.stringify(first).includes("player-b"));
  assert.ok(!JSON.stringify(first).includes("player-legacy"));

  profiles[0].nickname = "新昵称";
  profiles[0].avatarType = "emoji";
  profiles[0].avatar = "🦊";
  const updated = await sdk.call(leaderboard);
  assert.equal(updated.entries[0].nickname, "新昵称");
  assert.equal(updated.entries[0].avatar, "🦊");
  assert.equal(updated.entries[0].avatarType, "emoji");
});
