module.exports = function replayPageEntry(page) {
  page.setData({ isPageEntering: false }, function() {
    page.setData({ isPageEntering: true });
  });
};
