const user = require("./user");

function isCompleted(id, positions, completion) {
  return completion[id]?.completed === true || Number(positions[id]) >= 100;
}

function load() {
  return {
    positions: user.getUserStorage("audio_progress", {}) || {},
    completion: user.getUserStorage("audio_completion", {}) || {}
  };
}

module.exports = { isCompleted, load };
