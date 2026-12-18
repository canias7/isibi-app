// AUTOMATIC UPDATES (2026-12-03; owner: a "Download update" item at the bottom left while a new version exists; clicking
// it downloads the new version and restarts the app). Like Claude's desktop app: it checks on launch, again every few
// hours, and from "Check for Updates…" in the menu (the app menu on a Mac, Help on Windows).
// Source: GitHub Releases on canias7/isibi-app (electron-updater reads latest.yml / latest-mac.yml from the newest release
// that the "build desktop apps" button publishes).
// THE MAC LIMIT: electron-updater installs on a Mac through Squirrel.Mac, which only accepts a code-signed app; this app is
// not signed yet (ad-hoc only). So on a Mac the item never downloads: it opens the release's download page instead.
// Windows (NSIS) downloads and restarts into the new version.
"use strict";

const RELEASES = "https://github.com/canias7/isibi-app/releases/latest";
const EVERY = 4 * 60 * 60 * 1000; // every four hours

// The state the page sees: { state: "none" | "available" | "downloading" | "ready", version?, percent?, manual? }
// manual: true means install() opens the download page (an unsigned Mac) rather than downloading here.
function makeUpdater({ autoUpdater, platform, signed = false, openExternal, onChange = () => {}, onQuit = () => {}, log = () => {}, every = EVERY, timers = { setInterval, clearInterval } }) {
  const manual = platform === "darwin" && !signed;
  let status = { state: "none" };
  let timer = null;
  let checking = null;
  const set = (s) => { status = { ...s, ...(s.state === "none" ? {} : { manual }) }; onChange(status); };

  autoUpdater.autoDownload = false; // only when the person clicks
  autoUpdater.autoInstallOnAppQuit = !manual;
  autoUpdater.on("update-available", (info) => { if (status.state === "none" || status.state === "available") set({ state: "available", version: String((info && info.version) || "") }); });
  autoUpdater.on("update-not-available", () => { if (status.state === "available") set({ state: "none" }); });
  autoUpdater.on("download-progress", (p) => set({ state: "downloading", version: status.version, percent: Math.max(0, Math.min(100, Math.floor(Number(p && p.percent) || 0))) }));
  autoUpdater.on("update-downloaded", (info) => set({ state: "ready", version: String((info && info.version) || status.version || "") }));
  autoUpdater.on("error", (e) => {
    log("update error: " + ((e && e.message) || e));
    // A failed download goes back to "available" so the person can try again.
    if (status.state === "downloading") set({ state: "available", version: status.version });
  });

  async function check() {
    if (status.state === "downloading" || status.state === "ready") return status;
    if (!checking) checking = Promise.resolve().then(() => autoUpdater.checkForUpdates()).catch((e) => log("update check failed: " + ((e && e.message) || e))).finally(() => { checking = null; });
    await checking;
    return status;
  }

  // (Restart, 2026-12-18: the Mac's updater closes the windows before it says the app quits, so the app is told first that it is
  //  quitting; else a window kept running (voice mode on, Remote Control) hid itself and the restart never happened. Owner's Mac.)
  const restart = () => { try { onQuit(); } catch { /* told */ } autoUpdater.quitAndInstall(false, true); };
  async function install() {
    if (status.state === "ready") { if (!manual) restart(); return status; }
    if (status.state !== "available") return status;
    if (manual) { await openExternal(RELEASES); return status; }
    set({ state: "downloading", version: status.version, percent: 0 });
    // When it finishes, "update-downloaded" sets "ready", then the app restarts into the new version.
    try { await autoUpdater.downloadUpdate(); } catch (e) { log("update download failed: " + ((e && e.message) || e)); if (status.state === "downloading") set({ state: "available", version: status.version }); return status; }
    if (status.state === "ready") restart();
    return status;
  }

  function start() { check(); if (!timer) timer = timers.setInterval(check, every); }
  function stop() { if (timer) timers.clearInterval(timer); timer = null; }

  return { status: () => status, check, install, start, stop };
}

module.exports = { makeUpdater, RELEASES, EVERY };
