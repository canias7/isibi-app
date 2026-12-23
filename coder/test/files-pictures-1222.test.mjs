// PICTURES IN THE FILES PANE (2026-12-22): the real page over the desktop app's real file reading (desktop/desk-files.js) in a real
// folder. The app's side alone: desktop/test/desk-pictures-1222.test.mjs. No model, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { try { chromium = createRequire("/opt/node-tools/")("playwright").chromium; } catch { chromium = null; } }
const { makeDeskFiles } = require("../desktop/desk-files.js");
const PUB = fileURLToPath(new URL("../public/", import.meta.url)), TINY = JSON.parse(readFileSync(new URL("../desktop/test/fixtures/tiny-pictures.json", import.meta.url), "utf8"));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, onChange: () => {} };";
const INST = "a".repeat(32);
const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
/** A PNG of one see-through colour. */
export function png(w, h, rgba = [40, 120, 200, 255]) {
  const part = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]); let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); const o = Buffer.alloc(8 + b.length); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE((c ^ 0xffffffff) >>> 0, 4 + b.length); return o; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 6, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array(w).fill(Buffer.from(rgba)))]);
  return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), part("IHDR", head), part("IDAT", deflateSync(Buffer.concat(Array(h).fill(row)))), part("IEND", Buffer.alloc(0))]);
}
const bridge = (dir, one) => `(() => { const ok = async () => ({ ok: true });
  window.gofartherDesktop = { ${one ? "one: { voice: ok, onVoice() {}, place: async () => ({ place: 'coder' }), go: ok, onPlace() {}, onQuiet() {}, squares: ok, setLook: ok, twoFactor: ok }," : ""}
    desk: { apps: async () => [], open: ok, filesList: () => window.__desk('filesList', {}), fileRead: (o) => { (window.__asked = window.__asked || []).push(o); return window.__desk('fileRead', o); }, fileWrite: (o) => window.__desk('fileWrite', o), changes: async () => ({ ok: true, git: false, files: [] }),
      previewList: async () => ({ found: false, configurations: [], errors: [] }), paneBounds: ok, onPreview() {}, onBrowser() {}, onTerm() {}, onTermDock() {}, termStart: ok, termStop: ok, termResize: ok, termInput: ok },
    local: { envs: async () => [], info: async () => ({ computer: 'vm', computerId: '${INST}', platform: 'darwin', signedIn: true }), recent: async () => [{ path: ${JSON.stringify(dir)}, name: 'shop', trusted: true }], choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${INST}' }), start: ok, stop: ok,
      call: async (q) => (q.path.startsWith('/state') ? { status: 200, body: { running: false, events: [], next: 0 } } : { status: 200, body: { ok: true, background: [], finished: [], running: false } }) } }; })();`;
