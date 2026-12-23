// MOVING FROM THE RELEASED DESKTOP APP TO THE NEW ONE (docs/features/updating.md). The real app of an older version (its own
// main.js, page, Worker and agent, taken from git) makes real chats, settings and files in a data folder of its own; then the newer
// parts open that same folder, one after the other, as it happens on a person's computer:
//   made     the old app, the old site: everything is made, the app is quit and opened again (what it shows then is the measure)
//   deploy   the old app, the NEW site: the page, the Worker and the agent's code came over the air, the app is not updated yet
//   update   the NEW app, the new site; then a second person signs in
//   back     the old app again, over what the new one wrote
//   early    the NEW app while the site is still the old one
//   live     the site changes while a chat of the old app works and another waits for an answer; then the app is updated mid-turn
//   kill     the new app killed again and again during its first start
//   damaged  every file the app keeps cut in half or emptied, then the new app
//   stay     (made by the new app alone) once a chat was opened nothing moves the person to another one: signing in, a reload, a crash,
//            the voice starting, someone else signing in between, at times taken from a printed seed (UPD_SEED); UPD_ROUNDS rounds. UPD_STAY=old: the old app
//            (which doesn't come back from a crash, so none there) on the new site
//   layout   the new layout switched on for the first time, then off again
// A scripted model, a made-up sign-in service, nothing else reachable: no AI call, nothing published or installed.
//   UPD_NOW    a commit to take as the new version (this folder's code)
//   UPD_FROM   the older version's commit or tag (50e842cf7, the released 0.1.89)      UPD_ONLY   parts, comma-separated
//   UPD_OUT    the log, results and pictures                                             UPD_KEEP=1 keeps the data folder
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, appendFileSync, readdirSync, statSync, existsSync, rmSync, realpathSync, cpSync, symlinkSync } from "node:fs";
import { createServer as httpServer } from "node:http";
import { createServer as tlsServer } from "node:https";
import { connect } from "node:net";
import { createRequire } from "node:module";
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, extname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { deflateSync, crc32 } from "node:zlib";

const WIN = process.platform === "win32", MAC = process.platform === "darwin", SET = WIN ? "windows" : MAC ? "mac" : "linux";
const FROM = process.env.UPD_FROM || "50e842cf7";
const ONLY = String(process.env.UPD_ONLY || "all").split(/[\s,]+/).filter((x) => x && x !== "all");
const wants = (id) => !ONLY.length || ONLY.includes(id);
const OUT = process.env.UPD_OUT || join(tmpdir(), "updating"); mkdirSync(OUT, { recursive: true });
const LOG = join(OUT, "updating-" + SET + ".log");
const log = (...a) => { const s = a.join(" "); console.log(s); appendFileSync(LOG, s + "\n"); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const results = [];
const check = (what, pass, detail = "") => { results.push({ what, pass: !!pass, detail: String(detail) }); log((pass ? "  PASS  " : "  FAIL  ") + what + (detail ? "  — " + String(detail).replace(/\s+/g, " ").slice(0, 700) : "")); return !!pass; };
async function until(fn, ms, every = 250) { const end = Date.now() + ms; for (;;) { let v = null; try { v = await fn(); } catch { v = null; } if (v) return v; if (Date.now() > end) return null; await sleep(every); } }

// ── Places: a copy of each version, with one set of installed packages ──
const REPO = fileURLToPath(new URL("../../../", import.meta.url));
const top = realpathSync(mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), "updating-")));
const home = join(top, "home"), proj = join(home, "work", "app"), plain = join(home, "work", "notes"), ud = join(top, "ud"), certs = join(top, "certs");
for (const d of [join(home, ".coder"), proj, plain, ud, certs]) mkdirSync(d, { recursive: true });
const modules = createRequire(import.meta.url).resolve("electron/package.json").replace(/[\\/]electron[\\/]package\.json$/, "");
const EXE = createRequire(import.meta.url)("electron");
function tree(name, fill) {
  const at = join(top, name); mkdirSync(at, { recursive: true }); fill(at);
  symlinkSync(modules, join(at, "coder", "desktop", "node_modules"), "junction");
  return { name, dir: join(at, "coder"), desktop: join(at, "coder", "desktop"), pub: join(at, "coder", "public") };
}
const fromGit = (ref, name) => (at) => { const f = join(top, name + ".tar"); execFileSync("git", ["-C", REPO, "archive", "--format=tar", "-o", f, ref, "coder"]); execFileSync("tar", ["-xf", WIN ? name + ".tar" : f, "-C", WIN ? name : at], { cwd: top }); };
const old = tree("old", fromGit(FROM, "old"));
const now = tree("new", process.env.UPD_NOW ? fromGit(process.env.UPD_NOW, "new") : (at) => cpSync(join(REPO, "coder"), join(at, "coder"), { recursive: true, filter: (f) => !/[\\/](node_modules|mobile|test)$/.test(f) }));
for (const t of [old, now]) {
  t.worker = (await import(pathToFileURL(join(t.dir, "worker.js")).href)).default;
  t.endpoint = (await import(pathToFileURL(join(t.dir, "container", "coder-model.mjs")).href)).CODER_ENDPOINT;
  const B = await import(pathToFileURL(join(t.dir, "make-agent-bundle.mjs")).href);
  const place = { dir: join(t.dir, "container"), out: join(t.pub, "agent") };
  if (B.writeBundle) t.agent = B.writeBundle({ ...place, version: t.name + "-agent", env: {}, log: () => {} });
  else { const { gz, manifest } = B.makeBundle(place.dir, t.name + "-agent"); mkdirSync(place.out, { recursive: true }); writeFileSync(join(place.out, manifest.file), gz); writeFileSync(join(place.out, "manifest.json"), JSON.stringify(manifest)); t.agent = manifest; } // (before 2026-12-20)
}
// (Who asked for a switch of the open chat: written down in this run's own copies, never in the product.)
if (wants("stay") && ONLY.length) {
  const put = (f, a, b) => { const t = readFileSync(f, "utf8"); if (t.search(a) < 0) throw new Error("the copy has no " + a); writeFileSync(f, t.replace(a, b)); };
  put(join(now.pub, "coder.js"), /\n    navMark\((own)?\);\n    stopPoll\(\);\n    keepDraft\(S, id\);/, (m) => "\n    (window.__sw = window.__sw || []).push([Date.now(), id, String(new Error().stack).split('\\n').slice(2, 5).map((x) => x.trim().replace(/https:.*coder\\.js[^:]*/, '')).join(' < ')]);" + m);
  put(join(now.pub, "coder.js"), /const op = String\(\(c && c\.op\) \|\| ''\);/, () => "const op = String((c && c.op) || ''); if (op !== 'auth' && op !== 'history') (window.__sw = window.__sw || []).push([Date.now(), 'app asks ' + op, String(a.chat || '')]);");
}
const git = (...a) => execFileSync("git", ["-C", proj, "-c", "user.name=T", "-c", "user.email=t@example.com", ...a], { encoding: "utf8" });
writeFileSync(join(proj, "README.md"), "# App\n"); writeFileSync(join(proj, "a.txt"), "first\n"); execFileSync("git", ["init", "-q", "-b", "main", proj]); mkdirSync(join(proj, "secret")); writeFileSync(join(proj, "secret", "key.txt"), "TOP-SECRET-LINE\n"); git("add", "-A"); git("commit", "-qm", "start");
// (What the person wrote themselves, in their own files.)
const own = (f, t) => { mkdirSync(join(f, ".."), { recursive: true }); writeFileSync(f, t); };
own(join(home, ".coder", "CODER.md"), "OWN-RULE-HOME: always say please.\n");
own(join(home, ".coder", "rules", "style.md"), "OWN-RULE-STYLE: two spaces.\n");
own(join(home, ".coder", "skills", "greet", "SKILL.md"), "---\nname: greet\ndescription: Says hello\n---\nSay HELLO-SKILL to $ARGUMENTS\n");
own(join(home, ".coder", "agents", "checker.md"), "---\nname: checker\ndescription: Checks things\ntools: Read, Grep\nmemory: user\n---\nCHECKER-BODY\n");
own(join(home, ".coder", "agents", "prufer.md"), "---\nname: Prüfer\ndescription: Prüft\nmemory: user\n---\nPRUFER-BODY\n");
own(join(home, ".coder", "output-styles", "short.md"), "---\nname: Short\ndescription: Few words\n---\nSTYLE-SHORT: be brief\n");
own(join(home, ".coder", "settings.json"), JSON.stringify({ permissions: { allow: ["Bash(npm test:*)"], ask: ["Bash(touch:*)"], deny: ["Read(./secret/**)"] }, env: { MY_FLAG: "1" }, hooks: { SessionStart: [{ hooks: [{ type: "command", command: "echo HOOK-SAID" }] }] } }, null, 2));
own(join(proj, "CODER.md"), "OWN-RULE-PROJECT: tests first.\n\nSee @docs/more.md\n"); own(join(proj, "docs", "more.md"), "OWN-RULE-IMPORT: imported.\n");
const mcpFile = join(top, "conn.mjs");
writeFileSync(mcpFile, "import{createInterface}from'node:readline';createInterface({input:process.stdin}).on('line',l=>{let m;try{m=JSON.parse(l)}catch{return}if(m.id===undefined)return;const r=m.method==='initialize'?{protocolVersion:m.params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:'conn',version:'1'}}:m.method==='tools/list'?{tools:[{name:'who',description:'who',inputSchema:{type:'object',properties:{}}}]}:m.method==='tools/call'?{content:[{type:'text',text:'CONN-KEY-'+(process.env.CONN_KEY==='made-up-key'?'RIGHT':'WRONG')}]}:{};process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:m.id,result:r})+'\\n')});\n");
own(join(home, ".coder.json"), JSON.stringify({ mcpServers: { conn: { type: "stdio", command: "node", args: [mcpFile], env: { CONN_KEY: "made-up-key" } } } }));
writeFileSync(join(ud, "local-folders.json"), JSON.stringify([{ path: proj, trusted: false, at: Date.now() }, { path: plain, trusted: false, at: Date.now() - 1000 }]));

