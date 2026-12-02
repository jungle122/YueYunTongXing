const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const cloudSource = fs.readFileSync(require.resolve('../index.js'), 'utf8');
const userSource = fs.readFileSync(path.resolve(__dirname, '../../../utils/user.js'), 'utf8');
const gameScoresSource = fs.readFileSync(path.resolve(__dirname, '../../../utils/game-scores.js'), 'utf8');
const homeSource = fs.readFileSync(path.resolve(__dirname, '../../../pages/home/home.js'), 'utf8');
const communitySource = fs.readFileSync(path.resolve(__dirname, '../../../pages/community/community.js'), 'utf8');
const feedbackSource = fs.readFileSync(path.resolve(__dirname, '../../../pages/feedback/feedback.js'), 'utf8');

function createCloudHarness(options = {}) {
  const openid = options.openid === undefined ? 'openid-me' : options.openid;
  const collections = options.collections || {};
  const missingCollections = new Set(options.missingCollections || []);
  const failRemoveOn = options.failRemoveOn || null;
  const removedOrder = [];
  const deletedFiles = [];

  function matches(row, filters) {
    return Object.entries(filters).every(([key, val]) => row[key] === val);
  }

  const db = {
    serverDate: () => new Date(),
    collection(name) {
      return {
        where(filters) {
          return {
            limit(n) {
              return {
                async get() {
                  if (missingCollections.has(name)) {
                    const err = new Error('DATABASE_COLLECTION_NOT_EXIST');
                    err.errCode = -502005;
                    throw err;
                  }
                  const list = (collections[name] || []).filter(row => matches(row, filters)).slice(0, n);
                  return { data: list };
                }
              };
            },
            async remove() {
              if (missingCollections.has(name)) {
                const err = new Error('DATABASE_COLLECTION_NOT_EXIST');
                err.errCode = -502005;
                throw err;
              }
              if (failRemoveOn === name) {
                throw new Error('NETWORK_FAILURE');
              }
              removedOrder.push(name);
              const rows = collections[name] || [];
              const remaining = rows.filter(row => !matches(row, filters));
              const removed = rows.length - remaining.length;
              collections[name] = remaining;
              return { stats: { removed } };
            }
          };
        }
      };
    }
  };

  const cloud = {
    init() {},
    getWXContext: () => ({ OPENID: openid }),
    database: () => db,
    async deleteFile({ fileList }) {
      deletedFiles.push(...fileList);
      return { fileList: fileList.map(fileID => ({ fileID, status: 0 })) };
    }
  };

  const exports = {};
  vm.runInNewContext(cloudSource, {
    exports,
    console,
    require: name => (name === 'wx-server-sdk' ? cloud : require(name))
  });

  return {
    call: async event => structuredClone(await exports.main(event)),
    collections,
    removedOrder,
    deletedFiles
  };
}

function createStorageWx(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    store,
    wx: {
      getStorageSync(key) {
        return store.has(key) ? store.get(key) : '';
      },
      setStorageSync(key, value) {
        store.set(key, value);
      },
      removeStorageSync(key) {
        store.delete(key);
      },
      getStorageInfoSync() {
        return { keys: Array.from(store.keys()) };
      },
      navigateTo(options) {
        this._lastNavigate = options;
      },
      switchTab(options) {
        this._lastTab = options;
      }
    }
  };
}

