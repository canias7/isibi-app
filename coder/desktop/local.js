// LOCAL MODE, PHASE 2 (2026-11-30; docs/local-mode-plan.md): Coder's agent run on this computer, in a trusted folder.
//
// One runner per open local chat: Coder's own agent code (coder/container, packaged with the app) started as a child
// process with Electron's own Node (ELECTRON_RUN_AS_NODE). It is reached ONLY through the child's IPC channel: nothing on
// this computer listens on the network (owner rule, 2026-11-30). Its AI calls go to Coder's Worker (/api/coder/model) with
// the person's sign-in token and this install's desktop credential, which the main process asked the Worker for and keeps
// in memory only: the page never sees it, and nothing secret is written to disk.
"use strict";

const { spawn: nodeSpawn, spawnSync, execFile } = require("node:child_process");
const crypto = require("node:crypto");
const { writeWhole } = require("./keep-file.js");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { parseVars } = require("./envs");
const { chooseGit, runnerEnv } = require("./git-path");
const { toolsEnv } = require("./tool-path");

const CHAT_ID = /^[a-z0-9][a-z0-9-]{2,40}$/;
// PRIVATE CHATS (2026-12-19; coder/container/coder-private.mjs, the same pattern and folder name): kept in memory only. Their
// runner keeps a turn's working files in `<tmp>/coder-private-<chat>`, deleted when the chat is stopped, when its runner ends,
// and when the app starts; nothing of theirs is remembered here (no environment or worktree note, no list of sent files), and
// the other chats' tools can't list, read, message, rename or stop one.
const PRIVATE_CHAT = /^priv-[a-z0-9]{16}$/;
const isPrivate = (chat) => PRIVATE_CHAT.test(String(chat || ""));
const privateDirs = (chat, tmp = os.tmpdir(), platform = process.platform) => (isPrivate(chat) ? [path.join(tmp, "coder-private-" + chat), ...(platform !== "win32" ? ["/tmp/coder-scratch/" + chat] : [])] : []);
/** A private chat's temporary folders, deleted. `rm`: fs.rmSync (tests pass their own). */
function dropPrivate(chat, { tmp = os.tmpdir(), platform = process.platform, rm = fs.rmSync } = {}) {
  let n = 0;
  for (const d of privateDirs(chat, tmp, platform)) { try { rm(d, { recursive: true, force: true, maxRetries: 3 }); n++; } catch { /* the next start tries again */ } }
  return n;
}
/** Every private chat's folders left from before (the app quit or crashed with one open), except the chats in `keep`. */
function sweepPrivate({ keep = [], tmp = os.tmpdir(), platform = process.platform, rm = fs.rmSync, list = (d) => fs.readdirSync(d) } = {}) {
  const left = new Set();
  try { for (const n of list(tmp)) { const m = /^coder-private-(priv-[a-z0-9]{16})$/.exec(n); if (m) left.add(m[1]); } } catch { /* none */ }
  if (platform !== "win32") { try { for (const n of list("/tmp/coder-scratch")) if (isPrivate(n)) left.add(n); } catch { /* none */ } }
  let n = 0;
  for (const chat of left) if (!keep.includes(chat)) n += dropPrivate(chat, { tmp, platform, rm });
  return n;
}
const CALL_MS = 60_000;
// (How long a runner may take to say it is ready: generous, as its start may make a worktree of a large repository. 2026-12-13.)
const START_MS = 120_000;
// (With the chat's background list, an output, Stop on one and a workflow's controls: coder-local.mjs LOCAL_PATHS, 2026-12-03.)
// (And /mcp, the chat's MCP servers: coder-local.mjs, 2026-12-02.)
// (And /files, the folder's files for the @ list, 2026-12-04; the page asks it as /state?files=1, which older builds pass on too.)
// (And /sandbox and /sandbox/test, the sandbox panel's routes, 2026-12-05; older builds are asked /state?sandbox=1, =save or =test.)
const PATHS = new Set(["/turn", "/state", "/stop", "/answer", "/mode", "/permissions", "/queue", "/unqueue", "/rules", "/go", "/bgstate", "/bgout", "/bgstop", "/wfctl", "/bgmove", "/forknow", "/wfsave", "/checkpoints", "/rewind", "/memory", "/mcp", "/files", "/sandbox", "/sandbox/test", "/plan", "/git/changes", "/git/diff"]);

/**
 * This install's id: random, kept in the app's data folder. Not a secret (the credential made from it is never kept).
 * KEPT TWICE (2026-12-22): the page lists only the chats that carry this id, so a damaged file gave the app a new one and every
 * chat of this computer was gone from the list for good. The copy beside it is used, and the file mended, when it can't be read.
 */
function installId(file) {
  if (!file) return crypto.randomBytes(16).toString("hex"); // (no place to keep it: this run only)
  const copy = file + ".copy", idIn = (f) => { try { const v = JSON.parse(fs.readFileSync(f, "utf8")); return v && /^[a-f0-9]{32}$/.test(v.id) ? v.id : ""; } catch { return ""; } };
  const own = idIn(file), id = own || idIn(copy) || crypto.randomBytes(16).toString("hex");
  if (!own) { try { writeWhole(file, JSON.stringify({ id })); } catch { /* this run only */ } }
  if (idIn(copy) !== id) { try { writeWhole(copy, JSON.stringify({ id })); } catch { /* the next start */ } }
  return id;
}