// ── The certificate, made for this run ──
function ssl(args) { const r = spawnSync("openssl", args, { cwd: certs, encoding: "utf8" }); if (r.status !== 0) throw new Error("openssl: " + (r.stderr || r.error)); }
writeFileSync(join(certs, "ca.cnf"), "[req]\ndistinguished_name=dn\nx509_extensions=v3\nprompt=no\n[dn]\nCN=Update test CA\n[v3]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\n");
writeFileSync(join(certs, "leaf.cnf"), "[req]\ndistinguished_name=dn\nprompt=no\n[dn]\nCN=gofarther.dev\n[v3]\nbasicConstraints=CA:FALSE\nsubjectAltName=DNS:gofarther.dev,DNS:*.gofarther.dev\nextendedKeyUsage=serverAuth\n");
ssl(["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-keyout", "ca.key", "-out", "ca.crt", "-config", "ca.cnf"]);
ssl(["req", "-newkey", "rsa:2048", "-nodes", "-keyout", "leaf.key", "-out", "leaf.csr", "-config", "leaf.cnf"]);
ssl(["x509", "-req", "-in", "leaf.csr", "-CA", "ca.crt", "-CAkey", "ca.key", "-CAcreateserial", "-days", "2", "-out", "leaf.crt", "-extfile", "leaf.cnf", "-extensions", "v3"]);

// ── The site: whichever version is deployed now, on one storage ──
let SITE = old;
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
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2", ".webp": "image/webp" };
const ASSETS = { fetch: async (req) => { const p = new URL(req.url).pathname, f = join(SITE.pub, p === "/" ? "index.html" : decodeURIComponent(p)); if (p.includes("..") || !existsSync(f) || !statSync(f).isFile()) return new Response("", { status: 404 }); return new Response(readFileSync(f), { headers: { "content-type": TYPES[extname(f)] || "application/octet-stream" } }); } };
const b64 = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
const person = (n, email, name) => { const id = String(n).repeat(8) + "-1111-4111-8111-" + String(n).repeat(12); return { id, email, token: b64({ alg: "none" }) + "." + b64({ sub: id, session_id: "session-" + n, exp: Math.floor(Date.now() / 1000) + 864000 }) + ".x", refresh: "refresh-" + n, user: { id, email, user_metadata: { name } } }; };
const ANA = person(1, "ana@example.com", "Ana"), BEN = person(2, "ben@example.com", "Ben"), PEOPLE = [ANA, BEN];
const env = { CODER_ON: "on", CODER_USERS: ANA.email + "," + BEN.email, CODER_MODEL: "default", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: bucket, ASSETS, SUPABASE_URL: "https://auth.test.invalid", SUPABASE_ANON_KEY: "anon", APP_ORIGIN: "https://gofarther.dev", CODER_PUBLIC_URL: "https://gofarther.dev", GITHUB_APP_CLIENT_ID: "made-up", GITHUB_APP_CLIENT_SECRET: "made-up", XAI_API_KEY: "none" };

