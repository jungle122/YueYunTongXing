var userModule = require('../../utils/user.js');
var avatarModule = require('../../utils/avatars.js');
var cloudUserModule = require('../../utils/cloud-user.js');
var learningSyncModule = require('../../utils/learning-sync.js');
var gameScoresModule = require('../../utils/game-scores.js');

Page({
  data: {
    isLoggedIn: false,
    nickname: '',
    stickerAvatars: avatarModule.STICKER_AVATARS,
    selectedSticker: -1,
    currentAvatar: '',
    avatarType: 'emoji',
    wechatAvatarUrl: '',
    isRestoring: true,
    isSaving: false,
    isDeleting: false,
    identityError: '',
    nicknameFocused: false
  },

  onLoad: function() {
    this.initializeSettings();
  },

  initializeSettings: async function() {
    var app = getApp();
    try {
      var profileReady = app.globalData.profileReady;
      if (profileReady && typeof profileReady.then === 'function') await profileReady;
      this.loadSettings();
      this.setData({
        isRestoring: false,
        identityError: app.globalData.profileError || ''
      });
    } catch (error) {
      this.loadSettings();
      this.setData({
        isRestoring: false,
        identityError: error && error.message ? error.message : '微信身份服务暂时不可用'
      });
    }
  },

  loadSettings: function() {
    var user = userModule.getCurrentUser();
    var isLoggedIn = !!user;

    var nickname = user ? (user.nickname || '') : (wx.getStorageSync('userNickname') || '');
    var currentAvatar = '';
    var avatarType = 'emoji';
    var selectedSticker = -1;
    var wechatAvatarUrl = '';

    if (user) {
      currentAvatar = user.avatar || '';
      avatarType = user.avatarType || 'emoji';
      if (avatarType === 'sticker') {
        selectedSticker = avatarModule.findStickerIndex(currentAvatar);
      } else if (avatarType === 'wechat') {
        wechatAvatarUrl = currentAvatar;
      }
    } else {
      // Legacy support
      var selectedAvatar = wx.getStorageSync('selectedAvatar');
      if (selectedAvatar) {
        var avatarMap = {
          '1': 'https://yueyun-videos.oss-cn-guangzhou.aliyuncs.com/Avatars/Avatar1.png',
          '2': 'https://yueyun-videos.oss-cn-guangzhou.aliyuncs.com/Avatars/Avatar2.png',
          '3': 'https://yueyun-videos.oss-cn-guangzhou.aliyuncs.com/Avatars/Avatar3.png'
        };
        currentAvatar = avatarMap[String(selectedAvatar)] || '';
        avatarType = 'image';
      }
    }

    this.setData({
      isLoggedIn: isLoggedIn,
      nickname: nickname,
      currentAvatar: currentAvatar,
      avatarType: avatarType,
      selectedSticker: selectedSticker,
      wechatAvatarUrl: wechatAvatarUrl
    });
  },

  selectSticker: function(e) {
    var index = e.currentTarget.dataset.index;
    this.setData({
      selectedSticker: index,
      currentAvatar: this.data.stickerAvatars[index].src,
      avatarType: 'sticker',
      wechatAvatarUrl: ''
    });
  },

  onChooseAvatar: function(e) {
    var avatarUrl = e.detail.avatarUrl;
    if (avatarUrl) {
      this.setData({
        wechatAvatarUrl: avatarUrl,
        currentAvatar: avatarUrl,
        avatarType: 'wechat',
        selectedSticker: -1
      });
    }
  },

  onNicknameInput: function(e) {
    this.setData({ nickname: e.detail.value });
  },

  useWechatNickname: function() {
    var self = this;
    this.setData({ nicknameFocused: false }, function() {
      self.setData({ nicknameFocused: true });
    });
  },

  onNicknameBlur: function() {
    this.setData({ nicknameFocused: false });
  },

  saveSettings: async function() {
    if (this.data.isSaving || this.data.isRestoring || this.data.isDeleting) return;
    var nickname = this.data.nickname.trim();
    if (!nickname) {
      wx.showToast({ title: '请输入昵称', icon: 'none' });
      return;
    }

    var currentUser = userModule.getCurrentUser();
    this.setData({ isSaving: true, identityError: '' });
    try {
      var reusableAvatarFileID = currentUser && this.data.avatarType === 'wechat' && this.data.currentAvatar === currentUser.avatar
        ? (currentUser.communityAvatarFileID || '')
        : '';
      var result = await cloudUserModule.saveProfile({
        userId: currentUser ? (currentUser.userId || '') : '',
        nickname: nickname,
        avatar: this.data.currentAvatar,
        avatarType: this.data.avatarType,
        communityAvatarFileID: reusableAvatarFileID
      });
      wx.removeStorageSync('profileSignedOut');
      if (!currentUser) {
        await learningSyncModule.restore();
        gameScoresModule.migrateGuestScores();
        gameScoresModule.syncScores().catch(function(err) {
          console.error('同步游客游戏积分失败:', err);
        });
      }
      getApp().globalData.profileError = '';
      this.setData({ isLoggedIn: true, identityError: '' });

      wx.setStorageSync('userNickname', nickname);

      wx.showToast({ title: '资料已同步', icon: 'success', duration: 1500 });

      setTimeout(function() {
        var pages = getCurrentPages();
        if (pages && pages.length > 1) {
          wx.navigateBack();
        } else {
          wx.switchTab({ url: '/pages/profile/profile' });
        }
      }, 1500);
    } catch (error) {
      var message = error && error.message ? error.message : '资料同步失败，请稍后再试';
      this.setData({ identityError: message });
      wx.showToast({
        title: message,
        icon: 'none'
      });
    } finally {
      this.setData({ isSaving: false });
    }
  },

  requestDeleteAccount: function() {
    if (this.data.isSaving || this.data.isRestoring || this.data.isDeleting || !this.data.isLoggedIn) return;
    var self = this;
    wx.showModal({
      title: '注销账号',
      content: '注销后将永久删除云端角色资料、学习记录、收藏、游戏积分、社区动态和反馈记录，且无法恢复。确定继续吗？',
      confirmText: '继续注销',
      confirmColor: '#a94736',
      cancelText: '再想想',
      success: function(first) {
        if (!first.confirm) return;
        wx.showModal({
          title: '最后确认',
          content: '账号数据清空后无法找回，下次打开将视作全新账号。确定立即注销吗？',
          confirmText: '确认注销',
          confirmColor: '#a94736',
          cancelText: '取消',
          success: function(second) {
            if (second.confirm) self.performDeleteAccount();
          }
        });
      }
    });
  },

  performDeleteAccount: async function() {
    if (this.data.isDeleting) return;
    var currentUser = userModule.getCurrentUser();
    var targetUserId = currentUser ? (currentUser.userId || '') : '';
    this.setData({ isDeleting: true, identityError: '' });
    if (wx.showLoading) wx.showLoading({ title: '正在注销', mask: true });
    try {
      learningSyncModule.cancelPendingSync();
      await cloudUserModule.deleteAccount();
      userModule.clearAccountData(targetUserId);
      var app = typeof getApp === 'function' ? getApp() : null;
      if (app && app.globalData) {
        app.globalData.profileReady = Promise.resolve(null);
        app.globalData.profileError = '';
      }
      this.setData({
        isLoggedIn: false,
        nickname: '',
        selectedSticker: -1,
        currentAvatar: '',
        avatarType: 'emoji',
        wechatAvatarUrl: '',
        identityError: ''
      });
      if (wx.hideLoading) wx.hideLoading();
      wx.showToast({ title: '账号已注销', icon: 'success', duration: 1500 });
      setTimeout(function() {
        wx.switchTab({ url: '/pages/profile/profile' });
      }, 1500);
    } catch (error) {
      if (wx.hideLoading) wx.hideLoading();
      var message = error && error.message ? error.message : '账号注销失败，请稍后再试';
      this.setData({ identityError: message });
      wx.showToast({ title: message, icon: 'none' });
    } finally {
      this.setData({ isDeleting: false });
    }
  },

  goBack: function() {
    var pages = getCurrentPages();
    if (pages && pages.length > 1) {
      wx.navigateBack();
    } else {
      wx.switchTab({ url: '/pages/profile/profile' });
    }
  }
});
