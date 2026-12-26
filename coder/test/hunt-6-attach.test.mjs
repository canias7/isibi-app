// THE BOX'S FILES AND PICTURES, in Chromium: several put in at once while another chat is opened, their limits, and a
// see-through picture made a JPEG.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";
import { mentionedPaths } from "../container/coder-text.mjs";

const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef", SHOP = "/Users/ana/projects/shop";
// `__hold`: how many ms each file takes to be read.
const BRIDGE = `(() => { window.__hold = 0; const real = FileReader.prototype.readAsDataURL;
  FileReader.prototype.readAsDataURL = function (f) { if (!window.__hold) return real.call(this, f); setTimeout(() => real.call(this, f), window.__hold); };
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin' }), recent: async () => [{ path: '${SHOP}', label: '~/projects/shop', name: 'shop', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
    signin: async () => ({ ok: true, computerId: '${CID}' }), start: async () => ({ ok: true }), stop: async () => ({ ok: true, stopped: true }),
    call: async (o) => (o.path.startsWith('/state?files=1') ? { status: 200, body: { ok: true, files: ['src/cart.js', 'docs/cart design.md', 'レポート.md'] } } : o.path.startsWith('/state') ? { status: 200, body: { running: false, events: [], next: 0 } } : { status: 200, body: { ok: true } }) } }; })();`;
const chat = (id, title) => ({ id, name: "shop", repo: "", title, base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: SHOP, mode: "default", turn: 1, at: Date.now(), status: "idle" });
const CHATS = [chat("local-shop1", "Fix the cart"), chat("local-shop2", "Write the tests")];

