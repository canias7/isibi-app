// A CLOUD CHAT'S TERMINAL (2026-12-25): the machine's part (container/coder-term.mjs), a real shell.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, mkdirSync, realpathSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp, busyState, quietly, killUser } from "../container/server.mjs";
import { makeTerms, TERMS, TERM_MAX, TERM_IDLE_MS, TERM_LONG_MS } from "../container/coder-term.mjs";
import { quietOf } from "../container/machine-quiet.mjs";
import { holdDecision } from "../src/coder-watch.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(30)) { const v = await f(); if (v) return v; } assert.fail("never came: " + f); };

/** One chat's service with its folder. */
export async function machine(t, chats = ["chat-one"]) {
  const d = () => realpathSync(mkdtempSync(join(tmpdir(), "ct-")));
  const root = d(); for (const c of chats) mkdirSync(join(root, c));
  const app = createApp({ root, gitRoot: d(), memRoot: d(), bgRoot: d(), proxyDir: d(), send: async () => { throw new Error("no model"); } });
  const s = http.createServer(app); await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
  t.after(() => { app.closeAll(); s.closeAllConnections(); s.close(); });
  const url = "http://127.0.0.1:" + s.address().port;
  const post = (p, body) => fetch(url + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ project: "chat-one", ...body }) }).then((r) => r.json());
  /** The stream, read for a while: what each terminal said. */
  const read = async (at = "", ms = 400, project = "chat-one") => {
    const r = await fetch(url + "/term/stream?project=" + project + "&ms=" + ms + "&at=" + at); const out = { text: {}, at: {}, list: null, all: [] };
    for (const l of (await r.text()).split("\n\n")) { if (!l.startsWith("data: ")) continue; const e = JSON.parse(l.slice(6)); out.all.push(e); if (e.list) out.list = e.list; if (e.id) { out.text[e.id] = (e.fresh ? "" : out.text[e.id] || "") + e.data; out.at[e.id] = e.at; } }
    return out;
  };
  return { root, url, post, read, get: (p) => fetch(url + p).then((r) => r.json()) };
}
const open = (m, id, more = {}) => m.post("/term/open", { id, cols: 80, rows: 24, setup: { vars: { SHOP: "blue" }, network: { mode: "full" } }, ...more });

test("a real shell in the chat's folder: typed, answered, sized, its variables, ended", async (t) => {
  const m = await machine(t);
  const o = await open(m, "term-aaaa"); assert.equal(o.ok, true, JSON.stringify(o)); assert.equal(o.n, 1);
  let seq = 0; const type = (data) => m.post("/term/input", { id: "term-aaaa", from: "p1", seq: ++seq, data });
  await type("pwd; echo is-$SHOP; stty size; test -t 0 && echo a-tty\r");
  const r = await until(async () => { const x = await m.read(); return /a-tty\r\n/.test(x.text["term-aaaa"] || "") && x; });
  assert.ok(r.text["term-aaaa"].includes(join(m.root, "chat-one"))); assert.match(r.text["term-aaaa"], /is-blue/); assert.match(r.text["term-aaaa"], /24 80/);
  await m.post("/term/resize", { id: "term-aaaa", cols: 101, rows: 33 }); await type("stty size\r");
  await until(async () => /33 101/.test((await m.read()).text["term-aaaa"]));
  // Letters outside ASCII, whole.
  await type("printf 'caf\\xc3\\xa9 \\xf0\\x9f\\x8d\\x8b\\n'\r"); await until(async () => /café 🍋\r\n/.test((await m.read()).text["term-aaaa"]));
  await type("exit 3\r");
  const e = await until(async () => { const l = (await m.get("/term?project=chat-one")).terms; return l[0].end && l; });
  assert.equal(e[0].end.code, 3); assert.equal((await type("echo no\r")).gone, true);
});

test("Ctrl+C stops what runs, and the terminal says whether something runs", async (t) => {
  const m = await machine(t); await open(m, "term-cccc");
  await m.post("/term/input", { id: "term-cccc", data: "sleep 60\r" });
  await until(async () => (await m.get("/term?project=chat-one")).terms[0].busy);
  await m.post("/term/input", { id: "term-cccc", data: "\x03" });
  await until(async () => !(await m.get("/term?project=chat-one")).terms[0].busy);
});

test("after a reload the page gets what it missed, and nothing sent twice is typed twice", async (t) => {
  const m = await machine(t); await open(m, "term-bbbb");
  await m.post("/term/input", { id: "term-bbbb", from: "p1", seq: 1, data: "echo one$((1+1))\r" });
  const a = await until(async () => { const x = await m.read(); return /one2/.test(x.text["term-bbbb"]) && x; });
  const again = await m.post("/term/input", { id: "term-bbbb", from: "p1", seq: 1, data: "echo one$((1+1))\r" }); assert.equal(again.again, true);
  await m.post("/term/input", { id: "term-bbbb", from: "p1", seq: 2, data: "echo three\r" });
  const b = await until(async () => { const x = await m.read("term-bbbb." + a.at["term-bbbb"]); return /three\r\n/.test(x.text["term-bbbb"] || "") && x; });
  assert.doesNotMatch(b.text["term-bbbb"], /one2/, "only what is new");
  const whole = await m.read(); assert.equal(whole.text["term-bbbb"].split("one2").length, 2, "typed once");
  // (A place this shell never had: drawn afresh.)
  assert.equal((await m.read("term-bbbb.99999999")).all.find((e) => e.id).fresh, true);
});

