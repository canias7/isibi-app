// CODER'S LOCAL RUNNER (2026-11-30, local mode phase 2; docs/local-mode-plan.md). The desktop app starts this file as a child
// process (Electron's own Node, ELECTRON_RUN_AS_NODE), in ONE trusted folder on the person's computer. It runs the same agent
// as Coder's cloud machines (server.mjs's createApp), with three differences:
//   1. NOTHING LISTENS ON THE NETWORK (owner rule, 2026-11-30). No port, no socket: the app talks to it over the child
//      process's own IPC channel only, and each request is handed to the agent's handler in this process.
//   2. ITS AI CALLS GO TO CODER'S WORKER (/api/coder/model) with the signed-in person's token, the Worker's proof and the
//      desktop app's own credential, all held in memory only. The Grok key never comes here.
//   3. CLOUD-ONLY FEATURES ARE OFF (LOCAL_OFF): the sealed network room, the admin sandbox, saved copies of the disk,
//      Coder's own git (clone, commit, push with Coder's GitHub App), connectors, and Gloopy.
import { realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, delimiter } from "node:path";
import { Readable } from "node:stream";
import { EventEmitter } from "node:events";
import { coderSend } from "./coder-model.mjs";

/** What a local chat does not have, said once and checked by the tests. */
export const LOCAL_OFF = Object.freeze({ room: false, sandbox: false, data: null, gitVia: false, modelVia: false, checker: false, liveFetch: null });
/** The only agent paths the app may call (the rest are the Worker's own controls: /claim, /push, /gloopy/*, …). */
export const LOCAL_PATHS = new Set(["/turn", "/state", "/stop", "/answer", "/mode", "/queue", "/unqueue", "/rules", "/go"]);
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

/** The runner: `start({ folder, model, send })` makes the agent for the folder; `call` answers the app's requests. */
export async function makeLocalRunner({ folder, model = null, send = null, env = process.env, memRoot, gitRoot, bgRoot } = {}) {
  if (typeof folder !== "string" || !isAbsolute(folder)) throw new Error("not a folder");
  const real = realpathSync(folder);
  if (!statSync(real).isDirectory()) throw new Error("not a folder");
  const via = model ? localVia(model) : null;
  if (!send && !via) throw new Error("no way to reach Coder's model");
  const sh = localShell(process.platform, env);
  // Commands see no Coder secrets: none are in this process (the app gives none), and CODER_LOCAL says where they run.
  const runEnv = { ...env, PATH: sh.path, CODER_LOCAL: "1" };
  delete runEnv.CODER_CONTROL_KEY; delete runEnv.XAI_API_KEY;
  const { createApp } = await import("./server.mjs");
  const app = createApp({ ...LOCAL_OFF, root: dirname(real), localDir: real, env: runEnv, memRoot, gitRoot, bgRoot, send: send || coderSend(runEnv, { via }) });
  return {
    folder: real, shell: sh.shell,
    // A fresh sign-in token from the page (they last an hour): the same address, new headers, in memory.
    renew(m) { const v = localVia(m); if (!v || !via || v.url !== via.url) return false; Object.assign(via.headers, v.headers); return true; },
    async call(method, path, body) {
      const p = String(path || "").split("?")[0];
      if (!LOCAL_PATHS.has(p)) return { status: 403, body: { error: "not allowed" } };
      // (Every turn: no repository, no Coder git, the chat's own mode; PowerShell when there is no bash.)
      const b = p === "/turn" && body && typeof body === "object" ? { ...body, repo: "", extra: [], noRepo: true, github: false, connectors: [], secrets: [], agent: "", ...(sh.shell === "powershell" ? { setup: { script: "", vars: { CODER_USE_POWERSHELL_TOOL: "1", CODER_DEFAULT_SHELL: "powershell" } } } : { setup: { script: "", vars: {} } }) } : body;
      return callIn(app, { method, path, body: b });
    },
  };
}

// RUN BY THE DESKTOP APP: told the folder and the model's address on its IPC channel, then each request.
if (import.meta.url === "file://" + process.argv[1] || process.env.CODER_LOCAL_RUNNER === "1") {
  if (typeof process.send !== "function") { console.error("coder-local: run only by the desktop app"); process.exit(2); }
  let runner = null;
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const scratch = (n) => mkdtempSync(join(tmpdir(), "coder-local-" + n + "-"));
  process.on("message", async (m) => {
    if (!m || typeof m !== "object") return;
    if (m.type === "init" && !runner) {
      try { runner = await makeLocalRunner({ folder: m.folder, model: m.model, memRoot: scratch("mem"), gitRoot: scratch("git"), bgRoot: scratch("bg") }); process.send({ type: "ready", folder: runner.folder, shell: runner.shell }); }
      catch (e) { process.send({ type: "error", error: String((e && e.message) || e).slice(0, 200) }); }
      return;
    }
    if (m.type === "token" && runner) { runner.renew(m.model); return; }
    if (m.type === "call") {
      const r = runner ? await runner.call(m.method, m.path, m.body) : { status: 503, body: { error: "not ready" } };
      process.send({ type: "reply", id: m.id, ...r });
    }
  });
  process.on("disconnect", () => process.exit(0));
}
