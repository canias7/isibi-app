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

/** Why a download or an install didn't finish, in plain words (the rest goes to the log). 2026-12-22. */
function plainWhy(e, what = "download") {
  const t = String((e && e.code) || "") + " " + String((e && e.message) || e || "");
  if (/ENOSPC|no space|not enough space|disk full/i.test(t)) return "Not enough space on this computer.";
  if (/sha512|checksum|signature|not signed|publisher/i.test(t)) return "The file didn\u2019t pass its check, so it wasn\u2019t installed.";
  if (/ENOTFOUND|ECONN|EAI_AGAIN|ETIMEDOUT|ENETUNREACH|ERR_INTERNET|ERR_NETWORK|ERR_NAME|ERR_CONNECTION|ERR_TIMED|socket hang up|offline/i.test(t)) return "No connection. Try again.";
  return "The " + what + " didn\u2019t finish. Try again.";
}

// The state the page sees: { state: "none" | "available" | "downloading" | "ready", version?, percent?, manual?, error? }
// (`error`: why the last download or install didn't finish, until the next try.)
// manual: true means install() opens the download page (an unsigned Mac) rather than downloading here.
function makeUpdater({ autoUpdater, platform, signed = false, openExternal, onChange = () => {}, onQuit = () => {}, onStay = () => {}, mayRestart = null, log = () => {}, every = EVERY, timers = { setInterval, clearInterval } }) {
  const manual = platform === "darwin" && !signed;
  let status = { state: "none" };
  let timer = null;
  let checking = null, failed = false;
  const set = (s) => { status = { ...s, ...(s.state === "none" ? {} : { manual }) }; onChange(status); };

  autoUpdater.autoDownload = false; // only when the person clicks
  autoUpdater.autoInstallOnAppQuit = !manual;
  autoUpdater.on("update-available", (info) => { if (status.state === "none" || status.state === "available") set({ state: "available", version: String((info && info.version) || "") }); });
  autoUpdater.on("update-not-available", () => { if (status.state === "available") set({ state: "none" }); });
  autoUpdater.on("download-progress", (p) => set({ state: "downloading", version: status.version, percent: Math.max(0, Math.min(100, Math.floor(Number(p && p.percent) || 0))) }));
  autoUpdater.on("update-downloaded", (info) => set({ state: "ready", version: String((info && info.version) || status.version || "") }));
  autoUpdater.on("error", (e) => {
    log("update error: " + ((e && e.message) || e));
    // A failed download goes back to "available" so the person can try again, and says why. So does an install that couldn't
    // start (its file gone, say): it stayed "Restart to update" for good, and the app thought it was quitting. 2026-12-22.
    if (status.state === "downloading") set({ state: "available", version: status.version, error: plainWhy(e) });
    else if (status.state === "ready") { try { onStay(); } catch { /* told */ } set({ state: "available", version: status.version, error: plainWhy(e, "install") }); }
  });

  async function check() {
    if (status.state === "downloading" || status.state === "ready") return status;
    if (!checking) checking = Promise.resolve().then(() => autoUpdater.checkForUpdates()).then(() => { failed = false; }, (e) => { failed = true; log("update check failed: " + ((e && e.message) || e)); }).finally(() => { checking = null; });
    await checking;
    return status;
  }

  // (Restart, 2026-12-18: the Mac's updater closes the windows before it says the app quits, so the app is told first that it is
  //  quitting; else a window kept running (voice mode on, Remote Control) hid itself and the restart never happened. Owner's Mac.)
  // (`mayRestart`, 2026-12-22: Coder may be working, so the person is asked first; the installer starts before the app quits. Kept
  //  working, it stays "ready".)
  let asking = false;
  const restart = () => {
    if (!mayRestart) return restartNow();
    if (asking) return undefined;
    asking = true;
    return Promise.resolve().then(mayRestart).catch(() => true).then((go) => { asking = false; if (go && status.state === "ready") restartNow(); });
  };
  const restartNow = () => { try { onQuit(); } catch { /* told */ } try { autoUpdater.quitAndInstall(false, true); } catch (e) { try { onStay(); } catch { /* told */ } log("update install failed: " + ((e && e.message) || e)); if (status.state === "ready") set({ state: "available", version: status.version, error: plainWhy(e, "install") }); } };
  async function install() {
    if (status.state === "ready") { if (!manual) await restart(); return status; }
    if (status.state !== "available") return status;
    if (manual) { await openExternal(RELEASES); return status; }
    set({ state: "downloading", version: status.version, percent: 0 });
    // When it finishes, "update-downloaded" sets "ready", then the app restarts into the new version.
    try { await autoUpdater.downloadUpdate(); } catch (e) { log("update download failed: " + ((e && e.message) || e)); if (status.state === "downloading") set({ state: "available", version: status.version, error: plainWhy(e) }); return status; }
    if (status.state === "ready") await restart();
    return status;
  }

  function start() { check(); if (!timer) timer = timers.setInterval(check, every); }
  function stop() { if (timer) timers.clearInterval(timer); timer = null; }

  /** `failed()`: the last check couldn't be done (offline, say), so "none" doesn't mean up to date. */
  return { status: () => status, failed: () => failed, check, install, start, stop };
}

/** What "Check for Updates…" says, and its buttons (the first one goes on with the update when there is one). */
function menuWords(s, { failed = false, current = "" } = {}) {
  const v = "Go Farther " + (s.version || "");
  if (s.state === "ready") return { message: v + " is ready.", buttons: ["Restart to update", "Later"], go: true };
  if (s.state === "downloading") return { message: v + " is downloading (" + (s.percent || 0) + "%).", buttons: ["OK"], go: false };
  if (s.state === "available") return { message: v + " is available.", buttons: [s.manual ? "Download from the website" : "Download update", "Later"], go: true };
  if (failed) return { message: "Couldn\u2019t check for updates. Check your connection and try again.", buttons: ["OK"], go: false };
  return { message: "Go Farther is up to date (" + current + ").", buttons: ["OK"], go: false };
}

module.exports = { makeUpdater, plainWhy, menuWords, RELEASES, EVERY };
