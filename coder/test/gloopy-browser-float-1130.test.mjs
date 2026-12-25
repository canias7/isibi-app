// GLOOPY'S BROWSER LOOKS LIKE CODER'S (owner, 2026-11-30): the round globe button (white, 52px, "Browser" under it, a
// green dot while live, dragged anywhere, its place not kept) and a click opens the floating window in the chat (title bar
// with the globe and Browser, Live / You are driving, Take over / Hand back, ⤢, ✕; the address row with ‹ › ↻; the live
// picture; dragged inside the chat; ⤢ fills the chat; a phone opens it filled). Inside it Gloopy keeps its own pieces.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const PUB = new URL("../public/", import.meta.url).pathname;
const ORIGIN = "https://gofarther.test";
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const SHOTS = process.env.GLOOPY_FLOAT_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

test("GF1 the code: Mate's head has no Browser button; the bubble and window are drawn in Mate's tab only, Coder's own bubble untouched", () => {
  const ui = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.ok(!ui.includes('class="cd-hbtn cd-web-btn" id="cdWeb"'));
  assert.ok(ui.includes("(GLOOPY && S.webOK && S.project ? gloopyBubbleHTML() + (S.web && !S.web.card ? gloopyWinHTML() : '') : '')"));
  assert.ok(ui.includes("const want = !GLOOPY && S.phase === 'chat' && S.project;"), "Coder's bubble is still Coder's alone");
  const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
  assert.ok(css.includes("#gfApp .cd-bb-c, #gfGloopyApp .cd-bb-c {"));
});

async function openGloopy(browser, data, viewport = { width: 1280, height: 860 }) {
  const now = Date.now();
  const project = { id: "c1", title: "Fix the login button", repo: "ana/shop", base: "main", branch: "coder/c1", status: "done", mode: "acceptEdits", turn: 1, at: now };
  const API = {
    "GET /api/coder/github": { connected: true, login: "ana" },
    "GET /api/coder/projects": { projects: [project] },
    "GET /api/coder/projects/c1": { project, events: [{ type: "user", text: "Why?", at: now - 9000 }, { type: "done", text: "Because.", at: now - 8000 }], queue: [] },
    "GET /api/coder/gloopy": { gloopy: { id: "g1" }, browser: true, cards: [], logins: [] },
    "GET /api/coder/projects/g1": { project: { id: "g1", title: "Mate", agent: "gloopy", status: "done", turn: 1, at: now }, events: [{ type: "user", text: "Find me a flight", at: now - 9000 }, { type: "done", text: "Here it is.", at: now - 8000 }], queue: [] },
    "GET /api/coder/connectors": { ok: true, connectors: [], catalog: [], callback: "", later: [] },
    "GET /api/coder/settings": { prefs: {} },
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
  const page = await (await browser.newContext({ viewport, serviceWorkers: "block", deviceScaleFactor: 2 })).newPage();
  const errors = [], posts = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route(ORIGIN + "/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname === "/api/coder/projects/g1/screen") {
      if (m === "POST") { const b = JSON.parse(route.request().postData() || "{}"); posts.push(b); if (typeof b.take === "boolean") data.control = b.take; }
      data.looks = (data.looks || 0) + (m === "GET" ? 1 : 0);
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ url: "https://flights.example/search", title: "Flights", hash: "h" + posts.length, shot: data.pic, w: 1280, h: 800, control: data.control, tabs: [{ id: 1, title: "Flights", url: "https://flights.example/search", on: true }, { id: 2, title: "Hotels", url: "https://hotels.example/", on: false }] }) });
    }
    if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(API[m + " " + u.pathname] || {}) });
    const file = path.join(PUB, u.pathname === "/" || u.pathname === "/gloopy" ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#gfApp #cdIn", { timeout: 15000 });
  await page.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click());
  await page.waitForSelector("#gfGloopyApp #cdIn", { timeout: 15000 });
  // (A phone's width opens on the list, 2026-12-25. This window is for a Mate with a browser and no screen; the server gives both or neither
  // now, and the list is of those with both, so the chat is brought up by the page's own way. With a screen: phone-list-1225, PV5 and PV6.)
  if (viewport.width <= 760) { assert.equal(await page.evaluate(() => window.gfPhoneUI.listOpen()), true); await page.evaluate(() => window.gfPhoneUI.side(false)); await page.waitForFunction(() => !window.gfPhoneUI.listOpen()); }
  return { page, errors, posts };
}

