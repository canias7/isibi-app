// TWO SPEED FIXES (2026-12-14, the owner approved both after they were measured in the real desktop app):
//
//  1. THE NEXT-MESSAGE SUGGESTION IN THE BACKGROUND. After every answer the runner asked Grok for the next-message suggestion
//     and the turn stayed busy until it came: 3 to 11.5 s, about 30% of Grok's spend, twice a full cache miss. Claude Code
//     makes it "a short background request" that "reuses the conversation's prompt cache", skips it when the cache is cold,
//     dismisses it when you start typing, and has a switch for it (promptSuggestionEnabled; Coder's Settings > General
//     "Prompt suggestions", suggestOff). Now: the turn ends with the answer, the suggestion comes after it, a new message cuts
//     it off, a cold cache (less than half the last main call's input cached) skips it, and the switch off makes no request.
//  2. THE ACCOUNT'S PLUGINS, CONNECTORS AND SKILLS LOADED ONCE AND KEPT. Before every turn the runner fetched them from
//     Coder's server one after another: 1.2 to 2.6 s a turn. Claude Code loads them at the session's start and again only
//     on a change. Now: the first turn loads them; later turns use the kept copy; the page tells the runners when you change
//     them (/state?reload=1); and after each turn they are fetched again in the background, never before a turn.
//
// Held here with the real local runner (the desktop app's runner code, desktop/local.js) and a scripted model: no paid call.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import * as L from "../src/coder-local.mjs";
import * as R from "../src/coder-routes.mjs";
import * as A from "../container/coder-agent.mjs";
import * as SV from "../container/server.mjs";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
// Playwright finds its browser under the real home's cache; keep that before HOME moves (CI, 2026-12-14).
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && process.env.HOME && existsSync(join(process.env.HOME, ".cache", "ms-playwright"))) process.env.PLAYWRIGHT_BROWSERS_PATH = join(process.env.HOME, ".cache", "ms-playwright");
process.env.HOME = mkdtempSync(join(tmpdir(), "speed1214-"));
const src = (f) => readFileSync(join(here, "..", f), "utf8");

test("SP1 the cold-cache rule: less than half of the last main call's input from the cache skips the suggestion; unknown is not cold", () => {
  assert.equal(A.SUGGEST_CACHE_MIN, 0.5);
  assert.equal(A.suggestCacheCold({ in: 10000, cached: 0 }), true, "a full miss");
  assert.equal(A.suggestCacheCold({ in: 10000, cached: 4999 }), true);
  assert.equal(A.suggestCacheCold({ in: 10000, cached: 5000 }), false);
  assert.equal(A.suggestCacheCold({ in: 10000, cached: 9800 }), false, "warm");
  assert.equal(A.suggestCacheCold({ in: 10000 }), false, "the usage does not say: not taken as cold");
  assert.equal(A.suggestCacheCold(null), false);
  assert.equal(A.suggestCacheCold({ in: 0, cached: 0 }), false);
});

test("SP2 runCoder with suggestLater: the turn ends without waiting; the request is handed over; a cold cache hands none; no deps keeps the old way", async () => {
  const run = async ({ cached, later = true }) => {
    const sent = [], handed = [], events = [];
    let release; const held = new Promise((ok) => { release = ok; });
    const deps = {
      emit: (e) => events.push(e),
      send: async (req) => {
        sent.push(req);
        if (req.messages.some((m) => m && m.content === A.SUGGEST_ASK)) { await held; return { message: { role: "assistant", content: "run the tests" }, usage: { in: 100, out: 3, cached: 90 } }; }
        return { message: { role: "assistant", content: "Fixed it." }, usage: { in: 1000, out: 5, cached } };
      },
      ...(later ? { suggestLater: (make) => handed.push(make) } : {}),
    };
    const p = A.runCoder(deps, { text: "fix it", suggest: true, mode: "auto" });
    if (!later) setTimeout(release, 50);
    const r = await p;
    return { r, sent, handed, events, release };
  };
  const warm = await run({ cached: 900 });
  assert.equal(warm.r.status, "done");
  assert.equal(warm.sent.length, 1, "only the main call before the turn ends");
  assert.equal(warm.handed.length, 1, "the suggestion is handed over, not awaited");
  assert.ok(!warm.events.some((e) => e.type === "suggest"));
  const ac = new AbortController();
  const got = warm.handed[0](ac.signal);
  warm.release();
  assert.equal(await got, "run the tests");
  assert.equal(warm.sent[1].signal, ac.signal, "the runner's signal goes with the request, so a new turn can cut it off");
  assert.equal(warm.sent[1].tool_choice, "none");
  const cold = await run({ cached: 100 });
  assert.equal(cold.handed.length, 0, "a cold cache: no suggestion asked for");
  assert.equal(cold.sent.length, 1);
  const old = await run({ cached: 900, later: false });
  assert.equal(old.sent.length, 2, "without suggestLater (the paused cloud machine): asked for in the turn, as before");
  assert.equal(old.events.filter((e) => e.type === "suggest").length, 1);
});

