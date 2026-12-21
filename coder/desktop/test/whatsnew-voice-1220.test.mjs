// WHAT'S NEW IN GO FARTHER, IN THE VOICE VIEW (owner, 2026-12-20, from their Mac after updating to 0.1.80: "the release notes
// gotta go in the control center not coder"). After the app's version went up: the update icon shows in the left menu with
// its dot (even with no update pending), its panel has a "What's new ›" tab, and the box beside it opens by itself once:
// "What's new in Go Farther <version>", the Fixed and New lists in a part that scrolls, See all updates (All updates in the same
// box, nothing in the browser: WV-7..WV-9) and Got it (seen: the tab, the dot and, with no update, the icon go, and it never comes back). It fits at
// 1440x900 and 1280x720, above the bottom controls and clear of Coder's window. Coder's page no longer gets pending/shown.
// Fakes only (window.voiceApp): no Worker, no paid call. WHATSNEW_VOICE_SHOTS=<dir> saves the screenshots (deviceScaleFactor 1).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const CW = require("../coder-window.js");
const WN = require("../whats-new.js");
const { makeWhatsNew, loadNotes, NOTES_DIR } = WN;
const SHOTS = process.env.WHATSNEW_VOICE_SHOTS || "";
const src = (f) => readFileSync(join(here, "..", f), "utf8");
// (The app at 0.1.80 carries notes up to its own version: newer notes in the folder are left out of this test's fixture.)
const ALL = loadNotes(NOTES_DIR).filter((x) => WN.compareVersions(x.version, "0.1.80") <= 0);
const NOTES = ALL.find((x) => x.version === "0.1.80");

// ── THE APP'S SIDE ──
test("WV-1 after a version change: pending with auto once; opened() keeps it unseen but not auto; Got it (shown) ends it for good", () => {
  const dir = mkdtempSync(join(tmpdir(), "wv-notes-"));
  writeFileSync(join(dir, "0.1.80.md"), "Fixed: a fix\nNew: a thing\n");
  const f = join(mkdtempSync(join(tmpdir(), "wv-data-")), "whats-new.json");
  writeFileSync(f, JSON.stringify({ lastVersionSeen: "0.1.79" }));
  const w = makeWhatsNew({ file: f, version: "0.1.80", dir });
  assert.deepEqual(w.pending(), { version: "0.1.80", fixed: ["a fix"], new: ["a thing"], auto: true });
  w.opened();
  assert.equal(w.pending().auto, false, "opened by itself: not again");
  assert.deepEqual(JSON.parse(readFileSync(f, "utf8")), { lastVersionSeen: "0.1.79", opened: "0.1.80" });
  const next = makeWhatsNew({ file: f, version: "0.1.80", dir });
  assert.deepEqual(next.pending(), { version: "0.1.80", fixed: ["a fix"], new: ["a thing"], auto: false }, "the next start: still unseen, under the update icon, not opened by itself");
  next.shown();
  assert.equal(next.pending(), null);
  assert.deepEqual(JSON.parse(readFileSync(f, "utf8")), { lastVersionSeen: "0.1.80" });
  assert.equal(makeWhatsNew({ file: f, version: "0.1.80", dir }).pending(), null, "never again");
  // The next update after an unseen one: shown again, by itself.
  writeFileSync(join(dir, "0.1.81.md"), "New: more\n");
  writeFileSync(f, JSON.stringify({ lastVersionSeen: "0.1.79", opened: "0.1.80" }));
  assert.equal(makeWhatsNew({ file: f, version: "0.1.81", dir }).pending().auto, true);
});

