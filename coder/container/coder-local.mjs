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
import { realpathSync, statSync, readFileSync, readdirSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { homedir, release, version as osVersion } from "node:os";
import { dirname, isAbsolute, join, delimiter } from "node:path";
import { Readable } from "node:stream";
import { EventEmitter } from "node:events";
import { coderSend } from "./coder-model.mjs";
import { GIT_PATHS, localGit } from "./local-git.mjs";
import { makeLocalMcp, accountConnectors } from "./local-mcp.mjs";
import { localPlugins } from "./local-plugins.mjs";
import { setLocalPluginHomes } from "./coder-pluginpath.mjs";

/** What a local chat does not have, said once and checked by the tests. */
export const LOCAL_OFF = Object.freeze({ room: false, sandbox: false, data: null, gitVia: false, modelVia: false, checker: false, liveFetch: null });
/** The only agent paths the app may call (the rest are the Worker's own controls: /claim, /push, /gloopy/*, …). */
// (And the chat's background list, a helper's or command's output, Stop on one and a workflow's controls: live test,
// 2026-12-03, where a workflow's step waited on a card after the turn ended and the page, which could not read the list, said
// "No background tasks".)
// (And /mcp: the chat's MCP servers and connectors, and /mcp's Approve, Reject, Enable, Disable and Reconnect. 2026-12-02.)
export const LOCAL_PATHS = new Set(["/turn", "/state", "/stop", "/answer", "/mode", "/queue", "/unqueue", "/rules", "/go", "/bgstate", "/bgout", "/bgstop", "/wfctl", "/mcp", ...GIT_PATHS]);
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

/** The shell for commands: bash on Mac and Linux; on Windows Git Bash when found (its folder first on PATH), else PowerShell. */
export function localShell(platform = process.platform, env = process.env, exists = (p) => { try { return statSync(p).isFile(); } catch { return false; } }) {
  if (platform !== "win32") return { shell: "bash", path: env.PATH || "" };
  const roots = [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA && join(env.LOCALAPPDATA, "Programs")].filter(Boolean);
  for (const r of roots) {
    const bin = join(r, "Git", "bin");
    if (exists(join(bin, "bash.exe"))) return { shell: "bash", path: bin + delimiter + (env.PATH || env.Path || "") };
  }
  return { shell: "powershell", path: env.PATH || env.Path || "" };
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
export const LOCAL_ENV_DROP = Object.freeze(["CODER_CONTROL_KEY", "XAI_API_KEY", "ELECTRON_RUN_AS_NODE", "CODER_LOCAL_RUNNER", "CODER_LOCAL_TEST"]);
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
  try { r = run(shell, ["-l", "-i", "-c", "printf '%s\\0' " + mark + "; command env -0"], { cwd: home, env, encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"], maxBuffer: 4 * 1024 * 1024 }); } catch { return {}; }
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
  if (shellPath) out.PATH = shellPath;
  out.CODER_LOCAL = "1";
  return out;
}

/** A JSON file in the person's home, as it is (null when missing, not a plain file, over 1 MB, or not a JSON object). */
function homeJson(file) {
  try { const st = statSync(file); if (!st.isFile() || st.size > 1_000_000) return null; const j = JSON.parse(readFileSync(file, "utf8")); return j && typeof j === "object" && !Array.isArray(j) ? j : null; } catch { return null; }
}
/** The person's user settings (Claude Code's "User settings are defined in ~/.claude/settings.json"), {} when there are none. */
export function userSettings(home) { return (home && homeJson(join(home, ".claude", "settings.json"))) || {}; }
/**
 * The person's own instructions (Claude Code's user instructions: ~/.claude/CLAUDE.md, "personal preferences for all projects",
 * and ~/.claude/rules/*.md), as the turn's personal instructions and rules, which Coder reads the same way as the project's.
 */
export function userInstructions(home) {
  const out = { personal: "", rules: {} };
  if (!home) return out;
  const text = (f) => { try { const st = statSync(f); return st.isFile() && st.size <= 4 * 1024 * 1024 ? readFileSync(f, "utf8") : null; } catch { return null; } };
  out.personal = text(join(home, ".claude", "CLAUDE.md")) || "";
  let names = [];
  try { names = readdirSync(join(home, ".claude", "rules")).filter((n) => /^[A-Za-z0-9_][\w.-]{0,99}\.md$/.test(n)).sort().slice(0, 200); } catch { names = []; }
  for (const n of names) { const t = text(join(home, ".claude", "rules", n)); if (typeof t === "string") out.rules[n] = t; }
  return out;
}
/** The user settings' permission rules added to the turn's (the page's Tools page and rules first, as Coder's own). */
export function withUserRules(rules, settings) {
  const r = rules && typeof rules === "object" && !Array.isArray(rules) ? { ...rules } : {};
  const p = settings && settings.permissions && typeof settings.permissions === "object" ? settings.permissions : null;
  if (!p) return r;
  const list = (x) => (Array.isArray(x) ? x.filter((y) => typeof y === "string" && y.length < 1000).slice(0, 500) : []);
  for (const k of ["allow", "ask", "deny"]) { const add = list(p[k]); if (add.length) r[k] = [...list(r[k]), ...add.filter((y) => !list(r[k]).includes(y))]; }
  const dirs = list(p.additionalDirectories);
  if (dirs.length) r.dirs = [...list(r.dirs), ...dirs];
  return r;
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
export function localDataRoots(home, folder) {
  const base = join(home, ".coder", "projects", projectKey(folder));
  const roots = { memRoot: base, gitRoot: join(base, "git"), bgRoot: join(base, "background") };
  for (const d of Object.values(roots)) mkdirSync(d, { recursive: true, mode: 0o700 });
  return roots;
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

/** The runner: `start({ folder, model, send })` makes the agent for the folder; `call` answers the app's requests. */
export async function makeLocalRunner({ folder, model = null, send = null, env = process.env, memRoot, gitRoot, bgRoot, home = "", login = null, platform = process.platform, wake = null, wakeMs = LOCAL_WAKE_MS, fetchFn = fetch, spawn = undefined } = {}) {
  if (typeof folder !== "string" || !isAbsolute(folder)) throw new Error("not a folder");
  const real = realpathSync(folder);
  if (!statSync(real).isDirectory()) throw new Error("not a folder");
  const via = model ? localVia(model) : null;
  if (!send && !via) throw new Error("no way to reach Coder's model");
  // THE PERSON'S REAL HOME (2026-12-03): theirs, never the project folder.
  const realHome = home && isAbsolute(home) ? home : homedir();
  const settings = userSettings(realHome);
  // (Their login shell's variables, read once: `login` is given by a test; null reads them.)
  const loginVars = login && typeof login === "object" ? login : loginShellEnv({ shell: env.SHELL || "", platform, home: realHome, env });
  const sh = localShell(platform, { ...env, ...loginVars });
  const cmdEnv = localUserEnv({ env, login: loginVars, settingsEnv: settings.env, home: realHome, platform, shellPath: sh.path });
  // The runner's own environment, for its calls to Coder's server: never a key either.
  const runEnv = { ...env, PATH: sh.path, CODER_LOCAL: "1" };
  delete runEnv.CODER_CONTROL_KEY; delete runEnv.XAI_API_KEY;
  const roots = memRoot && gitRoot && bgRoot ? { memRoot, gitRoot, bgRoot } : localDataRoots(realHome, real);
  const info = { ...computerInfo(platform, cmdEnv.SHELL || ""), bypass: false };
  const S = await import("./server.mjs");
  const { createApp } = S;
  // THE PERSON'S PLUGINS AND MCP SERVERS (2026-12-02): read before each message (plugins), and the servers kept running for
  // the runner's life, started again when their configuration changes (local-mcp.mjs). The account's connectors from Coder's
  // Settings come through Coder's Worker with the same sign-in as the AI calls (accountConnectors).
  let plugins = { plugins: [], ownerSkills: [], pluginHooks: [], pluginAgents: [], pluginFiles: [], roots: [] };
  const readPlugins = () => { try { plugins = localPlugins(realHome, real); } catch { /* as before */ } setLocalPluginHomes(plugins.roots); return plugins; };
  const { connectorCaller, connectorHookCaller } = await import("./coder-agent.mjs");
  const mcp = makeLocalMcp({ home: realHome, folder: real, env: cmdEnv, choicesFile: join(roots.memRoot, "mcp-choices.json"), plugins: () => plugins.plugins, platform, fetchFn, ...(spawn ? { spawn } : {}), account: via ? accountConnectors(via, fetchFn, { caller: connectorCaller(via, fetchFn, { roots: [real] }) }) : null, accountHook: via ? connectorHookCaller(via, fetchFn) : null });
  // (The wake's look, every wakeMs, for the chats this runner started a turn for: noteWake below.)
  let wakeTimer = null;
  if (typeof wake === "function") {
    const fetchWake = localWakeFetch(wake);
    wakeTimer = setInterval(() => { try { S.checkJobs(); S.wakeIdle(fetchWake); } catch { /* next time */ } }, Math.max(50, Number(wakeMs) || LOCAL_WAKE_MS));
    if (typeof wakeTimer.unref === "function") wakeTimer.unref();
  }
  const app = createApp({ ...LOCAL_OFF, root: dirname(real), localDir: real, home: realHome, env: runEnv, localEnv: cmdEnv, localInfo: info, localMcp: mcp, ...roots, send: send || coderSend(runEnv, { via }) });
  return {
    folder: real, shell: sh.shell, home: realHome, roots, env: cmdEnv, mcp,
    close() { if (wakeTimer) clearInterval(wakeTimer); wakeTimer = null; return mcp.close(); },
    // A fresh sign-in token from the page (they last an hour): the same address, new headers, in memory.
    renew(m) { const v = localVia(m); if (!v || !via || v.url !== via.url) return false; Object.assign(via.headers, v.headers); return true; },
    async call(method, path, body) {
      const p = String(path || "").split("?")[0];
      if (!LOCAL_PATHS.has(p)) return { status: 403, body: { error: "not allowed" } };
      // (The Changes card and Create PR: the person's own git and gh in the folder, local-git.mjs. 2026-12-02.)
      if (GIT_PATHS.includes(p)) return localGit(p, body, { cwd: real, env: cmdEnv });
      // (/mcp: GET the servers' status, read again first; POST { action, server } one of /mcp's choices. 2026-12-02.)
      if (p === "/mcp") {
        readPlugins();
        if (method === "POST") { const r = await mcp.act(body || {}); return { status: r.ok ? 200 : 400, body: { ...r, servers: mcp.status() } }; }
        return { status: 200, body: { servers: await mcp.sync() } };
      }
      // (Every turn: no repository and no Coder git, but not "no repository" either: `local` turns off only the cloud-only
      // GitHub tools, so worktrees work in the person's own git folder; the chat's own mode; the person's ~/.claude settings,
      // instructions and rules read again, as Claude Code re-reads changed settings; PowerShell when there is no bash.)
      let b = body;
      if (p === "/turn" && body && typeof body === "object") {
        const now = userSettings(realHome), mine = userInstructions(realHome);
        // (The person's plugins and MCP servers, as they are now: their tools, notes and failures go with the turn.)
        readPlugins();
        await mcp.sync().catch(() => null);
        const acct = mcp.account() || {};
        info.bypass = bypassAllowed(body.allowBypass, now);
        b = { ...body, repo: "", extra: [], noRepo: false, github: false, connectors: [], connectorNotes: mcp.notes(), connectorsFailed: mcp.failed(), connectorsWaiting: mcp.waiting(), ...(Array.isArray(acct.connectorSkills) ? { connectorSkills: acct.connectorSkills } : {}), ownerSkills: plugins.ownerSkills, pluginHooks: plugins.pluginHooks, pluginAgents: plugins.pluginAgents, pluginFiles: plugins.pluginFiles, secrets: [], agent: "", rules: withUserRules(body.rules, now), hooks: { ...(now.hooks && typeof now.hooks === "object" ? { hooks: now.hooks } : {}), ...(typeof now.disableAllHooks === "boolean" ? { disableAllHooks: now.disableAllHooks } : {}) }, personal: mine.personal, personalRules: mine.rules, ...(sh.shell === "powershell" ? { setup: { script: "", vars: { CODER_USE_POWERSHELL_TOOL: "1", CODER_DEFAULT_SHELL: "powershell" } } } : { setup: { script: "", vars: {} } }) };
        delete b.allowBypass;
        // (The chat's wake from now on: its news is handed to the page through the desktop app, localWakeFetch.)
        if (typeof wake === "function" && CHAT_ID.test(String(body.project || ""))) S.noteWake(String(body.project), { url: LOCAL_WAKE_URL, chat: String(body.project), turn: "", pass: "local" });
      }
      if (p === "/mode" && body && typeof body === "object" && body.mode === "bypassPermissions" && !info.bypass) return { status: 400, body: { ok: false, why: "Bypass permissions is not allowed" } };
      return callIn(app, { method, path, body: b });
    },
  };
}

// RUN BY THE DESKTOP APP: told the folder and the model's address on its IPC channel, then each request.
if (import.meta.url === "file://" + process.argv[1] || process.env.CODER_LOCAL_RUNNER === "1") {
  if (typeof process.send !== "function") { console.error("coder-local: run only by the desktop app"); process.exit(2); }
  let runner = null;
  process.on("message", async (m) => {
    if (!m || typeof m !== "object") return;
    if (m.type === "init" && !runner) {
      // (The project's memory, plans and background output in its lasting folder, ~/.coder/projects/<project>: localDataRoots.)
      // (A background command or helper that ended, of an idle chat: the app is told, to wake the chat. localWakeFetch.)
      try { runner = await makeLocalRunner({ folder: m.folder, model: m.model, wake: (chat) => { process.send({ type: "wake", chat }); return true; } }); process.send({ type: "ready", folder: runner.folder, shell: runner.shell }); }
      catch (e) { process.send({ type: "error", error: String((e && e.message) || e).slice(0, 200) }); }
      return;
    }
    if (m.type === "token" && runner) { runner.renew(m.model); return; }
    if (m.type === "call") {
      const r = runner ? await runner.call(m.method, m.path, m.body) : { status: 503, body: { error: "not ready" } };
      process.send({ type: "reply", id: m.id, ...r });
    }
  });
  // (Its MCP servers are ended first, as Claude Code stops them when a session ends.)
  process.on("disconnect", () => { Promise.resolve(runner && runner.close()).catch(() => {}).finally(() => process.exit(0)); setTimeout(() => process.exit(0), 1500).unref(); });
}
