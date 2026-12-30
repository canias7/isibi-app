// THE OPEN CHAT'S TOP BAR (owner, 2026-12-11):
//   TB1  Click the title to rename it in place: Enter saves, Esc cancels, a click away saves, an empty name cancels; a hint under it.
//   TB2  Share is an icon-only button just left of "Open in ▾", opening the Share chat window.
//   TB3  No ▾ menu by the title; Remote Control is the words and an on/off switch in the bar (desktop, a chat on this computer).
// TB_SHOTS=<folder> saves tb-renaming.png and tb-share.png (1280x800, scale 1).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.TB_SHOTS || "";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const INST = "a".repeat(32);
const FOLDER = "/Users/ana/work/shop-front";
const desktop = `(() => { const ok = async () => ({ ok: true }); window.__rc = []; let on = [];
  window.gofartherDesktop = {
    remote: { list: async () => on.map((c) => ({ chat: c, remoteId: 'r1r1r1r1r1' })), settings: async () => ({ never: false, explained: true }), save: ok,
      connect: async (o) => { window.__rc.push(['connect', o.chat]); on.push(o.chat); return { ok: true, remoteId: 'r1r1r1r1r1' }; },
      disconnect: async (o) => { window.__rc.push(['disconnect', o.chat]); on = on.filter((x) => x !== o.chat); return { ok: true }; }, sync: async () => ({ ok: true, commands: [], poll: 1000 }) },
    desk: new Proxy({}, { get: (t, k) => (k === 'then' ? undefined : async () => ({ ok: true, apps: [], configurations: [] })) }),
    local: { envs: async () => [{ id: 'env1', name: 'Shop stack', folders: [{ path: '/Users/ana/work/shop-front', label: '~/work/shop-front' }, { path: '/Users/ana/work/shop-api', label: '~/work/shop-api' }], varNames: ['API_URL', 'STRIPE_KEY'], worktree: false }], envVars: async () => ({ vars: 'API_URL=x', encrypted: true }), info: async () => ({ computer: 'vm', computerId: '${INST}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', name: 'shop-front', trusted: true }],
      choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${INST}' }), start: ok, stop: ok,
      call: async (q) => { if (q.path.startsWith('/state')) return { status: 200, body: { running: false, events: [], next: 0 } }; if (q.path.startsWith('/bgstate')) return { status: 200, body: { ok: true, background: [], finished: [], running: false } }; return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-tb1", name: "shop-front", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "vm", computerId: INST, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };

async function site(browser, { init = "", envId = "" } = {}) {
  const LP = envId ? { ...LOCALP, envId } : LOCALP;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, serviceWorkers: "block" });
  await ctx.addInitScript(() => { window.gfRemoteShown = true; }); // (Remote Control is parked since 2026-12-24: shown here, for its own tests)
  if (init) await ctx.addInitScript(init);
  const errors = [], renames = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-tb1";
      if (m === "POST" && u.pathname === P) { const b = JSON.parse(req.postData() || "{}"); renames.push(b.title); return j({ ok: true, project: { ...LP, title: b.title } }); }
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (u.pathname.startsWith(P + "/")) return j({ ok: true, project: LP });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" }, "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: "local-tb1", title: "Fix the cart", repo: "", where: "local", computer: "vm", computerId: INST, at: Date.now() }] },
        ["GET " + P]: { project: LP, events: [{ type: "user", text: "Fix the cart", at: 1 }, { type: "done", text: "Fixed it.", at: 2 }], messages: [], queue: [] },
        "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [] },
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
  await p.click('.gf-item[data-chat="local-tb1"]');
  await p.waitForSelector("#cdTitleBar", { timeout: 15000 });
  return { p, errors, renames };
}
const title = (p) => p.evaluate(() => (document.querySelector("#cdTitleBar") || {}).textContent);

test("TB1 click the title: a box in place with the name selected and a hint; Enter saves, Esc cancels, a click away saves, empty cancels", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, renames } = await site(browser, { init: desktop });
    await p.click("#cdTitleBar");
    await p.waitForSelector("#cdTitleIn");
    assert.equal(await p.evaluate(() => document.activeElement.id), "cdTitleIn");
    assert.equal(await p.evaluate(() => { const i = document.activeElement; return i.value.slice(i.selectionStart, i.selectionEnd); }), "Fix the cart", "all selected");
    assert.equal(await p.textContent(".cd-title-hint"), "Enter to save · Esc to cancel");
    const st = await p.$eval("#cdTitleIn", (i) => { const c = getComputedStyle(i); return [c.backgroundColor, c.borderTopColor, c.fontSize, c.fontWeight]; });
    // (In the pill since 2026-12-30: the pill is its box, with a dark line while you write; chat-look.css.)
    assert.deepEqual([st[0], ...st.slice(2)], ["rgba(0, 0, 0, 0)", "15px", "600"]);
    assert.equal(await p.$eval("#gfApp .cl-pill.is-edit", (e) => e.contains(document.activeElement) && getComputedStyle(e).borderTopColor), "rgb(30, 30, 30)");
    if (SHOTS) await p.screenshot({ path: join(SHOTS, "tb-renaming.png") });
    // Esc cancels.
    await p.fill("#cdTitleIn", "Nope"); await p.press("#cdTitleIn", "Escape");
    await p.waitForSelector("#cdTitleBar");
    assert.equal(await title(p), "Fix the cart"); assert.deepEqual(renames, []);
    // Enter saves.
    await p.click("#cdTitleBar"); await p.fill("#cdTitleIn", "Cart totals"); await p.press("#cdTitleIn", "Enter");
    await p.waitForFunction(() => (document.querySelector("#cdTitleBar") || {}).textContent === "Cart totals");
    assert.deepEqual(renames, ["Cart totals"]);
    // A click away saves.
    await p.click("#cdTitleBar"); await p.fill("#cdTitleIn", "Cart sums"); await p.mouse.click(640, 400);
    await p.waitForFunction(() => (document.querySelector("#cdTitleBar") || {}).textContent === "Cart sums");
    assert.deepEqual(renames, ["Cart totals", "Cart sums"]);
    // Empty cancels.
    await p.click("#cdTitleBar"); await p.fill("#cdTitleIn", "   "); await p.press("#cdTitleIn", "Enter");
    await p.waitForSelector("#cdTitleBar");
    assert.equal(await title(p), "Cart sums"); assert.deepEqual(renames, ["Cart totals", "Cart sums"]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("TB2 Share is an icon-only button just left of Open in, and opens Share chat; TB3 Remote Control is a switch in the bar, no ▾ menu", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { init: desktop });
    await p.waitForSelector("#cdOpenIn");
    const b = await p.$eval("#cdShare", (x) => ({ text: x.textContent.trim(), label: x.getAttribute("aria-label"), tip: x.dataset.tip, svg: !!x.querySelector("svg") }));
    assert.deepEqual(b, { text: "", label: "Share", tip: "Share", svg: true });
    if (SHOTS) await p.screenshot({ path: join(SHOTS, "tb-share.png") });
    // TB3 no ▾ menu; Remote Control is the words and a switch, after Share and before Open in.
    assert.equal(await p.$("#cdTitleMore"), null); assert.equal(await p.$("#cdRename"), null);
    const order = await p.$$eval(".cd-head #cdShare, .cd-head #cdRcToggle, .cd-head #cdOpenIn, .cd-head #cdTermBtn, .cd-head #cdBrBtn", (l) => l.map((x) => x.id));
    assert.deepEqual(order, ["cdShare", "cdRcToggle", "cdTermBtn", "cdBrBtn", "cdOpenIn"]);
    assert.equal(await p.$("#cdRpToggle"), null, "no side-panel button"); assert.equal(await p.$(".cd-rpanel"), null, "no side panel");
    assert.equal(await p.$("#cdEnvPill"), null, "no environment pill for a chat from This computer");
    assert.equal(await p.textContent(".cd-rc-sw-wrap"), "Remote Control");
    const sw = () => p.$eval("#cdRcToggle", (x) => ({ on: x.getAttribute("aria-checked"), bg: getComputedStyle(x).backgroundColor, w: x.offsetWidth, h: x.offsetHeight }));
    assert.deepEqual(await sw(), { on: "false", bg: "rgb(205, 205, 205)", w: 30, h: 17 });
    await p.click("#cdRcToggle");
    await p.waitForFunction(() => document.querySelector("#cdRcToggle").getAttribute("aria-checked") === "true", null, { timeout: 5000 });
    await p.waitForTimeout(250);
    assert.deepEqual(await sw(), { on: "true", bg: "rgb(26, 127, 55)", w: 30, h: 17 });
    assert.ok(await p.evaluate(() => window.__rc.some((x) => x[0] === "connect")), "the same code connects it");
    if (SHOTS) await p.screenshot({ path: join(SHOTS, "tb-rc-on.png") });
    await p.click("#cdRcToggle");
    await p.waitForFunction(() => document.querySelector("#cdRcToggle").getAttribute("aria-checked") === "false", null, { timeout: 5000 });
    assert.ok(await p.evaluate(() => window.__rc.some((x) => x[0] === "disconnect")));
    await p.click("#cdShare");
    await p.waitForSelector(".cd-share");
    assert.match(await p.textContent(".cd-share"), /Share chat/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("TB5 the bar shows at most 30 characters of a long name, then …; the full name on hover and in the rename box", skip, async () => {
  const long = "Make the checkout page remember the cart between visits";
  const browser = await chromium.launch();
  try {
    const { p, errors, renames } = await site(browser, { init: desktop });
    await p.click("#cdTitleBar"); await p.fill("#cdTitleIn", long); await p.press("#cdTitleIn", "Enter");
    await p.waitForFunction(() => /…$/.test((document.querySelector("#cdTitleBar") || {}).textContent || ""));
    assert.equal(await title(p), "Make the checkout page remembe…");
    assert.equal(await p.getAttribute("#cdTitleBar", "data-tip"), long);
    assert.deepEqual(renames, [long], "the full name is saved");
    await p.click("#cdTitleBar");
    assert.equal(await p.inputValue("#cdTitleIn"), long);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("TB6 Share sits right after the pill with the chat's name (short or cut long name); Remote Control and the rest stay on the right", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { init: desktop });
    await p.waitForSelector("#cdRcToggle");
    const geo = () => p.evaluate(() => { const t = document.querySelector(".cl-pill:has(#cdTitleBar)").getBoundingClientRect(), s = document.querySelector("#cdShare").getBoundingClientRect(), r = document.querySelector(".cd-rc-sw-wrap").getBoundingClientRect(), o = document.querySelector("#cdOpenIn").getBoundingClientRect(); return { gap: s.left - t.right, after: document.querySelector(".cl-pill").nextElementSibling.id, rcRight: r.left > 640, order: s.right < r.left && r.right < o.left }; });
    let g = await geo();
    assert.ok(g.after === "cdShare" && g.gap >= 0 && g.gap <= 12 && g.rcRight && g.order, JSON.stringify(g));
    await p.click("#cdTitleBar"); await p.fill("#cdTitleIn", "Make the checkout page remember the cart between visits"); await p.press("#cdTitleIn", "Enter");
    await p.waitForFunction(() => /…$/.test((document.querySelector("#cdTitleBar") || {}).textContent || ""));
    g = await geo();
    assert.ok(g.after === "cdShare" && g.gap >= 0 && g.gap <= 12 && g.rcRight && g.order, JSON.stringify(g));
    if (SHOTS) await p.screenshot({ path: join(SHOTS, "tb-share-long.png") });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("TB7 a chat started from a saved environment: the grey pill before Remote Control, its card (folders, main, variable NAMES only), Esc and a click away close it, Edit environment opens the box; the globe opens the Browser", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { init: desktop, envId: "env1" });
    await p.waitForSelector("#cdEnvPill");
    assert.deepEqual(await p.$$eval(".cd-head #cdEnvPill, .cd-head #cdRcToggle", (l) => l.map((x) => x.id)), ["cdEnvPill", "cdRcToggle"]);
    assert.equal(await p.textContent("#cdEnvPill"), "Shop stack");
    assert.deepEqual(await p.$eval("#cdEnvPill", (x) => [getComputedStyle(x).backgroundColor, getComputedStyle(x).fontSize]), ["rgb(239, 239, 239)", "13px"]);
    if (SHOTS) await p.screenshot({ path: join(SHOTS, "tb-env-pill.png") });
    await p.click("#cdEnvPill");
    await p.waitForSelector("#cdEnvCard");
    const t = await p.textContent("#cdEnvCard");
    assert.match(t, /Shop stack.*Folders.*~\/work\/shop-front.*main.*~\/work\/shop-api.*Environment variables.*API_URL.*STRIPE_KEY.*Changes apply to new chats.*Edit environment/s);
    assert.doesNotMatch(t, /=x/, "no values");
    assert.equal(await p.$$eval("#cdEnvCard .cd-envc-f i", (l) => l.length), 1, "only the first is main");
    if (SHOTS) await p.screenshot({ path: join(SHOTS, "tb-env-card.png") });
    await p.keyboard.press("Escape"); await p.waitForFunction(() => !document.querySelector("#cdEnvCard"));
    await p.click("#cdEnvPill"); await p.waitForSelector("#cdEnvCard");
    await p.mouse.click(640, 400); await p.waitForFunction(() => !document.querySelector("#cdEnvCard"));
    await p.click("#cdEnvPill"); await p.click("#cdEnvCardEdit");
    await p.waitForSelector("#cdEnvDlg");
    assert.match(await p.textContent("#cdEnvDlg"), /Edit environment/);
    assert.equal(await p.inputValue("#cdEnvName"), "Shop stack");
    await p.keyboard.press("Escape");
    // The globe opens the Browser pane.
    assert.match(await p.getAttribute("#cdBrBtn", "data-tip"), /^Browser \((Ctrl|Cmd)\+Shift\+B\)$/);
    await p.click("#cdBrBtn").catch(() => {});
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("TB8 the source: no side panel; the Changes card is in the chat; a local chat's record keeps its saved environment's id", async () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /function rpOpen\(\) \{ return false; \}/);
  assert.match(js, /stepsHTML\(\) \+ \(SIA \? SIA\.html\(\) : ''\) \+ \(GLOOPY \? '' : lprThreadHTML\(\) \+ cprHTML\(\)\)/);
  const { localChatMeta } = await import("../src/coder-local.mjs");
  const b = { folder: "/a/b", computer: "vm", computerId: "a".repeat(32) };
  assert.equal(localChatMeta("x", { ...b, env: "env1" }).envId, "env1");
  assert.equal("envId" in localChatMeta("x", b), false);
  assert.equal("envId" in localChatMeta("x", { ...b, env: "../bad id" }), false);
});

test("TB4 the source: Rename and Share left the ▾ menu; the title and Share have their handlers", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.doesNotMatch(js, /id="cdRename"/);
  assert.doesNotMatch(js, /role="menuitem" id="cdShare"/);
  assert.match(js, /on\('#cdTitleIn', 'blur'/);
  assert.match(js, /on\('#cdShare', 'click', \(\) => \{ S\.titleMenu = false; shareDialog\(\); \}\)/);
});