/** Coder's page with a chat in a folder holding `files`, its Files pane open: { p, dir, open, seen, errors }. */
export async function pane(files, { dark = false, width = 1280, height = 800, scale = 1, one = false } = {}, fn) {
  const dir = join(mkdtempSync(join(tmpdir(), "files-pics-")), "shop"), browser = await chromium.launch();
  try {
    mkdirSync(dir); for (const [n, b] of Object.entries(files)) writeFileSync(join(dir, n), b);
    const D = makeDeskFiles({ trusted: (f) => { if (f !== dir) throw new Error("Only a trusted folder can be used."); return f; } });
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, serviceWorkers: "block", colorScheme: dark ? "dark" : "light" }), errors = [], seen = [];
    await ctx.exposeFunction("__desk", (op, o) => D[op]({ ...o, folder: dir }));
    await ctx.addInitScript("try { localStorage.setItem('gf_theme', '" + (dark ? "dark" : "light") + "'); } catch {}" + bridge(dir, one));
    const LP = { id: "local-fp1", name: "shop", repo: "", title: "Make the logo", base: "", branch: "", where: "local", computer: "vm", computerId: INST, folder: dir, mode: "default", turn: 1, at: Date.now(), status: "idle" };
    await ctx.route("**/*", async (route) => {
      const req = route.request(), u = new URL(req.url()), j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) }), P = "/api/coder/projects/local-fp1";
      if (u.hostname !== "gofarther.test") { seen.push(req.url()); return route.abort(); }
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname === P && req.method() === "GET") return j({ project: LP, events: [{ type: "user", text: "Make a logo", at: Date.now() - 9e4 }, { type: "done", text: "Done. It is `logo.svg`.", at: Date.now() - 5e4 }], messages: [], queue: [] });
      if (u.pathname.startsWith(P)) return j({ ok: true, project: LP, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (u.pathname.startsWith("/api/")) return j({ "/api/coder/projects": { projects: [LP] }, "/api/coder/github": { connected: false }, "/api/coder/settings": { prefs: {} }, "/api/coder/connectors": { connectors: [] } }[u.pathname] || {});
      const f = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
      if (!existsSync(f)) return route.fulfill({ status: 404, body: "" });
      // (The page's own safety rules, so what they would block is blocked here too.)
      return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(f) || [""])[0]] || "application/octet-stream", headers: f.endsWith(".html") ? { "content-security-policy": "img-src 'self' data:" } : {}, body: readFileSync(f) });
    });
    const p = await ctx.newPage(); p.on("pageerror", (e) => errors.push(String(e)));
    await p.goto("https://gofarther.test/"); await p.waitForSelector("#cdSideNew:not([disabled])");
    await p.click('.gf-item[data-chat="local-fp1"]'); await p.click("#cdFlBtn"); await p.waitForSelector("#cdSidePane .cd-ft-row[data-dk=file]");
    /** A file picked in the tree: what the pane then says and shows. */
    const look = () => p.evaluate(() => { const v = document.querySelector(".cd-fv"), i = v.querySelector(".cd-fv-pic img"), b = v.querySelector(".cd-fv-pic"); return { info: (v.querySelector(".cd-fv-info span") || {}).textContent || "", line: (v.querySelector(".cd-sp-empty") || {}).textContent || "", w: i ? i.clientWidth : 0, h: i ? i.clientHeight : 0, name: b ? b.getAttribute("aria-label") : "", off: b ? b.disabled : null, text: (v.querySelector(".cd-fe-ta") || {}).value }; });
    const open = async (n) => {
      await p.evaluate((f) => [...document.querySelectorAll("[data-dk=file]")].find((x) => x.dataset.dkF === f).click(), n);
      await p.waitForFunction((f) => { const v = document.querySelector(".cd-fv"); if (!v || v.querySelector(".cd-fv-head b").textContent !== f || /Loading/.test(v.textContent)) return false; const i = v.querySelector(".cd-fv-pic img"); return !i || (i.complete && /pixels/.test(v.querySelector(".cd-fv-info").textContent)); }, n);
      return look();
    };
    await fn({ p, dir, open, look, seen, errors });
    assert.deepEqual(errors, []);
    await ctx.unrouteAll({ behavior: "ignoreErrors" });
  } finally { await browser.close(); rmSync(dirname(dir), { recursive: true, force: true }); }
}
const on = (name, files, o, fn) => test(name, { timeout: 120_000, skip: chromium ? false : "Playwright is not here" }, () => pane(files, o, fn));
const bin = (k) => Buffer.from(TINY[k], "base64"), again = (p) => p.evaluate(() => window.dispatchEvent(new Event("focus")));

