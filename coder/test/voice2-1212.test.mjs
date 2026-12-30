// THE NEW VOICE FRONT END (owner's design, 2026-12-12).
//   VB1 the server: one recording's seconds are counted once (live updates and the final call), live needs an id, the cap holds
//   VB2 the page's helpers: m:ss, live words on by default (gf_voice_live), the recorder's heard check when the meter is dead
//   VB3 in Chromium with a fake microphone: idle empty, idle with text, voice mode's "coming soon", recording, stop, cancel, send
//   VB4 the same with live words on: the words so far show in black while recording
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";
import { transcribeRoute, voiceDayKey, VOICE_DAY_SECONDS } from "../src/coder-voice.mjs";

// A fake microphone: getUserMedia, a MediaRecorder that hands a 3 kB chunk each timeslice, and an AudioContext that starts
// suspended (resume() must be called) and then reads a moving level.
const FAKE_MIC = `(() => { if (location.hostname !== 'gofarther.test') return;
  if (!navigator.mediaDevices) Object.defineProperty(navigator, 'mediaDevices', { value: {}, configurable: true });
  const track = { stop() {} };
  navigator.mediaDevices.getUserMedia = async () => ({ getTracks: () => [track] });
  window.__recs = 0;
  class MR { constructor(s, o) { this.state = 'inactive'; this.mimeType = 'audio/webm;codecs=opus'; window.__recs++; }
    static isTypeSupported(t) { return /webm/.test(t); }
    start(ts) { this.state = 'recording'; this.t = setInterval(() => this.ondataavailable && this.ondataavailable({ data: new Blob([new Uint8Array(3000)]) }), ts || 1000); }
    stop() { clearInterval(this.t); this.state = 'inactive'; setTimeout(() => { this.ondataavailable && this.ondataavailable({ data: new Blob([new Uint8Array(3000)]) }); this.onstop && this.onstop(); }, 20); } }
  window.MediaRecorder = MR;
  class AC { constructor() { this.state = 'suspended'; } async resume() { this.state = 'running'; window.__resumed = true; } close() {}
    createAnalyser() { let n = 0; return { fftSize: 512, getByteTimeDomainData: (b) => { n++; for (let i = 0; i < b.length; i++) b[i] = this.state === 'running' ? 128 + Math.round(60 * Math.sin(i / 3 + n)) : 128; } }; }
    createMediaStreamSource() { return { connect() {} }; } }
  window.AudioContext = AC;
})();`;

