// THE PAGE OVER THE DESKTOP APP'S REAL RUNNER (2026-12-30): desktop/local.js starts container/coder-local.mjs in a program of its own, as
// the installed app does; its commands are real processes. The AI is scripted (`answer`), through the Worker's own route. No paid call.
import http from "node:http";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as L from "../../src/coder-local.mjs";
import * as R from "../../src/coder-routes.mjs";
import { site } from "../phone-site.mjs";
import { wait } from "../tool-line-kit.mjs";

const require = createRequire(import.meta.url), here = dirname(fileURLToPath(import.meta.url));
const INSTALL = "0123456789abcdef0123456789abcdef", uid = "user-1234567890abcdef";
let n = 0;
export const says = (text) => ({ output: [{ type: "message", content: [{ type: "output_text", text }] }] });
export const runs = (command, more = {}) => ({ output: [{ type: "function_call", call_id: "c" + (++n), name: "bash", arguments: JSON.stringify({ command, ...more }) }] });
export const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
export const until = async (f, ms = 20_000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await wait(60); } };

/** `answer(words)`: the AI's next answer, by the person's last message and what came since (→ says(…) or runs(…)). */
export async function realDesk(b, answer, { width = 1180, height = 820, dark = false, scale = 1, hold = {} } = {}) {
  const m = new Map(), bucket = { async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "xai-test-key-000", CODER_BUCKET: bucket }, deps = { authUser: async () => ({ id: uid, email: "me@x.y" }), coderAllowed: R.coderAllowed };
  await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Test" }) }), env, deps);
  const asked = [], srv = http.createServer(async (req, res) => {
    let body = ""; for await (const c of req) body += c;
    const ai = async () => {
      if (/safety checker of Coder's auto mode/.test(body)) return says('{"decision":"allow"}');
      const input = JSON.parse(body).input || [], said = (x) => (typeof x.content === "string" ? x.content : (x.content || []).map((y) => y.text || "").join(" ")), at = input.map((x) => x.role === "user" && /\[step/.test(said(x))).lastIndexOf(true);
      asked.push(JSON.stringify(input)); return answer(at < 0 ? "" : said(input[at]), input.slice(at + 1).filter((x) => x.type === "function_call_output").length);
    };
    const r = req.url === L.DESKTOP_PATH ? await L.handleDesktopRegister(new Request("http://x" + req.url, { method: "POST", headers: req.headers, body }), env, deps)
      : await L.handleLocalModel(new Request("http://x" + req.url, { method: "POST", headers: req.headers, body }), env, deps, { fetchFn: async () => new Response(JSON.stringify(await ai()), { status: 200, headers: { "content-type": "application/json" } }) });
    res.writeHead(r.status, { "content-type": "application/json" }); res.end(await r.text());
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const d = realpathSync(mkdtempSync(join(tmpdir(), "coder-rd-"))), home = join(d, "home"), folder = join(home, "shop"); mkdirSync(folder, { recursive: true });
  writeFileSync(join(d, "i.json"), JSON.stringify({ id: INSTALL }));
  const { makeLocal } = require("../../desktop/local.js"), { makeFolders } = require("../../desktop/folders.js"), folders = makeFolders({ file: join(d, "f.json"), home }); folders.add(folder); folders.trust(folder);
  const id = "local-real1", log = [], pids = new Set();
  await bucket.put("coder/" + uid + "/" + id + "/meta.json", JSON.stringify(L.localChatMeta(id, { folder, computer: "Test", computerId: INSTALL })));
  const { spawn } = await import("node:child_process");
  const local = makeLocal({ server: "http://127.0.0.1:" + srv.address().port, script: join(here, "..", "..", "container", "coder-local.mjs"), execPath: process.execPath, folders, installFile: join(d, "i.json"), computer: "Test", onWake: () => {},
    spawn: (...a) => { const c = spawn(...a); pids.add(c.pid); return c; }, env: { ...process.env, HOME: home, CODER_LOCAL_TEST: "1", CODER_ENABLE_PROMPT_SUGGESTION: "false" } });
  await local.signin({ token: "t", proof: "p" });
  // Coder's server, as the page sees it: the chat's record, kept here.
  const T = Date.now() - 6e5, chat = { events: [{ type: "user", text: "Hello", at: T }, { type: "done", text: "Hi there.", at: T + 1 }], messages: [], saves: [], meta: { id, title: "My shop", repo: "", base: "", branch: "", where: "local", computer: "Test", computerId: INSTALL, folder, status: "idle", mode: "auto", turn: 1, at: T } };
  const api = async (key, body) => {
    const one = new RegExp("^(\\w+) /api/coder/projects/" + id + "(?:/([\\w-]+))?$").exec(key.split("?")[0]);
    if (key === "GET /api/coder/projects") return { projects: chat.gone ? [] : [chat.meta] };
    if (!one) return undefined;
    if (one[2] === "local-setup") { if (hold.setup) await hold.setup; return { ok: true, toolsPage: {}, rules: { allow: ["Bash(*)"] }, mode: "auto" }; }
    if (one[2] === "local-save") {
      chat.saves.push(body); chat.events = body.replace ? body.events : chat.events.concat(body.events || []);
      if (body.partial !== true) { if (Array.isArray(body.messages)) chat.messages = body.messages; chat.meta = { ...chat.meta, turn: chat.meta.turn + 1, at: Date.now(), ...(Number(body.turnAt) > 0 ? { localTurnAt: Number(body.turnAt) } : {}) }; }
      return { ok: true, project: chat.meta };
    }
    if (one[1] === "DELETE") { chat.gone = true; return { ok: true }; }
    if (one[2] === "archive") { chat.meta = { ...chat.meta, archived: Date.now() }; return { ok: true, project: chat.meta }; }
    return { ok: true, project: chat.meta, events: chat.events, messages: chat.messages, queue: [] };
  };
  const init = `(() => { if (window.top !== window) return; const on = (n) => (a) => window.__real(n, a === undefined ? null : a);
    const l = { info: async () => ({ computer: "Test", computerId: "${INSTALL}", platform: "darwin", home: ${JSON.stringify(home)}, signedIn: true, envNet: true }), signin: async () => ({ ok: true, computerId: "${INSTALL}" }), forget: async () => true, inspect: async () => ({ problem: "", grants: { allow: [], dirs: [], mode: "", hooks: [], files: [], bad: [] } }), settings: async () => ({}), setSettings: async (o) => o, archived: async () => ({}), envs: async () => [], trust: async () => true, recent: async () => [{ path: ${JSON.stringify(folder)}, name: "shop", trusted: true }] };
    for (const n of ["start", "stop", "call"]) l[n] = on(n); window.gofartherDesktop = { local: l, platform: "darwin" }; })();`;
  const bridge = async (what, a) => {
    if (what === "call") { const p = String(a.path).split("?")[0]; log.push(p); if (hold[p]) await hold[p]; return local.call({ ...a, token: "t", proof: "p" }); }
    log.push(what); return what === "start" ? local.start({ ...a, token: "t", proof: "p" }) : local.stop(a);
  };
  const s = await site({ newContext: async (c) => { const x = await b.newContext(c); await x.exposeFunction("__real", bridge); return x; } }, { width, height, scale, dark, touch: false, init, api, list: true });
  const p = s.page, open = async () => { await p.evaluate((x) => window.CoderView.split.open(x), id); await p.waitForFunction(() => /Hi there\./.test((document.querySelector("#gfApp .cd-thread") || {}).innerText || ""), null, { timeout: 20_000 }); await wait(300); };
  await open();
  return { p, s, id, chat, log, local, folder, pids, asked, hold, open,
    send: async (t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); },
    idle: () => p.waitForFunction(() => !document.querySelector("#gfApp #cdStop"), null, { timeout: 40_000 }), working: () => p.waitForSelector("#gfApp #cdStop", { timeout: 20_000 }),
    words: () => p.evaluate(() => (document.querySelector("#gfApp .cd-thread") || document.body).innerText), link: () => p.evaluate(() => (document.querySelector("#gfApp .cd-bglink") || {}).textContent || ""),
    reload: async () => { await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForFunction(() => !!(window.CoderView && window.CoderView.split)); await wait(1200); await open(); },
    end: async () => { const bad = s.errors; await s.ctx.close(); await local.stopAll(); await new Promise((ok) => srv.close(ok)); rmSync(d, { recursive: true, force: true }); if (bad.length) throw new Error("the page threw: " + bad.join("; ")); } };
}