test("SP3 suggestDrop aborts a finished turn's suggestion; the source keeps the order: dropped before a new turn, flagged in /state and the result", () => {
  const ac = new AbortController(), t = { suggesting: { ac } };
  SV.suggestDrop(t);
  assert.equal(ac.signal.aborted, true);
  assert.equal(t.suggesting, null);
  SV.suggestDrop(null); SV.suggestDrop({});
  const s = src("container/server.mjs");
  assert.match(s, /return start && cur\.start === start \? \[200, \{ ok: true, again: true \}\] : \[409, \{ error: "busy" \}\];\n    \/\/ \(The last turn's suggestion still on its way: dropped[^\n]*\n    suggestDrop\(cur\);/);
  assert.match(s, /next: t\.events\.length, \.\.\.\(t\.suggesting \? \{ suggesting: true \} : \{\}\),/);
  assert.match(s, /if \(t\.suggesting && t\.result\) t\.result\.suggesting = true;/);
});

// ── The real runners ──────────────────────────────────────────────────────────────────────────────────────────────────
const uid = "user-1234567890abcdef";
const CID = "0123456789abcdef0123456789abcdef";
const mkBucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } }; };
const me = { id: uid, email: "me@x.y" };
const SUG = "most likely send you next";
const say = (text, cached) => ({ output: [{ type: "message", content: [{ type: "output_text", text }] }], usage: { input_tokens: 10000, output_tokens: 5, input_tokens_details: { cached_tokens: cached } } });