async function makePic(browser) {
  const maker = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await maker.setContent('<body style="margin:0;font:28px sans-serif;background:#fff"><div style="background:#0b7285;color:#fff;padding:24px 40px;font-weight:700">Flights</div><div style="padding:40px"><h1 style="margin:0 0 20px">Lisbon → Paris</h1><p>Fri 12 Dec · 3 results</p><button style="font-size:24px;padding:12px 28px;background:#111;color:#fff;border:0;border-radius:8px">Search</button></div></body>');
  const pic = (await maker.screenshot({ type: "jpeg", quality: 70 })).toString("base64");
  await maker.close();
  return pic;
}

test("GF2 browser: Mate's globe button, its floating window with Mate's live view, drag, expand, take over and hand back; Coder's tab unaffected", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const data = { control: false, pic: await makePic(browser), looks: 0 };
    const { page, errors, posts } = await openGloopy(browser, data);
    assert.equal(await page.$("#gfGloopyApp .cd-head #cdWeb"), null, "no Browser button in Mate's bar");
    await page.waitForSelector("#gfGloopyApp .cd-bb");
    assert.deepEqual(await page.evaluate(([s_, a_]) => ((b) => { const c = getComputedStyle(b); return [c.width, c.backgroundColor, c.borderTopColor, c.boxShadow, !!b.querySelector("svg circle")]; })(document.querySelector(s_), a_), ["#gfGloopyApp .cd-bb-c", null]), ["52px", "rgb(255, 255, 255)", "rgb(229, 229, 229)", "rgba(0, 0, 0, 0.14) 0px 5px 16px 0px", true]);
    assert.equal((await page.textContent("#gfGloopyApp .cd-bb-t")).trim(), "Browser");
    const app = await page.locator("#gfGloopyApp").boundingBox();
    let bb = await page.locator("#gfGloopyApp .cd-bb").boundingBox();
    assert.deepEqual([Math.round(bb.x), Math.round(bb.y)], [Math.round(app.x + app.width - 52 - 24), Math.round(app.y + 96)], "the chat's right side, near the top");
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "gloopy-float-1130-button.png") });
    // A drag moves it and is not a click.
    await page.mouse.move(bb.x + 26, bb.y + 26); await page.mouse.down(); await page.mouse.move(bb.x - 300, bb.y + 200, { steps: 6 }); await page.mouse.up();
    const moved = await page.locator("#gfGloopyApp .cd-bb").boundingBox();
    assert.ok(moved.x < bb.x - 250, "dragged");
    assert.equal(await page.$("#gfGloopyApp .cd-bw"), null, "a drag is not a click");
    await page.mouse.move(moved.x + 26, moved.y + 26); await page.mouse.down(); await page.mouse.move(bb.x + 26, bb.y + 26, { steps: 6 }); await page.mouse.up();
    // A click opens the window, next to the button, with Gloopy's live view and its own tabs.
    await page.click("#gfGloopyApp .cd-bb");
    await page.waitForSelector("#gfGloopyApp .cd-bw #cdWebImg", { timeout: 8000 });
    bb = await page.locator("#gfGloopyApp .cd-bb").boundingBox();
    let win = await page.locator("#gfGloopyApp .cd-bw").boundingBox();
    assert.ok(Math.abs(win.x + win.width - (bb.x + bb.width)) < 4 && win.y >= bb.y + bb.height, JSON.stringify([win, bb]));
    assert.match(await page.textContent("#gfGloopyApp .cd-bw-name"), /Browser/);
    assert.match(await page.textContent("#gfGloopyApp .cd-bw .cd-web-st"), /Live/);
    assert.equal(await page.textContent("#cdWebTopTake"), "Take over");
    assert.equal(await page.locator("#gfGloopyApp .cd-bw .cd-web-tab").count(), 3, "Mate's two tabs and its terminal");
    assert.equal(await page.locator("#gfGloopyApp .cd-bw .cd-web-nav button[aria-label='Back']").count(), 1);
    await page.waitForFunction(() => document.querySelector("#gfGloopyApp .cd-bb").classList.contains("is-live"));
    // Dragged by its title bar, kept inside the chat.
    await page.mouse.move(win.x + 40, win.y + 15); await page.mouse.down(); await page.mouse.move(-500, -500, { steps: 5 }); await page.mouse.up();
    win = await page.locator("#gfGloopyApp .cd-bw").boundingBox();
    assert.deepEqual([Math.round(win.x), Math.round(win.y)], [Math.round(app.x), Math.round(app.y)]);
    // ⤢ fills the chat; a double-click on the title restores.
    await page.click("#cdWebSize");
    const big = await page.locator("#gfGloopyApp .cd-bw").boundingBox();
    assert.ok(big.width > app.width - 30 && big.height > app.height - 30, JSON.stringify([big, app]));
    await page.dblclick("#gfGloopyApp .cd-bw-name");
    win = await page.locator("#gfGloopyApp .cd-bw").boundingBox();
    assert.equal(Math.round(win.width), 480);
    // Back to its place for the picture.
    await page.click("#cdWebClose"); assert.equal(await page.$("#gfGloopyApp .cd-bw"), null);
    await page.click("#gfGloopyApp .cd-bb"); await page.waitForSelector("#gfGloopyApp .cd-bw #cdWebImg", { timeout: 8000 });
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "gloopy-float-1130-window.png") });
    // Take over (in the title bar), then Hand back; Gloopy's own hand-back button still works too.
    await page.click("#cdWebTopTake");
    await page.waitForFunction(() => document.querySelector("#cdWebTopTake") && document.querySelector("#cdWebTopTake").textContent === "Hand back");
    assert.ok(posts.some((p) => p.take === true));
    assert.match(await page.textContent("#gfGloopyApp .cd-bw .cd-web-st"), /You are driving/);
    assert.equal(await page.locator("#cdWebUrl").count(), 1, "the address box while you drive");
    await page.click("#cdWebTopTake");
    await page.waitForFunction(() => document.querySelector("#cdWebTopTake").textContent === "Take over");
    assert.equal(posts.at(-1).take, false);
    await page.click("#cdWebTake");
    await page.waitForSelector("#cdWebGive");
    await page.click("#cdWebGive");
    await page.waitForFunction(() => document.querySelector("#cdWebTopTake").textContent === "Take over");
    assert.ok(!/Claude|Anthropic/.test(await page.textContent("#gfGloopyApp .cd-bw")));
    // Coder's tab: no Gloopy window there (and an old cloud chat has no browser bubble since 2026-12-04).
    await page.click('.gf-tab[data-agent="coder"]');
    await page.click("#gfRecents [data-chat='c1']");
    await page.waitForTimeout(500);
    assert.equal(await page.$("#gfApp #cdWebWin"), null);
    assert.equal(await page.$("#gfApp #cdWeb"), null);
    assert.equal(await page.$("#gfApp .cd-bb"), null);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("GF3 browser: on a phone Mate's window opens filling the chat", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const data = { control: false, pic: await makePic(browser), looks: 0 };
    const { page, errors } = await openGloopy(browser, data, { width: 390, height: 800 });
    await page.waitForSelector("#gfGloopyApp .cd-bb");
    await page.click("#gfGloopyApp .cd-bb");
    await page.waitForSelector("#gfGloopyApp .cd-bw.is-big");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