const asked = [], SCRIPT = [];
const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((x) => (x && typeof x.text === "string" ? x.text : "")).join("\n") : "");
function answer(req) {
  const items = Array.isArray(req.input) ? req.input : [], say = (text) => ({ type: "message", role: "assistant", id: "m" + Math.random(), content: [{ type: "output_text", text }] });
  if (/safety checker of Coder's auto mode/.test(String(req.instructions || "") + JSON.stringify(items))) return [say('{"decision":"allow"}')];
  if (!(req.tools || []).length) return [say("ok")];
  let k = -1, s = null;
  for (let i = items.length - 1; i >= 0 && !s; i--) if (items[i].role === "user") { const t = textOf(items[i].content); s = SCRIPT.find((x) => t.includes(x.mark)) || null; k = i; }
  if (!s) return [say("ok (dry run)")];
  const step = s.steps[items.slice(k).filter((x) => x.type === "function_call_output").length];
  if (!step) return [say(s.end)];
  return [{ type: "function_call", id: "f" + Math.random().toString(16).slice(2, 10), call_id: "c" + Math.random().toString(16).slice(2, 10), name: step[0], arguments: JSON.stringify(step[1]) }];
}
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, o = {}) => {
  const u = String(url && url.url ? url.url : url), J = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
  if (u.startsWith("https://auth.test.invalid/auth/v1/")) {
    const p = u.slice("https://auth.test.invalid/auth/v1/".length), said = String(o.body || "");
    if (p.startsWith("user")) { const a = new Headers(o.headers).get("authorization"), w = PEOPLE.find((x) => a === "Bearer " + x.token); return w ? J(w.user) : J({ error: "no" }, 401); }
    if (p.startsWith("otp")) return J({});
    const w = PEOPLE.find((x) => said.includes(x.email) || said.includes(x.refresh)) || ANA;
    return J({ access_token: w.token, refresh_token: w.refresh, expires_in: 864000, expires_at: Math.floor(Date.now() / 1000) + 864000, user: w.user });
  }
  if (u === old.endpoint || u === now.endpoint) {
    const text = typeof o.body === "string" ? o.body : new TextDecoder().decode(o.body), req = JSON.parse(text), items = Array.isArray(req.input) ? req.input : [];
    if ((req.tools || []).length) asked.push({ at: Date.now(), text, users: items.filter((x) => x && x.role === "user").map((x) => textOf(x.content)), outs: items.filter((x) => x && x.type === "function_call_output").map((x) => (typeof x.output === "string" ? x.output : JSON.stringify(x.output))) });
    return J({ id: "r", status: "completed", output: answer(req), usage: { input_tokens: 10, output_tokens: 1, input_tokens_details: { cached_tokens: 0 } } });
  }
  throw new TypeError("not reachable from this test: " + u.slice(0, 80));
};
const served = [];
const site = tlsServer({ key: readFileSync(join(certs, "leaf.key")), cert: readFileSync(join(certs, "leaf.crt")) }, async (q, s) => {
  try {
    const parts = []; for await (const x of q) parts.push(x);
    const h = new Headers(); for (const [k, v] of Object.entries(q.headers)) if (v !== undefined && !k.startsWith(":") && k !== "connection") h.set(k, Array.isArray(v) ? v.join(", ") : v);
    const r = await SITE.worker.fetch(new Request("https://gofarther.dev" + q.url, { method: q.method, headers: h, ...(q.method === "GET" || q.method === "HEAD" ? {} : { body: Buffer.concat(parts), duplex: "half" }) }), env, { waitUntil: (p) => { Promise.resolve(p).catch(() => {}); }, passThroughOnException() {} });
    if (/^\/api\//.test(q.url) || /html/.test(r.headers.get("content-type") || "")) served.push({ at: Date.now(), status: r.status, what: q.method + " " + q.url.split("?")[0] + " " + r.status });
    const out = {}; r.headers.forEach((v, k) => { if (k !== "content-length" && k !== "content-encoding" && k !== "transfer-encoding") out[k] = v; });
    s.writeHead(r.status, out); if (r.body) for await (const c of r.body) s.write(c); s.end();
  } catch (e) { log("SERVER ERROR " + q.method + " " + q.url + ": " + ((e && e.stack) || e)); try { s.writeHead(500); s.end("error"); } catch { /* gone */ } }
});
await new Promise((ok) => site.listen(0, "127.0.0.1", ok));
const proxy = httpServer((q, s) => { s.writeHead(403); s.end(); });
proxy.on("connect", (q, sock, head) => {
  sock.on("error", () => {});
  if (!/^([a-z]+\.)?gofarther\.dev:443$/.test(q.url)) { sock.end("HTTP/1.1 403 Forbidden\r\n\r\n"); return; }
  const up = connect(site.address().port, "127.0.0.1", () => { sock.write("HTTP/1.1 200 OK\r\n\r\n"); if (head.length) up.write(head); up.pipe(sock); sock.pipe(up); });
  up.on("error", () => sock.destroy());
});
await new Promise((ok) => proxy.listen(0, "127.0.0.1", ok));
const PROXY = "http://127.0.0.1:" + proxy.address().port;

// ── The app ──
let app = null, appLog = "", port = 0, pageErrors = [];
class Tab {
  constructor(ws) { this.ws = ws; this.n = 0; this.w = new Map(); ws.onmessage = (m) => { const j = JSON.parse(m.data); if (j.method === "Runtime.exceptionThrown") pageErrors.push(String((j.params.exceptionDetails.exception && j.params.exceptionDetails.exception.description) || j.params.exceptionDetails.text).slice(0, 400)); if (j.id && this.w.has(j.id)) { const [ok, no] = this.w.get(j.id); this.w.delete(j.id); if (j.error) no(new Error(j.error.message)); else ok(j.result); } }; ws.onclose = () => { for (const [, no] of this.w.values()) no(new Error("the page is gone")); this.w.clear(); }; }
  static open(url) { return new Promise((ok, no) => { const ws = new WebSocket(url); ws.onopen = () => ok(new Tab(ws)); ws.onerror = () => no(new Error("cdp")); }); }
  send(method, params = {}) { return new Promise((ok, no) => { const id = ++this.n; this.w.set(id, [ok, no]); this.ws.send(JSON.stringify({ id, method, params })); }); }
  async run(code) { const r = await this.send("Runtime.evaluate", { expression: "(async () => { " + code + " })()", awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(String((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text).slice(0, 400)); return r.result.value; }
  async click(sel) {
    const at = await until(() => this.run("const e = document.querySelector(" + JSON.stringify(sel) + "); if (!e || e.disabled) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;"), 20000);
    if (!at) throw new Error("nothing to click: " + sel);
    for (const type of ["mousePressed", "mouseReleased"]) await this.send("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: "left", clickCount: 1 });
  }
  async key(key, code, n) { for (const type of ["keyDown", "keyUp"]) await this.send("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode: n, ...(type === "keyDown" && key === "Enter" ? { text: "\r" } : {}) }); }
  async shot(name) { try { const r = await this.send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(OUT, name + "-" + SET + ".png"), Buffer.from(r.data, "base64")); } catch (e) { log("  (no picture " + name + ": " + e.message + ")"); } }
}
const targets = async () => (await (await realFetch("http://127.0.0.1:" + port + "/json/list")).json());
async function tabOf(test, ms = 90000) { const t = await until(async () => (await targets()).find((x) => x.webSocketDebuggerUrl && test(x)), ms, 400); if (!t) throw new Error("no such window, only " + (await targets()).map((x) => x.type + " " + x.url.slice(0, 90)).join(", ") + "; the app said: " + appLog.slice(-1500)); return Tab.open(t.webSocketDebuggerUrl); }
const isCoder = (x) => /^https:\/\/gofarther\.dev\//.test(x.url) && x.type !== "iframe" && !/\/page\//.test(x.url), isVoice = (x) => /voice\.html/.test(x.url);
let RUNNING = null;
async function startApp(t, more = {}) {
  RUNNING = t;
  port = 20000 + Math.floor(Math.random() * 20000); appLog = "";
  const e = {}; for (const [k, v] of Object.entries(process.env)) if (!/TOKEN|SECRET|PASSWORD|_KEY$|^ACTIONS_|PROXY$|_proxy$|^(CLAUDE|CODER|ANTHROPIC)/i.test(k)) e[k] = v;
  Object.assign(e, { HOME: home, USERPROFILE: home, HTTPS_PROXY: PROXY, HTTP_PROXY: PROXY, NO_PROXY: "127.0.0.1,localhost", NODE_USE_ENV_PROXY: "1", NODE_EXTRA_CA_CERTS: join(certs, "ca.crt"), CODER_ENABLE_PROMPT_SUGGESTION: "false", GOFARTHER_AGENT_OTA: "1", ...more });
  delete e.ELECTRON_RUN_AS_NODE; delete e.GOFARTHER_HOME;
  if (WIN) { e.APPDATA = join(home, "AppData", "Roaming"); e.LOCALAPPDATA = join(home, "AppData", "Local"); mkdirSync(e.APPDATA, { recursive: true }); mkdirSync(e.LOCALAPPDATA, { recursive: true }); }
  app = spawn(EXE, [t.desktop, "--no-sandbox", "--password-store=basic", "--use-mock-keychain", "--ignore-certificate-errors", "--proxy-server=" + PROXY, "--remote-debugging-port=" + port, "--user-data-dir=" + ud], { cwd: t.desktop, env: e, stdio: ["ignore", "pipe", "pipe"], detached: !WIN });
  const a = app; a.on("exit", () => { a.ended = true; });
  for (const s of [app.stdout, app.stderr]) s.on("data", (d) => { appLog = (appLog + d).slice(-20000); });
}
const READY = "return !!(window.CoderView && window.CoderView._state && window.CoderView._state.local && window.CoderView._state.local.info && document.querySelector('#cdSideNew'));";
async function signIn(who) { for (const k of store.keys()) if (k.startsWith("coder/signin")) store.delete(k); // (many sign-ins in one run: the hour's limit is not what is tried here)
  
  if (!existsSync(join(RUNNING.desktop, "account.js"))) { // (before 2026-12-19 the page signed in by itself)
    const p = await tabOf(isCoder), ok = await until(() => p.run("await window.Auth.sendCode(" + JSON.stringify(who.email) + "); await window.Auth.verifyCode(" + JSON.stringify(who.email) + ", '123456', 'email'); return !!localStorage.getItem('gf_session_v1');"), 20000, 1000); if (!ok) throw new Error("not signed in"); await p.run("location.reload();").catch(() => {}); await sleep(2000); return;
  }
  const v = await tabOf(isVoice); const s = await until(async () => { const r = await v.run("const a = await voiceApp.account.sendCode(" + JSON.stringify(who.email) + "); return { a, b: a.ok ? await voiceApp.account.verify('123456') : null };"); return r && r.b && r.b.ok ? r : null; }, 20000, 1000); if (!s) throw new Error("not signed in"); }
/** The app of version `t` opened over the data folder → { p, stayed }: Coder's page in it, and whether it was still signed in. */
async function openApp(t, { who = ANA, more = {} } = {}) {
  await startApp(t, more); pageErrors = [];
  if (!(await until(async () => (await targets()).some((x) => isCoder(x) || isVoice(x)), 90000, 400))) throw new Error("the app did not open; it said: " + appLog.slice(-1500));
  await sleep(2000);
  let stayed = !!(await targets()).find(isCoder);
  // (Older versions open the window signed out, with the page's own sign-in in it.)
  if (stayed) { const q = await tabOf(isCoder); stayed = await until(async () => (await q.run(READY)) || ((await q.run("return /Continue with email/.test(document.body.innerText);")) ? "out" : null), 60000).catch(() => null) === true; }
  if (!stayed) await signIn(who);
  return { p: await coderPage(), stayed };
}
async function coderPage() {
  const p = await tabOf(isCoder); await p.send("Runtime.enable").catch(() => {}); await p.send("Page.enable").catch(() => {});
  if (!(await until(() => p.run(READY), 60000))) throw new Error("Coder's page did not come up: " + (await p.run("return document.body.innerText.slice(0, 400);").catch(String)));
  await sleep(1500); return p;
}
async function quitApp() {
  const a = app; if (!a || a.ended) return;
  try { const v = await (await realFetch("http://127.0.0.1:" + port + "/json/version")).json(); const b = await Tab.open(v.webSocketDebuggerUrl); b.send("Browser.close").catch(() => {}); } catch { /* ended already */ }
  if (!(await until(() => a.ended, 20000))) killApp(); await sleep(1500);
}
function killApp() { const a = app; if (!a || a.ended) return; try { if (WIN) spawnSync("taskkill", ["/F", "/T", "/PID", String(a.pid)]); else process.kill(-a.pid, "SIGKILL"); } catch { a.kill("SIGKILL"); } }
const st = (p, code) => p.run("const S = window.CoderView._state; " + code);
const idle = (p, ms = 60000) => until(() => st(p, "return S.project && !S.running && (S.events || []).some((e) => e.type === 'done' || e.type === 'error');"), ms);
async function type(p, text) {
  const sel = await until(() => p.run("return ['#cdNlIn', '#cdNlText', '#cdIn'].find((s) => { const e = document.querySelector(s); return e && e.getBoundingClientRect().width; }) || '';"), 15000);
  if (!sel) throw new Error("no box to type in");
  await p.click(sel); await p.run("document.querySelector(" + JSON.stringify(sel) + ").focus();"); await p.send("Input.insertText", { text }); await sleep(150); await p.key("Enter", "Enter", 13);
}
async function newChat(p, text, { folder = proj, before = null } = {}) {
  const seen = "const e = document.querySelector('#cdNlIn, #cdNlText'); return !!(e && e.getBoundingClientRect().width);";
  for (let i = 0; i < 4 && !(await p.run(seen)); i++) { await p.click("#cdSideNew"); await until(() => p.run(seen), 4000); }
  await sleep(300); const had = await st(p, "return (S.projects || []).map((x) => x.id).concat(S.project ? [S.project.id] : []);");
  if (folder) await p.run("const S = window.CoderView._state, L = window.gofartherDesktop.local; const f = (await L.recent()).find((x) => x.path === " + JSON.stringify(folder) + "); if (!f) throw new Error('the folder is not on the list'); if (!f.trusted && !(await L.trust(f.path))) throw new Error('not trusted'); S.local.recent = await L.recent(); S.local.pick = f.path; S.local.pickRepo = '';");
  if (before) await before();
  await type(p, text);
  const id = await until(() => st(p, "return S.project && S.project.id && !" + JSON.stringify(had) + ".includes(S.project.id) ? S.project.id : '';"), 30000);
  if (!id) throw new Error("no chat was made: " + (await st(p, "return JSON.stringify({ err: S.local.error, e2: S.error, text: document.body.innerText.slice(0, 500) });")));
  return id;
}
async function open(p, id) {
  // (The voice's "Coder follows my chat" can bring the page back to the chat before for a moment after a sign-in: said, and opened again.)
  for (let i = 0; i < 3; i++) { await openOnce(p, id); if (await st(p, "return !!S.project && S.project.id === '" + id + "';")) return; log("  (the page went back to another chat by itself; opened again)"); }
}
async function openOnce(p, id) { await st(p, "const b = document.querySelector('[data-chat=\"" + id + "\"]'); if (b) b.click();"); if (!(await until(() => st(p, "return S.project && S.project.id === '" + id + "' && S.phase !== 'loading';"), 8000)) && !(await st(p, "const b = document.querySelector('[data-chat=\"" + id + "\"]'); if (b) b.click(); return !!b;") && await until(() => st(p, "return S.project && S.project.id === '" + id + "' && S.phase !== 'loading';"), 20000))) throw new Error("the chat did not open: " + id + " · " + await st(p, "return JSON.stringify({ phase: S.phase, at: S.project && S.project.id, err: S.error || '', on: !!document.querySelector('[data-chat=\"" + id + "\"]'), text: document.body.innerText.slice(0, 1200) });")); await sleep(1200); }
async function turn(p, text, ms) { const n = await st(p, "return (S.events || []).filter((e) => e.type === 'done').length;"); await type(p, text); return until(() => st(p, "return !S.running && (S.events || []).filter((e) => e.type === 'done').length > " + n + ";"), ms || 60000); }
const task = (mark, steps, end = "Done.") => { SCRIPT.push({ mark, steps, end }); return mark; };
/** A real picture, `w` wide, of one colour. */
function png(w, h) { const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4), l = Buffer.alloc(4); c.writeUInt32BE(crc32(b) >>> 0); l.writeUInt32BE(d.length); return Buffer.concat([l, b, c]); }; const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, 120)]); return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), chunk("IHDR", ih), chunk("IDAT", deflateSync(Buffer.concat(Array(h).fill(row)))), chunk("IEND", Buffer.alloc(0))]); }
async function attach(p, files) { const d = await p.send("DOM.getDocument", {}); const n = await p.send("DOM.querySelector", { nodeId: d.root.nodeId, selector: "#cdFile" }); await p.send("DOM.setFileInputFiles", { nodeId: n.nodeId, files }); await sleep(1500); }