async function harness() {
  const bucket = mkBucket(), env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "xai-test-key-000", CODER_BUCKET: bucket };
  const deps = () => ({ authUser: async () => me, coderAllowed: R.coderAllowed });
  await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: CID, computer: "Test" }) }), env, deps());
  // What the test sees: every model request (main or suggestion, with its time) and every fetch of the account's part.
  const H = { log: [], cachedFor: () => 9000, sugHold: null, sugAborted: 0, mcpDelay: 0 };
  const srv = http.createServer(async (req, res) => {
    let body = ""; for await (const c of req) body += c;
    if (req.url === "/api/coder/mcp") {
      let j = {}; try { j = JSON.parse(body); } catch { j = {}; }
      const kind = j.skills ? "skills" : j.plugins ? "plugins" : j.list ? "connectors" : "other";
      H.log.push({ k: "mcp:" + kind, at: Date.now() });
      if (H.mcpDelay) await new Promise((r) => setTimeout(r, H.mcpDelay));
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify(kind === "skills" ? { skills: [] } : kind === "plugins" ? { hooks: [], agents: [], files: [] } : { connectors: [] }));
    }
    const sug = body.includes(SUG);
    const text = (/zqturn([a-z0-9]+)/.exec(body) || [])[1] || "";
    if (req.url !== L.DESKTOP_PATH) H.log.push({ k: sug ? "suggest" : "main", text, at: Date.now() });
    let closed = false;
    res.on("close", () => { if (!res.writableEnded) { closed = true; if (sug) H.sugAborted++; } });
    if (sug && H.sugHold) await H.sugHold;
    if (closed) return;
    const r = req.url === L.DESKTOP_PATH
      ? await L.handleDesktopRegister(new Request("http://x" + req.url, { method: "POST", headers: req.headers, body }), env, deps())
      : await L.handleLocalModel(new Request("http://x" + req.url, { method: "POST", headers: req.headers, body }), env, deps(), { fetchFn: async () => new Response(JSON.stringify(sug ? say("run the tests", 9000) : say("Done.", H.cachedFor(text))), { status: 200, headers: { "content-type": "application/json" } }) });
    if (closed) return;
    res.writeHead(r.status, { "content-type": "application/json" }); res.end(await r.text());
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const serverUrl = "http://127.0.0.1:" + srv.address().port;
  const { makeLocal } = require("../desktop/local.js");
  const { makeFolders } = require("../desktop/folders.js");
  const d = mkdtempSync(join(tmpdir(), "coder-sp-")), h = mkdtempSync(join(tmpdir(), "coder-sph-"));
  const fa = join(h, "2026-12-14-spda");
  mkdirSync(fa);
  const folders = makeFolders({ file: join(d, "f.json"), home: h });
  folders.add(fa); folders.trust(fa);
  writeFileSync(join(d, "i.json"), JSON.stringify({ id: CID }));
  const local = makeLocal({ server: serverUrl, script: join(here, "..", "container", "coder-local.mjs"), execPath: process.execPath, folders, installFile: join(d, "i.json"), computer: "Test", onWake: () => {}, env: { ...process.env, CODER_LOCAL_TEST: "1", CODER_ENABLE_PROMPT_SUGGESTION: "true" } });
  const CA = "local-spchata";
  await bucket.put("coder/" + uid + "/" + CA + "/meta.json", JSON.stringify(L.localChatMeta(CA, { folder: fa, computer: "Test", computerId: CID })));
  const stateOf = async (since = 0, more = "") => (await local.call({ chat: CA, method: "GET", path: "/state?project=" + CA + "&since=" + since + more })).body || {};
  const until = async (fn, ms, every = 50) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, every)); } return v; };
  const turn = async (word, extra = {}) => (await local.call({ chat: CA, method: "POST", path: "/turn", body: { project: CA, messages: [], mode: "auto", rules: { allow: [] }, text: "zqturn" + word, ...extra } })).status;
  const ended = async () => until(async () => { const s = await stateOf(); return s.result && s; }, 30_000);
  const count = (k) => H.log.filter((x) => x.k === k).length;
  // (The account's part fetched again after a turn: all three, and nothing more on its way.)
  const settled = async (base) => until(async () => ["mcp:skills", "mcp:plugins", "mcp:connectors"].every((k) => count(k) > (base[k] || 0)) && (await new Promise((r) => setTimeout(r, 200)), true), 10_000);
  const snap = () => Object.fromEntries(["mcp:skills", "mcp:plugins", "mcp:connectors", "main", "suggest"].map((k) => [k, count(k)]));
  assert.equal((await local.signin({ token: "t", proof: "p" })).ok, true);
  assert.equal((await local.start({ chat: CA, folder: fa, token: "t", proof: "p" })).ok, true);
  return { H, local, srv, stateOf, until, turn, ended, count, settled, snap, close: async () => { local.stopAll(); await new Promise((ok) => srv.close(ok)); } };
}