on("FV1 every kind shows, with its pixels and size; empty, broken, too big and wrongly named files say so in a line", {
  "a.png": bin("png"), "b.jpg": bin("jpeg"), "c.gif": bin("gif"), "d.webp": bin("webp"), "e.avif": bin("avif"), "f.bmp": bin("bmp"), "g.ico": bin("ico"), "h.svg": '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="7"><rect width="12" height="7" fill="red"/></svg>',
  "empty.png": "", "cut.png": bin("png").subarray(0, 40), "words.png": "hello", "bad.svg": '<svg xmlns="http://www.w3.org/2000/svg"><g></svg>', "big.png": Buffer.concat([bin("png"), Buffer.alloc(20 * 1048576)]), "really.png": bin("jpeg"), "notes.txt": "hi",
}, {}, async ({ open }) => {
  for (const n of ["a.png", "b.jpg", "c.gif", "d.webp", "e.avif", "f.bmp", "h.svg"]) { const v = await open(n); assert.deepEqual([v.w, v.h, v.line], [12, 7, ""], n); assert.match(v.info, /^12 × 7 pixels · \d+ bytes$/, n); assert.equal(v.name, n + ", picture, 12 × 7 pixels"); assert.equal(v.off, true, "nothing to make bigger"); }
  assert.match((await open("g.ico")).info, /^16 × 16 pixels/);
  for (const [n, line] of [["empty.png", "This file is empty."], ["words.png", "This file isn’t a picture, though its name ends in .png."], ["big.png", "This picture is 21 MB. Files shows pictures up to 20 MB."]]) { const v = await open(n); assert.deepEqual([v.line, v.w], [line, 0], n); }
  for (const n of ["cut.png", "bad.svg"]) { await open(n).catch(() => {}); await new Promise((r) => setTimeout(r, 300)); const v = await open(n).catch(() => null); assert.equal(v && v.line, "This picture is damaged, so it can’t be shown.", n); }
  const r = await open("really.png"); assert.equal(r.w, 12); assert.match(r.info, /A JPEG picture, though its name ends in \.png/);
  const t = await open("notes.txt"); assert.deepEqual([t.text, t.info], ["hi", ""]);
});

on("FV2 fitted, then full size and back by click and by keyboard, the focus kept; it follows the file on disk", { "wide.png": png(1600, 1200), "a.txt": "x" }, {}, async ({ p, dir, open, look, errors }) => {
  let v = await open("wide.png");
  const room = await p.$eval(".cd-fv", (x) => x.clientWidth);
  assert.ok(v.w > 200 && v.w <= room && Math.abs(v.w / v.h - 4 / 3) < 0.02, JSON.stringify(v));
  assert.equal(v.name, "wide.png, picture, 1,600 × 1,200 pixels. Show full size");
  await p.click(".cd-fv-pic", { position: { x: v.w - 5, y: v.h - 5 } });
  v = await look(); assert.deepEqual([v.w, v.h], [1600, 1200]); assert.match(v.name, /Fit to the pane$/);
  const at = await p.$eval(".cd-fv-picbox", (x) => [x.scrollLeft + x.clientWidth, x.scrollTop + x.clientHeight, x.scrollWidth]);
  assert.ok(at[0] > 1590 && at[1] > 1190 && at[2] === 1600, "the corner that was clicked: " + at);
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  // Back to fitted, the button is never off for a moment (it was, and a key pressed then was lost).
  assert.deepEqual(await p.evaluate(() => { const b = document.querySelector(".cd-fv-pic"), o = []; b.click(); o.push(b.disabled); b.click(); o.push(b.disabled); return o; }), [false, false]);
  await p.focus(".cd-fv-pic"); await p.keyboard.press("Enter"); assert.equal((await look()).w, room > 1600 ? 1600 : (await look()).w); assert.ok((await look()).w < 1600);
  await p.keyboard.press("Space"); assert.equal((await look()).w, 1600);
  // Drawn again: the same picture, its place and the keyboard stay.
  await p.evaluate(() => { document.querySelector(".cd-fv-pic").__same = 1; document.querySelector(".cd-fv-picbox").scrollLeft = 300; document.querySelector("#cdFtQ").value = ""; window.CoderView._state.desk.fl.q = ""; });
  writeFileSync(join(dir, "wide.png"), png(900, 300, [200, 40, 40, 255])); await again(p);
  await p.waitForFunction(() => /900 × 300/.test(document.querySelector(".cd-fv-info").textContent));
  assert.equal((await look()).w, 900, "still at full size"); assert.equal(await p.evaluate(() => document.activeElement.className), "cd-fv-pic is-full");
  // Not changed: it isn't sent again.
  await again(p); await p.waitForTimeout(300);
  assert.ok(await p.evaluate(() => !!window.__asked.at(-1).have)); assert.equal((await look()).w, 900);
  rmSync(join(dir, "wide.png")); await again(p); await p.waitForFunction(() => /There is no file/.test(document.querySelector(".cd-fv").textContent));
  // The keyboard in the tree.
  await p.focus('[data-dk=file][data-dk-f="a.txt"]'); await p.keyboard.press("Enter"); await p.waitForSelector(".cd-fe-ta"); assert.equal(await p.evaluate(() => document.activeElement.dataset.dkF), "a.txt");
});