test('注销账号会按顺序清理本人所有云端集合及微信头像，保留他人数据', async () => {
  const harness = createCloudHarness({
    openid: 'openid-me',
    collections: {
      userProfiles: [
        { _id: 'p1', openid: 'openid-me', avatarType: 'wechat', avatar: 'cloud://env/community-avatars/me-1.jpg' },
        { _id: 'p2', openid: 'openid-other', avatarType: 'wechat', avatar: 'cloud://env/community-avatars/other.jpg' }
      ],
      userLearningData: [
        { _id: 'l1', openid: 'openid-me', snapshot: { learningHistory: [1] } },
        { _id: 'l2', openid: 'openid-other', snapshot: { learningHistory: [2] } }
      ],
      gameScoreDevices: [
        { _id: 'g1', openid: 'openid-me', scores: { chain: 50 } },
        { _id: 'g2', openid: 'openid-other', scores: { chain: 80 } }
      ],
      communityPosts: [
        { _id: 'c1', openid: 'openid-me', avatarType: 'wechat', avatar: 'cloud://env/community-avatars/me-old.jpg' },
        { _id: 'c2', openid: 'openid-me', avatarType: 'sticker', avatar: '/static/avatars/sticker-01.jpg' },
        { _id: 'c3', openid: 'openid-other', avatarType: 'wechat', avatar: 'cloud://env/community-avatars/other.jpg' }
      ],
      feedbacks: [
        { _id: 'f1', openid: 'openid-me', content: '建议' },
        { _id: 'f2', openid: 'openid-other', content: '他人建议' }
      ]
    }
  });

  const result = await harness.call({ action: 'delete' });
  assert.deepEqual(result, { ok: true, deleted: true });
  assert.equal(harness.removedOrder.at(-1), 'userProfiles');
  assert.deepEqual(harness.collections.userProfiles.map(r => r._id), ['p2']);
  assert.deepEqual(harness.collections.userLearningData.map(r => r._id), ['l2']);
  assert.deepEqual(harness.collections.gameScoreDevices.map(r => r._id), ['g2']);
  assert.deepEqual(harness.collections.communityPosts.map(r => r._id), ['c3']);
  assert.deepEqual(harness.collections.feedbacks.map(r => r._id), ['f2']);
  assert.deepEqual(
    harness.deletedFiles.sort(),
    ['cloud://env/community-avatars/me-1.jpg', 'cloud://env/community-avatars/me-old.jpg']
  );
});

test('注销账号遇到缺失集合时跳过，但依赖集合真失败时保留资料以便重试', async () => {
  const missingHarness = createCloudHarness({
    openid: 'openid-me',
    collections: { userProfiles: [{ _id: 'p1', openid: 'openid-me', avatarType: 'sticker', avatar: '/static/avatars/sticker-01.jpg' }] },
    missingCollections: ['userLearningData', 'gameScoreDevices', 'communityPosts', 'feedbacks']
  });
  assert.deepEqual(await missingHarness.call({ action: 'delete' }), { ok: true, deleted: true });
  assert.equal(missingHarness.collections.userProfiles.length, 0);

  const failedHarness = createCloudHarness({
    openid: 'openid-me',
    collections: {
      userProfiles: [{ _id: 'p1', openid: 'openid-me' }],
      gameScoreDevices: [{ _id: 'g1', openid: 'openid-me' }]
    },
    failRemoveOn: 'gameScoreDevices'
  });
  const failed = await failedHarness.call({ action: 'delete' });
  assert.equal(failed.ok, false);
  assert.equal(failed.code, 'SERVICE_UNAVAILABLE');
  assert.equal(failedHarness.collections.userProfiles.length, 1);

  const noIdentity = createCloudHarness({ openid: '' });
  assert.equal((await noIdentity.call({ action: 'delete' })).code, 'IDENTITY_UNAVAILABLE');
});

test('clearAccountData 与游客游戏积分迁移正确处理本机存储且不重复累加', () => {
  const { store, wx } = createStorageWx({
    game_scores: JSON.stringify({ match: 30, chain: 15 }),
    home_login_prompt_dismissed: true
  });

  const userMod = { exports: {} };
  vm.runInNewContext(userSource, { module: userMod, exports: userMod.exports, wx, console });
  const user = userMod.exports;

  const gameScoresMod = { exports: {} };
  vm.runInNewContext(gameScoresSource, {
    module: gameScoresMod,
    exports: gameScoresMod.exports,
    wx,
    console,
    require: name => (name === './user.js' ? user : require(name))
  });
  const gameScores = gameScoresMod.exports;

  assert.equal(gameScores.migrateGuestScores(), false);

  user.cacheProfile({ userId: 'u_cloud_1', nickname: '阿霖', avatar: '/static/avatars/sticker-01.jpg', avatarType: 'sticker', cloudProfile: true });
  user.setUserStorage('game_scores', { match: 20 });

  assert.equal(gameScores.migrateGuestScores(), true);
  assert.deepEqual(structuredClone(user.getUserStorage('game_scores', {})), { match: 50, chain: 15 });
  assert.equal(store.has('game_scores'), false);
  assert.equal(gameScores.migrateGuestScores(), false);

  store.set('user_u_other_game_scores', JSON.stringify({ chain: 99 }));
  user.setUserStorage('learningHistory', [{ id: 'song1' }]);
  assert.equal(user.clearAccountData('u_cloud_1'), true);
  assert.equal(user.isLoggedIn(), false);
  assert.equal(store.has('user_u_cloud_1_game_scores'), false);
  assert.equal(store.has('user_u_cloud_1_learningHistory'), false);
  assert.equal(store.has('home_login_prompt_dismissed'), false);
  assert.equal(store.has('user_u_other_game_scores'), true);
});