test("WV-2 wiring: the voice view's state carries it, the voice's own calls, Coder's page gets only all()", () => {
  const main = src("main.js"), pre = src("preload.js"), vp = src("voice-preload.js");
  assert.match(main, /update: updateStatus\(\), news: whatsNew\(\)\.pending\(\), account:/);
  assert.match(main, /ipcMain\.handle\("voice:newsOpened", voiceOnly\(\(\) => whatsNew\(\)\.opened\(\)\)\);/);
  assert.match(main, /ipcMain\.handle\("voice:newsSeen", voiceOnly\(\(\) => whatsNew\(\)\.shown\(\)\)\);/);
  // (All updates, 2026-12-20: the voice view asks for every version's notes; nothing opens in the browser; Coder's page has none.)
  assert.match(main, /ipcMain\.handle\("voice:newsAll", voiceOnly\(\(\) => whatsNew\(\)\.all\(\)\)\);/);
  assert.doesNotMatch(main, /RELEASES_URL|isibi-app\/releases"|"news:all"|"news:pending"|"news:shown"/);
  assert.equal(WN.RELEASES_URL, undefined);
  assert.doesNotMatch(src("whats-new.js"), /RELEASES_URL|github\.com/);
  assert.doesNotMatch(pre, /whatsNew|news:/);
  for (const k of ["newsOpened", "newsSeen", "newsAll"]) assert.match(vp, new RegExp(k + ": \\(\\) => ipcRenderer\\.invoke\\(\"voice:" + k + "\"\\)"));
  assert.doesNotMatch(src("voice-overlay.js"), /openExternal|releases/);
});

// ── THE VOICE VIEW, IN A BROWSER ──
const fakes = ({ news, all }) => {
  const noop = () => {};
  window.__log = []; window.__cb = null; window.__open = null; const subs = {};
  window.__emit = (k, v) => subs[k] && subs[k](v);
  window.voiceApp = {
    state: async () => ({ settings: { voice: "ara", voiceModel: "grok-voice-3.0", speed: 1, volume: 80 }, tools: [{ name: "stop_screen_task" }], pick: { model: "grok", effort: "medium", mode: "manual", models: [{ id: "grok", name: "Grok 4.7", efforts: ["low", "medium", "high"] }] }, target: { chat: "c1", title: "T" }, update: { state: "none" }, news, account: { signedIn: true } }),
    set: async () => ({}), setPick: async () => ({}), interactive: noop, close: noop, token: async () => null, tool: async () => "{}", tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [], onOpen: (f) => { window.__open = f; }, onClosing: noop, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop, chats: async () => ({ chats: [] }), switchTo: async () => ({}), accessAnswer: async () => ({}),
    computerSettings: async () => ({ mode: "limited", apps: [], blocked: [], platform: "darwin", access: true, screen: "granted" }), computerSave: async (o) => o, computerApps: async () => ({ apps: [] }), computerIcon: async () => ({ icon: "" }),
    screenHelper: async () => ({ model: "grok-4.7", effort: "medium", models: [] }), setScreenHelper: async (o) => o,
    profile: async () => ({ name: "chris", email: "chris@example.com", photo: "", plan: "Free while testing", letter: "C" }), twoFactor: async () => ({ on: false }),
    onCoder: (f) => { window.__cb = f; }, onUpdate: (f) => { subs.update = f; }, coderOpen: noop, coderLogo: noop, coderEye: noop,
    updateInstall: async () => ({ state: "downloading", version: "0.1.99", percent: 0 }),
    newsOpened: async () => { window.__log.push("opened"); return { ok: true }; }, newsSeen: async () => { window.__log.push("seen"); return { ok: true }; }, newsAll: async () => { window.__log.push("all"); return all; },
    account: { signOut: async () => true },
  };
  window.WebSocket = class { send() {} close() {} };
  try { navigator.mediaDevices.getUserMedia = () => Promise.reject(new Error("no microphone in the test")); } catch { /* fine */ }
};
const ALLR = { version: "0.1.80", versions: ALL };
async function open(b, { w = 1440, h = 900, news = { ...NOTES, auto: true }, coder = null, all = ALLR, dsf = 1 } = {}) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dsf });
  p.errors = [];
  p.on("pageerror", (e) => p.errors.push(String(e)));
  await p.addInitScript(fakes, { news, all });
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await p.waitForFunction(() => !!window.VoiceOverlay && typeof window.__open === "function");
  if (coder) await p.evaluate((c) => window.__cb({ state: "open", glow: "", logo: null, rect: c }), coder);
  await p.evaluate(() => window.__open()); // (the app opened the voice view: its state read, as at launch)
  await p.waitForFunction(() => document.body.classList.contains("on"));
  await p.waitForTimeout(500); // (past the slide-in)
  return p;
}
const railIds = (p) => p.evaluate(() => [...document.querySelectorAll("#rail .rc [data-rail]")].map((e) => e.dataset.rail));
const boxes = (p) => p.evaluate(() => [...document.querySelectorAll("#rail .rp[data-lv]")].map((e) => { const r = e.getBoundingClientRect(); return { panel: e.dataset.panel, x: r.left, y: r.top, r: r.right, b: r.bottom }; }));
const floorOf = (p) => p.evaluate(() => Math.min(...["wave", "left", "right"].map((id) => document.getElementById(id).getBoundingClientRect()).filter((r) => r.height).map((r) => r.top)));
const overlaps = (a, c) => a.x < c.x + c.width && c.x < a.r && a.y < c.y + c.height && c.y < a.b;
const shot = async (p, name, coder) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  // (A desktop-like backdrop, and the test's own "microphone isn't available" note hidden: no microphone here.)
  await p.evaluate(() => { document.documentElement.style.background = "#3a4250"; document.getElementById("note").style.visibility = "hidden"; });
  if (coder) await p.evaluate((c) => { const d = document.createElement("div"); d.id = "standin"; d.style.cssText = `position:fixed;left:${c.x}px;top:${c.y}px;width:${c.width}px;height:${c.height}px;background:#f7f6f3;z-index:99;font:600 13px system-ui;color:#111;box-sizing:border-box;padding:8px 12px;border-radius:10px`; d.textContent = "Coder (stand-in for its window)"; document.body.appendChild(d); }, coder);
  await p.screenshot({ path: join(SHOTS, name) });
  if (coder) await p.evaluate(() => document.getElementById("standin").remove());
};
const withPw = (name, fn) => test(name, { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try { await fn(b); } finally { await b.close(); }
});

