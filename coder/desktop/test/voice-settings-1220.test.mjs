// SETTINGS IN THE VOICE VIEW (owner, 2026-12-20: "2 things to move to the command center instead of coder, the language and
// the colors, meaning the dark and light thing ... in the settings in command center"): a gear above Profile in the voice
// view's menu opens little floating tabs, "Appearance  Light ›" (a column Light, Dark) and "Language  English ›" (a column of
// the dictation languages that scrolls). Chosen there, Coder's window changes at once (look.js, voice:look) and Space
// dictation uses the language; Coder's Settings in the desktop app no longer has the Theme row or the Dictation language row
// (the website in a browser keeps both). Fakes only, no paid call. VOICE_SET_SHOTS=<dir> saves screenshots.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname, extname } from "node:path";
import { mkdirSync, readFileSync, existsSync, statSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import vm from "node:vm";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const SHOTS = process.env.VOICE_SET_SHOTS || "";
const src = (f) => readFileSync(join(here, "..", f), "utf8");
const PUB = join(here, "..", "..", "public") + "/";
const LK = require("../look.js");
const CW = require("../coder-window.js");

const withPw = (name, fn) => test(name, { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try { await fn(b); } finally { await b.close(); }
});

test("VS1 look.js: the page's own values until one is chosen here; a choice is kept, sent to Coder's page, and wins after", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "look-")), "look.json");
  const pushed = [];
  let page = { theme: "dark", language: "fr" };
  const L = LK.makeLook({ file, ask: async () => page, push: (v) => { pushed.push(v); return true; } });
  let v = await L.get();
  assert.equal(v.theme, "dark"); assert.equal(v.language, "fr");
  assert.deepEqual(v.themes.map((t) => t.name), ["Light", "Dark"]);
  assert.equal(v.langs.length, 20);
  assert.deepEqual(L.saved(), {}, "nothing kept yet");
  v = await L.set({ theme: "light" });
  assert.equal(v.theme, "light"); assert.equal(v.language, "fr", "the page's language kept with it");
  assert.deepEqual(pushed, [{ theme: "light", language: "fr" }], "told to Coder's page at once");
  page = { theme: "dark", language: "de" }; // (the page's own copy no longer counts)
  v = await L.get();
  assert.equal(v.theme, "light"); assert.equal(v.language, "fr");
  v = await L.set({ language: "ja" });
  assert.equal(v.language, "ja");
  assert.deepEqual(pushed.at(-1), { theme: "light", language: "ja" });
  // (Kept on disk: a new start reads it.)
  const L2 = LK.makeLook({ file, ask: async () => null });
  assert.deepEqual(L2.saved(), { theme: "light", language: "ja" });
  // Only known values.
  const bad = await L.set({ theme: "purple", language: "xx" });
  assert.ok(bad.error);
  assert.deepEqual(LK.clean({ theme: "dark", language: "klingon", other: 1 }), { theme: "dark" });
  // Coder closed (no page): the defaults, and a choice is still kept for when it opens.
  const L3 = LK.makeLook({ file: join(mkdtempSync(join(tmpdir(), "look-")), "look.json"), ask: () => null, push: () => false });
  assert.deepEqual([(await L3.get()).theme, (await L3.get()).language], ["light", "en"]);
  assert.equal((await L3.set({ theme: "dark" })).theme, "dark");
  assert.deepEqual(L3.saved(), { theme: "dark", language: "en" });
});

