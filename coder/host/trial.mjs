#!/usr/bin/env node
// A WHOLE RUN WITH A REAL COMPUTER (2026-12-24), as a container, by hand: `node trial.mjs [--measure]`. Needs Docker and the
// image (image/build.sh). Coder's Worker runs in this process with a scripted stand-in for the model (no AI call, no account,
// nothing leaves this machine) and a practice shop to sign in to. What it proves: a message reaches the computer, its browser
// opens a real page and signs in, another chat waits its turn, it sleeps, wakes, and is still signed in, after a reset too; then its whole screen: a letter written in a program with a window, a step that asks first, your own hands.
// --measure also says what one computer uses: at rest, with 1, 5 and 10 tabs, an office program, two screens, and asleep.
//
// The network rules are NOT in this run (they would keep the computer from the practice shop, which is on this machine):
// `gloopy-host check --boot` tries those.
import http from "node:http";
import https from "node:https";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { handleCoder } from "../src/coder-routes.mjs";
import site from "../worker.js";
import { CODER_ENDPOINT } from "../container/coder-model.mjs";
import { containerDriver } from "./driver-container.mjs";
import { checkConfig } from "./config.mjs";
import { boxNet } from "./net.mjs";
import { serve } from "./main.mjs";

const SAFE = Number(process.env.TRIAL_PORT || 18790) + 2; // the Worker over https, as the computer insists: a certificate made here, trusted by the practice image only
const SECRET = "trial-only-secret-".repeat(3), PORT = Number(process.env.TRIAL_PORT) || 18790, HERE = "http://" + boxNet(1).subnet.replace("0/24", "1") + ":" + PORT;
const MB = Number(process.env.TRIAL_MEMORY_MB) || 0; // (a smaller computer, on a machine with little memory free)
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const must = (ok, what) => { if (!ok) throw new Error("FAILED: " + what); console.log("  ok   " + what); };