withPw("WV-3 after an update the box opens by itself once: the title with the version, the Fixed and New lists, See all updates, Got it", async (b) => {
  const p = await open(b);
  assert.deepEqual(await railIds(p), ["eye", "voice", "screen", "update", "settings", "profile"], "the update icon shows with no update pending");
  assert.equal(await p.getAttribute('[data-rail="update"]', "aria-label"), "What’s new");
  assert.deepEqual((await boxes(p)).map((x) => x.panel), ["update", "news"]);
  const box = p.locator('#rail .rp[data-panel="news"]');
  assert.equal(await box.locator(".dt").innerText(), "What’s new in Go Farther 0.1.80");
  assert.equal(await box.getAttribute("aria-label"), "What’s new in Go Farther 0.1.80");
  assert.deepEqual(await box.locator(".nh").allInnerTexts().then((x) => x.map((t) => t.toUpperCase())), [...(NOTES.fixed.length ? ["FIXED"] : []), "NEW"]);
  assert.deepEqual(await box.locator("li").allInnerTexts(), [...NOTES.fixed, ...NOTES.new]);
  assert.deepEqual(await box.locator(".dr .bt").allInnerTexts(), ["See all updates", "Got it"]);
  const tab = p.locator('#rail .rp[data-panel="update"] [data-sub="news"]');
  assert.equal((await tab.innerText()).replace(/\s+/g, " ").trim(), "What’s new 0.1.80 ›");
  assert.deepEqual(await p.evaluate(() => window.__log), ["opened"], "saved as opened by itself, once");
  assert.equal(await p.evaluate(() => document.title), "Go Farther voice");
  assert.doesNotMatch(await p.evaluate(() => document.body.innerText), /What’s new in Coder/);
  await p.mouse.move(900, 200);
  await shot(p, "voice-whatsnew-open-1440x900.png");
  // See all updates: All updates in the same box (WV-7); Back returns to the short box.
  await box.locator("[data-news-all]").click(); await p.waitForTimeout(100);
  assert.deepEqual(await p.evaluate(() => window.__log), ["opened", "all"]);
  assert.equal(await box.count(), 1);
  assert.equal(await box.locator(".dt").innerText(), "All updates");
  await box.locator("[data-news-back]").click(); await p.waitForTimeout(100);
  assert.equal(await box.locator(".dt").innerText(), "What’s new in Go Farther 0.1.80");
  // Esc closes it; it is still under the update icon (with its dot) until Got it.
  await p.keyboard.press("Escape"); await p.waitForTimeout(100);
  assert.equal(await box.count(), 0);
  assert.deepEqual(await railIds(p), ["eye", "voice", "screen", "update", "settings", "profile"]);
  assert.equal(await p.locator('[data-rail="update"] i').count(), 1, "the dot");
  await shot(p, "voice-whatsnew-dot.png");
  await p.click('[data-rail="update"]'); await p.waitForTimeout(100);
  await p.click('#rail [data-sub="news"]'); await p.waitForTimeout(100);
  assert.equal(await box.count(), 1, "reachable from the update icon's panel");
  // Got it: seen; the box, the tab, the dot and (no update pending) the icon go.
  await box.locator("[data-news-ok]").click(); await p.waitForTimeout(100);
  assert.deepEqual(await p.evaluate(() => window.__log), ["opened", "all", "seen"]);
  assert.deepEqual(await railIds(p), ["eye", "voice", "screen", "settings", "profile"]);
  assert.equal(await p.locator("#rail .rp").count(), 0);
  assert.deepEqual(p.errors, []);
  await p.close();
  // The next start, Got it saved: the app says nothing pending; nothing shows.
  const p2 = await open(b, { news: null });
  assert.deepEqual(await railIds(p2), ["eye", "voice", "screen", "settings", "profile"]);
  assert.equal(await p2.locator("#rail .rp").count(), 0);
  assert.deepEqual(await p2.evaluate(() => window.__log), []);
  assert.deepEqual(p2.errors, []);
});

