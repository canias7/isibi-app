// WINDOWS THAT FLOAT OVER EVERYTHING (2026-12-21): the voice view and computer control's border stay on every Space (desktop)
// and over apps in full screen, and Go Farther KEEPS ITS DOCK ICON and its app menu while they do.
//
// Why (the owner, 2026-12-21, on the Mac app 0.1.84: when the app is open, the Go Farther icon doesn't show in the Dock):
// Electron's setVisibleOnAllWorkspaces with visibleOnFullScreen turns the whole app into a "UIElement"
// application on a Mac unless skipTransformProcessType is given (Electron 44, shell/browser/native_window_mac.mm:
// SetVisibleOnAllWorkspaces calls Browser::DockHide → TransformProcessType(kProcessTransformToUIElementApplication)). A
// UIElement app has no Dock icon and no menu bar of its own. main.js made the voice view that way at every start.
//
// The fix: the two windows are panels on a Mac (BrowserWindow type "panel": Electron gives the window the
// NSWindowStyleMaskNonactivatingPanel mask, which is what lets an ordinary app's window float over another app's full-screen
// Space), and setVisibleOnAllWorkspaces is called with skipTransformProcessType, so the app stays an ordinary one. As a last
// guard, if the Dock icon is hidden anyway, it is shown again.

/** The extra BrowserWindow options for a floating window: a panel on a Mac, nothing elsewhere. */
function panelOptions(platform = process.platform) {
  return platform === "darwin" ? { type: "panel" } : {};
}

/** The options computer control's border is made with (main.js compOverlayWin), so the Mac test makes the same window. */
function compOverlayOptions(bounds, preload, platform = process.platform) {
  return {
    ...bounds, ...panelOptions(platform), show: false, frame: false, transparent: true, backgroundColor: "#00000000", hasShadow: false, enableLargerThanScreen: true,
    resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, focusable: false, alwaysOnTop: true,
    title: "Go Farther computer control",
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, preload, partition: "gofarther-computer", spellcheck: false },
  };
}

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

/** On top of everything, on every Space and over full-screen apps, without turning the app into one with no Dock icon. */
function floatEverywhere(win, { app = null, platform = process.platform } = {}) {
  try { win.setAlwaysOnTop(true, "screen-saver"); } catch { /* not on this system */ }
  try { win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true }); } catch { /* not on this system */ }
  keepDock(app, platform);
}

module.exports = { panelOptions, compOverlayOptions, keepDock, floatEverywhere };
