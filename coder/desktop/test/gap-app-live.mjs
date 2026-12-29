// TIMERS, SCHEDULED TASKS, PLANS AND PAGES IN THE REAL DESKTOP APP (the gap pass of 2026-12-22 over docs/tool-by-tool.md sections
// 10, 11 and 14). The real app (Electron, main.js) opens the real page from Coder's real Worker (coder/worker.js, run here on a
// storage of its own), the real runner works in a temp folder, and the clock is the real clock: a timer is waited for, the app
// is quit and opened again. Stand-ins only for what is outside: the sign-in service, and in a dry run the model.
//   GAPAPP_DRY=1   no AI call: a scripted model (free; the test buttons' suite "app-dry")
//   otherwise      real Grok 4.7 for the chats' own messages (PAID, suite "app-ai"); each run stops at GAPAPP_MAX_USD.
// GAPAPP_ONLY: parts, comma-separated ("max=0.4" lowers the budget): timers, task, private, plan, pages, told, reopen, terminal, changes, two, updates, schedule, crash, units. GAPAPP_OUT: the log, results and pictures.
// Nothing else is reachable: every address but gofarther.dev (this file's own server) is refused by the proxy the app is given.
// Its certificate is made here for this run, trusted only by the app this file starts, and thrown away with the temp folder.
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, appendFileSync, readdirSync, statSync, existsSync, rmSync, realpathSync } from "node:fs";
import { createServer as httpServer } from "node:http";
import { createServer as tlsServer } from "node:https";
import { connect } from "node:net";
import { createRequire } from "node:module";
import { signInApp, signedOut } from "./app-signin.mjs";
import { passOn } from "../../test/live-answer.mjs";
import { spawn, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, extname } from "node:path";
import { fileURLToPath } from "node:url";
import WORKER from "../../worker.js";
import { CODER_ENDPOINT } from "../../container/coder-model.mjs";

const KEY = String(process.env.XAI_API_KEY || ""); delete process.env.XAI_API_KEY;
const DRY = process.env.GAPAPP_DRY === "1", WIN = process.platform === "win32", MAC = process.platform === "darwin";
const SET = (WIN ? "windows" : MAC ? "mac" : "linux") + (DRY ? "-dry" : "");
const ONLY = String(process.env.GAPAPP_ONLY || "all").split(/[\s,]+/).filter((x) => x && x !== "all");
const wants = (id) => !ONLY.length || ONLY.includes(id);
const LOWER = ONLY.filter((x) => /^max=\d/.test(x)).map((x) => Number(x.slice(4)));
for (let i = ONLY.length - 1; i >= 0; i--) if (/^max=/.test(ONLY[i])) ONLY.splice(i, 1);
const MAX_USD = Math.min(1.2, Number(process.env.GAPAPP_MAX_USD || 1.2), ...LOWER);
const OUT = process.env.GAPAPP_OUT || join(tmpdir(), "gap-app");
mkdirSync(OUT, { recursive: true });
const LOG = join(OUT, "gap-app-" + SET + ".log");
const log = (...a) => { const s = a.join(" "); console.log(s); appendFileSync(LOG, s + "\n"); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const results = [];
const check = (what, pass, detail = "") => { results.push({ what, pass: !!pass, detail: String(detail) }); log((pass ? "  PASS  " : "  FAIL  ") + what + (detail ? "  — " + String(detail).replace(/\s+/g, " ").slice(0, 300) : "")); return !!pass; };
async function until(fn, ms, every = 250) { const end = Date.now() + ms; for (;;) { let v = null; try { v = await fn(); } catch { v = null; } if (v) return v; if (Date.now() > end) return null; await sleep(every); } }
if (!DRY && !KEY) { console.log("XAI_API_KEY is not set: nothing run."); process.exit(1); }

// ── Places ──
const top = realpathSync(mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), "gapapp-")));
const home = join(top, "home"), proj = join(home, "work", "app"), ud = join(top, "ud"), certs = join(top, "certs");
for (const d of [join(home, ".coder"), proj, ud, certs]) mkdirSync(d, { recursive: true });
writeFileSync(join(proj, "README.md"), "# App\n");
const gone = join(home, "work", "gone"); if (wants("schedule")) mkdirSync(gone, { recursive: true }); // (The part "schedule" deletes it.)
// (A folder the person chose in the system's dialog, which a test cannot click: the list's own file, not yet trusted.)
writeFileSync(join(ud, "local-folders.json"), JSON.stringify([proj, ...(wants("schedule") ? [gone] : [])].map((f) => ({ path: f, trusted: false, at: Date.now() }))));

// ── The certificate ──
function ssl(args) { const r = spawnSync("openssl", args, { cwd: certs, encoding: "utf8" }); if (r.status !== 0) throw new Error("openssl: " + (r.stderr || r.error)); }
writeFileSync(join(certs, "ca.cnf"), "[req]\ndistinguished_name=dn\nx509_extensions=v3\nprompt=no\n[dn]\nCN=Gap test CA\n[v3]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\n");
writeFileSync(join(certs, "leaf.cnf"), "[req]\ndistinguished_name=dn\nprompt=no\n[dn]\nCN=gofarther.dev\n[v3]\nbasicConstraints=CA:FALSE\nsubjectAltName=DNS:gofarther.dev,DNS:*.gofarther.dev\nextendedKeyUsage=serverAuth\n");
ssl(["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-keyout", "ca.key", "-out", "ca.crt", "-config", "ca.cnf"]);
ssl(["req", "-newkey", "rsa:2048", "-nodes", "-keyout", "leaf.key", "-out", "leaf.csr", "-config", "leaf.cnf"]);
ssl(["x509", "-req", "-in", "leaf.csr", "-CA", "ca.crt", "-CAkey", "ca.key", "-CAcreateserial", "-days", "2", "-out", "leaf.crt", "-extfile", "leaf.cnf", "-extensions", "v3"]);

