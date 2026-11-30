const ENTRY_PREFETCH_MAX_AGE_MS = 10000;
let entryPrefetch = null;
let foregroundRevision = 0;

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

function prefetchEntryStatus() {
  foregroundRevision++;
  const request = { startedAt: Date.now(), result: undefined };
  request.promise = enabled().then(allowed => {
    request.result = allowed;
    return allowed;
  });
  entryPrefetch = request;
}

function clearPrefetch() {
  entryPrefetch = null;
}

function entryStatus() {
  const request = entryPrefetch;
  clearPrefetch();
  if (request && Date.now() - request.startedAt < ENTRY_PREFETCH_MAX_AGE_MS &&
      request.result !== false) {
    return request.promise;
  }
  return enabled();
}

function invalidate(page) {
  page.videoRequest = (page.videoRequest || 0) + 1;
}

function check(page, hideWhileChecking = false) {
  clearPrefetch();
  return updateEntry(page, hideWhileChecking, enabled);
}

function showOriginalEntry(page) {
  const keepVisible = page.data.videoEnabled === true &&
    page.videoStatusForeground === foregroundRevision;
  return updateEntry(page, !keepVisible, entryStatus);
}

async function updateEntry(page, hideWhileChecking, readStatus) {
  invalidate(page);
  const request = page.videoRequest;
  const foreground = foregroundRevision;
  if (hideWhileChecking) page.setData({ videoEnabled: false });
  const allowed = await readStatus();
  if (request !== page.videoRequest || foreground !== foregroundRevision) return;
  page.videoStatusForeground = foreground;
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

module.exports = { check, invalidate, navigate, prefetchEntryStatus, clearPrefetch, showOriginalEntry };
