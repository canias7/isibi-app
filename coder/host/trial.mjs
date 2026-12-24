#!/usr/bin/env node
// A WHOLE RUN WITH A REAL COMPUTER (2026-12-24), as a container, by hand: `node trial.mjs [--measure]`. Needs Docker and the
// image (image/build.sh). Coder's Worker runs in this process with a scripted stand-in for the model (no AI call, no account,
// nothing leaves this machine) and a practice shop to sign in to. What it proves: a message reaches the computer, its browser
// opens a real page and signs in, another chat waits its turn, it sleeps, wakes, and is still signed in, after a reset too.
// --measure also says what one computer uses: at rest, with 1, 5 and 10 tabs, and asleep.
//
// The network rules are NOT in this run (they would keep the computer from the practice shop, which is on this machine):
// `gloopy-host check --boot` tries those.
import http from "node:http";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { handleCoder } from "../src/coder-routes.mjs";
import { CODER_ENDPOINT } from "../container/coder-model.mjs";
import { containerDriver } from "./driver-container.mjs";
import { checkConfig } from "./config.mjs";
import { boxNet } from "./net.mjs";
import { serve } from "./main.mjs";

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
const bucket = bucketOf(), model = { steps: [], asked: [], other: 0 };
// The stand-in: Gloopy's own turns take the next step of the script; every side question (its checks) is answered "fine".
async function fakeModel(req) {
  const main = (req.tools || []).some((t) => t.name === "browser");
  if (!main) { model.other++; return { text: '{"kind":"none","decision":"allow","why":"fine","ok":true}' }; }
  model.asked.push(req);
  const step = model.steps.shift(); return step ? step(JSON.stringify(req.input)) : { text: "Done." };
}
const fetchFn = async (u, o) => {
  if (String(u).startsWith("http://127.0.0.1:")) return fetch(u, o);
  if (String(u) !== CODER_ENDPOINT) return new Response("{}", { status: 404 });
  const req = JSON.parse(Buffer.from(typeof o.body === "string" ? o.body : new Uint8Array(await new Response(o.body).arrayBuffer())).toString()), a = await fakeModel(req);
  const output = [...(a.text ? [{ type: "message", role: "assistant", content: [{ type: "output_text", text: a.text }] }] : []), ...(a.call ? [{ type: "function_call", call_id: "c" + Math.random().toString(36).slice(2), name: a.call[0], arguments: JSON.stringify(a.call[1]) }] : [])];
  const response = { id: "r1", status: "completed", output, usage: { input_tokens: 1, output_tokens: 1 } };
  return req.stream ? new Response("data: " + JSON.stringify({ type: "response.completed", response }) + "\n\n", { headers: { "content-type": "text/event-stream" } }) : Response.json(response);
};
const env = { CODER_ON: "on", CODER_USERS: "me@example.com", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: bucket, XAI_API_KEY: "stand-in", CODER_PUBLIC_URL: HERE, GLOOPY_ON: "on", GLOOPY_USERS: "me@example.com", GLOOPY_HOST_SECRET: SECRET };
const user = { id: "me", email: "me@example.com" };
const deps = { cloudPaused: true, fetchFn, authUser: async (r) => (r.headers.get("authorization") === "Bearer trial" ? user : null), container: () => { throw new Error("no cloud machines"); } };
const page = (title, body) => "<!doctype html><title>" + title + "</title><h1>" + title + "</h1>" + body;
const worker = http.createServer(async (req, res) => {
  const u = new URL(req.url, HERE);
  if (u.pathname.startsWith("/shop/")) {
    const inside = /member=yes/.test(req.headers.cookie || "") && /visit=now/.test(req.headers.cookie || "");
    if (u.pathname === "/shop/enter") return res.writeHead(303, { location: "/shop/account", "set-cookie": ["member=yes; Max-Age=86400; Path=/; HttpOnly", "visit=now; Path=/; HttpOnly"] }).end();
    if (u.pathname === "/shop/account") return res.writeHead(200, { "content-type": "text/html" }).end(inside ? page("Welcome back, member", "<p>Your orders</p>") : page("Please sign in", ""));
    if (u.pathname === "/shop/big") return res.writeHead(200, { "content-type": "text/html" }).end(page("Page " + u.searchParams.get("n"), Array.from({ length: 1500 }, (_, i) => "<section><h2>Item " + i + "</h2><p>" + "words about it ".repeat(20) + "</p><img alt='' src=\"data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='200' height='80'><rect width='200' height='80' fill='teal'/></svg>\"></section>").join("") + "<script>window.keep = Array.from({ length: 200000 }, (_, i) => ({ i, s: 'n' + i }))</script>"));
    return res.writeHead(200, { "content-type": "text/html" }).end(page("The shop", "<form method=post action=/shop/enter><button>Sign in</button></form>"));
  }
  try {
    const r = await handleCoder(new Request(u, { method: req.method, headers: Object.entries(req.headers).filter(([k]) => k !== "host"), ...(req.method === "GET" || req.method === "HEAD" ? {} : { body: req, duplex: "half" }) }), env, { waitUntil: (p) => { p.catch(() => {}); } }, deps);
    res.writeHead(r.status, Object.fromEntries(r.headers)); if (r.body) for await (const part of r.body) res.write(part); res.end();
  } catch (e) { console.error("the stand-in Worker:", e); if (!res.headersSent) res.writeHead(500); res.end(); }
});
const api = async (p, body, method = body === undefined ? "GET" : "POST") => { const r = await handleCoder(new Request(HERE + "/api/coder/" + p, { method, headers: { authorization: "Bearer trial", "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), env, {}, deps); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const events = (id) => { const o = bucket.m.get("coder/me/" + id + "/events.json"); return o ? JSON.parse(o.b) : []; };
const until = async (id, turn) => { for (let i = 0; i < 1200; i++) { const s = await api("projects/" + id + "/state?since=0"); if (!s.running && s.project && s.project.status !== "running" && s.project.turn >= turn) return s; await pause(100); } throw new Error("no end to it"); };
const docker = (...a) => execFileSync("docker", a, { encoding: "utf8" }).trim();
const open = (path) => () => ({ call: ["browser", { action: "open", url: HERE + path }] });
const saw = (re, what) => (input) => { must(re.test(input), what); return { text: "I see it." }; };

const dir = mkdtempSync(join(tmpdir(), "gl-trial-"));
writeFileSync(join(dir, "net-ready"), "trial");
const config = checkConfig({ driver: "container", ownerAccounts: ["me"], dataDir: dir, runDir: dir, workerUrl: "http://127.0.0.1:" + PORT, port: PORT + 1, diskFloorGb: 1, diskHardFloorGb: 0, tickSeconds: 15, ...(MB ? { machines: { gloopy: { memoryMb: MB } }, totalMemoryMb: MB } : {}) });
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
  console.log("2. Asleep, awake, still signed in");
  t = Date.now(); await host.pool.toSleep("me"); must(host.pool.look("me").state === "asleep", "asleep in " + (Date.now() - t) + " ms");
  must((await api("projects/gloopy-main/state?since=0")).ok && host.pool.look("me").state === "asleep", "looking at the chat doesn't wake it");
  model.steps = [open("/shop/account"), saw(/Welcome back, member/, "still signed in")];
  t = Date.now(); await api("projects/gloopy-main/message", { text: "Open my account" }); console.log("       awake and started in " + (Date.now() - t) + " ms"); await until("gloopy-main", 2);
  console.log("3. A reset keeps the browser's sign-ins and the work folder");
  docker("exec", name(), "sh", "-c", "echo kept > /data/work/gloopy-main/note.txt; echo gone > /root/gone.txt");
  must((await api("projects/gloopy-main/computer", { do: "reset" })).ok, "reset");
  model.steps = [open("/shop/account"), saw(/Welcome back, member/, "still signed in")]; await api("projects/gloopy-main/message", { text: "Again" }); await until("gloopy-main", 3);
  must(docker("exec", name(), "sh", "-c", "cat /data/work/gloopy-main/note.txt; ls /root/gone.txt 2>/dev/null || true") === "kept", "its files are there, the system is new");
  must(events("gloopy-main").filter((e) => e.type === "user").length === 3, "the chat has all of it");
  if (process.argv.includes("--measure")) {
    console.log("4. What one computer uses");
    const use = async (what) => { await pause(8000); const cpu = () => Number(docker("exec", name(), "sh", "-c", "awk '/usage_usec/{print $2}' /sys/fs/cgroup/cpu.stat")); const a = cpu(), at = Date.now(); await pause(10_000); const c = (cpu() - a) / 1000 / (Date.now() - at); const stat = Object.fromEntries(docker("exec", name(), "cat", "/sys/fs/cgroup/memory.stat").split("\n").map((l) => l.split(" "))); console.log("       " + what + ": " + Math.round((Number(stat.anon) + Number(stat.shmem) + Number(stat.kernel || 0)) / 1048576) + " MB of memory (and " + Math.round(Number(stat.file) / 1048576) + " MB of files kept in it), " + Math.round(c * 100) + "% of one processor"); };
    docker("restart", name()); await host.pool.renew("me", "update"); model.steps = [() => ({ text: "Hello." })]; await api("projects/gloopy-main/message", { text: "Hello" }); await until("gloopy-main", 4); await use("at rest, no browser");
    let turn = 5; const tabs = async (n, from) => { model.steps = []; for (let i = from; i <= n; i++) model.steps.push(() => ({ call: ["browser", { action: "open", url: HERE + "/shop/big?n=" + i, ...(i > 1 ? { new_tab: true } : {}) }] })); await api("projects/gloopy-main/message", { text: "Open " + n }); await until("gloopy-main", turn++); };
    await tabs(1, 1); await use("browser, 1 tab"); await tabs(5, 2); await use("browser, 5 tabs"); await tabs(10, 6); await use("browser, 10 tabs");
    console.log("       disk: " + docker("run", "--rm", "--entrypoint", "du", "-v", name() + "-data:/data", config.image, "-sm", "/data") + " MB; the system changed: " + docker("ps", "-a", "--size", "--filter", "name=" + name(), "--format", "{{.Size}}"));
    await host.pool.toSleep("me"); console.log("       asleep (a container is stopped): no memory, no processor");
  }
  console.log("All of it worked. The stand-in was asked " + (model.asked.length + model.other) + " times; no AI was called.");
} catch (e) { console.error(e.message); process.exitCode = 1; for (const id of ["gloopy-main"]) console.error(JSON.stringify(events(id).slice(-6)).slice(0, 1500)); try { console.error(docker("logs", "--tail", "15", name())); } catch { /* none */ } }
finally { for (const id of host.pool.ids()) await host.pool.erase(id); await host.stop(); worker.closeAllConnections(); worker.close(); }
process.exit();
