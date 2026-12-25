// THE PAGE, 2026-12-18: answers' bare addresses stop before a `code` span or a [link](…) that follows them; a step's verb is
// shown as text; the comment chip and the browser's address bar use no emoji; "Check your email" wraps a long address at
// 390px; /docs follows the Dark theme; the chat head's buttons stay on one line.
// PAGEFIX_SHOTS=<folder> also saves screenshots.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";

const PUB = new URL("../public/", import.meta.url).pathname;
const ui = readFileSync(PUB + "coder.js", "utf8");
const appCss = readFileSync(PUB + "app.css", "utf8");
const coderCss = readFileSync(PUB + "coder.css", "utf8");
const docsHtml = readFileSync(PUB + "docs.html", "utf8");
const docsCss = readFileSync(PUB + "docs.css", "utf8");
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const SHOTS = process.env.PAGEFIX_SHOTS || "";
const shot = async (page, name) => { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + ".png") }); };

// inline() and esc() taken out of coder.js and run as they are.
function loadInline() {
  const src = (re) => { const m = re.exec(ui); assert.ok(m, String(re)); return m[0]; };
  const esc = src(/\n  const esc = [^\n]*\n|\n  function esc\([\s\S]*?\n  \}\n/);
  const inline = src(/\n  function inline\(s\) \{[\s\S]*?\n  \}\n/);
  const ctx = {};
  vm.runInNewContext(esc + inline + "\nthis.inline = inline;", ctx);
  return ctx.inline;
}

test("PF1 a bare address followed by `code` or a [link](…) keeps what follows, and no NUL reaches the page", () => {
  const inline = loadInline();
  const a = inline("https://example.com/api`v2`");
  assert.equal(a, '<a href="https://example.com/api" target="_blank" rel="noopener">https://example.com/api</a><code>v2</code>');
  const b = inline("see https://example.com/x[docs](https://example.com/docs) now");
  assert.match(b, /<a href="https:\/\/example\.com\/x" [^>]*>https:\/\/example\.com\/x<\/a><a href="https:\/\/example\.com\/docs" [^>]*>docs<\/a> now$/);
  for (const s of [a, b, inline("https://a.dev/`x`/https://b.dev/`y`"), inline("odd \u00000\u0000 text `c`")]) assert.ok(!s.includes("\u0000"), JSON.stringify(s));
  assert.equal(inline("odd \u00000\u0000 text"), "odd 0 text", "the text's own NULs are dropped, not read as marks");
  // (What worked before still does.)
  assert.equal(inline("go to https://example.com."), 'go to <a href="https://example.com" target="_blank" rel="noopener">https://example.com</a>.');
  assert.equal(inline("**bold** and `a<b`"), "<b>bold</b> and <code>a&lt;b</code>");
  assert.match(inline("[[1]](https://example.com/s)"), /^<a class="cd-cite" href="https:\/\/example\.com\/s"/);
});

test("PF2 the chat's own words carry no emoji: the comment chip has no mark, the address bar's lock is the icon set's", () => {
  assert.doesNotMatch(ui, /'">💬 '/);
  assert.doesNotMatch(ui, /'🔒'/);
  assert.match(ui, /ICON\.lock\.replace\('width="26" height="26"', 'width="12" height="12"'\)/);
  // (Outside comments, coder.js has no emoji left.)
  const code = ui.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:'"\\])\/\/.*$/, "$1")).join("\n");
  assert.doesNotMatch(code, /[\u{1F300}-\u{1FAFF}]/u);
});

test("PF3 the CSS: the sign-in card wraps a long address, the chat head's buttons do not wrap, /docs loads the theme and has dark rules", () => {
  assert.match(appCss, /\.gf-sub \{[^}]*overflow-wrap: anywhere;/);
  assert.match(coderCss, /#gfApp \.cd-head \.cd-hbtn \{ white-space: nowrap; \}/);
  assert.match(docsHtml, /<link rel="stylesheet" href="\/docs\.css" \/>[\s\S]*<script src="\/theme-boot\.js"><\/script>\n<\/head>/);
  for (const sel of ["body", ".dc-top", ".dc-nav a", ".dc-open", "code"]) assert.ok(docsCss.includes('html[data-theme="dark"] ' + sel + " {"), sel);
});

// ── In Chromium ────────────────────────────────────────────────────────────────────────────────────────────────────────
const ORIGIN = "https://gofarther.test";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH_IN = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const AUTH_OUT = "window.Auth = { isSignedIn: () => false, accessToken: async () => '', proof: () => '', email: () => '', end: () => {}, justEnded: () => false, refresh: async () => '', signOut: async () => true, sendCode: async () => ({ type: 'email' }), cleanEmail: (e) => String(e || '').trim().toLowerCase(), verifyCode: async () => ({}), oauthStart: async () => '/', oauthClaim: async () => ({}) };";

async function open(browser, { auth = AUTH_IN, api = () => ({}), width = 1100, height = 820, dark = false, at = "/" } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block", deviceScaleFactor: SHOTS ? 2 : 1 });
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route(ORIGIN + "/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: auth });
    if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(api(route.request().method() + " " + u.pathname) || {}) });
    const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname === "/docs" ? "docs.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto(ORIGIN + at, { waitUntil: "domcontentloaded" });
  return { page, ctx, errors };
}