test('首页登录引导条在未登录且未关闭时显示，关闭后持久隐藏且已登录时不显示', async () => {
  const { store, wx } = createStorageWx();
  let pageConfig;
  const userMod = { exports: {} };
  vm.runInNewContext(userSource, { module: userMod, exports: userMod.exports, wx, console });
  const user = userMod.exports;

  let resolveReady;
  const app = { globalData: { profileReady: new Promise(resolve => { resolveReady = resolve; }) } };

  vm.runInNewContext(homeSource, {
    wx,
    console,
    getApp: () => app,
    Page: config => { pageConfig = config; },
    require: name => {
      if (name === '../../utils/user.js') return user;
      if (name === '../../utils/page-entry.js') return () => {};
      return require(name);
    }
  });

  const page = {
    ...pageConfig,
    data: structuredClone(pageConfig.data),
    setData(values) { Object.assign(this.data, values); }
  };

  page.onShow();
  assert.equal(page.data.showLoginBanner, false);
  resolveReady(null);
  await app.globalData.profileReady;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.showLoginBanner, true);

  page.dismissLoginBanner();
  assert.equal(page.data.showLoginBanner, false);
  assert.equal(store.get('home_login_prompt_dismissed'), true);

  store.delete('home_login_prompt_dismissed');
  user.cacheProfile({ userId: 'u_1', nickname: '小粤', cloudProfile: true });
  page.onShow();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.showLoginBanner, false);
});

test('未登录进入互动社区和建议反馈时不再强制弹窗锁死，支持自由返回或去登录', () => {
  const { wx } = createStorageWx();
  let modalCalls = 0;
  let backCalls = 0;
  wx.showModal = () => { modalCalls++; };
  wx.navigateBack = () => { backCalls++; };
  wx.stopPullDownRefresh = () => {};

  const userMod = { exports: {} };
  vm.runInNewContext(userSource, { module: userMod, exports: userMod.exports, wx, console });
  const user = userMod.exports;

  let communityConfig;
  vm.runInNewContext(communitySource, {
    wx,
    console,
    getCurrentPages: () => [{}, {}],
    Page: config => { communityConfig = config; },
    require: name => {
      if (name === '../../utils/user.js') return user;
      return {};
    }
  });
  const community = {
    ...communityConfig,
    data: structuredClone(communityConfig.data),
    setData(values) { Object.assign(this.data, values); }
  };
  community.onShow();
  assert.equal(community.data.isLoggedIn, false);
  assert.equal(modalCalls, 0);
  community.goBack();
  assert.equal(backCalls, 1);

  let feedbackConfig;
  vm.runInNewContext(feedbackSource, {
    wx,
    console,
    getCurrentPages: () => [{}],
    Page: config => { feedbackConfig = config; },
    require: name => (name === '../../utils/user.js' ? user : {})
  });
  const feedback = {
    ...feedbackConfig,
    data: structuredClone(feedbackConfig.data),
    setData(values) { Object.assign(this.data, values); }
  };
  feedback.onShow();
  assert.equal(feedback.data.isLoggedIn, false);
  assert.equal(modalCalls, 0);
  feedback.goBack();
  assert.equal(wx._lastTab.url, '/pages/home/home');
});
