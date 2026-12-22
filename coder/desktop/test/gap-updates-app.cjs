// A SMALL ELECTRON PROGRAM FOR gap-updates.mjs: the real electron-updater (its Windows updater, which runs on every system up to the
// install) with Coder's own updater.js around it, against a stand-in download server. Nothing is installed: the last step is caught.
const { app } = require("electron"), path = require("node:path"), fs = require("node:fs");
const { ElectronHttpExecutor } = require("electron-updater/out/electronHttpExecutor");
const { NsisUpdater } = require("electron-updater"), { makeUpdater } = require("../updater.js");
const [url, dir] = [process.env.GAPUPD_URL, process.env.GAPUPD_DIR];
app.setPath("userData", path.join(dir, "ud"));
app.whenReady().then(async () => {
  const out = [];
  try {
    for (const name of ["bad", "missing", "cut", "good", "none", "offline"]) {
      const work = path.join(dir, name); fs.mkdirSync(work, { recursive: true }); fs.writeFileSync(path.join(work, "app-update.yml"), "updaterCacheDirName: upd-" + name + "\n");
      const u = new NsisUpdater(null, { version: "0.1.0", name: "Go Farther", isPackaged: true, appUpdateConfigPath: path.join(work, "app-update.yml"), userDataPath: path.join(work, "ud"), baseCachePath: work, whenReady: () => Promise.resolve(), relaunch() {}, quit() {}, onQuit() {} });
      u.httpExecutor = new ElectronHttpExecutor(() => {}); u.setFeedURL({ provider: "generic", url: name === "offline" ? "http://127.0.0.1:1/" : url + name + "/" }); let why = ""; u.logger = null; u.on("error", (e) => { why = String((e && e.message) || e).slice(0, 200); }); u.disableDifferentialDownload = true; let installs = 0; u.quitAndInstall = () => { installs++; };
      const up = makeUpdater({ autoUpdater: u, platform: "win32", openExternal() {}, timers: { setInterval: () => 1, clearInterval() {} } });
      const seen = [], first = await up.check(); seen.push(first.state);
      if (first.state === "available") { await up.install(); seen.push(up.status().state, up.status().error || ""); }
      const files = []; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (/\.exe$/.test(e.name)) files.push(e.name); } }; walk(work);
      out.push({ name, seen, failed: up.failed(), why, installs, files });
    }
  } catch (e) { out.push({ crash: String((e && e.stack) || e) }); }
  fs.writeFileSync(path.join(dir, "out.json"), JSON.stringify(out)); app.exit(0);
});