test("the same open twice is one shell; no more than the limit; another chat's is not found", async (t) => {
  const m = await machine(t, ["chat-one", "chat-two"]);
  const [a, b] = await Promise.all([open(m, "term-dddd"), open(m, "term-dddd")]); assert.ok(a.ok && b.ok); assert.equal((await m.get("/term?project=chat-one")).terms.length, 1);
  assert.equal((await m.post("/term/input", { project: "chat-two", id: "term-dddd", data: "id\r" })).gone, true);
  assert.equal((await m.post("/term/close", { project: "chat-two", id: "term-dddd" })).stopped, false);
  assert.equal((await m.post("/term/open", { project: "chat-two", id: "term-dddd" })).ok, false);
  assert.deepEqual((await m.get("/term?project=chat-two")).terms, []); assert.equal((await m.read("", 200, "chat-two")).text["term-dddd"], undefined);
  for (let i = 1; i < TERM_MAX; i++) assert.equal((await open(m, "term-more-" + i)).ok, true);
  assert.equal((await open(m, "term-more-9")).full, true);
});

test("a chat with no folder yet, and a name that is not one", async (t) => {
  const m = await machine(t, []); assert.equal((await open(m, "term-eeee")).why, "no-folder"); assert.equal((await open(m, "../x")).ok, false);
  assert.equal(TERMS.size, 0);
});

test("closing a terminal ends all it started", async (t) => {
  const m = await machine(t); await open(m, "term-ffff");
  await m.post("/term/input", { id: "term-ffff", data: "(setsid sleep 300 & echo $! > a.pid); sleep 301 & echo $! > b.pid\r" });
  const pid = (f) => { try { return Number(readFileSync(join(m.root, "chat-one", f), "utf8")); } catch { return 0; } };
  await until(() => pid("a.pid") && pid("b.pid")); const alive = (p) => existsSync("/proc/" + p) && !/^\d+ \(.*\) Z/.test(readFileSync("/proc/" + p + "/stat", "utf8"));
  const a = pid("a.pid"), b = pid("b.pid"); assert.ok(alive(a) && alive(b));
  await m.post("/term/close", { id: "term-ffff" });
  await until(() => !alive(a) && !alive(b)); assert.deepEqual((await m.get("/term?project=chat-one")).terms, []);
});

test("an open terminal keeps the computer awake, but not for ever", async () => {
  const terms = new Map(), stopped = []; const child = null;
  const T = makeTerms({ terms, start: async () => ({ why: "x" }), stop: (x) => { stopped.push(x.id); x.end = { code: 0 }; x.endedAt = Date.now(); }, sweepMs: 1e9 });
  const x = (id, busy) => terms.set(id, { id, me: T.me, project: "c", n: 1, buf: "", off: 0, idle: 0, busy, child, end: null });
  x("quiet", false); x("server", true);
  const b = busyState(new Map(), Date.now(), new Map(), terms); assert.equal(b.busy, true); assert.equal(holdDecision(b).hold, true);
  T.sweep(TERM_IDLE_MS - 1); assert.deepEqual(stopped, []); T.sweep(2); assert.deepEqual(stopped, ["quiet"]);
  T.sweep(TERM_LONG_MS); assert.deepEqual(stopped, ["quiet", "server"]);
  assert.equal(busyState(new Map(), Date.now(), new Map(), terms).busy, false); T.end();
});

test("a sleeping computer is woken only by opening a terminal", () => {
  for (const [m, p] of [["GET", "/term"], ["GET", "/term/stream"], ["POST", "/term/input"], ["POST", "/term/resize"], ["POST", "/term/close"], ["GET", "/preview"], ["POST", "/preview"]]) assert.equal(quietOf(m, "/c/chat-one" + p)(new URL("http://x/")).asleep, true, p);
  assert.equal(quietOf("POST", "/c/chat-one/term/open"), null);
});

test("much printed at once: the newest is kept, and the page is told to draw it afresh", async (t) => {
  const m = await machine(t); await open(m, "term-gggg");
  await m.post("/term/input", { id: "term-gggg", data: "seq 1 200000; echo the-end\r" });
  const r = await until(async () => { const x = await m.read("", 600); /* (not the typed line itself, which says the-end too) */ return /200000\r\nthe-end\r\n/.test(x.text["term-gggg"] || "") && x; }, 20000);
  assert.match(r.text["term-gggg"], /199999\r\n200000\r\nthe-end/);
  const kept = await m.read("term-gggg.5"); assert.ok(kept.text["term-gggg"].length <= 400_000); assert.equal(kept.all.find((e) => e.id).fresh, true);
});