test("PF4 in the browser: a step's verb with markup shows as text and runs nothing; an answer's bare address keeps the `code` after it", skip, async () => {
  const browser = await chromium.launch();
  try {
    const at = Date.now();
    const VERB = '<img src=x onerror="window.__ran=1">Fetched';
    const project = { id: "c1", title: "Look up", repo: "isibi/app", base: "main", branch: "main", status: "idle", mode: "default", turn: 1, at };
    const events = [
      { type: "user", text: "Look it up.", at },
      { type: "bash", id: "s1", tool: "web_fetch", verb: VERB, command: "https://example.com/", at },
      // (No result: a step cut off is drawn on its own row, as cmdHTML draws it, not folded into a summary.)
      { type: "text", text: "The new address is https://example.com/api`v2` and the guide is https://example.com/g[here](https://example.com/h).", at },
    ];
    const api = (k) => ({
      "GET /api/coder/github": { connected: true, login: "ana" },
      "GET /api/coder/projects": { projects: [project] },
      "GET /api/coder/projects/c1": { project, events, queue: [] },
      "GET /api/coder/projects/c1/state": { running: false, events: [], next: events.length, project: { ...project, now: Date.now() } },
      "GET /api/coder/settings": { prefs: {} },
    })[k];
    const { page, ctx, errors } = await open(browser, { api, at: "/" });
    await page.waitForSelector(".cd-cmd-verb", { timeout: 15000 });
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.__ran), undefined, "the verb's markup did not run");
    assert.equal(await page.locator(".cd-cmd-verb img").count(), 0);
    assert.match(await page.locator(".cd-cmd-verb").first().innerText(), /<img src=x onerror="window\.__ran=1">Fetched/);
    const html = await page.evaluate(() => document.querySelector(".cd-chat, #cdChat, main").innerHTML);
    assert.ok(!html.includes("\u0000"), "no NUL in the page");
    assert.equal(await page.locator('a[href="https://example.com/api"]').count(), 1);
    assert.equal(await page.locator("code", { hasText: /^v2$/ }).count(), 1, "the `v2` after the address is kept");
    assert.equal(await page.locator('a[href="https://example.com/h"]', { hasText: "here" }).count(), 1, "the [link] after the address is kept");
    await shot(page, "step-verb-and-answer");
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});

test("PF5 in the browser at 390px: \"Check your email\" with a long address stays inside the card and the page does not scroll sideways", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { page, ctx, errors } = await open(browser, { auth: AUTH_OUT, width: 390, height: 844 });
    await page.waitForSelector("#lpSignin");
    await page.click("#lpSignin");
    await page.waitForSelector("#gfMail:visible");
    await page.fill("#gfMail", "someone.with.a.really.long.address.for.work.and.more@a-very-long-company-domain-name.example.com");
    await page.click("#gfGo");
    await page.waitForFunction(() => /Check your email/.test(document.getElementById("gfTitle").textContent));
    const m = await page.evaluate(() => { const c = document.getElementById("gfForm").getBoundingClientRect(), s = document.getElementById("gfSub").getBoundingClientRect(); return { sw: document.documentElement.scrollWidth, iw: window.innerWidth, cardR: c.right, subR: s.right }; });
    assert.ok(m.sw <= m.iw, "no sideways scroll: " + JSON.stringify(m));
    assert.ok(m.subR <= m.cardR + 0.5 && m.cardR <= m.iw + 0.5, "the line stays in the card: " + JSON.stringify(m));
    await shot(page, "signin-390");
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});

test("PF6 in the browser: /docs is light by default and dark when this device chose Dark", skip, async () => {
  const browser = await chromium.launch();
  try {
    for (const dark of [false, true]) {
      const { page, ctx, errors } = await open(browser, { at: "/docs", dark, width: 1100, height: 760 });
      await page.waitForSelector(".dc-main");
      const c = await page.evaluate(() => ({ theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor, fg: getComputedStyle(document.body).color, top: getComputedStyle(document.querySelector(".dc-top")).backgroundColor }));
      if (dark) assert.deepEqual(c, { theme: "dark", bg: "rgb(43, 42, 39)", fg: "rgb(235, 237, 239)", top: "rgb(37, 37, 37)" });
      else assert.deepEqual(c, { theme: "light", bg: "rgb(250, 249, 247)", fg: "rgb(13, 27, 42)", top: "rgb(255, 255, 255)" });
      await shot(page, "docs-" + (dark ? "dark" : "light"));
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await browser.close(); }
});

test("PF7 in the browser at 390px: a head button such as \"Open in ▾\" stays on one line", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { page, ctx } = await open(browser, { width: 390, height: 844, api: (k) => ({ "GET /api/coder/projects": { projects: [] }, "GET /api/coder/settings": { prefs: {} } })[k] });
    await page.waitForSelector("#gfApp .cd-head", { timeout: 15000 });
    const r = await page.evaluate(() => {
      const head = document.querySelector("#gfApp .cd-head");
      const b = document.createElement("button");
      b.type = "button"; b.className = "cd-hbtn"; b.textContent = "Open in ▾";
      for (let i = 0; i < 6; i++) head.appendChild(b.cloneNode(true));
      const all = [...head.querySelectorAll(".cd-hbtn")].slice(-6);
      return all.map((x) => ({ h: x.getBoundingClientRect().height, lh: parseFloat(getComputedStyle(x).lineHeight) || 18, ws: getComputedStyle(x).whiteSpace }));
    });
    for (const x of r) { assert.equal(x.ws, "nowrap"); assert.ok(x.h < 2 * x.lh + 2, JSON.stringify(x)); }
    await ctx.close();
  } finally { await browser.close(); }
});
