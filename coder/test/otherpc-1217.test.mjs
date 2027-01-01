// ONLY THIS COMPUTER'S CHATS IN THE DESKTOP APP (owner, 2026-12-17: "it shouldnt show chats of other computers here right ?").
// The owner's Mac app listed a chat started on their Windows PC (DESKTOP-R1DR3A4); opened, it showed its old messages and a
// dashed box "🖥 This chat lives on DESKTOP-R1DR3A4 …". Like the reference app, a local chat is now seen only on the computer it
// runs on: in the desktop app, Recents, search, Archived (N) and the last chat restored leave other computers' chats out, and
// one opened anyway falls back to a new chat. A plain browser lists as before, and its "This chat lives on …" line has no
// emoji and floats as plain grey text (no box, no border). Nothing stored changes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { isAppPath } from "../src/coder-page.mjs";

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
// (OTHERPC_PUB: another copy of public/ to serve, for a before picture; OTHERPC_SHOTS: where pictures go.)
const PUB = process.env.OTHERPC_PUB || new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.OTHERPC_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, "otherpc-1217-" + name + ".png") }); };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const HERE = "0123456789abcdef0123456789abcdef", PC = "fedcba9876543210fedcba9876543210";
const BRIDGE = `(() => { window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${HERE}', platform: 'darwin' }), recent: async () => [],
  choose: async () => null, trust: async () => true, forget: async () => true, signin: async () => ({ ok: true, computerId: '${HERE}' }),
  start: async (o) => ({ ok: true, folder: o.folder, shell: 'bash' }), stop: async () => ({ ok: true }),
  call: async (o) => (o.path.startsWith('/state') ? { status: 200, body: { running: false, events: [], next: 0 } } : { status: 200, body: { ok: true } }) } }; })();`;

const now = Date.now();
const chat = (id, title, cid, computer, extra = {}) => ({ id, title, repo: "", where: "local", computer, computerId: cid, folder: "/Users/ana/" + id, kind: "folder", status: "idle", at: now, ...extra });
// The Windows PC's chats are the newest: before, the Mac app opened one of them by itself.
const LIST = [
  chat("local-pc1", "Fix the Windows build", PC, "DESKTOP-R1DR3A4", { at: now }),
  chat("local-pc2", "Old Windows notes", PC, "DESKTOP-R1DR3A4", { at: now - 1000, archived: true }),
  chat("local-mac1", "Tidy the cart page", HERE, "Ana’s MacBook", { at: now - 2000 }),
  chat("local-mac2", "Write the README", HERE, "Ana’s MacBook", { at: now - 3000 }),
  chat("local-mac3", "Archived Mac chat", HERE, "Ana’s MacBook", { at: now - 4000, archived: true }),
];
const record = (x) => ({ project: { ...x, mode: "default", turn: 1 }, events: [{ type: "user", text: "Hello from " + x.computer }, { type: "done", text: "Answer in " + x.title + "." }], messages: [], queue: [] });

async function site(browser, { desktop, list = LIST, records = {}, url = "/" } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  if (desktop) await ctx.addInitScript(BRIDGE);
  const errors = [], api = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      api.push([m, u.pathname]);
      const one = u.pathname.match(/^\/api\/coder\/projects\/([^/]+)$/);
      if (m === "GET" && one) { const x = list.find((y) => y.id === one[1]); const rec = records[one[1]] || (x && record(x)); return route.fulfill({ status: rec ? 200 : 404, contentType: "application/json", body: JSON.stringify(rec || { error: "No such chat." }) }); }
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/projects": { projects: list },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
      };
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(API[m + " " + u.pathname] || {}) });
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test" + url, { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  return { ctx, p, errors, api };
}
const rows = (p) => p.$$eval(".gf-item[data-chat]", (n) => n.map((x) => x.getAttribute("data-chat")));
const settle = (p) => p.waitForFunction(() => !document.querySelector(".gf-loading") && (document.querySelector("#cdIn") || document.querySelector("#cdNlForm") || document.querySelector(".cd-title")), null, { timeout: 15000 });

