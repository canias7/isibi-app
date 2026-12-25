#!/usr/bin/env node
// A WHOLE RUN OF CODER'S CLOUD CHATS (2026-12-24), by hand:
//
//   node trial-coder.mjs          with a real machine, as a container: needs Docker and the image (image/build.sh)
//   node trial-coder.mjs --here   without Docker: the machine's program runs on this computer, each chat behind its walls (as root,
//                                 on a Linux computer you can throw away: it makes the empty folders /data and /srv);
//                                 with TRIAL_NO_TUN=1, as on a kernel that has no TUN device
//
// Coder's Worker runs in this process with a scripted stand-in for the model and a practice GitHub (a real git repository in a
// temporary folder): no AI call, no account, nothing leaves this computer. What it proves: a project is cloned, changed, and its
// work comes back on the chat's own branch, with the login never on the machine; two chats work at once, can't see each other's
// files, and both serve on port 3000; the files are there after a sleep; a deleted chat's are gone; newer code, signed with a
// practice key, reaches the machine by itself, and a tampered one and one that can't start don't. The network rules are NOT in
// this run (`gloopy-host check --boot` tries those).
import http from "node:http";
import https from "node:https";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { fileURLToPath } from "node:url";
import { handleCoder } from "../src/coder-routes.mjs";
import { saveConnection } from "../src/coder-github.mjs";
import site from "../worker.js";
import { CODER_ENDPOINT } from "../container/coder-model.mjs";
import { makeBundle, signManifest } from "../make-agent-bundle.mjs";
import { codeUpdates } from "./image/guest/code-updates.mjs";
import { makeHub, canWall, canBox, MACHINE_LEVEL } from "../container/coder-hub.mjs";
import { containerDriver } from "./driver-container.mjs";
import { checkConfig } from "./config.mjs";
import { boxNet } from "./net.mjs";
import { serve } from "./main.mjs";

const HERE = process.argv.includes("--here"), PORT = Number(process.env.TRIAL_PORT) || 18890, SAFE = PORT + 2;
const IP = HERE ? "127.0.0.1" : boxNet(1).subnet.replace("0/24", "1"), SECRET = "trial-only-secret-".repeat(3), TOKEN = "practice-token-never-on-the-machine";
if (HERE && !process.env.TRIAL_INSIDE) { const c = spawn("unshare", ["--mount", "--propagation", "private", process.execPath, ...process.argv.slice(1)], { stdio: "inherit", env: { ...process.env, TRIAL_INSIDE: "1" } }); for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => c.kill(s)); process.exit(await new Promise((ok) => c.on("exit", (n) => ok(n ?? 1)))); }
// (TRIAL_NO_TUN=1, with --here: as on a kernel without a TUN device.)
const NO_TUN = HERE && process.env.TRIAL_NO_TUN === "1"; if (NO_TUN) execFileSync("mount", ["--bind", "/dev/null", "/dev/net/tun"]);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const must = (ok, what) => { if (!ok) throw new Error("FAILED: " + what); console.log("  ok   " + what); };
for (const k of Object.keys(process.env)) if (/_proxy$/i.test(k)) delete process.env[k];

function bucketOf() {
  const m = new Map(); let n = 0;
  const allowed = (o, k) => { const h = o && o.onlyIf instanceof Headers ? o.onlyIf : null, cur = m.get(k); if (!h) return true; if (h.get("if-none-match") === "*") return !cur; const e = h.get("if-match"); return !e || (cur && '"' + cur.etag + '"' === e); };
  return { m, async get(k) { const o = m.get(k); return o ? { etag: o.etag, httpEtag: '"' + o.etag + '"', size: o.b.length, body: new Response(o.b).body, text: async () => o.b.toString(), json: async () => JSON.parse(o.b.toString()), arrayBuffer: async () => new Uint8Array(o.b).buffer } : null; },
    async head(k) { const o = m.get(k); return o ? { etag: o.etag, size: o.b.length } : null; },
    async put(k, v, o) { if (!allowed(o, k)) return null; const b = typeof v === "string" ? Buffer.from(v) : v instanceof ReadableStream ? Buffer.from(await new Response(v).arrayBuffer()) : Buffer.from(v); m.set(k, { b, etag: "e" + ++n }); return { etag: "e" + n, httpEtag: '"e' + n + '"' }; },
    async delete(k) { for (const x of [].concat(k)) m.delete(x); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key, size: m.get(key).b.length })), truncated: false }; } };
}
const dir = mkdtempSync(join(process.argv.includes("--here") ? "/dev/shm" : tmpdir(), "coder-trial-")) /* (a chat's walls put its own /tmp over the computer's) */, sh = (cmd, args, o = {}) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...o }).trim();
chmodSync(dir, 0o711); // (the machine's newer code is in it, which its commands' user may read)
const bucket = bucketOf(), tokens = [], CAS = "/etc/ssl/certs/ca-certificates.crt";

