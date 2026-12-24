// REMOTE CONTROL, PHASE 1 (owner, 2026-12-10): a local chat can be watched and driven from the phone app.
//
// The chat keeps running on this computer; the phone is only a window into it. Nothing here listens on the network: this
// main process calls Coder's Worker (POST /api/coder/remote/sync), outbound only, every few seconds while a chat is
// connected. Each call publishes the connected chats that changed (the page builds them), is the heartbeat, and brings back
// the phone's commands, which the page then applies through the runner's own routes (/turn, /queue, /stop, /answer, /mode).
// It is signed with this install's desktop credential, which stays in this process (local.js), and the person's sign-in.
//
// Kept on this computer (remote.json in the app's data folder, nothing secret): which chats are connected, each with the
// remote id it keeps for good (reopening a chat reattaches, no duplicates), and the Remote Control settings.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const CHAT_ID = /^[a-z0-9][a-z0-9-]{2,40}$/;
const PROTOCOL = 1;
// (PARKED, 2026-12-24: the page hides Remote Control and sends no chat (coder.js REMOTE_SHOWN), so a chat connected before then
// neither keeps the app running when its window is closed nor shows in the tray's menu. Its record stays. Tests set the word.)
const PARKED = process.env.GOFARTHER_REMOTE_SHOWN !== "1";
const DEFAULTS = Object.freeze({ never: false, keepRunning: false, openAtLogin: false, explained: false, launcherRevoke: false });

/** Why a sync failed, in the page's words ('' = it worked). */
function reasonOf(status, body) {
  if (status === 200) return "";
  const code = body && body.code;
  if (code === "off") return "off";
  if (status === 426 || code === "update") return "update";
  if (status === 401) return "signedout";
  if (status === 403) return "signedout";
  return "offline";
}

/** CLOSING THE WINDOW: hidden to the tray / menu bar only with "Keep running when window is closed" on and a chat connected. */
function hideOnClose({ keepRunning, connected, quitting }) {
  return !quitting && keepRunning === true && Number(connected) > 0;
}
/** Electron's setLoginItemSettings for "Open at login" (it starts hidden). */
function loginItem(on, platform = process.platform) {
  return platform === "darwin" ? { openAtLogin: !!on, openAsHidden: !!on } : { openAtLogin: !!on, args: on ? ["--hidden"] : [] };
}
/** Whether this run of the app was started hidden (by Open at login). */
function startedHidden(argv = process.argv, loginSettings = null) {
  return (Array.isArray(argv) && argv.includes("--hidden")) || !!(loginSettings && loginSettings.wasOpenedAsHidden);
}
/** The mode a remote chat starts in: while the app runs hidden, always Manual. */
function startMode(hidden, mode) {
  return hidden ? "default" : ["default", "plan", "auto"].includes(mode) ? mode : "default";
}

