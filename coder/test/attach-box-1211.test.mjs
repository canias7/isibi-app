// ATTACHMENTS INSIDE THE BOX, AND THE FLOATING PREVIEW (owner, 2026-12-11).
//   AB1 The page: chips are drawn inside the form (#cdForm), the + replaces the paperclip, a long paste is a chip.
//   AB2 In Chromium: a picture and a file sit inside the box; a long paste becomes "Pasted text · N lines"; a click on a chip
//       opens the preview with the right title, Esc closes it; × removes a chip without opening it.
//   AB3 In Chromium: a sent message shows its picture and file as small chips above the bubble; a click opens the preview.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";

const require = createRequire(import.meta.url);
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.ATTACH_BOX_SHOTS || "";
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

async function site(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(BRIDGE);
  // (What the page saves is what it is given back: without it, the page read the chat again after 5 s and the sent message was gone,
  // under the test's own clicks on a slow machine. 2026-12-25.)
  const errors = [], api = [], first = [{ at: Date.now() - 60000, type: "user", text: "Fix the cart" }, { at: Date.now() - 50000, type: "done", text: "Fixed the cart total." }];
  let saved = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      api.push([m, u.pathname + u.search, req.postData() || ""]);
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      if (m === "POST" && u.pathname.endsWith("/local-save")) { const b = JSON.parse(req.postData() || "{}"); if (Array.isArray(b.events)) saved = b.events; return j({ ok: true, project: { ...LOCAL, turn: 2 } }); }
      if (u.pathname === "/api/coder/projects/local-shop1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (/^\/api\/coder\/projects\/local-shop1\/./.test(u.pathname)) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "Not available in a local chat yet.", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: false },
        "GET /api/coder/projects": { projects: [{ id: "local-shop1", title: "Fix the cart", repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, at: Date.now() }] },
        "GET /api/coder/projects/local-shop1": { project: LOCAL, events: [...first, ...saved], messages: [], queue: [] },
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

test("AB1 the chips are drawn inside the box; the + opens the file picker; long pastes become chips", () => {
  assert.match(PAGE, /id="cdForm">' \+ boxAttHTML\(\)/);
  assert.doesNotMatch(PAGE, /commentsHTML\(\) \+ picsHTML\(\) \+ attachHTML\(\)/);
  assert.match(PAGE, /const longPaste = \(t\) => t\.length > 1000 \|\| t\.split\('\\n'\)\.length > 20;/);
  assert.match(PAGE, /'">' \+ ICON\.plus \+ '<\/button>'/);
  for (const c of [".cd-boxatt", ".cd-peek{", "backdrop-filter:blur(2px)", ".cd-peek-body{", ".cd-user-att"]) assert.ok(CSS.includes(c), c);
});

test("AB2 browser: chips in the box, a long paste is a chip, a click previews, Esc closes, × removes", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await givePicture(p, "paste");
    await p.waitForSelector("#cdForm .cd-boxatt .cd-pic img");
    await p.setInputFiles("#cdFile", { name: "tour-data.csv", mimeType: "text/csv", buffer: Buffer.from("city,date,tickets\nAustin,2026-12-01,420\nDenver,2026-12-04,388\n") });
    await p.waitForSelector("#cdForm .cd-attach-list .cd-file-chip:not(.is-up)");
    assert.match(await p.textContent("#cdForm .cd-file-chip"), /tour-data\.csv\s*62 B/, "62 bytes in bytes (2026-12-12)");
    // A long paste.
    await p.focus("#cdIn");
    await p.evaluate(() => { const dt = new DataTransfer(); dt.setData("text/plain", Array.from({ length: 84 }, (_, i) => "line " + (i + 1)).join("\n")); document.querySelector("#cdIn").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
    await p.waitForSelector("#cdForm .cd-paste-chip");
    assert.match(await p.textContent("#cdForm .cd-paste-chip"), /Pasted text\s*84 lines/);
    assert.equal(await p.inputValue("#cdIn"), "", "the paste did not fill the box");
    await p.fill("#cdIn", "@notes.md sum up these for me");
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, "attach-box-chips.png") });
    // Click previews.
    await p.click("#cdForm .cd-file-chip .cd-file-n");
    await p.waitForSelector("#cdPeek");
    assert.equal(await p.textContent("#cdPeek .cd-peek-t"), "tour-data.csv · 62 B");
    assert.match(await p.textContent("#cdPeek .cd-peek-text"), /Austin,2026-12-01,420/);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, "attach-box-preview.png") });
    await p.keyboard.press("Escape");
    await p.waitForFunction(() => !document.querySelector("#cdPeek"));
    await p.click("#cdForm .cd-pic img");
    await p.waitForFunction(() => /^Image · 640×400$/.test((document.querySelector("#phPhoto .phv-n") || {}).textContent || "")); // (a picture opens full size: windows-coder-1231)
    await p.click('#phPhoto [aria-label="Close"]');
    await p.waitForFunction(() => !document.querySelector("#phPhoto"));
    await p.click("#cdForm .cd-paste-chip");
    assert.equal(await p.textContent("#cdPeek .cd-peek-t"), "Pasted text · 84 lines");
    await p.mouse.click(5, 5);
    await p.waitForFunction(() => !document.querySelector("#cdPeek"));
    // × removes, never opens.
    await p.click("#cdForm .cd-paste-chip button");
    await p.waitForFunction(() => !document.querySelector(".cd-paste-chip"));
    assert.equal(await p.$("#cdPeek"), null);
    await p.click("#cdForm .cd-pic button");
    await p.waitForFunction(() => !document.querySelector(".cd-pic"));
    assert.equal(await p.$("#cdPeek"), null);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("AB3 browser: a sent message's picture and file are small chips above it; a click previews; a long paste goes with the words", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await givePicture(p, "paste");
    await p.waitForSelector("#cdForm .cd-pic img");
    await p.setInputFiles("#cdFile", { name: "tour-data.csv", mimeType: "text/csv", buffer: Buffer.from("city,tickets\nAustin,420\n") });
    await p.waitForSelector("#cdForm .cd-file-chip:not(.is-up)");
    await p.focus("#cdIn");
    await p.evaluate(() => { const dt = new DataTransfer(); dt.setData("text/plain", "x".repeat(1200)); document.querySelector("#cdIn").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
    await p.waitForSelector("#cdForm .cd-paste-chip");
    await p.fill("#cdIn", "What is in these?");
    await p.press("#cdIn", "Enter");
    await p.waitForSelector(".cd-user .cd-user-att .cd-thumbs img");
    // (The message shows at once, before the runner has the turn: wait for the turn itself. Flaky in a loaded full run.)
    await p.waitForFunction(() => (window.__turns || []).length > 0);
    const turn = (await p.evaluate(() => window.__turns))[0];
    assert.equal(turn.text, "What is in these?\n\n" + "x".repeat(1200));
    assert.equal(await p.locator("#cdForm .cd-boxatt").count(), 0, "the box is empty again");
    // (Rounded: the sent message slides in over 150ms, so mid-animation the size can read 47.99998.)
    const img = await p.$eval(".cd-user-att .cd-thumbs img", (i) => [Math.round(i.getBoundingClientRect().width), Math.round(i.getBoundingClientRect().height)]);
    assert.deepEqual(img, [48, 48]);
    assert.match(await p.textContent(".cd-user-att .cd-file-chip"), /tour-data\.csv/);
    await p.click(".cd-user-att .cd-file-chip");
    await p.waitForSelector("#cdPeek");
    assert.match(await p.textContent("#cdPeek .cd-peek-text"), /Austin,420/);
    // (It stays open while the chat goes on and redraws under it: a new message, then a whole new answer. 2026-12-25.)
    await p.waitForTimeout(1200); assert.equal(await p.locator("#cdPeek").count(), 1, "a preview stays until it is closed");
    await p.keyboard.press("Escape");
    await p.click(".cd-user-att .cd-thumbs img");
    await p.waitForSelector("#phPhoto img");
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, "attach-sent.png") });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
