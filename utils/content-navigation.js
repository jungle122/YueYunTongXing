const CONTENT_PAGES = {
  audio: "/pages/audio-player/audio-player",
  article: "/pages/article-reader/article-reader",
  pictureBook: "/pages/picture-books/picture-books"
};

function openContent(event) {
  const { id, type } = event.currentTarget.dataset;
  if (type === "video" && id) return require("./original-video").navigate(this, id);
  if (type === "game") {
    wx.switchTab({ url: "/pages/games/games" });
    return;
  }
  const page = CONTENT_PAGES[type];
  if (page && id) wx.navigateTo({ url: page + "?itemId=" + encodeURIComponent(id) });
}

module.exports = { openContent };
