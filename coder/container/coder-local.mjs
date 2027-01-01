// CODER'S LOCAL RUNNER (2026-11-30, local mode phase 2; docs/local-mode-plan.md). The desktop app starts this file as a child
// process (Electron's own Node, ELECTRON_RUN_AS_NODE), in ONE trusted folder on the person's computer. It runs the same agent
// as Coder's cloud machines (server.mjs's createApp), with three differences:
//   1. NOTHING LISTENS ON THE NETWORK (owner rule, 2026-11-30). No port, no socket: the app talks to it over the child
//      process's own IPC channel only, and each request is handed to the agent's handler in this process.
//   2. ITS AI CALLS GO TO CODER'S WORKER (/api/coder/model) with the signed-in person's token, the Worker's proof and the
//      desktop app's own credential, all held in memory only. The Grok key never comes here.
//   3. CLOUD-ONLY FEATURES ARE OFF (LOCAL_OFF): the sealed network room, the admin sandbox, saved copies of the disk,
//      Coder's own git (clone, commit, push with Coder's GitHub App), and Gloopy.
// Since 2026-12-02 it starts the person's own MCP servers on their computer and loads their installed plugins, as Claude
// Code's local sessions do (local-mcp.mjs, local-plugins.mjs), with the account's connectors from Coder's Settings too.
// And, since 2026-12-03, it works the way Claude Code's local sessions do, not like the cloud: its commands start from the
// person's own environment (localUserEnv), there is no network gate (a local session has no network limit unless its sandbox
// is on), the person's user-level files are read from their real home (~/.claude/settings.json, CLAUDE.md, rules, skills,
// agents), and a chat's memory, plans and background output are kept in a lasting folder for the project
// (~/.coder/projects/<project>, Coder's name for ~/.claude/projects/<project>).
import { neverPlaces, neverRules, makeGloopyBrowser, stillThere } from "./gloopy-local.mjs";
import { realpathSync, statSync, lstatSync, readFileSync, readdirSync, mkdirSync, existsSync, copyFileSync, writeFileSync, unlinkSync, rmSync, constants } from "node:fs";
import { saveWorkflowScript, agentsView } from "./coder-agents.mjs";
import { gifRecorder } from "./coder-gif.mjs";
import { enterNewScript, markOf, freshBase, worktreeSettingsFrom, shq, WORKTREE_DIR, worktreeDirLinkText, worktreeDirOutsideText } from "./coder-worktree.mjs";
import { SCRATCH } from "./coder-tools.mjs";
import { spawnSync } from "node:child_process";
import { homedir, release, version as osVersion, tmpdir } from "node:os";
import { dirname, isAbsolute, join, delimiter, resolve, sep, basename, win32 } from "node:path";
import { findGitBash, findPowerShell } from "./coder-winshell.mjs";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { EventEmitter } from "node:events";
import { coderSend } from "./coder-model.mjs";
import { envCaller } from "./coder-servercall.mjs";
import { readOutputStyles, findStyle, saveOutputStyle, outputStylesView, activeOutputStyle, styleForTurn } from "./coder-output-styles.mjs";
import { GIT_PATHS, localGit } from "./local-git.mjs";
import { makeLocalSandbox, protectedPaths } from "./coder-local-sandbox.mjs";
import { setEnvNet, envNet, sandboxLockedSaid } from "./coder-envnet.mjs";
import { setReadOnlyChat } from "./coder-readonly.mjs";
import { setCheckerLocal } from "./coder-checker.mjs";
import { makeCheckpoints, sweepOldCheckpoints, cleanupDaysFrom } from "./local-checkpoints.mjs";
import { fitName } from "./coder-text.mjs";
import { makeLocalMcp, accountConnectors, accountSkills, localClientDocUrl } from "./local-mcp.mjs";
import { accountMateSkills, cleanMateSkills, localSkillFetcher, makeSkillFiles } from "./mate-skills.mjs";
import * as skillRunner from "./mate-skill-run.mjs";
import { localPlugins, readPlugin, accountPluginNames, accountPluginParts, syncedParts, syncedSkills, syncedHome, syncedName, unpackedServers, withUnpackedSkills, othersDataFolders, toSyncedPaths, pluginSyncFor, writeSyncedLspIndex, localPluginRows, setLocalPluginList } from "./local-plugins.mjs";
import { ensurePluginFiles, zipFetcher } from "./coder-pluginfiles.mjs";
import { setLocalPluginHomes } from "./coder-pluginpath.mjs";
import { skillEventList, skillIssues, skillIssueText, nestedSkillRoots, nestedSkillsFor, SKILLS_MAX } from "./coder-skills.mjs";
import { planStore } from "./coder-plan-file.mjs";
import { spawn as nodeSpawn } from "node:child_process";
import { withOwnerSkills } from "./coder-plugins.mjs";
import { isPrivateChat, PRIVATE_DIR_PREFIX } from "./coder-private.mjs";
import { relInside } from "./coder-winpath.mjs";
import { listedSkillDirs, listedLeftText } from "./coder-listed-dirs.mjs";
import { quietGitEnv } from "./coder-quiet-git.mjs";
import { readOwnText, readAgentFiles } from "./coder-ownfiles.mjs";

/** What a local chat does not have, said once and checked by the tests. */
export const LOCAL_OFF = Object.freeze({ room: false, sandbox: false, data: null, gitVia: false, modelVia: false, liveFetch: null });
/**
 * AUTO MODE'S CHECKER IN A LOCAL CHAT (2026-12-02; Claude Code's permission-modes.md: in auto mode "a separate classifier model
 * reviews actions before they run", on the person's computer as in the cloud): on, through the same model route as the chat's
 * own calls (Coder's Worker, /api/coder/model, with the person's sign-in; never a key here). Before, a local chat in Auto had
 * no checker, so what it would have judged was asked about instead.
 */
export const LOCAL_ON = Object.freeze({ checker: true });
/** The only agent paths the app may call (the rest are the Worker's own controls: /claim, /push, /gloopy/*, …). */
// (And the chat's background list, a helper's or command's output, Stop on one and a workflow's controls: live test,
// 2026-12-03, where a workflow's step waited on a card after the turn ended and the page, which could not read the list, said
// "No background tasks".)
// (And /mcp: the chat's MCP servers and connectors, and /mcp's Approve, Reject, Enable, Disable and Reconnect. 2026-12-02.)
/** How long the Connectors page's ask of this computer's servers may take before it is answered with what is known (the app waits 60 s). */
export const MCP_PAGE_MS = 25_000;
/** An account plugin whose files could not be fetched is tried again before a message only after this long. */
export const UNPACK_RETRY_MS = 60_000;
/** The longest a message waits for this computer's MCP servers to connect before it starts (MCP_CONNECT_TIMEOUT_MS sets it). */
export const MCP_TURN_MS = 5_000;
/** How long a turn waits for a reload of the account's plugins, connectors and skills that the page asked for. 2026-12-14. */
export const RELOAD_WAIT_MS = 3000;
/** `p`'s value, or undefined once `ms` have passed (p goes on). */
export function withinMs(p, ms) {
  let t = null;
  return Promise.race([Promise.resolve(p).catch(() => undefined), new Promise((ok) => { t = setTimeout(() => ok(undefined), ms); })]).finally(() => clearTimeout(t));
}
// (/peerread, /peerrename and /peerstop, 2026-12-14: read_chat, rename_peer_chat and stop_chat, asked by the desktop app only.)
/** READ ONLY (2026-12-19): the runner's routes that change the folder or reach out, refused in a read-only chat. */
export const READ_ONLY_REFUSED_PATHS = Object.freeze(["/wfsave", "/sandbox", "/sandbox/test"]);
const READ_ONLY_TRUST = "Trust the folder to turn it on (the Read only label at the top of the chat).";
const READ_ONLY_WHY = "This folder is open read only. " + READ_ONLY_TRUST;
export const LOCAL_PATHS = new Set(["/peerinfo", "/peerin", "/peerread", "/peerrename", "/peerstop", "/turn", "/state", "/stop", "/answer", "/mode", "/permissions", "/queue", "/unqueue", "/rules", "/go", "/bgstate", "/bgout", "/bgstop", "/wfctl", "/bgmove", "/forknow", "/wfsave", "/checkpoints", "/rewind", "/memory", "/mcp", "/files", "/sandbox", "/sandbox/test", "/plan", ...GIT_PATHS]);
/**
 * THE SANDBOX PANEL'S ROUTES (2026-12-05, piece C of the sandbox job; the page's /sandbox panel calls them):
 *   GET  /sandbox       -> { ok, status, check, cfg, sources, problems, protected: [paths], platform, folder }
 *                       (`folder`, 2026-12-05: the folder the setting is kept for, a worktree chat's own; the page keeps
 *                       one "Sandboxed" mark for all the chats of a folder by it)
 *   POST /sandbox       { enabled?, autoAllow?, allowUnsandboxed?, allowedDomains? } -> { ok: true, ...the same view } or
 *                       { ok: false, said }. Written to the project's .claude/settings.local.json by the settings module's
 *                       saveSandboxChoice (Claude Code's /sandbox "saves it to your project's local settings at
 *                       .claude/settings.local.json"); its own words when nothing was changed ("Sandbox settings not
 *                       changed: …").
 *   POST /sandbox/test  -> { ok, lines: ["PASS 01 …", …] }: the engine's self-test, no AI call.
 * `config`: the settings module (coder-sandbox-config.mjs), or a test's stand-in; looked up when not given.
 */
const SANDBOX_CONFIG_FILE = "./coder-sandbox-config.mjs";
export async function sandboxCall({ box = null, home = "", folder = "", platform = process.platform, config = undefined, net = null } = {}, method = "GET", p = "/sandbox", body = null) {
  const m = String(method || "GET").toUpperCase();
  const view = async () => {
    let st = null; try { st = box && typeof box.status === "function" ? box.status() : null; } catch { st = null; }
    const cfg = st && st.cfg && typeof st.cfg === "object" ? st.cfg : {};
    let check = { ok: !!(st && st.kind), kind: (st && st.kind) || "", why: (st && st.why) || "", deps: [] };
    if (box && typeof box.check === "function") { try { const c = await box.check(); if (c && typeof c === "object") check = { ok: c.ok === true, kind: c.kind || "", why: String(c.why || ""), deps: Array.isArray(c.deps) ? c.deps : [] }; } catch (e) { check = { ok: false, kind: "", why: String((e && e.message) || e).slice(0, 200), deps: [] }; } }
    let prot = []; try { prot = protectedPaths(folder, home); } catch { prot = []; }
    return { status: { enabled: !!(st && st.enabled), kind: (st && st.kind) || "", why: (st && st.why) || "" }, check, cfg, sources: cfg.sources && typeof cfg.sources === "object" ? cfg.sources : {}, problems: Array.isArray(cfg.problems) ? cfg.problems : [], protected: prot, platform, folder: String(folder || ""), ...(net ? { envNet: { mode: net.mode, sites: [...net.sites], name: net.name, said: sandboxLockedSaid(net) } } : {}) };
  };
  if (p === "/sandbox/test") {
    if (m !== "POST") return { status: 405, body: { ok: false, said: "The self-test is started with POST." } };
    if (!box || typeof box.selfTest !== "function") return { status: 200, body: { ok: false, said: "The sandbox self-test is not in this version of Coder yet.", lines: [] } };
    const lines = [];
    const emit = (x) => { const t = typeof x === "string" ? x : x && typeof x.text === "string" ? x.text : ""; for (const l of String(t).split("\n")) if (l.trim() && lines.length < 200) lines.push(l.slice(0, 400)); };
    try { await box.selfTest({ emit }); return { status: 200, body: { ok: true, lines } }; }
    catch (e) { return { status: 200, body: { ok: false, said: "The self-test could not run: " + String((e && e.message) || e).slice(0, 200), lines } }; }
  }
  if (m === "GET") return { status: 200, body: { ok: true, ...(await view()) } };
  if (m !== "POST") return { status: 405, body: { ok: false, said: "Not a way to ask this." } };
  const b = body && typeof body === "object" && !Array.isArray(body) ? body : {};
  const choice = {};
  for (const k of ["enabled", "autoAllow", "allowUnsandboxed"]) if (typeof b[k] === "boolean") choice[k] = b[k];
  if (b.credPreset === "standard" || b.credPreset === "none") choice.credPreset = b.credPreset;
  if (Array.isArray(b.allowedDomains)) choice.allowedDomains = [...new Set(b.allowedDomains.filter((d) => typeof d === "string" && d.trim() && d.length <= 255).map((d) => d.trim().toLowerCase()))].slice(0, 200);
  if (!Object.keys(choice).length) return { status: 200, body: { ok: false, said: "Sandbox settings not changed: nothing to change was sent." } };
  // (A SAVED ENVIRONMENT'S NETWORK ACCESS, Limited or None, 2026-12-14: the sandbox can't be turned off, nor its sites changed,
  // nor commands let outside it, from inside such a chat; coder-envnet.mjs.)
  if (net && (choice.enabled === false || choice.allowUnsandboxed === true || "allowedDomains" in choice)) return { status: 200, body: { ok: false, said: sandboxLockedSaid(net) } };
  // ("On native Windows, Claude Code runs commands unsandboxed": the switch cannot be turned on there.)
  if (platform === "win32" && choice.enabled === true) return { status: 200, body: { ok: false, said: "The sandbox is not available on Windows. Commands run without it." } };
  const mod = config === undefined ? await import(SANDBOX_CONFIG_FILE).catch(() => null) : config;
  if (!mod || typeof mod.saveSandboxChoice !== "function") return { status: 200, body: { ok: false, said: "Sandbox settings not changed: this version of Coder cannot save them yet." } };
  let r = null;
  try { r = await mod.saveSandboxChoice({ home, folder, choice }); } catch (e) { r = { ok: false, said: "Sandbox settings not changed: " + String((e && e.message) || e).slice(0, 200) }; }
  if (!r || r.ok === false || r.error) return { status: 200, body: { ok: false, said: String((r && (r.said || r.why || r.error)) || "Sandbox settings not changed.").slice(0, 600) } };
  return { status: 200, body: { ok: true, ...(await view()) } };
}
/** A local chat's own checkpoint paths (/rewind, 2026-12-02): answered by the runner itself, local-checkpoints.mjs. */
export const CHECKPOINT_PATHS = Object.freeze(["/checkpoints", "/rewind"]);
/** How often the runner looks for news of an idle chat (a background command or helper that ended): the cloud's own look. */
export const LOCAL_WAKE_MS = 5000;
/** The address the cloud's wake carries, for the runner's own (it never leaves this process: localWakeFetch). */
export const LOCAL_WAKE_URL = "http://local/";
const CHAT_ID = /^[a-z0-9][a-z0-9-]{2,40}$/;

/** Where the model calls go and with what: never a key, only the person's own sign-in and the app's credential. */
export function localVia(m) {
  if (!m || typeof m !== "object") return null;
  let u;
  try { u = new URL(String(m.url || "")); } catch { return null; }
  const local = u.hostname === "127.0.0.1" && process.env.CODER_LOCAL_TEST === "1";
  if ((u.protocol !== "https:" && !local) || u.username || u.password || u.pathname !== "/api/coder/model") return null;
  const token = String(m.token || ""), desktop = String(m.desktop || ""), chat = String(m.chat || "");
  if (!token || !desktop || !CHAT_ID.test(chat)) return null;
  return { url: u.href, headers: { authorization: "Bearer " + token, "x-coder-proof": String(m.proof || ""), "x-coder-desktop": desktop, "x-coder-local-chat": chat } };
}

/** Whether a file is there: a plain file, or what Windows calls an app alias (the Microsoft Store's pwsh.exe, which only lstat can see). */
export const fileThere = (p) => { try { return statSync(p).isFile(); } catch { try { const l = lstatSync(p); return l.isFile() || l.isSymbolicLink(); } catch { return false; } } };
/**
 * The shell for commands: bash on Mac and Linux; on Windows Git Bash when found (its folder first on PATH), else PowerShell.
 * (2026-12-05: Git Bash is found the reference app's way, coder-winshell.mjs findGitBash: the path the person set, the
 * default install folders, then the `git` on PATH. `bash`: its full path. `cwd`: the folder the app was started from.)
 */
export function localShell(platform = process.platform, env = process.env, exists = fileThere, { cwd = "", P, delim } = {}) {
  if (platform !== "win32") return { shell: "bash", path: env.PATH || "", bash: "", warning: "" };
  const g = findGitBash({ env, exists, cwd, P, delim });
  const sepOf = delim || (P ? delimiter : ";");
  if (g.path) return { shell: "bash", path: (P || win32).dirname(g.path) + sepOf + (env.PATH || env.Path || ""), bash: g.path, warning: g.warning };
  return { shell: "powershell", path: env.PATH || env.Path || "", bash: "", warning: g.warning };
}
/**
 * WHAT THIS COMPUTER HAS TO RUN COMMANDS WITH (2026-12-05), looked up once when the runner starts, as the reference app
 * looks at its own start: `{ bash, ps: { path, edition } | null, noBash, gitBashWarning }`. `noBash`: Windows without Git Bash,
 * where PowerShell is started directly and runs everything that needs a shell.
 */
export function localShells(platform = process.platform, env = process.env, exists = fileThere, { cwd = "", sh = null, P, delim } = {}) {
  const s = sh || localShell(platform, env, exists, { cwd, P, delim });
  const ps = findPowerShell({ platform, env, exists, P, delim });
  return { bash: platform === "win32" ? s.bash : "", ps, noBash: platform === "win32" && !s.bash, gitBashWarning: s.warning || "" };
}