test("SP-E2E the real runner: idle before the suggestion; it comes after; a new message drops it; cold cache skips it; the switch off asks for none; the account's part is kept, reloaded on a change and after each turn", { timeout: 180_000 }, async () => {
  const X = await harness();
  const { H } = X;
  try {
    // ── Turn 1, the runner's first: the account's part is loaded before the model is called (it has no copy yet).
    let release; H.sugHold = new Promise((ok) => { release = ok; });
    assert.equal(await X.turn("one"), 200);
    const s1 = await X.ended();
    const main1 = H.log.find((x) => x.k === "main" && x.text === "one");
    assert.ok(main1, "turn one called the model: " + JSON.stringify({ log: H.log, ev: s1.events, r: s1.result && s1.result.status }).slice(0, 3000));
    for (const k of ["mcp:skills", "mcp:plugins", "mcp:connectors"]) assert.ok(H.log.some((x) => x.k === k && x.at <= main1.at), "first turn: " + k + " loaded before the model call");
    // THE TURN IS OVER WHILE THE SUGGESTION IS STILL ON ITS WAY (the old way: the result came only after it).
    assert.equal(X.count("suggest"), 1, "the suggestion was asked for");
    assert.equal(s1.running, false, "idle: a message can go out now");
    assert.equal(s1.result.status, "done");
    assert.equal(s1.result.suggesting, true, "the result says a suggestion is still coming");
    assert.ok(!(s1.events || []).some((e) => e.type === "suggest"), "not there yet");
    release();
    // ...and comes after, on the ended turn's steps, where the page looks (a look that waits for it).
    const got = await X.until(async () => { const s = await X.stateOf(s1.next, "&wait=3000"); return (s.events || []).find((e) => e.type === "suggest"); }, 10_000);
    assert.equal(got && got.text, "run the tests");
    assert.equal((await X.stateOf()).suggesting, undefined, "nothing more coming");
    // THE BACKGROUND REFRESH AFTER THE TURN: the account's part fetched again, once the turn ended.
    const ok1 = await X.settled({ "mcp:skills": 1, "mcp:plugins": 1, "mcp:connectors": 1 });
    assert.ok(ok1, "after the turn, fetched again in the background: " + JSON.stringify(X.snap()));

    // ── Turn 2: a later turn makes no fetch of the account's part before calling the model, even with Coder's server slow.
    H.sugHold = new Promise((ok) => { release = ok; });
    H.mcpDelay = 1500;
    const before2 = X.snap(), t2 = Date.now();
    assert.equal(await X.turn("two"), 200);
    const s2 = await X.ended();
    const main2 = H.log.find((x) => x.k === "main" && x.text === "two");
    assert.ok(main2, "turn two called the model");
    assert.ok(!H.log.some((x) => x.k.startsWith("mcp:") && x.at >= t2 && x.at <= main2.at), "no Worker fetch between the message and the model call: " + JSON.stringify(H.log.filter((x) => x.at >= t2)));
    assert.ok(main2.at - t2 < 1500, "not held by the slow server (" + (main2.at - t2) + " ms)");
    assert.equal(X.snap().suggest, before2.suggest + 1, "its suggestion asked for");
    assert.equal(s2.result.suggesting, true);
    // A NEW MESSAGE WHILE THAT SUGGESTION RUNS: the turn starts at once (not "busy"), and the suggestion is cut off.
    H.cachedFor = (w) => (w === "three" ? 0 : 9000);
    const sug2 = X.count("suggest");
    assert.equal(await X.turn("three"), 200, "a message goes out while the suggestion is still coming");
    assert.ok(await X.until(async () => H.sugAborted >= 1, 5000), "the suggestion's request was cut off");
    release();
    const s3 = await X.ended();
    await new Promise((r) => setTimeout(r, 600));
    const after3 = await X.stateOf();
    assert.ok(!(after3.events || []).some((e) => e.type === "suggest"), "the dropped suggestion never shows in the new turn");
    // THE COLD CACHE: turn three's main call had nothing cached, so no suggestion was asked for.
    assert.equal(X.count("suggest"), sug2, "cold cache: no suggestion request");
    assert.equal(s3.result.suggesting, undefined);
    H.mcpDelay = 0;
    await X.settled(X.snap());

    // ── THE SWITCH OFF (Settings > General, "Prompt suggestions"): no suggestion request at all.
    H.cachedFor = () => 9000;
    const sug3 = X.count("suggest");
    assert.equal(await X.turn("four", { account: { prefs: { suggestOff: true } } }), 200);
    const s4 = await X.ended();
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(X.count("suggest"), sug3, "switched off: no request");
    assert.equal(s4.result.suggesting, undefined);
    await X.settled(X.snap());

    // ── A CHANGE FROM THE PAGE (your plugins, connectors or skills saved): the runner loads them again at once.
    const b5 = X.snap();
    const rl = await X.local.call({ chat: "local-spchata", method: "GET", path: "/state?reload=1&project=local-spchata" });
    assert.equal(rl.status, 200);
    assert.equal(rl.body.reloading, true);
    assert.ok(await X.until(async () => ["mcp:skills", "mcp:plugins", "mcp:connectors"].every((k) => X.count(k) > b5[k]), 5000), "reloaded: " + JSON.stringify(X.snap()));
  } finally { await X.close(); }
});