// ── Coder's Worker on its own storage ──
const store = new Map(); let etagN = 0;
const objOf = (k, x) => ({ key: k, size: x.v.length, etag: x.e, httpEtag: '"' + x.e + '"', uploaded: x.at, httpMetadata: x.h || {}, customMetadata: x.c || {}, writeHttpMetadata(h) { if (x.h && x.h.contentType) h.set("content-type", x.h.contentType); } });
const bodyOf = (k, x) => ({ ...objOf(k, x), text: async () => new TextDecoder().decode(x.v), json: async () => JSON.parse(new TextDecoder().decode(x.v)), arrayBuffer: async () => x.v.buffer.slice(x.v.byteOffset, x.v.byteOffset + x.v.byteLength), get body() { return new Blob([x.v]).stream(); } });
const bucket = {
  async get(k) { return store.has(k) ? bodyOf(k, store.get(k)) : null; },
  async head(k) { return store.has(k) ? objOf(k, store.get(k)) : null; },
  async put(k, v, o = {}) {
    const at = store.get(k), c = o.onlyIf;
    if (c) { const im = c instanceof Headers ? c.get("if-match") : c.etagMatches, nm = c instanceof Headers ? c.get("if-none-match") : c.etagDoesNotMatch, bare = (x) => String(x).replace(/"/g, ""); if (im && (!at || bare(im) !== at.e)) return null; if (nm && (nm === "*" ? !!at : at && bare(nm) === at.e)) return null; }
    const b = v === null || v === undefined ? new Uint8Array() : new Uint8Array(await new Response(v).arrayBuffer());
    const x = { v: b, e: "e" + ++etagN, at: new Date(), h: o.httpMetadata, c: o.customMetadata };
    store.set(k, x); return objOf(k, x);
  },
  async delete(k) { for (const x of Array.isArray(k) ? k : [k]) store.delete(x); },
  async list({ prefix = "", limit = 1000 } = {}) { const ks = [...store.keys()].filter((k) => k.startsWith(prefix)).sort(); return { objects: ks.slice(0, limit).map((k) => objOf(k, store.get(k))), truncated: false, delimitedPrefixes: [] }; },
};
const PUBLIC = fileURLToPath(new URL("../../public/", import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2", ".webp": "image/webp" };
const ASSETS = { fetch: async (req) => { const p = new URL(req.url).pathname, f = join(PUBLIC, p === "/" ? "index.html" : decodeURIComponent(p)); if (p.includes("..") || !existsSync(f) || !statSync(f).isFile()) return new Response("", { status: 404 }); return new Response(readFileSync(f), { headers: { "content-type": TYPES[extname(f)] || "application/octet-stream" } }); } };
const EMAIL = "ana@example.com", UID = "11111111-1111-4111-8111-111111111111";
const b64 = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
const TOKEN = b64({ alg: "none" }) + "." + b64({ sub: UID, session_id: "session-1", exp: Math.floor(Date.now() / 1000) + 86400 }) + ".x";
const USER = { id: UID, email: EMAIL, user_metadata: { name: "Ana" } };
// (A second person, for the part "two": the sign-in service answers with whoever the email or the token names.)
const EMAIL2 = "ben@example.com", UID2 = "22222222-2222-4222-8222-222222222222";
const TOKEN2 = b64({ alg: "none" }) + "." + b64({ sub: UID2, session_id: "session-2", exp: Math.floor(Date.now() / 1000) + 86400 }) + ".x";
const USER2 = { id: UID2, email: EMAIL2, user_metadata: { name: "Ben" } };
const env = { CODER_ON: "on", CODER_USERS: EMAIL + "," + EMAIL2, CODER_MODEL: "default", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: bucket, ASSETS, SUPABASE_URL: "https://auth.test.invalid", SUPABASE_ANON_KEY: "anon", APP_ORIGIN: "https://gofarther.dev", CODER_PUBLIC_URL: "https://gofarther.dev", GITHUB_APP_CLIENT_ID: "made-up", GITHUB_APP_CLIENT_SECRET: "made-up", XAI_API_KEY: DRY ? "none" : KEY };

// ── What is outside: the sign-in service (made up) and the model ──
const usage = { calls: 0, ticks: 0 }; const usd = () => usage.ticks / 1e10; let dearest = 0, capped = false;
/** Every message the model was sent, by its last owner's words: { at, last, all }. */
const asked = [];
const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((x) => (x && typeof x.text === "string" ? x.text : "")).join("\n") : "");
/** The scripted conversations: a mark in the owner's words → what the model does after it, step by step. */
const SCRIPT = [];
function dryAnswer(req) {
  const items = Array.isArray(req.input) ? req.input : [], all = JSON.stringify(items);
  const say = (text) => ({ type: "message", role: "assistant", id: "m" + Math.random(), content: [{ type: "output_text", text }] });
  if (/safety checker of Coder's auto mode/.test(String(req.instructions || "") + all)) return [say('{"decision":"allow"}')];
  if (!(req.tools || []).length) return [say("ok")];
  let k = -1, s = null;
  for (let i = items.length - 1; i >= 0 && !s; i--) if (items[i].role === "user") { const t = textOf(items[i].content); s = SCRIPT.find((x) => x.mark.startsWith("SETUP-") && t.includes(x.mark)) || SCRIPT.find((x) => t.includes(x.mark)) || null; k = i; }
  if (!s) return [say("ok (dry run)")];
  const done = items.slice(k).filter((x) => x.type === "function_call_output").length, step = s.steps[done];
  if (!step) return [say(s.end || "Done.")];
  const args = typeof step[1] === "function" ? step[1](all) : step[1];
  return [{ type: "function_call", id: "f" + Math.random().toString(16).slice(2, 10), call_id: "c" + Math.random().toString(16).slice(2, 10), name: step[0], arguments: JSON.stringify(args) }];
}
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, o = {}) => {
  const u = String(url && url.url ? url.url : url), J = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
  if (u.startsWith("https://auth.test.invalid/auth/v1/")) {
    const p = u.slice("https://auth.test.invalid/auth/v1/".length);
    if (p.startsWith("user")) { const a = new Headers(o.headers).get("authorization"); return a === "Bearer " + TOKEN ? J(USER) : a === "Bearer " + TOKEN2 ? J(USER2) : J({ error: "no" }, 401); }
    if (p.startsWith("otp")) return J({});
    const two = /ben@example\.com|refresh-2/.test(String(o.body || ""));
    if (two) return J({ access_token: TOKEN2, refresh_token: "refresh-2", expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, user: USER2 });
    return J({ access_token: TOKEN, refresh_token: "refresh-1", expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, user: USER });
  }
  if (u === CODER_ENDPOINT) {
    const text = typeof o.body === "string" ? o.body : new TextDecoder().decode(o.body), req = JSON.parse(text);
    const items = Array.isArray(req.input) ? req.input : [], users = items.filter((x) => x && x.role === "user").map((x) => textOf(x.content));
    const checker = /safety checker of Coder's auto mode/.test(String(req.instructions || "") + text), chat = (req.tools || []).length > 0 && !checker;
    if (chat) asked.push({ at: Date.now(), users, outs: items.filter((x) => x && x.type === "function_call_output").map((x) => (typeof x.output === "string" ? x.output : JSON.stringify(x.output))) });
    if (DRY) return J({ id: "r", status: "completed", output: dryAnswer(req), usage: { input_tokens: 10, output_tokens: 1, input_tokens_details: { cached_tokens: 0 } } });
    if (capped || usd() + Math.max(0.05, dearest) > MAX_USD) { if (!capped) log("THE $" + MAX_USD + " STOP: no more paid calls"); capped = true; return J({ error: { message: "the test's budget is spent" } }, 400); }
    const was = usd();
    return passOn(realFetch(CODER_ENDPOINT, { ...o, headers: { ...o.headers, authorization: "Bearer " + KEY } }), (t, how) => {
      usage.calls++;
      let used = null; try { used = JSON.parse(t).usage; } catch { for (const l of t.split("\n")) if (l.startsWith("data:") && l.includes('"usage"')) { try { const x = JSON.parse(l.slice(5)); used = (x.response && x.response.usage) || used; } catch { /* a piece */ } } }
      if (used) { usage.ticks += Number(used.cost_in_usd_ticks) || 0; dearest = Math.max(dearest, usd() - was); }
      if (how.headersMs > 30_000 || how.gapMs > 30_000 || how.cut) log("  MODEL slow: first answer after " + Math.round(how.headersMs / 1000) + " s, longest silence " + Math.round(how.gapMs / 1000) + " s" + (how.cut ? ", given up by Coder" : ""));
    });
  }
  throw new TypeError("not reachable from this test: " + u.slice(0, 80));
};

// ── gofarther.dev, here, and the only way out ──
const served = [];
const site = tlsServer({ key: readFileSync(join(certs, "leaf.key")), cert: readFileSync(join(certs, "leaf.crt")) }, async (q, s) => {
  try {
    const parts = []; for await (const x of q) parts.push(x);
    const url = "https://gofarther.dev" + q.url, h = new Headers();
    for (const [k, v] of Object.entries(q.headers)) if (v !== undefined && !k.startsWith(":") && k !== "connection") h.set(k, Array.isArray(v) ? v.join(", ") : v);
    const r = await WORKER.fetch(new Request(url, { method: q.method, headers: h, ...(q.method === "GET" || q.method === "HEAD" ? {} : { body: Buffer.concat(parts), duplex: "half" }) }), env, { waitUntil: (p) => { Promise.resolve(p).catch(() => {}); }, passThroughOnException() {} });
    if (/^\/api\//.test(q.url)) served.push(q.method + " " + q.url.split("?")[0] + " " + r.status);
    const out = {}; r.headers.forEach((v, k) => { if (k !== "content-length" && k !== "content-encoding" && k !== "transfer-encoding") out[k] = v; });
    s.writeHead(r.status, out);
    if (r.body) for await (const c of r.body) s.write(c);
    s.end();
  } catch (e) { log("SERVER ERROR " + q.method + " " + q.url + ": " + ((e && e.stack) || e)); try { s.writeHead(500); s.end("error"); } catch { /* gone */ } }
});
await new Promise((ok) => site.listen(0, "127.0.0.1", ok));
const refused = new Set();
const proxy = httpServer((q, s) => { refused.add(String(q.url).slice(0, 80)); s.writeHead(403); s.end(); });
proxy.on("connect", (q, sock, head) => {
  sock.on("error", () => {});
  if (!/^([a-z]+\.)?gofarther\.dev:443$/.test(q.url)) { refused.add(q.url); sock.end("HTTP/1.1 403 Forbidden\r\n\r\n"); return; }
  const up = connect(site.address().port, "127.0.0.1", () => { sock.write("HTTP/1.1 200 OK\r\n\r\n"); if (head.length) up.write(head); up.pipe(sock); sock.pipe(up); });
  up.on("error", () => sock.destroy());
});
await new Promise((ok) => proxy.listen(0, "127.0.0.1", ok));
const PROXY = "http://127.0.0.1:" + proxy.address().port;

// ── The app ──
const DESKTOP = fileURLToPath(new URL("../", import.meta.url));
// (Asked of the package itself: it fetches the app the first time it is asked.)
const EXE = process.env.GAPAPP_ELECTRON || createRequire(import.meta.url)("electron");
let app = null, appLog = "";
class Tab {
  constructor(ws) { this.ws = ws; this.n = 0; this.w = new Map(); ws.onmessage = (m) => { const j = JSON.parse(m.data); if (j.id && this.w.has(j.id)) { const [ok, no] = this.w.get(j.id); this.w.delete(j.id); if (j.error) no(new Error(j.error.message)); else ok(j.result); } }; ws.onclose = () => { for (const [, no] of this.w.values()) no(new Error("the page is gone")); this.w.clear(); }; }
  static open(url) { return new Promise((ok, no) => { const ws = new WebSocket(url); ws.onopen = () => ok(new Tab(ws)); ws.onerror = () => no(new Error("cdp")); }); }
  send(method, params = {}) { return new Promise((ok, no) => { const id = ++this.n; this.w.set(id, [ok, no]); this.ws.send(JSON.stringify({ id, method, params })); }); }
  async run(code) { const r = await this.send("Runtime.evaluate", { expression: "(async () => { " + code + " })()", awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(String((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text).slice(0, 400)); return r.result.value; }
  /** A real click at the middle of the element. */
  async click(sel) {
    const at = await until(() => this.run("const e = document.querySelector(" + JSON.stringify(sel) + "); if (!e || e.disabled) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;"), 20000);
    if (!at) throw new Error("nothing to click: " + sel);
    for (const type of ["mousePressed", "mouseReleased"]) await this.send("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: "left", clickCount: 1 });
  }
  async key(key, code, n) { for (const type of ["keyDown", "keyUp"]) await this.send("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode: n, ...(type === "keyDown" && key === "Enter" ? { text: "\r" } : {}) }); }
  async shot(name) { try { const r = await this.send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(OUT, name + "-" + SET + ".png"), Buffer.from(r.data, "base64")); } catch (e) { log("  (no picture " + name + ": " + e.message + ")"); } }
}
let port = 0;
const targets = async () => (await (await realFetch("http://127.0.0.1:" + port + "/json/list")).json());
async function tabOf(test, ms = 90000) { const t = await until(async () => (await targets()).find((x) => x.webSocketDebuggerUrl && test(x)), ms, 400); if (!t) throw new Error("no such window; the app said: " + appLog.slice(-1500)); return Tab.open(t.webSocketDebuggerUrl); }
/** Asked of the app's main process, which the page can't do: the app's window put away (hidden, as a Mac does when it is closed), and
 *  whether it is on the screen. (Coder's voice has a window that is never shown.) */
async function mainSays(code) {
  const [m] = await (await realFetch("http://127.0.0.1:" + (port + 20000) + "/json/list")).json(), t = await Tab.open(m.webSocketDebuggerUrl);
  const r = await t.run("const { BaseWindow } = process.mainModule.require('electron'); return " + code); t.ws.close(); return r;
}
const putAway = () => mainSays("BaseWindow.getAllWindows().filter((w) => w.isVisible()).map((w) => w.hide()).length;"), onScreen = () => mainSays("BaseWindow.getAllWindows().some((w) => w.isVisible());");
async function openApp() {
  port = 20000 + Math.floor(Math.random() * 20000); appLog = "";
  const e = {}; for (const [k, v] of Object.entries(process.env)) if (!/TOKEN|SECRET|PASSWORD|_KEY$|^ACTIONS_|PROXY$|_proxy$/i.test(k)) e[k] = v;
  Object.assign(e, { HOME: home, USERPROFILE: home, HTTPS_PROXY: PROXY, HTTP_PROXY: PROXY, NO_PROXY: "127.0.0.1,localhost", NODE_USE_ENV_PROXY: "1", NODE_EXTRA_CA_CERTS: join(certs, "ca.crt"), CODER_ENABLE_PROMPT_SUGGESTION: "false" });
  delete e.ELECTRON_RUN_AS_NODE; delete e.GOFARTHER_HOME;
  if (WIN) { e.APPDATA = join(home, "AppData", "Roaming"); e.LOCALAPPDATA = join(home, "AppData", "Local"); mkdirSync(e.APPDATA, { recursive: true }); mkdirSync(e.LOCALAPPDATA, { recursive: true }); }
  app = spawn(EXE, [DESKTOP, "--no-sandbox", "--password-store=basic", "--use-mock-keychain", "--ignore-certificate-errors", "--proxy-server=" + PROXY, "--remote-debugging-port=" + port, "--inspect=127.0.0.1:" + (port + 20000), "--user-data-dir=" + ud], { cwd: DESKTOP, env: e, stdio: ["ignore", "pipe", "pipe"] });
  const a = app; a.on("exit", (c) => { a.ended = true; log("  (the app ended" + (c === null ? "" : ", code " + c) + ")"); });
  for (const s of [app.stdout, app.stderr]) s.on("data", (d) => { appLog = (appLog + d).slice(-20000); });
  const isCoder = (x) => /^https:\/\/gofarther\.dev\//.test(x.url) && x.type !== "iframe" && !/\/page\//.test(x.url);
  const first = await until(async () => { const t = await targets(); return t.find(isCoder); }, 90000, 400);
  if (!first) throw new Error("the app did not open; it said: " + appLog.slice(-1500));
  // (Signed out: the card signs in, email and code, as a person's would.)
  await sleep(1500);
  await until(async () => { const t = (await targets()).find(isCoder); return !t || (await tabOf(isCoder)).run("return !document.getElementById('gfGate') || !!document.querySelector('#cdSideNew') || !document.getElementById('gfForm').hidden;").catch(() => false); }, 20000);
  let signed = !(await signedOut({ targets, tabOf }));
  if (!signed) {
    const s = await signInApp({ targets, tabOf, email: EMAIL });
    if (!s.b || !s.b.ok) throw new Error("not signed in: " + JSON.stringify(s) + " " + served.slice(-5).join(" | "));
  }
  const p = await tabOf(isCoder);
  await p.send("Page.enable").catch(() => {});
  if (!(await until(() => p.run("return !!(window.CoderView && window.CoderView._state && window.CoderView._state.local && window.CoderView._state.local.info && document.querySelector('#cdSideNew'));"), 60000))) throw new Error("Coder's page did not come up: " + JSON.stringify(await p.run("return { url: location.href, text: document.body.innerText.slice(0, 400) };").catch(String)) + " " + served.slice(-8).join(" | "));
  // (NOTHING IS CLICKED OR TYPED BEFORE THE WINDOW SHOWS ITS FIRST PICTURE, as no person could: Chromium drops input sent before it. On a
  // Mac's very first start the page answers a second or two sooner, and made-up clicks and Enter were lost. 2026-12-23.)
  const drawn = () => p.run("const f = performance.getEntriesByName('first-contentful-paint')[0]; return { now: Math.round(performance.now()), first: f ? Math.round(f.startTime) : 0, seen: document.visibilityState };");
  const d0 = await drawn();
  if (!(await until(async () => (await drawn()).first, 60000, 50))) throw new Error("the window never drew the page: " + JSON.stringify(await drawn()));
  await p.run("await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(ok, 100))));");
  log("  (the page answered at " + d0.now + " ms, " + (d0.first ? "its first picture was there" : "with no picture yet") + "; first picture at " + (await drawn()).first + " ms)");
  return { p, signedByItself: signed };
}
async function quitApp(p) {
  const a = app;
  try { const v = await (await realFetch("http://127.0.0.1:" + port + "/json/version")).json(); const b = await Tab.open(v.webSocketDebuggerUrl); b.send("Browser.close").catch(() => {}); } catch { /* ended already */ }
  if (!(await until(() => a.ended, 15000))) { a.kill(); await until(() => a.ended, 10000); }
  await sleep(1500);
}
/** The app killed with no chance to tidy up, as in a crash or a power cut. */
async function killApp() {
  const a = app;
  if (WIN) spawnSync("taskkill", ["/pid", String(a.pid), "/T", "/F"]); else a.kill("SIGKILL");
  await until(() => a.ended, 15000); await sleep(1500);
}
const st = (p, code) => p.run("const S = window.CoderView._state; " + code);
/** A new chat in the folder, through the new-chat screen, its first message typed and sent. */
async function newChat(p, text, { priv = false, mode = "" } = {}) {
  await p.click("#cdSideNew");
  await until(() => st(p, "return !S.project || !S.project.id;"), 10000);
  await sleep(500);
  // (The folder: picked from the list, then "Trust this folder?" answered yes the first time.)
  await p.run("const S = window.CoderView._state; if (!S.local.pick || S.local.pick !== " + JSON.stringify(proj) + ") { const f = (await window.gofartherDesktop.local.recent()).find((x) => x.path === " + JSON.stringify(proj) + "); if (!f) throw new Error('the folder is not on the list'); if (!f.trusted && !(await window.gofartherDesktop.local.trust(f.path))) throw new Error('not trusted'); S.local.recent = await window.gofartherDesktop.local.recent(); S.local.pick = f.path; S.local.pickRepo = ''; }");
  if (priv) { await p.click("#cdNlPrivate"); if (!(await until(() => st(p, "return S.nlPrivate === true;"), 5000))) throw new Error("the private switch did not turn on"); }
  const was = await st(p, "return S.project ? S.project.id : '';");
  await type(p, text);
  const id = await until(() => st(p, "return S.project && S.project.id && S.project.id !== " + JSON.stringify(was) + " ? S.project.id : '';"), 30000);
  if (!id) throw new Error("no chat was made: " + (await st(p, "return JSON.stringify({ err: S.local.error, e2: S.error, pick: S.local.pick, text: document.body.innerText.slice(0, 600) });")));
  return id;
}
async function type(p, text) {
  const sel = await until(() => p.run("return ['#cdNlIn', '#cdNlText', '#cdIn'].find((s) => { const e = document.querySelector(s); return e && e.getBoundingClientRect().width; }) || '';"), 15000);
  if (!sel) throw new Error("no box to type in");
  await p.click(sel);
  await p.run("document.querySelector(" + JSON.stringify(sel) + ").focus();");
  await p.send("Input.insertText", { text });
  await sleep(200);
  await p.key("Enter", "Enter", 13);
}
const idle = (p, ms = 120000) => until(() => st(p, "return S.project && !S.running && (S.events || []).some((e) => e.type === 'done' || e.type === 'error');"), ms);
/** How many of the model's conversations were started with these words, and when: a timer that fired. */
const firesOf = (mark, since = 0) => { const seen = []; for (const a of asked) if (a.at >= since && a.users.length && a.users.at(-1).includes(mark) && !a.users.at(-1).includes("SETUP-")) { const n = a.users.filter((u) => u.includes(mark)).length; const last = seen.at(-1); if (!last || last.n !== n || last.first !== a.users[0]) seen.push({ at: a.at, n, first: a.users[0] }); } return seen; };
const filesWith = (dir, needle, raw = "") => { const out = [], b = raw ? Buffer.from(raw, "latin1") : Buffer.from(needle); const walk = (d) => { let l = []; try { l = readdirSync(d, { withFileTypes: true }); } catch { return; } for (const x of l) { const f = join(d, x.name); if (x.isDirectory()) walk(f); else if (x.isFile()) { try { if (readFileSync(f).includes(b)) out.push(f.slice(top.length)); } catch { /* in use */ } } } }; walk(dir); return out; };
const kept = () => { try { return JSON.parse(readFileSync(join(ud, "session-crons.json"), "utf8")).chats || {}; } catch { return {}; } };
const keptPrompts = () => Object.values(kept()).flat().map((j) => j.prompt);
const say = (name, args) => name + " " + JSON.stringify(args);
/** A message that has the model make these calls: scripted in a dry run, told in words to Grok. */
function task(mark, steps, { end = "Done.", words = "" } = {}) {
  SCRIPT.push({ mark, steps, end });
  return mark + ". Tool test: make exactly these tool calls, one at a time, in this order, with exactly these arguments, and nothing else (use tool_search first only to load a tool that is not loaded): " + steps.map(([n, a], k) => "(" + (k + 1) + ") " + (words && words[k] ? words[k] : say(n, a))).join("; ") + ". Then say " + end;
}
/** Every card the open chat shows, answered Yes (or `choice`) by a click. */
async function answerCards(p, choice = "yes", ms = 60000) {
  let n = 0; const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await st(p, "return !S.running && (S.events || []).some((e) => e.type === 'done');")) break;
    const has = await p.run("return !!document.querySelector('[data-perm-choice=\"" + choice + "\"]:not(:disabled)');").catch(() => false);
    if (has) { await p.click('[data-perm-choice="' + choice + '"]:not(:disabled)'); n++; await sleep(1200); } else await sleep(400);
  }
  return n;
}

let p = null;
const minuteAt = (ms) => { const d = new Date(Math.ceil((Date.now() + ms) / 60000) * 60000); return { d, cron: d.getMinutes() + " " + d.getHours() + " " + d.getDate() + " " + (d.getMonth() + 1) + " *" }; };
const part = async (id, what, fn) => { if (!wants(id) || capped) return; log("\n═════ " + id + ": " + what + " ═════"); const t0 = Date.now(), c0 = usd(); try { await fn(); } catch (e) { check(id + " ran to its end", false, (e && e.stack) || e); if (p) await p.shot("error-" + id); } log("  (" + Math.round((Date.now() - t0) / 1000) + " s" + (DRY ? "" : ", $" + (usd() - c0).toFixed(4)) + ")"); };
try {
  log("gap-app: set " + SET + " | " + process.platform + " " + process.arch + " node " + process.version + " | app " + JSON.parse(readFileSync(join(DESKTOP, "package.json"), "utf8")).version + " | parts " + (ONLY.join(",") || "all") + (DRY ? "" : " | budget $" + MAX_USD));
  p = (await openApp()).p;
  check("the real app opened, signed in through its card, with Coder's page in it", true, await p.run("return location.href;"));

  // (Only when named: the first message right after signing in, over and over, each time as on a new computer; "times=" rounds.
  // Found on the Mac, 2026-12-23: Enter did nothing in the new-chat box and the message stayed there. Each round says where the keys went.)
  if (ONLY.includes("first-chat")) await part("first-chat", "signed in for the first time, the first message goes with Enter", async () => {
    const rounds = Number((ONLY.find((x) => x.startsWith("times=")) || "").slice(6)) || 8;
    for (let r = 0; r < rounds; r++) {
      // (Round 1 is the app's very first start on this computer, the one opened above: that is where it was seen.)
      let itself = "first start";
      if (r) {
        await quitApp(p); rmSync(ud, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); mkdirSync(ud, { recursive: true }); store.clear();
        writeFileSync(join(ud, "local-folders.json"), JSON.stringify([{ path: proj, trusted: false, at: Date.now() }]));
        const o = await openApp(); p = o.p; itself = String(o.signedByItself);
      }
      await p.run("window.__keys = []; const n = (e) => e ? (e.id || String(e.className || '') || e.tagName || 'document') : ''; const log = (...a) => window.__keys.push([Math.round(performance.now()), ...a, document.hasFocus() ? '' : 'NOT IN FRONT']); for (const k of ['focusin', 'focusout', 'keydown', 'input', 'mousedown']) document.addEventListener(k, (e) => log(k, n(e.target), e.key || ''), true); for (const k of ['blur', 'focus']) window.addEventListener(k, (e) => { if (e.target === window) log('window ' + k); }); document.addEventListener('visibilitychange', () => log('page ' + document.visibilityState));");
      let why = ""; try { await newChat(p, "Hello, round " + (r + 1) + "."); } catch (e) { why = String(e.message).slice(0, 120); }
      const at = await p.run("return JSON.stringify({ box: (document.querySelector('#cdNlIn') || {}).value, on: document.activeElement && (document.activeElement.id || document.activeElement.className || document.activeElement.tagName), hasFocus: document.hasFocus(), seen: document.visibilityState, dialogs: [...document.querySelectorAll('[role=dialog]')].map((d) => d.innerText.slice(0, 80)), keys: window.__keys.slice(-30) });").catch(String); if (why) log("  " + at);
      check("round " + (r + 1) + ": the chat starts", !why, (why ? why + " " : "") + "signed in by itself " + itself + " " + at);
      if (why) await p.shot("first-chat-" + (r + 1));
    }
  });
  let timerChat = "", missed = null;
  await part("timers", "cron_create and schedule_wakeup fire in the real app, at their real time", async () => {
    missed = minuteAt(wants("reopen") ? 5 * 60_000 : 10 * 60_000);
    const far = "17 4 1 1 *";
    timerChat = await newChat(p, task("SETUP-TIMERS", [
      ["cron_create", { cron: "* * * * *", prompt: "Say TICK-A", recurring: true }],
      ["cron_create", { cron: far, prompt: "Say FAR-ONE", recurring: false }],
      ["schedule_wakeup", { delaySeconds: 60, reason: "gap test", prompt: "Say WAKE-UP", noop: false }],
    ]));
    SCRIPT.push({ mark: "Say TICK-A", steps: [], end: "TICK-A" }, { mark: "Say WAKE-UP", steps: [], end: "WAKE-UP" });
    await idle(p);
    const t0 = Date.now();
    check("its jobs are kept on this computer (not the wake-up)", await until(() => keptPrompts().includes("Say TICK-A") && keptPrompts().includes("Say FAR-ONE"), 15000), JSON.stringify(keptPrompts()));
    check("schedule_wakeup is not kept, as in the reference", !keptPrompts().includes("Say WAKE-UP"));
    const fired = await until(() => firesOf("Say TICK-A", t0)[0], 150000);
    check("the every-minute job fired by itself", fired, fired ? "after " + Math.round((fired.at - t0) / 1000) + " s, at second " + new Date(fired.at).getSeconds() : "not in 150 s");
    const wake = await until(() => firesOf("Say WAKE-UP", t0)[0], 120000);
    check("the wake-up fired by itself, no sooner than its delay", wake && wake.at - t0 > 45000, wake ? "after " + Math.round((wake.at - t0) / 1000) + " s" : "not in time");
    await idle(p);
    check("its answer is in the chat", await until(() => st(p, "return (S.events || []).some((e) => e.type === 'done' && /TICK-A/.test(e.text || ''));"), 30000));
    await p.shot("timer-fired");
  });

  await part("task", "a scheduled task made from a chat runs by itself as a new chat", async () => {
    const at = new Date(Math.ceil((Date.now() + 100_000) / 60000) * 60000), pad = (n) => String(n).padStart(2, "0"), off = -at.getTimezoneOffset();
    const fireAt = at.getFullYear() + "-" + pad(at.getMonth() + 1) + "-" + pad(at.getDate()) + "T" + pad(at.getHours()) + ":" + pad(at.getMinutes()) + ":00" + (off < 0 ? "-" : "+") + pad(Math.floor(Math.abs(off) / 60)) + ":" + pad(Math.abs(off) % 60);
    SCRIPT.push({ mark: "Say TASK-RAN", steps: [], end: "TASK-RAN" });
    await newChat(p, task("SETUP-TASK", [["create_scheduled_task", { taskId: "gap-task", description: "Gap test", prompt: "Say TASK-RAN", fireAt }]]));
    const cards = await answerCards(p);
    await p.shot("task-card");
    await idle(p);
    const list = await p.run("return (await window.gofartherDesktop.scheduled.list()).map((t) => ({ name: t.name, next: t.next || t.nextAt, enabled: t.enabled }));").catch((e) => String(e));
    check("the task is on this computer's list", /gap-task/.test(JSON.stringify(list)), JSON.stringify(list) + " · cards " + cards + " · told " + JSON.stringify((asked.findLast((a) => a.users.some((u) => u.includes("SETUP-TASK"))) || { outs: [] }).outs).slice(0, 200));
    const ran = await until(() => asked.find((a) => a.users.some((u) => u.includes("Say TASK-RAN")) && !a.users.some((u) => u.includes("SETUP-TASK"))), 400000); // (Up to 160 s to its time, two minutes' spread, one minute's check.)
    check("it ran at its time, as a chat of its own", ran && ran.at >= at.getTime() - 1000, ran ? Math.round((ran.at - at.getTime()) / 1000) + " s after its time" : "not in 400 s");
    check("it is in its history as run, and a one-time task is off after it", await until(async () => { const t = JSON.stringify(await p.run("return (await window.gofartherDesktop.scheduled.list()).filter((t) => /gap-task/.test(JSON.stringify(t)));")); return /"enabled":false/.test(t) ? t : null; }, 30000));
  });

  let privChat = "";
  await part("private", "a private chat's timers: they fire while it is open, and nothing of them is written on this computer", async () => {
    SCRIPT.push({ mark: "Say PRIV-TICK", steps: [], end: "PRIV-TICK" });
    privChat = await newChat(p, task("SETUP-PRIVATE", [["cron_create", { cron: "* * * * *", prompt: "Say PRIV-TICK", recurring: true, durable: true }]]), { priv: true });
    check("the chat is private", /^priv-/.test(privChat), privChat);
    await idle(p);
    const t0 = Date.now(), fired = await until(() => firesOf("Say PRIV-TICK", t0)[0], 150000);
    check("its timer fired while it was open", fired, fired ? "after " + Math.round((fired.at - t0) / 1000) + " s" : "not in 150 s");
    await idle(p);
    check("no timer of it is kept", !keptPrompts().includes("Say PRIV-TICK") && !Object.keys(kept()).some((k) => /^priv-/.test(k)), JSON.stringify(Object.keys(kept())));
    check("nothing of it is on Coder's server", ![...store].some(([k, x]) => k.includes(privChat) || Buffer.from(x.v).includes("PRIV-TICK")));
    const f = [...filesWith(home, "PRIV-TICK"), ...filesWith(ud, "PRIV-TICK")];
    check("its words are in no file of the app or the home folder", !f.length, f.join(" "));
  });

  await part("plan", "the plan card in the real app: Plan mode, the plan file in plansDirectory, approved into the mode before", async () => {
    mkdirSync(join(proj, ".coder"), { recursive: true });
    writeFileSync(join(proj, ".coder", "settings.json"), JSON.stringify({ plansDirectory: "docs/plans" }));
    const named = (all) => { const m = [...all.matchAll(/create your plan at (.+?) using the write tool/g)].at(-1); return m ? JSON.parse('"' + m[1] + '"') : "NOT-NAMED.md"; };
    await newChat(p, task("SETUP-PLAN", [["enter_plan_mode", {}], ["write", (all) => ({ path: named(all), content: "# Add a greeting\n\n1. Add hello.txt with the word hello\n" })], ["exit_plan_mode", {}], ["write", { path: "hello.txt", content: "hello\n" }]], { words: [null, 'write, to the plan file that plan mode names, the content "# Add a greeting\\n\\n1. Add hello.txt with the word hello\\n"'] }));
    const card = await until(() => p.run("const c = document.querySelector('[data-perm-choice=\"auto\"]'); return c ? document.body.innerText.includes('Add a greeting') : false;"), 120000);
    check("the plan card shows the plan", card);
    await p.shot("plan-card");
    const files = existsSync(join(proj, "docs", "plans")) ? readdirSync(join(proj, "docs", "plans")) : [];
    check("the plan file is in the project's docs/plans", files.length === 1 && /# Add a greeting/.test(readFileSync(join(proj, "docs", "plans", files[0]), "utf8")), files.join(" "));
    await p.click('[data-perm-choice="auto"]:not(:disabled)');
    await idle(p);
    check("approved with Auto: Coder went on and wrote the file", await until(() => existsSync(join(proj, "hello.txt")), 20000));
    check("the switch says Auto", (await p.run("return (document.querySelector('#cdPlanSw') || {}).textContent || '';")).includes("Auto"));
  });

  await part("pages", "a page published in the real app: its files, the Pages list, and a notice that reaches the chat", async () => {
    writeFileSync(join(proj, "index.html"), "<!doctype html><title>Gap page</title><body><h1>Gap page one</h1></body>");
    await newChat(p, task("SETUP-PAGE", [["artifact", { action: "publish", file_path: "index.html", title: "Gap page", description: "Test" }]]));
    await answerCards(p, "yes", 90000);
    await idle(p);
    const pub = await until(() => [...store.keys()].find((k) => /artifacts\/.*\/(meta|record)\.json$|artifacts\/[^/]+\.json$/.test(k)), 5000);
    check("the page is on the server's storage", pub, [...store.keys()].filter((k) => /artifact/.test(k)).slice(0, 6).join(" "));
    const list = await p.run("const a = window.Auth, t = await a.accessToken(); const r = await fetch('/api/coder/pages', { headers: { authorization: 'Bearer ' + t, 'x-coder-proof': a.proof() } }); return JSON.stringify(await r.json());");
    check("the Pages list has it", /Gap page/.test(list), list.slice(0, 200));
  });

  // NOTIFICATIONS AND KEEP COMPUTER AWAKE (2026-12-22): the system's own notification for a chat covered by Settings, what clicking
  // it does with the window put away, the finish of a chat not on screen, and the system's own list of what keeps it awake.
  await part("told", "notifications and Keep computer awake in the real app", async () => {
    const wrap = "if (!window.__told) { window.__told = []; const N = window.Notification; window.Notification = class extends N { constructor(t, o) { super(t, o); const x = { t, b: o && o.body, tag: o && o.tag, how: 'made', n: this }; window.__told.push(x); this.addEventListener('show', () => { x.how = 'shown'; }); this.addEventListener('error', () => { x.how = 'error'; }); } }; }";
    const told = () => p.run("return (window.__told || []).map((x) => ({ t: x.t, b: x.b, tag: x.tag, how: x.how }));");
    // (Windows says it was shown. Linux here has no notification service, and the Mac test machine never said shown or refused for
    // the unsigned app this test starts, 2026-12-22: there the check is only that the app made it, with the right words.)
    const SHOWN = WIN ? "shown" : "made";
    await p.run(wrap);
    check("the app may show notifications without asking", (await p.run("return Notification.permission;")) === "granted");
    // (Chats here run in Auto: the folder's own rule has one command ask.)
    const rules = join(proj, ".coder", "settings.json"), had = existsSync(rules) ? readFileSync(rules, "utf8") : "{}";
    mkdirSync(join(proj, ".coder"), { recursive: true }); writeFileSync(rules, JSON.stringify({ ...JSON.parse(had), permissions: { ask: ["Bash(mkdir *)"] } }));
    const id = await newChat(p, task("SETUP-TOLD", [["bash", { command: "sleep 7", description: "Wait" }], ["bash", { command: "mkdir told", description: "Make a folder" }], ["bash", { command: "sleep 6", description: "Wait more" }]]));
    const card = async () => { await until(() => p.run("return !!document.querySelector('[data-perm-choice=\"yes\"]:not(:disabled)');"), 60000); await p.click('[data-perm-choice="yes"]:not(:disabled)'); };
    const before = (await told()).length;
    await sleep(1500); await p.click("#gfGear");
    const covered = await until(async () => (await told()).slice(before).find((x) => /needs your approval/.test(x.t) && (x.how !== "made" || SHOWN === "made")), 60000);
    check("Settings over the chat: its approval is told by the system", covered && (covered.how === "shown" || covered.how === SHOWN) && covered.tag === id && /mkdir told/.test(covered.b), JSON.stringify(covered || (await told())));
    await putAway();
    const away = await until(async () => (await onScreen()) === false || null, 8000);
    await p.run("window.__told.filter((x) => /needs your approval/.test(x.t)).pop().n.onclick();");
    const back = await until(() => p.run("return !document.querySelector('.cd-set-page') && !!document.querySelector('[data-perm-choice=\"yes\"]');"), 20000);
    check("clicking it brings the put-away window back and shows the chat with its card", away && back && (await until(onScreen, 8000)), "put away: " + !!away + ", its card: " + !!back + ", on the screen: " + (await onScreen())); await p.shot("told-clicked");
    const n2 = (await told()).length; await card(); await p.click("#cdSideNew"); await sleep(800); await putAway();
    const fin = await until(async () => (await told()).slice(n2).find((x) => x.tag === id && /^Coder finished · /.test(x.t) && (x.how !== "made" || SHOWN === "made")), 60000);
    check("the window put away: the finish is told, once", fin && (fin.how === "shown" || fin.how === SHOWN) && (await sleep(2500), (await told()).slice(n2).filter((x) => x.tag === id).length === 1), JSON.stringify((await told()).slice(n2)));
    writeFileSync(rules, had); await p.run("window.__told.pop().n.onclick();"); await until(onScreen, 8000);
    // Keep computer awake: what the system itself lists.
    // (Windows files this hold under EXECUTION, not SYSTEM: its documentation for PowerSetRequest says that one implies the
    // other on computers with ordinary sleep.)
    const lists = () => { const r = MAC ? spawnSync("pmset", ["-g", "assertions"], { encoding: "utf8" }) : WIN ? spawnSync("powercfg", ["/requests"], { encoding: "utf8" }) : null; return r ? String(r.stdout || r.stderr || "") : ""; };
    // (Mac: this app by its number. Any other app made with Electron names its hold "Electron" too. 2026-12-23.)
    const mine = () => { const t = lists(); return MAC ? t.split("\n").filter((l) => l.includes("pid " + app.pid + "(") && /NoIdleSleep|PreventUserIdleSystemSleep/i.test(l)).length > 0 : WIN ? /electron\.exe/i.test(["SYSTEM", "EXECUTION"].map((k) => (new RegExp(k + ":([\\s\\S]*?)(?:\\n[A-Z]+:|$)").exec(t) || ["", ""])[1]).join("\n")) : null; };
    const sys = async (want, what) => { if (!MAC && !WIN) return; const ok = await until(() => mine() === want || null, 8000); check(what, ok, ok ? "" : lists().slice(0, 600)); };
    const at = () => p.run("return window.gofartherDesktop.awake.get();");
    check("Keep computer awake starts off", (await at()).on === false); await sys(false, "the system lists no hold of the app's");
    await p.click("#gfGear"); await p.click('.cd-set-item[data-set="general"]'); await p.click('.ac-row[data-ac="settings"]'); await p.click("#cdSetAwake");
    check("turned on: the hold is taken, no error under it", await until(async () => { const v = await at(); return v.on && v.holding; }, 8000) && !(await p.run("return !!document.querySelector('.cd-set-err');")), JSON.stringify(await at()));
    await sys(true, "the system lists it as kept awake by the app"); await p.shot("told-awake");
    const exe = app; await quitApp(p); check("the app quit", exe.ended); await sys(false, "quitting lets the computer sleep again");
    p = (await openApp()).p; const again = await at();
    check("opened again: still on, and held from the start", again.on && again.holding, JSON.stringify(again)); await sys(true, "and the system lists it again");
    await p.run("await window.gofartherDesktop.awake.set(false);"); check("turned off: let go", (await at()).holding === false); await sys(false, "and the system no longer lists it");
  });

  await part("reopen", "the app is quit and opened again: the jobs come back, a missed run is not made up, a wake-up and a private chat are gone", async () => {
    if (!timerChat) throw new Error("the part \"timers\" is needed first");
    SCRIPT.push({ mark: "Say MISSED-ONE", steps: [], end: "MISSED-ONE" });
    await st(p, "const b = document.querySelector('[data-chat=\"" + timerChat + "\"]'); if (b) b.click();");
    await until(() => st(p, "return S.project && S.project.id === '" + timerChat + "';"), 15000);
    await idle(p);
    const soon = minuteAt(70_000);
    await type(p, task("SETUP-MISSED", [["cron_create", { cron: soon.cron, prompt: "Say MISSED-ONE", recurring: false }]]));
    check("a one-time job due while the app is closed is kept", await until(() => keptPrompts().includes("Say MISSED-ONE"), 60000), soon.cron);
    await idle(p);
    await quitApp(p); p = null;
    const closed = Date.now(), quitAt = soon.d.getTime() + 75_000;
    check("while the app is closed the kept jobs stay on this computer", keptPrompts().includes("Say TICK-A") && keptPrompts().includes("Say FAR-ONE"), JSON.stringify(keptPrompts()));
    await sleep(Math.max(5000, quitAt - Date.now()));
    check("nothing fired while it was closed", !firesOf("Say TICK-A", closed + 3000).length);
    const opened = Date.now();
    const again = await openApp(); p = again.p;
    log("  (opened again" + (again.signedByItself ? ", still signed in" : ", signed in again: this computer has no keychain to keep it") + ")");
    const up = Date.now();
    const back = await until(() => firesOf("Say TICK-A", opened)[0], 150000);
    check("the every-minute job runs again after reopening, its chat not opened", back, back ? "after " + Math.round((back.at - up) / 1000) + " s, at second " + new Date(back.at).getSeconds() : "not in 150 s");
    await sleep(65000);
    const n = firesOf("Say TICK-A", opened).length, mins = Math.ceil((Date.now() - up) / 60000) + 1;
    check("no missed run is made up: at most one a minute", n >= 1 && n <= mins, n + " in " + mins + " minutes");
    check("the one-time job whose time passed while closed did not run and is dropped", !firesOf("Say MISSED-ONE", opened).length && !keptPrompts().includes("Say MISSED-ONE"), JSON.stringify(keptPrompts()));
    check("the one still to come is kept", keptPrompts().includes("Say FAR-ONE"));
    check("the wake-up is gone", !firesOf("Say WAKE-UP", opened).length);
    if (privChat) check("the private chat's timer is gone with it", !firesOf("Say PRIV-TICK", opened).length);
    const oneFar = keptPrompts().filter((x) => x === "Say TICK-A").length;
    check("each job once", oneFar === 1, String(oneFar));
    await p.shot("reopened");
  });
  // The terminal, the Changes view and two accounts on this computer (2026-12-22): their own file.
  const desk = await import("./gap-terminal.mjs");
  const kit = { home, proj, ud, OUT, WIN, MAC, EMAIL, EMAIL2, check, log, sleep, until, st, newChat, idle, targets, tabOf, Tab };
  await part("terminal", "the terminal: real shells, many tabs, resizing, long output, a long paste, closing midway, popped out", () => desk.terminal({ ...kit, p }));
  await part("changes", "the Changes view over a real repository: every kind of change", () => desk.changes({ ...kit, p }));
  await part("updates", "app updates with the real updater library, from a stand-in server", async () => (await import("./gap-updates.mjs")).updates({ EXE, top, check, until }));
  const extra = { ...kit, gone, SCRIPT, asked, task, filesWith, store, answerCards, openApp, killApp }, sched = await import("./gap-schedule.mjs");
  await part("schedule", "scheduled tasks: at their time, a deleted folder, the app killed in the middle of a run", async () => { p = await sched.schedule({ ...extra, p }); });
  await part("crash", "a private chat when the app crashes and when it is closed by hand; an old chat's files", async () => { p = await sched.crash({ ...extra, p }); });
  await part("units", "the tests of the files these screens are kept by, on this system", () => sched.units({ check, log }));
  await part("two", "two accounts on one computer", async () => { p = await desk.two({ ...kit, p }); });
} catch (e) { check("the run went to its end", false, (e && e.stack) || e); if (p) await p.shot("error").catch(() => {}); }
finally {
  if (app && !app.ended) await quitApp(p).catch(() => {});
  if (process.env.GAPAPP_KEEP !== "1") try { rmSync(top, { recursive: true, force: true, maxRetries: 5 }); } catch { /* the runner's own folder */ }
}
log("\n(refused addresses: " + ([...refused].slice(0, 12).join(" ") || "none") + ")");
if (process.env.GAPAPP_SERVED === "1") log(served.slice(-60).join("\n"));
const good = results.filter((x) => x.pass).length;
writeFileSync(join(OUT, "results-" + SET + ".json"), JSON.stringify({ set: SET, results, usd: usd(), calls: usage.calls }, null, 2));
log("model calls " + usage.calls + (DRY ? " (dry)" : " · cost $" + usd().toFixed(4) + " by xAI's own count"));
log("checks: " + good + " of " + results.length + " passed" + (good < results.length ? ", " + (results.length - good) + " failed" : ""));
if (good < results.length) appendFileSync(LOG, "\n--- the app's last words ---\n" + appLog.slice(-4000));
process.exit(good === results.length ? 0 : 1);
