// THE AUDIT'S DATA-LOSS FIXES (owner, 2026-12-13).
//   1. A failed storage read was taken for "empty" and the next write replaced what was stored: a local chat's steps (saved
//      every 3 seconds during a turn), the list of desktop sign-ins, the day's count of AI calls. Now src/coder-store.mjs:
//      getJson throws unless the file is truly not there, and updateJson writes only if the file is still as it was read.
//      And the 3-second save no longer undoes a rename, a mode, an archive or a goal set meanwhile.
//   2. A message sent in one chat went to whichever chat was on screen when the runner was ready.
//   3. A turn's last save that failed was never tried again and nothing said so.
//   4. One call that threw ended the whole local runner.
// No model call: storage, the runner and Coder's server are faked here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
import * as S from "../src/coder-store.mjs";
import * as L from "../src/coder-local.mjs";
import * as R from "../src/coder-routes.mjs";
import * as RUN from "../container/coder-local.mjs";
import { site, CHATS } from "./audit-lost-harness.mjs";

const require = createRequire(import.meta.url);
const uid = "user-1234567890abcdef";
const INSTALL = "0123456789abcdef0123456789abcdef", INSTALL2 = "fedcba9876543210fedcba9876543210";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * A bucket as R2 behaves: each write gives the file a new version (etag), and a write `onlyIf` the version read (the Headers
 * form the Worker sends: If-Match, or If-None-Match: * for "not there yet") is refused with null when it no longer holds.
 * `failGet`: that many reads throw, as R2 does now and then. `beforePut(k)`: runs before a write lands (another writer).
 */