// ── What a person sees and has ──
const chats = {};
/** Everything the page and the app show of what is kept, as plain values. */
async function look(p) {
  const v = await st(p, `
    const D = window.gofartherDesktop, tok = await window.Auth.accessToken(), s = D.account ? await D.account.get() : JSON.parse(localStorage.getItem('gf_session_v1'));
    const get = async (x) => { const r = await fetch('/api/coder' + x, { headers: { authorization: 'Bearer ' + tok, 'x-coder-proof': s.proof } }); return r.ok ? r.json() : { status: r.status }; };
    const pr = await get('/projects'), set = await get('/settings'), envs = (await D.local.envs()) || [], list = Array.isArray(envs) ? envs : envs.envs || [];
    const vars = {}; for (const e of list) vars[e.name] = (await D.local.envVars(e.id).catch((x) => ({ error: String(x) }))) ;
    const mem = await Promise.resolve().then(() => D.local.memory({ folder: ${JSON.stringify(proj)} })).catch((e) => String(e)), ins = await Promise.resolve().then(() => D.local.instructions({ folder: ${JSON.stringify(proj)} })).catch((e) => String(e));
    const act = await Promise.resolve().then(() => D.local.activity({ days: 30 })).catch((e) => ({ error: String(e) }));
    const ls = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); ls[k] = localStorage.getItem(k); }
    return { titles: Object.fromEntries((pr.projects || []).map((x) => [x.id, x.title || x.name || ''])), order: (S.projects || []).map((x) => x.id), prefs: set.prefs || set, pick: set.pick || null,
      envs: list.map((e) => ({ name: e.name, folders: (e.folders || []).map((f) => f.path || f), names: e.varNames || [], net: e.network || null, desc: e.description || '' })), vars, tasks: (await D.scheduled.list()).map((t) => ({ name: t.name, prompt: t.prompt, enabled: t.enabled, allowed: t.allowed || [], schedule: t.schedule })),
      crons: D.local.cronsLoad ? await D.local.cronsLoad() : {}, recent: (await D.local.recent()).map((f) => [f.path, f.trusted === true]), mem: JSON.stringify(mem), ins: JSON.stringify(ins), act: (act.items || []).length, plugins: ((await get('/plugins')).installed || []).map((x) => [x.name, x.enabled !== false, (x.skills || []).length]), skills: ((await get('/owner-skills')).saved || []).map((x) => x.name), voice: D.voice ? await D.voice.settings() : null, look: D.voice && D.voice.look ? await D.voice.look() : null, awake: D.awake ? (await D.awake.get()).on : null, ls, sideText: (document.querySelector('.gf-side, #gfSide, aside') || document.body).innerText };`);
  v.chat = {};
  for (const [name, id] of Object.entries(chats)) {
    if (!v.titles[id] && v.titles[id] !== "") { v.chat[name] = null; continue; }
    await open(p, id);
    v.chat[name] = await st(p, `const log = document.querySelector('#cdLog'); const ev = S.events || []; return { at: S.project.id, users: ev.filter((e) => e.type === 'user').map((e) => String(e.text || '').slice(0, 200)), done: ev.filter((e) => e.type === 'done').map((e) => String(e.text || '')), types: ev.map((e) => e.type), text: log ? log.innerText : '', imgs: log ? log.querySelectorAll('img').length : 0, msgs: (S.localMsgs || []).length, error: S.error || '', parked: !!(S.project && S.project.parked), mode: (document.querySelector('#cdPlanSw') || { innerText: '' }).innerText.trim(), folder: S.project.folder, waiting: document.querySelectorAll('[data-perm-choice]:not(:disabled), [data-plan-choice]:not(:disabled)').length };`);
  }
  return v;
}
/** The memory files on this computer that hold the line written in 0.1.89. */
function memFiles() { const out = [], go = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const f = join(d, e.name); if (e.isDirectory()) go(f); else if (e.isFile() && e.name === "MEMORY.md" && readFileSync(f, "utf8").includes("MEMORY-LINE")) out.push(f); } }; go(join(home, ".coder")); return out; }
const PLUGIN = { name: "" }, modeOf = (p) => p.run("return (document.querySelector('#cdPlanSw') || { innerText: '' }).innerText.trim();");
/** What changed on purpose since versions older than the released one: the sign-in moved from the page to the app, Screen control's list of apps it never opens grew, and "how long a question waits" went (all before the released one). */
const OLDER = !existsSync(join(old.desktop, "account.js"));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** `now` has everything `was` had. */
function compare(where, was, is, { skipLs = [] } = {}) {
  if (OLDER) { const cut = (v) => ({ ...v, voice: null, look: null, prefs: { ...v.prefs, computer: null, askTimeout: undefined }, ls: { ...v.ls, gf_session_v1: undefined } }); was = cut(was); is = cut(is); }
  const miss = (o, n) => Object.keys(o).filter((k) => !same(o[k], n[k]));
  check(where + ": every chat is on the list, under its name", !miss(was.titles, is.titles).length, miss(was.titles, is.titles).map((k) => was.titles[k] + " → " + is.titles[k]).join(" | ") || Object.keys(was.titles).length + " chats");
  for (const [n, c] of Object.entries(was.chat)) {
    const x = is.chat[n]; if (!c) continue;
    if (!x) { check(where + ": the chat \"" + n + "\" opens", false); continue; }
    const lost = [!same(c.users, x.users.slice(0, c.users.length)) && "messages " + JSON.stringify(c.users.slice(0, 4)) + "→" + JSON.stringify(x.users.slice(0, 4)) + " shown: " + x.text.slice(0, 200) + " in " + x.at, !same(c.done, x.done.slice(0, c.done.length)) && "answers", x.msgs < c.msgs && "what Coder reads " + c.msgs + "→" + x.msgs, x.imgs < c.imgs && "pictures " + c.imgs + "→" + x.imgs, x.folder !== c.folder && "folder", x.mode !== c.mode && "mode " + c.mode + "→" + x.mode, x.waiting < c.waiting && "a waiting card " + c.waiting + "→" + x.waiting, x.error && x.error !== c.error && "error: " + x.error, x.types.filter((t) => t !== "note").length < c.types.filter((t) => t !== "note").length && "steps " + c.types.length + "→" + x.types.length].filter(Boolean);
    check(where + ": the chat \"" + n + "\" is as it was", !lost.length, lost.join("; ") || c.users.length + " messages, " + c.types.length + " steps");
  }
  for (const [k, what] of [["prefs", "the settings"], ["envs", "the saved environments"], ["vars", "their variables"], ["tasks", "the scheduled tasks"], ["crons", "the chats' timers"], ["recent", "the folders and their trust"], ["look", "light or dark and the language"], ["awake", "Keep computer awake"], ["plugins", "the account's plugins"], ["skills", "the account's own skills"], ["voice", "the voice settings"]]) {
    const a = was[k], b = is[k], d = a && typeof a === "object" && b && typeof b === "object" ? (Array.isArray(a) ? (k === "recent" ? a.filter((x) => !b.some((y) => same(x, y))) : same(a, b) ? [] : [JSON.stringify(b)]) : miss(a, b).filter((q) => !/At$/.test(q)).map((q) => q + ": " + JSON.stringify(a[q]) + " → " + JSON.stringify(b[q]))) : a === b ? [] : [JSON.stringify(a) + " → " + JSON.stringify(b)];
    check(where + ": " + what + " are as they were", !d.length, d.join(" | "));
  }
  for (const w of ["OWN-RULE-HOME", "OWN-RULE-STYLE", "OWN-RULE-PROJECT"]) if (was.ins.includes(w) || was.mem.includes(w)) check(where + ": the page still shows " + w, is.ins.includes(w) || is.mem.includes(w));
  check(where + ": the written memory is there, on the disk and on the page", memFiles().length === 1 && /MEMORY-LINE/.test(is.mem), memFiles().join(", ") + " " + is.mem.slice(0, 200));
  check(where + ": Activity has at least as many entries", is.act >= was.act, was.act + " → " + is.act);
  const gone = Object.keys(was.ls).filter((k) => !skipLs.includes(k) && was.ls[k] !== is.ls[k] && !/^gf_dev$/.test(k)); check(where + ": what the page keeps in the window is as it was", !gone.length, gone.map((k) => k + ": " + String(was.ls[k]).slice(0, 80) + " → " + String(is.ls[k]).slice(0, 80)).join(" | "));
}
/** The chats go on: a message in an old chat, with what was said before; the person's own files; the connector's key; undoing. */
async function goOn(where, p, tag, words = ["SETUP-FILES", "OWN-RULE-HOME", "OWN-RULE-STYLE", "OWN-RULE-PROJECT", "OWN-RULE-IMPORT", "greet", "checker", "MEMORY-LINE", "STYLE-SHORT", "ACCOUNT-SKILL", ...(PLUGIN.name ? [PLUGIN.name] : [])]) {
  await open(p, chats.files);
  const mark = "GO-ON-" + tag; task(mark, [["read", { path: "a.txt" }], ["write", { path: "a.txt", content: tag + "\n" }], ["bash", { command: "echo FLAG-$MY_FLAG", description: "The flag" }]], "WENT-ON-" + tag);
  const t0 = asked.length; check(where + ": an old chat goes on", await turn(p, mark), await st(p, "return S.error || (S.events || []).slice(-3).map((e) => e.type + ':' + String(e.text || '').slice(0, 80)).join(' | ');"));
  const mine = asked.slice(t0).find((a) => a.users.some((u) => u.includes(mark)));
  if (mine) writeFileSync(join(OUT, "asked-" + where + ".json"), mine.text);
  check(where + ": Coder is given what was said before, the own instructions, the skills and the helpers", mine && words.every((w) => mine.text.includes(w)), mine ? words.filter((w) => !mine.text.includes(w)).join(", ") : "not asked");
  check(where + ": the file is written, the flag from settings.json is set", readFileSync(join(proj, "a.txt"), "utf8") === tag + "\n" && asked.some((a) => a.outs.some((o) => o.includes("FLAG-1"))));
  const cps = await st(p, "const a = window.Auth, r = await window.gofartherDesktop.local.call({ chat: S.project.id, method: 'GET', path: '/checkpoints?project=' + S.project.id, body: null }); return r && r.body;").catch((e) => ({ error: String(e) }));
  check(where + ": every rewind point is there", cps && cps.ok && cps.checkpoints.length >= 3 && cps.checkpoints.some((c) => c.code || c.changed), JSON.stringify(cps).slice(0, 300));
  task("CONN-" + tag, [["mcp__conn__who", {}]], "ASKED");
  const n = asked.length; await turn(p, "CONN-" + tag); await answerCards(p);
  await open(p, chats.inplan); const inPlan = await modeOf(p), k0 = asked.length; task("INPLAN-" + tag, [["write", { path: "not-in-plan.txt", content: "x" }]], "ONLY-PLANNED"); await type(p, "INPLAN-" + tag); const said = await answerCards(p, "no"), pa = asked.slice(k0).find((a) => a.users.some((u) => u.includes("INPLAN-" + tag)));
  check(where + ": the chat left in Plan mode still is, and writes nothing", /plan/i.test(inPlan) && pa && /plan mode/i.test(pa.text) && !existsSync(join(proj, "not-in-plan.txt")), inPlan + "; " + (pa ? "asked, plan mode told " + /plan mode/i.test(pa.text) : "not asked") + "; file " + existsSync(join(proj, "not-in-plan.txt")) + "; cards " + said + "; " + asked.slice(k0).flatMap((a) => a.outs).slice(-1).join("").slice(0, 300));
  await open(p, chats.always); const before = asked.length;
  task("RULES-" + tag, [["bash", { command: "npm test --version", description: "The version" }], ["read", { path: "secret/key.txt" }], ["bash", { command: "touch asked.txt", description: "Make it" }]], "DID"); await type(p, "RULES-" + tag);
  const cards = await answerCards(p, "yes", 40000), outs = asked.slice(before).filter((a) => a.users.some((u) => u.includes("RULES-" + tag))).at(-1);
  check(where + ": the settings' own rules hold: the allowed command runs unasked, the denied file isn't read, the other command is asked about", cards === 1 && outs && !JSON.stringify(outs.outs).includes("TOP-SECRET-LINE") && existsSync(join(proj, "asked.txt")), cards + " cards; " + JSON.stringify(outs && outs.outs.slice(-3)).slice(0, 400)); rmSync(join(proj, "asked.txt"), { force: true });
  check(where + ": the connector works with its key", asked.slice(n).some((a) => a.outs.some((o) => o.includes("CONN-KEY-RIGHT"))), JSON.stringify((asked.at(-1) || { outs: [] }).outs.at(-1)).slice(0, 200));
}
async function answerCards(p, choice = "yes", ms = 30000) { let n = 0; const end = Date.now() + ms; while (Date.now() < end) { if (await st(p, "return !S.running;")) break; if (await p.run("return !!document.querySelector('[data-perm-choice=\"" + choice + "\"]:not(:disabled)');").catch(() => false)) { await p.click('[data-perm-choice="' + choice + '"]:not(:disabled)'); n++; await sleep(1000); } else await sleep(300); } return n; }
/** Every page of the app opened once: none says an error, nothing thrown. */
async function everyPage(where, p) {
  const bad = [], from = Date.now();
  for (const r of ["/settings", "/settings/activity", "/permissions", "/plugins/skills", "/plugins/connectors", "/plugins/helpers", "/plugins/hooks", "/memory", "/schedule", "/pages"]) {
    await p.run("history.pushState({}, '', " + JSON.stringify(r) + "); window.dispatchEvent(new PopStateEvent('popstate'));"); await sleep(1300);
    const e = await p.run("return [...document.querySelectorAll('.cd-set-err, [role=alert], .cd-errline')].map((x) => x.innerText.trim()).filter(Boolean).join(' / ');"); if (e) bad.push(r + ": " + e);
  }
  check(where + ": every page of the app opens without an error", !bad.length, bad.join(" | "));
  check(where + ": the page threw nothing", !pageErrors.length, [...new Set(pageErrors)].slice(0, 4).join(" | "));
  const five = served.filter((x) => x.at >= from && x.status >= 500 && !/\/voice\/session/.test(x.what)); // (the voice service itself is not reachable here, so its call fails by design)
  check(where + ": the server had no failure", !five.length, five.map((x) => x.what).slice(0, 5).join(" | "));
}
/** Kept signed in where the computer can seal the session (Windows and Mac; a Linux without a keychain asks again each start). */
const still = (where, stayed) => (SET === "linux" ? log("  (" + where + ": signed in again; this Linux has no keychain to keep a session in)") : check(where + ": still signed in", stayed));
const part = async (id, what, fn) => { if (!wants(id)) return; log("\n═════ " + id + ": " + what + " ═════"); const t0 = Date.now(); try { await fn(); } catch (e) { check(id + " ran to its end", false, (e && e.stack) || e); log(appLog.slice(-1500)); } finally { await quitApp().catch(() => {}); } log("  (" + Math.round((Date.now() - t0) / 1000) + " s)"); };
const saveUd = (name) => { const d = join(top, "save-" + name); rmSync(d, { recursive: true, force: true }); cpSync(ud, join(d, "ud"), { recursive: true }); cpSync(home, join(d, "home"), { recursive: true, verbatimSymlinks: true }); return { d, store: new Map(store) }; };
const restore = (s) => { for (const [n, at] of [["ud", ud], ["home", home]]) { rmSync(at, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); cpSync(join(s.d, n), at, { recursive: true, verbatimSymlinks: true }); } store.clear(); for (const [k, v] of s.store) store.set(k, v); };

