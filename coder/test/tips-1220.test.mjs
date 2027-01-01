// NO BLACK SYSTEM LABELS IN CODER'S PAGE (owner-approved fix, 2026-12-20, found live in the desktop app: hovering the 5% context
// circle under the message box showed the system's black "How full this chat is" label). The page's buttons and controls carry no
// `title`: their words are in `data-tip` (and in aria-label where the control has no words of its own), and the page shows them
// in a small label of its own, light or dark, after a short wait on hover (coder.js setTip, coder.css .cd-tipbox). The desktop
// app and the website show the same page, so this covers both.
//   TP-1 the sources: no `title=` on an element in coder.js, coder-plugins.js and index.html but frames'; one helper; the label's
//        style in both themes
//   TP-2 in a browser, light and dark: the chat, the sidebar and Settings have no interactive element with a `title`; hovering the
//        context circle shows the page's own label "How full this chat is" (not at once: after a short wait), under or above the
//        circle, inside the window, light (or dark); moving away hides it; a `title` set later by any code is turned into a
//        label too; an icon-only button gets its words as aria-label. TIPS_SHOTS=<folder> keeps a screenshot of each.
// No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, statSync, readFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const PUB = new URL("../public/", import.meta.url).pathname;
const read = (f) => readFileSync(path.join(PUB, f), "utf8");
const JS = read("coder.js"), CSS = read("coder.css"), DARK = read("coder-dark.css");
const SHOTS = process.env.TIPS_SHOTS || "";