function mkBucket() {
  const m = new Map();
  let n = 0;
  const b = {
    m, failGet: 0, failKey: null, beforePut: null, puts: [], conditional: 0,
    async get(k) {
      if (b.failGet > 0 && (!b.failKey || b.failKey.test(k))) { b.failGet--; throw new Error("R2: internal error (10001)"); }
      const x = m.get(k);
      return x ? { text: async () => x.v, etag: x.etag, httpEtag: '"' + x.etag + '"' } : null;
    },
    async put(k, v, o = {}) {
      // (Used up by the write it was waiting for; a hook that answers false waits for a later one.)
      if (b.beforePut) { const f = b.beforePut; b.beforePut = null; if ((await f(k)) === false) b.beforePut = b.beforePut || f; }
      const cur = m.get(k);
      if (o.onlyIf) {
        b.conditional++;
        assert.ok(o.onlyIf instanceof Headers, "the Headers form");
        const match = o.onlyIf.get("if-match");
        if (match !== null && !(cur && '"' + cur.etag + '"' === match)) return null;
        if (o.onlyIf.get("if-none-match") === "*" && cur) return null;
      }
      const etag = "e" + ++n;
      m.set(k, { v: String(v), etag }); b.puts.push(k);
      return { key: k, etag };
    },
    async delete(k) { m.delete(k); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
    read: (k) => (m.has(k) ? JSON.parse(m.get(k).v) : undefined),
  };
  return b;
}
const mkEnv = (bucket, more = {}) => ({ CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "xai-key", CODER_BUCKET: bucket, GITHUB_APP_CLIENT_ID: "x", GITHUB_APP_CLIENT_SECRET: "y", GITHUB_APP_SLUG: "z", ...more });
const me = { id: uid, email: "me@x.y" };
const deps = () => ({ authUser: async () => me, coderAllowed: R.coderAllowed });
const k = (id, f) => "coder/" + uid + "/" + id + "/" + f;
const step = (i) => ({ type: "text", text: "step " + i, at: 1000 + i });
const go = (env, path, init = {}) => R.handleCoder(new Request("https://gofarther.dev/api/coder/" + path, { ...init, headers: { "content-type": "application/json" } }), env, {}, { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => me });
const post = (env, path, body) => go(env, path, { method: "POST", body: JSON.stringify(body) });
async function localChat(bucket, id = "local-abc1") {
  await bucket.put(k(id, "meta.json"), JSON.stringify(L.localChatMeta(id, { folder: "/Users/ana/shop", computer: "Ana's MacBook", computerId: INSTALL })));
  return id;
}

// ── 1. The storage helpers ─────────────────────────────────────────────────────────────────────────────────────────────

test("DL1 getJson: the fallback only for a file that is not there; a read that fails, or a file that is not JSON, throws", async () => {
  const b = mkBucket();
  assert.equal(await S.getJson(b, "nope.json"), null);
  assert.deepEqual(await S.getJson(b, "nope.json", []), []);
  await S.putJson(b, "a.json", { n: 1 });
  assert.deepEqual(await S.getJson(b, "a.json", null), { n: 1 });
  b.failGet = 1;
  await assert.rejects(S.getJson(b, "a.json", []), (e) => e instanceof S.StoreError && e.code === "read");
  // (The body could not be read: the same.)
  const half = { async get() { return { text: async () => { throw new Error("stream cut"); }, etag: "e" }; } };
  await assert.rejects(S.getJson(half, "a.json", []), (e) => e instanceof S.StoreError && e.code === "read");
  await b.put("bad.json", "{not json");
  await assert.rejects(S.getJson(b, "bad.json", []), (e) => e instanceof S.StoreError && e.code === "bad");
});

test("DL2 updateJson: two writers at once both keep their change (the second is read and changed again); undefined leaves the file alone", async () => {
  const b = mkBucket();
  await S.putJson(b, "list.json", ["a"]);
  // (Another writer lands between this one's read and its write.)
  b.beforePut = async () => { await S.updateJson(b, "list.json", (v) => [...v, "other"]); };
  let runs = 0;
  const r = await S.updateJson(b, "list.json", (v) => { runs++; return [...v, "mine"]; }, { pause: 0 });
  assert.deepEqual(b.read("list.json"), ["a", "other", "mine"], "neither change is lost");
  assert.equal(runs, 2, "changed again from the newer file");
  assert.deepEqual(r, { value: ["a", "other", "mine"], wrote: true });
  // (A file that is not there yet: made only if still not there.)
  b.beforePut = async () => { await S.putJson(b, "new.json", { n: 5 }); };
  await S.updateJson(b, "new.json", (v) => ({ n: (v ? v.n : 0) + 1 }), { pause: 0 });
  assert.deepEqual(b.read("new.json"), { n: 6 });
  // (Nothing to change: no write.)
  const before = b.puts.length;
  assert.deepEqual(await S.updateJson(b, "list.json", () => undefined), { value: ["a", "other", "mine"], wrote: false });
  assert.equal(b.puts.length, before);
});

test("DL3 updateJson: a read that fails writes nothing; a file that keeps changing ends as 'busy'; a bucket that refuses the condition itself still gets the write", async () => {
  const b = mkBucket();
  await S.putJson(b, "x.json", [1, 2, 3]);
  b.failGet = 1;
  const puts = b.puts.length;
  await assert.rejects(S.updateJson(b, "x.json", (v) => [...(v || []), 4]), (e) => e instanceof S.StoreError && e.code === "read");
  assert.equal(b.puts.length, puts, "no write after a failed read");
  assert.deepEqual(b.read("x.json"), [1, 2, 3]);
  // (Always beaten to it.)
  const busy = mkBucket();
  await S.putJson(busy, "x.json", 0);
  const real = busy.put;
  busy.put = async (key, v, o = {}) => (o.onlyIf ? null : real(key, v, o));
  await assert.rejects(S.updateJson(busy, "x.json", (v) => v + 1, { tries: 3, pause: 0 }), (e) => e instanceof S.StoreError && e.code === "busy");
  // (A bucket with no conditional writes: the read was good, so the write goes through plainly.)
  const plain = mkBucket();
  await S.putJson(plain, "x.json", [1]);
  const put2 = plain.put;
  plain.put = async (key, v, o = {}) => { if (o.onlyIf) throw new Error("unsupported"); return put2(key, v, o); };
  await S.updateJson(plain, "x.json", (v) => [...v, 2]);
  assert.deepEqual(plain.read("x.json"), [1, 2]);
});

// ── 1. A local chat's steps ────────────────────────────────────────────────────────────────────────────────────────────

test("DL4 a read that fails during a save does NOT write over the stored steps: the 3-second save and the turn's last save are refused (503), and the same save goes through after", async () => {
  const bucket = mkBucket(), env = mkEnv(bucket), id = await localChat(bucket);
  const old = Array.from({ length: 50 }, (_, i) => step(i));
  await bucket.put(k(id, "events.json"), JSON.stringify(old));
  for (const body of [{ partial: true, events: [step(100)] }, { events: [step(100)], messages: [{ role: "user", content: "hi" }] }]) {
    bucket.failGet = 1; bucket.failKey = /events\.json$/;
    const r = await post(env, "projects/" + id + "/local-save", body);
    assert.equal(r.status, 503, "the save fails, so the page sends it again");
    const j = await r.json();
    assert.equal(j.error, S.STORE_TROUBLE);
    assert.doesNotMatch(j.error, /Claude|Anthropic/);
    assert.deepEqual(bucket.read(k(id, "events.json")), old, "all 50 stored steps are still there");
    assert.equal(bucket.read(k(id, "messages.json")), undefined, "and nothing else of the save was written");
    assert.equal(bucket.read(k(id, "meta.json")).turn, 0);
  }
  // (Before the fix: [step(100)] alone was written here.)
  const ok = await post(env, "projects/" + id + "/local-save", { partial: true, events: [step(100)] });
  assert.equal(ok.status, 200);
  assert.deepEqual(bucket.read(k(id, "events.json")), [...old, step(100)]);
  // (saveLocalTurn itself: it throws, it never writes.)
  bucket.failGet = 1;
  await assert.rejects(L.saveLocalTurn(bucket, uid, bucket.read(k(id, "meta.json")), { partial: true, events: [step(101)] }), (e) => e instanceof S.StoreError);
  assert.equal(bucket.read(k(id, "events.json")).length, 51);
});

test("DL5 two saves of one chat at the same moment both keep their steps", async () => {
  const bucket = mkBucket(), id = await localChat(bucket);
  const meta = bucket.read(k(id, "meta.json"));
  await bucket.put(k(id, "events.json"), JSON.stringify([step(1)]));
  bucket.beforePut = async () => { await L.saveLocalTurn(bucket, uid, meta, { partial: true, events: [step(2)] }); };
  await L.saveLocalTurn(bucket, uid, meta, { partial: true, events: [step(3)] });
  assert.deepEqual(bucket.read(k(id, "events.json")).map((e) => e.text), ["step 1", "step 2", "step 3"]);
});

test("DL6 the 3-second save keeps a rename, a mode, an archive and a goal made while it ran; it changes only the fields a save owns", async () => {
  const bucket = mkBucket(), env = mkEnv(bucket), id = await localChat(bucket);
  // (The save has read the chat's record; before it writes it back, the owner renames, archives and sets a mode and a goal.)
  const change = async (key) => {
    if (!/events\.json$/.test(key)) return false;
    const m = bucket.read(k(id, "meta.json"));
    await bucket.put(k(id, "meta.json"), JSON.stringify({ ...m, title: "Renamed by hand", titleCustom: true, mode: "plan", modeAt: 5, archived: true, goal: { condition: "all tests pass", at: 1 }, autoCompactWindow: 3 }));
  };
  bucket.beforePut = change;
  const r = await post(env, "projects/" + id + "/local-save", { partial: true, events: [step(1)], title: "first words of the message" });
  assert.equal(r.status, 200);
  const want = { title: "Renamed by hand", titleCustom: true, mode: "plan", archived: true, autoCompactWindow: 3 };
  const got = bucket.read(k(id, "meta.json"));
  for (const f of Object.keys(want)) assert.deepEqual(got[f], want[f], f + " is kept");
  assert.equal(got.goal.condition, "all tests pass");
  assert.deepEqual((await r.json()).project.title, "Renamed by hand", "and the page is given the record as it is now");
  // (The turn's last save: the same, and its own fields are set.)
  await bucket.put(k(id, "meta.json"), JSON.stringify({ ...got, archived: false, mode: "default" }));
  bucket.beforePut = async (key) => { if (!/events\.json$/.test(key)) return false; await bucket.put(k(id, "meta.json"), JSON.stringify({ ...bucket.read(k(id, "meta.json")), title: "Renamed again", archived: true, mode: "plan" })); };
  const end = await post(env, "projects/" + id + "/local-save", { events: [step(2)], messages: [{ role: "user", content: "x" }], turnAt: 777, cwd: "/Users/ana/shop/sub" });
  const after = bucket.read(k(id, "meta.json"));
  assert.equal(end.status, 200);
  assert.equal(after.title, "Renamed again"); assert.equal(after.archived, true); assert.equal(after.mode, "plan");
  assert.equal(after.turn, 1); assert.equal(after.localTurnAt, 777); assert.equal(after.cwd, "/Users/ana/shop/sub"); assert.equal(after.status, "idle");
  // (A record changed between the save's own read and write of it: the write is made again on the newer one.)
  bucket.beforePut = async (key) => { if (!/meta\.json$/.test(key)) return false; await bucket.put(k(id, "meta.json"), JSON.stringify({ ...bucket.read(k(id, "meta.json")), title: "Third name" })); };
  await post(env, "projects/" + id + "/local-save", { partial: true, events: [step(3)] });
  assert.equal(bucket.read(k(id, "meta.json")).title, "Third name");
});

test("DL7 a save sent again (`again`, the same `saveId`) is not saved twice: not its steps, not its turn; a later save that carries it in front adds only its own", async () => {
  const bucket = mkBucket(), env = mkEnv(bucket), id = await localChat(bucket);
  const body = { events: [step(1), step(2)], messages: [{ role: "user", content: "x" }], saveId: "abc-12345678" };
  assert.equal((await post(env, "projects/" + id + "/local-save", body)).status, 200);
  // (Its answer never reached the page, which sends it again.)
  assert.equal((await post(env, "projects/" + id + "/local-save", { ...body, again: true })).status, 200);
  assert.deepEqual(bucket.read(k(id, "events.json")).map((e) => e.text), ["step 1", "step 2"]);
  assert.equal(bucket.read(k(id, "meta.json")).turn, 1);
  // (The next turn's save, with the unanswered one's steps in front.)
  await post(env, "projects/" + id + "/local-save", { events: [step(1), step(2), step(3)], again: true, saveId: "def-12345678" });
  assert.deepEqual(bucket.read(k(id, "events.json")).map((e) => e.text), ["step 1", "step 2", "step 3"]);
  assert.equal(bucket.read(k(id, "meta.json")).turn, 2);
  // (Without `again`, equal steps are a new turn's: kept.)
  await post(env, "projects/" + id + "/local-save", { events: [step(3)] });
  assert.equal(bucket.read(k(id, "events.json")).length, 4);
});

// ── 1. Desktop sign-ins and the day's count ────────────────────────────────────────────────────────────────────────────

const register = (env, install, computer) => L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install, computer }) }), env, deps());