on("FV3 an SVG is only a picture: no script, nothing from outside; its text is one press away, can be changed, and the picture follows", {
  "plain.svg": '<svg xmlns="http://www.w3.org/2000/svg"><rect width="50" height="50"/></svg>', "tall.svg": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 5000" width="100%"><rect width="500" height="5000"/></svg>',
  "logo.svg": `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 40 20" onload="parent.__hit=1;fetch('https://evil.test/a')"><script>window.top.__hit = 1; fetch("https://evil.test/b")</script><image href="https://evil.test/c.png" width="9" height="9"/><style>@import url(https://evil.test/d.css); rect { fill: red }</style><foreignObject width="9" height="9"><iframe xmlns="http://www.w3.org/1999/xhtml" src="https://evil.test/e"/></foreignObject><rect width="40" height="20"/></svg>`,
}, {}, async ({ p, dir, open, look, seen }) => {
  let v = await open("tall.svg"); assert.ok(v.h > 180 && v.h < 800 && Math.abs(v.h / v.w - 10) < 0.3, JSON.stringify(v)); await p.click(".cd-fv-pic"); assert.deepEqual(await look().then((x) => [x.w, x.h]), [500, 5000]);
  await p.evaluate(() => [...document.querySelectorAll("[data-dk=file]")].find((x) => x.dataset.dkF === "plain.svg").click()); await p.waitForFunction(() => /^plain/.test(document.querySelector(".cd-fv-head b").textContent) && document.querySelector(".cd-fv-pic img")); v = await look(); assert.deepEqual([v.w, v.h], [300, 150]); assert.match(v.info, /^\d+ bytes$/);
  v = await open("logo.svg"); assert.match(v.info, /^40 × 20 pixels/); assert.deepEqual([v.w, v.h, v.text], [40, 20, undefined]);
  await p.waitForTimeout(500);
  assert.equal(await p.evaluate(() => window.__hit), undefined); assert.deepEqual(seen.filter((x) => /evil/.test(x)), []);
  await p.focus("[data-dk=pic-text]"); await p.keyboard.press("Enter");
  const t = await look(); assert.match(t.text, /viewBox="0 0 40 20"/); assert.equal(t.w, 0);
  assert.equal(await p.evaluate(() => document.activeElement.textContent), "See picture");
  await p.fill(".cd-fe-ta", '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="32"><rect width="64" height="32"/></svg>');
  if (await p.$("[data-dk=fe-save]")) await p.click("[data-dk=fe-save]");
  await p.waitForFunction(() => /Saved/.test(document.querySelector(".cd-fe-st").textContent));
  assert.match(readFileSync(join(dir, "logo.svg"), "utf8"), /width="64"/);
  await p.click("[data-dk=pic-text]"); await p.waitForFunction(() => /64 × 32 pixels/.test(document.querySelector(".cd-fv-info").textContent));
  assert.equal((await look()).w, 64);
});

for (const [name, o] of [["today's look, light", {}], ["today's look, dark, narrow", { dark: true, width: 800, height: 560 }], ["the new layout, dark", { one: true, dark: true }], ["the new layout, light, narrow", { one: true, width: 800, height: 600 }]])
  on("FV4 " + name + ": all of it fits the pane, and white and black drawings both show on the backing", { "a-long-name-for-a-picture-of-the-new-logo-in-white.svg": '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"><rect width="450" height="900" fill="#fff"/></svg>' }, o, async ({ p, open }) => {
    await open("a-long-name-for-a-picture-of-the-new-logo-in-white.svg");
    const r = await p.evaluate(() => { const a = document.querySelector("#cdSidePane").getBoundingClientRect(); return [...document.querySelectorAll(".cd-fv-head > *, .cd-fv-info > *, .cd-fv-pic")].filter((x) => { const b = x.getBoundingClientRect(); return b.left < a.left || b.right > a.right; }).length; });
    assert.equal(r, 0);
    const lum = await p.$eval(".cd-fv-pic img", (x) => { const c = getComputedStyle(x).backgroundColor.match(/\d+/g).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; });
    assert.ok(1.05 / (lum + 0.05) >= 3 && (lum + 0.05) / 0.05 >= 3, "contrast: " + lum);
  });