withPw("WV-4 opened by itself already (auto false): not opened again, but the icon and its dot stay; with an update pending, the panel has both", async (b) => {
  const p = await open(b, { news: { ...NOTES, auto: false } });
  assert.equal(await p.locator("#rail .rp").count(), 0, "not opened again");
  assert.deepEqual(await p.evaluate(() => window.__log), []);
  assert.equal(await p.locator('[data-rail="update"] i').count(), 1);
  await p.evaluate(() => window.__emit("update", { state: "ready", version: "0.1.81" }));
  assert.equal(await p.getAttribute('[data-rail="update"]', "aria-label"), "Update");
  await p.hover('[data-rail="update"]'); await p.waitForTimeout(200);
  assert.deepEqual(await p.locator('#rail .rp[data-panel="update"] > .tab').allInnerTexts().then((x) => x.map((t) => t.replace(/\s+/g, " ").trim())), ["Go Farther 0.1.81 is ready", "Restart to update", "What’s new 0.1.80 ›"]);
  await p.hover('#rail [data-sub="news"]'); await p.waitForTimeout(200);
  assert.deepEqual((await boxes(p)).map((x) => x.panel), ["update", "news"], "pointing at the tab opens the box");
  await p.click("[data-news-ok]"); await p.waitForTimeout(100);
  assert.deepEqual(await p.evaluate(() => window.__log), ["seen"]);
  assert.deepEqual(await railIds(p), ["eye", "voice", "screen", "update", "settings", "profile"], "the update itself stays");
  assert.equal(await p.locator('#rail [data-sub="news"]').count(), 0);
  assert.deepEqual(p.errors, []);
});