function makeRemote({ server, file, local, computer = "", version = "", fetchFn = fetch, now = () => Date.now(), hidden = () => false }) {
  let saved = null;
  const read = () => {
    if (saved) return saved;
    let v = {};
    try { v = JSON.parse(fs.readFileSync(file, "utf8")) || {}; } catch { v = {}; }
    saved = { chats: v.chats && typeof v.chats === "object" ? v.chats : {}, settings: { ...DEFAULTS, ...(v.settings || {}) } };
    return saved;
  };
  const write = () => { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(saved)); } catch { /* this run only */ } };
  let lastReason = "";
  let stale = new Set();

  function list() {
    const s = read();
    return Object.entries(s.chats).filter(([, c]) => c && c.on).map(([chat, c]) => ({ chat, remoteId: c.remoteId, name: c.name || "" }));
  }
  function connect({ chat, name }) {
    chat = String(chat || "");
    if (!CHAT_ID.test(chat)) throw new Error("bad chat");
    // (A PRIVATE CHAT, 2026-12-19, local.js: never shown on the phone, so nothing of it is sent to Coder's server to sync.)
    if (/^priv-[a-z0-9]{16}$/.test(chat)) return { ok: false, reason: "private" };
    const s = read();
    if (s.settings.never) return { ok: false, reason: "never" };
    const was = s.chats[chat] || {};
    // (The same remote id forever: a chat turned off and on again, or reopened after a restart, reattaches.)
    s.chats[chat] = { remoteId: was.remoteId || crypto.randomBytes(9).toString("hex"), name: String(name || was.name || "").slice(0, 80), on: true };
    write();
    return { ok: true, remoteId: s.chats[chat].remoteId };
  }
  function disconnect({ chat }) {
    const s = read();
    const c = s.chats[String(chat || "")];
    if (c) { c.on = false; write(); }
    return { ok: true };
  }
  function settings() { return { ...read().settings }; }
  function setSettings(o) {
    const s = read();
    for (const k of Object.keys(DEFAULTS)) if (o && typeof o[k] === "boolean") s.settings[k] = o[k];
    // ("Never allow" turns every connected chat off at once.)
    if (s.settings.never) for (const c of Object.values(s.chats)) if (c) c.on = false;
    write();
    return { ...s.settings };
  }

  /**
   * ONE CALL: the chats that changed (`chats`), the ones disconnected or archived here (`gone`), the commands done (`done`)
   * and, on quit or sign-out, `bye`. -> `{ ok, commands, poll }` or `{ ok: false, reason }`.
   */
  let lastAuth = null;
  async function sync({ token, proof, chats, gone, done, bye, app, gh, ghDone } = {}) {
    // ("Never allow Remote Control" keeps chats off the phone; GitHub's commands for the account still come, 2026-12-10.)
    const never = read().settings.never;
    if (never && !(app === true && (gh === true || (Array.isArray(ghDone) && ghDone.length)))) return { ok: false, reason: "never", commands: [] };
    if (token && !bye) lastAuth = { token, proof }; // (memory only: for the quit's `bye`, below)
    const cred = local && typeof local.credential === "function" ? local.credential() : "";
    if (!cred || !token) return { ok: false, reason: (lastReason = "signedout"), commands: [] };
    const on = new Map(list().map((c) => [c.chat, c]));
    const body = {
      protocol: PROTOCOL, computer, version, hidden: !!hidden(),
      chats: (Array.isArray(chats) ? chats : []).filter((c) => c && on.has(c.chat)).map((c) => ({ ...c, remoteId: on.get(c.chat).remoteId })),
      gone: (Array.isArray(gone) ? gone : []).map(String).filter((c) => CHAT_ID.test(c)),
      done: [...new Set([...(Array.isArray(done) ? done : []).map(String), ...stale])].slice(0, 200),
      ...(bye ? { bye: String(bye) } : {}),
      ...(app === true ? { app: true } : {}),
      ...(gh === true ? { gh: true } : {}),
      ...(Array.isArray(ghDone) && ghDone.length ? { ghDone: ghDone.map(String).slice(0, 50) } : {}),
    };
    let r, j = {};
    try {
      r = await fetchFn(server + "/api/coder/remote/sync", { method: "POST", headers: { authorization: "Bearer " + token, "x-coder-proof": String(proof || ""), "x-coder-desktop": cred, "content-type": "application/json" }, body: JSON.stringify(body) });
      j = await r.json().catch(() => ({}));
    } catch { return { ok: false, reason: (lastReason = "offline"), commands: [] }; }
    lastReason = reasonOf(r.status, j);
    if (lastReason) return { ok: false, reason: lastReason, commands: [] };
    // (Only commands for chats connected here; the rest are dropped as done.)
    stale = new Set();
    const all = Array.isArray(j.commands) ? j.commands : [];
    for (const c of all) if (c && !on.has(c.chat) && c.id) stale.add(String(c.id));
    const commands = all.filter((c) => c && on.has(c.chat));
    return { ok: true, commands, gh: Array.isArray(j.gh) ? j.gh : [], poll: Number(j.poll) || 3000, at: now() };
  }
  /** ON QUIT: "closed" at once (the phone then offers to open it), with the sign-in of the last beat; at most `ms` waited. */
  async function bye(ms = 1500) {
    if (!lastAuth) return { ok: false, reason: "none" };
    const a = lastAuth; lastAuth = null;
    let t; const late = new Promise((res) => { t = setTimeout(() => res({ ok: false, reason: "offline" }), ms); });
    try { return await Promise.race([sync({ ...a, bye: "quit" }), late]); } finally { clearTimeout(t); }
  }
  return { list, connect, disconnect, settings, setSettings, sync, bye, connectedCount: () => (PARKED ? 0 : list().length), lastReason: () => lastReason };
}

module.exports = { makeRemote, reasonOf, hideOnClose, loginItem, startedHidden, startMode, PROTOCOL };