test("DL8 a desktop sign-in whose read fails is refused and the other computers' sign-ins stay; two computers signing in at once both stay", async () => {
  const bucket = mkBucket(), env = mkEnv(bucket);
  const cred1 = (await (await register(env, INSTALL, "Laptop")).json()).credential;
  bucket.failGet = 1;
  const r = await register(env, INSTALL2, "Desktop");
  assert.equal(r.status, 503);
  assert.equal((await r.json()).error.message, S.STORE_TROUBLE);
  assert.ok(await L.desktopOk(env, bucket, uid, cred1), "the first computer still works (before: its sign-in was dropped)");
  // (At the same moment.)
  bucket.beforePut = async () => { await register(env, INSTALL2, "Desktop"); };
  await register(env, "a".repeat(32), "Third");
  assert.deepEqual(bucket.read("coder/" + uid + "/desktop-installs.json").map((x) => x.computer).sort(), ["Desktop", "Laptop", "Third"]);
});

const modelReq = (cred, chat) => new Request("https://gofarther.dev/api/coder/model", { method: "POST", headers: { authorization: "Bearer t", [L.DESKTOP_HEADER]: cred, "x-coder-local-chat": chat, "content-type": "application/json" }, body: JSON.stringify({ model: "grok-4.7", input: [] }) });

