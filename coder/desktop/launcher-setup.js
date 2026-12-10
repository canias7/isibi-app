// "LET MY PHONE OPEN THE APP" (owner, 2026-12-10): installs, starts and removes the open-the-app helper (launcher/launcher.js).
// Turning it on (from the page, with the person's sign-in): the Worker gives this install a narrow helper secret
// (POST /api/coder/remote/launcher-key, signed with the desktop credential); it is written, with the server and how to start
// the app, to launcher.json in the app's data folder (readable only by this user: 0600; the helper is plain Node, so the
// system keychain is not used for this one narrow secret); then the helper is registered to run at login and started.
// Mac: ~/Library/LaunchAgents/dev.gofarther.launcher.plist. Windows: a hidden-run script in the Startup folder.
// Linux: ~/.config/autostart/gofarther-launcher.desktop. Off: the secret is turned off on the server, the files go,
// the helper is stopped.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawn, execFile } = require("node:child_process");

const LABEL = "dev.gofarther.launcher";
const WIN_NAME = "Go Farther helper.vbs";
const xml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const vbq = (s) => '""' + String(s).replace(/"/g, '""') + '""';
const shq = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";

/** Where the registration lives, and what it says, for one platform. Pure (tests check each one). */
function registration({ platform, home, appData, exe, script, config }) {
  if (platform === "darwin") {
    const file = path.posix.join(home, "Library", "LaunchAgents", LABEL + ".plist");
    const body = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n'
      + '<plist version="1.0"><dict>\n<key>Label</key><string>' + LABEL + "</string>\n"
      + "<key>ProgramArguments</key><array>" + [exe, script, config].map((a) => "<string>" + xml(a) + "</string>").join("") + "</array>\n"
      + "<key>EnvironmentVariables</key><dict><key>ELECTRON_RUN_AS_NODE</key><string>1</string></dict>\n"
      + "<key>RunAtLoad</key><true/>\n<key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>\n"
      + "<key>ProcessType</key><string>Background</string>\n<key>LowPriorityIO</key><true/>\n</dict></plist>\n";
    return { file, body };
  }
  if (platform === "win32") {
    const file = path.win32.join(appData, "Microsoft", "Windows", "Start Menu", "Programs", "Startup", WIN_NAME);
    const body = 'Set sh = CreateObject("WScript.Shell")\r\nsh.Environment("Process")("ELECTRON_RUN_AS_NODE") = "1"\r\n'
      + 'sh.Run "' + [exe, script, config].map(vbq).join(" ") + '", 0, False\r\n';
    return { file, body };
  }
  const file = path.posix.join(home, ".config", "autostart", "gofarther-launcher.desktop");
  const body = "[Desktop Entry]\nType=Application\nName=Go Farther helper\nNoDisplay=true\nX-GNOME-Autostart-enabled=true\n"
    + "Exec=env ELECTRON_RUN_AS_NODE=1 " + [exe, script, config].map(shq).join(" ") + "\n";
  return { file, body };
}

function makeLauncherSetup({ server, userData, exe = process.execPath, script, platform = process.platform, home = os.homedir(), appData = process.env.APPDATA || "", computer = "", local, appArgs = ["--hidden"], fsx = fs, spawnFn = spawn, execFn = execFile, fetchFn = fetch, getuid = () => (process.getuid ? process.getuid() : 0) }) {
  const config = path.join(userData, "launcher.json");
  const pidFile = path.join(userData, "launcher.pid");
  const reg = () => registration({ platform, home, appData, exe, script, config });
  const quiet = (f) => { try { return f(); } catch { return undefined; } };

  function isOn() { return quiet(() => fsx.existsSync(config) && fsx.existsSync(reg().file)) || false; }
  function stopRunning() {
    const pid = Number(quiet(() => String(fsx.readFileSync(pidFile, "utf8")).trim()));
    if (pid > 0) quiet(() => process.kill(pid));
    quiet(() => fsx.unlinkSync(pidFile));
  }
  function startNow() {
    // (Mac: launchd starts it; booted out first so turning it on twice is fine.)
    if (platform === "darwin") { execFn("launchctl", ["bootout", "gui/" + getuid() + "/" + LABEL], () => execFn("launchctl", ["bootstrap", "gui/" + getuid(), reg().file], () => {})); return; }
    const p = quiet(() => spawnFn(exe, [script, config], { detached: true, stdio: "ignore", windowsHide: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" } }));
    if (p) { quiet(() => p.on("error", () => {})); quiet(() => p.unref()); }
  }
  /** Files gone and the helper stopped (no server call: used on quit and on a failed turn-on). */
  function removeLocal() {
    if (platform === "darwin") quiet(() => execFn("launchctl", ["bootout", "gui/" + getuid() + "/" + LABEL], () => {}));
    stopRunning();
    quiet(() => fsx.unlinkSync(reg().file));
    quiet(() => fsx.unlinkSync(config));
  }
  async function keyCall(on, token, proof) {
    const cred = local && typeof local.credential === "function" ? local.credential() : "";
    if (!cred || !token) return { ok: false, error: "Sign in to the desktop app first." };
    try {
      const r = await fetchFn(server + "/api/coder/remote/launcher-key", { method: "POST", headers: { authorization: "Bearer " + token, "x-coder-proof": String(proof || ""), "x-coder-desktop": cred, "content-type": "application/json" }, body: JSON.stringify({ on, computer }) });
      const j = await r.json().catch(() => ({}));
      return r.ok ? { ok: true, ...j } : { ok: false, error: j.error || "Coder's server said no." };
    } catch { return { ok: false, error: "Can't reach Coder's server." }; }
  }
  /** Turn on: secret from the server, settings file (0600), registration, start. The page never sees the secret. */
  async function enable({ token, proof } = {}) {
    const r = await keyCall(true, token, proof);
    if (!r.ok || typeof r.credential !== "string") return { ok: false, on: false, error: r.error || "Couldn't turn it on." };
    try {
      fsx.mkdirSync(userData, { recursive: true });
      fsx.writeFileSync(config, JSON.stringify({ server, installId: r.credential.split(".")[1], credential: r.credential, exe, args: appArgs }), { mode: 0o600 });
      quiet(() => fsx.chmodSync(config, 0o600));
      const { file, body } = reg();
      fsx.mkdirSync(path.dirname(file), { recursive: true });
      fsx.writeFileSync(file, body);
    } catch {
      removeLocal();
      return { ok: false, on: false, error: "Couldn't set up the helper on this computer." };
    }
    stopRunning();
    startNow();
    return { ok: true, on: true };
  }
  /** Turn off: the secret stops working on the server first (when signed in), then everything local goes. */
  async function disable({ token, proof } = {}) {
    const r = token ? await keyCall(false, token, proof) : { ok: false };
    removeLocal();
    return { ok: true, on: false, serverOff: !!r.ok };
  }
  return { enable, disable, removeLocal, isOn, config, registration: reg };
}

module.exports = { makeLauncherSetup, registration, LABEL, WIN_NAME };
