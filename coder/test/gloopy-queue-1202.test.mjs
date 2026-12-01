// GLOOPY'S QUEUE IS KEPT ON THE SERVER, AS CODER'S (2026-12-01): a message sent while Gloopy works waits with Gloopy's chat on
// the Worker (queue.json), goes to the running job, which reads it once its running tool calls finish, and what is left goes out
// when the run ends, with the tab closed too; ✕ takes it back into the box, Ctrl+Enter sends it now, and a reload shows it.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp } from "node:fs/promises";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path, { join } from "node:path";

const call = (name, args, id) => ({ id: id || "c" + Math.random().toString(36).slice(2, 8), type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
function fakeBucket() {
  const m = new Map();
  return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Gloopy's Worker with the real machine service and a stand-in Grok whose first answer waits for `gate`.
async function rig() {
  const { handleCoder, GLOOPY_ID } = await import("../src/coder-routes.mjs");
  const { createApp } = await import("../container/server.mjs");
  const roots = { root: await mkdtemp(join(tmpdir(), "glq-w-")), gitRoot: await mkdtemp(join(tmpdir(), "glq-g-")), memRoot: await mkdtemp(join(tmpdir(), "glq-m-")), bgRoot: await mkdtemp(join(tmpdir(), "glq-b-")) };
  const r = { seen: [], gates: [], n: 0, GLOOPY_ID };
  r.steps = [];
  const srv = http.createServer(createApp({ ...roots, send: async (req) => { r.seen.push(req); const k = r.n++; if (r.hold && r.hold(k)) await new Promise((ok) => r.gates.push(ok)); return r.steps[Math.min(k, r.steps.length - 1)]; } }));
  await new Promise((ok) => srv.listen(0, ok));
  const base = "http://127.0.0.1:" + srv.address().port;
  r.bucket = fakeBucket();
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: r.bucket };
  const deps = { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => ({ id: "u1", email: "me@x.y" }),
    container: () => ({ fetch: (req) => fetch(base + new URL(req.url).pathname + new URL(req.url).search, { method: req.method, headers: req.headers, body: req.method === "POST" ? req.body : undefined, duplex: "half" }) }) };
  r.go = (p, init = {}) => handleCoder(new Request("https://coder.gofarther.dev/api/coder/" + p, { ...init, headers: { Authorization: "Bearer ok", "content-type": "application/json" } }), env, {}, deps);
  r.post = (p, b) => r.go("projects/" + GLOOPY_ID + "/" + p, { method: "POST", body: JSON.stringify(b) });
  r.queue = () => JSON.parse(r.bucket.m.get("coder/u1/" + GLOOPY_ID + "/queue.json") || "[]");
  r.waitGate = async () => { for (let i = 0; i < 200 && !r.gates.length; i++) await sleep(20); assert.ok(r.gates.length, "the job is working"); };
  r.until = async () => { let st; for (let i = 0; i < 300; i++) { st = await (await r.go("projects/" + GLOOPY_ID + "/state?since=0")).json(); if (!st.running) return st; await sleep(40); } return st; };
  r.close = () => new Promise((ok) => srv.close(ok));
  await r.go("gloopy");
  return r;
}

test("GQ1 the Worker keeps a message sent while Gloopy works with its chat and hands it to the running job; the machine gives it to Gloopy once its running tool calls finish, in this turn; the queue is empty after", async () => {
  const r = await rig();
  r.steps = [say("", [call("bash", { command: "echo one" }, "b1")]), say("Done, on Tuesday.")];
  r.hold = (k) => k === 0;
  try {
    const first = await r.post("message", { text: "Book the restaurant." });
    assert.equal(first.status, 200, await first.clone().text());
    await r.waitGate();
    const q = await r.post("message", { text: "make it Tuesday", mid: "m-tuesday" });
    assert.equal(q.status, 200);
    const qj = await q.json();
    assert.equal(qj.queued, true);
    assert.deepEqual(r.queue().map((x) => x.text), ["make it Tuesday"], "kept with Gloopy's chat on the Worker");
    // (A reload: the chat comes with what waits.)
    const open = await (await r.go("projects/" + r.GLOOPY_ID)).json();
    assert.deepEqual(open.queue.map((x) => x.text), ["make it Tuesday"]);
    // (The same message again is answered as its first copy was.)
    assert.equal((await (await r.post("message", { text: "make it Tuesday", mid: "m-tuesday" })).json()).qid, qj.qid);
    assert.equal(r.queue().length, 1);
    // Pictures wait for the end, said so in Gloopy's words.
    const pic = await r.post("message", { text: "this", images: ["data:image/png;base64,iVBORw0KGgo="] });
    assert.ok([400, 409].includes(pic.status));
    r.gates.shift()();
    const st = await r.until();
    assert.equal(st.project.status, "idle");
    assert.ok(r.seen[1].messages.some((m) => m.role === "user" && String(m.content).startsWith("The owner sent a new message while you were working:\nmake it Tuesday\n")), "read after the tool call, in the same turn");
    assert.deepEqual(r.queue(), [], "read: it left the line");
    const events = JSON.parse(r.bucket.m.get("coder/u1/" + r.GLOOPY_ID + "/events.json"));
    assert.ok(events.some((e) => e.type === "user" && e.queued && e.text === "make it Tuesday"), "the chat shows it where Gloopy read it");
    assert.equal(r.seen.length, 2, "no extra turn for it");
  } finally { await r.close(); }
});

test("GQ2 what Gloopy did not read goes out when its run ends, by the state look alone (as the every-minute look does with the tab closed); ✕ takes one back with its text; Ctrl+Enter's now hands what waits to the job", async () => {
  const r = await rig();
  // Turn 1 answers with no tool call: a message queued after the model's last call is never read in that turn.
  r.steps = [say("All set."), say("Tuesday it is.")];
  r.hold = (k) => k === 0;
  try {
    await r.post("message", { text: "Book the restaurant." });
    await r.waitGate();
    const a = await (await r.post("message", { text: "make it Tuesday" })).json();
    const b = await (await r.post("message", { text: "and for four" })).json();
    assert.deepEqual(r.queue().map((x) => x.text), ["make it Tuesday", "and for four"]);
    // ✕: the text comes back, the line keeps the rest.
    const x = await (await r.post("queue", { remove: b.qid })).json();
    assert.deepEqual([x.ok, x.removed, x.text], [true, true, "and for four"]);
    assert.deepEqual(r.queue().map((q) => q.qid), [a.qid]);
    r.gates.shift()();
    // The state look (no page): the turn is saved and what waits starts as the next message.
    const st = await r.until();
    await r.until();
    assert.equal(r.seen.length, 2, "the leftover went out as the next turn");
    assert.ok(JSON.stringify(r.seen[1].messages).includes("make it Tuesday"));
    assert.deepEqual(r.queue(), []);
    // Send now (Ctrl+Enter) on a running Gloopy job: the Worker's route answers for Gloopy too.
    r.steps = [say("", [call("bash", { command: "echo two" }, "b2")]), say("ok")];
    r.n = 0; r.seen.length = 0; r.hold = (k) => k === 0;
    await r.post("message", { text: "Check my calendar." });
    await r.waitGate();
    const c = await (await r.post("message", { text: "skip Friday", later: true })).json();
    const now = await r.post("queue", { now: c.qid });
    assert.notEqual(now.status, 400, "Gloopy has the queue route");
    r.gates.shift()();
    for (let i = 0; i < 100 && !JSON.stringify(r.seen.map((s) => s.messages)).includes("skip Friday"); i++) { await r.until(); await sleep(50); }
    assert.ok(JSON.stringify(r.seen.map((s) => s.messages)).includes("skip Friday"), "it reached Gloopy");
    assert.deepEqual(r.queue(), []);
  } finally { await r.close(); }
});

test("GQ3 the code: Gloopy's page has no queue of its own any more; the Worker queues for Gloopy as for Coder", () => {
  const UI = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const W = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(UI, /gloopyQueueNext|qid: 'g' \+ Date\.now/);
  assert.match(UI, /'Runs when ' \+ \(GLOOPY \? 'Gloopy' : 'Coder'\) \+ ' is done'/);
  assert.match(W, /return g\.queueWhileWorking\(\{ meta, said: text, mid/);
  assert.match(W, /action !== "queue"\) return json\(\{ error: "Gloopy has no "/);
});

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }

test("GQ4 in the browser: Gloopy's queued message shows grey 'Queued ✕', still there after a reload (from the server); ✕ asks the server and puts the text back in the box", { skip: !chromium && "playwright not installed" }, async () => {
  const PUB = new URL("../public/", import.meta.url).pathname;
  const ORIGIN = "https://gofarther.test", at = Date.now();
  const st = { queue: [], posts: [], queueCalls: [] };
  const gp = () => ({ id: "g1", title: "Gloopy", agent: "gloopy", kind: "gloopy", status: "running", turn: 1, at });
  const api = (m, p, body) => {
    if (m === "POST" && p === "/api/coder/projects/g1/message") { const b = JSON.parse(body || "{}"); st.posts.push(b); st.queue = [...st.queue, { qid: "q" + st.posts.length + "abcdef", text: b.text }]; return { ok: true, queued: true, queue: st.queue, project: gp() }; }
    if (m === "POST" && p === "/api/coder/projects/g1/queue") { const b = JSON.parse(body || "{}"); st.queueCalls.push(b); const it = st.queue.find((q) => q.qid === b.remove); st.queue = st.queue.filter((q) => q.qid !== b.remove); return { ok: true, removed: true, text: it ? it.text : "", queue: st.queue }; }
    if (p === "/api/coder/projects/g1/state") return { ok: true, running: true, events: [], next: 2, project: gp() };
    return ({
      "GET /api/coder/github": { connected: true, login: "ana" },
      "GET /api/coder/projects": { projects: [] },
      "GET /api/coder/gloopy": { gloopy: { id: "g1" }, browser: false, cards: [], logins: [] },
      "GET /api/coder/projects/g1": { project: gp(), events: [{ type: "user", text: "Find me flights to Paris", at: at - 9000 }, { type: "bash", id: "b1", command: "sleep 20", desc: "Looking", at }], queue: st.queue },
      "GET /api/coder/connectors": { ok: true, connectors: [], catalog: [], callback: "", later: [] },
      "GET /api/coder/settings": { prefs: {} },
    })[m + " " + p] || {};
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 820 }, serviceWorkers: "block" });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.route(ORIGIN + "/**", async (route) => {
      const u = new URL(route.request().url());
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(api(route.request().method(), u.pathname, route.request().postData())) });
      const file = path.join(PUB, u.pathname === "/" || u.pathname === "/gloopy" ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    const openGloopy = async () => {
      await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
      await page.waitForSelector('.gf-tab[data-agent="gloopy"]', { timeout: 15000, state: "attached" });
      await page.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click());
      await page.waitForSelector("#gfGloopyApp #cdStop", { timeout: 15000 });
    };
    await openGloopy();
    const G = "#gfGloopyApp ";
    await page.click(G + "#cdIn");
    await page.keyboard.type("make it Tuesday");
    await page.keyboard.press("Enter");
    await page.waitForSelector(G + ".cd-queued", { timeout: 15000 });
    assert.deepEqual(st.posts.map((b) => b.text), ["make it Tuesday"], "sent to the Worker, not kept on the page");
    assert.match(await page.locator(G + ".cd-queued-label").innerText(), /^Queued\s*✕$/);
    // A reload: the queue comes back from the server.
    await openGloopy();
    await page.waitForSelector(G + ".cd-queued", { timeout: 15000 });
    assert.equal(await page.locator(G + ".cd-queued .cd-bubble").innerText(), "make it Tuesday");
    // ✕: the server takes it back, the text is in the box.
    await page.click(G + ".cd-queued-x");
    await page.waitForFunction((g) => !document.querySelector(g + ".cd-queued"), G);
    assert.deepEqual(st.queueCalls.at(-1), { remove: "q1abcdef" });
    assert.equal(await page.inputValue(G + "#cdIn"), "make it Tuesday");
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});