test("SP4 the source: a turn reads the kept copy, waits only for a reload the page asked for, and the after-turn refresh is never before a turn", () => {
  const s = src("container/coder-local.mjs");
  assert.match(s, /readPlugins\(\);\n(?:        \/\/ [^\n]*\n        if \(!ro\) \{\n  )?        await accountForTurn\(\);\n\s+await readSynced\(false\);/); // (a read-only chat skips them, 2026-12-19)
  assert.match(s, /await withinMs\(mcp\.sync\(\{ account: false \}\)\.catch\(\(\) => null\), /);
  assert.match(s, /const ownSkills = await ownerSkillsNow\(false\);/);
  assert.match(s, /onTurnEnd: \(\) => \{ if \(acctLoaded\) loadAccount\(\)\.catch\(\(\) => null\); \}/);
  assert.match(s, /if \(acctChange\) await withinMs\(acctChange, RELOAD_WAIT_MS\);/);
  assert.match(s, /if \(p === "\/state" && \/\[\?&\]reload=1\(\?:&\|\$\)\/\.test\(String\(path \|\| ""\)\)\) \{ accountChanged\(\);/);
  const m = src("container/local-mcp.mjs");
  assert.match(m, /async sync\(\{ account: withAccount = true \} = \{\}\) \{/);
  assert.match(m, /if \(withAccount \|\| !acctLoaded\) await this\.refreshAccount\(\);/);
});

// ── The page, with the desktop bridge and a runner whose suggestion comes after the turn ─────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const FOLDER = "/Users/ana/work/calc";
// (The runner: a message's turn answers at once and ends with `suggesting`; the suggestion is added once the test says so,
// unless a new message came first, as the real runner drops it.)
const bridge = () => `(() => { window.__calls = []; window.__sugReady = false;
  let ev = [], turnN = 0, result = null, sugFor = 0, sugDone = false;
  const push = (...xs) => { for (const x of xs) ev.push(Object.assign({ at: Date.now() + ev.length }, x)); };
  window.gofartherDesktop = {
    desk: { apps: async () => [], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'calc', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (q) => { const path = q.path.split('?')[0]; window.__calls.push([q.method, q.path, q.body, Date.now()]);
      if (path === '/turn') { turnN++; ev = []; result = null; sugFor = turnN; sugDone = false; push({ type: 'user', text: q.body.text }, { type: 'done', text: 'Answer ' + turnN + '.' }); result = { status: 'done', messages: [{ role: 'user', content: q.body.text }, { role: 'assistant', content: 'Answer ' + turnN + '.' }], suggesting: true }; return { status: 200, body: { ok: true } }; }
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
      if (path === '/state' && /reload=1/.test(q.path)) return { status: 200, body: { ok: true, reloading: true } };
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
        if (!turnN) return { status: 200, body: { running: false, events: [], next: 0 } };
        if (window.__sugReady && sugFor === turnN && !sugDone) { sugDone = true; push({ type: 'suggest', text: 'now run the tests' }); }
        if (/wait=/.test(q.path) && !sugDone) await new Promise((r) => setTimeout(r, 150));
        return { status: 200, body: { running: false, started: 1, answered: true, events: ev.slice(since), next: ev.length, result, ...(sugDone ? {} : { suggesting: true }) } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-sp1", name: "calc", repo: "", title: "Calc", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };

async function openPage(saved = [{ type: "user", text: "Calc" }, { type: "done", text: "Looked at cart.js." }]) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/130 GoFartherDesktop/1.0" });
  await ctx.addInitScript(bridge());
  const errors = [], api = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      api.push(m + " " + u.pathname);
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-sp1";
      if (m === "POST" && u.pathname === P + "/local-save") return j({ ok: true, project: LOCALP });
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      if (m === "POST" && u.pathname === "/api/coder/owner-skills") return j({ ok: true });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: "local-sp1", title: "Calc", repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() }] },
        ["GET " + P]: { project: LOCALP, events: saved, messages: [{ role: "user", content: "Calc" }, { role: "assistant", content: "Looked." }], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  await p.click('.gf-item[data-chat="local-sp1"]');
  await p.waitForSelector("#cdIn");
  await p.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  return { p, browser, errors, api };
}
const sendText = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };

test("SP-P1 the page: idle as soon as the answer shows; the suggestion appears in the box when it comes", skip, async () => {
  const { p, browser, errors } = await openPage();
  try {
    await sendText(p, "Fix the cart.");
    await p.waitForSelector("text=Answer 1.", { timeout: 10000 });
    await p.waitForFunction(() => !document.querySelector("#cdStop") && !document.querySelector("#cdIn").disabled, null, { timeout: 10000 });
    await p.waitForTimeout(500);
    assert.equal(await p.getAttribute("#cdIn", "data-suggest"), null, "not there before it comes");
    await p.evaluate(() => { window.__sugReady = true; });
    await p.waitForSelector('#cdIn[data-suggest="now run the tests"]', { timeout: 10000 });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SP-P2 the page: typed meanwhile, the late suggestion is not shown; a message sent meanwhile goes out at once and the old one never shows", skip, async () => {
  const { p, browser, errors } = await openPage();
  try {
    await sendText(p, "Fix the cart.");
    await p.waitForSelector("text=Answer 1.", { timeout: 10000 });
    await p.waitForFunction(() => !document.querySelector("#cdStop"), null, { timeout: 10000 });
    await p.type("#cdIn", "and the");
    await p.evaluate(() => { window.__sugReady = true; });
    await p.waitForTimeout(1200);
    assert.equal(await p.getAttribute("#cdIn", "data-suggest"), null, "start typing dismisses it");
    assert.equal(await p.inputValue("#cdIn"), "and the", "what was typed stays");
    // A second message while turn two's suggestion is still coming: its /turn goes out without waiting for it.
    await p.evaluate(() => { window.__sugReady = false; });
    await p.fill("#cdIn", "");
    await sendText(p, "Second.");
    await p.waitForSelector("text=Answer 2.", { timeout: 10000 });
    await p.waitForFunction(() => !document.querySelector("#cdStop"), null, { timeout: 10000 });
    await sendText(p, "Third.");
    await p.waitForSelector("text=Answer 3.", { timeout: 10000 });
    const turns = await p.evaluate(() => window.__calls.filter((c) => c[1] === "/turn").map((c) => c[2].text));
    assert.deepEqual(turns, ["Fix the cart.", "Second.", "Third."], "each message went out while the last suggestion was still coming");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SP-P3 the page: saving a skill tells this computer's local chats to reload their plugins, connectors and skills", skip, async () => {
  const saved = [{ type: "user", text: "Calc" }, { type: "skills_suggest", id: "s1", reason: "For the cart.", skills: [{ name: "cart-check", description: "Checks the cart." }] }, { type: "done", text: "Looked at cart.js." }];
  const { p, browser, errors, api } = await openPage(saved);
  try {
    await p.waitForSelector('[data-cpx="add-skill"]', { timeout: 10000 });
    assert.equal(await p.evaluate(() => window.__calls.filter((c) => /reload=1/.test(c[1])).length), 0);
    await p.click('[data-cpx="add-skill"]');
    await p.waitForFunction(() => window.__calls.some((c) => /reload=1/.test(c[1])), null, { timeout: 5000 });
    assert.ok(api.includes("POST /api/coder/owner-skills"));
    const r = await p.evaluate(() => window.__calls.filter((c) => /reload=1/.test(c[1])).map((c) => c[0] + " " + c[1]));
    assert.deepEqual(r, ["GET /state?reload=1&project=local-sp1"]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