for (const [w, h] of [[1440, 900], [1280, 720]]) {
  withPw(`WV-5 ${w}x${h}: the box fits on the screen, above the bottom controls, clear of Coder's window; its list scrolls`, async (b) => {
    const c = CW.defaultBounds({ x: 0, y: 0, width: w, height: h });
    const p = await open(b, { w, h, coder: c });
    const floor = await floorOf(p);
    const bs = await boxes(p);
    assert.deepEqual(bs.map((x) => x.panel), ["update", "news"]);
    for (const x of bs) {
      const what = `${w}x${h} ${x.panel} ${JSON.stringify(x)} coder ${JSON.stringify(c)}`;
      assert.ok(x.x >= 0 && x.r <= w && x.y >= 0, "on the screen: " + what);
      assert.ok(x.b <= floor, "above the bottom controls (" + floor + "): " + what);
      assert.ok(!overlaps(x, c), "clear of Coder's window: " + what);
    }
    const nb = await p.locator('#rail .rp[data-panel="news"] .nb').evaluate((el) => [el.scrollHeight > el.clientHeight, getComputedStyle(el).overflowY]);
    assert.deepEqual(nb, [true, "auto"], "0.1.80's long list scrolls inside the box");
    assert.ok(await p.locator("[data-news-ok]").isVisible(), "Got it in view");
    await p.mouse.move(w - 30, 30);
    await shot(p, `voice-whatsnew-open-${w}x${h}-coder.png`, c);
    assert.deepEqual(p.errors, []);
  });
}

withPw("WV-6 signed out at launch: the box waits for the sign-in, then opens by itself", async (b) => {
  const p = await b.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  p.errors = []; p.on("pageerror", (e) => p.errors.push(String(e)));
  await p.addInitScript(fakes, { news: { ...NOTES, auto: true }, all: ALLR });
  await p.addInitScript(() => { const s = window.voiceApp.state; window.voiceApp.state = async () => ({ ...(await s()), account: { signedIn: false } }); });
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await p.waitForFunction(() => typeof window.__open === "function");
  await p.evaluate(() => window.__open()); await p.waitForTimeout(300);
  assert.deepEqual(await p.evaluate(() => window.__log), []);
  await p.evaluate(() => window.VoiceOverlay.accountChanged({ signedIn: true })); await p.waitForTimeout(200);
  assert.deepEqual((await boxes(p)).map((x) => x.panel), ["update", "news"]);
  assert.deepEqual(await p.evaluate(() => window.__log), ["opened"]);
});

// ── ALL UPDATES (owner-approved mock-up, 2026-12-20): See all updates turns the same box into every version's notes, newest
// first; nothing opens in the browser. ALLUPD_SHOTS=<dir> saves its screenshots (deviceScaleFactor 2). ──
const ALLUPD_SHOTS = process.env.ALLUPD_SHOTS || "";
const allBox = (p) => p.locator('#rail .rp[data-panel="news"].all');
const rowsOf = (p) => allBox(p).locator(".uv").evaluateAll((els) => els.map((e) => ({ v: e.dataset.verRow, open: e.classList.contains("o"), mark: e.querySelector(".avh b").textContent, tag: (e.querySelector(".tag") || {}).textContent || "" })));
async function toAll(p) {
  await p.evaluate(() => { window.open = () => { window.__log.push("window.open"); return null; }; });
  await p.locator("[data-news-all]").click();
  await allBox(p).waitFor();
  await p.waitForTimeout(100);
}