test("DL9 the day's AI calls: a count that cannot be read refuses the call (never starts again from zero); calls at the same moment are each counted; a failed read is not 'not the desktop app'", async () => {
  const bucket = mkBucket(), env = mkEnv(bucket, { CODER_LOCAL_CALLS_DAY: "3" });
  const cred = (await (await register(env, INSTALL, "Laptop")).json()).credential, chat = await localChat(bucket);
  let sent = 0;
  const fetchFn = async () => { sent++; return new Response("{}", { status: 200, headers: { "content-type": "application/json" } }); };
  const call = () => L.handleLocalModel(modelReq(cred, chat), env, deps(), { fetchFn, now: Date.UTC(2026, 11, 13) });
  const key = "coder/" + uid + "/local-calls/2026-12-13.json";
  assert.equal((await call()).status, 200);
  assert.equal((await call()).status, 200);
  assert.deepEqual(bucket.read(key), { n: 2 });
  // (The count's read fails: refused with "try again", nothing sent to the AI, the count unchanged.)
  bucket.failGet = 1; bucket.failKey = /local-calls/;
  const down = await call();
  assert.equal(down.status, 503);
  assert.equal((await down.json()).error.message, S.STORE_TROUBLE);
  assert.equal(sent, 2);
  assert.deepEqual(bucket.read(key), { n: 2 }, "before: it went back to 1");
  // (The sign-in list's read fails: 503 as well, not 403 "local chats run only in the desktop app".)
  bucket.failGet = 1; bucket.failKey = /desktop-installs/;
  assert.equal((await call()).status, 503);
  bucket.failKey = null;
  assert.equal((await call()).status, 200);
  assert.equal((await call()).status, 429, "the limit holds");
  // (Two calls at the same moment are two counts.)
  const b2 = mkBucket(), env2 = mkEnv(b2);
  const cred2 = (await (await register(env2, INSTALL, "Laptop")).json()).credential, chat2 = await localChat(b2);
  const call2 = () => L.handleLocalModel(modelReq(cred2, chat2), env2, deps(), { fetchFn, now: Date.UTC(2026, 11, 13) });
  b2.beforePut = async (kk) => { if (!/local-calls/.test(kk)) return false; await call2(); };
  await call2();
  assert.deepEqual(b2.read(key), { n: 2 });
});