/**
 * Ends a runner and everything it started: its process group on Mac and Linux, its tree on Windows.
 * (2026-12-04: the runner starts each command in a process group of its own, so ending the runner's group left those
 * running, a dev server going on after the app quit. The runner is now ASKED to end first (SIGTERM): it ends every command
 * it started, then itself (coder-local.mjs). Its group is killed `graceMs` later all the same, in case it could not answer.
 * It also ends them when the app goes away without a word: its IPC channel closing tells it.)
 * (WINDOWS, 2026-12-22: it has no SIGTERM, and `taskkill /T` at once ended the runner before it could look for the programs that had
 * left its tree, a server started with nohup or `&` in Git Bash, which then ran on. The runner is asked by closing its channel, the
 * same as when the app goes away, and its tree is ended `graceMs` later only if it is still there.)
 */
const KILL_GRACE_MS = 1500;
function killTree(child, platform = process.platform, run = spawnSync, graceMs = KILL_GRACE_MS) {
  if (!child || !(Number(child.pid) > 1)) return false; // (never kill(-1): it ends every process the user owns)
  const runs = () => child.exitCode == null && child.signalCode == null;
  const hard = () => { try { process.kill(-child.pid, "SIGKILL"); } catch { try { child.kill("SIGKILL"); } catch { /* gone */ } } };
  try {
    if (platform === "win32") {
      const tree = () => { if (runs()) run("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true }); };
      if (child.connected !== true || typeof child.disconnect !== "function") tree();
      else {
        const t = setTimeout(tree, graceMs);
        if (typeof t.unref === "function") t.unref();
        try { child.disconnect(); } catch { clearTimeout(t); tree(); }
      }
    } else {
      process.kill(child.pid, "SIGTERM");
      const t = setTimeout(hard, graceMs);
      if (typeof t.unref === "function") t.unref();
    }
  } catch { hard(); }
  return true;
}
/**
 * WHAT A RUNNER THAT WAS KILLED LEFT RUNNING (2026-12-30): one killed outright (the computer out of memory, or stuck and ended by killTree)
 * could not end its commands, each in a group of its own, so a dev server ran on with nothing left to show or stop it. Each command
 * carries its runner's number (server.mjs pidMarks), and is ended with its group. (Windows ends the whole tree with the runner.)
 */
function endLeftOf(pid, platform = process.platform, run = execFile, kill = (p, s) => process.kill(p, s)) {
  if (platform === "win32" || !(Number(pid) > 1)) return Promise.resolve(0);
  return new Promise((ok) => {
    run("/bin/ps", [platform === "darwin" ? "-axEww" : "axeww", "-o", "pid=,pgid=,command="], { encoding: "latin1", maxBuffer: 128 << 20, timeout: 10_000 }, (err, out) => {
      const groups = new Set(), mark = " GOFARTHER_CODER_PID=" + Number(pid) + " ";
      for (const l of String(out || "").split("\n")) { const m = /^\s*(\d+)\s+(\d+)\s/.exec(l); if (m && Number(m[1]) !== process.pid && Number(m[2]) > 1 && Number(m[2]) !== process.pid && (l + " ").includes(mark)) groups.add(Number(m[2])); }
      let n = 0;
      for (const g of groups) { try { kill(-g, "SIGKILL"); n++; } catch { /* gone */ } }
      ok(n);
    });
  });
}
/** A chat's own scratch folder for temporary files (coder-tools.mjs scratchFrom): none on Windows, which has no /tmp. */
const scratchFor = (chat, platform = process.platform) => (platform !== "win32" && CHAT_ID.test(String(chat || "")) ? "/tmp/coder-scratch/" + chat : "");

// `onWake({ chat })`: a runner says an idle chat has news (a background command or helper ended), so the page starts the turn
// that tells Coder, as Coder's Worker does for a cloud chat (coder-local.mjs localWakeFetch, 2026-12-03).
// `envs` (envs.js, 2026-12-02): the saved local environments; a chat started from one works in its folders with its variables
// and its Worktree default.
// `onSched({ chat, folder, op, args })` (2026-12-15): a chat's list_scheduled_tasks, create_scheduled_task and update_scheduled_task,
// answered by the Schedule page's tasks (scheduled.js fromChat); `folder` is the chat's own.
// `gloopy` (2026-12-24, gloopy-home.js and a little more; main.js): { on(), is(folder), ready(folder), allowed(), allow(dir), guard() }. A chat
// in Gloopy's folder is Gloopy's, said by this process and never by the page.
function makeLocal({ server, script, execPath = process.execPath, folders, envs = null, installFile, computer = "", fetchFn = fetch, spawn = nodeSpawn, platform = process.platform, env = process.env, onWake = null, onBrowser = null, onSched = null, onSent = null, holdScript = null, gloopy = null, exists = fs.existsSync, rgPath = "", startMs = START_MS, gitChoice = () => chooseGit({ platform }), tools = null }) {
  // (The app's own variables, for each runner: named apart from start()'s `env`, the saved environment's id. 2026-12-03.)
  const procEnv = env;
  const runners = new Map();
  // WHY A CHAT'S RUNNER IS GONE (live test 2026-12-03 e: a new chat's first message said only "not running", twice): its start
  // that failed, or its exit with the last thing it printed, so a later call says that instead.
  const gone = new Map();
  // ARCHIVED CHATS (OC2, 2026-12-21): Claude Code's other sessions "skip archived sessions" and it "can't deliver to an archived
  // session". Archiving leaves a chat's runner going, so the page tells this process (archived(), main.js "local:archived";
  // and start() with `archived` for a chat opened from the Archived list): the other chats' tools neither list, read, message,
  // rename nor stop one, as for a private chat.
  const archivedChats = new Set();
  const lastLine = (log) => String(log || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop() || "";
  let credential = "";
  // (The page's newest sign-in, in this process's memory only: for what the app asks Coder's server itself, gloopyVault.)
  let keys = null;
  const install = installId(installFile);

  /** The desktop credential, asked for by this process (no Origin header: a web page could never send this request). */
  async function signin({ token, proof }) {
    if (!token) return { ok: false };
    const r = await fetchFn(server + "/api/coder/desktop/register", { method: "POST", headers: { authorization: "Bearer " + token, "x-coder-proof": String(proof || ""), "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install, computer }) });
    const j = await r.json().catch(() => ({}));
    // (A server in trouble for a moment has not taken it away: emptied then, every open chat's next step was refused. 2026-12-26.)
    if (!((r.status >= 500 || r.status === 429) && credential)) credential = r.ok && typeof j.credential === "string" ? j.credential : "";
    // (The page learns only whether it worked, never the credential.)
    return { ok: !!credential, computerId: install };
  }

  /** Gloopy's Vault, asked by this process (src/gloopy-desktop.mjs handleDesktopVault): the answer goes to the box on the page only. */
  async function gloopyVault(body) {
    if (!keys || !credential) return { error: "sign in to the app again" };
    const r = await fetchFn(server + "/api/coder/desktop/gloopy-vault", { method: "POST", headers: { authorization: "Bearer " + keys.token, "x-coder-proof": keys.proof, "x-coder-desktop": credential, "content-type": "application/json" }, body: JSON.stringify(body || {}) });
    return (await r.json().catch(() => null)) || { error: "Coder's server did not answer" };
  }

  function start({ chat, folder, token, proof, env, worktree, archived }) {
    chat = String(chat || ""); folder = String(folder || "");
    if (!CHAT_ID.test(chat)) throw new Error("bad chat");
    if (typeof archived === "boolean") markArchived(chat, archived);
    // A SAVED ENVIRONMENT (2026-12-02): its first folder is the chat's folder, the others extra folders Coder may use; its
    // variables go to the chat's commands; its Worktree default unless the new-chat row said otherwise. Remembered per chat,
    // so the runner starts the same way after the app restarts.
    const priv = isPrivate(chat);
    const before = envs && !priv ? envs.chat(chat) : null;
    const envId = String(env || (before && before.env) || "");
    let extra = [], vars = {}, wt = typeof worktree === "boolean" ? worktree : before ? before.worktree : false;
    // (ITS NETWORK ACCESS, 2026-12-14: Full, Limited with its sites, or None; the runner enforces it, coder-envnet.mjs.)
    let network = null;
    if (envId && envs) {
      const e = before && typeof envs.rawFor === "function" ? envs.rawFor(chat, envId) : envs.raw(envId);
      if (!e) throw new Error("That environment is gone. Start a new chat.");
      folder = e.folders[0]; extra = e.folders.slice(1);
      // (Kept encrypted and this computer can't open them now: said, never started without them. Their values are never logged.)
      if (e.locked) throw new Error("This environment's variables could not be unlocked on this computer. Edit the environment and enter them again.");
      vars = parseVars(e.vars).vars;
      if (e.network && (e.network.mode === "limited" || e.network.mode === "none")) network = { mode: e.network.mode, sites: e.network.mode === "limited" ? [...(e.network.sites || [])] : [], name: String(e.name || "") };
      if (typeof worktree !== "boolean" && !before) wt = e.worktree === true;
    }
    // (READ ONLY, owner 2026-12-19, Claude Code's --restricted: a folder answered "Read only" in "Trust this folder?" starts
    // its chat with readOnly, decided HERE from the folder list, never by the page. Not in a saved environment, and no
    // worktree: making one would write to the folder's git.)
    const readOnly = !envId && !folders.isTrusted(folder) && typeof folders.isReadOnly === "function" && folders.isReadOnly(folder);
    if (readOnly) wt = false;
    // (A CHAT WITH GLOOPY, 2026-12-24: in its own folder, no worktree. Turned off, a chat there does not run as one of Coder's.)
    const gl = !!gloopy && gloopy.is(folder) === true;
    if (gl) { if (gloopy.on() !== true) throw new Error(require("./gloopy-home.js").ENDED); wt = false;
      // (Its folder may have been moved or deleted since: where it is now, made again when it is gone. Nowhere to make it: said.)
      const at = gloopy.ready(folder);
      if (at === "") throw new Error("Mate's folder could not be made on this computer. Check that Documents can be written to, then send your message again.");
      if (typeof at === "string") folder = at;
      if (runners.has(chat) && runners.get(chat).folder !== folder) stop({ chat });
    }
    if (!readOnly && !folders.isTrusted(folder)) throw new Error("Only a trusted folder can be used.");
    for (const x of extra) if (!folders.isTrusted(x)) throw new Error("Only a trusted folder can be used.");
    if (!credential) throw new Error("Sign in to the desktop app first.");
    if (token) keys = { token: String(token), proof: String(proof || "") };
    // (A runner already starting: this start waits for it too, so nothing is sent before it is up. 2026-12-03 e.)
    // (One started read only for a folder trusted since: ended, and started again with everything. 2026-12-19.)
    if (runners.has(chat) && runners.get(chat).readOnly && !readOnly) stop({ chat });
    if (runners.has(chat)) return runners.get(chat).ready.then((m) => ({ ok: true, again: true, folder: m.folder, shell: m.shell, ...(runners.get(chat) && runners.get(chat).readOnly ? { readOnly: true } : {}) }));
    gone.delete(chat);
    // (The script this runner is started from: its downloaded version is kept while it runs, agent-ota.js hold. 2026-12-04.)
    const file = typeof script === "function" ? script() : script;
    let release = null;
    try { release = typeof holdScript === "function" ? holdScript(file) : null; } catch { release = null; }
    const letGo = () => { const f = release; release = null; if (typeof f === "function") { try { f(); } catch { /* kept until the app restarts */ } } };
    let gitNow = { kind: "", path: "", dir: "" };
    try { gitNow = (typeof gitChoice === "function" && gitChoice()) || gitNow; } catch { /* PATH as it is */ }
    // (WHICH GIT, 2026-12-14, git-path.js, looked at again for each start: only when the app's own copy of git is the one
    // chosen (Windows with no git of the person's own) does its cmd folder go first on the runner's PATH, so the agent's
    // own git commands find it, and CODER_GIT_BUNDLED tells the runner; a person's own git leaves PATH as it is.)
    // (THE APP'S OWN npm AND uv, 2026-12-14, tool-path.js: their folders told to the runner, which puts them only on a computer
    // connector's PATH, and only when the person has no npx / uvx of their own: coder/container/local-tools.mjs.)
    // (WINDOWS, 2026-12-24: on its own there too. Windows ends a program's children with it, so when the app was ended at once (a
    // crash, the Task Manager) its runner went before it could end the chats' commands, and those ran on. Now it lives long enough to
    // see its channel close, and ends them. It opens no window either way: it is the app's own program.)
    const child = spawn(execPath, [file], {
      cwd: folder,
      // Its own process group (Mac, Linux), so Stop ends every command it started too.
      // (On Windows too, 2026-12-24: above.)
      detached: true,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe", "ipc"],
      env: runnerEnv({ ...procEnv, ELECTRON_RUN_AS_NODE: "1", CODER_LOCAL_RUNNER: "1", ...(scratchFor(chat, platform) ? { CODER_SCRATCH: scratchFor(chat, platform) } : {}), ...(rgPath ? { CODER_RIPGREP_PATH: String(rgPath) } : {}), ...(gitNow.kind === "bundled" ? { CODER_GIT_BUNDLED: "1" } : {}), ...toolsEnv(typeof tools === "function" ? tools() : tools) }, gitNow),
    });
    const r = { child, waiting: new Map(), n: 0, ready: null, log: "", script: file, letGo, folder, readOnly, gloopy: gl };
    // (Its helpers' browser tabs go with it: nobody is
    // left to use them, browser-pane.js endHelpers. Once, when it is stopped or ends: one that ended late, after the chat was started
    // again, closed the new one's tabs. 2026-12-26.)
    r.putAway = () => {
      if (r.away) return; r.away = true;
      if (typeof onBrowser === "function") Promise.resolve().then(() => onBrowser({ chat, folder, op: "endHelpers", args: {}, lane: 0 })).catch(() => {});
    };
    r.ready = new Promise((ok, no) => { r.ok = ok; r.no = no; });
    r.ready.catch(() => {}); // (Its failure is told to whoever waits on it: start, or a call.)
    // A RUNNER THAT NEVER SAYS IT IS READY (2026-12-13, the audit: nothing limited its start, so the chat's first message and
    // every later call waited for ever): after START_MS it is ended and forgotten, and whoever waits is told why in plain
    // words; the next message starts a fresh one.
    r.startTimer = setTimeout(() => {
      const why = "Coder took too long to start on this computer. Send your message again.";
      gone.set(chat, why); if (runners.get(chat) === r) runners.delete(chat); r.no(new Error(why)); killTree(child, platform); letGo();
    }, startMs);
    if (typeof r.startTimer.unref === "function") r.startTimer.unref();
    const started = () => { clearTimeout(r.startTimer); };
    child.stdout && child.stdout.on("data", (d) => { r.log = (r.log + d).slice(-4000); });
    child.stderr && child.stderr.on("data", (d) => { r.log = (r.log + d).slice(-4000); });
    child.on("message", (m) => {
      if (!m || typeof m !== "object") return;
      // (One that was stopped may take a moment to end: nothing of the app's is done for it any more. After a switch of place the
      //  browser, the tasks and the sent files here are another place's. 2026-12-25.)
      if (runners.get(chat) !== r && ["browser", "peer", "sent", "gloopyAllow", "wake"].includes(m.type)) return;
      // (A runner whose code can't limit the network (an older copy) never runs a Limited or None chat: said, and ended.)
      if (m.type === "ready" && network && m.net !== network.mode) { started(); const why = "This copy of Coder can't limit network access, which this chat's environment asks for. Restart the app to update it, then send your message again."; gone.set(chat, why); if (runners.get(chat) === r) runners.delete(chat); r.no(new Error(why)); killTree(child, platform); }
      // (A runner whose code can't keep a chat read only (an older copy) never runs one: said, and ended. 2026-12-19.)
      else if (m.type === "ready" && readOnly && m.readOnly !== true) { started(); const why = "This copy of Coder can't keep a chat read only. Restart the app to update it, then send your message again."; gone.set(chat, why); if (runners.get(chat) === r) runners.delete(chat); r.no(new Error(why)); killTree(child, platform); }
      // (A runner whose code doesn't know Gloopy's checks here (an older copy) never runs a chat of its. 2026-12-24.)
      else if (m.type === "ready" && gl && m.gloopy !== true) { started(); const why = "This copy of the app can't run Mate on this computer yet. Restart the app to update it, then send your message again."; gone.set(chat, why); if (runners.get(chat) === r) runners.delete(chat); r.no(new Error(why)); killTree(child, platform); }
      // ("Always allow this folder", answered on one of Gloopy's cards: kept by this app, for its next messages too.)
      else if (m.type === "gloopyAllow" && gl) { Promise.resolve().then(() => gloopy.allow(String(m.dir || ""))).catch(() => false); }
      else if (m.type === "ready") { started(); if (envs && m.worktree) envs.noteWorktree(chat, m.worktree); r.ok(m); }
      // (ITS SESSIONEND HOOKS' TIME, 2026-12-22: with some set, it is given that much longer to end. A minute at most, as in Claude Code.)
      else if (m.type === "endMs") r.endMs = Math.min(60_000, Math.max(0, Number(m.ms) || 0));
      // (A start that failed ends its runner and is forgotten, so the next message starts a fresh one. 2026-12-03 e.)
      else if (m.type === "error") { started(); gone.set(chat, String(m.error || "Coder could not start on this computer.")); if (runners.get(chat) === r) runners.delete(chat); r.no(new Error(m.error)); killTree(child, platform); }
      // (Coder's browser steps for this chat, answered by the Browser pane of its folder: browser-pane.js. 2026-12-03.)
      else if (m.type === "browser" && Number.isInteger(m.id)) {
        const answer = (x) => { try { child.send({ type: "browserReply", id: m.id, ...x }); } catch { /* gone */ } };
        if (typeof onBrowser !== "function") answer({ ok: false, error: "there is no Browser pane" });
        else Promise.resolve().then(() => onBrowser({ chat, folder, op: String(m.op || ""), args: m.args && typeof m.args === "object" ? m.args : {}, lane: Number(m.lane) || 0, ...(typeof m.helper === "string" && m.helper ? { helper: m.helper.slice(0, 80) } : {}) })).then((value) => answer({ ok: true, value }), (e) => answer({ ok: false, error: String((e && e.message) || e).slice(0, 2000) }));
      }
      // (THE OWNER'S OTHER CHATS, 2026-12-11: this chat lists them or messages one; passed on here, never through the network.)
      else if (m.type === "peer" && Number.isInteger(m.id)) { Promise.resolve().then(() => peer(chat, String(m.op || ""), m.args && typeof m.args === "object" ? m.args : {})).then((value) => { try { child.send({ type: "peerReply", id: m.id, value }); } catch { /* gone */ } }, () => { try { child.send({ type: "peerReply", id: m.id, value: null }); } catch { /* gone */ } }); }
      // (A FILE SEND_USER_FILE SENT, 2026-12-17: its paths, kept for this chat only (sent-files.js); never another chat's.)
      else if (m.type === "sent" && typeof onSent === "function" && !priv) { try { onSent({ chat, paths: Array.isArray(m.paths) ? m.paths.filter((x) => typeof x === "string").slice(0, 50) : [] }); } catch { /* the page shows the names */ } }
      else if (m.type === "wake" && m.chat === chat && typeof onWake === "function") { try { onWake({ chat }); } catch { /* the page looks again itself */ } }
      else if (m.type === "reply" && r.waiting.has(m.id)) { const w = r.waiting.get(m.id); r.waiting.delete(m.id); w({ status: m.status, body: m.body }); }
    });
    child.on("exit", (code, signal) => {
      started();
      const why = "Coder stopped on this computer" + (code != null ? " (exit " + code + ")" : signal ? " (" + signal + ")" : "") + (lastLine(r.log) ? ": " + lastLine(r.log).slice(0, 300) : ".");
      if (!gone.has(chat) || runners.get(chat) === r) gone.set(chat, why);
      if (runners.get(chat) === r) runners.delete(chat);
      letGo();
      // (A private chat's temporary folders go with its runner.)
      if (priv && !runners.has(chat)) dropPrivate(chat, { platform });
      if (!runners.has(chat)) r.putAway();
      if (signal === "SIGKILL") endLeftOf(child.pid, platform).catch(() => {});
      r.no(new Error(why)); for (const w of r.waiting.values()) w({ status: 503, body: { error: why } }); r.waiting.clear(); });
    // (It could not be started at all, e.g. the app's own program missing: said, not thrown in this process.)
    child.on("error", (e) => { started(); const why = "Coder could not start on this computer: " + String((e && e.message) || e).slice(0, 300); gone.set(chat, why); if (runners.get(chat) === r) runners.delete(chat); letGo(); r.no(new Error(why)); });
    runners.set(chat, r);
    if (envs && !before && !priv) { envs.remember(chat, { env: envId, worktree: wt }); envs.used(folder); }
    // (A GITHUB CHAT'S OWN WORKTREE, 2026-12-11, folders.js clone: noted for the chat, so it is removed about 30 days after the
    // chat is archived or last opened, or when the chat is removed; its branch is the chat's coder/<chat>.)
    const own = envs && !priv && typeof folders.worktreeInfo === "function" ? folders.worktreeInfo(folder) : null;
    if (own && typeof envs.noteWorktree === "function" && !(typeof envs.worktreeOf === "function" && envs.worktreeOf(chat))) envs.noteWorktree(chat, { path: own.path, root: own.root, branch: "coder/" + (chat.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 12)) });
    if (envs && !priv) envs.opened(chat);
    // (Settings > Worktree location and Branch prefix, for a new worktree.)
    const wset = envs ? envs.settings() : { worktreeLocation: "", branchPrefix: "" };
    child.send({ type: "init", folder, extra, vars, ...(network ? { network } : {}), ...(readOnly ? { readOnly: true } : {}), ...(gl ? { gloopy: { dirs: gloopy.allowed(), guard: gloopy.guard() } } : {}), worktree: wt, worktreeLocation: wset.worktreeLocation, branchPrefix: wset.branchPrefix, model: { url: server + "/api/coder/model", token, proof, desktop: credential, chat } });
    return r.ready.then((m) => ({ ok: true, folder: m.folder, shell: m.shell, worktree: m.worktree || null, ...(readOnly ? { readOnly: true } : {}) }));
  }

  // WHETHER EACH CHAT IS WORKING (2026-12-22, the question before quitting; main.js quit-ask): a turn, a background command, a helper
  // or a workflow, never only waiting for the person. Its runner is asked (server.mjs workingOf); one that doesn't answer in `ms` is
  // taken as its last answers to the page said (`r.busy`), so a stuck runner or page never holds up the quit.
  const rowsOn = (b) => Array.isArray(b) && b.some((x) => x && !x.ended);
  function sawBusy(r, p, x) {
    const b = x && x.body, at = String(p).split("?")[0];
    if (!b || typeof b !== "object") return;
    if (at === "/bgstate" && typeof b.working === "boolean") r.busy = b.working;
    else if ((at === "/state" || at === "/bgstate") && typeof b.running === "boolean") r.busy = (b.running && !b.result && !b.answered && !b.asking) || rowsOn(b.background);
  }
  // (`waiting`: one stopped at a question to the person counts too, for the switch between Personal and a team, which ends it. 2026-12-25.)
  async function working(ms = 1000, { waiting = false } = {}) {
    const all = await Promise.all([...runners].map(async ([chat, r]) => {
      let t; const late = new Promise((ok) => { t = setTimeout(() => ok(null), ms); });
      const b = await Promise.race([peerCall(chat, "GET", "/bgstate?project=" + encodeURIComponent(chat), undefined, ms), late]); clearTimeout(t);
      if (b) sawBusy(r, "/bgstate", { status: 200, body: b });
      const asks = waiting && !!b && (b.running === true || (Array.isArray(b.late) && b.late.length > 0));
      return runners.get(chat) === r && (r.busy === true || asks) ? chat : "";
    }));
    return all.filter(Boolean);
  }

  async function call({ chat, method, path: p, body, token, proof }) {
    const r = runners.get(String(chat || ""));
    if (!r) return { status: 404, body: { error: gone.get(String(chat || "")) || "not running", notRunning: true } };
    const was = r.busy, turn = String(p) === "/turn" && method === "POST";
    if (turn) r.busy = true;
    const got = await callOn(r, { chat, method, path: p, body, token, proof });
    if (turn && (got.status !== 200 || (got.body && got.body.ok === false))) r.busy = was;
    sawBusy(r, p, got);
    return got;
  }
  async function callOn(r, { chat, method, path: p, body, token, proof }) {
    if (!PATHS.has(String(p || "").split("?")[0])) return { status: 403, body: { error: "not allowed" } };
    // ITS CODE'S FOLDER IS GONE (2026-12-04: a version removed under a running chat left it without its file tools, which
    // each start a small program from that folder): before a new turn, such a runner is ended and the page is told it is
    // not running, so the page starts it again, on the current version, and sends the turn again (it holds the conversation).
    if (String(p).split("?")[0] === "/turn" && method === "POST" && typeof r.script === "string" && !exists(r.script)) {
      runners.delete(String(chat)); gone.delete(String(chat)); killTree(r.child, platform); r.letGo(); r.putAway();
      return { status: 404, body: { error: "not running", notRunning: true, updated: true } };
    }
    try { await r.ready; } catch (e) { return { status: 503, body: { error: String((e && e.message) || e), notRunning: true } }; }
    // A RUNNER THAT ENDED AFTER IT WAS READY (2026-12-18): a send to it fails, or is dropped, so the call is told at once that
    // it is not running (503), instead of waiting CALL_MS for an answer that never comes.
    const ended = () => ({ status: 503, body: { error: gone.get(String(chat || "")) || "Coder stopped on this computer.", notRunning: true } });
    const open = () => runners.get(String(chat || "")) === r && r.child.connected !== false;
    if (!open()) return ended();
    if (token) keys = { token: String(token), proof: String(proof || "") };
    if (token) { try { r.child.send({ type: "token", model: { url: server + "/api/coder/model", token, proof, desktop: credential, chat } }); } catch { return ended(); } }
    // (THE FOLDERS TRUSTED ON THIS COMPUTER, 2026-12-22, from the app's own list, never the page's: a folder the project's
    // .coder/settings.local.json lists gives its skills only when it is one of them. coder/container/coder-listed-dirs.mjs.)
    if (/^\/(turn$|state\?.*\bskills=1)/.test(String(p)) && typeof folders.recent === "function") { try { r.child.send({ type: "trustedDirs", dirs: typeof folders.trusted === "function" ? folders.trusted() : folders.recent().filter((x) => x.trusted).map((x) => x.path) }); } catch { return ended(); } }
    if (r.gloopy && String(p) === "/turn") { try { r.child.send({ type: "gloopyDirs", dirs: gloopy.allowed() }); } catch { return ended(); } }
    const id = ++r.n;
    return new Promise((ok) => {
      const t = setTimeout(() => { r.waiting.delete(id); ok({ status: 504, body: { error: "no answer" } }); }, CALL_MS);
      r.waiting.set(id, (x) => { clearTimeout(t); ok(x); });
      let sent = true;
      try { r.child.send({ type: "call", id, method: method === "POST" ? "POST" : "GET", path: String(p), body: body === undefined ? null : body }); } catch { sent = false; }
      if ((!sent || !open()) && r.waiting.has(id)) { clearTimeout(t); r.waiting.delete(id); ok(ended()); }
    });
  }

  /**
   * ONE CHAT'S RUNNER ASKED BY THE APP ITSELF (for another chat's message: /peerinfo, /peerin), not by the page, so not
   * limited to PATHS; 15 seconds at most.
   */
  async function peerCall(chat, method, p, body, ms = 15_000) {
    const r = runners.get(String(chat || ""));
    if (!r) return null;
    try { await r.ready; } catch { return null; }
    const id = ++r.n;
    return new Promise((ok) => {
      const t = setTimeout(() => { r.waiting.delete(id); ok(null); }, ms);
      r.waiting.set(id, (x) => { clearTimeout(t); ok(x && x.status === 200 ? x.body : null); });
      try { r.child.send({ type: "call", id, method, path: p, body: body === undefined ? null : body }); } catch { clearTimeout(t); r.waiting.delete(id); ok(null); return; }
      if (r.child.connected === false && r.waiting.has(id)) { clearTimeout(t); r.waiting.delete(id); ok(null); }
    });
  }
  /** A chat archived (`yes`) or not any more, as the page says: archivedChats. */
  function markArchived(chat, yes) { chat = String(chat || ""); if (!CHAT_ID.test(chat)) return false; if (yes) archivedChats.add(chat); else archivedChats.delete(chat); return true; }
  /** Whether the other chats' tools may reach `chat`: not a private chat, not an archived one. */
  const reachable = (chat) => !isPrivate(chat) && !archivedChats.has(chat);
  /** `from` lists the other open chats ("list") or hands one a message ("deliver", { to, text, notify, kind, fromName }). */
  async function peer(from, op, args) {
    if (op === "list") {
      const rows = await Promise.all([...runners.keys()].filter((c) => c !== from && reachable(c)).map((c) => peerCall(c, "GET", "/peerinfo?project=" + encodeURIComponent(c))));
      // (A name of up to 120 characters, emoji too, whole: 240 UTF-16 units. OC3 and OC7, 2026-12-21.)
      return rows.filter((x) => x && x.ok && CHAT_ID.test(String(x.chat || "")) && reachable(String(x.chat))).map((x) => ({ chat: x.chat, name: String(x.name || "").slice(0, 240), busy: x.busy === true, where: String(x.where || "").slice(0, 120) }));
    }
    if (op === "deliver") {
      const to = String(args.to || "");
      if (!CHAT_ID.test(to) || to === from || !runners.has(to) || !reachable(to)) return { ok: false, status: "refused", why: "Not delivered: that chat is not open on this computer." };
      const got = await peerCall(to, "POST", "/peerin", { project: to, from, text: typeof args.text === "string" ? args.text : "", notify: args.notify === true, kind: args.kind === "notice" ? "notice" : "message", fromName: String(args.fromName || "").slice(0, 240) });
      return got || { ok: false, status: "refused", why: "Not delivered: that chat did not answer." };
    }
    // (THE SCHEDULE PAGE'S TASKS, 2026-12-15: list, create or update one, from this chat; never another chat's business.)
    if (op === "sched") {
      const r = runners.get(String(from || ""));
      if (!r || typeof onSched !== "function") return { error: "The Schedule page's tasks can't be reached from this chat." };
      try { return (await onSched({ chat: from, folder: r.folder, op: String(args.op || ""), args: args.args && typeof args.args === "object" ? args.args : {} })) || { error: "The desktop app did not answer." }; } catch (e) { return { error: String((e && e.message) || e).slice(0, 300) }; }
    }
    // (READ, RENAME OR STOP ANOTHER OPEN CHAT, 2026-12-14: read_chat, rename_peer_chat, stop_chat. Read wakes nothing there.)
    if (op === "read" || op === "rename" || op === "stop") {
      const to = String(args.to || "");
      if (!CHAT_ID.test(to) || to === from || !runners.has(to) || !reachable(to)) return { ok: false, status: "refused", why: "Not done: that chat is not open on this computer." };
      const got = op === "read" ? await peerCall(to, "GET", "/peerread?project=" + encodeURIComponent(to))
        : await peerCall(to, "POST", op === "rename" ? "/peerrename" : "/peerstop", { project: to, from, title: String(args.title || "").slice(0, 200), fromName: String(args.fromName || "").slice(0, 240) });
      return got || { ok: false, status: "refused", why: "Not done: that chat did not answer." };
    }
    return null;
  }

  function stop({ chat }) {
    const r = runners.get(String(chat || ""));
    // (A private chat's temporary folders: deleted now, and again once its runner has had the time to end.)
    const drop = () => { if (isPrivate(chat) && !runners.has(String(chat))) dropPrivate(String(chat), { platform }); };
    if (!r) { drop(); return { ok: true, stopped: false }; }
    runners.delete(String(chat)); gone.delete(String(chat));
    clearTimeout(r.startTimer); killTree(r.child, platform, spawnSync, KILL_GRACE_MS + (r.endMs || 0)); r.letGo(); r.putAway();
    if (isPrivate(chat)) { gone.delete(String(chat)); drop(); const t = setTimeout(drop, KILL_GRACE_MS + (r.endMs || 0) + 500); if (typeof t.unref === "function") t.unref(); }
    return { ok: true, stopped: true };
  }
  /** When these have ended, or after their time to end (`KILL_GRACE_MS`, their SessionEnd hooks' time `more`, and a second). */
  const endedAll = (list, more = 0) => {
    const left = list.filter((c) => c && c.exitCode == null && c.signalCode == null && typeof c.once === "function");
    if (!left.length) return Promise.resolve();
    let t; const late = new Promise((ok) => { t = setTimeout(ok, KILL_GRACE_MS + more + 1000); });
    return Promise.race([Promise.all(left.map((c) => new Promise((ok) => c.once("exit", ok)))), late]).then(() => { clearTimeout(t); });
  };
  // (For the page, which removes the chat's worktree next: on Windows a folder can't go while the runner still runs in it.)
  const stopAndWait = async ({ chat }) => { const r = runners.get(String(chat || "")), said = stop({ chat }); if (r && platform === "win32") await endedAll([r.child], r.endMs || 0); return said; };
  // (→ when every runner is gone: main.js waits for it on Windows before the app quits, as the timer that ends a stuck one goes with
  // the app.)
  const stopAll = () => { const all = [...runners.values()], list = all.map((r) => r.child), more = Math.max(0, ...all.map((r) => r.endMs || 0)); for (const chat of [...runners.keys()]) stop({ chat }); return endedAll(list, more); };
  /** Every private chat ended and its folders deleted (the page was loaded again, so the chats it held in memory are gone). */
  const dropAllPrivate = () => { for (const chat of [...runners.keys()]) if (isPrivate(chat)) stop({ chat }); return sweepPrivate({ keep: [...runners.keys()], platform }); };
  // (`credential()`: for remote.js in this same main process only, never for the page. Remote Control, 2026-12-10.)
  // (`signedOut()`: the credential was the account's that signed out; the next one gets its own. 2026-12-22.)
  return { signin, signedOut: () => { credential = ""; keys = null; }, gloopyVault, start, call, stop, stopAndWait, stopAll, dropAllPrivate, peer, working, archived: markArchived, install, running: () => [...runners.keys()], hasCredential: () => !!credential, credential: () => credential };
}

module.exports = { makeLocal, killTree, endLeftOf, installId, PATHS, scratchFor, KILL_GRACE_MS, START_MS, PRIVATE_CHAT, isPrivate, privateDirs, dropPrivate, sweepPrivate };