test("OP1 browser (desktop app): Recents, Archived (N) and search list only this computer's chats; the last chat opened is this computer's", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, api } = await site(browser, { desktop: true });
    await p.waitForSelector('.gf-item[data-chat="local-mac1"]');
    await settle(p);
    assert.deepEqual(await rows(p), ["local-mac1", "local-mac2"]);
    assert.equal((await p.textContent("#cdSideArchived")).trim(), "Archived (1)");
    // (The restored chat is this computer's newest, not the Windows PC's newer one; the PC's was never asked for.)
    await p.waitForSelector('.gf-item.on[data-chat="local-mac1"]');
    assert.equal(api.some((x) => x[1].includes("local-pc")), false);
    assert.equal(await p.$("#cdLocalAway"), null);
    assert.equal((await p.textContent("body")).includes("DESKTOP-R1DR3A4"), false);
    await shot(p, "after");
    await p.click("#cdSideArchived");
    assert.deepEqual(await rows(p), ["local-mac1", "local-mac2", "local-mac3"]);
    // Search (Ctrl/Cmd+K) finds nothing of the other computer.
    await p.click("#cdSideArchived");
    await p.keyboard.press("Control+k");
    const box = await p.waitForSelector(".gf-search input, #cdSideSearch, input[type=search]");
    await box.fill("Windows");
    await p.waitForFunction(() => /No chats match/.test(document.body.textContent));
    assert.deepEqual((await rows(p)).filter((x) => x.startsWith("local-pc")), []);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("OP2 browser (desktop app): another computer's chat by its link (?chat=) opens nothing of it; only other computers' chats: a new chat", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { desktop: true, list: LIST.filter((x) => x.computerId === PC), url: "/?chat=local-pc1" });
    await settle(p);
    assert.equal(await p.$("#cdLocalAway"), null);
    assert.equal(await p.$('.gf-item[data-chat^="local-pc"]'), null);
    const body = await p.textContent("body");
    assert.equal(body.includes("Hello from DESKTOP-R1DR3A4"), false);
    assert.equal(body.includes("lives on"), false);
    assert.equal(await p.$("#cdSideArchived"), null, "no Archived (N) for the other computer's archived chat");
    assert.match(body, /No chats yet/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("OP3 browser (desktop app): a chat the list holds as this computer's whose record is another computer's: a new chat, not its messages", skip, async () => {
  const browser = await chromium.launch();
  try {
    // (A stale list entry: the record itself says it runs on the Windows PC. openProject's own check.)
    const list = [chat("local-x1", "Moved chat", HERE, "Ana’s MacBook")];
    const records = { "local-x1": record(chat("local-x1", "Moved chat", PC, "DESKTOP-R1DR3A4")) };
    const { p, errors, api } = await site(browser, { desktop: true, list, records });
    await p.waitForFunction(() => document.querySelector("#cdNlForm") || document.querySelector(".cd-title"), null, { timeout: 15000 });
    assert.ok(api.some((x) => x[1] === "/api/coder/projects/local-x1"));
    const body = await p.textContent("body");
    assert.equal(body.includes("Hello from DESKTOP-R1DR3A4"), false);
    assert.equal(await p.$("#cdLocalAway"), null);
    assert.equal(await p.$('.gf-item[data-chat="local-x1"]'), null, "it leaves the list");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("OP4 browser (plain browser, no desktop app): no computer's chats in the list (2026-12-24); \"This chat lives on …\" has no emoji and no box", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { desktop: false });
    await p.waitForFunction(() => window.CoderView && window.CoderView._state.projects);
    assert.deepEqual(await rows(p), []);
    await p.evaluate(() => window.CoderView.split.open("local-pc1"));
    await p.waitForSelector("#cdLocalAway");
    assert.equal(await p.textContent("#cdLocalAway"), "This chat lives on DESKTOP-R1DR3A4. Open it in the desktop app there to continue.");
    const st = await p.$eval("#cdLocalAway", (n) => { const c = getComputedStyle(n); return { b: c.borderTopStyle, w: c.borderTopWidth, bg: c.backgroundColor, pad: c.paddingTop, pl: c.paddingLeft }; });
    assert.equal(st.b, "none"); assert.equal(st.w, "0px"); assert.equal(st.bg, "rgba(0, 0, 0, 0)"); assert.equal(st.pad, "0px"); assert.equal(st.pl, "56px"); // (where the answer’s words start)
    await shot(p, "browser-lives-on");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("OP5 the page's code: no 🖥 in the lives-on line; the list and the opening go through onlyHere / notHere", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
  assert.equal(js.includes("🖥"), false);
  assert.match(css, /\.cd-local-away \{[^}]*border: 0;[^}]*\}/);
  assert.equal(/\.cd-local-away \{[^}]*dashed/.test(css), false);
  assert.match(js, /S\.projects = onlyHere\(p\.data && p\.data\.projects\);/);
  assert.match(js, /const now = onlyHere\(r\.data\.projects\)\.map\(entryOf\);/);
  assert.match(js, /if \(notHere\(r\.data\.project\)\)/);
  // (By the app's machine id, as localHere checks, never the computer's name.)
  assert.match(js, /function notHere\(p\) \{ return !!\(DESKTOP_LOCAL && p && p\.where === 'local' && !\(hereCid\(\) && p\.computerId === hereCid\(\)\)\); \}/);
});
