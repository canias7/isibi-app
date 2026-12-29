// GO FARTHER KEEPS ITS DOCK ICON on a Mac (2026-12-21): something that turned the app into one with no Dock icon and no menu bar of its
// own is undone when the app comes to the front.
"use strict";

/** The Dock icon back if something hid it (a Mac only; elsewhere nothing). True when it was shown again. */
function keepDock(app, platform = process.platform) {
  if (platform !== "darwin" || !app || !app.dock) return false;
  try {
    if (app.dock.isVisible()) return false;
    const p = app.dock.show();
    if (p && typeof p.catch === "function") p.catch(() => {});
    return true;
  } catch { return false; }
}

module.exports = { keepDock };