withPw("WV-7 See all updates: All updates in the same box, every version newest first, this version open with its tag, older ones folded; a row opens and closes; nothing in the browser", async (b) => {
  const p = await open(b);
  await toAll(p);
  const box = allBox(p);
  assert.equal(await box.count(), 1);
  assert.equal(await box.getAttribute("aria-label"), "All updates");
  assert.equal(await box.locator("[data-news-back]").innerText(), "‹ Back to what’s new");
  assert.equal(await box.locator(".dt").innerText(), "All updates");
  assert.equal(await box.locator(".dx").innerText(), "Every version of Go Farther, newest first.");
  assert.deepEqual(await box.locator("button.bt").allInnerTexts(), ["Done"]);
  assert.equal(await box.locator("[data-news-all], [data-news-ok]").count(), 0);
  const rows = await rowsOf(p);
  assert.deepEqual(rows.map((r) => r.v), ALL.map((v) => v.version), "every bundled version");
  for (let i = 1; i < rows.length; i++) assert.equal(WN.compareVersions(rows[i - 1].v, rows[i].v), 1, "newest first: " + rows[i - 1].v + " before " + rows[i].v);
  assert.ok(rows.length >= 20);
  assert.deepEqual(rows[0], { v: "0.1.80", open: true, mark: "⌄", tag: "this version" });
  for (const r of rows.slice(1)) assert.deepEqual(r, { v: r.v, open: false, mark: "›", tag: "" });
  const first = box.locator('.uv[data-ver-row="0.1.80"]');
  assert.deepEqual(await first.locator(".nh").allInnerTexts().then((x) => x.map((t) => t.toUpperCase())), [...(NOTES.new.length ? ["NEW"] : []), ...(NOTES.fixed.length ? ["FIXED"] : [])]);
  assert.deepEqual(await first.locator("li").allInnerTexts(), [...NOTES.new, ...NOTES.fixed], "this version's full New and Fixed lists");
  assert.equal(await box.locator(".tag").count(), 1);
  // An older version opens on a click (⌄), with its own lists, and closes again (›).
  const n78 = ALL.find((v) => v.version === "0.1.78");
  await box.locator('[data-ver="0.1.78"]').click(); await p.waitForTimeout(100);
  const r78 = box.locator('.uv[data-ver-row="0.1.78"]');
  assert.equal(await r78.locator(".avh b").innerText(), "⌄");
  assert.equal(await r78.locator(".avh").getAttribute("aria-expanded"), "true");
  assert.deepEqual(await r78.locator("li").allInnerTexts(), [...n78.new, ...n78.fixed]);
  assert.equal((await rowsOf(p))[0].open, true, "this version stays open");
  if (ALLUPD_SHOTS) {
    const q = await open(b, { dsf: 2 });
    await toAll(q);
    await allBox(q).locator('[data-ver="0.1.78"]').click(); await q.waitForTimeout(150);
    await q.mouse.move(1100, 200);
    await allBox(q).locator(".aul").evaluate((el) => { el.scrollTop = 0; }); await q.waitForTimeout(150);
    await shot2(q, "all-updates-top-1440x900.png");
    await allBox(q).locator(".aul").evaluate((el) => { const r = el.querySelector('[data-ver-row="0.1.78"]'); el.scrollTop = r.offsetTop - el.offsetTop - 40; }); await q.waitForTimeout(150);
    await shot2(q, "all-updates-folded-open-1440x900.png");
    await allBox(q).locator(".aul").evaluate((el) => { el.scrollTop = el.scrollHeight; }); await q.waitForTimeout(150);
    await shot2(q, "all-updates-scrolled-1440x900.png");
    await q.close();
  }
  await box.locator('[data-ver="0.1.78"]').click(); await p.waitForTimeout(100);
  assert.equal(await r78.locator(".avh b").innerText(), "›");
  assert.equal(await r78.locator("li").count(), 0);
  // This version folds too.
  await box.locator('[data-ver="0.1.80"]').click(); await p.waitForTimeout(100);
  assert.equal((await rowsOf(p))[0].open, false);
  assert.deepEqual(await p.evaluate(() => window.__log), ["opened", "all"], "nothing opened in the browser");
  assert.deepEqual(p.errors, []);
});

withPw("WV-8 All updates: Back returns to the short box; Done closes it (still unseen: the dot stays); the next opening is the short box; Esc closes it too", async (b) => {
  const p = await open(b);
  await toAll(p);
  await allBox(p).locator("[data-news-back]").click(); await p.waitForTimeout(100);
  const box = p.locator('#rail .rp[data-panel="news"]');
  assert.equal(await allBox(p).count(), 0);
  assert.equal(await box.locator(".dt").innerText(), "What’s new in Go Farther 0.1.80");
  assert.deepEqual(await box.locator(".dr .bt").allInnerTexts(), ["See all updates", "Got it"]);
  await toAll(p);
  await allBox(p).locator("[data-news-done]").click(); await p.waitForTimeout(100);
  assert.equal(await box.count(), 0, "Done closes the box");
  assert.equal(await p.locator('[data-rail="update"] i').count(), 1, "still unseen: the dot");
  assert.ok(!(await p.evaluate(() => window.__log)).includes("seen"));
  await p.click('[data-rail="update"]'); await p.waitForTimeout(100);
  if (!(await p.locator('#rail [data-sub="news"]').count())) { await p.click('[data-rail="update"]'); await p.waitForTimeout(100); }
  await p.click('#rail [data-sub="news"]'); await p.waitForTimeout(100);
  assert.equal(await box.locator(".dt").innerText(), "What’s new in Go Farther 0.1.80", "the next opening is the short box");
  await toAll(p);
  await p.keyboard.press("Escape"); await p.waitForTimeout(100);
  assert.equal(await box.count(), 0);
  await p.click('[data-rail="update"]'); await p.waitForTimeout(100);
  if (!(await p.locator('#rail [data-sub="news"]').count())) { await p.click('[data-rail="update"]'); await p.waitForTimeout(100); }
  await p.click('#rail [data-sub="news"]'); await p.waitForTimeout(100);
  assert.equal(await allBox(p).count(), 0, "after Esc: the short box again");
  assert.ok(!(await p.evaluate(() => window.__log)).includes("window.open"));
  assert.deepEqual(p.errors, []);
});

