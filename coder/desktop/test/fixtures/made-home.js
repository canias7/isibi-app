// THE MADE-UP HOME IN THE REAL APP (2026-12-24). Electron asks Windows and the Mac themselves for Documents, Downloads and the like,
// whatever HOME and USERPROFILE say, so a test's app is told: every such folder is in the test's own home. Before main.js is read.
"use strict";
const path = require("path"), fs = require("fs");
module.exports = (app, home) => {
  if (process.platform === "linux" || !home) return; // (Linux: ~/.config/user-dirs.dirs of the made-up home)
  for (const [name, dir] of [["documents", "Documents"], ["downloads", "Downloads"], ["desktop", "Desktop"], ["pictures", "Pictures"], ["music", "Music"], ["videos", "Videos"], ["logs", "Logs"]]) {
    const p = path.join(home, dir); fs.mkdirSync(p, { recursive: true }); app.setPath(name, p);
  }
};