const require = createRequire(import.meta.url);
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.VOICE2_SHOTS || "";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef", SHOP = "/Users/ana/projects/shop";
const FILES = ["README.md", "package.json", "src/cart.js", "src/cart.test.js", "src/checkout/pay.js", "docs/cart design.md"];
const givePicture = (p, how) => p.evaluate(async (how) => { const c = document.createElement("canvas"); c.width = 640; c.height = 400; const g = c.getContext("2d"); g.fillStyle = "#ffa500"; g.fillRect(0, 0, 640, 400); g.fillStyle = "red"; g.beginPath(); g.arc(320, 200, 120, 0, 7); g.fill(); const blob = await new Promise((ok) => c.toBlob(ok, "image/png")); const dt = new DataTransfer(); dt.items.add(new File([blob], "pic.png", { type: "image/png" })); document.querySelector("#cdIn").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); }, how);
// `__oldRunner`: a runner from before 2026-12-04 answers /state?files=1 as a plain state (no list).
const BRIDGE = `(() => { window.__calls = []; window.__turns = []; let ev = [];
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin' }), recent: async () => [{ path: '${SHOP}', label: '~/projects/shop', name: 'shop', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
    signin: async () => ({ ok: true, computerId: '${CID}' }), start: async (o) => { window.__calls.push(['start', o.chat]); return { ok: true }; }, stop: async () => ({ ok: true, stopped: true }),
    call: async (o) => { window.__calls.push([o.method, o.path]);
      if (o.path === '/turn') { if (window.__failTurn) return { status: 500, body: { error: 'the disk is full' } }; window.__turns.push(o.body);
        ev = [{ at: Date.now(), type: 'user', text: o.body.shown || o.body.text, ...(o.body.images ? { images: o.body.images.length } : {}), ...(o.body.localFiles ? { files: o.body.localFiles.map((f) => ({ id: '', name: f.name, size: f.size })) } : {}) }];
        return { status: 200, body: { ok: true } }; }
      if (o.path.startsWith('/state') && /[?&]files=1/.test(o.path)) return window.__oldRunner ? { status: 200, body: { running: false, events: [], next: 0 } } : { status: 200, body: { ok: true, files: ${JSON.stringify(FILES)} } };
      if (o.path.startsWith('/state')) { ev.push({ at: Date.now(), type: 'done', text: 'The cart total is off by the shipping line; the spec says it is added once.' });
        return { status: 200, body: { running: false, events: ev.slice(0), next: ev.length, result: { status: 'done', messages: [{ role: 'user', content: 'x (Note from Coder’s app: saved …)', images: ['data:image/png;base64,AAAA'] }, { role: 'assistant', content: 'ok' }] } } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCAL = { id: "local-shop1", name: "shop", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: SHOP, mode: "default", turn: 1, at: Date.now(), status: "idle" };

async function site(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(BRIDGE); await ctx.addInitScript(FAKE_MIC); if (opts.live !== undefined) await ctx.addInitScript("try { localStorage.setItem('gf_voice_live', '" + (opts.live ? '1' : '0') + "'); } catch (e) {}");
  const errors = [], api = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      api.push([m, u.pathname + u.search, req.postData() || ""]);
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      if (u.pathname === "/api/coder/transcribe") { const live = u.searchParams.get("interim") === "1"; return j(live ? { text: "check the", interim: true } : { text: "check the readme please" }); }
      if (m === "POST" && u.pathname.endsWith("/local-save")) return j({ ok: true, project: { ...LOCAL, turn: 2 } });
      if (u.pathname === "/api/coder/projects/local-shop1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (/^\/api\/coder\/projects\/local-shop1\/./.test(u.pathname)) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "Not available in a local chat yet.", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: false },
        "GET /api/coder/projects": { projects: [{ id: "local-shop1", title: "Fix the cart", repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, at: Date.now() }] },
        "GET /api/coder/projects/local-shop1": { project: LOCAL, events: [{ at: Date.now() - 60000, type: "user", text: "Fix the cart" }, { at: Date.now() - 50000, type: "done", text: "Fixed the cart total." }], messages: [], queue: [] },
        "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [] },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector('.gf-item[data-chat="local-shop1"]', { timeout: 15000 });
  await p.click('.gf-item[data-chat="local-shop1"]');
  await p.waitForSelector("#cdIn");
  await p.waitForFunction(() => document.body.textContent.includes("Fixed the cart total."));
  return { ctx, p, errors, api };
}


const mem = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k), json: async () => JSON.parse(m.get(k)) } : null; }, async put(k, v) { m.set(k, String(v)); } }; };
const ai = () => { const calls = []; return { calls, async run(model, input) { calls.push(input); return { text: "hi there" }; } }; };
const post = (q) => { const url = new URL("https://gofarther.dev/api/coder/transcribe?" + q); return { url, request: new Request(url, { method: "POST", headers: { "content-type": "audio/webm" }, body: new Uint8Array(4000).fill(7) }) }; };

test("VB1 the server counts each second of one recording once, across its live updates and the final call", async () => {
  const bucket = mem(), env = { AI: ai(), CODER_VOICE_LIMITS: "on" }, now = Date.UTC(2026, 11, 12, 9), key = voiceDayKey("u1", now);
  for (const [q, want] of [["s=2&r=abcdefgh12&interim=1", 2], ["s=4&r=abcdefgh12&interim=1", 4], ["s=6&r=abcdefgh12&interim=1", 6], ["s=7&r=abcdefgh12", 7]]) {
    const x = post(q + "&lang=en"); const r = await transcribeRoute(x.request, env, bucket, "u1", x.url, now);
    assert.equal(r.status, 200); assert.equal(JSON.parse(bucket.m.get(key)).seconds, want, q);
  }
  assert.equal((await (await transcribeRoute(post("s=2&r=abcdefgh12&interim=1").request, env, bucket, "u1", post("s=2&r=abcdefgh12&interim=1").url, now)).json()).interim, true);
  // (A second recording counts on its own; one without an id counts all its seconds, as before.)
  let x = post("s=3&r=zzzzzzzz99"); await transcribeRoute(x.request, env, bucket, "u1", x.url, now);
  x = post("s=5"); await transcribeRoute(x.request, env, bucket, "u1", x.url, now);
  assert.equal(JSON.parse(bucket.m.get(key)).seconds, 15);
  // Live needs an id; a bad id is refused; neither calls the model.
  const n = env.AI.calls.length;
  x = post("s=2&interim=1"); assert.equal((await transcribeRoute(x.request, env, bucket, "u1", x.url, now)).status, 400);
  x = post("s=2&r=BAD!"); assert.equal((await transcribeRoute(x.request, env, bucket, "u1", x.url, now)).status, 400);
  assert.equal(env.AI.calls.length, n);
  // The cap still holds for live updates, before any call.
  await bucket.put(key, JSON.stringify({ seconds: VOICE_DAY_SECONDS - 1, recs: {} }));
  x = post("s=5&r=qqqqqqqq11&interim=1"); assert.equal((await transcribeRoute(x.request, env, bucket, "u1", x.url, now)).status, 429);
  assert.equal(env.AI.calls.length, n);
});

test("VB2 helpers: m:ss, live words on unless turned off, and a recording is kept when the meter never ran", async () => {
  const store = new Map();
  const win = { localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) }, Intl };
  vm.runInNewContext(readFileSync(new URL("../public/coder-voice.js", import.meta.url), "utf8"), { window: win, Intl });
  const V = win.CoderVoice;
  assert.equal(V.clock(0), "0:00"); assert.equal(V.clock(7400), "0:07"); assert.equal(V.clock(125000), "2:05");
  assert.equal(V.LIVE_DEFAULT, true); assert.equal(V.liveOn(), true);
  V.setLive(true); assert.equal(V.liveOn(), true); V.setLive(false); assert.equal(V.liveOn(), false);
  assert.match(V.recId(), /^[a-z0-9]{16}$/);
  const src = readFileSync(new URL("../public/coder-voice.js", import.meta.url), "utf8");
  assert.match(src, /ctx\.state === 'suspended' && ctx\.resume/);
  assert.match(src, /heard: meterOk \? peak > 0\.008 : blob\.size >= 1000/);
  assert.match(src, /rec\.onerror = /);
  assert.match(src, /stopT = setTimeout\(\(\) => \{ if \(done\) finish\(\); \}, 3000\)/);
  const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(page, /ac\.abort\(\); \} catch \(e\) \{ \/\* done \*\/ \} \}, 30000\)/, "the request gives up");
  assert.doesNotMatch(page.slice(page.indexOf("function vmodeHTML"), page.indexOf("function voiceBarsHTML")), /call\(/, "voice mode makes no call");
  assert.match(CSS, /prefers-reduced-motion: reduce\) \{ :is\(#gfApp, #gfGloopyApp\) \.cd-vwave i/);
});

const shot = async (p, name) => { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); const b = await p.locator(".cd-composewrap").first().boundingBox(); await p.screenshot({ path: path.join(SHOTS, name + ".png"), clip: { x: b.x - 10, y: b.y - 50, width: b.width + 20, height: b.height + 60 } }); };
const vis = (p, sel) => p.locator(sel).first().isVisible().catch(() => false);

test("VB3b New chat's box has the same dictation: the mic, Space held and tapped, cancel, errors, stop and send; leaving the screen ends the recording", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, api } = await site(browser, { live: false }), heard = () => api.filter((a) => a[1].includes("/transcribe")).length, box = () => p.inputValue("#cdNlIn");
    const newChat = async () => { await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm"); };
    await newChat(); assert.ok(await vis(p, "#cdNlForm > #cdMic")); assert.ok(await vis(p, "#cdNlForm > .cd-send"));
    if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, "nl-1.png") }); }
    // The mic: at the cursor, unsent.
    await p.fill("#cdNlIn", "Please and thanks"); await p.$eval("#cdNlIn", (b) => b.setSelectionRange(6, 6));
    await p.click("#cdMic"); await p.waitForSelector("#cdNlForm.is-voicerec #cdVoiceRow"); assert.equal(await vis(p, "#cdAttach"), false); await p.waitForTimeout(500);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, "nl-2.png") });
    await p.click("#cdMic"); await p.waitForFunction(() => document.querySelector("#cdNlIn").value.includes("readme"));
    assert.equal(await box(), "Please check the readme please and thanks"); assert.ok(await vis(p, "#cdAttach")); assert.equal(await p.evaluate(() => window.__turns.length), 0);
    assert.ok(await p.$eval("#cdNlForm", (f) => f.classList.contains("has-text")));
    // Cancel, by its button and by Esc: the box as it was.
    for (const how of ["#cdVoiceX", "Escape"]) { await p.click("#cdMic"); await p.waitForSelector("#cdVoiceRow"); if (how === "Escape") await p.keyboard.press(how); else await p.click(how); await p.waitForSelector("#cdVoiceRow", { state: "detached" }); assert.equal(await box(), "Please check the readme please and thanks"); }
    assert.equal(heard(), 1);
    // Another chat opened while it records: the recording ends and its words go nowhere.
    await p.click("#cdMic"); await p.waitForSelector("#cdVoiceRow"); await p.click('.gf-item[data-chat="local-shop1"]'); await p.waitForSelector("#cdIn");
    await p.waitForSelector("#cdVoiceRow", { state: "detached" }); await p.waitForTimeout(600); assert.equal(await p.inputValue("#cdIn"), "", "nothing in the other chat's box"); assert.equal(heard(), 1);
    await newChat(); assert.equal(await box(), "Please check the readme please and thanks", "New chat's words are still in its own box, and nothing added");
    // Space: held, and tapped with the box empty.
    await p.evaluate(() => window.CoderVoice.save({ enabled: true, mode: "hold" })); await newChat(); await p.fill("#cdNlIn", ""); await p.focus("#cdNlIn");
    for (let i = 0; i < 12; i++) { await p.keyboard.down(" "); await p.waitForTimeout(30); } await p.waitForSelector("#cdVoiceRow"); await p.waitForTimeout(400); await p.keyboard.up(" ");
    await p.waitForFunction(() => document.querySelector("#cdNlIn").value.includes("readme")); assert.equal((await box()).trim(), "check the readme please");
    // (One more space, a plain one, is only a space.)
    await p.evaluate(() => window.CoderVoice.save({ mode: "tap" })); await p.focus("#cdNlIn"); await p.keyboard.press("End"); await p.keyboard.press(" "); assert.equal(await vis(p, "#cdVoiceRow"), false);
    // Stop and send: the words are the new chat's first message.
    await p.click("#cdMic"); await p.waitForSelector("#cdVoiceRow"); await p.waitForTimeout(400); const n = api.length; await p.evaluate((f) => { window.gofartherDesktop.local.scratch = async () => ({ path: f, trusted: true }); }, SHOP); await p.click("#cdVoiceSend");
    await p.waitForFunction(() => !document.querySelector("#cdVoiceRow"));
    for (let i = 0; i < 40 && !api.slice(n).some((a) => a[0] === "POST" && !a[1].includes("/transcribe")); i++) await p.waitForTimeout(100);
    assert.ok(api.slice(n).some((a) => a[0] === "POST" && !a[1].includes("/transcribe")), "the chat is started: " + JSON.stringify(api.slice(n).map((a) => a.slice(0, 2))));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("VB3 in Chromium: idle, text, coming soon, recording, stop keeps the words, cancel discards, ↑ sends", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, api } = await site(browser, { live: false });
    // Idle, empty: grey mic, black voice mode, no Send.
    assert.ok(await vis(p, "#cdMic")); assert.ok(await vis(p, "#cdVoiceMode"));
    assert.equal(await vis(p, ".cd-main-send"), false);
    assert.equal(await p.$eval("#cdVoiceMode", (b) => getComputedStyle(b).backgroundColor), "rgb(30, 30, 30)");
    await shot(p, "1-idle-empty");
    // The chips under the box never touch; the round buttons in it stand a Mate's 8 apart (one line, 2026-12-30: chat-box.css).
    assert.deepEqual(await p.evaluate(() => { const r = ["#cdModelEff", "#cdPlanSw", "#cdCtxChip"].map((q) => document.querySelector(q).getBoundingClientRect()); return [1, 2].map((i) => Math.round(r[i].left - r[i - 1].right) >= 4); }), [true, true]);
    assert.equal(await p.evaluate(() => document.querySelector("#cdVoiceMode").getBoundingClientRect().left - document.querySelector("#cdMic").getBoundingClientRect().right), 8);
    await p.click("#cdVoiceMode");
    await p.waitForSelector(".cd-vmode-tip");
    assert.equal(await p.textContent(".cd-vmode-tip"), "Voice mode is coming soon");
    await shot(p, "2-voice-mode-soon");
    // With text: Send takes voice mode's place (2026-12-30, as in a Mate's box).
    await p.fill("#cdIn", "Hey, how you doing today");
    assert.ok(await vis(p, ".cd-main-send"));
    assert.equal(await vis(p, "#cdVoiceMode"), false);
    await shot(p, "3-idle-text");
    // Recording: ✕ · waveform · timer · ■ · ↑; the AudioContext was resumed.
    await p.click("#cdMic");
    await p.waitForSelector("#cdVoiceRow");
    for (const s of ["#cdVoiceX", "#cdVoiceWave", "#cdVoiceTime", "#cdMic.cd-vstop", "#cdVoiceSend"]) assert.ok(await vis(p, s), s);
    assert.equal(await vis(p, "#cdAttach"), false);
    await p.waitForTimeout(1300);
    assert.ok(await p.evaluate(() => window.__resumed === true));
    assert.match(await p.textContent("#cdVoiceTime"), /^0:0[1-2]$/);
    assert.ok(await p.$$eval("#cdVoiceWave i", (b) => b.filter((i) => parseFloat(i.style.height) > 20).length) > 3, "the bars move");
    assert.equal(await p.inputValue("#cdIn"), "Hey, how you doing today", "the typed text stays above");
    await shot(p, "4-recording");
    assert.equal(api.filter((a) => a[1].includes("/transcribe")).length, 0, "no live calls: turned off");
    // Stop: the words go in the box, unsent.
    await p.click("#cdMic");
    await p.waitForFunction(() => document.querySelector("#cdIn").value.includes("readme"));
    assert.equal(await p.inputValue("#cdIn"), "Hey, how you doing today check the readme please");
    assert.equal(await vis(p, "#cdVoiceRow"), false);
    const t = api.filter((a) => a[1].includes("/transcribe"));
    assert.equal(t.length, 1); assert.match(t[0][1], /[?&]r=[a-z0-9]{16}/); assert.doesNotMatch(t[0][1], /interim/);
    await shot(p, "5-after-stop");
    // Cancel: nothing kept, no call.
    await p.click("#cdMic"); await p.waitForSelector("#cdVoiceRow"); await p.waitForTimeout(400);
    await p.click("#cdVoiceX");
    await p.waitForSelector("#cdVoiceRow", { state: "detached" });
    assert.equal(await p.inputValue("#cdIn"), "Hey, how you doing today check the readme please");
    assert.equal(api.filter((a) => a[1].includes("/transcribe")).length, 1);
    await shot(p, "6-after-cancel");
    // ↑ while recording: stop and send.
    await p.click("#cdMic"); await p.waitForSelector("#cdVoiceRow"); await p.waitForTimeout(400);
    await p.click("#cdVoiceSend");
    await p.waitForFunction(() => (window.__turns || []).length > 0, null, { timeout: 10000 });
    assert.match(await p.evaluate(() => window.__turns[0].text), /check the readme please/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("VB4 in Chromium with live words on: the words so far show in black while recording, counted under one id", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, api } = await site(browser, { live: true });
    await p.click("#cdMic"); await p.waitForSelector("#cdVoiceRow");
    await p.waitForFunction(() => (document.querySelector("#cdVoiceGhost") || {}).textContent === "check the", null, { timeout: 8000 });
    assert.equal(await p.$eval("#cdVoiceGhost", (g) => getComputedStyle(g).color), "rgb(21, 21, 21)");
    await shot(p, "7-recording-live");
    await p.click("#cdMic");
    await p.waitForFunction(() => document.querySelector("#cdIn").value === "check the readme please");
    const t = api.filter((a) => a[1].includes("/transcribe")).map((a) => a[1]);
    const ids = new Set(t.map((u) => /[?&]r=([a-z0-9]+)/.exec(u)[1]));
    assert.equal(ids.size, 1); assert.ok(t.some((u) => /interim=1/.test(u))); assert.doesNotMatch(t[t.length - 1], /interim/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
test("VB9 no dictation limit a day for now (owner, 2026-12-18): past the old cap a recording is still transcribed, and counted", async () => {
  const bucket = mem(), env = { AI: ai() }, now = Date.UTC(2026, 11, 18, 9), key = voiceDayKey("u9", now);
  await bucket.put(key, JSON.stringify({ seconds: VOICE_DAY_SECONDS }));
  const url = new URL("https://gofarther.dev/api/coder/transcribe?s=5&lang=en");
  const r = await transcribeRoute(new Request(url, { method: "POST", headers: { "content-type": "audio/webm" }, body: new Uint8Array(20_000).fill(1) }), env, bucket, "u9", url, now);
  assert.equal(r.status, 200);
  assert.ok(JSON.parse(await (await bucket.get(key)).text()).seconds > VOICE_DAY_SECONDS, "still counted");
});