test("TP-1 the sources: no title on the page's elements (frames keep theirs), one helper, the label in both themes", () => {
  for (const f of ["coder.js", "coder-plugins.js", "index.html"]) {
    const s = read(f);
    for (const m of s.matchAll(/ title=\\?["']/g)) {
      const tag = /<([a-zA-Z]+)[^<]*$/.exec(s.slice(Math.max(0, m.index - 2000), m.index));
      assert.ok(tag && tag[1].toLowerCase() === "iframe", f + ": a title on <" + (tag ? tag[1] : "?") + "> near " + JSON.stringify(s.slice(m.index - 80, m.index + 30)));
    }
  }
  // (Elements' titles set in code go through setTip; only frames keep a .title.)
  // (Elements' titles set in code go through setTip; what is left is frames (f, frame) and data (chats, groups, the Browser's state).)
  for (const m of JS.matchAll(/\b([A-Za-z]+)\.title = /g)) assert.ok(["f", "frame", "B", "g", "w", "project", "br"].includes(m[1]), "an element's title set in code: " + JS.slice(m.index - 40, m.index + 40));
  assert.match(JS, /const setTip = \(\(\) => \{/);
  assert.match(JS, /window\.CoderTip = set;/);
  assert.match(JS, /attributeFilter: \['title'\]/);
  assert.match(JS, /const KEEP = \/\^\(IFRAME\|FRAME\|/);
  assert.ok(JS.includes("data-tip=\"' + CTX_T + '\"") && JS.includes("CTX_T = 'How full this chat is'"));
  assert.match(CSS, /\n\.cd-tipbox \{ position: fixed;[^}]*background: #ffffff;[^}]*pointer-events: none;/);
  assert.match(DARK, /\n\.cd-tipbox \{ background: #2[0-9a-f]{5};/, "the dark sheet has the label in the dark page's colours");
});

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const at = Date.now();
const ctx = { model: "grok-4.7", window: 500000, used: 25000, buffer: 33000, free: 500000 - 33000 - 25000, autoPct: 93, parts: [{ name: "System prompt", tokens: 3400 }, { name: "Messages", tokens: 21600 }], level: "ok", warning: "" };
const project = { id: "c1", title: "Shop fixes", status: "idle", mode: "auto", local: true, turn: 1, at, context: ctx };
const events = [{ type: "user", text: "Add rate limiting to the upload route", at }, { type: "text", text: "Added a limiter and four tests.", at }, { type: "done", at }];
const ORIGIN = "https://gofarther.test";
async function open(browser, { dark = false, width = 1280, height = 820 } = {}) {
  const api = (m, p) => ({
    "GET /api/coder/github": { connected: true, login: "ana" },
    "GET /api/coder/projects": { projects: [project] },
    ["GET /api/coder/projects/" + project.id]: { project, events, queue: [] },
    "GET /api/coder/settings": { prefs: {} },
  }[m + " " + p] || {});
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const c = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, serviceWorkers: "block", colorScheme: dark ? "dark" : "light" });
  if (dark) await c.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
  const page = await c.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route(ORIGIN + "/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(api(m, u.pathname)) });
    const file = path.join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#cdCtxChip", { timeout: 15000 });
  await page.waitForTimeout(300);
  return { page, c, errors };
}
/** Interactive elements (and anything focusable or clickable-looking) that still carry a title; frames and SVG left out. */
const titled = (page) => page.evaluate(() => Array.from(document.querySelectorAll("[title]"))
  .filter((e) => e.namespaceURI === "http://www.w3.org/1999/xhtml" && !/^(IFRAME|FRAME)$/.test(e.tagName))
  .map((e) => e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + "." + String(e.className || "").split(" ")[0] + " " + JSON.stringify(e.getAttribute("title"))));
const tipLook = (page) => page.evaluate(() => {
  const b = document.querySelector(".cd-tipbox"), chip = document.getElementById("cdCtxChip");
  if (!b) return { shown: false };
  const cs = getComputedStyle(b), r = b.getBoundingClientRect(), c = chip.getBoundingClientRect();
  return { shown: b.classList.contains("show") && cs.visibility === "visible", text: b.textContent, bg: cs.backgroundColor, color: cs.color, inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, near: Math.abs((r.left + r.right) / 2 - (c.left + c.right) / 2) < 200 && (r.top >= c.bottom - 1 || r.bottom <= c.top + 1) };
});

for (const dark of [false, true]) {
  test("TP-2 in a browser (" + (dark ? "dark" : "light") + "): no title in the chat, the sidebar and Settings; the context circle gets the page's own label", { skip: !chromium && "playwright not installed", timeout: 90000 }, async () => {
    const browser = await chromium.launch();
    try {
      const { page, errors } = await open(browser, { dark });
      // The chat and the sidebar.
      assert.deepEqual(await titled(page), [], "nothing in the chat or the sidebar has a title");
      // The context circle: no label at once; the page's own after the wait, not the system's.
      const chip = await page.$("#cdCtxChip");
      assert.equal(await chip.getAttribute("title"), null);
      assert.equal(await chip.getAttribute("data-tip"), "How full this chat is");
      await chip.hover();
      await page.waitForTimeout(120);
      assert.equal((await tipLook(page)).shown, false, "not at once");
      await page.waitForFunction(() => { const b = document.querySelector(".cd-tipbox"); return b && b.classList.contains("show"); }, null, { timeout: 3000 });
      await page.waitForTimeout(200);
      const t = await tipLook(page);
      assert.equal(t.text, "How full this chat is");
      assert.ok(t.inside, "inside the window");
      assert.ok(t.near, "under or above the circle");
      if (dark) { assert.equal(t.bg, "rgb(38, 38, 38)"); } else { assert.equal(t.bg, "rgb(255, 255, 255)"); assert.equal(t.color, "rgb(42, 42, 42)"); }
      if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, "context-label-" + (dark ? "dark" : "light") + ".png") }); }
      await page.mouse.move(5, 5);
      await page.waitForTimeout(250);
      assert.equal((await tipLook(page)).shown, false, "moving away hides it");
      // A title set later by any code becomes a label too; an icon-only button gets its words as aria-label.
      const late = await page.evaluate(() => new Promise((res) => {
        const b = document.createElement("button"); b.innerHTML = "<svg width=10 height=10></svg>"; b.title = "Later words"; document.body.appendChild(b);
        const t = document.createElement("button"); t.textContent = "Save"; document.body.appendChild(t); t.setAttribute("title", "Save the file");
        setTimeout(() => { res({ t: b.getAttribute("title"), tip: b.getAttribute("data-tip"), aria: b.getAttribute("aria-label"), t2: t.getAttribute("title"), tip2: t.getAttribute("data-tip"), aria2: t.getAttribute("aria-label") }); b.remove(); t.remove(); }, 50);
      }));
      assert.deepEqual(late, { t: null, tip: "Later words", aria: "Later words", t2: null, tip2: "Save the file", aria2: null });
      // Settings.
      await page.evaluate(() => { history.pushState(null, "", "/settings"); dispatchEvent(new PopStateEvent("popstate")); });
      await page.waitForTimeout(400);
      if (!(await page.$(".cd-set, .cd-settings, [data-set-tab], .cd-panel-page"))) await page.goto(ORIGIN + "/settings", { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(800);
      assert.deepEqual(await titled(page), [], "nothing in Settings (Profile) has a title");
      const gen = page.getByText("General", { exact: true }).first();
      if (await gen.count()) { await gen.click(); await page.waitForTimeout(500); assert.deepEqual(await titled(page), [], "nothing in Settings (General) has a title"); }
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "settings-" + (dark ? "dark" : "light") + ".png") });
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}