async function site(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block" });
  await ctx.addInitScript(BRIDGE);
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const m = /^\/api\/coder\/projects\/(local-shop\d)$/.exec(u.pathname);
      if (m) return j({ project: CHATS.find((c) => c.id === m[1]), events: [{ at: Date.now() - 60000, type: "user", text: "Hi" }, { at: Date.now() - 50000, type: "done", text: "Ready in " + m[1] + "." }], messages: [], queue: [] });
      if (u.pathname === "/api/coder/projects") return j({ projects: CHATS });
      if (u.pathname.endsWith("/local-setup")) return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      return j(u.pathname === "/api/coder/settings" ? { prefs: {} } : {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  const open = async (id) => { await p.click('.gf-item[data-chat="' + id + '"]'); await p.waitForFunction((t) => document.body.textContent.includes(t), "Ready in " + id + "."); await p.waitForSelector("#cdIn"); };
  await p.waitForSelector('.gf-item[data-chat="local-shop1"]', { timeout: 20000 });
  await open("local-shop1");
  return { p, open, errors };
}
const txt = (name) => ({ name, mimeType: "text/plain", buffer: Buffer.from("hello") });
const drop = (p, draw, type, n = 1) => p.evaluate(async ([draw, type, n]) => {
  const c = document.createElement("canvas"); new Function("c", "g", draw)(c, c.getContext("2d"));
  const b = await new Promise((ok) => c.toBlob(ok, type)), dt = new DataTransfer();
  for (let i = 0; i < n; i++) dt.items.add(new File([b], "p" + i, { type }));
  document.querySelector("#cdIn").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
}, [draw, type, n]);
const chips = (p) => p.$$eval("#cdForm .cd-file-chip .cd-file-n", (l) => l.map((x) => x.textContent));

test("three files and two pictures put in one chat, another chat opened while they are read: all stay in the first chat's box", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, open, errors } = await site(browser);
    await p.evaluate(() => { window.__hold = 700; });
    await p.setInputFiles("#cdFile", [txt("a.txt"), txt("b.txt"), txt("c.txt")]);
    await drop(p, "c.width=40;c.height=30;g.fillRect(0,0,40,30)", "image/png", 2);
    await p.waitForSelector("#cdForm .cd-file-chip.is-up");
    await open("local-shop2");
    await p.waitForTimeout(3500);
    assert.deepEqual(await chips(p), [], "nothing in the chat on screen");
    assert.equal(await p.locator("#cdForm .cd-pic").count(), 0);
    await open("local-shop1");
    assert.deepEqual(await chips(p), ["a.txt", "b.txt", "c.txt"]);
    assert.equal(await p.locator("#cdForm .cd-pic").count(), 2);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("the box's limits: 20 files and 4 pictures, the ones over said; a file over 25 MB said, the others kept", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.setInputFiles("#cdFile", [txt("0.txt"), txt("1.txt")]);
    await p.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(25 * 1048576 + 1)], "over.bin", { type: "application/zip" })); dt.items.add(new File([new Uint8Array(25 * 1048576)], "at.bin", { type: "application/zip" })); dt.items.add(new File([], "empty.dat", { type: "" })); document.querySelector("#cdIn").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
    await p.waitForFunction(() => document.querySelectorAll("#cdForm .cd-file-chip:not(.is-up)").length === 4, null, { timeout: 30000 });
    assert.ok((await p.textContent("body")).includes("over.bin is over 25 MB."));
    await p.setInputFiles("#cdFile", Array.from({ length: 17 }, (_, i) => txt("n" + i + ".txt")));
    await p.waitForFunction(() => document.querySelectorAll("#cdForm .cd-file-chip:not(.is-up)").length === 20 && document.body.textContent.includes("At most 20 files with one message."));
    await drop(p, "c.width=40;c.height=30;g.fillRect(0,0,40,30)", "image/png", 5);
    await p.waitForFunction(() => document.querySelectorAll("#cdForm .cd-pic").length === 4 && document.body.textContent.includes("At most 4 pictures a message."));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("a message's files are 300 MB together at most in a local chat, said before they are sent", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    // (Files that say they are 25 MB, so the test itself stays small.)
    await p.evaluate(() => { const dt = new DataTransfer(), l = Array.from({ length: 13 }, (_, i) => { const f = new File(["x"], "f" + i + ".zip", { type: "application/zip" }); Object.defineProperty(f, "size", { value: 25 * 1048576 }); return f; }); const e = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }); Object.defineProperty(e, "clipboardData", { value: { files: l, getData: () => "" } }); document.querySelector("#cdIn").dispatchEvent(e); });
    await p.waitForFunction(() => document.body.textContent.includes("Files with one message can be 300 MB together."));
    assert.equal(await p.locator("#cdForm .cd-file-chip:not(.is-up)").count(), 12);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("@ picks a file with a space or other letters in its name, in quotes where they are needed, and marks the whole of it", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.click("#cdIn"); await p.keyboard.type("See @design");
    await p.waitForSelector('.cd-mention [data-file="docs/cart design.md"]'); await p.keyboard.press("Enter");
    assert.equal(await p.inputValue("#cdIn"), 'See @"docs/cart design.md" ');
    await p.keyboard.type("and @レポ");
    await p.waitForSelector('.cd-mention [data-file="レポート.md"]'); await p.keyboard.press("Enter");
    const said = await p.inputValue("#cdIn");
    assert.deepEqual(mentionedPaths(said), ["docs/cart design.md", "レポート.md"]);
    assert.deepEqual(await p.$$eval(".cd-in-hl mark", (m) => m.map((x) => x.textContent))
      .then((l) => l[0]), '@"docs/cart design.md"');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("a see-through WebP keeps its picture (still clear, never black); a very thin picture is still a picture", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    const at = (n) => p.evaluate(async (n) => { const im = document.querySelectorAll("#cdForm .cd-pic img")[n]; await im.decode(); const c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext("2d"); g.drawImage(im, 0, 0); return { w: c.width, h: c.height, corner: [...g.getImageData(0, 0, 1, 1).data], mid: [...g.getImageData(c.width >> 1, c.height >> 1, 1, 1).data] }; }, n);
    await drop(p, "c.width=100;c.height=100;g.fillStyle='#000';g.fillRect(30,30,40,40)", "image/webp");
    await p.waitForFunction(() => document.querySelectorAll("#cdForm .cd-pic").length === 1);
    const a = await at(0);
    assert.equal(a.corner[3], 0, "still clear: " + a.corner);
    assert.ok(a.mid[0] < 10 && a.mid[3] === 255, "the picture's own black: " + a.mid);
    await drop(p, "c.width=1;c.height=5000;g.fillRect(0,0,1,5000)", "image/png");
    await p.waitForFunction(() => document.querySelectorAll("#cdForm .cd-pic").length === 2);
    const b = await at(1);
    assert.deepEqual([b.w, b.h], [1, 1600]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
