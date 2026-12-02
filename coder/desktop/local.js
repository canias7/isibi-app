// LOCAL MODE, PHASE 2 (2026-11-30; docs/local-mode-plan.md): Coder's agent run on this computer, in a trusted folder.
//
// One runner per open local chat: Coder's own agent code (coder/container, packaged with the app) started as a child
// process with Electron's own Node (ELECTRON_RUN_AS_NODE). It is reached ONLY through the child's IPC channel: nothing on
// this computer listens on the network (owner rule, 2026-11-30). Its AI calls go to Coder's Worker (/api/coder/model) with
// the person's sign-in token and this install's desktop credential, which the main process asked the Worker for and keeps
// in memory only: the page never sees it, and nothing secret is written to disk.
"use strict";

const { spawn: nodeSpawn, spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const CHAT_ID = /^[a-z0-9][a-z0-9-]{2,40}$/;
const CALL_MS = 60_000;
// (With the chat's background list, an output, Stop on one and a workflow's controls: coder-local.mjs LOCAL_PATHS, 2026-12-03.)
const PATHS = new Set(["/turn", "/state", "/stop", "/answer", "/mode", "/queue", "/unqueue", "/rules", "/go", "/bgstate", "/bgout", "/bgstop", "/wfctl"]);

/** This install's id: random, kept in the app's data folder. Not a secret (the credential made from it is never kept). */
function installId(file) {
  try { const v = JSON.parse(fs.readFileSync(file, "utf8")); if (v && /^[a-f0-9]{32}$/.test(v.id)) return v.id; } catch { /* new */ }
  const id = crypto.randomBytes(16).toString("hex");
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ id })); } catch { /* this run only */ }
  return id;
}

/** Ends a runner and everything it started: its process group on Mac and Linux, its tree on Windows. */
function killTree(child, platform = process.platform, run = spawnSync) {
  if (!child || !child.pid) return false;
  try {
    if (platform === "win32") run("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
    else process.kill(-child.pid, "SIGKILL");
  } catch { try { child.kill("SIGKILL"); } catch { /* gone */ } }
  return true;
}

// `onWake({ chat })`: a runner says an idle chat has news (a background command or helper ended), so the page starts the turn
// that tells Coder, as Coder's Worker does for a cloud chat (coder-local.mjs localWakeFetch, 2026-12-03).
function makeLocal({ server, script, execPath = process.execPath, folders, installFile, computer = "", fetchFn = fetch, spawn = nodeSpawn, platform = process.platform, env = process.env, onWake = null }) {
  const runners = new Map();
  let credential = "";
  const install = installId(installFile);

  /** The desktop credential, asked for by this process (no Origin header: a web page could never send this request). */
  async function signin({ token, proof }) {
    if (!token) return { ok: false };
    const r = await fetchFn(server + "/api/coder/desktop/register", { method: "POST", headers: { authorization: "Bearer " + token, "x-coder-proof": String(proof || ""), "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install, computer }) });
    const j = await r.json().catch(() => ({}));
    credential = r.ok && typeof j.credential === "string" ? j.credential : "";
    // (The page learns only whether it worked, never the credential.)
    return { ok: !!credential, computerId: install };
  }

  function start({ chat, folder, token, proof }) {
    chat = String(chat || ""); folder = String(folder || "");
    if (!CHAT_ID.test(chat)) throw new Error("bad chat");
    if (!folders.isTrusted(folder)) throw new Error("Only a trusted folder can be used.");
    if (!credential) throw new Error("Sign in to the desktop app first.");
    if (runners.has(chat)) return { ok: true, again: true };
    const child = spawn(execPath, [script], {
      cwd: folder,
      // Its own process group (Mac, Linux), so Stop ends every command it started too.
      detached: platform !== "win32",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe", "ipc"],
      env: { ...env, ELECTRON_RUN_AS_NODE: "1", CODER_LOCAL_RUNNER: "1" },
    });
    const r = { child, waiting: new Map(), n: 0, ready: null, log: "" };
    r.ready = new Promise((ok, no) => { r.ok = ok; r.no = no; });
    child.stdout && child.stdout.on("data", (d) => { r.log = (r.log + d).slice(-4000); });
    child.stderr && child.stderr.on("data", (d) => { r.log = (r.log + d).slice(-4000); });
    child.on("message", (m) => {
      if (!m || typeof m !== "object") return;
      if (m.type === "ready") r.ok(m);
      else if (m.type === "error") r.no(new Error(m.error));
      else if (m.type === "wake" && m.chat === chat && typeof onWake === "function") { try { onWake({ chat }); } catch { /* the page looks again itself */ } }
      else if (m.type === "reply" && r.waiting.has(m.id)) { const w = r.waiting.get(m.id); r.waiting.delete(m.id); w({ status: m.status, body: m.body }); }
    });
    child.on("exit", () => { runners.delete(chat); r.no(new Error("the runner stopped")); for (const w of r.waiting.values()) w({ status: 503, body: { error: "the runner stopped" } }); r.waiting.clear(); });
    runners.set(chat, r);
    child.send({ type: "init", folder, model: { url: server + "/api/coder/model", token, proof, desktop: credential, chat } });
    return r.ready.then((m) => ({ ok: true, folder: m.folder, shell: m.shell }));
  }

  async function call({ chat, method, path: p, body, token, proof }) {
    const r = runners.get(String(chat || ""));
    if (!r) return { status: 404, body: { error: "not running" } };
    if (!PATHS.has(String(p || "").split("?")[0])) return { status: 403, body: { error: "not allowed" } };
    await r.ready;
    if (token) r.child.send({ type: "token", model: { url: server + "/api/coder/model", token, proof, desktop: credential, chat } });
    const id = ++r.n;
    return new Promise((ok) => {
      const t = setTimeout(() => { r.waiting.delete(id); ok({ status: 504, body: { error: "no answer" } }); }, CALL_MS);
      r.waiting.set(id, (x) => { clearTimeout(t); ok(x); });
      r.child.send({ type: "call", id, method: method === "POST" ? "POST" : "GET", path: String(p), body: body === undefined ? null : body });
    });
  }

  function stop({ chat }) {
    const r = runners.get(String(chat || ""));
    if (!r) return { ok: true, stopped: false };
    runners.delete(String(chat));
    killTree(r.child, platform);
    return { ok: true, stopped: true };
  }
  const stopAll = () => { for (const chat of [...runners.keys()]) stop({ chat }); };
  return { signin, start, call, stop, stopAll, install, running: () => [...runners.keys()], hasCredential: () => !!credential };
}

module.exports = { makeLocal, killTree, installId, PATHS };