// ── THE PRACTICE GITHUB ──
const REPO = "practice/shop", bare = join(dir, "github", REPO + ".git"), seed = join(dir, "seed"), git = (at, ...a) => sh("git", ["-C", at, "-c", "user.name=Practice", "-c", "user.email=practice@example.com", ...a]);
mkdirSync(bare, { recursive: true }); mkdirSync(seed); sh("git", ["init", "-q", "--bare", "-b", "main", bare]); git(bare, "config", "http.receivepack", "true");
sh("git", ["init", "-q", "-b", "main", seed]); writeFileSync(join(seed, "index.html"), "<h1>Shop</h1>\n"); git(seed, "add", "."); git(seed, "commit", "-qm", "First"); git(seed, "push", "-q", bare, "main");
/** git's own web program, answering as github.com does. */
async function practiceGit(u, o) {
  const h = new Headers(o.headers), body = o.body === undefined ? Buffer.alloc(0) : Buffer.from(o.body instanceof ArrayBuffer ? new Uint8Array(o.body) : await new Response(o.body).arrayBuffer()); tokens.push(atob(String(h.get("authorization") || "").replace("Basic ", "")));
  const p = spawn("git", ["http-backend"], { env: { PATH: process.env.PATH, GIT_PROJECT_ROOT: join(dir, "github"), GIT_HTTP_EXPORT_ALL: "1", REMOTE_USER: "practice", PATH_INFO: u.pathname, QUERY_STRING: u.search.slice(1), REQUEST_METHOD: o.method || "GET", CONTENT_TYPE: h.get("content-type") || "", CONTENT_LENGTH: String(body.length), HTTP_CONTENT_ENCODING: h.get("content-encoding") || "", GIT_PROTOCOL: h.get("git-protocol") || "" }, stdio: ["pipe", "pipe", "inherit"] });
  p.stdin.end(body); const bits = []; for await (const c of p.stdout) bits.push(c);
  const all = Buffer.concat(bits), cut = all.indexOf("\r\n\r\n"), headers = new Headers(); let status = 200;
  for (const l of all.subarray(0, cut).toString().split("\r\n")) { const i = l.indexOf(":"), k = l.slice(0, i), v = l.slice(i + 1).trim(); if (/^status$/i.test(k)) status = parseInt(v, 10); else headers.set(k, v); }
  return new Response(all.subarray(cut + 4), { status, headers });
}
// ── THE STAND-IN MODEL: each chat's next step, by a word in its first message ──
const script = {}, asked = [];
async function model(req) {
  const main = (req.tools || []).some((t) => t.name === "bash"), all = JSON.stringify(req.input);
  // (The safety check of a step, which this stand-in always lets pass.)
  if (!main && all.includes("THE ACTION TO JUDGE")) return { text: '{"decision":"allow"}' };
  if (!main || /most likely send you next/.test(JSON.stringify(req.input.slice(-1)))) return { text: "NONE" };
  const who = Object.keys(script).find((k) => all.includes(k)), last = JSON.stringify(req.input.filter((x) => x.type === "function_call_output").slice(-1));
  asked.push(who); const step = who && script[who].shift(); return step ? step(last) : { text: "Done." };
}
// (The image lets the commands' user read the history, which is root's; this computer's git is told each time.)
const GIT = HERE ? "git -c safe.directory='*'" : "git";
const run = (command, more = {}) => () => ({ call: ["bash", { command, description: "Runs it", ...more }] });
const missed = [];
const saw = (re, what, next) => (input) => { if (!re.test(input)) { missed.push(what + ". It saw: " + input.slice(0, 600)); return { text: "Not what was expected." }; } must(true, what); return next ? next(input) : { text: "I see it." }; };
const realFetch = globalThis.fetch;
const fetchFn = async (u0, o = {}) => {
  const u = new URL(typeof u0 === "string" ? u0 : u0.url || String(u0));
  if (u.hostname === "127.0.0.1" || u.hostname === IP) return realFetch(u0, o);
  if (u.hostname === "github.com") return practiceGit(u, o);
  if (u.hostname === "api.github.com") return u.pathname === "/repos/" + REPO ? Response.json({ default_branch: "main", permissions: { push: true }, full_name: REPO }) : new Response("{}", { status: 404 });
  if (String(u) !== CODER_ENDPOINT) return new Response("{}", { status: 404 });
  const req = JSON.parse(Buffer.from(typeof o.body === "string" ? o.body : new Uint8Array(await new Response(o.body).arrayBuffer())).toString()), a = await model(req);
  const output = [...(a.text ? [{ type: "message", role: "assistant", content: [{ type: "output_text", text: a.text }] }] : []), ...(a.call ? [{ type: "function_call", call_id: "c" + Math.random().toString(36).slice(2), name: a.call[0], arguments: JSON.stringify(a.call[1]) }] : [])];
  const response = { id: "r1", status: "completed", output, usage: { input_tokens: 1, output_tokens: 1 } };
  return req.stream ? new Response("data: " + JSON.stringify({ type: "response.completed", response }) + "\n\n", { headers: { "content-type": "text/event-stream" } }) : Response.json(response);
};
globalThis.fetch = fetchFn;
const env = { CODER_ON: "on", CODER_USERS: "me@example.com", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: bucket, XAI_API_KEY: "stand-in", CODER_PUBLIC_URL: "https://" + IP + ":" + SAFE, GITHUB_APP_CLIENT_ID: "practice", GITHUB_APP_CLIENT_SECRET: "practice", CODER_CLOUD_ON: "on", CODER_CLOUD_USERS: "me@example.com", GLOOPY_HOST_SECRET: SECRET };
const deps = { cloudPaused: true, fetchFn, authUser: async (r) => (r.headers.get("authorization") === "Bearer trial" ? { id: "me", email: "me@example.com" } : null), container: () => { throw new Error("no cloud machines"); } };
const ctx = { waitUntil: (p) => { p.catch(() => {}); } };
// ── THE WEBSITE'S NEWEST CODE FOR THE MACHINES, signed with a key of this run's own ──
const { publicKey, privateKey } = generateKeyPairSync("ed25519"), PUB = publicKey.export({ type: "spki", format: "pem" }), PRIV = privateKey.export({ type: "pkcs8", format: "pem" });
let release = null;
/** Puts `version` on the website: this code with `change` made to its server.mjs. */
function publish(version, change = (s) => s, spoil = (gz) => gz) {
  const next = join(dir, "next"); rmSync(next, { recursive: true, force: true }); cpSync(fileURLToPath(new URL("../container/", import.meta.url)), next, { recursive: true });
  writeFileSync(join(next, "server.mjs"), change(readFileSync(join(next, "server.mjs"), "utf8")));
  const { gz, manifest } = makeBundle(next, version); release = { gz: spoil(gz), manifest: signManifest(manifest, PRIV, PUB) };
}
const answer = async (req, res) => {
  try {
    if (req.url.startsWith("/agent/")) { const what = !release ? null : req.url.startsWith("/agent/manifest.json") ? JSON.stringify(release.manifest) : release.gz; res.writeHead(what ? 200 : 404); return res.end(what || ""); }
    const r = await (req.socket.encrypted ? (q) => site.fetch(q, env, ctx) : (q) => handleCoder(q, env, ctx, deps))(new Request(new URL(req.url, "http://" + IP), { method: req.method, headers: Object.entries(req.headers).filter(([k]) => k !== "host"), ...(req.method === "GET" || req.method === "HEAD" ? {} : { body: req, duplex: "half" }) }));
    res.writeHead(r.status, Object.fromEntries(r.headers)); if (r.body) for await (const part of r.body) res.write(part); res.end();
  } catch (e) { console.error("the stand-in Worker:", e); if (!res.headersSent) res.writeHead(500); res.end(); }
};
const api = async (p, body, method = body === undefined ? "GET" : "POST") => { const r = await handleCoder(new Request("http://" + IP + "/api/coder/" + p, { method, headers: { authorization: "Bearer trial", "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), env, ctx, deps); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const events = (id) => { const o = bucket.m.get("coder/me/" + id + "/events.json"); return o ? JSON.parse(o.b) : []; };
const until = async (id, turn) => { for (let i = 0; i < 600; i++) { const s = await api("projects/" + id + "/state?since=0"); for (const c of (s.events || []).filter((e) => e.type === "permission" && !(s.events || []).some((x) => x !== e && x.pid === e.pid))) await api("projects/" + id + "/answer", { pid: c.pid, choice: "yes" }); if (!s.running && s.project && s.project.status !== "running" && s.project.turn >= turn) { if (missed.length) must(false, missed[0]); return s; } await pause(100); } throw new Error("FAILED: " + id + " never finished turn " + turn + ": " + JSON.stringify(await api("projects/" + id + "/state?since=0")).slice(-1500)); };

// ── THE MACHINE ──
sh("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=trial", "-addext", "subjectAltName=IP:" + IP, "-keyout", join(dir, "key.pem"), "-out", join(dir, "cert.pem")]);
writeFileSync(join(dir, "net-ready"), "trial");
const IMAGE = "coder-trial:latest";
/** The image's own settings for the commands' user, when this computer has that user. */
const asImage = () => { try { const [u, g] = [sh("id", ["-u", "dev"]), sh("id", ["-g", "dev"])]; return { CODER_RUN_UID: u, CODER_RUN_GID: g }; } catch { return {}; } };
/** The machine's program on this computer. Asleep: stopped, its folder kept, as a container is. */
function hereDriver() {
  const on = new Map(), disk = join(dir, "machine");
  // (Its newer code, kept while it sleeps, as the machine's own system is.)
  const newer = (log) => codeUpdates({ dir: join(dir, "code"), site: "http://127.0.0.1:" + PORT, level: MACHINE_LEVEL, image: { version: "the-image", made: 1 }, publicKey: PUB, log });
  for (const d of ["/data", "/srv"]) mkdirSync(d, { recursive: true });
  // (The machine's git trusts the practice certificate, in this run's own view of the files only.)
  writeFileSync(join(dir, "cas.pem"), readFileSync(CAS, "utf8") + readFileSync(join(dir, "cert.pem"), "utf8")); sh("mount", ["--bind", join(dir, "cas.pem"), CAS]);
  if (existsSync("/root/.gitconfig")) { writeFileSync(join(dir, "none"), ""); sh("mount", ["--bind", join(dir, "none"), "/root/.gitconfig"]); } // (this computer's own git settings)
  const stop = async (m) => { const x = on.get(m.name); on.delete(m.name); if (x) { clearInterval(x.timer); await x.hub.stop(); x.srv.closeAllConnections(); x.srv.close(); } return true; };
  return { name: "here", refuse: () => "", image: () => "here", async ready() { if (!canWall()) throw new Error("this computer can't make the walls: run it as root on Linux"); const b = canBox({ at: join(dir, "check") }); must(b.ok, "the commands' own sandbox can be made " + b.why); }, async create() { mkdirSync(disk); },
    async start(m) { const log = (s) => console.log("       " + s), code = newer(log), hub = makeHub({ key: m.key, base: disk, walls: true, env: { PATH: process.env.PATH, HOME: "/root", NODE_EXTRA_CA_CERTS: CAS, CODER_IMAGE_REF: "trial", ...asImage() }, log, code }); code.tick(); const srv = http.createServer(hub.handle); await new Promise((ok) => srv.listen(0, "127.0.0.1", ok)); const timer = setInterval(() => hub.sweep().catch(() => {}), 5000); on.set(m.name, { hub, srv, timer }); return { url: "http://127.0.0.1:" + srv.address().port, how: "" }; },
    sleep: stop, kill: stop, async remove(m) { await stop(m); rmSync(disk, { recursive: true, force: true }); }, async list() { return []; }, async alive() { return true; }, files: () => (existsSync(join(disk, "chats")) ? readdirSync(join(disk, "chats")) : []) };
}
if (!HERE) {
  writeFileSync(join(dir, "Dockerfile"), "FROM " + (process.env.GLOOPY_IMAGE || "gloopy-computer:latest") + "\nCOPY cert.pem /etc/trial-ca.pem\nRUN cat /etc/trial-ca.pem >> " + CAS + "\nENV NODE_EXTRA_CA_CERTS=/etc/trial-ca.pem\n" + "COPY key.js /opt/gloopy/agent-signing-key.js\nRUN echo '{\"version\":\"the-image\",\"made\":1}' > /opt/gloopy/code.json\n");
  writeFileSync(join(dir, "key.js"), readFileSync(new URL("../desktop/agent-signing-key.js", import.meta.url), "utf8").replace(/const AGENT_PUBLIC_KEY = [^;]*;/, "const AGENT_PUBLIC_KEY = " + JSON.stringify(PUB) + ";"));
  sh("docker", ["build", "-q", "-t", IMAGE, "-f", join(dir, "Dockerfile"), dir]);
}
const MB = Number(process.env.TRIAL_MEMORY_MB) || (HERE ? 1024 : 0);
const config = checkConfig({ driver: "container", image: IMAGE, ownerAccounts: ["me"], dataDir: dir, runDir: dir, workerUrl: "http://127.0.0.1:" + PORT, port: PORT + 1, diskFloorGb: 0, diskHardFloorGb: 0, tickSeconds: 15, machines: { gloopy: false, coder: MB ? { memoryMb: MB } : {} }, ...(MB ? { totalMemoryMb: MB } : {}) });
const worker = http.createServer(answer), safe = https.createServer({ key: readFileSync(join(dir, "key.pem")), cert: readFileSync(join(dir, "cert.pem")) }, answer);
await new Promise((ok) => worker.listen(PORT, HERE ? "127.0.0.1" : "0.0.0.0", ok)); await new Promise((ok) => safe.listen(SAFE, HERE ? "127.0.0.1" : "0.0.0.0", ok));
const driver = HERE ? hereDriver() : containerDriver({ ...config, workerUrl: env.CODER_PUBLIC_URL });
const host = await serve({ config, env: { GLOOPY_HOST_SECRET: SECRET }, driver, say: (s) => console.log("       " + s) });
env.GLOOPY_HOST_URL = "http://127.0.0.1:" + host.port;
const filesOf = () => (HERE ? driver.files() : sh("docker", ["exec", host.pool.status().computers[0].name, "ls", "/data/chats"]).split("\n"));
const allow = async (chat) => { for (const add of ["Bash", "Edit"]) must((await api("permissions", { chat, kind: "allow", add })).ok, "the chat may use " + add); };
const ids = [];
/** Looked for from outside, as root, in everything the machine keeps: its commands' user can't read all of it. Pipes and devices are passed over. */
const loginOnMachine = () => {
  const words = ["-rslF", "-D", "skip", "-e", TOKEN, "-e", btoa("x-access-token:" + TOKEN)], limit = { timeout: 120_000 };
  try { return HERE ? sh("grep", [...words, join(dir, "machine")], limit) : sh("docker", ["exec", host.pool.status().computers[0].name, "grep", ...words, "/data", "/srv", "/tmp", "/run", "/var/lib"], limit); }
  catch (e) { if (e.status === 1) return ""; throw new Error("FAILED: the search for the login on the machine: " + (e.code || "exit " + e.status)); } // (1: found nothing. Anything else is not an answer.)
};
/** The machine's word on its code, once `ok` says it is what is waited for. */
const codeWhen = async (ok, what) => { let c; for (let i = 0; i < 240; i++) { await host.pool.sweep(); c = (host.pool.status().computers[0] || {}).code; if (c && ok(c)) { must(true, what + " (" + JSON.stringify(c) + ")"); return c; } await pause(500); } throw new Error("FAILED: " + what + ": " + JSON.stringify(c)); };
const end = async () => { for (const id of host.pool.ids()) await host.pool.erase(id).catch(() => {}); await host.stop(); for (const s of [worker, safe]) { s.closeAllConnections(); s.close(); } rmSync(dir, { recursive: true, force: true }); if (!HERE) try { sh("docker", ["rmi", IMAGE]); } catch { /* in use */ } };
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => { console.error("stopped"); end().finally(() => process.exit(1)); });
try {
  await saveConnection(env, bucket, "me", { access: TOKEN, refresh: "", expires: 0, refreshExpires: 0 }, "practice");
  console.log("1. A GitHub project: cloned, changed, and pushed to the chat's own branch");
  const a = (await api("projects", { repo: REPO })).project; must(a && a.repo === REPO, "the chat is made"); ids.push(a.id); await allow(a.id);
  script["ALPHA"] = [run("cat index.html; " + GIT + " log --oneline | head -1; " + GIT + " remote -v; env | grep -ic practice-token; timeout 60 grep -rsl -D skip practice-token /data /srv /run" + (HERE ? "" : " /tmp") + " | head -3; echo end"), saw(/<h1>Shop<\/h1>[^]*First/, "the project is there", (input) => { must(!/practice-token-never/.test(input) && /0\\+nend/.test(input), "a command finds no GitHub login"); const found = loginOnMachine(); must(!found, "and the login is nowhere on the machine, looked for as root while the job runs " + found); return { call: ["bash", { command: "echo '<p>Cart</p>' >> index.html", description: "Adds a cart" }] }; }), () => ({ call: ["push_branch", {}] }), () => ({ text: "Added a cart." })];
  const t = Date.now(), m = await api("projects/" + a.id + "/message", { text: "ALPHA: add a cart" }); must(m.status === 200 && !m.queued, "the message started a job (" + (Date.now() - t) + " ms, the machine made and started) " + (m.error || "")); await until(a.id, 1);
  must(git(bare, "show", a.branch + ":index.html").includes("Cart"), "the work is on its branch on GitHub"); must(!git(bare, "show", "main:index.html").includes("Cart"), "and main is as it was"); must(tokens.length && tokens.every((x) => x === "x-access-token:" + TOKEN), "the login was added by the Worker only");
  console.log("2. Two more chats at once, from scratch, each with a server on port 3000");
  const [b, c] = [(await api("projects", { scratch: true })).project, (await api("projects", { scratch: true })).project]; ids.push(b.id, c.id); await allow(b.id); await allow(c.id);
  const serveIt = (word) => [run("ls -A | wc -l; ls /data/work; echo " + word + " > page.txt; nohup python3 -m http.server 3000 > /tmp/web.log 2>&1 & sleep 2; curl -s http://127.0.0.1:3000/page.txt"), saw(new RegExp(word), word.toLowerCase() + "'s own server answers with its own page", (input) => { must(!input.includes(a.id), word.toLowerCase() + " sees no other chat's folder"); return { call: ["bash", { command: "ps aux | grep -c 'http.server 300[0]'; find / -name page.txt -not -path '/proc/*' 2>/dev/null | wc -l", description: "Looks around" }] }; }), saw(HERE ? /1\\+n1/ : /1\\+n/, word.toLowerCase() + " finds only its own server and file"), ];
  script["BRAVO"] = serveIt("BRAVO"); script["CHARLIE"] = HERE ? serveIt("CHARLIE") : [run("ls /data/chats/" + b.id + "/data 2>&1; cat /data/chats/" + b.id + "/data/work/" + b.id + "/page.txt 2>&1"), saw(/ermission denied/, "charlie can't open bravo's folder")];
  const [x, y] = await Promise.all([api("projects/" + b.id + "/message", { text: "BRAVO: start" }), api("projects/" + c.id + "/message", { text: "CHARLIE: start" })]); must(x.status === 200 && y.status === 200, "both start"); await until(b.id, 1); await until(c.id, 1);
  for (const id of [b.id, c.id]) must(!events(id).some((e) => e.tool === "push_branch" || /not a git repository/.test(JSON.stringify(e))), "a chat from scratch tries no push to GitHub");
  console.log("3. Asleep and awake: the files are there");
  await host.pool.toSleep("me:coder"); must(host.pool.look("me:coder").state === "asleep", "asleep"); must((await api("projects/" + b.id + "/state?since=0")).ok && host.pool.look("me:coder").state === "asleep", "looking at a chat doesn't wake it");
  script["BRAVO"] = [run("cat page.txt"), saw(/BRAVO/, "the file made before the sleep")]; script["ALPHA"] = [run(GIT + " status -sb | head -1; tail -1 index.html"), saw(/Cart/, "and the project, with its change")];
  await api("projects/" + b.id + "/message", { text: "Read it" }); await until(b.id, 2); await api("projects/" + a.id + "/message", { text: "Read it" }); await until(a.id, 2);
  console.log("4. A machine lost in the middle of a job");
  script["CHARLIE"] = [run("echo half > half.txt; sleep 60")]; await api("projects/" + c.id + "/message", { text: "Go on" }); await pause(4000); await host.pool.renew("me:coder", "recover"); const s = await until(c.id, 2); must(s.project.status !== "running", "the chat is freed"); must(events(c.id).some((e) => e.type === "error" && e.text), "and says so: " + String((events(c.id).findLast((e) => e.type === "error") || {}).text));
  script["CHARLIE"] = [run("cat half.txt"), saw(/half/, "what it had written is there")]; await api("projects/" + c.id + "/message", { text: "And now?" }); await until(c.id, 3);
  console.log("5. Environments: a setup script's result is shared, never changed by a chat; variables; the network's levels");
  const made = await api("environments", { name: "Tools", network: { mode: "none" }, varsText: "SHOP=blue", script: "sudo mkdir -p /opt/tools\ncat /proc/sys/kernel/random/uuid | sudo tee /opt/tools/mark\necho \"saw[$SHOP]\" > ~/from-setup" }), tools = made.environment.id;
  const LOOK = "cat /opt/tools/mark ~/from-setup; echo shop=$SHOP; ls /run/setup-kept /data/setup-kept 2>&1 | head -2; curl -sS -m 8 -o /dev/null https://example.com 2>&1 | tail -1; echo mine | sudo tee /opt/tools/mark; sudo rm -f ~/from-setup";
  const inEnv = async (word, envId, command, check) => { const id = (await api("projects", { scratch: true, envId })).project.id; ids.push(id); await allow(id); script[word] = [run(command), check]; await api("projects/" + id + "/message", { text: word + ": look" }); await until(id, 1); return { id, setup: events(id).filter((e) => e.tool === "setup").length, notes: events(id).filter((e) => e.type === "note" || e.type === "error").map((e) => e.text).join(" | ") }; };
  let first = ""; const uuid = /[0-9a-f]{8}-[0-9a-f-]{27}/;
  const d1 = await inEnv("DELTA", tools, LOOK, (input) => { first = (uuid.exec(input) || [])[0] || ""; return saw(/saw\[\][^]*shop=blue[^]*(CONNECT tunnel failed|blocked|403)/, "the setup ran, without the variables; commands have them; no internet")(input); });
  must(d1.setup === 1 && first, "the script ran in the first chat");
  const d2 = await inEnv("ECHO", tools, LOOK, (input) => saw(new RegExp(first + "[^]*saw\\[\\]"), "the second chat has what the first one's setup made, as it was made")(input));
  must(d2.setup === 0 && /did not run again/.test(d2.notes), "without running it again");
  const d3 = await inEnv("FOXTROT", tools, LOOK, (input) => saw(new RegExp(first + "[^]*saw\\[\\]"), "and what a chat changed never reaches the next one")(input)); must(d3.setup === 0, "kept still");
  await api("environments/" + tools, { script: "echo other | sudo tee /opt/changed" });
  const d4 = await inEnv("GOLF", tools, "cat /opt/changed; ls /opt/tools 2>&1", saw(/other[^]*No such file/, "a changed script starts from a clean system")); must(d4.setup === 1, "and runs");
  await api("environments/" + tools, { script: "echo no; exit 3" });
  for (const w of ["HOTEL", "INDIA"]) must((await inEnv(w, tools, "echo fine", saw(/fine/, "a script that fails doesn't stop the chat"))).setup === 1, "and is not kept");
  await api("environments/" + tools, { script: "", network: { mode: "full" } });
  const full = await inEnv("JULIET", tools, "ip -o link | cut -d: -f2 | tr -d '\\n'; echo; echo fine", saw(NO_TUN ? /^(?![^]*tap0)[^]*fine/ : /tap0[^]*fine/, NO_TUN ? "without a TUN device, Full internet still runs commands" : "Full internet has a link of its own"));
  must(NO_TUN ? /no direct internet link/.test(full.notes) : !full.notes, NO_TUN ? "and the chat says that only websites can be reached" : "with nothing to say");
  console.log("6. Newer code");
  const go = async (chat, turn, word, steps) => { script[word] = steps; const r = await api("projects/" + chat + "/message", { text: "Go on" }); must(r.status === 200, "a job starts"); await until(chat, turn); };
  const asleep = async () => { await host.pool.toSleep("me:coder"); must(host.pool.look("me:coder").state === "asleep", "asleep"); };
  await codeWhen((k) => k.version === "the-image", "the machine runs its image's own code");
  publish("trial-2", (s) => "console.log('coder: this is the newer code');\n" + s); await asleep();
  // (The first job after waking may still start on the older code: it never waits for an update.)
  await go(a.id, 3, "ALPHA", [run("tail -1 index.html"), saw(/Cart/, "the project is there")]);
  await codeWhen((k) => k.version === "trial-2" && !k.running["the-image"], "the newer code was taken, and nothing idle stays on the older");
  const at = (HERE ? join(dir, "code") : "/var/lib/coder-code") + "/trial-2";
  // (Its file tools run inside the commands' sandbox, from the newer code too: `read` proves that.)
  await go(a.id, 4, "ALPHA", [() => ({ call: ["read", { path: "index.html" }] }), saw(/Cart/, "the next job reads a file with it", run("test -r " + at + "/server.mjs && echo readable; (echo x >> " + at + "/server.mjs) 2>/dev/null || echo not-written; (sudo -n sh -c 'echo x >> " + at + "/server.mjs || touch " + at + "/more') 2>/dev/null || echo not-by-admin")), saw(/readable[^]*not-written[^]*not-by-admin/, "a command can't change that code, admin of its sandbox or not")]);
  await codeWhen((k) => k.running["trial-2"] >= 1, "that job ran on the newer code");
  publish("trial-3", undefined, (gz) => { const b = Buffer.from(gz); b[b.length >> 1] ^= 1; return b; }); await asleep();
  await go(a.id, 5, "ALPHA", [run("tail -1 index.html"), saw(/Cart/, "a job works")]); await codeWhen((k) => k.version === "trial-2" && /hash differs/.test(k.note || ""), "tampered code is refused, and it says so");
  publish("trial-4", (s) => "process.exit(1);\n" + s); await asleep();
  await go(a.id, 6, "ALPHA", [run("tail -1 index.html"), saw(/Cart/, "a job works")]); await codeWhen((k) => k.version === "trial-2" && /trial-4 .*does not start/.test(k.note || ""), "code that can't start is not used, and it says so");
  console.log("7. A deleted chat");
  must(filesOf().includes(b.id), "its folder is on the machine"); must((await api("projects/" + b.id, undefined, "DELETE")).ok, "deleted"); must(!filesOf().includes(b.id) && filesOf().includes(a.id), "its folder is gone, the others' are there");
  console.log("All of it worked. The stand-in was asked " + asked.length + " times; no AI was called.");
} catch (e) { console.error(e.message); process.exitCode = 1; for (const id of ids) console.error(id + ": " + JSON.stringify(events(id).filter((x) => !["skills", "startup"].includes(x.type)).slice(-8)).slice(0, 2500)); }
finally { await end(); }
process.exit();