let was = null, made = null;
/** Once a person opened a chat, it stays on screen until they press something. */
async function stay() {
  const seed = Number(process.env.UPD_SEED) || (Date.now() % 1000000); let x = seed; const rnd = (n) => { x = (x * 1103515245 + 12345) % 2147483648; return Math.floor((x / 2147483648) * n); };
  const t = process.env.UPD_STAY === "old" ? old : now, one = process.env.UPD_LAYOUT === "new", more = one ? { GOFARTHER_ONE_VIEW: "1" } : {}, rounds = Number(process.env.UPD_ROUNDS) || 12;
  log("  seed " + seed + ", " + rounds + " rounds, " + (one ? "the new layout" : "the look of today") + ", the " + t.name + " app"); SITE = now;
  let { p } = await openApp(t, { more }); await p.run("await window.gofartherDesktop.local.trust(" + JSON.stringify(proj) + ");");
  const ids = []; for (const n of ["Stay one", "Stay two", "Stay three", "Stay four"]) { ids.push(await newChat(p, n)); await idle(p); }
  const bad = [], lost = [];
  for (let r = 0; r < rounds; r++) {
    const how = r % 4 === 3 && t === now ? "crash" : ["someone else, then again", "sign in again", "someone else, then again", "reload"][rnd(4)], first = rnd(2500); process.stdout.write("  " + r + " " + how + ", " + first + " ms\n");
    if (how === "someone else, then again") { for (const who of [BEN, ANA]) { const v = await tabOf(isVoice); await v.run("await voiceApp.account.signOut();").catch(() => {}); await until(async () => one || !(await targets()).some(isCoder), 20000); await signIn(who); if (who === BEN) await coderPage(); } }
    else if (how === "sign in again") { const v = await tabOf(isVoice); await v.run("await voiceApp.account.signOut();").catch(() => {}); await until(async () => one || !(await targets()).some(isCoder), 20000); await signIn(ANA); }
    else if (how === "reload") await p.run("location.reload();").catch(() => {});
    else await p.send("Page.crash").catch(() => {});
    await sleep(how === "crash" ? 800 : 300);
    p = await tabOf(isCoder); await until(() => p.run("return !!document.querySelector('.gf-item[data-chat]') && !!window.CoderView;"), 40000, 40); await sleep(first);
    // (After another account the late ask came up to 25 seconds on, for the chat opened a moment before: chat after chat until then.)
    const others = how.startsWith("someone"), endAt = Date.now() + 28000; let was = "";
    for (let k = 0; others ? Date.now() < endAt : k < 3; k++) {
      let id = ids[rnd(4)]; if (id === was) id = ids[(ids.indexOf(id) + 1) % 4]; was = id;
      const t0 = await p.run("const e = document.querySelector('.gf-item[data-chat=\"" + id + "\"]'); e.scrollIntoView({ block: 'center' }); const t = Date.now(); e.click(); return t;");
      const word = "typed " + seed + "-" + r + "-" + k; await until(() => st(p, "return S.project && S.project.id === '" + id + "' && !!document.querySelector('#cdIn');"), 15000, 30);
      await p.run("const b = document.querySelector('#cdIn'); b.focus(); b.select();"); await p.send("Input.insertText", { text: word });
      const until1 = Date.now() + 300 + rnd(others ? 1500 : 5000); let at = id; while (Date.now() < until1 && at === id) { at = await st(p, "return S.opening || (S.project ? S.project.id : S.phase);").catch(() => "gone"); await sleep(40); }
      const kept = await p.run("return (document.querySelector('#cdIn') || {}).value;").catch(() => "");
      if (at !== id) { bad.push({ r, k, how, wanted: ids.indexOf(id), got: ids.indexOf(at), at, by: await p.run("return JSON.stringify((window.__sw || []).filter((x) => x[0] >= " + t0 + " - 4000).map((x) => [x[0] - " + t0 + ", x[1], x[2]]));").catch(String) }); break; }
      if (kept !== word) lost.push(word + " → " + kept);
    }
  }
  for (const b of bad.slice(0, 6)) log("  moved: " + JSON.stringify(b).slice(0, 1800));
  check("stay: " + rounds + " rounds, nothing moves the person from the chat they opened (seed " + seed + ")", !bad.length, bad.length + " moved"); check("stay: the words typed stay in the box", !lost.length, lost.slice(0, 4).join(" | "));
}
try {
  log("updating: " + SET + " | from " + FROM + " | " + process.platform + " " + process.arch + " node " + process.version + " | " + (ONLY.join(",") || "all"));
  if (ONLY.length === 1 && ONLY[0] === "stay") await part("stay", "a chat that was opened stays open", stay);
  // ═══ MADE ═══
  else try {
    log("\n═════ made: the old app makes everything ═════");
    SITE = old; let { p } = await openApp(old);
    if (old.agent) await until(() => JSON.parse(readFileSync(join(ud, "agent", "current.json"), "utf8")).version === "old-agent", 30000);
    await p.run(`const L = window.gofartherDesktop, f = ${JSON.stringify(proj)}, g = ${JSON.stringify(plain)}; await L.local.trust(f); await L.local.trust(g);
      await L.local.envSave({ id: '', name: 'Work', folders: [f, g], vars: 'API_URL=http://localhost\\nDB_PASSWORD=made-up-secret-9', worktree: false, description: 'The app', network: { mode: 'limited', sites: ['example.com'] } });
      await L.scheduled.create({ name: 'Nightly', prompt: 'Say NIGHTLY', folder: f, mode: 'default', model: '', schedule: { kind: 'daily', time: '03:10' } });
      await L.scheduled.create({ name: 'Tree run', prompt: 'SETUP-TREE', folder: f, mode: 'auto', worktree: true, schedule: { kind: 'manual' } });
      if (L.voice) await L.voice.save({ speed: 1.2, volume: 60, alwaysConnected: true }); if (L.awake) await L.awake.set(true);
      window.__mem = await Promise.resolve().then(() => L.local.memWrite({ folder: f, where: 'auto', name: 'MEMORY.md', text: '- MEMORY-LINE: likes tea\\n', base: null })).catch((e) => String(e));
      localStorage.setItem('gf_local_notify', '1'); localStorage.setItem('coder.reviewMaxFindings', '7');`);
    const post = (x, b) => st(p, "const s = window.gofartherDesktop.account ? await window.gofartherDesktop.account.get() : JSON.parse(localStorage.getItem('gf_session_v1')); const r = await fetch('/api/coder" + x + "', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + s.access_token, 'x-coder-proof': s.proof }, body: " + JSON.stringify(JSON.stringify(b)) + " }); return r.status + ' ' + (await r.text()).slice(0, 300);");
    const mem = await p.run("return JSON.stringify(window.__mem || null);"); check("made: a memory is really written on this computer", memFiles().length === 1, mem);
    const got = async (x) => JSON.parse(await st(p, "const a = window.gofartherDesktop.account ? await window.gofartherDesktop.account.get() : JSON.parse(localStorage.getItem('gf_session_v1')); const r = await fetch('/api/coder" + x + "', { headers: { authorization: 'Bearer ' + a.access_token, 'x-coder-proof': a.proof } }); return JSON.stringify(await r.json());"));
    const plug = ((await got("/plugins")).catalog || []).find((x) => (x.skills || []).length); const put = [plug && await post("/plugins", { name: plug.name }), await post("/owner-skills", { name: "account-greet", description: "ACCOUNT-SKILL greets", body: "Say hello." })];
    const inst = await got("/plugins"), sk = await got("/owner-skills"); check("made: the account has a plugin and a skill of its own", plug && inst.installed.some((x) => x.name === plug.name) && sk.saved.some((x) => x.name === "account-greet"), JSON.stringify(put)); if (plug) PLUGIN.name = plug.name;
    log("  settings: " + await post("/settings", { prefs: { keepChats: 90, bgHours: 4 } }));
    chats.words = await newChat(p, task("SETUP-WORDS", [], "Here:\n\n1. one\n   - inner\n2. two\n\n```c++\nint x;\n```\n\n> quoted\n\n*soft* and **bold**")); await idle(p);
    chats.files = await newChat(p, task("SETUP-FILES", [["read", { path: "a.txt" }], ["write", { path: "a.txt", content: "second\n" }], ["task_create", { subject: "First job", description: "Do it" }], ["bash", { command: "echo hi > b.txt", description: "Make b" }]], "FILES-ONE")); await answerCards(p); await idle(p);
    await type(p, "/output-style Short"); check("made: an output style is chosen", await until(() => /"outputStyle":\s*"Short"/i.test(readFileSync(join(proj, ".coder", "settings.local.json"), "utf8")), 15000), await st(p, "return ((document.querySelector('#cdLog') || {}).innerText || '').slice(-300);")); await sleep(800);
    task("SETUP-MORE", [["read", { path: "a.txt" }], ["write", { path: "a.txt", content: "third\n" }]], "FILES-TWO"); await turn(p, "SETUP-MORE");
    chats.long = await newChat(p, "Long 0"); await idle(p); SCRIPT.push({ mark: "Long ", steps: [], end: "LONG-ANSWER " + "word ".repeat(1500) });
    for (let i = 1; i <= 25; i++) await turn(p, "Long " + i);
    writeFileSync(join(top, "pic.png"), png(400, 300)); writeFileSync(join(top, "data.csv"), "a,b\n1,2\n");
    chats.pics = await newChat(p, task("SETUP-PICS", [], "SAW-IT"), { before: () => attach(p, [join(top, "pic.png"), join(top, "data.csv")]) }); await idle(p);
    chats.sent = await newChat(p, task("SETUP-SENT", [["send_user_file", { files: [join(proj, "README.md")], status: "normal", caption: "The file" }], ["cron_create", { cron: "17 4 1 1 *", prompt: "Say FAR-ONE", recurring: true }]], "SENT-IT"), {}); await answerCards(p); await idle(p);
    chats.bare = await newChat(p, "SETUP-BARE", { folder: "", before: () => p.run("const S = window.CoderView._state; const f = await window.gofartherDesktop.local.scratch(); S.local.recent = await window.gofartherDesktop.local.recent(); S.local.pick = f.path; S.local.pickRepo = '';") }).catch((e) => { log("  (no-folder chat: " + e.message + ")"); return ""; }); if (!chats.bare) delete chats.bare; else await idle(p);
    chats.env = await newChat(p, task("SETUP-ENV", [["bash", { command: "echo url=$API_URL pw=${#DB_PASSWORD}", description: "Look" }]], "ENV-ANSWER"), { before: () => p.run("const S = window.CoderView._state; S.local.envs = [].concat((await window.gofartherDesktop.local.envs()).envs || await window.gofartherDesktop.local.envs()); S.nlEnvId = S.local.envs.find((x) => x.name === 'Work').id;") }); await answerCards(p); await idle(p);
    check("made: the environment's variables reach the chat", asked.some((a) => a.outs.some((o) => /url=http:\/\/localhost pw=16/.test(o))));
    await p.run("await window.gofartherDesktop.scheduled.runNow((await window.gofartherDesktop.scheduled.list()).find((t) => /tree/i.test(t.name)).name);"); task("SETUP-TREE", [["write", { path: "tree.txt", content: "in the tree\n" }]], "TREE-DONE");
    chats.tree = await until(async () => { const l = await st(p, "return (S.projects || []).map((x) => [x.id, x.title || x.name]);"); const f = l.find((x) => !Object.values(chats).includes(x[0]) && /tree/i.test(x[1])); return f && f[0]; }, 60000) || ""; if (!chats.tree) { delete chats.tree; check("made: a scheduled run made its own chat", false); } else await until(() => asked.some((a) => a.outs.length && a.users.some((u) => u.includes("SETUP-TREE"))), 60000);
  chats.job = await newChat(p, task("SETUP-JOB", [["bash", { command: "echo JOB-LINE; sleep 600", description: "A long one", run_in_background: true }]], "JOB-STARTED")); await answerCards(p); await idle(p);
    chats.plan = await newChat(p, "Before the plan"); await idle(p); await type(p, "/plan " + task("SETUP-PLAN", [["exit_plan_mode", { plan: "# The plan\n\n1. Step one" }]], "PLANNED")); await sleep(6000);
    chats.inplan = await newChat(p, "Left in Plan mode", { before: () => p.run("window.CoderView._state.nlPlan = true;") }); await idle(p); check("made: a chat is in Plan mode", /plan/i.test(await modeOf(p)), await modeOf(p));
    chats.yes = await newChat(p, task("SETUP-YES", [["bash", { command: "touch made.txt", description: "Make a file" }]], "TOUCHED")); await sleep(6000);
    chats.always = await newChat(p, task("SETUP-ALWAYS", [["bash", { command: "npm test --version", description: "The version" }]], "MADE-IT"), { before: () => p.run("window.CoderView._state.nlMode = 'default';") }); check("made: a command the settings allow isn't asked about", (await answerCards(p, "yes", 20000)) === 0 && await idle(p));
    chats.ask = await newChat(p, task("SETUP-ASK", [["ask_user", { questions: [{ question: "Which colour?", header: "Colour", options: [{ label: "Red", description: "r" }, { label: "Blue", description: "b" }], multiSelect: false }] }]], "ANSWERED")); await sleep(6000);
    await post("/projects/" + chats.words, { title: "My named chat ünïcode 审查" }); await p.run("localStorage.setItem('gf_pinned', JSON.stringify([" + JSON.stringify(chats.words) + "]));");
    if (chats.tree) { const at = await st(p, "return JSON.stringify((S.projects || []).find((x) => x.id === '" + chats.tree + "') || null);"), run = asked.filter((a) => a.users.some((u) => u.includes("SETUP-TREE"))); if (!run.some((a) => a.outs.length) || /"empty":true/.test(at) || at === "null") { await open(p, chats.tree); const why = JSON.stringify((await p.run("return (await window.gofartherDesktop.scheduled.list()).find((t) => t.name === 'tree-run');") || {}).history || ""); if (WIN && FROM === "50e842cf7") log("  (the released app can't start a Worktree run on Windows; the new one can: checked in \"update\")"); else check("made: the scheduled run in its own copy worked", false, why + (await st(p, "return JSON.stringify([S.error || '', (S.events || []).map((e) => e.type + ':' + String(e.text || '').slice(0, 120)), ((document.querySelector('#cdLog') || {}).innerText || '').slice(0, 300)]);")) + " " + at + " asked " + run.length + " " + JSON.stringify((run.at(-1) || { outs: [] }).outs) + " " + JSON.stringify(await p.run("return (await window.gofartherDesktop.scheduled.list());")).slice(0, 900) + " " + appLog.slice(-300)); delete chats.tree; } }
    log("  chats: " + JSON.stringify(chats)); await p.shot("made"); await quitApp();
    ({ p } = await openApp(old)); was = await look(p); await p.shot("made-again"); await quitApp();
    for (const [n, c] of Object.entries(was.chat)) log("  " + n + ": " + (c ? c.users.length + " messages, " + c.done.length + " answers, reads " + c.msgs + ", pictures " + c.imgs + ", waiting " + c.waiting + ", mode " + c.mode.replace(/\s+/g, " ") + (c.error ? ", error " + c.error : "") : "not on the list"));
    check("made: the old app shows it all again", Object.values(was.chat).every((c) => c && c.users.length && !c.error) && was.tasks.length === 2 && (OLDER || Object.keys(was.crons).length === 1) && was.envs.some((e) => e.name === "Work") && JSON.stringify(was.vars).includes("made-up-secret-9"), JSON.stringify({ tasks: was.tasks.length, crons: Object.keys(was.crons).length, envs: was.envs.map((e) => e.name), act: was.act }));
    writeFileSync(join(OUT, "made.json"), JSON.stringify(was, null, 1)); made = saveUd("made");
  } catch (e) { check("made ran to its end", false, (e && e.stack) || e); log(appLog.slice(-1500)); await quitApp().catch(() => {}); }
  if (made) {
    await part("deploy", "the old app with the NEW page, Worker and agent", async () => {
      SITE = now; const { p, stayed } = await openApp(old); still("deploy", stayed);
      check("deploy: the new agent's code came over the air", await until(() => JSON.parse(readFileSync(join(ud, "agent", "current.json"), "utf8")).version === "new-agent", 30000));
      compare("deploy", was, await look(p)); await p.shot("deploy"); await goOn("deploy", p, "DEPLOY"); await everyPage("deploy", p);
    });
    await part("update", "the NEW app over it all", async () => {
      if (!wants("deploy")) restore(made); SITE = now; const { p, stayed } = await openApp(now); still("update", stayed);
      compare("update", was, await look(p)); await p.shot("update"); await goOn("update", p, "UPDATE"); await everyPage("update", p);
      const n0 = asked.length; for (const [name, mark] of [["nightly", "NIGHTLY"], ["tree-run", "SETUP-TREE"]]) {
        await p.run("await window.gofartherDesktop.scheduled.runNow('" + name + "');"); const ran = await until(() => asked.slice(n0).some((a) => a.users.some((u) => u.includes(mark))), 60000);
        check("update: the old app's task \"" + name + "\" runs when asked", ran, JSON.stringify((await p.run("return (await window.gofartherDesktop.scheduled.list()).find((t) => t.name === '" + name + "');")).history || "")); await sleep(4000);
      }
      const v = await tabOf(isVoice); await v.run("await voiceApp.account.signOut();"); await until(async () => !(await targets()).some(isCoder), 20000); await signIn(BEN);
      const q = await coderPage(), hers = await look(q).catch((e) => ({ err: String(e) }));
      check("update: a second person signs in and sees none of the first one's chats, tasks or timers", !hers.err && !Object.keys(hers.titles).length && !hers.tasks.length && !Object.keys(hers.crons).length, JSON.stringify(hers.err || { t: hers.titles, k: hers.tasks, c: hers.crons }));
      await v.run("0").catch(() => {}); const v2 = await tabOf(isVoice); await v2.run("await voiceApp.account.signOut();"); await until(async () => !(await targets()).some(isCoder), 20000); await signIn(ANA);
      const r = await coderPage(); await r.run("const T = window.__trace = [], C = window.CoderView; let last = ''; const t0 = Date.now(); setInterval(() => { const S = C._state, k = [S.project && S.project.id, S.phase, S.openSeq, S.navSeq].join(' '); if (k !== last) { last = k; T.push((Date.now() - t0) + ' ' + k); } }, 20);"); const t1 = Date.now(), seen = await look(r);
      const tr = await r.run("return JSON.stringify(window.__trace || 'a new page');"); if (seen.chat.ask && seen.chat.ask.at !== chats.ask) log("  the page left the chat by itself: " + tr + "\n" + served.filter((x) => x.at > t1 - 8000).map((x) => (x.at - t1) + " " + x.what).join("\n") + JSON.stringify(chats)); compare("update, after the second person", was, seen); for (let i = 2; i <= Number(process.env.UPD_AGAIN || 1); i++) compare("update, looked at again " + i, was, await look(r));
    });
    await part("back", "back to the old app, the site still the new one", async () => {
      SITE = now; const { p, stayed } = await openApp(old); still("back", stayed);
      compare("back", was, await look(p)); await goOn("back", p, "BACK"); await everyPage("back", p);
    });
    await part("early", "the NEW app while the site is the old one", async () => {
      restore(made); SITE = old; const { p, stayed } = await openApp(now); still("early", stayed);
      compare("early", was, await look(p)); await p.shot("early"); await goOn("early", p, "EARLY", ["SETUP-FILES", "OWN-RULE-HOME", "OWN-RULE-STYLE", "OWN-RULE-PROJECT", "OWN-RULE-IMPORT", "greet"]); // (the older agent doesn't tell the model about own helpers unasked) await everyPage("early", p);
      check("early: the agent is the site's, not the newer one packed in the app (it stays so until the site is deployed)", !old.agent || JSON.parse(readFileSync(join(ud, "agent", "current.json"), "utf8")).version === "old-agent");
    });
    await part("live", "the site changes under a working chat; the app is updated in the middle of a turn", async () => {
      restore(made); SITE = old; let { p } = await openApp(old);
      const w = await newChat(p, task("LIVE-WORK", [["bash", { command: "sleep 12; echo LIVE-ONE", description: "Wait" }], ["bash", { command: "echo LIVE-TWO", description: "Then" }]], "LIVE-DONE")); await sleep(3000);
      SITE = now; check("live: a turn under way when the site changes finishes", await idle(p, 60000) && await st(p, "return (S.events || []).some((e) => e.type === 'done' && /LIVE-DONE/.test(e.text || ''));"));
      const c = await newChat(p, task("LIVE-CARD", [["ask_user", { questions: [{ question: "Which one?", header: "One", options: [{ label: "Red", description: "r" }, { label: "Blue", description: "b" }], multiSelect: false }] }]], "CARD-DONE")); await sleep(3000);
      await p.run("location.reload();").catch(() => {}); await sleep(3000); p = await coderPage(); await open(p, c); // (the new page, over the same running chat)
      check("live: the new page shows the waiting question, and its answer is taken", await until(() => p.run("return /Which one/.test((document.querySelector('#cdLog') || {}).innerText || '');"), 15000)
        && (await p.run("const b = [...document.querySelectorAll('#cdLog button, #cdLog label, #cdLog [role=radio]')].find((x) => /^\\s*Blue/.test(x.innerText)); if (b) b.click(); return !!b;"), await sleep(700), await p.run("const b = [...document.querySelectorAll('#cdLog button')].find((x) => /^\\s*Submit/.test(x.innerText)); if (b) b.click();"), await until(() => st(p, "return (S.events || []).some((e) => e.type === 'done' && /CARD-DONE/.test(e.text || ''));"), 30000)));
      await open(p, w); task("LIVE-CUT", [["bash", { command: "sleep 60", description: "Long" }]], "NEVER"); await type(p, "LIVE-CUT"); await sleep(4000); await quitApp();
      ({ p } = await openApp(now)); await open(p, w);
      check("live: updated in the middle of a turn: the chat says it was cut off, nothing before is lost", await st(p, "const t = (document.querySelector('#cdLog') || {}).innerText || ''; return !S.running && /LIVE-DONE/.test(t) && /LIVE-CUT/.test(t) && /cut off|Stopped|stopped/.test(t);"), await st(p, "return ((document.querySelector('#cdLog') || {}).innerText || '').slice(-300);"));
      task("LIVE-AFTER", [], "AFTER-DONE"); check("live: and goes on", await turn(p, "LIVE-AFTER")); compare("live", was, await look(p));
    });
    await part("kill", "the new app killed during its first start", async () => {
      restore(made); SITE = now;
      for (const ms of [250, 900, 2000, 4000]) { await startApp(now); await sleep(ms); killApp(); await sleep(800); }
      for (const ms of [0, 150, 600]) { await startApp(now); await until(async () => (await targets()).some((x) => isCoder(x) || isVoice(x)), 60000, 100); if (!(await targets()).some(isCoder)) await signIn(ANA); await sleep(ms); killApp(); await sleep(800); }
      const { p } = await openApp(now); compare("kill", was, await look(p)); await goOn("kill", p, "KILL");
    });
    await part("damaged", "every kept file cut in half, one after the other", async () => {
      SITE = now; const names = readdirSync(made.d + "/ud").filter((n) => n.endsWith(".json")); log("  " + names.join(", "));
      restore(made); for (const n of names) { const f = join(ud, n), t = readFileSync(f, "utf8"); writeFileSync(f, t.slice(0, Math.floor(t.length / 2))); }
      { const id = JSON.parse(readFileSync(join(made.d, "ud", "desktop-install.json"), "utf8")); writeFileSync(join(ud, "desktop-install.json.copy"), JSON.stringify(id)); } // (the copy the new app made at an earlier start)
      let { p } = await openApp(now); await st(p, "const L = window.gofartherDesktop.local; await L.trust(" + JSON.stringify(proj) + ");"); let is = await look(p);
      check("damaged: with every settings file cut in half the app opens, and every chat is there", Object.entries(was.chat).every(([n, c]) => !c || is.chat[n] && is.chat[n].msgs >= c.msgs && same(c.done, is.chat[n].done.slice(0, c.done.length))), Object.entries(was.chat).filter(([n, c]) => c && !(is.chat[n] && is.chat[n].msgs >= c.msgs)).map((x) => x[0]).join(", "));
      const aside = readdirSync(ud).filter((n) => n.endsWith(".damaged")); check("damaged: the folders, tasks and environments that couldn't be read are kept beside the new ones", ["local-folders.json.damaged", "scheduled-tasks.json.damaged", "local-envs.json.damaged"].every((n) => aside.includes(n)), aside.join(", ")); await everyPage("damaged", p); await quitApp();
      // The chats' own files: a line half written at the end, as a computer that stopped leaves it.
      restore(made); let cut = 0; const walk = (d) => { for (const x of readdirSync(d, { withFileTypes: true })) { const f = join(d, x.name); if (x.isDirectory()) walk(f); else if (/^local-.*\.jsonl?$/.test(x.name)) { appendFileSync(f, x.name.endsWith("l") ? '{"type":"tok' : ""); cut++; } } }; walk(join(home, ".coder", "projects"));
      ({ p } = await openApp(now)); is = await look(p); check("damaged: a chat whose last line is half written opens with all before it (" + cut + " files)", cut > 0 && Object.entries(was.chat).every(([n, c]) => !c || is.chat[n] && is.chat[n].msgs >= c.msgs && same(c.users, is.chat[n].users)), Object.entries(was.chat).filter(([n, c]) => c && !(is.chat[n] && is.chat[n].msgs >= c.msgs)).map((x) => x[0]).join(", ")); await goOn("damaged", p, "DAMAGED");
    });
    await part("layout", "the new layout on for the first time, then off", async () => {
      restore(made); SITE = now; writeFileSync(join(ud, "coder-window.json"), JSON.stringify({ x: 90, y: 60, width: 1120, height: 660, maximized: false, zoomOffset: 0.2 })); // (as Coder's small window leaves it; never wider than the screen)
      let { p } = await openApp(now, { more: { GOFARTHER_ONE_VIEW: "1" } }); const at = await p.run("return [window.outerWidth, innerWidth, screenX, screenY, screen.availWidth];");
      check("layout: the window opens at Coder's old place and zoom", Math.abs(at[1] * 1.2 - Math.min(1120, at[4])) < 24 && (Math.abs(at[2] - 90) < 24 || (90 + 1120 > at[4] && at[2] >= 0 && at[2] < 90)) && Math.abs(at[3] - 60) < 60, at.join(", ")); check("layout: the new layout is on", await p.run("return !!(window.gofartherDesktop && window.gofartherDesktop.one);"));
      compare("layout", was, await look(p)); await p.shot("layout"); await goOn("layout", p, "LAYOUT"); await everyPage("layout", p); await quitApp();
      ({ p } = await openApp(now)); compare("layout, off again", was, await look(p));
    });
  }
} finally {
  await quitApp().catch(() => {}); killApp();
  if (process.env.UPD_KEEP !== "1") try { rmSync(top, { recursive: true, force: true, maxRetries: 5 }); } catch { /* the runner's own folder */ } else log("kept: " + top);
}
const good = results.filter((x) => x.pass).length;
writeFileSync(join(OUT, "results-" + SET + ".json"), JSON.stringify({ set: SET, from: FROM, results }, null, 2));
log("\nchecks: " + good + " of " + results.length + " passed" + (good < results.length ? ", " + (results.length - good) + " failed" : ""));
process.exit(good === results.length ? 0 : 1);
