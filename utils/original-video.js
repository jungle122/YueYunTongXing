async function enabled() {
  try {
    const { result } = await wx.cloud.callFunction({
      name: "getMediaAssets", data: { action: "originalVideoStatus" }
    });
    return result?.enabled === true;
  } catch (error) {
    return false;
  }
}

function invalidate(page) {
  page.videoRequest = (page.videoRequest || 0) + 1;
}

async function check(page, hideWhileChecking = false) {
  invalidate(page);
  const request = page.videoRequest;
  if (hideWhileChecking) page.setData({ videoEnabled: false });
  const allowed = await enabled();
  if (request !== page.videoRequest) return;
  page.setData({ videoEnabled: allowed });
  return allowed;
}

async function navigate(page, id) {
  const allowed = await check(page);
  if (allowed === undefined) return;
  if (!allowed) {
    wx.showToast({ title: "原创视频暂未开放", icon: "none" });
    return;
  }
  wx.navigateTo({ url: "/pages/video-learning/video-learning" +
    (id ? "?itemId=" + encodeURIComponent(id) : "") });
}

module.exports = { check, invalidate, navigate };