test("DL10 the page and the Worker: the local paths no longer use a read helper that hides errors", () => {
  const src = readFileSync(new URL("../src/coder-local.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(src, /const getJson = /, "coder-local.mjs has no getJson of its own");
  assert.match(src, /import \{ getJson, putJson, updateJson, StoreError, STORE_TROUBLE \} from "\.\/coder-store\.mjs";/);
  const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  assert.match(routes, /updateJson\(bucket, keyOf\(uid, id, "meta\.json"\), \(cur\) => \(cur && typeof cur === "object" && cur\.where === "local" \? localTurnMeta\(cur, b, now\) : undefined\)\)/);
});

// ── 4. The local runner ────────────────────────────────────────────────────────────────────────────────────────────────

test("DL11 a runner call that throws is answered 500 and the runner goes on; a promise nobody caught and a network error do not end it", async () => {
  const sent = [];
  await RUN.answerCall({ call: async () => { throw new Error("createPr blew up"); } }, { id: 7, method: "POST", path: "/pr", body: {} }, (x) => sent.push(x));
  assert.deepEqual(sent, [{ type: "reply", id: 7, status: 500, body: { error: "createPr blew up" } }]);
  await RUN.answerCall({ call: async () => ({ status: 200, body: { ok: true } }) }, { id: 8, method: "GET", path: "/state" }, (x) => sent.push(x));
  assert.deepEqual(sent[1], { type: "reply", id: 8, status: 200, body: { ok: true } });
  await RUN.answerCall(null, { id: 9 }, (x) => sent.push(x));
  assert.equal(sent[2].status, 503);
  // (The app's channel is gone: no throw from here either.)
  await RUN.answerCall({ call: async () => ({ status: 200, body: {} }) }, { id: 10 }, () => { throw new Error("channel closed"); });
  const proc = new EventEmitter(), lines = []; let exit = null;
  proc.exit = (c) => { exit = c; };
  RUN.keepRunning(proc, (x) => lines.push(String(x)));
  proc.emit("unhandledRejection", new Error("late failure"));
  proc.emit("uncaughtException", Object.assign(new Error("reset"), { code: "ECONNRESET" }));
  assert.equal(exit, null, "kept running");
  assert.equal(lines.length, 2);
  proc.emit("uncaughtException", new Error("a real bug"));
  assert.equal(exit, 1, "any other uncaught error still ends it, with its reason printed");
  const src = readFileSync(new URL("../container/coder-local.mjs", import.meta.url), "utf8");
  assert.match(src, /if \(m\.type === "call"\) await answerCall\(runner, m, \(x\) => process\.send\(x\)\);/);
  assert.match(src, /\n  keepRunning\(\);/);
});

// ── 2 and 3. The page ──────────────────────────────────────────────────────────────────────────────────────────────────

const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
test("DL12 the page's code: localCall takes the chat; a send and a stop name their own chat; the last save goes through localSave", () => {
  assert.match(JS, /async function localCall\(method, path, body, id\) \{\n    const chat = typeof id === 'string' && id \? id : S\.project\.id, a = await authPair\(\);/);
  assert.match(JS, /let r = await \(me\.asked = localCall\('POST', '\/turn', body, p\.id\)\);/);
  // (Since 2026-12-19 the stop says who made it, for the turn's Interrupt hooks: STOP_HERE unless the caller says otherwise.)
  assert.match(JS, /await ltInTime\(localCall\('POST', '\/stop', how && typeof how === 'object' \? how : STOP_HERE, p\.id\), LSTOP_KEEP_MS\);/);
  assert.match(JS, /messages: part \|\| convo0, cpUsers/);
  assert.match(JS, /const r = await localSave\(run\.id, \{ events: localEvsKept\(evs\)/);
  for (const t of ["The last answer in this chat is not saved yet. It could be missing if you reload or close the app now.", "Save now", "Saving the last answer…"]) { assert.ok(JS.includes(t), t); assert.doesNotMatch(t, /Claude|Anthropic/); }
});

let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const [A, B] = CHATS;
const SHOTS = process.env.DATA_LOSS_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const send = async (H, t) => { await H.p.fill("#cdIn", t); await H.p.press("#cdIn", "Enter"); };
const until = async (fn, ms = 15000) => { for (let i = 0; i < ms / 25; i++) { if (await fn()) return true; await wait(25); } return false; };
const drawn = (H) => H.p.evaluate(() => document.querySelector("#cdLog").textContent.replace(/\s+/g, " "));
const run = (name, fn, o = {}) => test(name, skip, async () => { const H = await site(chromium, o); try { await fn(H); } finally { await H.browser.close(); } });

run("DL13 switching chats while a message is being sent: it goes to the chat it was typed in, with that chat's conversation; the other chat gets nothing and keeps its steps; the message shows in the first chat after", async (H) => {
  H.knobs.messages[A] = [{ role: "user", content: "conversation of A" }];
  H.knobs.messages[B] = [{ role: "user", content: "conversation of B" }];
  await H.open(B); await H.open(A);
  // (Coder's server takes 1.5 seconds to answer the chat's setup, before the turn is handed to the runner, as the waits of a
  // new chat's first message do; the person opens the other chat meanwhile.)
  H.knobs.setupDelay = 1500;
  await send(H, "Message for chat A only");
  await wait(300);
  await H.open(B);
  assert.ok(await until(() => H.R[A].turns.length === 1), "the turn reached chat A's runner");
  await wait(400);
  assert.equal(H.R[B].turns.length, 0, "chat B's runner was sent nothing (before: the message ran there)");
  assert.equal(H.R[A].turns[0].text, "Message for chat A only");
  assert.deepEqual(H.R[A].turns[0].messages, [{ role: "user", content: "conversation of A" }], "with chat A's own conversation (before: chat B's)");
  assert.equal(H.R[A].turns[0].project, A);
  // (Chat B's screen: its own steps, no message of A's, not working, no error.)
  const b = await drawn(H);
  assert.ok(b.includes("Hi from " + B)); assert.equal(b.includes("Message for chat A only"), false);
  assert.equal(await H.p.locator(".cd-errbar").count(), 0);
  assert.equal(await H.p.locator("#cdStop, .cd-stop").count(), 0, "chat B is not shown as working");
  // (Chat A's turn goes on and is saved for chat A, though it is not on screen.)
  H.text(A, 1); H.finish(A, "Answer for A.");
  assert.ok(await until(() => H.saves.some((s) => s.id === A && !s.partial)), "chat A's turn was saved");
  assert.equal(H.saves.some((s) => s.id === B), false, "nothing was saved to chat B");
  const endA = H.saves.find((s) => s.id === A && !s.partial);
  assert.deepEqual(endA.messages.map((m) => m.role), ["user", "assistant"]);
  await H.open(A);
  await H.p.waitForFunction(() => document.querySelector("#cdLog").textContent.includes("Answer for A."), null, { timeout: 15000 });
  const a = await drawn(H);
  assert.equal(a.split("Message for chat A only").length - 1, 1, "the message shows once in chat A");
  assert.deepEqual(H.errors, []);
});

// (2026-12-13, later the same day: a message that could not be handed to Coder is no longer kept in the chat as if it was
// sent, with a red line under it. It goes back to its own chat's box, to send again: test/reliab-1213.test.mjs RA1.)
run("DL14 a send that fails after the chat was left: the other chat's steps and box are untouched, no red line there; the message is back in the first chat's own box with the reason, and nothing is saved as sent", async (H) => {
  await H.open(B); await H.open(A);
  H.knobs.setupDelay = 1200;
  await H.p.evaluate(() => { const c = window.gofartherDesktop.local.call; window.gofartherDesktop.local.call = async (q) => { if (q.path === "/turn") { window.__turnTried = true; return { status: 500, body: { error: "The folder is gone." } }; } return c(q); }; });
  await send(H, "Will fail in A");
  await wait(300);
  await H.open(B);
  assert.ok(await until(() => H.p.evaluate(() => window.__turnTried === true)), "the turn was tried for chat A");
  await wait(500);
  const b = await drawn(H);
  assert.ok(b.includes("Hi from " + B), "chat B still shows its own steps (before: they were cut and replaced)");
  assert.equal(b.includes("Will fail in A"), false);
  assert.equal(await H.p.locator(".cd-errbar").count(), 0, "no red error on chat B");
  assert.equal(await H.p.inputValue("#cdIn"), "", "chat B's box is untouched");
  assert.equal(H.saves.some((x) => x.id === B), false);
  assert.equal(H.saves.some((x) => x.id === A), false, "nothing is saved for chat A as if the message was sent");
  // (Chat A, opened again: its message is in its box, with why it was not sent; not in the chat.)
  await H.open(A);
  assert.equal(await H.p.inputValue("#cdIn"), "Will fail in A");
  assert.equal((await H.p.locator(".cd-errbar").textContent()).trim(), "The folder is gone. Your message is back in the box.");
  assert.equal((await drawn(H)).includes("Will fail in A"), false);
  assert.deepEqual(H.errors, []);
});

run("DL15 Stop pressed, then another chat opened while the stop is on its way: the stop reaches the first chat's runner, and 'Stopped.' is saved there, not shown in the other chat", async (H) => {
  await H.open(B); await H.open(A);
  await send(H, "long job in A");
  assert.ok(await until(() => H.R[A].turns.length === 1));
  H.text(A, 1);
  await H.p.waitForFunction(() => document.querySelector("#cdLog").textContent.includes("Note T-1."), null, { timeout: 15000 });
  H.R[A].delay["/state"] = 900; H.R[A].delay["/stop"] = 600;
  await H.p.click("#cdStop, .cd-stop");
  await wait(200);
  H.R[A].delay = {};
  await H.open(B);
  assert.ok(await until(() => H.R[A].stops === 1), "chat A's runner got the stop");
  assert.equal(H.R[B].stops, 0, "chat B's runner did not");
  assert.ok(await until(() => H.saves.some((s) => s.id === A && !s.partial)));
  assert.ok(H.saved[A].some((e) => e.type === "note" && e.text === "Stopped."), "'Stopped.' is saved with chat A");
  assert.equal((await drawn(H)).includes("Stopped."), false, "and is not written into chat B");
  assert.equal(H.saves.some((s) => s.id === B), false);
  assert.deepEqual(H.errors, []);
});

run("DL16 the turn's last save fails twice, then works: it is sent again by itself, saved once, and nothing is shown twice after a reload", async (H) => {
  await send(H, "save me"); assert.ok(await until(() => H.R[A].turns.length === 1));
  H.text(A, 1);
  H.knobs.saveFail = 2;
  H.finish(A, "The answer.");
  assert.ok(await until(() => H.saves.some((s) => s.id === A && !s.partial), 20000), "the third try saved it");
  assert.equal(H.knobs.saveTries, 3);
  const ends = H.saves.filter((s) => s.id === A && !s.partial);
  assert.equal(ends.length, 1);
  assert.equal(ends[0].again, true, "marked as sent again, so the server never keeps it twice");
  assert.match(ends[0].saveId, /^[\w-]{6,64}$/);
  assert.equal(await H.p.locator(".cd-unsaved").count(), 0, "no notice: it is saved");
  await H.reload(); await H.open(A);
  const text = await drawn(H);
  assert.equal(text.split("The answer.").length - 1, 1);
  assert.equal(text.split("save me").length - 1, 1);
  assert.deepEqual(H.errors, []);
});

run("DL17 the last save keeps failing: a plain notice says the last answer is not saved yet, with Save now; pressing it saves, and the notice goes", async (H) => {
  await send(H, "keep me"); assert.ok(await until(() => H.R[A].turns.length === 1));
  H.text(A, 1);
  H.knobs.saveFail = 99;
  H.finish(A, "An answer worth keeping.");
  await H.p.waitForSelector(".cd-unsaved", { timeout: 30000 });
  const bar = H.p.locator(".cd-unsaved");
  assert.equal((await bar.locator("span").textContent()).trim(), "The last answer in this chat is not saved yet. It could be missing if you reload or close the app now.");
  assert.equal((await bar.locator("button").textContent()).trim(), "Save now");
  assert.doesNotMatch(await bar.textContent(), /Claude|Anthropic/);
  assert.ok((await drawn(H)).includes("An answer worth keeping."), "the answer is still on screen");
  assert.equal(H.saves.filter((s) => s.id === A && !s.partial).length, 0);
  if (SHOTS) await H.p.screenshot({ path: SHOTS + "/unsaved-notice.png" });
  // (The other chat does not show it; it is this chat's.)
  await H.open(B);
  assert.equal(await H.p.locator(".cd-unsaved").count(), 0);
  await H.open(A);
  await H.p.waitForSelector(".cd-unsaved", { timeout: 15000 });
  // (Still failing: Save now tries, the notice stays.)
  await H.p.click("#cdSaveRetry");
  await wait(600);
  assert.equal(await H.p.locator(".cd-unsaved").count(), 1);
  // (Storage is back.)
  H.knobs.saveFail = 0;
  await H.p.click("#cdSaveRetry");
  await H.p.waitForFunction(() => !document.querySelector(".cd-unsaved"), null, { timeout: 15000 });
  const ends = H.saves.filter((s) => s.id === A && !s.partial);
  assert.equal(ends.length, 1, "saved once");
  // (The answer itself may have gone with the steps saved as the turn went, which are sent at once since 2026-12-13: what
  // counts is that the chat keeps it exactly once.)
  assert.equal(H.saved[A].filter((e) => e.type === "done" && e.text === "An answer worth keeping.").length, 1);
  assert.deepEqual(ends[0].messages.map((m) => m.role), ["user", "assistant"], "with the conversation, so Coder remembers it too");
  assert.deepEqual(H.errors, []);
}, { scale: 2 });

run("DL18 a message sent while the last answer is still unsaved: the unsaved turn is saved first, in order, before the new turn's steps", async (H) => {
  await send(H, "first"); assert.ok(await until(() => H.R[A].turns.length === 1));
  H.knobs.saveFail = 99;
  H.finish(A, "Answer one.");
  await H.p.waitForSelector(".cd-unsaved", { timeout: 30000 });
  H.knobs.saveFail = 0;
  await send(H, "second");
  assert.ok(await until(() => H.R[A].turns.length === 2));
  H.finish(A, "Answer two.");
  assert.ok(await until(() => H.saved[A].some((e) => e.text === "Answer two.")));
  const texts = H.saved[A].filter((e) => e.type === "user" || e.type === "done").map((e) => e.text);
  assert.deepEqual(texts, ["first", "Answer one.", "second", "Answer two."]);
  assert.equal(await H.p.locator(".cd-unsaved").count(), 0);
  assert.deepEqual(H.errors, []);
});