test("VS2 the same languages as Coder's dictation; the app's wiring (only the voice view sets, the page reads; packed)", () => {
  const box = { window: {} };
  vm.runInNewContext(readFileSync(PUB + "coder-voice.js", "utf8"), box);
  const page = (box.window.CoderVoice || box.CoderVoice || {}).LANGS;
  assert.ok(Array.isArray(page) && page.length, "coder-voice.js's LANGS read");
  assert.deepEqual(LK.LANGS, JSON.parse(JSON.stringify(page)));
  const m = src("main.js");
  assert.match(m, /ipcMain\.handle\("voice:look", voiceOnly\(/);
  assert.match(m, /ipcMain\.handle\("voice:setLook", voiceOnly\(/);
  assert.match(m, /ipcMain\.handle\("voice:pageLook", allowed\(/);
  assert.match(m, /win\.webContents\.send\("voice:look", v\)/);
  assert.match(m, /voicePage\.ask\("look", \{\}\)/);
  assert.match(src("voice-preload.js"), /look: \(\) => ipcRenderer\.invoke\("voice:look"\)/);
  assert.match(src("voice-preload.js"), /setLook: \(o\) => ipcRenderer\.invoke\("voice:setLook"/);
  assert.match(src("preload.js"), /look: \(\) => ipcRenderer\.invoke\("voice:pageLook"\)/);
  assert.match(src("preload.js"), /onLook: \(fn\)/);
  assert.ok(JSON.parse(src("package.json")).build.files.includes("look.js"), "look.js packed");
  // (No native title tooltips in the menu: data-tip.)
  assert.match(src("voice-overlay.js"), /railBtn\("settings", GEAR_IC, "Settings"\)/);
  assert.doesNotMatch(src("voice-panels.js"), /\btitle="/);
});

// ── THE VOICE VIEW ──
const fakes = () => {
  const noop = () => {};
  window.__log = [];
  const LANGS = [["cs", "Czech"], ["da", "Danish"], ["nl", "Dutch"], ["en", "English"], ["fr", "French"], ["de", "German"], ["el", "Greek"], ["hi", "Hindi"], ["id", "Indonesian"], ["it", "Italian"], ["ja", "Japanese"], ["ko", "Korean"], ["no", "Norwegian"], ["pl", "Polish"], ["pt", "Portuguese"], ["ru", "Russian"], ["es", "Spanish"], ["sv", "Swedish"], ["tr", "Turkish"], ["uk", "Ukrainian"]];
  let look = { theme: "light", language: "en", themes: [{ id: "light", name: "Light" }, { id: "dark", name: "Dark" }], langs: LANGS.map(([id, name]) => ({ id, name })) };
  const cc = { mode: "limited", apps: ["Figma"], blocked: [], platform: "darwin", access: true, screen: "granted", supported: true };
  window.voiceApp = {
    state: async () => ({ tools: [{ name: "type2" }] }), set: async () => ({}), setPick: async () => ({}), interactive: noop, token: async () => null, tool: async () => "{}", tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [], onOpen: noop, onClosing: noop, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop, chats: async () => ({ chats: [] }), switchTo: async () => ({}),
    computerSettings: async () => cc, computerSave: async (o) => ({ ...cc, ...o }), computerIcon: async (n) => ({ name: n, icon: "" }),
    profile: async () => ({ name: "chris", email: "chris@example.com", photo: "", plan: "Free while testing", letter: "C" }), twoFactor: async () => ({ on: false }),
    look: async () => look,
    setLook: async (o) => { window.__log.push(["setLook", JSON.parse(JSON.stringify(o))]); look = { ...look, ...o }; return look; },
    account: { signOut: async () => true },
  };
  window.WebSocket = class { send() {} close() {} };
};
const PICK = { model: "grok", effort: "medium", mode: "auto", models: [{ id: "grok", name: "Grok 4.7", efforts: ["low", "medium", "high"] }] };
async function openVoice(b, width, height, coder = null) {
  const p = await b.newPage({ viewport: { width, height }, deviceScaleFactor: SHOTS ? 2 : 1 });
  p.errors = [];
  p.on("pageerror", (e) => p.errors.push(String(e)));
  await p.addInitScript(fakes);
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await p.waitForFunction(() => !!window.VoiceOverlay);
  await p.evaluate(([pick, coder]) => {
    localStorage.clear();
    window.VoiceOverlay.show({ tools: [{ name: "type2" }], pick, target: { chat: "c1", title: "Settings test" }, settings: { voice: "eve", voiceModel: "grok-voice-3.0", speed: 1, volume: 80 }, mic: "allowed", ...(coder ? { coder } : {}) });
    if (coder) window.VoiceOverlay.drawCoder();
  }, [PICK, coder]);
  await p.waitForTimeout(500);
  return p;
}
const away = async (p) => { const v = p.viewportSize(); await p.mouse.move(v.width - 30, 30); await p.waitForTimeout(400); };
const texts = (p, sel) => p.$$eval(sel, (x) => x.map((e) => (e.children.length ? [...e.children].map((c) => c.textContent.trim()).join(" ") : e.textContent).replace(/\s+/g, " ").trim()));
const floorOf = (p) => p.evaluate(() => Math.min(...["wave", "left", "right"].map((id) => document.getElementById(id).getBoundingClientRect()).filter((r) => r.height).map((r) => r.top)));
const boxes = (p) => p.evaluate(() => [...document.querySelectorAll("#rail .rp[data-lv]")].map((e) => { const r = e.getBoundingClientRect(); return { panel: e.dataset.panel, x: r.left, y: r.top, b: r.bottom, r: r.right }; }));
const shot = async (p, name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: join(SHOTS, name + ".png") }); } };

withPw("VS3 the gear sits above Profile (below the update icon); pointing shows Appearance › and Language ›; tooltips are data-tip", async (b) => {
  const p = await openVoice(b, 1440, 900);
  const order = await p.$$eval("#rail .rc > *", (x) => x.map((e) => e.dataset.rail || e.className));
  const gi = order.indexOf("settings");
  assert.ok(gi > 0, "the Settings icon is in the menu");
  assert.equal(order[gi + 1], "profile", "right above Profile");
  assert.ok(order.indexOf("screen") < gi, "below Screen control (and the update icon when there is one)");
  const g = p.locator('[data-rail="settings"]');
  assert.equal(await g.getAttribute("data-tip"), "Settings");
  assert.equal(await g.getAttribute("title"), null, "no native title");
  assert.equal(await g.locator("svg").count(), 1, "a gear icon");
  await away(p);
  await p.hover('[data-rail="settings"]'); await p.waitForTimeout(300);
  assert.deepEqual(await texts(p, '#rail .rp[data-panel="settings"] .tab'), ["Appearance Light ›", "Language English ›"]);
  // Small floating tabs, never a big window.
  const t = await p.locator('#rail .rp[data-panel="settings"] .tab').first().boundingBox();
  assert.ok(t.height <= 48 && t.width < 320, "a small tab");
  // Leaving the menu closes it; a click keeps it.
  await away(p);
  assert.equal(await p.locator('#rail .rp[data-panel="settings"]').count(), 0, "pointing away closes it");
  await p.click('[data-rail="settings"]'); await p.waitForTimeout(200);
  await away(p);
  assert.equal(await p.locator('#rail .rp[data-panel="settings"]').count(), 1, "a click keeps it");
  await shot(p, "settings-open");
  await p.keyboard.press("Escape");
  assert.equal(await p.locator('#rail .rp[data-panel="settings"]').count(), 0, "Esc closes it");
  assert.deepEqual(p.errors, []);
});

withPw("VS4 Appearance › opens Light and Dark (the one in use ✓); Dark is sent to the app and shown at once; Language › lists the languages, scrolls, and sets one", async (b) => {
  const p = await openVoice(b, 1440, 900);
  await away(p);
  await p.click('[data-rail="settings"]'); await p.waitForTimeout(200);
  await p.hover('#rail [data-sub="appearance"]'); await p.waitForTimeout(250);
  assert.deepEqual(await texts(p, '#rail .rp[data-panel="appearance"] .tab'), ["Light ✓", "Dark"]);
  assert.equal(await p.getAttribute('#rail [data-theme="light"]', "aria-checked"), "true");
  await shot(p, "settings-appearance");
  await p.click('#rail [data-theme="dark"]'); await p.waitForTimeout(250);
  assert.deepEqual(await p.evaluate(() => window.__log), [["setLook", { theme: "dark" }]]);
  assert.deepEqual(await texts(p, '#rail .rp[data-panel="appearance"] .tab'), ["Light", "Dark ✓"]);
  assert.match((await texts(p, '#rail [data-sub="appearance"]'))[0], /Appearance Dark/);
  // Choosing the one in use again sends nothing.
  await p.click('#rail [data-theme="dark"]'); await p.waitForTimeout(150);
  assert.equal((await p.evaluate(() => window.__log)).length, 1);
  // Language.
  await p.hover('#rail [data-sub="language"]'); await p.waitForTimeout(250);
  assert.equal(await p.locator('#rail .rp[data-panel="appearance"]').count(), 0, "one column at a time");
  const names = await texts(p, '#rail .rp[data-panel="language"] [data-lang]');
  assert.equal(names.length, 20);
  assert.ok(names.includes("English ✓") && names.includes("Japanese"));
  const l = await p.evaluate(() => { const e = document.querySelector('#rail [data-keep="ll"]'); return { sh: e.scrollHeight, ch: e.clientHeight, ov: getComputedStyle(e).overflowY }; });
  assert.ok(l.sh > l.ch + 40 && l.ov === "auto", "the list scrolls");
  await shot(p, "settings-language");
  await p.locator('#rail [data-lang="ja"]').scrollIntoViewIfNeeded();
  await p.click('#rail [data-lang="ja"]'); await p.waitForTimeout(250);
  assert.deepEqual((await p.evaluate(() => window.__log)).at(-1), ["setLook", { language: "ja" }]);
  assert.equal(await p.getAttribute('#rail [data-lang="ja"]', "aria-checked"), "true");
  assert.match((await texts(p, '#rail [data-sub="language"]'))[0], /Language Japanese/);
  // Opened again, the chosen language is scrolled into view.
  await p.keyboard.press("Escape"); await away(p);
  await p.click('[data-rail="settings"]'); await p.waitForTimeout(150);
  await p.hover('#rail [data-sub="language"]'); await p.waitForTimeout(250);
  const inView = await p.evaluate(() => { const l = document.querySelector('#rail [data-keep="ll"]'), on = l.querySelector('[aria-checked="true"]'); const a = l.getBoundingClientRect(), o = on.getBoundingClientRect(); return o.top >= a.top - 1 && o.bottom <= a.bottom + 1; });
  assert.ok(inView, "Japanese in view");
  assert.deepEqual(p.errors, []);
});

withPw("VS5 the panels fit on the screen, above the bottom controls and clear of Coder's window (its default place; a wide one at 1440x900), at 1440x900 and 1280x720", async (b) => {
  for (const [w, h, wide] of [[1440, 900, false], [1440, 900, true], [1280, 720, false]]) {
    const rect = wide ? { x: Math.round(w * 0.42), y: 48, width: Math.round(w * 0.54), height: Math.round(h * 0.7) } : CW.defaultBounds({ x: 0, y: 0, width: w, height: h });
    const coder = { state: "open", glow: "", logo: null, rect };
    const p = await openVoice(b, w, h, coder);
    const floor = await floorOf(p);
    for (const sub of ["appearance", "language"]) {
      await away(p);
      await p.hover('[data-rail="settings"]'); await p.waitForTimeout(250);
      await p.hover('#rail [data-sub="' + sub + '"]'); await p.waitForTimeout(250);
      const bs = await boxes(p);
      assert.equal(bs.length, 2, w + "x" + h + " " + sub + ": both columns open");
      for (const x of bs) {
        const what = w + "x" + h + " " + sub + " → " + x.panel;
        assert.ok(x.y >= 0 && x.b <= floor - 11, what + ": above the bottom controls (" + Math.round(x.b) + " vs " + Math.round(floor) + ")");
        assert.ok(x.x >= 0 && x.r <= w, what + ": inside sideways");
        const c = coder.rect;
        assert.ok(x.r <= c.x || x.x >= c.x + c.width || x.b <= c.y || x.y >= c.y + c.height, what + ": clear of Coder's window");
      }
      if (w === 1440 && !wide && sub === "language") await shot(p, "settings-language-with-coder");
    }
    assert.deepEqual(p.errors, []);
    await p.close();
  }
});

// ── CODER'S PAGE ──
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
async function openPage(b, { desktop = false, look = {}, at = "/" } = {}) {
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', name: () => 'Ana', provider: () => 'email', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => true, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", colorScheme: "light", deviceScaleFactor: SHOTS ? 2 : 1 });
  if (desktop) await ctx.addInitScript((look) => {
    window.__replies = {};
    window.gofartherDesktop = { voice: { onCmd: (fn) => { window.__cmd = fn; return () => {}; }, reply: async (id, v) => { window.__replies[id] = v; return true; }, event: async () => true, show: async () => true, settings: async () => ({}), save: async () => ({}), look: async () => look, onLook: (fn) => { window.__look = fn; return () => {}; } } };
  }, look);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(({ "GET /api/coder/projects": { projects: [] }, "GET /api/coder/github": { connected: false }, "GET /api/coder/settings": { prefs: {} } })[m + " " + u.pathname] || {}) });
    const file = join(PUB, u.pathname === "/" || /^\/(settings|appearance)(\/|$)/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto("https://gofarther.test" + at, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#cdSidePlugins:not([disabled])", { timeout: 15000 });
  return { page, errors, ctx };
}
const openGeneral = async (page) => {
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:settings")));
  await page.waitForSelector(".cd-set-page", { timeout: 15000 });
  if (!(await page.$(".cd-set-page .cd-settings #cdSetStop"))) await page.click('.ac-row[data-ac="settings"]');
  await page.waitForSelector(".cd-set-page .cd-settings #cdSetStop", { timeout: 15000 });
};

withPw("VS6 Coder's Settings in the desktop app has no Theme row and no Dictation language row; the website keeps both; /appearance still opens Settings", async (b) => {
  const web = await openPage(b);
  // (Appearance and Voice are pages of their own since 2026-12-26.)
  const to = async (page, k, sel) => { await openGeneral(page); await page.evaluate((x) => window.CoderPage.open(x), k); await page.waitForSelector(".cd-set-page " + sel); };
  await to(web.page, "appearance", "#cdSetTheme");
  assert.equal(await web.page.locator("#cdSetTheme").count(), 1, "the website: Theme");
  await to(web.page, "voice", '[data-voice-set="language"]');
  assert.equal(await web.page.locator('[data-voice-set="language"]').count(), 1, "the website: Dictation language");
  await web.ctx.close();
  const d = await openPage(b, { desktop: true });
  await openGeneral(d.page);
  assert.equal(await d.page.locator("#cdSetTheme").count(), 0, "no Theme row");
  assert.equal(await d.page.locator("#cdSetAppearHead").count(), 0, "no Appearance heading");
  await d.page.evaluate(() => window.CoderPage.open("general")); await d.page.waitForSelector('.ac-row[data-ac="voice"]');
  assert.equal(await d.page.locator('.ac-row[data-ac="appearance"]').count(), 0, "no Appearance row in General");
  await to(d.page, "voice", '[data-voice-set="enabled"]');
  assert.equal(await d.page.locator('[data-voice-set="language"]').count(), 0, "no Dictation language row");
  assert.equal(await d.page.locator('[data-voice-set="enabled"]').count(), 1, "the other dictation rows stay");
  assert.doesNotMatch(await d.page.textContent(".cd-settings"), /Dictation language|Theme/);
  assert.deepEqual(d.errors, []);
  await d.ctx.close();
  const o = await openPage(b, { desktop: true, at: "/appearance" });
  await o.page.waitForSelector(".cd-set-page .cd-settings", { timeout: 15000 });
  assert.equal(new URL(o.page.url()).pathname, "/settings/appearance"); assert.equal(await o.page.locator("#cdSetTheme").count(), 0);
  assert.deepEqual(o.errors, []);
  await o.ctx.close();
});

withPw("VS7 Coder's page takes the voice view's choice: on opening, and at once on a change (dark or light, the dictation language), saved its usual way; it answers 'look'", async (b) => {
  const { page, errors, ctx } = await openPage(b, { desktop: true, look: { language: "de" } });
  await page.waitForFunction(() => typeof window.__look === "function" && typeof window.__cmd === "function");
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("gf_voice") || "{}").language === "de");
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "light");
  // The voice view's "look" question: the page's own values.
  await page.evaluate(() => window.__cmd({ id: "v1", op: "look", args: {} }));
  await page.waitForFunction(() => "v1" in window.__replies);
  assert.deepEqual(await page.evaluate(() => window.__replies.v1), { theme: "light", language: "de" });
  // Dark chosen in the voice view: this window turns dark at once.
  await page.evaluate(() => window.__look({ theme: "dark", language: "ja" }));
  const st = await page.evaluate(() => ({ theme: document.documentElement.dataset.theme, saved: localStorage.getItem("gf_theme"), css: (document.getElementById("gfDarkCss") || document.querySelector('link[href="/coder-dark.css"]') || {}).media, lang: window.CoderVoice.settings().language }));
  assert.deepEqual(st, { theme: "dark", saved: "dark", css: "all", lang: "ja" });
  await page.waitForTimeout(300);
  await shot(page, "coder-dark");
  // And back to Light; an unknown value changes nothing.
  await page.evaluate(() => window.__look({ theme: "light", language: "xx" }));
  assert.deepEqual(await page.evaluate(() => [document.documentElement.dataset.theme, localStorage.getItem("gf_theme"), window.CoderVoice.settings().language]), ["light", null, "ja"]);
  assert.deepEqual(errors, []);
  await ctx.close();
});