/** One request handed to the agent's handler in this process (no server): `{ status, body }`. */
export function callIn(handle, { method = "GET", path = "/", body = null } = {}) {
  return new Promise((resolve) => {
    const text = body === null ? "" : JSON.stringify(body);
    const req = Readable.from(text ? [text] : []);
    Object.assign(req, { method, url: path, headers: { host: "local" } });
    const res = new EventEmitter();
    let status = 200;
    Object.assign(res, { writableEnded: false, destroyed: false, writeHead(s) { status = s; return res; }, write() { return true; }, end(s) { res.writableEnded = true; let b = null; try { b = JSON.parse(String(s || "null")); } catch { b = null; } if (b && b.coderStatus) { status = b.coderStatus; b = b.body; } resolve({ status, body: b }); res.emit("close"); } });
    Promise.resolve(handle(req, res)).catch((e) => resolve({ status: 500, body: { error: String((e && e.message) || e).slice(0, 200) } }));
  });
}

/** Names never given to a local chat's commands: Coder's own secrets, and how the desktop app started this runner. */
export const LOCAL_ENV_DROP = Object.freeze(["CODER_CONTROL_KEY", "XAI_API_KEY", "ELECTRON_RUN_AS_NODE", "CODER_LOCAL_RUNNER", "CODER_LOCAL_TEST", "CODER_GIT_BUNDLED", "CODER_BUNDLED_NODE_BIN", "CODER_BUNDLED_UV_BIN"]);
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * THE PERSON'S LOGIN SHELL'S VARIABLES (Claude Code's desktop docs: if a session can't find tools such as npm or node, "check
 * that your shell profile properly sets up PATH, and restart the desktop app to reload environment variables"): an app opened
 * from the Dock or Finder does not get them, so the runner asks the person's own shell ($SHELL, as a login, interactive shell)
 * once, at its start, to print them. {} on Windows ("Desktop doesn't read PowerShell profiles"), or when it fails or takes
 * longer than 5 seconds. `run`: spawnSync, replaced in tests.
 */
export function loginShellEnv({ shell = process.env.SHELL || "", platform = process.platform, home = homedir(), run = spawnSync, env = process.env } = {}) {
  if (platform === "win32" || !shell || !isAbsolute(shell)) return {};
  const mark = "__CODER_LOGIN_ENV__";
  let r;
  try { r = run(shell, ["-l", "-i", "-c", "\\builtin printf '%s\\0' " + mark + "; \\builtin command env -0"], { cwd: home, env, encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"], maxBuffer: 4 * 1024 * 1024 }); } catch { return {}; }
  const out = r && typeof r.stdout === "string" ? r.stdout : "";
  const at = out.indexOf(mark + "\0");
  if (!r || r.status !== 0 || at < 0) return {};
  const got = {};
  for (const kv of out.slice(at + mark.length + 1).split("\0")) {
    const i = kv.indexOf("=");
    if (i > 0 && ENV_NAME.test(kv.slice(0, i))) got[kv.slice(0, i)] = kv.slice(i + 1);
  }
  // (The shell's own bookkeeping, which says nothing of the person's setup.)
  for (const k of ["_", "SHLVL", "PWD", "OLDPWD"]) delete got[k];
  return got;
}

/**
 * WHAT A LOCAL CHAT'S COMMANDS START FROM (2026-12-03): the environment the desktop app started with, the person's login
 * shell's variables over it (loginShellEnv), the `env` of their ~/.claude/settings.json for a name the environment doesn't
 * already have (Claude Code: it "ignores the value if that variable is already in the environment Desktop starts the session
 * with"), their real HOME and SHELL, and CODER_LOCAL=1 (so a hook or script can tell; Coder's own). Never Coder's secrets
 * (LOCAL_ENV_DROP), and none of the cloud machine's presets (no /opt PATH, no "proxy-injected" logins, no ssh-to-https git
 * rewrite, no IS_SANDBOX, no CLAUDE_CODE_REMOTE). On Windows, Git Bash's folder first on PATH (localShell).
 */
export function localUserEnv({ env = process.env, login = {}, settingsEnv = null, home = homedir(), platform = process.platform, shellPath = "" } = {}) {
  const out = {};
  for (const [k, v] of Object.entries(env || {})) if (typeof v === "string" && ENV_NAME.test(k)) out[k] = v;
  for (const [k, v] of Object.entries(login || {})) if (typeof v === "string" && ENV_NAME.test(k)) out[k] = v;
  if (settingsEnv && typeof settingsEnv === "object" && !Array.isArray(settingsEnv)) for (const [k, v] of Object.entries(settingsEnv)) if (ENV_NAME.test(k) && !(k in out) && (typeof v === "string" || typeof v === "number" || typeof v === "boolean")) out[k] = String(v);
  for (const k of LOCAL_ENV_DROP) delete out[k];
  if (platform !== "win32") { out.HOME = home; if (!out.SHELL) out.SHELL = "/bin/bash"; }
  // (Windows names it Path: one name only, so the list set here is the one a command gets. 2026-12-05.)
  if (shellPath) { if (platform === "win32") for (const k of Object.keys(out)) if (k !== "PATH" && k.toUpperCase() === "PATH") delete out[k]; out.PATH = shellPath; }
  out.CODER_LOCAL = "1";
  return out;
}

/** A JSON file in the person's home, as it is (null when missing, not a plain file, over 1 MB, or not a JSON object). */
function homeJson(file) {
  try { const st = statSync(file); if (!st.isFile() || st.size > 1_000_000) return null; const j = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")); return j && typeof j === "object" && !Array.isArray(j) ? j : null; } catch { return null; }
}
/** The person's user settings (Claude Code's "User settings are defined in ~/.claude/settings.json"), {} when there are none. */
export function userSettings(home) { return (home && homeJson(join(home, ".coder", "settings.json"))) || {}; }
/**
 * The person's own instructions (Claude Code's user instructions: ~/.claude/CLAUDE.md, "personal preferences for all projects",
 * and ~/.claude/rules/*.md), as the turn's personal instructions and rules, which Coder reads the same way as the project's.
 */
export function userInstructions(home) {
  const out = { personal: "", rules: {} };
  if (!home) return out;
  // (Text in any of the ways an editor saves it, and one too big or no text at all is named, so the chat can say so: it was left
  // out without a word. coder-ownfiles.mjs, 2026-12-22.)
  const text = (f, name) => {
    const got = readOwnText(f, 4 * 1024 * 1024);
    if (got.why === "big") out.tooBig = [...(out.tooBig || []), name]; else if (got.why === "binary") out.notText = [...(out.notText || []), name];
    return got.why ? null : got.text;
  };
  out.personal = text(join(home, ".coder", "CODER.md"), "CODER.md") || "";
  // (EVERY .md FILE IN ~/.coder/rules AND ITS SUB FOLDERS, 2026-12-16; Claude Code's memory docs: "All `.md` files are
  // discovered recursively, so you can organize rules into subdirectories like `frontend/` or `backend/`", the same for the
  // project's .coder/rules (server.mjs ruleFiles) and the user's. Until now only the top level was read, while the Memory
  // page listed the sub folders' too. Each keyed by its path under rules/ ("frontend/style.md"), in name order; no hidden
  // names; a linked file or folder is followed, as Claude Code's rules folder "supports symlinks", but a folder reached
  // twice (a loop) is passed by. At most 1,000 files, 10 folders deep.)
  const root = join(home, ".coder", "rules"), been = new Set();
  let count = 0;
  const walk = (dir, pre, depth) => {
    try { const r = realpathSync(dir); if (been.has(r)) return; been.add(r); } catch { return; }
    let names = [];
    try { names = readdirSync(dir).filter((n) => PERSONAL_RULE_SEG.test(n)).sort(); } catch { return; }
    for (const n of names) {
      if (count >= 1000) return;
      const f = join(dir, n);
      let st;
      try { st = statSync(f); } catch { continue; }
      if (st.isDirectory()) { if (depth < 10) walk(f, pre + n + "/", depth + 1); }
      else if (st.isFile() && /\.md$/i.test(n)) { const t = text(f, pre + n); if (typeof t === "string") { out.rules[pre + n] = t; count++; } }
    }
  };
  walk(root, "", 0);
  return out;
}
/** One part of a personal rule's path under ~/.coder/rules: no hidden name, no `..`. */
const PERSONAL_RULE_SEG = /^[^.\\\u0000-\u001f\u007f][^\\\u0000-\u001f\u007f]{0,250}$/;
/**
 * THE PERSON'S PERSONAL WORKFLOWS (2026-12-04; the reference's "~/.claude/workflows/ in your home directory: available in every
 * project, visible only to you"): "Save as personal command" wrote the file there, but nothing read it back, so its /name was
 * not found in the next message. Each turn now carries them as the cloud's did, { name: script }: plain .js files only,
 * never through a link, 200 KB each and 100 at most.
 */
export function personalWorkflowsOf(home) {
  const out = {};
  if (!home) return out;
  const dir = join(home, ".coder", "workflows");
  let names = [];
  try { if (lstatSync(dir).isSymbolicLink()) return out; names = readdirSync(dir).filter((n) => /^[A-Za-z0-9][\w-]{0,79}\.js$/.test(n)).sort().slice(0, 100); } catch { return out; }
  for (const n of names) {
    try { const f = join(dir, n), st = lstatSync(f); if (st.isFile() && !st.isSymbolicLink() && st.size <= 200_000) out[n.slice(0, -3)] = readFileSync(f, "utf8"); } catch { /* skipped */ }
  }
  return out;
}
/** The chat's link, as Coder's server makes it (src/coder-routes.mjs chatLinkOf): for its commands' GOFARTHER_CODER_CHAT_URL and the commit credit line. */
/**
 * A LOCAL TURN'S OWNER SKILLS (2026-12-06): this computer's own plugin skills first, then the account's (saved "Yours" skills,
 * then the account plugins' skills, in the Worker's order). On a name clash the computer's copy wins and the account's is left
 * out, as the reference CLI's local plugins take a name before anything synced. The folder's and ~/.claude's skills still win
 * over all of these (withOwnerSkills), and a saved skill whose short name is taken stays reachable by its synced full name.
 */
export function withLocalOwnerSkills(local, account) {
  const out = Array.isArray(local) ? local.slice() : [];
  const seen = new Set(out.map((s) => String(s && s.name).toLowerCase()));
  for (const s of Array.isArray(account) ? account : []) {
    if (!s || typeof s.name !== "string" || seen.has(s.name.toLowerCase())) continue;
    seen.add(s.name.toLowerCase());
    out.push(s);
  }
  return out;
}

export function localChatUrl(via, chat) {
  try { const u = new URL(String((via && via.url) || "")); return u.protocol === "https:" && CHAT_ID.test(String(chat || "")) ? u.origin + "/?chat=" + encodeURIComponent(chat) : ""; } catch { return ""; }
}
/** The user settings' keys the runner's turn reads itself: the commit credit and the git instructions switch. */
const USER_SWITCH_NAME = /^(BASH_[A-Z0-9_]+|CLAUDE_[A-Z0-9_]+|CODER_[A-Z0-9_]+|ENABLE_TOOL_SEARCH|SLASH_COMMAND_TOOL_CHAR_BUDGET|DISABLE_COMPACT|DISABLE_AUTO_COMPACT)$/;
export function userTurnSettings(settings) {
  const j = settings && typeof settings === "object" ? settings : {}, out = {};
  // (And, 2026-12-05, what sets the commands' switches from the person's own file: its `env` block and the three command
  // keys, read again with every message. server.mjs personOwn picks the names it knows and their order.)
  for (const k of ["attribution", "includeCoAuthoredBy", "includeGitInstructions", "bashOutputMaxChars", "defaultShell", "respondToBashCommands", "fileCheckpointingEnabled", "autoMemoryEnabled", "autoCompactEnabled", "autoCompactWindow", "skillListingMaxDescChars", "skillOverrides", "disableBundledSkills", "disableSkillShellExecution", "skillListingBudgetFraction", "plansDirectory"]) if (k in j) out[k] = j[k];
  // (Its worktree settings too, for enter_worktree and helpers' worktrees: baseRef, symlinkDirectories, sparsePaths. GH19, 2026-12-22.)
  if (j.worktree && typeof j.worktree === "object" && !Array.isArray(j.worktree)) out.worktree = j.worktree;
  // (2026-12-08: the three permission switches Claude Code reads from this file too, server.mjs homeSwitches; only a true counts.)
  const p = j.permissions && typeof j.permissions === "object" && !Array.isArray(j.permissions) ? j.permissions : {};
  const sw0 = Object.fromEntries(["blockReadsOutsideWorkingDirectories", "blockWritesOutsideWorkingDirectories", "denyInsteadOfPrompting"].filter((k) => p[k] === true).map((k) => [k, true]));
  if (Object.keys(sw0).length) out.permissions = sw0;
  // (Only the names that can be a switch: the rest of the block is for the commands, which have it already.)
  const sw = j.env && typeof j.env === "object" && !Array.isArray(j.env) ? Object.fromEntries(Object.entries(j.env).filter(([k]) => USER_SWITCH_NAME.test(k)).slice(0, 200)) : {};
  if (Object.keys(sw).length) out.env = sw;
  return out;
}
/**
 * A HOME-FILE RULE ANCHORED AS CLAUDE CODE ANCHORS IT (owner, 2026-12-08; its permissions docs, "Where a pattern anchors":
 * "User settings at ~/.claude/settings.json | ~/.claude/path", and "A deny rule such as Read(/secrets/**) in user settings
 * blocks ~/.claude/secrets/**, not a secrets directory in your project"): a file rule's `/path` in ~/.coder/settings.json is
 * written as `~/.coder/path`, so it anchors at that file's folder; `//path`, `~/path` and relative ones are kept as they are.
 * Rules typed on Coder's pages are the session's (CLI flags or session rules: the project), and a project file's `/path`
 * anchors at the project, as before. Only file tools' rules: `Bash(/usr/bin/x)` is a command, not a path.
 */
const HOME_ANCHOR_TOOLS = /^(Read|Edit|Write|NotebookEdit|MultiEdit|Glob|Grep)\((\s*)\/(?!\/)([\s\S]*)\)$/;
export function homeAnchored(rule) {
  const m = HOME_ANCHOR_TOOLS.exec(String(rule));
  return m ? m[1] + "(" + m[2] + "~/.coder/" + m[3] + ")" : rule;
}
/** The user settings' permission rules added to the turn's (the page's Tools page and rules first, as Coder's own). */
export function withUserRules(rules, settings) {
  const r = rules && typeof rules === "object" && !Array.isArray(rules) ? { ...rules } : {};
  const p = settings && settings.permissions && typeof settings.permissions === "object" ? settings.permissions : null;
  if (!p) return r;
  const list = (x) => (Array.isArray(x) ? x.filter((y) => typeof y === "string" && y.length < 1000).slice(0, 500) : []);
  for (const k of ["allow", "ask", "deny"]) { const add = list(p[k]).map(homeAnchored); if (add.length) r[k] = [...list(r[k]), ...add.filter((y) => !list(r[k]).includes(y))]; }
  const dirs = list(p.additionalDirectories);
  if (dirs.length) r.dirs = [...list(r.dirs), ...dirs];
  return r;
}
/**
 * THE ACCOUNT'S OWN SETTINGS IN A LOCAL CHAT (2026-12-04): what the person typed on Coder's pages (the Settings page's hooks
 * and choices; the Memory page's cloud instructions and rules until 2026-12-16, see below) goes with each local turn as `account`, and applies
 * TOGETHER WITH the files on this computer. The order follows Claude Code's settings.md "Settings precedence" (project local,
 * shared project, user, highest first; "a key at a higher level overrides the same key anywhere below it", and "Lists merge
 * instead of overriding"), with Coder's pages as the lowest level, under the computer's own ~/.claude files:
 *   - instructions: ~/.coder/CODER.md and ~/.coder/rules/ only, then the project's (since 2026-12-16; before, the page's
 *     cloud copy came first).
 *   - hooks: both run (a list, merged: the page's, then ~/.claude/settings.json's, then the project's as before).
 *     disableAllHooks is one value: the computer's file wins when it sets it.
 *   - choices (prefs): the page's, with what this computer set for the folder (auto memory off) over them.
 * `account`: { hooks: { hooks, disableAllHooks }, prefs }. -> { personal, personalRules, hooks, prefs }.
 * NO CLOUD INSTRUCTIONS OR CLOUD AUTO MEMORY SWITCH (owner, 2026-12-16: "get rid of the old Claude things, because we don't
 * use that anymore"): Claude Code keeps personal instructions only on the person's computer (~/.claude/CLAUDE.md and
 * ~/.claude/rules/), so a local chat's personal instructions and rules are ~/.coder/CODER.md and the .md files in ~/.coder/rules/ (and its sub folders) alone.
 * A `personal` or `personalRules` an older Worker still sends (the account's old cloud copy) is ignored, and so is the
 * account-wide auto memory switch (it has had no place on the page since the Settings page was redone); the folder's own
 * /memory switch, CODER_AUTO_MEMORY_ENABLED and the project's .coder/settings.json still apply.
 */
// (outsideReadsOff, 2026-12-14: Settings, General, "Ask before reading files outside this chat's folders" turned off; on
// unless the account's page sends that, so a missing or older answer still asks.)
// (secReview, 2026-12-19: Settings, General, "Security review after each turn", off unless the page sends it on.)
// (ownNetAskOff, 2026-12-22: Settings, General, "Ask before opening addresses on your own network" turned off; on unless the page sends that.)
// (chatSendMax, 2026-12-14: Settings, General, "Messages a chat can send to other chats before waiting for you", 1 to 100,000.)
export const ACCOUNT_PREFS = Object.freeze(["bashEditDiffEnabled", "instructionFiles", "suggestOff", "checkinMin", "codeMode", "outsideReadsOff", "hookScriptCheckOff", "chatSendMax", "planChecksOff", "secReview", "ownNetAskOff"]);
export function withAccount(account, { settings = {}, mine = { personal: "", rules: {} }, prefs = null } = {}) {
  const a = account && typeof account === "object" && !Array.isArray(account) ? account : {};
  const text = (x) => (typeof x === "string" ? x.slice(0, 4 * 1024 * 1024) : "");
  const personal = text(mine.personal).trim();
  const personalRules = { ...(mine.rules || {}) };
  const obj = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : null);
  const ah = obj(a.hooks) || {}, pageHooks = obj(ah.hooks) || {}, fileHooks = obj(settings.hooks) || {};
  const merged = {};
  for (const ev of [...new Set([...Object.keys(pageHooks), ...Object.keys(fileHooks)])]) merged[ev] = [...(Array.isArray(pageHooks[ev]) ? pageHooks[ev] : []), ...(Array.isArray(fileHooks[ev]) ? fileHooks[ev] : [])];
  const off = typeof settings.disableAllHooks === "boolean" ? settings.disableAllHooks : typeof ah.disableAllHooks === "boolean" ? ah.disableAllHooks : null;
  // (THE HTTP HOOKS' ALLOWED LISTS, 2026-12-22: allowedHttpHookUrls and httpHookAllowedEnvVars were dropped here, so one in
  // ~/.coder/settings.json or in the Settings box limited nothing. Claude Code: "Arrays merge across settings files".)
  const lists = {};
  for (const k of ["allowedHttpHookUrls", "httpHookAllowedEnvVars"]) if (Array.isArray(ah[k]) || Array.isArray(settings[k])) lists[k] = [...(Array.isArray(ah[k]) ? ah[k] : []), ...(Array.isArray(settings[k]) ? settings[k] : [])];
  const hooks = { ...(Object.keys(merged).length ? { hooks: merged } : {}), ...lists, ...(off === null ? {} : { disableAllHooks: off }) };
  const ap = obj(a.prefs) || {}, out = {};
  for (const k of ACCOUNT_PREFS) if (ap[k] === true || (k === "instructionFiles" && typeof ap[k] === "string" && ap[k].length < 60) || (k === "checkinMin" && [5, 10, 30, 60].includes(ap[k])) || (k === "chatSendMax" && Number.isInteger(ap[k]) && ap[k] >= 1 && ap[k] <= 100_000)) out[k] = ap[k];
  return { personal, personalRules, ...(mine.tooBig ? { personalTooBig: mine.tooBig } : {}), ...(mine.notText ? { personalNotText: mine.notText } : {}), hooks, prefs: { ...out, ...(obj(prefs) || {}) } };
}
/**
 * WHEN A TASK'S RUN NOTIFIES, in the person's own words (2026-12-27; the page sends `tellWhen` with a run's turns): beside their own
 * instructions, so a run that starts with a command is told too. With nothing asked, nothing is added.
 */
export function withTellWhen(acc, when) {
  const w = typeof when === "string" ? when.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim().slice(0, 300) : "";
  return w ? { ...acc, personal: (acc.personal ? acc.personal + "\n\n" : "") + "This chat is a run of a scheduled task, and nobody is looking at it. They asked to be notified about it only in this case: “" + w + "”. If that is so once the work is done, call the notify tool once, with one short line that says what happened. If it is not so, don't call it." } : acc;
}
/** A saved environment's other folders added to the turn's extra folders. */
export function withExtraDirs(rules, dirs) {
  if (!Array.isArray(dirs) || !dirs.length) return rules;
  const have = Array.isArray(rules.dirs) ? rules.dirs : [];
  return { ...rules, dirs: [...have, ...dirs.filter((d) => !have.includes(d))] };
}
/** Whether Bypass permissions may be offered: the person allowed it on the page, and their settings don't turn it off. */
export function bypassAllowed(allowed, settings) {
  const p = settings && settings.permissions && typeof settings.permissions === "object" ? settings.permissions : {};
  return allowed === true && p.disableBypassPermissionsMode !== "disable";
}
/**
 * THE PROJECT'S LASTING FOLDER (Claude Code keeps each project's auto memory in ~/.claude/projects/<project>/memory/, "<project>"
 * the project's path, every character but a letter or digit a "-"): under Coder's own name, ~/.coder/projects/<project>, with its
 * memory, plans, background output and git records, kept across restarts (they were in a temporary folder before 2026-12-03).
 */
export function projectKey(folder) { return String(folder || "").replace(/[^A-Za-z0-9]/g, "-").slice(0, 200) || "-"; }
/**
 * A GIT WORKTREE'S MAIN CHECKOUT (2026-12-04; Claude Code's memory docs: "The <project> path is derived from the git repository,
 * so all worktrees ... within the same repo share one auto memory directory"): a worktree's .git is a file naming its own git
 * folder, whose "commondir" names the repository's. Anything else (a plain folder, a repository's own checkout, a submodule)
 * is itself. Before, a chat in its own worktree kept its memory under the worktree's name, where the Memory page and every
 * other chat never looked. The same as the desktop app's (desktop/memory.js mainCheckout).
 */
export function mainCheckout(folder) {
  try {
    const dot = join(folder, ".git");
    if (!lstatSync(dot).isFile()) return folder;
    const m = /^gitdir:\s*(.+?)\s*$/m.exec(readFileSync(dot, "utf8").slice(0, 4000));
    if (!m) return folder;
    const gitdir = resolve(folder, m[1]);
    const common = resolve(gitdir, readFileSync(join(gitdir, "commondir"), "utf8").trim());
    if (basename(common) !== ".git" || !ownWorktree(folder, gitdir, common)) return folder;
    return realpathSync(dirname(common));
  } catch { return folder; }
}
/** Whether that repository knows this worktree as its own: its record of it, <repository>/.git/worktrees/<name>/gitdir, names this folder, or one that is gone (a worktree moved by hand). 2026-12-31. */
function ownWorktree(folder, gitdir, common) {
  if (realpathSync(dirname(gitdir)) !== join(realpathSync(common), "worktrees")) return false;
  let said = ""; try { said = readFileSync(join(gitdir, "gitdir"), "utf8").trim(); } catch { said = ""; }
  const at = said ? dirname(resolve(gitdir, said)) : "";
  return !at || !existsSync(at) || realpathSync(at) === realpathSync(folder);
}
/**
 * WHOSE MEMORY A FOLDER HAS (2026-12-22, FC14; the reference app's memory docs: "The <project> path is derived from the git
 * repository, so all worktrees and subdirectories within the same repo share one auto memory directory. Outside a git repo, the
 * project root is used instead"): the repository the folder is in, a worktree's main checkout; else the folder itself. A chat
 * opened in a sub folder of a repository had a memory of its own. Only the memory: that chat's plans, checkpoints and output
 * stay under its own folder's name. The same as desktop/memory.js memoryProject.
 */
export function memoryProject(folder) {
  for (let at = folder; ; ) {
    const dot = join(at, ".git");
    let st = null; try { st = lstatSync(dot); } catch { st = null; }
    if (st && (st.isFile() || existsSync(join(dot, "HEAD")))) return mainCheckout(at);
    const up = dirname(at);
    if (up === at) return folder;
    at = up;
  }
}
const MEM_NAME = /^[A-Za-z0-9_][\w.-]{0,99}\.md$/;
const PROJECT_MARK = "project.json";
/**
 * WHICH LASTING FOLDER IS THIS PROJECT'S (2026-12-04): two folders whose paths differ only by punctuation (my-app, my/app)
 * have the same name and shared one memory. The plain name's folder now says whose it is (project.json); another folder with
 * the same name gets its own: the name with a short hash of its path (`from`: the shared one, when it held memories from
 * before folders were told apart). `claim`: say so on disk. The same as desktop/memory.js projectBase.
 */
export function projectBase(home, real, { claim = false } = {}) {
  const root = join(home, ".coder", "projects"), key = projectKey(real), first = join(root, key);
  const own = join(root, key.slice(0, 180) + "-" + createHash("sha256").update(String(real)).digest("hex").slice(0, 10));
  let mark = null;
  try { mark = JSON.parse(readFileSync(join(first, PROJECT_MARK), "utf8")); } catch { mark = null; }
  if (mark && mark.folder === real) return { base: first };
  // (`names`: the memory files that were there when the other folder took the plain name, the ones both may have written.)
  if (mark && typeof mark.folder === "string") return { base: own, ...(Array.isArray(mark.shared) && mark.shared.length ? { from: first, names: mark.shared.filter((n) => typeof n === "string" && MEM_NAME.test(n)) } : {}) };
  if (existsSync(own)) return { base: own };
  if (claim) {
    let shared = [];
    try { shared = readdirSync(join(first, "memory")).filter((n) => MEM_NAME.test(n)); } catch { shared = []; }
    try { mkdirSync(first, { recursive: true, mode: 0o700 }); writeFileSync(join(first, PROJECT_MARK), JSON.stringify({ folder: real, ...(shared.length ? { shared } : {}) })); } catch { /* claimed at the next use */ }
  }
  return { base: first };
}
/**
 * MEMORIES KEPT SOMEWHERE ELSE BEFORE (2026-12-04), brought into the project's memory folder so none is lost: a topic file
 * that is not here yet is copied; one whose name is taken by another text is copied under a new name (`user_role-2.md`; it was
 * left behind without a word before 2026-12-22), its line in the index with it; an index (MEMORY.md) is copied, or its lines
 * are added under the one here. Every one, whatever its size. `once`: a note left in the old folder, after which only what an
 * older app saved there since is brought over. Never through a link, and the old files stay where they were. A file that can't
 * be copied is tried again the next time. The same as desktop/memory.js adoptMemories.
 */
export function pendingMemories(fromDir, toDir, { once = true, only = null } = {}) {
  if (resolve(fromDir) === resolve(toDir)) return [];
  let since = 0;
  if (once) try { since = statSync(join(fromDir, ".moved")).mtimeMs; } catch { since = 0; }
  let names = [];
  try { if (!lstatSync(fromDir).isDirectory()) return []; names = readdirSync(fromDir); } catch { return []; }
  return names.filter((n) => { if (!MEM_NAME.test(n) || (only && !only.includes(n))) return false; try { const st = lstatSync(join(fromDir, n)); return st.isFile() && st.size > 0 && st.mtimeMs > since; } catch { return false; } }).sort();
}
export function adoptMemories(fromDir, toDir, { once = true, only = null } = {}) {
  const names = pendingMemories(fromDir, toDir, { once, only }), renamed = new Map();
  if (!names.length) return 0;
  let n = 0, all = true;
  try { mkdirSync(toDir, { recursive: true, mode: 0o700 }); } catch { return 0; }
  for (const name of names) {
    if (name === "MEMORY.md") continue;
    try {
      const src = join(fromDir, name), buf = readFileSync(src);
      for (let i = 1; ; i++) {
        const to = i === 1 ? name : name.slice(0, -3).slice(0, 90) + "-" + i + ".md", dst = join(toDir, to);
        let st = null; try { st = lstatSync(dst); } catch { st = null; }
        if (st && !(st.isFile() && st.size === buf.length && readFileSync(dst).equals(buf))) continue;
        if (!st) { copyFileSync(src, dst, constants.COPYFILE_EXCL); n++; }
        if (i > 1) renamed.set(name, to);
        break;
      }
    } catch { all = false; }
  }
  if (names.includes("MEMORY.md")) try {
    const dst = join(toDir, "MEMORY.md");
    let text = readFileSync(join(fromDir, "MEMORY.md"), "utf8"), have = "";
    for (const [was, now] of renamed) text = text.split("](" + was + ")").join("](" + now + ")");
    let st = null; try { st = lstatSync(dst); } catch { st = null; }
    if (st && !st.isFile()) throw new Error("not a plain file");
    if (st) have = readFileSync(dst, "utf8");
    if (!have.trim()) { writeFileSync(dst, text); n++; }
    else if (!have.includes(text.trim())) {
      const here = new Set(have.split(/\r?\n/).map((l) => l.trim()));
      const more = text.split(/\r?\n/).filter((l) => !((l.includes("](") || /^\s*#/.test(l)) && here.has(l.trim()))).join("\n").trim();
      if (more) { writeFileSync(dst, have.replace(/\n*$/, "\n") + more + "\n"); n++; }
    }
  } catch { all = false; }
  if (once && all) try { writeFileSync(join(fromDir, ".moved"), toDir + "\n"); } catch { /* looked at again the next time: nothing is copied twice */ }
  return n;
}
/** Where a folder's own memories were kept before its repository's (FC14), or its main checkout's, were used: [{ dir, only }]. */
export function oldMemoryPlaces(home, folder) {
  const b = projectBase(home, folder), dir = join(b.base, "memory");
  return b.from && !existsSync(dir) ? [{ dir: join(b.from, "memory"), only: b.names, own: dir }] : [{ dir, only: null }];
}
/** One of those places brought over, once: a shared one is marked in the folder's own (`own`), not in the other folder's. */
export function adoptOld(o, toDir) {
  const n = adoptMemories(o.dir, toDir, { only: o.only, once: !o.only });
  if (o.own) try { mkdirSync(o.own, { recursive: true, mode: 0o700 }); writeFileSync(join(o.own, ".moved"), toDir + "\n"); } catch { /* the next time */ }
  return n;
}
/** A private chat's temporary folder, `<tmp>/coder-private-<chat>`; '' for any other chat. */
export const privateDirFor = (tmp, chat) => (isPrivateChat(chat) && typeof tmp === "string" && tmp ? join(tmp, PRIVATE_DIR_PREFIX + chat) : "");
/** A private chat's temporary folder, deleted (only one named by privateDirFor). → whether it is gone. */
export function dropPrivateDir(dir) {
  if (typeof dir !== "string" || !/[\\/]coder-private-priv-[a-z0-9]{16}$/.test(dir)) return false;
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch { /* gone at the app's next start */ }
  return !existsSync(dir);
}
/**
 * The project's lasting folder and its parts, made. `folder`: where the session works (a worktree's is its main checkout's).
 * `memDir`: its memory, the repository's when the folder is in one (memoryProject).
 */
export function localDataRoots(home, folder) {
  const project = mainCheckout(folder), owner = memoryProject(folder);
  const old = owner !== folder ? oldMemoryPlaces(home, folder) : [];
  const base = projectBase(home, project, { claim: true }).base;
  const m = projectBase(home, owner, { claim: true }), memDir = join(m.base, "memory");
  const roots = { memRoot: base, gitRoot: join(base, "git"), bgRoot: join(base, "background"), memDir };
  // (Its own folder's first use: what the shared one held. A worktree's or a sub folder's own old memory: brought to the project's.)
  if (m.from && !existsSync(memDir)) adoptMemories(join(m.from, "memory"), memDir, { once: false, only: m.names });
  for (const d of [base, roots.gitRoot, roots.bgRoot]) mkdirSync(d, { recursive: true, mode: 0o700 });
  for (const o of old) adoptOld(o, memDir);
  return roots;
}
/**
 * THE @ LIST OF A LOCAL CHAT (2026-12-04; it asked Coder's server, which has no files for a folder on a person's computer):
 * the folder's files, as the reference app's `@` file picker lists them, leaving out "files that match `.gitignore` patterns"
 * (its respectGitignore, on by default; its desktop app "builds its own file list" and reads no setting for it, so neither
 * does this). In a git folder, git's own answer (tracked files and new ones, never an ignored one); elsewhere a walk that
 * skips .git and node_modules. Paths from the folder, "/" between the parts, FILE_LIST_MAX at most. `run`: spawnSync.
 */
export const FILE_LIST_MAX = 20000;
export function localFileList(folder, { run = spawnSync, env = process.env, max = FILE_LIST_MAX } = {}) {
  let r = null;
  try { r = run("git", ["-c", "core.quotepath=off", "ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: folder, env, encoding: "utf8", timeout: 15_000, maxBuffer: 64 * 1024 * 1024, windowsHide: true }); } catch { r = null; }
  if (r && r.status === 0 && typeof r.stdout === "string") {
    // (A file git still lists but that is gone from the folder, deleted and not yet committed, is left out.)
    const gone = new Set();
    try { const d = run("git", ["-c", "core.quotepath=off", "ls-files", "-z", "--deleted"], { cwd: folder, env, encoding: "utf8", timeout: 15_000, maxBuffer: 64 * 1024 * 1024, windowsHide: true }); if (d && d.status === 0) for (const x of String(d.stdout || "").split("\0")) if (x) gone.add(x); } catch { /* listed as they are */ }
    const all = r.stdout.split("\0").filter((x) => x && !gone.has(x));
    return { files: all.slice(0, max), ...(all.length > max ? { cut: true } : {}) };
  }
  const out = [];
  const walk = (dir, rel, depth) => {
    if (out.length > max || depth > 16) return;
    let list = [];
    try { list = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    list.sort((a, b) => (a.name < b.name ? -1 : 1));
    for (const e of list) {
      if (out.length > max) return;
      if (e.name === ".git" || e.name === "node_modules" || e.name === ".DS_Store") continue;
      if (e.isDirectory()) walk(join(dir, e.name), rel + e.name + "/", depth + 1);
      else if (e.isFile()) out.push(rel + e.name);
    }
  };
  walk(folder, "", 0);
  return { files: out.slice(0, max), ...(out.length > max ? { cut: true } : {}) };
}
/**
 * PICTURES AND FILES SENT WITH A LOCAL MESSAGE (2026-12-04; the page sent text only, and a file was refused). The page hands
 * them over with the turn, through the desktop app (never Coder's storage), and they are saved on this computer OUTSIDE the
 * project folder, so the person's git never sees them: in the chat's own output folder (the project's lasting folder,
 * `<chat>.out/attached`), which the read tool may open without asking. The reference app does the same on your computer: "pasted
 * and attached images … are now saved where [it] can open them as files without a permission prompt", "in an `images/`
 * directory for each session", outside the project. Coder is told where, in the owner's message.
 * `images`: [{ type, data }] (the first 4, as a message takes); `files`: [{ name, size, data }] (base64), the first
 * ATTACH_MAX, each at most ATTACH_FILE_MAX (it travels through the app's memory). → { pics, put, missed, left, shown }.
 */
export const ATTACH_MAX = 20, ATTACH_FILE_MAX = 25 * 1024 * 1024, ATTACH_PICS_KEEP = 50;
const PIC_EXT = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };
const B64 = /^[A-Za-z0-9+/]*=*$/;
const sizeSaid = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");
/** An attached file's name as it is kept: its last part, nothing unseen, never a dot name or a reserved one. */
export function attachName(name) {
  // (fitName: a disk takes 255 bytes for a name, and a letter of Chinese or Japanese is three, so a long name in them could not be saved at all.)
  let n = fitName(String(name || "").split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "_").replace(/\p{Cf}/gu, "").trim().replace(/^\.+/, "")).replace(/[. ]+$/, "");
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n)) n = "_" + n;
  return n || "file";
}
export function keepAttached(dir, { images = [], files = [], now = Date.now() } = {}) {
  const pics = [], put = [], missed = [], shown = [], at = []; // (`at`: where each picture was saved, by its place in the message)
  const list = Array.isArray(files) ? files.filter((f) => f && typeof f === "object") : [];
  const imgs = (Array.isArray(images) ? images : []).filter((x) => x && PIC_EXT[x.type] && typeof x.data === "string" && x.data && B64.test(x.data)).slice(0, 4);
  if (!imgs.length && !list.length) return { pics, put, missed, left: 0, shown };
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stamp = new Date(now).toISOString().replace(/[-:]/g, "").replace(/\..*$/, "").replace("T", "-");
  for (const [n, x] of imgs.entries()) {
    const f = join(dir, "picture-" + stamp + "-" + (n + 1) + "." + PIC_EXT[x.type]);
    try { writeFileSync(f, Buffer.from(x.data, "base64"), { mode: 0o600 }); pics.push(f); at[n] = f; } catch { /* the picture itself still goes to Coder */ }
  }
  // (The newest ATTACH_PICS_KEEP pictures stay, as in a cloud chat's pictures folder.)
  try { const old = readdirSync(dir).filter((f) => /^picture-\d{8}-\d{6}-\d\.(png|jpg|webp|gif)$/.test(f)).sort(); for (const f of old.slice(0, Math.max(0, old.length - ATTACH_PICS_KEEP))) unlinkSync(join(dir, f)); } catch { /* kept */ }
  for (const f of list.slice(0, ATTACH_MAX)) {
    const name = attachName(f.name);
    const data = typeof f.data === "string" && B64.test(f.data) ? f.data : null;
    if (data === null) { missed.push(name + " (it did not arrive)"); continue; }
    const bytes = Buffer.from(data, "base64");
    if (bytes.length > ATTACH_FILE_MAX) { missed.push(name + " (it is over " + ATTACH_FILE_MAX / 1048576 + " MB)"); continue; }
    const dot = name.lastIndexOf("."), stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : "";
    let done = "", why = "";
    for (let k = 1; k < 100 && !done; k++) {
      const at = join(dir, k === 1 ? name : stem + " (" + k + ")" + ext);
      try { writeFileSync(at, bytes, { flag: "wx", mode: 0o600 }); done = at; } catch (e) { if (e && e.code === "EEXIST") continue; why = e && e.code === "ENOSPC" ? " (the disk is full)" : ""; break; }
    }
    if (done) { put.push(done + " (" + sizeSaid(bytes.length) + ")"); shown.push({ id: "", name, size: bytes.length, path: done }); } else missed.push(name + why);
  }
  return { pics, put, missed, left: Math.max(0, list.length - ATTACH_MAX), shown, sent: imgs.map((x, n) => ({ ...x, ...(at[n] ? { path: at[n] } : {}) })) };
}
/** What Coder is told of them, after the owner's own words ("" when there is nothing to say). */
export function attachedNote({ pics = [], put = [], missed = [], left = 0 } = {}) {
  const parts = [], how = (one) => "Read " + (one ? "it" : "them") + " with the read tool when you need to, or copy " + (one ? "it" : "them") + " where the work needs " + (one ? "it" : "them") + ".";
  if (pics.length) parts.push("the owner's picture" + (pics.length === 1 ? " is" : "s are") + " also saved as " + (pics.length === 1 ? "a file" : "files") + " on this computer, outside the project folder: " + pics.join(", ") + ". " + how(pics.length === 1).replace(/^Read (it|them) with/, "Read $1 again with"));
  if (put.length) parts.push("the owner attached " + (put.length === 1 ? "a file" : put.length + " files") + ", saved on this computer, outside the project folder: " + put.join(", ") + ". " + how(put.length === 1));
  if (missed.length) parts.push((missed.length === 1 ? "This file" : "These files") + " the owner attached could not be saved: " + missed.join(", ") + "; tell the owner.");
  if (left > 0) parts.push(left + " more file" + (left === 1 ? " was" : "s were") + " attached to this message and left out: a message takes the first " + ATTACH_MAX + ".");
  return parts.length ? "\n\n(Note from Coder's app: " + parts.join(" ") + ")" : "";
}
/** What Coder is told of this computer: its system, its version and the shell. */
export function computerInfo(platform = process.platform, shell = "") {
  let os = "";
  try { os = (platform === "darwin" ? "macOS (Darwin " + release() + ")" : platform === "win32" ? osVersion() + " " + release() : osVersion() + " " + release()).trim(); } catch { os = ""; }
  return { platform, os, shell };
}

/**
 * THE WAKE, ON THIS COMPUTER (live test, 2026-12-03: `sleep 3; echo done` finished in the background and Coder noticed only at
 * the next message; Claude Code's tools reference: "You keep working in the same session and Claude interjects when an event
 * arrives"). The cloud's machine asks Coder's Worker to start the turn that tells Coder (server.mjs wakeIdle, WAKE_PATH); here
 * the same look, with the same once-per-news rule, asks the desktop app instead, which asks the chat's page, which holds the
 * conversation and starts that turn (`wake: true`). `tell(chat)`: true when it was handed on. -> wakeIdle's fetch.
 */
export function localWakeFetch(tell) {
  return async (url, init) => {
    const h = (init && init.headers) || {};
    const chat = String(h["x-coder-chat"] || "");
    let ok = false;
    try { ok = CHAT_ID.test(chat) && (await tell(chat)) !== false; } catch { ok = false; }
    return { status: 200, json: async () => ({ woken: ok ? 1 : 0 }) };
  };
}

/**
 * THE BROWSER PANE, FOR CODER'S BROWSER TOOLS (2026-12-03; the reference app's desktop docs, "Preview your app"): the browser
 * hub coder-chrome.mjs drives, each step asked of the desktop app over this process's IPC channel (`ask`) and answered by
 * the Browser pane of the chat's folder (coder/desktop/browser-pane.js). No port, as everything here.
 */
// (GIF RECORDING, 2026-12-17: the pane takes the pictures (its "gifShot", the page as a PNG in the pixels of its screenshots)
// and the recording is kept here, with the cloud browser's caps and its GIF maker: coder-gif.mjs gifRecorder.)
export function makePaneHub(ask, { gifTick } = {}) {
  // (No frame of a page this chat may not use: coder-chrome.mjs says which, for the ones taken between steps too. 2026-12-22, BR1.)
  let holds = null, blocked = null;
  // (A frame in it of a blocked site is covered; an older app names no frames.)
  const shotOf = async (lane) => {
    const at = blocked ? await ask("cc", { op: "frameSites" }, lane).catch(() => null) : null, cover = at ? blocked(at.sites) : [];
    const r = await ask("cc", { op: "gifShot", ...(cover.length ? { cover } : {}) }, lane);
    return r && r.png && !(holds && await holds(r.urls, lane)) && !(blocked && blocked(r.pics).length) ? r.png : null;
  };
  const gif = gifRecorder((lane) => shotOf(lane), gifTick === undefined ? {} : { tick: gifTick });
  const hub = {
    act: (a, lane = 0) => ask("act", a || {}, lane),
    cc: async (op, a = {}, lane = 0) => {
      if (op === "closeAll") await gif("gifEndAll");
      if (/^gif/.test(String(op)) && op !== "gifPoint" && op !== "gifShot") { const r = await gif(op, a || {}, lane); if (r) return r; }
      return ask("cc", { ...(a || {}), op }, lane);
    },
    describe: (ref, lane = 0) => ask("describe", { ref: String(ref || "") }, lane),
    evaluate: (code, lane = 0) => ask("evaluate", { code: String(code || "") }, lane),
    running: () => ask("running", {}, 0),
    stage: (x) => ask("stage", x || {}, 0),
    holdFrames: (f, b) => { holds = typeof f === "function" ? f : null; blocked = typeof b === "function" ? b : null; },
    // THE PANE'S TABS (2026-12-17): this chat's tabs ({ tabs: [{ id, url, title }], sel, max }) and a new one, selected. An
    // older desktop app has neither: it answers "not a browser step", and coder-chrome.mjs then works with one tab.
    tabs: () => ask("tabs", {}, 0),
    newTab: () => ask("newTab", {}, 0),
    // A HELPER'S BROWSER (2026-12-22, O-BR3): the same pane, with tabs of its own (browser-pane.js), and the sites this chat already
    // allowed (coder-chrome.mjs chromeState). → its hub, whose `end` closes its tabs; null when the app is from before this.
    forHelper: async (id) => {
      const own = String(id || "").slice(0, 80);
      if (!own) return null;
      const h = makePaneHub((op, a, lane) => ask(op, a, lane, own), { gifTick }), t = await h.tabs().catch(() => null);
      if (!t || t.helper !== own) return null;
      return Object.assign(h, { siteOf: hub, forHelper: hub.forHelper, end: () => ask("endHelper", {}, 0, own).catch(() => {}) });
    },
  };
  return hub;
}
/**
 * THE OTHER CHATS, OVER THIS PROCESS'S IPC CHANNEL (2026-12-11): `ask(op, args)` → the desktop app's answer (desktop/local.js
 * peer): "list" → the other open chats' rows; "deliver" → the receiving chat's answer. 20 seconds at most.
 */
export function peerAsker(send, ms = 20_000) {
  const waiting = new Map();
  let n = 0;
  return {
    ask: (op, args) => new Promise((ok) => {
      const id = ++n;
      const t = setTimeout(() => { waiting.delete(id); ok(op === "list" ? [] : { ok: false, status: "refused", why: "Not delivered: the desktop app did not answer." }); }, ms);
      waiting.set(id, (v) => { clearTimeout(t); ok(v); });
      try { send({ type: "peer", id, op: String(op), args: args && typeof args === "object" ? args : {} }); } catch { clearTimeout(t); waiting.delete(id); ok(op === "list" ? [] : { ok: false, status: "refused", why: "Not delivered: the desktop app did not answer." }); }
    }),
    replies: (m) => { const w = waiting.get(m.id); if (w) { waiting.delete(m.id); w(m.value); } },
  };
}
/** `ask` over process.send: one step at a time per id, a minute at most. `replies` is handed each browserReply. */
export function paneAsker(send, ms = 60_000) {
  const waiting = new Map();
  let n = 0;
  const ask = (op, args, lane, helper = "") => new Promise((ok, no) => {
    const id = ++n;
    const t = setTimeout(() => { waiting.delete(id); no(new Error("the Browser pane did not answer")); }, ms);
    waiting.set(id, (m) => { clearTimeout(t); if (m.ok) ok(m.value); else no(new Error(String(m.error || "the Browser pane could not do that"))); });
    try { send({ type: "browser", id, op, args, lane, ...(helper ? { helper } : {}) }); } catch (e) { clearTimeout(t); waiting.delete(id); no(e); }
  });
  const replies = (m) => { const w = waiting.get(m.id); if (w) { waiting.delete(m.id); w(m); } };
  return { ask, replies };
}


/**
 * A SAVED ENVIRONMENT'S VARIABLES (2026-12-02; the desktop docs' "Set environment variables for local sessions": "Only
 * sessions you start from that environment get the variables", and "Desktop sets some variables itself … your sessions get
 * its value for those instead of yours"): over the person's own, never one the runner sets or drops itself.
 */
// (`launch`, 2026-12-11: the environment the app starts the chat with. The docs: "Claude Code ignores the value if that
// variable is already in the environment Desktop starts the session with", so a name already there keeps its own value.)
export function withEnvVars(cmdEnv, vars, launch = null) {
  const out = { ...cmdEnv };
  if (!vars || typeof vars !== "object" || Array.isArray(vars)) return out;
  const has = (k) => !!launch && typeof launch === "object" && Object.prototype.hasOwnProperty.call(launch, k);
  for (const [k, v] of Object.entries(vars)) {
    if (has(k) || !ENV_NAME.test(k) || typeof v !== "string" || LOCAL_ENV_DROP.includes(k) || /^(PATH|HOME|CODER_.*|ELECTRON_.*)$/.test(k)) continue;
    out[k] = v;
  }
  return out;
}

/**
 * THE SESSION'S OWN WORKTREE (2026-12-02; the desktop docs' "Run a session in its own worktree": "In a project that's a Git
 * repository, turn on Worktree before you start a session to run it in its own Git worktree, an isolated copy of the
 * project"; "Worktrees are stored in <project-root>/.claude/worktrees/ by default", here under Coder's own name,
 * <project-root>/.coder/worktrees/<name>, on a new branch worktree-<name> as the worktrees docs name it; ".worktreeinclude"
 * copies the gitignored files it lists, such as .env, into a new one). Made once and used again when the runner restarts.
 * Not a Git repository: null, and the session works in the folder itself. `run`: spawnSync, replaced in tests.
 */
/**
 * CODER'S WORKTREE FOLDERS NEVER SHOW AS UNTRACKED (2026-12-05, a live test: after a worktree was made, `git status` in the
 * person's project listed `.coder/`). The folder's line goes in the repository's own .git/info/exclude, never in the person's
 * .gitignore, once; only the worktrees folder, so a `.coder/settings.json` they want to commit is still seen. Best effort.
 */
export const WORKTREE_EXCLUDES = ["/.coder/worktrees/"];
export function excludeWorktreeDir(root, line, { run = spawnSync, env = process.env } = {}) {
  if (!WORKTREE_EXCLUDES.includes(line)) return false;
  try {
    const r = run("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: root, env, encoding: "utf8", timeout: 60_000, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const common = r && r.status === 0 ? String(r.stdout || "").trim() : "";
    if (!common || !isAbsolute(common)) return false;
    const file = join(common, "info", "exclude");
    let old = ""; try { old = readFileSync(file, "utf8"); } catch { old = ""; }
    if (old.split(/\r?\n/).includes(line)) return true;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, old + (old && !old.endsWith("\n") ? "\n" : "") + "# Coder's worktrees\n" + line + "\n");
    return true;
  } catch { return false; }
}
/**
 * THE DESKTOP WORKTREE SWITCH MAKES ITS WORKTREE THE WAY enter_worktree DOES (2026-12-08, the owner: match Claude Code). One
 * code path: coder-worktree.mjs enterNewScript, run in a shell at the project's root, so the switch gets the tool's guards (the
 * repository's own filter drivers turned off, its includeIf and Git LFS program keys refused, the identity check), the
 * worktree.baseRef, sparsePaths and symlinkDirectories settings, and the .worktreeinclude rules with the `**\/` rule. A linked
 * .coder or .coder/worktrees is refused with a plain error, before anything is made or reopened. The switch's own folder
 * (Settings > Worktree location) and branch prefix are passed in; its branch of an earlier run is checked out again.
 * `cfg`: the worktree settings (null: none; undefined: read from ~/.coder/settings.json, then the project's .coder/settings.json
 * and settings.local.json, as the tool's are). `shell`: the shell that runs the script.
 */
export function worktreeSettingsOf(root, home = homedir()) {
  let set = null;
  for (const f of [join(home, ".coder", "settings.json"), join(root, ".coder", "settings.json"), join(root, ".coder", "settings.local.json")]) {
    try { const j = JSON.parse(readFileSync(f, "utf8")); if (j && typeof j === "object" && j.worktree) set = worktreeSettingsFrom(j, set); } catch { /* none or unreadable */ }
  }
  return set;
}
export function worktreeDirCheck(root) {
  let d = root;
  for (const part of WORKTREE_DIR.split("/")) {
    d = join(d, part);
    let st = null; try { st = lstatSync(d); } catch { st = null; }
    if (!st) return "";
    if (st.isSymbolicLink()) return worktreeDirLinkText(d);
    let r = ""; try { r = realpathSync(d); } catch { r = "a folder that cannot be opened"; }
    if (r !== root && !r.startsWith(root + sep)) return worktreeDirOutsideText(d, r);
  }
  return "";
}
export function localWorktree(folder, name, { run = spawnSync, env = process.env, location = "", prefix = "", cfg = undefined, home = homedir(), shell = "", platform = process.platform } = {}) {
  if (!CHAT_ID.test(String(name || ""))) return null;
  const git = (args, cwd = folder) => { try { return run("git", args, { cwd, env, encoding: "utf8", timeout: 60_000, stdio: ["ignore", "pipe", "pipe"], windowsHide: true }); } catch { return null; } };
  const top = git(["rev-parse", "--show-toplevel"]);
  if (!top || top.status !== 0 || !String(top.stdout || "").trim()) return null;
  const root = realpathSync(String(top.stdout).trim());
  // (Settings > Worktree location: each project its own subfolder, <location>/<project>-<id>/<name>; a location inside the
  // project is ignored and the default used, as the docs say of the SSH worktree folder. Branch prefix: put before the branch.)
  const inside = location && (resolve(location) === root || resolve(location).startsWith(root + sep));
  const own = !(location && isAbsolute(location) && !inside);
  const dir = own ? join(root, ".coder", "worktrees", name) : join(resolve(location), basename(root) + "-" + createHash("sha256").update(root).digest("hex").slice(0, 8), name);
  const branch = (/^[A-Za-z0-9][A-Za-z0-9/._-]{0,59}$/.test(prefix) && !/\.\.|\/\/|\.lock$/.test(prefix) ? prefix : "") + "worktree-" + name;
  // (A linked .coder or .coder/worktrees: refused before anything is made, reopened or written. 2026-12-08.)
  if (own) { const bad = worktreeDirCheck(root); if (bad) throw new Error(bad); }
  // (Inside the project: its folder is kept out of the person's `git status`, an older chat's too.)
  if (dir.startsWith(root + sep)) excludeWorktreeDir(root, WORKTREE_EXCLUDES[0], { run, env });
  if (existsSync(join(dir, ".git"))) return { path: realpathSync(dir), branch, root, made: false };
  const set = cfg === undefined ? worktreeSettingsOf(root, home) : cfg;
  const script = "cd -- " + shq(root) + " || exit 3\n" + enterNewScript(name, { fresh: freshBase(set), cfg: set, dir: own ? "" : dir, branch, reuseBranch: true });
  // (ON WINDOWS THE SCRIPT GOES IN THE ENVIRONMENT, 2026-12-22: Git Bash reads its command line by other rules than the ones it was
  // written by, so this script's quotes fell apart, "unexpected EOF while looking for matching", and no chat or scheduled task
  // with the Worktree switch on could start.)
  const win = platform === "win32", args = win ? ["-c", "__cs=$CODER_WORKTREE_SCRIPT; unset CODER_WORKTREE_SCRIPT; eval \"$__cs\""] : ["-c", script];
  const sh = shell || (win ? (findGitBash({ env, exists: existsSync }).path || "bash") : "/bin/sh");
  let r = null; try { r = run(sh, args, { cwd: root, env: win ? { ...env, CODER_WORKTREE_SCRIPT: script } : env, encoding: "utf8", timeout: 120_000, stdio: ["ignore", "pipe", "pipe"], windowsHide: true }); } catch { r = null; }
  const m = markOf(r && r.stdout);
  if (!m || m.kind !== "OK") throw new Error("The worktree could not be made: " + (m && m.kind === "ERR" ? m.rest : String((r && (r.stderr || r.stdout)) || "git did not run").trim().split(/\r?\n/).pop()).slice(0, 300));
  return { path: realpathSync(dir), branch, root, made: true };
}

/** What a Mate here is told of the other Mates, its group and routines (mate-social.mjs checks each part again). */
const selfMore = (s) => ({ ...(Array.isArray(s.mates) ? { mates: s.mates.slice(0, 60) } : {}), ...(s.group && typeof s.group === "object" ? { group: { name: String(s.group.name || "").slice(0, 60) } } : {}), ...(Number.isFinite(s.left) ? { left: s.left } : {}), ...(s.routine && typeof s.routine === "object" ? { routine: s.routine } : {}), ...(s.run === true ? { run: true } : {}) });
/**
 * A TURN OF GLOOPY'S ON THIS COMPUTER (2026-12-24): what is changed in what the page sent. Its plugins, hooks, instructions,
 * personal settings and allow rules are Coder's, so they stay out; a Never of the person's own stays. Its folder's settings are
 * never trusted, as it can write them itself. It has no Manual or Auto: its Permissions page decides (2026-12-25).
 */
export function gloopyTurn(b, { dirs: dirs0 = [], places = [], home = "", platform = process.platform, folder = "" } = {}) {
  const r = b.rules && typeof b.rules === "object" ? b.rules : {}, g = b.gloopy && typeof b.gloopy === "object" ? b.gloopy : {};
  // ("Files outside its folder" on Never: its own folder only, the ones allowed before too.)
  const dirs = g.permissions && g.permissions.t_outside === "deny" ? [] : dirs0;
  const list = (x, n) => (Array.isArray(x) ? x : []).slice(0, n);
  return {
    pluginHooks: [], pluginAgents: [], pluginMonitors: [], pluginFiles: [], hooks: null, ownerSkills: [], mateSkills: Array.isArray(b.mateSkills) ? b.mateSkills : [], connectorSkills: [], failedPlugins: [], skillDirs: [], personalWorkflows: null, userSettings: null,
    // (The choices on Coder's own Permissions page too, 2026-12-28: they made a second card for each schedule, and a Never there stopped a Mate.)
    toolsPage: null,
    personal: "", personalRules: {}, shell: "", agent: undefined, secScan: false, goal: null, allowBypass: false, kind: "",
    prefs: { ...(b.prefs && b.prefs.autoMemoryOff === true ? { autoMemoryOff: true } : {}) },
    mode: "auto",
    rules: { allow: [], ask: [], deny: [...list(r.deny, 500), ...neverRules(places)], dirs: dirs.slice(), trust: false },
    gloopyHere: {
      coder: g.coder === true, places, home, platform, folder, dirs: dirs.slice(),
      permissions: g.permissions && typeof g.permissions === "object" ? g.permissions : null, browserRules: list(g.browserRules, 100), sites: list(g.sites, 200),
      savedLogins: list(g.savedLogins, 200), savedCards: list(g.savedCards, 20), contacts: list(g.contacts, 20), accounts: list(g.accounts, 10), finders: list(g.finders, 10), self: g.self && typeof g.self === "object" && typeof g.self.name === "string" && g.self.name ? { name: g.self.name.slice(0, 60), job: typeof g.self.job === "string" ? g.self.job.slice(0, 2000) : "", ...selfMore(g.self) } : null, zone: typeof b.ownerZone === "string" ? b.ownerZone.slice(0, 64) : "",
      // (The other Gloopys on this computer: each one makes another when asked, container/gloopy-agent.mjs new_gloopy.)
      others: g.self && typeof g.self === "object" && Array.isArray(g.self.others) ? list(g.self.others, 100).filter((x) => typeof x === "string").map((x) => x.slice(0, 60)) : null,
    },
    gloopy: undefined,
  };
}
/** The runner: `start({ folder, model, send })` makes the agent for the folder; `call` answers the app's requests. */
export async function makeLocalRunner({ folder, extra = [], vars = null, worktree = false, worktreeLocation = "", branchPrefix = "", network = null, readOnly = false, chat = "", model = null, send = null, env = process.env, memRoot, gitRoot, bgRoot, home = "", login = null, platform = process.platform, wake = null, wakeMs = LOCAL_WAKE_MS, fetchFn = fetch, spawn = undefined, browser = null, peer = null, sent = null, parkMs = 0, shells = null, fileExists = fileThere, gloopy = null, gloopyAllow = null, tmp = tmpdir() } = {}) {
  if (typeof folder !== "string" || !isAbsolute(folder)) throw new Error("not a folder");
  // (A MATE'S OWN FOLDER, kept by its real place, that is a link by now: whoever put it there chose what it leads to, not the person.)
  const mateMoved = () => (gloopy && typeof gloopy === "object" && !stillThere(folder, platform) ? "Mate's folder, " + folder + ", is a link to another place now, so Mate was not started. Put the folder back, or remove the link, then send your message again." : "");
  if (mateMoved()) throw new Error(mateMoved());
  const main = realpathSync(folder);
  if (!statSync(main).isDirectory()) throw new Error("not a folder");
  // (A saved environment's other folders: extra folders Coder may use, like additionalDirectories.)
  const extraDirs = (Array.isArray(extra) ? extra : []).filter((x) => typeof x === "string" && isAbsolute(x)).map((x) => { try { const r = realpathSync(x); return statSync(r).isDirectory() ? r : ""; } catch { return ""; } }).filter(Boolean).slice(0, 20);
  // (GLOOPY'S CHAT ON THIS COMPUTER, 2026-12-24, gloopy-local.mjs: the desktop app says so when it starts this runner, never the page. The
  // folder is Gloopy's own; `dirs` the folders the person always allows it, `guard` the app's own data folder.)
  const gl = gloopy && typeof gloopy === "object" ? { dirs: [], guard: Array.isArray(gloopy.guard) ? gloopy.guard.filter((x) => typeof x === "string") : [] } : null;
  const glDirs = (list) => { if (gl) gl.dirs = (Array.isArray(list) ? list : []).filter((x) => typeof x === "string" && isAbsolute(x)).slice(0, 50); };
  if (gl) glDirs(gloopy.dirs);
  const via = model ? localVia(model) : null;
  // (A MATE'S RUNNER SAYS IT IS ONE, 2026-12-26: its connectors are the Mates' own, not Coder's. src/coder-mcp.mjs MATE_HEADER.)
  if (via && gl) via.headers["x-coder-mate"] = "1";
  if (!send && !via) throw new Error("no way to reach Coder's model");
  // THE PERSON'S REAL HOME (2026-12-03): theirs, never the project folder.
  const realHome = home && isAbsolute(home) ? home : homedir();
  const settings = userSettings(realHome);
  const glPlaces = gl ? neverPlaces({ home: realHome, platform, guard: gl.guard, aliases: [(() => { try { return realpathSync(realHome); } catch { return ""; } })()] }) : [];
  // (Their login shell's variables, read once: `login` is given by a test; null reads them.)
  const loginVars = login && typeof login === "object" ? login : loginShellEnv({ shell: env.SHELL || "", platform, home: realHome, env });
  // (`fileExists`: how the shells are looked for, the real disk unless a test hides part of it.)
  const sh = localShell(platform, { ...env, ...loginVars }, fileExists, { cwd: process.cwd() });
  const startEnv = localUserEnv({ env, login: loginVars, settingsEnv: null, home: realHome, platform, shellPath: sh.path });
  const plainEnv = withEnvVars(localUserEnv({ env, login: loginVars, settingsEnv: settings.env, home: realHome, platform, shellPath: sh.path }), vars, startEnv);
  // The runner's own environment, for its calls to Coder's server: never a key either.
  const runEnv = { ...env, PATH: sh.path, CODER_LOCAL: "1" };
  delete runEnv.CODER_CONTROL_KEY; delete runEnv.XAI_API_KEY;
  // (WINDOWS looks for a program in the folder it is started in before the PATH; Coder's own programs, git above all, come from the PATH
  // only. For this process alone: the chat's commands keep the person's own setting. 2026-12-31.)
  if (platform === "win32") process.env.NoDefaultCurrentDirectoryInExePath = "1";
  // (READ ONLY: git starts nothing of the folder's, coder-quiet-git.mjs. 2026-12-31.)
  const cmdEnv = readOnly === true ? quietGitEnv(main, plainEnv) : plainEnv;
  const gitEnv = () => (readOnly === true ? quietGitEnv(real, plainEnv) : cmdEnv);
  // (WHAT THE CHAT STARTED WITH, by name: the app's environment, the login shell's and the saved environment's variables, not
  // the ones only ~/.claude/settings.json gives. The project's own `env` goes over the user's settings and under these:
  // server.mjs repoSettings' `launch`. 2026-12-05.)
  const launchNames = Object.keys(withEnvVars(startEnv, vars, startEnv));
  // (Worktree on: the session works in its own worktree of the project; not a Git repository, in the folder itself.)
  const wt = worktree === true ? localWorktree(main, chat || "", { env: cmdEnv, location: worktreeLocation, prefix: branchPrefix }) : null;
  const real = wt ? wt.path : main;
  const roots = memRoot && gitRoot && bgRoot ? { memRoot, gitRoot, bgRoot, memDir: join(memRoot, "memory") } : localDataRoots(realHome, real);
  // A PRIVATE CHAT (2026-12-19, coder-private.mjs): what a turn needs while the chat is open (its plans, to-dos, long output,
  // attached pictures, helpers' notes, undo snapshots) goes in a temporary folder of its own, `<tmp>/coder-private-<chat>`,
  // never in the project's lasting folder; it is deleted when the runner closes (and by the desktop app when it stops the
  // chat or starts). No transcript is written at all (server.mjs). The project's MCP choices and /memory stay the project's.
  const priv = isPrivateChat(chat);
  const privDir = priv ? privateDirFor(tmp, chat) : "";
  const work = priv ? { memRoot: privDir, gitRoot: join(privDir, "git"), bgRoot: join(privDir, "background"), memDir: join(privDir, "memory") } : roots;
  if (priv) for (const d of Object.values(work)) mkdirSync(d, { recursive: true, mode: 0o700 });
  // (`shellUnset`: nothing gave a $SHELL, so the /bin/bash the commands' environment gets is Coder's stand-in, not the
  // person's choice: the shell is then looked for, zsh first. server.mjs's pickLocalShell, 2026-12-05.)
  const shellUnset = ![env.SHELL, loginVars.SHELL, settings.env && settings.env.SHELL, vars && vars.SHELL].some((v) => typeof v === "string" && v);
  // (`shells`, a test's stand-in for what was found; else looked up here, once. coder-winshell.mjs.)
  const info = { ...computerInfo(platform, cmdEnv.SHELL || ""), ...(readOnly === true ? { projectTrusted: false } : {}), bypass: false, shellUnset, shells: shells && typeof shells === "object" ? shells : localShells(platform, cmdEnv, fileExists, { sh }) };
  const S = await import("./server.mjs");
  const { createApp } = S;
  // (THE OWNER'S OTHER CHATS ON THIS COMPUTER, 2026-12-11: listed and messaged through the desktop app, coder-chatmsg.mjs.)
  if (typeof peer === "function") S.setChatPeer(peer);
  // (send_user_file's paths, for the desktop app's list of what this chat sent: desktop/sent-files.js. 2026-12-17.)
  if (typeof sent === "function") S.setFileSent(sent);
  // THE PERSON'S PLUGINS AND MCP SERVERS (2026-12-02): read before each message (plugins), and the servers kept running for
  // the runner's life, started again when their configuration changes (local-mcp.mjs). The account's connectors from Coder's
  // Settings come through Coder's Worker with the same sign-in as the AI calls (accountConnectors).
  let plugins = { plugins: [], ownerSkills: [], pluginHooks: [], pluginAgents: [], pluginFiles: [], roots: [] };
  const readPlugins = () => { try { plugins = localPlugins(realHome, real); } catch { /* as before */ } setLocalPluginHomes(plugins.roots); return plugins; };
  // THE ACCOUNT'S PLUGINS, WHOLE (2026-12-09, as Claude Code loads synced plugins: changelog 6675, 8222): their hooks, agents
  // and local-command connectors too, not only their skills, as "<name>@synced"; their files unpacked under
  // ~/.coder/plugins/synced/. This computer's switches (~/.coder/settings.json syncAccountPlugins, "<name>@synced": false)
  // are read again each time; a plugin of this computer with the same name wins (local-plugins.mjs syncedParts).
  let synced = { pluginHooks: [], pluginAgents: [], pluginFiles: [], plugins: [], names: [] };
  const acctParts = via ? accountPluginParts(via, fetchFn) : null;
  const localNames = () => plugins.plugins.flatMap((x) => [x.plugin, String(x.id).split("@")[0]]);
  // (`fresh` false, a turn's own read, 2026-12-14: the parts already fetched, read again from this computer only; the Worker
  // is asked once, then again only on a change or after a turn: loadAccount below.)
  let partsKept = null;
  // (What each unpacked account plugin holds, for its skills, and what went wrong with one, for the Skills page: before, one whose
  // files could not be fetched was left out without a word. One that just failed is not tried again before every message.)
  let syncedRead = [], syncedTrouble = [];
  const unpackFailed = new Map();
  const readSynced = async (fresh = true) => {
    if (!acctParts) return synced;
    try {
      const parts = fresh || !partsKept ? (partsKept = await acctParts.get()) : partsKept, opts = { home: realHome, sync: pluginSyncFor(realHome), localNames: localNames() };
      const pre = syncedParts(parts, opts);
      if (pre.unpack.length || (parts && parts.real)) {
        const wait = (f) => !fresh && Date.now() - ((unpackFailed.get(f.key) || {}).at || 0) < UNPACK_RETRY_MS;
        const others = othersDataFolders(realHome, String((parts && parts.account) || ""), pre.dataFolders);
        const failed = await ensurePluginFiles(pre.unpack.filter((f) => !wait(f)), zipFetcher(via, fetchFn), { home: syncedHome(realHome), map: (x) => toSyncedPaths(x, realHome), keep: [...((parts && parts.keepData) || []), ...pre.dataFolders, ...others], clean: !!(parts && parts.real) && !pre.unpack.some(wait) }).catch(() => []);
        for (const f of pre.unpack) if (!wait(f)) { const bad = failed.find((x) => x.id === f.id); if (bad) unpackFailed.set(f.key, { at: Date.now(), text: "Plugin " + syncedName(f.id) + ": its files could not be put on this computer (" + bad.error + "), so its scripts and connectors may not work. It is tried again." }); else unpackFailed.delete(f.key); }
      }
      const read = new Map();
      for (const f of (parts && Array.isArray(parts.files) ? parts.files : [])) {
        if (!f || typeof f.id !== "string") continue;
        const root = toSyncedPaths(String(f.root || ""), realHome);
        if (!existsSync(join(root, ".coder-unpacked"))) continue;
        try { read.set(root, { id: f.id, parts: readPlugin(realHome, syncedName(f.id) + "@synced", root, { dataDir: toSyncedPaths(String(f.data || ""), realHome), options: f.options || null, entry: f.entry || null, starts: f.starts || null }) }); } catch { /* the Worker's copy */ }
      }
      synced = syncedParts(parts, { ...opts, readUnpacked: (root) => (read.has(root) ? unpackedServers(read.get(root).parts) : {}), readMonitors: (root) => { const p = read.has(root) ? read.get(root).parts : null; return p ? { monitors: p.monitors, errors: p.monitorErrors } : null; } });
      syncedRead = synced.pluginFiles.map((f) => read.get(f.root)).filter(Boolean);
      const keys = new Set(pre.unpack.map((f) => f.key));
      syncedTrouble = [...[...unpackFailed].filter(([k]) => keys.has(k)).map(([, v]) => v.text), ...syncedRead.flatMap((r) => [...(r.parts.issues || []).map((t) => "Plugin " + r.parts.plugin + ": " + t), ...(r.parts.skillIssues || []).map(skillIssueText)])].filter(Boolean).slice(0, 30);
      // (Their language servers, for the keeper: local-plugins.mjs writeSyncedLspIndex. 2026-12-09.)
      writeSyncedLspIndex(realHome, synced.pluginFiles);
    } catch { /* as before */ }
    return synced;
  };
  // (list_plugins in this chat: this computer's plugins, on and off, and its switches for the account's.)
  setLocalPluginList(() => ({ local: localPluginRows(realHome, real), sync: pluginSyncFor(realHome), loaded: synced.names }));
  const { connectorCaller, connectorHookCaller } = await import("./coder-agent.mjs");
  const mcp = makeLocalMcp({ home: realHome, folder: real, env: cmdEnv, choicesFile: join(roots.memRoot, "mcp-choices.json"), plugins: () => [...plugins.plugins, ...synced.plugins], platform, fetchFn, ...(spawn ? { spawn } : {}), account: via ? accountConnectors(via, fetchFn, { caller: connectorCaller(via, fetchFn, { roots: [real] }), extra: () => { const sy = pluginSyncFor(realHome); return sy.all === false ? { syncedOff: "all" } : sy.off.length ? { syncedOff: sy.off } : {}; } }) : null, accountHook: via ? connectorHookCaller(via, fetchFn) : null, bundled: { node: String(env.CODER_BUNDLED_NODE_BIN || ""), uv: String(env.CODER_BUNDLED_UV_BIN || "") }, clientDocUrl: localClientDocUrl(via), accountOnly: !!gl });
  // (THE ACCOUNT'S SKILLS, 2026-12-06: "Yours" and the account plugins', fetched for each turn and for the Skills page's list,
  // then put after this computer's own plugin skills: withLocalOwnerSkills. Live check: /explain-code was "Unknown command".)
  const acctSkills = via && !gloopy ? accountSkills(via, fetchFn, {}) : null;
  // (The files of the person's own skills: ~/.coder/skill-files, asked for with this computer's sign-in when a skill is loaded. 2026-12-27.)
  const ownSkillFiles = acctSkills && !readOnly ? { store: makeSkillFiles({ root: join(realHome, ".coder", "skill-files") }), file: localSkillFetcher(via, fetchFn) } : null;
  // (A MATE'S SKILLS ARE ITS OWN, 2026-12-26, mate-skills.mjs: not Coder's, nor a plugin's. Kept like the account's other lists; their files
  // in ~/.coder/mate-skills. An older Worker has none.)
  const mateSkills = gl && via && !readOnly ? accountMateSkills(via, fetchFn) : null;
  const mateStore = mateSkills ? makeSkillFiles({ root: join(realHome, ".coder", "mate-skills") }) : null;
  const mateSkillsNow = async () => { const { list, fresh } = await mateSkills.look(); if (fresh) try { mateStore.clean(cleanMateSkills(list)); } catch { /* the next look's */ } return list; };
  if (gl) try { skillRunner.sweepSkillTemp(); } catch { /* best effort */ }
  let skillsKept = null;
  const ownerSkillsNow = async (fresh = true) => withLocalOwnerSkills(plugins.ownerSkills, withUnpackedSkills(syncedSkills(acctSkills ? (fresh || !skillsKept ? (skillsKept = await acctSkills.get()) : skillsKept) : [], pluginSyncFor(realHome), localNames(), accountPluginNames(partsKept)), syncedRead, realHome));
  // THE ACCOUNT'S PLUGINS, CONNECTORS AND SKILLS, LOADED ONCE AND KEPT (2026-12-14; measured in the real app: the three Worker
  // fetches before every turn took 1.2 to 2.6 s). Claude Code loads them at the session's start and loads them again only on
  // a change (/reload-plugins once the plugin menu closes, its skill folders watched, an MCP server's list_changed). Here:
  //  - the runner's first turn loads them (the skills and the plugins' parts at the same time, then the connectors);
  //  - a turn after that uses the copy kept, and never waits for the Worker, except for a reload the page asked for when you
  //    changed your plugins, connectors or skills (/state?reload=1), at most RELOAD_WAIT_MS;
  //  - after each turn they are fetched again in the background, so a change made on another device is picked up;
  //  - this computer's own plugins, skill files and MCP settings are still read from the disk before each turn, and a local
  //    server's list_changed refreshes its tools (local-mcp.mjs watch).
  let acctBusy = null, acctQueued = null, acctChange = null;
  const loadAccountOnce = async () => {
    await Promise.all([readSynced(true).catch(() => null), acctSkills ? ownerSkillsNow(true).catch(() => null) : null, mateSkills ? mateSkillsNow().catch(() => null) : null]);
    // (The connectors once a turn's own look has read this computer's servers first, so a web one of this computer still hides
    // the account's at the same address: the first turn's mcp.sync fetches them itself.)
    if (mcp.accountLoaded()) await mcp.refreshAccount().catch(() => null);
  };
  // (One load at a time; a load asked for while one runs starts after it, so what it brings is newer than the ask.)
  const loadAccount = () => {
    if (!acctBusy) { acctBusy = loadAccountOnce().finally(() => { acctBusy = null; }); return acctBusy; }
    if (!acctQueued) acctQueued = acctBusy.catch(() => null).then(() => { acctQueued = null; return loadAccount(); });
    return acctQueued;
  };
  // (Not loaded while the server could not be reached: the next message asks again. A first message sent with no internet left the one after it,
  // with internet, without the person's skills and plugins. 2026-12-31.)
  let acctLoaded = false; const acctThere = () => !acctSkills || acctSkills.real;
  const accountForTurn = async () => {
    if (!acctLoaded) { await loadAccount(); acctLoaded = acctThere(); return; }
    if (acctChange) await withinMs(acctChange, RELOAD_WAIT_MS);
  };
  const accountChanged = () => { const p = loadAccount().catch(() => null); acctChange = p; p.then(() => { if (acctChange === p) acctChange = null; acctLoaded = acctThere(); }); acctLoaded = true; return p; };
  // (The wake's look, every wakeMs, for the chats this runner started a turn for: noteWake below.)
  let wakeTimer = null;
  if (typeof wake === "function") {
    const fetchWake = localWakeFetch(wake);
    wakeTimer = setInterval(() => { try { S.checkJobs(); S.wakeIdle(fetchWake); } catch { /* next time */ } }, Math.max(50, Number(wakeMs) || LOCAL_WAKE_MS));
    if (typeof wakeTimer.unref === "function") wakeTimer.unref();
  }
  // (A running monitor's lines, every 200 ms, as on the cloud machine: read only at each look or step, a busy one's lines came
  // as one event cut at 3,000 characters, and one that printed without end was never stopped.)
  const monitorTimer = setInterval(() => { try { S.readMonitors(); } catch { /* next time */ } }, S.MONITOR_BATCH_MS);
  if (typeof monitorTimer.unref === "function") monitorTimer.unref();
  // (The optional sandbox for the AI's shell commands, off unless the person's settings turn it on: coder-local-sandbox.mjs.)
  // (The chat's own added folders are writable inside it: "any directories you've added with `--add-dir`, `/add-dir`". 2026-12-05.)
  // (A SAVED ENVIRONMENT'S NETWORK ACCESS, 2026-12-14: Limited or None turns the sandbox on for this chat with only its sites,
  // and limits the web tools; Full (or none given) is as before. coder-envnet.mjs.)
  const net = setEnvNet(network);
  // (READ ONLY, 2026-12-19, coder-readonly.mjs: the folder was answered "Read only"; the desktop app says so in `init`.)
  const ro = setReadOnlyChat(readOnly === true);
  // The folders added to the chat, and the Working folders of its rules as the last message brought them: their skills and helpers are the
  // chat's, so the / list and /agents have them too. (The list left the second kind out, and one typed was then not run. 2026-12-31.)
  const addedNow = async () => [...new Set([...extraDirs, ...(await S.extraDirsOf(info.workDirs, realHome).catch(() => []))])].filter((d) => d !== real);
  const box = makeLocalSandbox({ folder: real, home: realHome, platform, env: cmdEnv, cmdEnv, extraDirs, net: () => envNet() });
  S.setLocalSandbox(box);
  // (Auto mode's checker is told it judges actions on the person's own computer: coder-checker.mjs.)
  setCheckerLocal(true);
  // (Each chat's checkpoints, kept in the project's lasting folder: local-checkpoints.mjs. 2026-12-02.)
  const cps = new Map();
  // (The retention sweep as the runner starts, Claude Code's "background sweep after a session starts": chats whose snapshots
  // were last saved over 30 days ago, or cleanupPeriodDays, lose them. local-checkpoints.mjs. 2026-12-08.)
  try { sweepOldCheckpoints({ root: roots.memRoot, days: cleanupDaysFrom({ home: realHome, folder: real }), skip: chat ? [String(chat)] : [] }); } catch { /* best effort */ }
  const cpOf = (chat) => {
    if (!CHAT_ID.test(String(chat || ""))) return null;
    if (!cps.has(chat)) { try { cps.set(chat, makeCheckpoints({ root: work.memRoot, folder: real, chat, platform, own: (full) => leftByUndo(full, { memDir: [work.memDir, roots.memDir], bases: [work.memRoot, roots.memRoot] }) })); } catch { return null; } }
    return cps.get(chat);
  };
  const app = createApp({ ...LOCAL_OFF, ...LOCAL_ON, root: dirname(real), localDir: real, localCheckpoints: cpOf, localMcp: ro ? null : mcp, ownSkillFiles, home: realHome, env: runEnv, localEnv: cmdEnv, localLaunch: launchNames, localInfo: info, ...(gl && typeof gloopyAllow === "function" ? { gloopyAllow } : {}), ...(mateSkills ? { mateSkillsHere: { store: mateStore, run: skillRunner, list: mateSkillsNow, file: mateSkills.file, used: mateSkills.used } } : {}), ...work, send: send || coderSend(runEnv, { via }), ...(via ? { localServer: envCaller(via, fetchFn) } : {}), previewHub: browser, ...(parkMs > 0 ? { parkMs } : {}), onTurnEnd: () => { if (acctLoaded) loadAccount().catch(() => null); } });
  return {
    folder: real, main, worktree: wt, extra: extraDirs, shell: sh.shell, home: realHome, roots, work, private: priv, env: cmdEnv, mcp, sandbox: box, net: net ? net.mode : "full", readOnly: ro,
    close() { if (wakeTimer) clearInterval(wakeTimer); wakeTimer = null; clearInterval(monitorTimer); box.close(); return Promise.resolve(mcp.close()).finally(() => { if (privDir) dropPrivateDir(privDir); }); },
    // (EVERY COMMAND THIS RUNNER STARTED, ENDED: when the app quits or stops this runner. Each runs in a process group of
    // its own, so ending the runner alone left a dev server running after the app was closed. 2026-12-04.)
    endCommands() { try { return S.endAllCommands("SIGKILL"); } catch { return 0; } },
    // (THE CHAT'S SESSIONEND HOOKS, 2026-12-22: only the paused cloud machines ran them, as they stopped, so on a person's own
    // computer they never ran. Claude Code: "Runs when a Claude Code session ends", here as its runner ends: endOnExit.)
    sessionEnd(reason = "other") { return typeof app.sessionEnd === "function" ? app.sessionEnd(reason) : Promise.resolve(0); },
    sessionEndMs() { try { return typeof app.sessionEndMs === "function" ? app.sessionEndMs() : 0; } catch { return 0; } },
    /** The folders the person trusted on this computer, as the app says them before each message (coder-listed-dirs.mjs). */
    gloopyDirs(list) { glDirs(list); },
    gloopy: !!gl,
    trustedDirs(list) { info.trustedDirs = (Array.isArray(list) ? list : []).filter((x) => typeof x === "string").slice(0, 200); },
    // A fresh sign-in token from the page (they last an hour): the same address, new headers, in memory.
    renew(m) { const v = localVia(m); if (!v || !via || v.url !== via.url) return false; Object.assign(via.headers, v.headers); return true; },
    async call(method, path, body) {
      const p = String(path || "").split("?")[0];
      if (!LOCAL_PATHS.has(p)) return { status: 403, body: { error: "not allowed" } };
      // READ ONLY (2026-12-19): no server of the folder's starts (/mcp lists none), nothing is saved
      // to the folder, the person's own ! commands don't run, and Bypass permissions is refused (Claude Code's --restricted).
      if (ro) {
        if (p === "/mcp") return { status: 200, body: { servers: [], readOnly: true } };
        if (READ_ONLY_REFUSED_PATHS.includes(p) || (p === "/state" && /[?&]sandbox=(save|test)(?:&|$)/.test(String(path || "")))) return { status: 403, body: { ok: false, error: READ_ONLY_WHY, why: READ_ONLY_WHY } };
        if (p === "/turn" && body && typeof body.shell === "string" && body.shell.trim()) return { status: 400, body: { ok: false, error: "Commands don't run in a read-only folder. " + READ_ONLY_TRUST } };
        if (p === "/mode" && body && body.mode === "bypassPermissions") return { status: 400, body: { ok: false, why: "Bypass permissions is not allowed in a read-only folder" } };
      }
      // (The Changes card and its diff: the person's own git in the folder, read only, local-git.mjs. 2026-12-02.)
      if (GIT_PATHS.includes(p)) return localGit(p, body, { cwd: real, env: gitEnv(), quiet: ro });
      // (REWIND'S CHECKPOINTS, 2026-12-02: the list, and Restore code; the conversation itself is the page's.)
      if (CHECKPOINT_PATHS.includes(p)) return checkpointCall(cpOf, p, method, path, body);
      // (A workflow saved to the personal location: ~/.claude/workflows/<name>.js on this computer, the reference's place;
      // the service checks the run's script and gives it back. 2026-12-03.)
      if (p === "/wfsave" && body && body.personal === true) {
        const pv = await callIn(app, { method, path, body }).catch(() => null);
        const pb = pv && pv.body;
        if (!pb || pb.ok !== true || typeof pb.script !== "string") return pv || { status: 200, body: { ok: false, why: "it could not be saved" } };
        let r; try { r = saveWorkflowScript(realHome, pb.script, { lstat: (f) => { try { return { symlink: lstatSync(f).isSymbolicLink() }; } catch { return null; } }, mkdir: (f) => mkdirSync(f, { recursive: true }), write: (f, t) => writeFileSync(f, t) }); } catch (e) { r = { error: "it could not be written: " + String(e && e.message || e).slice(0, 200) }; }
        return { status: 200, body: r.error ? { ok: false, why: r.error } : { ok: true, name: r.name, path: r.path, personal: true } };
      }
      if (p === "/plan") return planCall({ memRoot: work.memRoot, env: cmdEnv, platform }, body);
      if (p === "/memory") return memoryCall({ home: realHome, folder: real, memDir: roots.memDir }, method, body);
      // (YOUR PLUGINS, CONNECTORS OR SKILLS CHANGED on Coder's pages, 2026-12-14: the page says so, and the account's part is
      // loaded again now, in the background; the next turn uses it. Asked as /state?reload=1, which every installed desktop
      // app passes on.)
      // (ONLY THE CONNECTORS A TASK WAS GIVEN, 2026-12-27: said before the run's first turn, so none of the others is ever started, and
      // again with each turn. The answer says it is held to them; code from before that day answers something else, and the page then
      // doesn't start the run. Asked as POST /state?only=1, which every installed desktop app passes on.)
      if (p === "/state" && /[?&]only=1(?:&|$)/.test(String(path || ""))) { const list = body && Array.isArray(body.onlyConnectors) ? body.onlyConnectors : null; if (list) await mcp.setOnly(list); return { status: 200, body: { ok: true, onlyConnectors: !!list, tellWhen: true } }; }
      if (p === "/state" && /[?&]reload=1(?:&|$)/.test(String(path || ""))) { accountChanged(); return { status: 200, body: { ok: true, reloading: true } }; }
      // (THE CHAT'S TITLE AND SAVED CONVERSATION FROM THE PAGE, live test 2026-12-17: after the app restarted, the other chats
      // saw this one as "(unnamed chat)" and read_chat as "(none yet)" until its first turn. server.mjs chatMetaFromPage. Asked
      // as POST /state?peermeta=1, which every installed desktop app passes on.)
      if (p === "/state" && /[?&]peermeta=1(?:&|$)/.test(String(path || ""))) {
        const pj = String((body && body.project) || "");
        if (!CHAT_ID.test(pj) || method !== "POST") return { status: 400, body: { ok: false, error: "bad request" } };
        return { status: 200, body: S.chatMetaFromPage(pj, body, real) };
      }
      // (A MESSAGE FROM ANOTHER CHAT WAKES THIS ONE, live test 2026-12-17: the wake's look covered only the chats this runner had
      // started a turn for, so after the app restarted a message to an idle chat that was not on screen was delivered and never
      // read: no turn started there. The chat is looked at from the first message on, as after a turn.)
      if (p === "/peerin" && typeof wake === "function" && CHAT_ID.test(String((body && body.project) || "")) && !S.WAKES.has(String(body.project))) S.noteWake(String(body.project), { url: LOCAL_WAKE_URL, chat: String(body.project), turn: "", pass: "local" });
      // (/output-style AND SETTINGS, GENERAL'S "Output style", 2026-12-15: the styles this chat can pick and the one in use
      // (GET /state?styles=1), or the owner's pick saved to the folder's .coder/settings.local.json (POST /state?styles=save,
      // { style }), as the reference's command and menus save it. No turn and no model call. Asked through /state, which every
      // installed desktop app passes on.)
      { const sq = p === "/state" ? /[?&]styles=(1|save)(?:&|$)/.exec(String(path || "")) : null;
        if (sq) {
          readPlugins();
          const pl = [...plugins.pluginFiles, ...synced.pluginFiles];
          if (sq[1] === "save") {
            const want = String((body && body.style) || "").trim();
            const list = readOutputStyles({ folder: real, home: realHome, plugins: pl });
            const hit = findStyle(list, want, { anyCase: true });
            if (!hit) return { status: 200, body: { ok: false, why: "No output style is called " + want.slice(0, 100) + ". Type /output-style to see them." } };
            const r = saveOutputStyle({ folder: real, name: hit === list[0] ? "default" : hit.name });
            return { status: 200, body: r.ok ? { ...outputStylesView({ folder: real, home: realHome, plugins: pl }), saved: hit.name, file: r.file } : { ok: false, why: r.said } };
          }
          return { status: 200, body: outputStylesView({ folder: real, home: realHome, plugins: pl }) };
        } }
      // (THE HELPER TYPES FOR /agents AND THE @ LIST, 2026-12-22: read from the files now, the person's own, the folder's, the added
      // folders' and the plugins', with those not used and why. The page knew them only from a chat's first message, called the
      // person's own the project's, and never said that a file was skipped. No turn and no model call.)
      if (p === "/state" && /[?&]helpers=1(?:&|$)/.test(String(path || ""))) {
        readPlugins();
        const added = await addedNow(), listed = await listedSkillDirs({ root: real, files: S.repoSettingsFiles(real), projectTrusted: info.projectTrusted !== false, trusted: info.trustedDirs, roots: [real, ...added], realDirs: (l) => S.extraDirsOf(l, realHome), env: cmdEnv }).catch(() => ({ dirs: [] }));
        return { status: 200, body: { ok: true, ...agentsView(readAgentFiles({ cwd: real, home: realHome, added: [...added, ...listed.dirs] }), [...plugins.pluginAgents, ...synced.pluginAgents]) } };
      }
      // (THE @ LIST: the folder's files. Also asked as /state?files=1, which the desktop apps installed before 2026-12-04
      // pass on: their list of allowed paths has no /files.)
      if (p === "/files" || (p === "/state" && /[?&]files=1(?:&|$)/.test(String(path || "")))) return { status: 200, body: { ok: true, ...localFileList(real, { env: gitEnv() }) } };
      // (THE SKILLS PAGE'S LIST, 2026-12-06: the folder's, the person's own ~/.claude ones (marked personal) and the plugins',
      // read now from the disk, as the turn reads them; no turn and no model call. Also asked as /state?skills=1, which a
      // desktop app installed before that day passes on. Live check: a chat started before the list said where each skill
      // comes from left the page guessing.)
      if ((p === "/state" && /[?&]skills=1(?:&|$)/.test(String(path || "")))) {
        readPlugins();
        let list = [];
        // (The account's plugins first, so their skills are read whole from their files: withUnpackedSkills. 2026-12-22.)
        await withinMs(readSynced(), MCP_PAGE_MS / 2);
        const own = await ownerSkillsNow();
        // (And those of the trusted folders the project's own .coder/settings.local.json lists. 2026-12-22.)
        const added = await addedNow(), listed = await listedSkillDirs({ root: real, files: S.repoSettingsFiles(real), projectTrusted: info.projectTrusted !== false, trusted: info.trustedDirs, roots: [real, ...added], realDirs: (l) => S.extraDirsOf(l, realHome), env: cmdEnv }).catch(() => ({ dirs: [], left: [] }));
        try { list = withOwnerSkills(S.chatSkills(real, [...added, ...listed.dirs]), own); } catch { list = []; }
        // (And those a file of this chat brought from its own folder: they stay, coder-agent.mjs skillsTouched. 2026-12-31.)
        { const by = S.SKILL_FILES.get(String(chat || (model && model.chat) || "")) || [], roots = by.length ? nestedSkillRoots(real) : [], had = new Set(); for (const f of by) try { list = [...list, ...nestedSkillsFor(real, f, roots, had, list).skills]; } catch { /* without them */ } }
        // (What did not load, or loaded with a warning: the reference's /status list of broken skill and command files, its
        // name-refused and duplicate-name notices, and a plugin that could not be loaded. 2026-12-09.)
        let issues = [];
        try { issues = [...skillIssues(real, { home: realHome }), ...(plugins.skillIssues || [])].map(skillIssueText).filter(Boolean); } catch { issues = []; }
        issues.push(...listed.left.map(listedLeftText));
        for (const f of Array.isArray(plugins.failed) ? plugins.failed : []) issues.push("Plugin " + f.plugin + " could not be loaded (" + f.why + "), so its skills are not available.");
        for (const f of Array.isArray(plugins.pluginIssues) ? plugins.pluginIssues : []) issues.push("Plugin " + f.plugin + ": " + f.text);
        issues.push(...syncedTrouble);
        return { status: 200, body: { ok: true, skills: skillEventList(list, real, undefined, { home: realHome }).slice(0, SKILLS_MAX), ...(issues.length ? { issues: issues.slice(0, 50) } : {}) } };
      }
      // (THE SANDBOX PANEL'S THREE ROUTES, 2026-12-05: sandboxCall. Also asked as /state?sandbox=1, =save and =test, which a
      // desktop app installed before that day passes on: its own list of allowed paths has no /sandbox.)
      { const sq = p === "/state" ? /[?&]sandbox=(1|save|test)(?:&|$)/.exec(String(path || "")) : null;
        if (p === "/sandbox" || p === "/sandbox/test" || sq) return sandboxCall({ box, home: realHome, folder: real, platform, net: envNet() }, sq && sq[1] !== "1" ? "POST" : method, sq ? (sq[1] === "test" ? "/sandbox/test" : "/sandbox") : p, body); }
      // (/mcp: GET the servers' status, read again first; POST { action, server } one of /mcp's choices. 2026-12-02.)
      if (p === "/mcp") {
        readPlugins();
        // (A RUNNER JUST STARTED, 2026-12-11, live: the Connectors page right after the app starts, its chat not opened yet,
        // gave "no answer". The page starts the chat's runner, then asks; a fresh runner first fetches the account's plugins
        // and connects every server, which can take longer than the app waits (60 s). The page's ask is answered within
        // MCP_PAGE_MS; what is still connecting goes on and shows as "Connecting…".)
        await withinMs(readSynced(), MCP_PAGE_MS / 2);
        // (The folder's trust when the caller says it, as a turn does; else the last turn's.)
        { const tq = /[?&]trust=([01])(?:&|$)/.exec(String(path || "")); if (body && typeof body.trust === "boolean") mcp.setTrusted(body.trust); else if (tq) mcp.setTrusted(tq[1] === "1"); }
        if (method === "POST") { const r = await mcp.act(body || {}); return { status: r.ok ? 200 : 400, body: { ...r, servers: mcp.status() } }; }
        // (?pending=1: only the folder's shared servers still waiting for approval, read without starting any, for the
        // question a chat asks once before its first message. 2026-12-09.)
        if (/[?&]pending=1(?:&|$)/.test(String(path || ""))) return { status: 200, body: { pending: mcp.pending() } };
        const all = await withinMs(mcp.sync(), MCP_PAGE_MS);
        return { status: 200, body: { servers: Array.isArray(all) ? all : mcp.status() } };
      }
      // (Every turn: no repository and no Coder git, but not "no repository" either: `local` turns off only the cloud-only
      // GitHub tools, so worktrees work in the person's own git folder; the chat's own mode; the person's ~/.claude settings,
      // instructions and rules read again, as Claude Code re-reads changed settings; PowerShell when there is no bash.)
      let b = body;
      if (p === "/turn" && body && typeof body === "object") {
        if (Array.isArray(body.onlyConnectors)) await mcp.setOnly(body.onlyConnectors); // (before anything of them is read or started)
        const now = userSettings(realHome), mine = userInstructions(realHome);
        // (A MATE'S SKILLS, LOOKED AT AGAIN FOR EACH MESSAGE: one made, changed or switched off on the Skills page a moment ago counts for this one,
        // from any device. It is one small question, asked beside the rest; one that is slow doesn't hold the message.)
        const mateLook = mateSkills && acctLoaded ? mateSkillsNow().catch(() => null) : null;
        // (The person's plugins and MCP servers, as they are now: their tools, notes and failures go with the turn.)
        // (The account's part as loaded and kept, not fetched again before the turn: accountForTurn.)
        readPlugins();
        // (Read only: the account's plugins and connectors are not loaded, and no server is started. 2026-12-19.)
        if (!ro) {
          await accountForTurn();
          await readSynced(false);
          // (Folder trust for the folder's connector approvals and headersHelper: "Trust this folder's settings", 2026-12-09.)
          mcp.setTrusted(!!(body.rules && body.rules.trust === true));
          // (A SERVER SLOW TO START DOES NOT HOLD THE MESSAGE, 2026-12-22, CN14; Claude Code connects its servers in the background, and
          // waits at most five seconds where it waits at all, MCP_CONNECT_TIMEOUT_MS: until then a server that never answered held
          // the first message for half a minute, a web one for two. One that connects later is offered in the same turn.)
          const waitMs = Number(cmdEnv.MCP_CONNECT_TIMEOUT_MS);
          await withinMs(mcp.sync({ account: false }).catch(() => null), Number.isFinite(waitMs) && waitMs >= 0 && String(cmdEnv.MCP_CONNECT_TIMEOUT_MS || "").trim() ? waitMs : MCP_TURN_MS);
        }
        const acct = mcp.account() || {};
        const ownSkills = await ownerSkillsNow(false);
        info.bypass = bypassAllowed(body.allowBypass, now);
        info.projectTrusted = !ro && !!(body.rules && body.rules.trust === true);
        info.workDirs = !ro && body.rules && Array.isArray(body.rules.dirs) ? body.rules.dirs : [];
        // (The chat's own scratch folder, there before its first command: coder-tools.mjs SCRATCH. Cleared by a restart of the
        // computer or its own tidy-up, so made again each turn.)
        if (process.env.CODER_SCRATCH && SCRATCH !== "/tmp/coder-scratch") { try { mkdirSync(SCRATCH, { recursive: true, mode: 0o700 }); } catch { /* the command's own mkdir says why */ } }
        // (What the person typed on Coder's pages, with this computer's files: withAccount.)
        const acc = withTellWhen(withAccount(body.account, { settings: now, mine, prefs: body.prefs }), body.tellWhen);
        // (Read again after a summary in the middle of the turn, server.mjs insAgain.)
        info.ownNow = () => withTellWhen(withAccount(null, { mine: userInstructions(realHome) }), body.tellWhen);
        b = { ...body, ...(typeof body.chatUrl === "string" && body.chatUrl ? {} : { chatUrl: localChatUrl(via, String(body.project || "")) }), userSettings: userTurnSettings(now), personalWorkflows: personalWorkflowsOf(realHome), repo: "", extra: [], noRepo: false, github: false, connectors: [], connectorNotes: mcp.notes(), connectorsFailed: mcp.failed(), connectorsWaiting: mcp.waiting(), connectorsLeftOut: typeof mcp.leftOut === "function" ? mcp.leftOut() : [], ...(Array.isArray(acct.connectorSkills) ? { connectorSkills: acct.connectorSkills } : {}), connectorsWithResources: [...new Set([...(typeof mcp.withResources === "function" ? mcp.withResources() : []), ...(Array.isArray(acct.connectorsWithResources) ? acct.connectorsWithResources.map(String) : [])])].slice(0, 20), ownerSkills: ownSkills, failedPlugins: Array.isArray(plugins.failed) ? plugins.failed : [], pluginHooks: [...plugins.pluginHooks, ...synced.pluginHooks], pluginAgents: [...plugins.pluginAgents, ...synced.pluginAgents].slice(0, 30), pluginFiles: [...plugins.pluginFiles, ...synced.pluginFiles], pluginMonitors: [...(plugins.pluginMonitors || []), ...(synced.pluginMonitors || [])].slice(0, 30), secrets: [], agent: "", rules: withExtraDirs(withUserRules(body.rules, now), extraDirs), skillDirs: [...extraDirs, ...(body.rules && Array.isArray(body.rules.dirs) ? body.rules.dirs : [])].filter((x) => typeof x === "string").slice(0, 50), hooks: acc.hooks, personal: acc.personal, personalRules: acc.personalRules, personalTooBig: acc.personalTooBig, personalNotText: acc.personalNotText, prefs: acc.prefs, setup: { script: "", vars: {} } };
        delete b.allowBypass; delete b.account; delete b.onlyConnectors; delete b.tellWhen;
        // (A PRIVATE CHAT'S MEMORY, 2026-12-19: auto memory off, so nothing is read from or written to the project's memory by
        // itself; the person can still ask Coder in words to write something down.)
        // (`memoryOffHere`: off whatever a setting or the computer's variables say: they may force memory on over the switch. 2026-12-22.)
        delete b.memoryOffHere;
        if (priv) { b.prefs = { ...(b.prefs || {}), autoMemoryOff: true }; b.memoryOffHere = true; }
        // (READ ONLY, 2026-12-19: nothing of the plugins, the account's hooks or the folder's settings that would run goes with
        // the turn, and the folder's settings are not trusted. The agent keeps only the read tools: coder-readonly.mjs.)
        if (ro) Object.assign(b, { pluginHooks: [], pluginAgents: [], pluginMonitors: [], pluginFiles: [], hooks: null, ownerSkills: [], connectorSkills: [], connectorNotes: [], connectorsFailed: [], connectorsWaiting: [], connectorsLeftOut: [], connectorsWithResources: [], allowBypass: false, rules: { ...(b.rules && typeof b.rules === "object" ? b.rules : {}), trust: false }, shell: "" });
        // (GLOOPY HERE: none of what is Coder's, or this computer's own servers and settings; its own go with the turn, and what it may
        // never open is refused by Coder's own rules, whatever the settings. Whatever the page said about any of it is dropped.)
        delete b.gloopyHere;
        delete b.mateSkills; delete b.mateSkillsDown;
        if (mateMoved()) return { status: 400, body: { ok: false, error: mateMoved() } };
        if (mateLook) await withinMs(mateLook, RELOAD_WAIT_MS);
        if (mateSkills && Array.isArray(mateSkills.kept)) b.mateSkills = mateSkills.kept; else if (mateSkills && mateSkills.down) b.mateSkillsDown = true;
        if (gl && acct.connectorsGone && typeof acct.connectorsGone === "object") b.connectorsGone = acct.connectorsGone; // (why a tool isn't there any more: mate-apptools.mjs awayWhy)
        if (gl) Object.assign(b, gloopyTurn(b, { ...gl, places: glPlaces, home: realHome, platform, folder: real }));
        // (THE CHAT'S OUTPUT STYLE, read from this computer's files each turn: coder-output-styles.mjs, 2026-12-15. Default sends none.)
        try { b.outputStyle = gl ? null : styleForTurn(activeOutputStyle({ folder: real, home: realHome, plugins: [...plugins.pluginFiles, ...synced.pluginFiles] })); } catch { b.outputStyle = null; }
        // (A MESSAGE THAT IS ONE OF THIS COMPUTER'S SERVERS' PROMPTS, /<server>:<prompt> or /mcp__<server>__<prompt>: the
        // prompt's messages are the turn's words, the person's own shown, as the account's connectors' prompts are. 2026-12-09.)
        // (Not for voice mode's message, `voice: true`: a slash command in it is only text. 2026-12-17.)
        if (!ro && body.voice !== true && typeof body.text === "string" && body.text.trim().startsWith("/") && !body.fromGloopy && typeof mcp.runPrompt === "function") {
          const pr = await mcp.runPrompt(body.text, { skill: (n) => (Array.isArray(b.ownerSkills) ? b.ownerSkills : []).some((s) => s && String(s.name || "").toLowerCase() === n.toLowerCase()) }).catch((e) => ({ error: String((e && e.message) || e).slice(0, 200) }));
          if (pr && pr.error) return { status: 400, body: { ok: false, error: pr.error } };
          if (pr && pr.text) { b.shown = typeof body.shown === "string" && body.shown ? body.shown : body.text; b.text = pr.text; }
        }
        // (ITS PICTURES AND FILES: saved on this computer outside the project folder, and Coder told where. keepAttached.)
        delete b.localFiles; delete b.attached; delete b.attachedLeft;
        if (CHAT_ID.test(String(body.project || "")) && ((Array.isArray(body.images) && body.images.length) || (Array.isArray(body.localFiles) && body.localFiles.length))) {
          let kept = null;
          try { kept = keepAttached(join(work.memRoot, String(body.project) + ".out", "attached"), { images: body.images, files: body.localFiles }); } catch { kept = { pics: [], put: [], missed: (Array.isArray(body.localFiles) ? body.localFiles : []).map((f) => attachName(f && f.name)), left: 0, shown: [] }; }
          const said = attachedNote(kept);
          if (said) { b.shown = typeof body.shown === "string" && body.shown ? body.shown : String(body.text || ""); b.text = String(body.text || "") + said; }
          if (kept.shown.length) b.attached = kept.shown;
          // (Where each picture was saved goes with it, for UserPromptSubmit hooks' `attachments`. 2026-12-22.)
          if (Array.isArray(kept.sent) && kept.sent.length) b.images = kept.sent;
        }
        // (ITS @server:uri MENTIONS OF THIS COMPUTER'S SERVERS' RESOURCES, 2026-12-15: read and attached, the words the person
        // typed shown, as the Worker attaches the account's; a mention of an account connector is left for the Worker.)
        if (!ro && typeof b.text === "string" && b.text.includes("@") && typeof mcp.expandMentions === "function") {
          const ex = await mcp.expandMentions(b.text).catch((e) => ({ error: String((e && e.message) || e).slice(0, 200) }));
          if (ex && ex.error) return { status: 400, body: { ok: false, error: ex.error } };
          if (ex && typeof ex.text === "string" && ex.text !== b.text) { if (!(typeof b.shown === "string" && b.shown)) b.shown = typeof body.shown === "string" && body.shown ? body.shown : String(body.text || ""); b.text = ex.text; }
        }
        // (NOTICES ON THE PAGES THIS CHAT WATCHES, 2026-12-22, PG12: before the message, as data, once its own words were read
        // above; a skill's or a command's message keeps its "/" first, so the page sends none with those.)
        delete b.pageNotices; delete b.ownWords;
        if (typeof body.pageNotices === "string" && body.pageNotices.startsWith("[Notices on pages") && typeof b.text === "string" && b.text.trim() && !b.text.trim().startsWith("/")) {
          // (`ownWords`: the message without them. A comment is another person's words: its "@.env" or "@chat" is no mention of the
          // owner's, and until 2026-12-22 it had that file read into the message.)
          b.ownWords = typeof b.shown === "string" && b.shown ? b.shown : String(body.text || "");
          b.shown = body.pageNotices.slice(0, 20_000) + "\n\n" + (typeof b.shown === "string" && b.shown ? b.shown : String(body.text || ""));
          b.text = body.pageNotices.slice(0, 20_000) + "\n\n" + b.text;
        }
        // (The chat's wake from now on: its news is handed to the page through the desktop app, localWakeFetch.)
        // (A PROMPT THAT STARTS A TURN MAKES A CHECKPOINT, the reference app's "Every prompt you send that starts a turn creates
        // a new checkpoint": not a /compact, a summary or a wake. `cpUsers`: where its message is in the page's chat.)
        delete b.cpUsers;
        const cpTurn = !body.compact && body.wake !== true && typeof body.text === "string" && body.text.trim() ? cpOf(String(body.project || "")) : null;
        if (cpTurn) {
          if (typeof wake === "function" && CHAT_ID.test(String(body.project || ""))) S.noteWake(String(body.project), { url: LOCAL_WAKE_URL, chat: String(body.project), turn: "", pass: "local" });
          const id = cpTurn.begin({ text: Array.isArray(body.parts) && typeof body.parts[0] === "string" && body.parts[0].trim() ? body.parts[0] : typeof body.shown === "string" && body.shown ? body.shown : body.text, msg: Array.isArray(body.messages) ? body.messages.length : null, users: Number.isInteger(body.cpUsers) ? body.cpUsers : null });
          const r = await callIn(app, { method, path, body: b });
          if (r.status !== 200) cpTurn.dropFrom(id);
          return r;
        }
        if (typeof wake === "function" && CHAT_ID.test(String(body.project || ""))) S.noteWake(String(body.project), { url: LOCAL_WAKE_URL, chat: String(body.project), turn: "", pass: "local" });
      }
      // (Gloopy here: it has no mode, and rules changed while it works never leave out the ones for what it never opens.)
      if (gl && p === "/mode") return { status: 200, body: { ok: true, mode: "auto" } };
      if (gl && p === "/rules" && body && typeof body === "object") b = { ...body, ...(body.rules && typeof body.rules === "object" ? { rules: gloopyTurn({ rules: body.rules }, { ...gl, places: glPlaces, home: realHome, platform, folder: real }).rules } : {}) };
      if (p === "/mode" && body && typeof body === "object" && body.mode === "bypassPermissions" && !info.bypass) return { status: 400, body: { ok: false, why: "Bypass permissions is not allowed" } };
      return callIn(app, { method, path, body: b });
    },
  };
}

/**
 * WHAT AN UNDO LEAVES ALONE THOUGH CODER'S FILE TOOLS CHANGED IT (2026-12-22): its memory, which every chat in the project
 * shares (an old copy put back would lose what another chat added since), and Git's own folder: each named with why. True for
 * Coder's own working files (its plan), which are not the person's and are not followed. "" for any other file.
 */
export function leftByUndo(full, { memDir = "", bases = [] } = {}) {
  // (A private chat's own, and the project's: a folder inside a repository keeps its memory with the repository's, outside `bases`.)
  if ([].concat(memDir).some((d) => d && relInside(d, full))) return "it is one of Coder's memories, which every chat in this project shares; change it on the Memory page";
  if (bases.some((b) => b && relInside(b, full))) return true;
  if (/(^|[\\/])\.git([\\/]|$)/i.test(full)) return "it is in Git's own folder; undo it with git";
  return "";
}
/**
 * REWIND IN A LOCAL CHAT (2026-12-02; the reference app's checkpointing docs). GET /checkpoints?project=<chat>: the list
 * (local-checkpoints.mjs list()). POST /rewind { project, id, code, chat }: `code` puts the tracked files back as they were before
 * checkpoint `id` (nothing is committed); `chat` forgets it and the later ones (the page puts the conversation back).
 * { project, compacted: true }: after a /compact or a summary. { project, clear: true }: after a /clear.
 */
/**
 * /memory IN A LOCAL CHAT (2026-12-03; the memory docs: "The /memory command lists your CLAUDE.md, CLAUDE.local.md, and other
 * memory file locations across user and project scopes … selecting one that doesn't exist yet creates it first"): the files on
 * this computer. GET /memory: each one with its text; POST /memory { key, text }: writes one of them (only these, never
 * through a link). Auto memory is the project's lasting folder's memory/ (MEMORY.md and its topic files).
 */
export const MEMORY_FILE_MAX = 200_000;
export function memoryFiles({ home, folder, memRoot = "", memDir = join(memRoot, "memory") }) {
  const list = [
    { key: "user", scope: "User", label: "~/.coder/CODER.md", path: home ? join(home, ".coder", "CODER.md") : "" },
    // (CODER.md, Coder's own name for the project's instructions, 2026-12-04: it is loaded first, and /memory did not list it,
    // so the file in use could not be seen or edited here.)
    { key: "coder", scope: "Project", label: "CODER.md", path: join(folder, "CODER.md") },
    { key: "coder-dot", scope: "Project", label: ".coder/CODER.md", path: join(folder, ".coder", "CODER.md") },
    { key: "local", scope: "Local", label: "CODER.local.md", path: join(folder, "CODER.local.md") },
    { key: "auto:MEMORY.md", scope: "Auto memory", label: "MEMORY.md", path: join(memDir, "MEMORY.md") },
  ].filter((x) => x.path);
  let topics = [];
  try { topics = readdirSync(memDir).filter((n) => n !== "MEMORY.md" && MEM_NAME.test(n)).sort(); } catch { topics = []; }
  for (const n of topics) list.push({ key: "auto:" + n, scope: "Auto memory", label: n, path: join(memDir, n) });
  return list;
}
/**
 * /plan IN A LOCAL CHAT (2026-12-08; the commands reference: "/plan [description]  Enter plan mode directly from the prompt";
 * a bare /plan while already in plan mode shows the current plan, and "/plan open" opens it in your editor). POST /plan
 * { project }: the chat's plan file and its text (no model call). { project, open: true }: opens it with $VISUAL, then
 * $EDITOR, then the computer's own opener (open, xdg-open, start). `spawn`: for tests.
 */
export async function planCall({ memRoot, env = process.env, platform = process.platform, spawn = nodeSpawn }, body) {
  const chat = String((body && body.project) || "");
  if (!CHAT_ID.test(chat)) return { status: 400, body: { ok: false, why: "bad chat" } };
  const store = planStore({ dir: join(memRoot, chat + ".plans"), stateFile: join(memRoot, chat + ".plan.json") });
  const file = store.current();
  const text = file ? await store.read() : null;
  if (!file || text === null) return { status: 200, body: { ok: true, none: true } };
  if (!(body && body.open === true)) return { status: 200, body: { ok: true, file, text } };
  const ed = String(env.VISUAL || env.EDITOR || "").trim();
  let cmd, args, o = {};
  if (ed) { const parts = ed.split(/\s+/); cmd = parts[0]; args = [...parts.slice(1), file]; }
  else if (platform === "darwin") { cmd = "open"; args = [file]; }
  else if (platform === "win32") { cmd = env.ComSpec || "cmd.exe"; args = ["/c", "start", "", file]; o = { windowsHide: true }; }
  else { cmd = "xdg-open"; args = [file]; }
  try {
    const c = spawn(cmd, args, { detached: true, stdio: "ignore", env, ...o });
    if (c && c.on) c.on("error", () => {});
    if (c && c.unref) c.unref();
  } catch (e) { return { status: 200, body: { ok: false, file, why: "the editor could not be started: " + String((e && e.message) || e).slice(0, 200) } }; }
  return { status: 200, body: { ok: true, file, opened: true, with: ed ? cmd : "" } };
}
// (`tooLong`, 2026-12-22, FC16: a file too long to show here says so; it was given as an empty one, and saving that would have
// emptied it.)
export function memoryCall({ home, folder, memRoot = "", memDir = join(memRoot, "memory") }, method, body) {
  const files = memoryFiles({ home, folder, memDir });
  const plain = (f) => { try { const st = lstatSync(f); return st.isFile() && !st.isSymbolicLink() ? st : null; } catch { return null; } };
  if (method !== "POST") {
    return { status: 200, body: { ok: true, files: files.map((x) => { const st = plain(x.path); let text = "", tooLong = !!st && st.size > MEMORY_FILE_MAX * 4; if (st && !tooLong) { try { text = readFileSync(x.path, "utf8"); if (text.length > MEMORY_FILE_MAX) { text = ""; tooLong = true; } } catch { text = ""; } } return { key: x.key, scope: x.scope, label: x.label, path: x.path, exists: !!st, text, ...(tooLong ? { tooLong: true } : {}) }; }) } };
  }
  const f = files.find((x) => x.key === String((body && body.key) || ""));
  const text = body && typeof body.text === "string" ? body.text : null;
  if (!f || text === null) return { status: 400, body: { ok: false, why: "bad file" } };
  if (text.length > MEMORY_FILE_MAX) return { status: 413, body: { ok: false, why: "That file is too long." } };
  { const st = plain(f.path); if (st && st.size > MEMORY_FILE_MAX) { let long = true; try { long = st.size > MEMORY_FILE_MAX * 4 || readFileSync(f.path, "utf8").length > MEMORY_FILE_MAX; } catch { long = true; } if (long) return { status: 409, body: { ok: false, why: "That file is too long to change here. Open it in your editor: " + f.path } }; } }
  try { lstatSync(f.path); if (!plain(f.path)) return { status: 409, body: { ok: false, why: "That file is a link or not a plain file, so it was left as it is." } }; } catch { /* new */ }
  try { mkdirSync(dirname(f.path), { recursive: true }); writeFileSync(f.path, text); } catch (e) { return { status: 500, body: { ok: false, why: String((e && e.message) || e).slice(0, 200) } }; }
  return { status: 200, body: { ok: true } };
}

export function checkpointCall(cpOf, p, method, path, body) {
  const q = new URL(String(path || ""), "http://local/").searchParams;
  const chat = String((body && body.project) || q.get("project") || "");
  const cp = cpOf(chat);
  if (!cp) return { status: 400, body: { ok: false, why: "bad chat" } };
  if (p === "/checkpoints") return { status: 200, body: { ok: true, checkpoints: cp.list() } };
  if (method !== "POST" || !body || typeof body !== "object") return { status: 400, body: { ok: false, why: "bad request" } };
  if (body.clear === true) { cp.clear(); return { status: 200, body: { ok: true } }; }
  if (body.compacted === true) { cp.compacted(); return { status: 200, body: { ok: true } }; }
  const id = Number(body.id);
  if (!Number.isInteger(id) || !cp.entries.some((e) => e.id === id)) return { status: 404, body: { ok: false, why: "That checkpoint is gone." } };
  let r = { ok: true, restored: [], skipped: [] };
  if (body.code === true) r = cp.restore(id);
  if (!r.ok) return { status: 409, body: r };
  if (body.chat === true) cp.dropFrom(id);
  return { status: 200, body: r };
}

/**
 * THE RUNNER'S END (2026-12-04): every command it started is ended at once, then its MCP servers, then the process itself, a
 * second later at most. Before its servers, the chat's SessionEnd hooks, within their time (2026-12-22). `getRunner()`: the runner, or null before it is made. `proc`: this process (a test's stand-in).
 */
export function endOnExit(getRunner, proc = process) {
  let ending = false;
  const endCommands = () => { const r = getRunner(); if (r && typeof r.endCommands === "function") r.endCommands(); };
  const endNow = () => {
    endCommands();
    if (ending) return;
    ending = true;
    const r = getRunner();
    const ms = r && typeof r.sessionEndMs === "function" ? r.sessionEndMs() : 0;
    const closed = ms > 0 ? Promise.resolve(r.sessionEnd("other")).catch(() => 0).then(() => r.close()) : Promise.resolve(r && r.close());
    closed.catch(() => {}).finally(() => { endCommands(); proc.exit(0); });
    const t = setTimeout(() => { endCommands(); proc.exit(0); }, 1000 + ms);
    if (typeof t.unref === "function") t.unref();
  };
  proc.on("disconnect", endNow);
  for (const sig of ["SIGTERM", "SIGINT", "SIGHUP"]) proc.on(sig, endNow);
  proc.on("exit", endCommands);
  return endNow;
}

/**
 * ONE REQUEST FROM THE DESKTOP APP, ANSWERED WHATEVER HAPPENS (2026-12-13, the audit: the handler awaited the runner's call
 * with nothing around it, and the process had no handler for a promise nobody caught, so one call that threw ended the
 * whole runner: "Coder stopped on this computer (exit 1)" in the middle of a turn, its background commands killed with it).
 * A call that throws is answered 500 with its reason, and the runner goes on.
 */
export async function answerCall(runner, m, send) {
  let r;
  try { r = runner ? await runner.call(m.method, m.path, m.body) : { status: 503, body: { error: "not ready" } }; }
  catch (e) { r = { status: 500, body: { error: String((e && e.message) || e).slice(0, 300) } }; }
  try { send({ type: "reply", id: m.id, ...r }); } catch { /* the app is gone: endOnExit ends this process */ }
}
/**
 * ERRORS NOBODY CAUGHT DO NOT END THE RUNNER: a promise that was rejected with no one waiting, and a network error on a
 * socket (as Coder's cloud machine keeps running through them, server.mjs), are written to its log and it goes on. Any
 * other uncaught error still ends it, as before, with the error as the last thing it printed (the app shows that line).
 */
export function keepRunning(proc = process, log = console.error) {
  proc.on("unhandledRejection", (e) => { log("coder-local: an error nobody handled, kept running: " + String((e && (e.stack || e.message)) || e).slice(0, 2000)); });
  proc.on("uncaughtException", (e) => {
    if (e && /^E(CONNRESET|PIPE|CONNREFUSED|TIMEDOUT|HOSTUNREACH|NETUNREACH|AI_AGAIN|NOTFOUND)$|^ERR_STREAM|^UND_ERR/.test(String(e.code || ""))) log("coder-local: network error, kept running: " + e.code);
    else { log(e); proc.exit(1); }
  });
}

// RUN BY THE DESKTOP APP: told the folder and the model's address on its IPC channel, then each request.
if (import.meta.url === "file://" + process.argv[1] || process.env.CODER_LOCAL_RUNNER === "1") {
  if (typeof process.send !== "function") { console.error("coder-local: run only by the desktop app"); process.exit(2); }
  let runner = null, endMs = 0;
  const pane = paneAsker((x) => process.send(x));
  const peers = peerAsker((x) => process.send(x));
  process.on("message", async (m) => {
    if (!m || typeof m !== "object") return;
    if (m.type === "browserReply") { pane.replies(m); return; }
    if (m.type === "peerReply") { peers.replies(m); return; }
    if (m.type === "init" && !runner) {
      // (The project's memory, plans and background output in its lasting folder, ~/.coder/projects/<project>: localDataRoots.)
      // (A background command or helper that ended, of an idle chat: the app is told, to wake the chat. localWakeFetch.)
      // (READ ONLY: git starts nothing of the folder's, whichever part of this process asks it: coder-quiet-git.mjs. 2026-12-31.)
      if (m.readOnly === true && typeof m.folder === "string") {
        if (process.platform === "win32") process.env.NoDefaultCurrentDirectoryInExePath = "1";
        Object.assign(process.env, quietGitEnv(m.folder, process.env));
      }
      try { runner = await makeLocalRunner({ folder: m.folder, extra: m.extra, vars: m.vars, readOnly: m.readOnly === true, worktree: m.worktree === true, worktreeLocation: String(m.worktreeLocation || ""), branchPrefix: String(m.branchPrefix || ""), network: m.network && typeof m.network === "object" ? m.network : null, chat: m.model && m.model.chat, model: m.model, peer: peers.ask, wake: (chat) => { process.send({ type: "wake", chat }); return true; }, sent: (chat, paths) => { process.send({ type: "sent", chat: String(chat || ""), paths: (Array.isArray(paths) ? paths : []).filter((x) => typeof x === "string").slice(0, 50) }); return true; }, ...(m.gloopy && typeof m.gloopy === "object" ? { gloopy: m.gloopy, gloopyAllow: (dir) => { process.send({ type: "gloopyAllow", dir: String(dir || "") }); }, browser: makeGloopyBrowser(pane.ask) } : { browser: makePaneHub(pane.ask) }) }); process.send({ type: "ready", ...(runner.gloopy ? { gloopy: true } : {}), folder: runner.folder, shell: runner.shell, net: runner.net, readOnly: runner.readOnly === true, worktree: runner.worktree ? { path: runner.worktree.path, branch: runner.worktree.branch, root: runner.worktree.root } : null }); }
      catch (e) { process.send({ type: "error", error: String((e && e.message) || e).slice(0, 200) }); }
      return;
    }
    if (m.type === "token" && runner) { runner.renew(m.model); return; }
    if (m.type === "gloopyDirs" && runner) { runner.gloopyDirs(m.dirs); return; }
    if (m.type === "trustedDirs" && runner) { runner.trustedDirs(m.dirs); return; }
    if (m.type === "call") await answerCall(runner, m, (x) => process.send(x));
    // (How long its SessionEnd hooks may take, told when that changes: the app then waits that long before it ends this process.)
    if (m.type === "call" && runner) { const ms = runner.sessionEndMs(); if (ms !== endMs) { endMs = ms; try { process.send({ type: "endMs", ms }); } catch { /* the app is gone */ } } }
  });
  keepRunning();
  // (Its MCP servers are ended first, as Claude Code stops them when a session ends.)
  // (AND EVERY COMMAND IT STARTED, 2026-12-04, at once and before anything that could wait: when the app's channel closes
  // (the app quit, or crashed), and when the app asks it to end (SIGTERM from Stop or Quit; also SIGINT and SIGHUP).)
  endOnExit(() => runner);
}