function bucketOf() {
  const m = new Map(); let n = 0;
  const allowed = (o, k) => { const h = o && o.onlyIf instanceof Headers ? o.onlyIf : null, cur = m.get(k); if (!h) return true; if (h.get("if-none-match") === "*") return !cur; const e = h.get("if-match"); return !e || (cur && '"' + cur.etag + '"' === e); };
  return { m, async get(k) { const o = m.get(k); return o ? { etag: o.etag, httpEtag: '"' + o.etag + '"', size: o.b.length, body: new Response(o.b).body, httpMetadata: o.h || {}, text: async () => o.b.toString(), json: async () => JSON.parse(o.b.toString()), arrayBuffer: async () => new Uint8Array(o.b).buffer } : null; },
    async head(k) { const o = m.get(k); return o ? { etag: o.etag, size: o.b.length } : null; },
    async put(k, v, o) { if (!allowed(o, k)) return null; const b = typeof v === "string" ? Buffer.from(v) : v instanceof ReadableStream ? Buffer.from(await new Response(v).arrayBuffer()) : Buffer.from(v); m.set(k, { b, h: o && o.httpMetadata, etag: "e" + ++n }); return { etag: "e" + n, httpEtag: '"e' + n + '"' }; },
    async delete(k) { for (const x of [].concat(k)) m.delete(x); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key, size: m.get(key).b.length })), truncated: false }; } };
}
let typed = 0;
const bucket = bucketOf(), model = { steps: [], asked: [], other: 0, ask: null };
// The stand-in: Gloopy's own turns take the next step of the script; every side question (its checks) is answered "fine".
async function fakeModel(req) {
  const main = (req.tools || []).some((t) => t.name === "browser");
  if (!main) { model.other++; if (model.ask && model.ask.test(JSON.stringify(req.input))) return { text: '{"kind":"send","decision":"ask","why":"This sends it."}' }; return { text: '{"kind":"none","decision":"allow","why":"fine","ok":true,"real":"yes","service":""}' }; }
  model.asked.push(req);
  const step = model.steps.shift(); return step ? step(JSON.stringify(req.input.filter((x) => x.type === "function_call_output").slice(-1))) : { text: "Done." };
}
const fetchFn = async (u, o) => {
  if (String(u).startsWith("http://127.0.0.1:")) return realFetch(u, o);
  if (String(u) !== CODER_ENDPOINT) return new Response("{}", { status: 404 });
  const req = JSON.parse(Buffer.from(typeof o.body === "string" ? o.body : new Uint8Array(await new Response(o.body).arrayBuffer())).toString()), a = await fakeModel(req);
  const output = [...(a.text ? [{ type: "message", role: "assistant", content: [{ type: "output_text", text: a.text }] }] : []), ...(a.call ? [{ type: "function_call", call_id: "c" + Math.random().toString(36).slice(2), name: a.call[0], arguments: JSON.stringify(a.call[1]) }] : [])];
  const response = { id: "r1", status: "completed", output, usage: { input_tokens: 1, output_tokens: 1 } };
  return req.stream ? new Response("data: " + JSON.stringify({ type: "response.completed", response }) + "\n\n", { headers: { "content-type": "text/event-stream" } }) : Response.json(response);
};
// (What the computer itself asks of the Worker goes through the real worker.js, with its passes; only the AI is a stand-in.)
const realFetch = globalThis.fetch;
globalThis.fetch = (u, o) => (String(u) === CODER_ENDPOINT ? fetchFn(u, o) : realFetch(u, o));
const env = { CODER_ON: "on", CODER_USERS: "me@example.com", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: bucket, XAI_API_KEY: "stand-in", CODER_PUBLIC_URL: HERE.replace("http:", "https:").replace(":" + PORT, ":" + SAFE), GLOOPY_ON: "on", GLOOPY_USERS: "me@example.com", GLOOPY_HOST_SECRET: SECRET };
const user = { id: "me", email: "me@example.com" };
const deps = { cloudPaused: true, fetchFn, authUser: async (r) => (r.headers.get("authorization") === "Bearer trial" ? user : null), container: () => { throw new Error("no cloud machines"); } };
const page = (title, body) => "<!doctype html><title>" + title + "</title><h1>" + title + "</h1>" + body;
const answer = async (req, res) => {
  const u = new URL(req.url, HERE);
  if (u.pathname.startsWith("/shop/")) {
    const inside = /member=yes/.test(req.headers.cookie || "") && /visit=now/.test(req.headers.cookie || "");
    if (u.pathname === "/shop/enter") return res.writeHead(303, { location: "/shop/account", "set-cookie": ["member=yes; Max-Age=86400; Path=/; HttpOnly", "visit=now; Path=/; HttpOnly"] }).end();
    if (u.pathname === "/shop/account") return res.writeHead(200, { "content-type": "text/html" }).end(inside ? page("Welcome back, member", "<p>Your orders</p>") : page("Please sign in", ""));
    if (u.pathname === "/shop/big") return res.writeHead(200, { "content-type": "text/html" }).end(page("Page " + u.searchParams.get("n"), Array.from({ length: 1500 }, (_, i) => "<section><h2>Item " + i + "</h2><p>" + "words about it ".repeat(20) + "</p><img alt='' src=\"data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='200' height='80'><rect width='200' height='80' fill='teal'/></svg>\"></section>").join("") + "<script>window.keep = Array.from({ length: 200000 }, (_, i) => ({ i, s: 'n' + i }))</script>"));
    if (u.pathname === "/shop/login") return res.writeHead(200, { "content-type": "text/html" }).end(page("Members", "<form method=post action=/shop/password><label>Email <input name=email></label><label>Password <input type=password name=password></label><button>Log in</button></form>"));
    if (u.pathname === "/shop/password") { typed++; return res.writeHead(200, { "content-type": "text/html" }).end(page("Logged in", "")); }
    return res.writeHead(200, { "content-type": "text/html" }).end(page("The shop", "<form method=post action=/shop/enter><button>Sign in</button></form>"));
  }
  try {
    const ctx = { waitUntil: (p) => { p.catch(() => {}); } };
    const r = await (req.socket.encrypted ? (q) => site.fetch(q, env, ctx) : (q) => handleCoder(q, env, ctx, deps))(new Request(u, { method: req.method, headers: Object.entries(req.headers).filter(([k]) => k !== "host"), ...(req.method === "GET" || req.method === "HEAD" ? {} : { body: req, duplex: "half" }) }));
    res.writeHead(r.status, Object.fromEntries(r.headers)); if (r.body) for await (const part of r.body) res.write(part); res.end();
  } catch (e) { console.error("the stand-in Worker:", e); if (!res.headersSent) res.writeHead(500); res.end(); }
};
const worker = http.createServer(answer);
const api = async (p, body, method = body === undefined ? "GET" : "POST") => { const r = await handleCoder(new Request(HERE + "/api/coder/" + p, { method, headers: { authorization: "Bearer trial", "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), env, {}, deps); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const events = (id) => { const o = bucket.m.get("coder/me/" + id + "/events.json"); return o ? JSON.parse(o.b) : []; };
const until = async (id, turn) => { for (let i = 0; i < 1200; i++) { const s = await api("projects/" + id + "/state?since=0"); if (!s.running && s.project && s.project.status !== "running" && s.project.turn >= turn) { if (missed.length) must(false, missed[0]); return s; } await pause(100); } throw new Error("no end to it"); };
const docker = (...a) => execFileSync("docker", a, { encoding: "utf8" }).trim();
const open = (path) => () => ({ call: ["browser", { action: "open", url: HERE + path }] });
// (Said in the answer the stand-in gives; a failed look ends the run, wherever it happened.)
const missed = [];
const saw = (re, what) => (input) => { if (!re.test(input)) { missed.push(what + ". It saw: " + input.slice(0, 400)); return { text: "Not what was expected." }; } must(true, what); return { text: "I see it." }; };

const dir = mkdtempSync(join(tmpdir(), "gl-trial-"));
writeFileSync(join(dir, "net-ready"), "trial");
const ip = new URL(HERE).hostname, IMAGE = "gloopy-computer-trial:latest";
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=trial", "-addext", "subjectAltName=IP:" + ip, "-keyout", join(dir, "key.pem"), "-out", join(dir, "cert.pem")], { stdio: "ignore" });
writeFileSync(join(dir, "Dockerfile"), "FROM " + (process.env.GLOOPY_IMAGE || "gloopy-computer:latest") + "\nCOPY cert.pem /etc/trial-ca.pem\nENV NODE_EXTRA_CA_CERTS=/etc/trial-ca.pem\n");
execFileSync("docker", ["build", "-q", "-t", IMAGE, dir], { stdio: "ignore" });
const safe = https.createServer({ key: readFileSync(join(dir, "key.pem")), cert: readFileSync(join(dir, "cert.pem")) }, answer);
await new Promise((ok) => safe.listen(SAFE, "0.0.0.0", ok));
const config = checkConfig({ driver: "container", image: IMAGE, ownerAccounts: ["me"], dataDir: dir, runDir: dir, workerUrl: "http://127.0.0.1:" + PORT, port: PORT + 1, diskFloorGb: 1, diskHardFloorGb: 0, tickSeconds: 15, ...(MB ? { machines: { gloopy: { memoryMb: MB } }, totalMemoryMb: MB } : {}) });
await new Promise((ok) => worker.listen(PORT, "0.0.0.0", ok));
const host = await serve({ config, env: { GLOOPY_HOST_SECRET: SECRET }, driver: containerDriver(config), say: (s) => console.log("       " + s) });
env.GLOOPY_HOST_URL = "http://127.0.0.1:" + host.port;
const name = () => host.pool.status().computers[0].name;
try {
  await api("gloopy"); const second = (await api("gloopy/chats", {})).project.id;
  console.log("1. A message, a real page, a sign-in");
  model.steps = [open("/shop/"), (input) => { const ref = /button \\*"Sign in\\*" \[ref=([a-z0-9]+)\]/.exec(input.replaceAll("\\\\", "\\")); must(ref, "the browser shows the shop's page"); return { call: ["browser", { action: "click", ref: ref[1] }] }; }, saw(/Welcome back, member/, "signed in")];
  let t = Date.now(); const m = await api("projects/gloopy-main/message", { text: "Sign in to the shop" }); must(m.status === 200 && !m.queued, "the message started a job (" + (Date.now() - t) + " ms, the computer made and started) " + (m.error || ""));
  const w = await api("projects/" + second + "/message", { text: "And you?" }); must(w.queued === true, "a second chat's message waits meanwhile");
  model.steps.push(() => ({ text: "Second chat here." }));
  await until("gloopy-main", 1); await until(second, 1); must(events(second).some((e) => /Second chat here/.test(e.text || "")), "and is answered after it, by itself");
  // A card of one chat is never carried out on a page another chat has since opened.
  const ref = (input, re) => (re.exec(input.replaceAll("\\\\", "\\").replaceAll('\\"', '"')) || [])[1];
  model.steps = [open("/shop/login"), (input) => ({ call: ["sign_in", { password_ref: ref(input, /textbox "Password" \[ref=([a-z0-9]+)\]/), username_ref: ref(input, /textbox "Email" \[ref=([a-z0-9]+)\]/), reason: "to log in" }] })];
  await api("projects/gloopy-main/message", { text: "Log in as a member" }); await until("gloopy-main", 2);
  const card = events("gloopy-main").find((e) => e.type === "signin"); must(card, "a sign-in card is asked for in the first chat");
  model.steps = [open("/shop/"), () => ({ text: "Looked." })]; await api("projects/" + second + "/message", { text: "Open the shop" }); await until(second, 2);
  const late = await api("projects/gloopy-main/signin", { id: card.id, username: "me", password: "not-a-real-one" }); must(/another chat/.test(JSON.stringify(late)) && typed === 0, "answered after the second chat used the browser, the password is typed nowhere, and that is said");
  console.log("2. Asleep, awake, still signed in");
  t = Date.now(); await host.pool.toSleep("me"); must(host.pool.look("me").state === "asleep", "asleep in " + (Date.now() - t) + " ms");
  must((await api("projects/gloopy-main/state?since=0")).ok && host.pool.look("me").state === "asleep", "looking at the chat doesn't wake it");
  model.steps = [open("/shop/account"), saw(/Welcome back, member/, "still signed in")];
  t = Date.now(); await api("projects/gloopy-main/message", { text: "Open my account" }); console.log("       awake and started in " + (Date.now() - t) + " ms"); await until("gloopy-main", 3);
  console.log("3. A reset keeps the browser's sign-ins and the work folder");
  docker("exec", name(), "sh", "-c", "echo kept > /data/work/gloopy-main/note.txt; echo gone > /root/gone.txt");
  must((await api("projects/gloopy-main/computer", { do: "reset" })).ok, "reset");
  model.steps = [open("/shop/account"), saw(/Welcome back, member/, "still signed in")]; await api("projects/gloopy-main/message", { text: "Again" }); await until("gloopy-main", 4);
  must(docker("exec", name(), "sh", "-c", "cat /data/work/gloopy-main/note.txt; ls /root/gone.txt 2>/dev/null || true") === "kept", "its files are there, the system is new");
  must(events("gloopy-main").filter((e) => e.type === "user").length === 4, "the chat has all of it");
  console.log("4. Its whole screen");
  const screen = (args) => () => ({ call: ["screen", args] }), read = (f) => docker("exec", name(), "cat", "/data/work/gloopy-main/" + f), P = "projects/gloopy-main/";
  model.steps = [screen({ action: "open", app: "editor", path: "note.txt" }), screen({ action: "key", key: "Control+A" }), screen({ action: "type", text: "Dear dentist,\nthank you – à bientôt" }), screen({ action: "key", key: "Control+S" }), saw(/Press Control\+S.*note\.txt/, "it wrote a letter in a text editor")];
  t = Date.now(); await api(P + "message", { text: "Write a thank you letter in the editor" }); await until("gloopy-main", 5); must(read("note.txt") === "Dear dentist,\nthank you – à bientôt", "and saved it (" + (Date.now() - t) + " ms, five steps and their checks)");
  must(model.asked.some((r) => /data:image\/jpeg/.test(JSON.stringify(r.input.slice(-3)))), "the picture of the screen went to the model");
  must((await api(P + "permissions", { set: { send: "ask" } })).ok, "(sending set to Ask first)");
  model.ask = /what Gloopy calls/; model.steps = [screen({ action: "focus", window: "note" }), screen({ action: "click", x: 1000, y: 560, what: "the Send button" })];
  await api(P + "message", { text: "Send it" }); await until("gloopy-main", 6); const ask = events("gloopy-main").findLast((e) => e.type === "approval"); must(ask && /Send button/.test(ask.step), "a click that would send waits for your OK, on a card with its picture");
  model.ask = null; model.steps = [() => ({ text: "Done." })]; const ok = await api(P + "approve", { id: ask.id, decision: "once" }); must(ok.ok !== false && !/changed since/.test(JSON.stringify(ok)), "allowed: done where you were asked about it " + (ok.error || "")); if (ok.said) { await api(P + "message", { text: ok.said, card: true }); await until("gloopy-main", 7); }
  let look = {}; for (let i = 0; i < 20 && !look.shot; i++) look = await api(P + "screen?view=screen"); must(look.shot && look.w === 1600, "you see the whole screen (" + Math.round(look.shot.length * 0.75 / 1024) + " KB a picture)");
  must((await api(P + "screen", { input: { view: "screen", kind: "type", text: "no" } })).error, "your hands do nothing before you take control");
  must((await api(P + "screen", { take: true, view: "screen" })).control === true, "you take control"); must((await api("projects/" + second + "/screen", { take: true, view: "screen" })).control === true, "(from another chat too: it is one screen)");
  const mine = async (x) => { const r = await api(P + "screen", { input: { view: "screen", ...x } }); must(!r.error, x.kind + " " + (r.error || "")); };
  await mine({ kind: "click", x: 1250, y: 700 }); await mine({ kind: "key", key: "Control+End" }); await mine({ kind: "type", text: "!" }); await mine({ kind: "key", key: "Control+S" }); await pause(600);
  if (process.env.TRIAL_PICTURE) writeFileSync(process.env.TRIAL_PICTURE, Buffer.from((await api(P + "screen?view=screen")).shot || "", "base64"));
  must(read("note.txt").endsWith("bientôt!"), "your click, typing and saving landed in it");
  must((await api(P + "screen", { take: false })).control === false, "and hand it back");
  let turn = events("gloopy-main").filter((e) => e.type === "user").length + 1; const from = Math.max(turn, Number((await api(P + "state?since=0")).project.turn) + 1); turn = from;
  if (process.argv.includes("--measure")) {
    console.log("5. What one computer uses");
    const toMb = (t) => { const m = /([\d.]+)([KMG])iB/.exec(t); return m ? Math.round(Number(m[1]) * { K: 1 / 1024, M: 1, G: 1024 }[m[2]]) : 0; };
    const use = async (what) => { await pause(8000); const cpu = [], mem = []; for (let i = 0; i < 4; i++) { const [m, c] = docker("stats", "--no-stream", "--format", "{{.MemUsage}}|{{.CPUPerc}}", name()).split("|"); mem.push(toMb(m)); cpu.push(parseFloat(c)); } console.log("       " + what + ": " + Math.max(...mem) + " MB of memory, " + Math.round(cpu.reduce((a, x) => a + x, 0) / cpu.length) + "% of one processor"); };
    docker("restart", name()); await host.pool.renew("me", "update"); model.steps = [() => ({ text: "Hello." })]; await api("projects/gloopy-main/message", { text: "Hello" }); await until("gloopy-main", turn++); await use("at rest, no screen yet");
    model.steps = [screen({ action: "look" })]; await api(P + "message", { text: "Look" }); await until("gloopy-main", turn++); await use("its screen on, nothing open");
    const tabs = async (n, from) => { model.steps = []; for (let i = from; i <= n; i++) model.steps.push(() => ({ call: ["browser", { action: "open", url: HERE + "/shop/big?n=" + i, ...(i > 1 ? { new_tab: true } : {}) }] })); await api("projects/gloopy-main/message", { text: "Open " + n }); await until("gloopy-main", turn++); };
    await tabs(1, 1); await use("browser, 1 tab"); await tabs(5, 2); await use("browser, 5 tabs"); await tabs(10, 6); await use("browser, 10 tabs");
    model.steps = [screen({ action: "open", app: "writer" })]; await api(P + "message", { text: "Open Writer" }); await until("gloopy-main", turn++); must(Number(docker("exec", name(), "sh", "-c", "ls -l /proc/[0-9]*/exe 2>/dev/null | grep -c soffice.bin || true")) > 0, "Writer is open"); await use("the 10 tabs, and Writer");
    let watching = true; const eyes = (async () => { let since = ""; while (watching) { const r = await api(P + "screen?view=screen&wait=6000&since=" + since); since = r.hash || since; } })(); await use("the same, somebody watching, nothing moving"); watching = false; await eyes;
    docker("exec", "-d", name(), "node", "--input-type=module", "-e", 'const { makeScreenHub } = await import("/app/gloopy-screen.mjs"); const h = makeScreenHub({ display: 2, dir: "/run/second", appDir: "/run/second-app", web: { uid: 1002, gid: 1002 }, dev: { uid: 1001, gid: 1001 } }); await h.act({ action: "open", app: "writer" }); setInterval(() => {}, 1000);'); await pause(8000); await use("a second screen with a program too");
    console.log("       disk: " + docker("run", "--rm", "--entrypoint", "du", "-v", name() + "-data:/data", config.image, "-sm", "/data") + " MB; the system changed: " + docker("ps", "-a", "--size", "--filter", "name=" + name(), "--format", "{{.Size}}"));
    await host.pool.toSleep("me"); console.log("       asleep (a container is stopped): no memory, no processor");
  }
  console.log("All of it worked. The stand-in was asked " + (model.asked.length + model.other) + " times; no AI was called.");
} catch (e) { console.error(e.message); process.exitCode = 1; for (const id of ["gloopy-main"]) console.error(JSON.stringify(events(id).slice(-6)).slice(0, 1500)); try { console.error(docker("logs", "--tail", "15", name())); } catch { /* none */ } }
finally { for (const id of host.pool.ids()) await host.pool.erase(id); await host.stop(); worker.closeAllConnections(); worker.close(); safe.closeAllConnections(); safe.close(); }
process.exit();