for (const [w, h] of [[1440, 900], [1280, 720]]) {
  withPw(`WV-9 ${w}x${h}: All updates fits on the screen, above the bottom controls, clear of Coder's window; the list scrolls, the header and Done never shrink`, async (b) => {
    const c = CW.defaultBounds({ x: 0, y: 0, width: w, height: h });
    const p = await open(b, { w, h, coder: c });
    await toAll(p);
    await allBox(p).locator('[data-ver="0.1.78"]').click(); await p.waitForTimeout(100);
    const floor = await floorOf(p);
    const bs = await boxes(p);
    assert.deepEqual(bs.map((x) => x.panel), ["update", "news"]);
    for (const x of bs) {
      const what = `${w}x${h} ${x.panel} ${JSON.stringify(x)} coder ${JSON.stringify(c)}`;
      assert.ok(x.x >= 0 && x.r <= w && x.y >= 0, "on the screen: " + what);
      assert.ok(x.b <= floor, "above the bottom controls (" + floor + "): " + what);
      assert.ok(!overlaps(x, c), "clear of Coder's window: " + what);
    }
    const box = allBox(p);
    const al = await box.locator(".aul").evaluate((el) => [el.scrollHeight > el.clientHeight, getComputedStyle(el).overflowY]);
    assert.deepEqual(al, [true, "auto"], "the list scrolls inside the box");
    const sz = await box.evaluate((el) => {
      const r = (s) => el.querySelector(s).getBoundingClientRect();
      return { done: r("[data-news-done]").height, title: r(".dt").height, back: r("[data-news-back]").height, line: r(".dx").height, boxB: el.getBoundingClientRect().bottom, doneB: r("[data-news-done]").bottom, scrolls: el.scrollHeight > el.clientHeight };
    });
    assert.equal(sz.done, 34, "Done keeps its height");
    assert.ok(sz.title >= 18 && sz.back >= 14 && sz.line >= 15, "the header keeps its size: " + JSON.stringify(sz));
    assert.ok(sz.doneB <= sz.boxB, "Done inside the box");
    assert.equal(sz.scrolls, false, "only the list scrolls, not the box");
    assert.ok(await box.locator("[data-news-done]").isVisible());
    // Scrolled to the end: the oldest version is in view.
    await box.locator(".aul").evaluate((el) => { el.scrollTop = el.scrollHeight; }); await p.waitForTimeout(100);
    const last = ALL[ALL.length - 1].version;
    const inView = await box.evaluate((el, v) => { const l = el.querySelector(".aul").getBoundingClientRect(), r = el.querySelector('[data-ver-row="' + v + '"]').getBoundingClientRect(); return r.top >= l.top - 1 && r.bottom <= l.bottom + 1; }, last);
    assert.ok(inView, "the oldest version in view at the end of the list");
    assert.deepEqual(p.errors, []);
  });
}

async function shot2(p, name) {
  mkdirSync(ALLUPD_SHOTS, { recursive: true });
  await p.evaluate(() => { document.documentElement.style.background = "#3a4250"; document.getElementById("note").style.visibility = "hidden"; });
  await p.screenshot({ path: join(ALLUPD_SHOTS, name) });
}
