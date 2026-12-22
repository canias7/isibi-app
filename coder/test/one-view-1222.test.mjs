// ONE APP, THREE PLACES (2026-12-22; public/one-view.js, desktop/one-view.js): the page with the desktop app's switch on, in a
// real browser: the squares, the sidebar under them, the Assistant's empty side, the one Settings place, small windows, light
// and dark. And with the switch off: nothing of it.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { oneSite } from "./fixtures/one-site.mjs";
const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
const pw = (() => { for (const p of [join(here, ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const skip = pw ? false : "no browser here";
let browser = null;
const site = async (o) => { browser = browser || await require(pw).chromium.launch(); return oneSite(browser, o); };
test.after(async () => { if (browser) await browser.close(); });

const box = (p, s) => p.$eval(s, (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; });
const meets = (a, b) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
const sq = (id) => '.gf-place[data-place="' + id + '"]';
/** The buttons in `s` that something else covers. */
const covered = (p, s) => p.$$eval(s + " button", (bs) => bs.filter((b) => b.getClientRects().length && getComputedStyle(b).visibility !== "hidden").filter((b) => { const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; if (y > innerHeight || y < 0) return false; const e = document.elementFromPoint(x, y); return !(e && b.contains(e)); }).map((b) => b.getAttribute("aria-label") || b.textContent));

test("O1 nothing overlaps at 1440x900, 1280x720, 1920x1080 and small: the squares, the sidebar, the chat, the box", { skip }, async () => {
  for (const [width, height] of [[1440, 900], [1280, 720], [1920, 1080], [1024, 640], [800, 600]]) for (const open of ["c1", "new"]) {
    const { p, ctx, errors } = await site({ width, height, open }), tag = width + "x" + height + " " + open;
    const side = await box(p, "#gfSideWrap"), all = await Promise.all(["assistant", "screen", "coder"].map((i) => box(p, sq(i)))), app = await box(p, "#gfApp"), form = await box(p, open === "new" ? "#cdNlForm" : "#cdForm");
    assert.deepEqual(all.map((b) => [b.l, b.t, b.w, b.h]), [[81, 12, 38, 38], [131, 12, 38, 38], [181, 12, 38, 38]], tag + ": the same place at every size");
    assert.deepEqual([side.l, side.t, side.w, side.b], [0, 62, 300, height], tag + ": the sidebar under them");
    assert.ok(app.l >= side.r - 0.5 && app.r <= width && form.b <= height && form.r <= width && form.l >= app.l, tag + ": all in the window");
    for (const b of all) { assert.ok(!meets(b, side) && !meets(b, app), tag); }
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight), true, tag + ": the page doesn't scroll");
    for (const s of ["#gfPlaces", "#gfColTools", ".gf-me", open === "new" ? "#cdNlForm" : "#cdForm"]) assert.deepEqual(await covered(p, s), [], tag + " " + s);
    assert.deepEqual(errors, [], tag);
    await ctx.close();
  }
});

test("O2 the squares: Assistant, Screen control, Coder; icons only, named, with tooltips; not in the sidebar; the same list as the voice view's and the app's", { skip }, async () => {
  const { p, ctx } = await site({});
  const seen = await p.$$eval(".gf-place", (bs) => bs.map((b) => [b.dataset.place, b.getAttribute("aria-label"), b.dataset.tip, b.textContent.trim(), b.getAttribute("aria-current")]));
  assert.deepEqual(seen, [["assistant", "Assistant", "Assistant", "", null], ["screen", "Screen control", "Screen control", "", null], ["coder", "Coder", "Coder", "", "page"]]);
  const VP = require("../desktop/voice-places.js").LIST;
  assert.deepEqual(VP.map((x) => [x.id, x.name]), seen.map((x) => [x[0], x[1]]));
  assert.deepEqual(await p.$$eval(".gf-place svg", (s) => s.map((x) => x.innerHTML)), await p.evaluate((l) => l.map((h) => { const d = document.createElement("div"); d.innerHTML = h; return d.firstElementChild.innerHTML; }), VP.map((x) => x.icon)), "the same drawings");
  assert.deepEqual(require("../desktop/one-view.js").PLACES, seen.map((x) => x[0]));
  assert.equal(await p.$eval("#gfPlaces", (b) => !document.getElementById("gfSideWrap").contains(b)), true);
  assert.deepEqual(await p.evaluate(() => window.__one.at), { x: 81, y: 12 }, "the app knows where they are");
  // Screen control is the app's own view: the page only asks for it, and stays as it was.
  await p.click(sq("screen"));
  assert.deepEqual(await p.evaluate(() => window.__one.calls), [["go", "screen"]]);
  assert.equal(await p.getAttribute(sq("coder"), "aria-current"), "page");
  await ctx.close();
});

test("O3 the Assistant: an empty sidebar and Coming soon; Coder's chat stays as it was; the keys don't reach it", { skip }, async () => {
  for (const dark of [false, true]) {
    const { p, ctx, errors } = await site({ open: "c1", dark });
    await p.fill("#cdIn", "half a mess");
    await p.click(sq("assistant"));
    assert.match(await p.innerText("#gfSoon"), /^Assistant\s+Coming soon$/);
    assert.equal(await p.$eval("#gfColTools", (e) => getComputedStyle(e).visibility), "hidden");
    assert.equal(await p.$eval("#cdForm", (e) => getComputedStyle(e).visibility), "hidden");
    assert.deepEqual(await p.evaluate(() => window.__one.calls), [["go", "assistant"]]);
    await p.keyboard.type("x");
    assert.deepEqual([await box(p, sq("assistant")).then((b) => b.l), await box(p, "#gfSideWrap").then((b) => b.t)], [81, 62]);
    // (The app sends the page back to Coder: a chat's notification, say.)
    await p.evaluate(() => window.__one.place("coder"));
    assert.equal(await p.isVisible("#cdForm"), true); assert.equal(await p.inputValue("#cdIn"), "half a mess");
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test("O4 the sidebar has no More; Permissions is in Settings, with Profile, General and Activity; the squares stay on top of it and lead out", { skip }, async () => {
  const { p, ctx, errors } = await site({ open: "c1" });
  assert.deepEqual(await p.$$eval("#gfColTools .gf-nav", (b) => b.map((x) => x.textContent.trim())), ["New chat", "Pages", "Schedule", "Plugins", "Memory"]);
  await p.click("#gfGear"); await p.waitForSelector(".cd-set-page");
  assert.deepEqual(await p.$$eval(".cd-set-item", (b) => b.map((x) => x.textContent.trim())), ["Profile", "General", "Permissions", "Activity"]);
  for (const k of ["permissions", "activity", "profile", "settings"]) {
    await p.click('.cd-set-nav [data-set="' + k + '"]'); await p.waitForSelector('.cd-set-page[data-page="' + k + '"]');
    assert.deepEqual(await covered(p, "#gfPlaces"), [], k); assert.deepEqual(await covered(p, ".cd-set-nav"), [], k);
    assert.equal((await box(p, ".cd-set-nav")).t, 62, k);
  }
  await p.click(sq("coder"));
  assert.equal(await p.$(".cd-set-page"), null, "Coder's own square leaves Settings"); assert.equal(await p.isVisible("#cdForm"), true);
  await p.click("#gfGear"); await p.waitForSelector(".cd-set-page"); await p.click(sq("assistant"));
  assert.equal(await p.isVisible("#gfSoon"), true); assert.equal(await p.$(".cd-set-page"), null);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("O5 one Settings place: Appearance and Language are kept with the app; the profile has two-factor and both deletions, each once", { skip }, async () => {
  const { p, ctx, errors } = await site({ dark: false });
  await p.click("#gfGear"); await p.waitForSelector("#cdSetTheme");
  assert.equal(await p.$$eval("#cdSetTheme", (x) => x.length), 1);
  await p.selectOption("#cdSetTheme", "dark");
  const lang = await p.$$eval('.cd-set-page select', (s) => s.map((x) => x.id || x.dataset.vs || x.name));
  assert.ok((await p.innerText(".cd-set-body")).includes("Language"), "Language: " + lang);
  assert.deepEqual((await p.evaluate(() => window.__one.calls)).filter((c) => c[0] === "look"), [["look", { theme: "dark" }]]);
  await p.click('.cd-set-nav [data-set="profile"]'); await p.waitForSelector(".gf-one-prof");
  const text = await p.innerText(".cd-set-body");
  for (const w of ["Two-factor", "Delete data on this computer", "Delete account", "Sign out"]) assert.equal(text.split(w).length, 2, w + " once");
  await p.click('.gf-one-prof [data-op="tf"]'); await p.waitForSelector(".gf-one-qr");
  await p.fill("#gfOneCode", "12"); await p.click('[data-go="tfon"]'); assert.match(await p.innerText(".gf-one-more"), /Enter the 6-digit code/);
  await p.fill("#gfOneCode", "123456"); await p.click('[data-go="tfon"]'); await p.waitForFunction(() => /Two-factor\s*On/.test(document.querySelector(".gf-one-prof").innerText));
  await p.click('.gf-one-prof [data-op="del"]'); assert.equal(await p.isDisabled('[data-go="del"]'), true);
  await p.fill("#gfOneDel", "DELETE"); await p.click('[data-go="del"]'); await p.waitForFunction(() => /Not now/.test(document.querySelector(".gf-one-prof").innerText));
  await p.click('.gf-one-prof [data-op="wipe"]'); await p.fill("#gfOneDel", "delete"); assert.equal(await p.isDisabled('[data-go="wipe"]'), true);
  assert.deepEqual((await p.evaluate(() => window.__one.calls)).filter((c) => c[0] !== "look"), [["tf", "f1", "123456"], ["del", "DELETE"]]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("O6 app updates are in the sidebar; the name opens the profile, the gear Settings", { skip }, async () => {
  const { p, ctx } = await site({ update: true });
  await p.waitForSelector(".gf-upd"); assert.match(await p.innerText(".gf-upd"), /Restart to update/);
  await p.click(".gf-upd"); assert.deepEqual(await p.evaluate(() => window.__one.calls), [["update"]]);
  await p.click("#gfEmail"); await p.waitForSelector('.cd-set-page[data-page="profile"]');
  await p.click(".cd-set-back"); await p.click("#gfGear"); await p.waitForSelector('.cd-set-page[data-page="settings"]');
  await ctx.close();
});

test("O7 a small window: the squares stay, the sidebar slides in under them", { skip }, async () => {
  const { p, ctx, errors } = await site({ width: 640, height: 560, open: "c1" });
  assert.deepEqual(await covered(p, "#gfPlaces"), []);
  assert.ok((await box(p, "#gfApp .cd-head")).t >= 62);
  assert.ok((await box(p, "#cdForm")).b <= 560);
  await p.evaluate(() => dispatchEvent(new CustomEvent("gf:side", { detail: true }))); await p.waitForTimeout(400);
  const s = await box(p, "#gfSideWrap"); assert.equal(s.l, 0); assert.ok(s.t >= 62);
  assert.deepEqual(await covered(p, "#gfPlaces"), []); assert.deepEqual(await covered(p, "#gfColTools"), []);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("O8 the switch off (today's app), and a browser: nothing of it", { skip }, async () => {
  const { p, ctx } = await site({ on: false, open: "c1" });
  assert.deepEqual(await p.evaluate(() => [document.documentElement.classList.contains("gf-one"), typeof window.gfOne, !!document.querySelector(".gf-places, .gf-soon")]), [false, "undefined", false]);
  assert.equal(await p.isVisible("#cdSideMore"), true); assert.equal((await box(p, "#gfSideWrap")).t, 0);
  await p.click("#gfGear"); await p.waitForSelector(".cd-set-page");
  assert.deepEqual(await p.$$eval(".cd-set-item", (b) => b.map((x) => x.textContent.trim())), ["General", "Activity"]);
  await ctx.close();
});
