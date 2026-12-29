// THE APP'S UPDATE ITEM AND WHAT'S NEW IN THE SIDEBAR (2026-12-29; public/update-item.js, public/whats-new.js): just above the
// account row in Coder's and in Mates' sidebar, light and dark; What's new's own window; and nothing of it outside the desktop app.
// (NEWS_SHOTS=<dir> saves pictures.)
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { oneSite, bridge } from "./fixtures/one-site.mjs";
import { site as phoneSite } from "./phone-site.mjs";
import { phoneApi } from "./fixtures/phone-list.mjs";
const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
const pw = (() => { for (const p of [join(here, ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const skip = pw ? false : "no browser here", DIR = process.env.NEWS_SHOTS || "";
let browser = null;
const mate = (id, name, shape, color, h) => ({ id: "gloopy-" + id, name, look: { shape, color: "pick-" + color }, status: "idle", at: Date.now() - h * 36e5, last: "A word from " + name, turn: 1, job: "" });
const MATES = [mate("rosa", "Rosa", "bunny", "pink", 1), mate("money", "Money", "robot", "teal", 2), mate("inbox", "Inbox", "cat", "blue", 3)];
/** The page in the app: `mates`, with three Mates; without, Mates is not on for the account. */
async function site({ mates = false, ...o }) {
  browser = browser || await require(pw).chromium.launch(); const scale = DIR ? 2 : 1; if (!mates) return oneSite(browser, { scale, ...o });
  const x = await phoneSite(browser, { width: 1440, height: 900, dark: true, touch: false, scale, start: "/gloopy", ready: false, reduced: true, api: phoneApi({ mates: () => MATES, chats: () => [], groups: () => [] }).api, ...o, init: bridge({ on: true, platform: "darwin", ...o }) });
  await x.page.waitForSelector("#gfRecents .gls-bot"); await x.page.waitForTimeout(300); return { p: x.page, ctx: x.ctx, errors: x.errors };
}
test.after(async () => { if (browser) await browser.close(); });

const { loadNotes, NOTES_DIR } = require("../desktop/whats-new.js");
const versions = loadNotes(NOTES_DIR), V = versions[0].version;
const news = (o = {}) => ({ version: V, versions, pending: { ...versions[0], auto: false }, ...o });
// (Mates' side with Mates in it, and where it is not on for the account: "Coming soon".)
const PLACES = [["coder", {}], ["assistant", { mates: true }], ["assistant", {}]];
const item = (p) => p.$$eval(".gf-updbox:not([hidden]) .gf-upd", (l) => l.filter((e) => getComputedStyle(e).visibility === "visible" && e.getClientRects().length).map((e) => e.innerText.replace(/\s+/g, " ").trim()));
const there = (p, s) => p.$$eval(s, (l) => l.length > 0);
const calls = (p, k) => p.evaluate((x) => window.__one.calls.filter((c) => c[0] === x).length, k);
const shot = async (p, name, clip) => { if (DIR) await p.screenshot({ path: join(DIR, name + ".png"), ...(clip ? { clip } : {}) }); };
const SIDE = { x: 0, y: 0, width: 290, height: 900 };
/** The contrast of an element's words on what is behind them. */
const contrast = (p, s) => p.$$eval(s, (l) => Math.min(...l.map((e) => {
  const rgb = (c) => (c.match(/[\d.]+/g) || []).map(Number); let b = e, bg = null;
  while (b) { const c = rgb(getComputedStyle(b).backgroundColor); if (c.length === 3 || c[3] === 1) { bg = c; break; } b = b.parentElement; }
  const L = (c) => { const [r, g, u] = c.slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * u; };
  const [a, z] = [L(rgb(getComputedStyle(e).color)), L(bg || [255, 255, 255])].sort((x, y) => y - x); return (a + 0.05) / (z + 0.05);
})));

test("WP1 every state in both sidebars, light and dark: just above the account row, readable, and nothing with no update", { skip }, async () => {
  for (const dark of [false, true]) for (const [place, more] of PLACES) {
    const tag = place + (more.mates ? "" : " (Mates off)") + (dark ? " dark" : " light"), { p, ctx, errors } = await site({ dark, place, ...more, update: { state: "available", version: "9.9.9" } });
    await p.waitForSelector("#gfUpd .gf-upd");
    assert.deepEqual(await item(p), ["Download update 9.9.9"], tag);
    const at = await p.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), a = r("#gfUpd .gf-upd"), b = r(".gf-me"), side = r(".gf-col"); return { gap: b.top - a.bottom, left: a.left - side.left, right: side.right - a.right, h: a.height, hit: !!document.elementFromPoint(a.left + 60, a.top + a.height / 2).closest(".gf-upd") }; });
    assert.ok(at.gap >= 0 && at.gap <= 16 && at.left >= 0 && at.right >= 0 && at.h >= 28 && at.hit, tag + " " + JSON.stringify(at));
    assert.ok(await contrast(p, "#gfUpd .gf-upd-t, #gfUpd .gf-upd-v") >= 4.5, tag + ": readable");
    if (more.mates || place === "coder") await shot(p, "side-" + place + "-download-" + (dark ? "dark" : "light"), SIDE);
    await p.evaluate(() => window.__one.update({ state: "downloading", version: "9.9.9", percent: 45 })); assert.match((await item(p))[0], /^Downloading update… 45%/, tag); assert.equal(await there(p, "#gfUpd [data-upd]"), false, tag + ": nothing to press while it downloads");
    await p.evaluate(() => window.__one.update({ state: "ready", version: "9.9.9" })); assert.deepEqual(await item(p), ["Restart to update"], tag);
    await p.click("#gfUpd [data-upd]"); assert.equal(await calls(p, "update"), 1, tag + ": the app's own restart, with its question");
    await p.evaluate(() => window.__one.update(null)); assert.deepEqual(await item(p), [], tag + ": no update, nothing");
    assert.deepEqual(errors, [], tag); await ctx.close();
  }
});

test("WP2 What's new in both sidebars, light and dark: opened from its item it is seen and gone; all updates and back; Escape and Got it", { skip }, async () => {
  for (const dark of [false, true]) for (const [place, more] of PLACES) {
    const tag = place + (more.mates ? "" : " (Mates off)") + (dark ? " dark" : " light"), { p, ctx, errors } = await site({ dark, place, ...more, news: news() });
    await p.waitForSelector("#gfNews .gf-upd"); assert.deepEqual(await item(p), ["What’s new " + V], tag); assert.equal(await there(p, ".gf-news"), false, tag + ": not by itself, it was once");
    assert.ok(await contrast(p, "#gfNews .gf-upd-t, #gfNews .gf-upd-v") >= 4.5, tag);
    const named = more.mates || place === "coder"; if (named) await shot(p, "side-" + place + "-whatsnew-" + (dark ? "dark" : "light"), SIDE);
    if (named) await p.click("#gfNews .gf-upd"); else { await p.focus("#gfNews .gf-upd"); await p.keyboard.press("Enter"); } // (with the keys as well)
    await p.waitForSelector(".gf-news [role=dialog]");
    assert.equal(await p.$eval(".gf-news [role=dialog]", (e) => e.getAttribute("aria-label")), "What’s new in Go Farther " + V, tag);
    assert.deepEqual(await p.$$eval(".gf-news li", (l) => l.map((e) => e.textContent)), [...versions[0].new, ...versions[0].fixed], tag);
    assert.equal(await calls(p, "newsShown"), 1, tag); assert.deepEqual(await item(p), [], tag + ": seen");
    assert.ok(await contrast(p, ".gf-news .cd-sure-title, .gf-news .cd-sure-text, .gf-news h3, .gf-news li, .gf-news button") >= 4.5, tag + ": readable");
    const b = await p.$eval(".gf-news .cd-sure-box", (e) => { const r = e.getBoundingClientRect(); return [r.top >= 0, r.bottom <= innerHeight, Math.abs((r.left + r.right) / 2 - innerWidth / 2) < 1, getComputedStyle(e).backgroundColor]; });
    assert.deepEqual(b.slice(0, 3), [true, true, true], tag); assert.equal(b[3] === "rgb(255, 255, 255)", !dark, tag + ": the page's own look");
    if (place === "coder" || more.mates) await shot(p, "window-" + place + "-" + (dark ? "dark" : "light"));
    await p.click(".gf-news [data-all]"); assert.equal(await p.$$eval(".gf-news-v", (l) => l.length), versions.length, tag);
    assert.deepEqual(await p.$$eval('.gf-news [aria-expanded="true"]', (l) => l.map((e) => e.dataset.ver)), [V], tag); assert.ok(await contrast(p, ".gf-news em, .gf-news-back") >= 4.5, tag);
    if (place === "coder") await shot(p, "window-all-" + (dark ? "dark" : "light"));
    const two = versions[1].version; await p.click('.gf-news [data-ver="' + two + '"]'); assert.equal(await p.$$eval('.gf-news [aria-expanded="true"]', (l) => l.length), 2); assert.equal(await p.evaluate(() => document.activeElement.dataset.ver), two, tag + ": the keys stay on the row");
    await p.click(".gf-news [data-back]"); assert.ok(await there(p, ".gf-news [data-all]")); await p.keyboard.press("Escape"); assert.equal(await there(p, ".gf-news"), false, tag);
    assert.deepEqual(errors, [], tag); await ctx.close();
  }
});

test("WP3 by itself once after an update; closed without Got it the item stays; Got it takes it away; Tab stays inside; with an update waiting both show", { skip }, async () => {
  for (const [place, more] of PLACES) {
    const { p, ctx, errors } = await site({ place, ...more, news: news({ pending: { ...versions[0], auto: true } }), update: { state: "available", version: "9.9.9" } });
    await p.waitForSelector(".gf-news"); assert.equal(await calls(p, "newsOpened"), 1, place); assert.equal(await calls(p, "newsShown"), 0, place);
    assert.equal(await p.evaluate(() => document.activeElement.hasAttribute("data-ok")), true);
    for (let i = 0; i < 5; i++) { await p.keyboard.press("Tab"); assert.equal(await p.evaluate(() => !!document.activeElement.closest(".gf-news")), true, place + ": Tab " + i); }
    await p.mouse.click(5, 450); assert.equal(await there(p, ".gf-news"), false, place + ": a click beside it closes it"); assert.deepEqual(await item(p), ["Download update 9.9.9", "What’s new " + V], place);
    await p.waitForTimeout(1000); assert.equal(await there(p, ".gf-news"), false, place + ": once");
    await p.click("#gfNews .gf-upd"); await p.click(".gf-news [data-ok]"); assert.equal(await there(p, ".gf-news"), false); assert.deepEqual(await item(p), ["Download update 9.9.9"], place);
    assert.deepEqual(errors, [], place); await ctx.close();
  }
});

test("WP4 it waits for the sign-in, and for a question already on the screen", { skip }, async () => {
  const { p, ctx } = await site({ news: news({ pending: { ...versions[0], auto: true } }), init: "document.addEventListener('DOMContentLoaded', () => { const d = document.createElement('div'); d.className = 'cd-sure'; d.id = 'asks'; document.body.append(d); });" });
  await p.waitForTimeout(1200); assert.equal(await there(p, ".gf-news"), false, "not over a question");
  await p.evaluate(() => { document.getElementById("asks").remove(); document.getElementById("gfShell").hidden = true; }); await p.waitForTimeout(1000); assert.equal(await there(p, ".gf-news"), false, "not signed in yet");
  await p.evaluate(() => { document.getElementById("gfShell").hidden = false; }); await p.waitForSelector(".gf-news", { timeout: 5000 });
  await ctx.close();
});

test("WP5 later: from the app's Help menu (a page not up yet, or open) and from Settings, Help, with nothing left to see", { skip }, async () => {
  const none = { pending: null };
  const a = await site({ news: news({ ...none, asked: true }) }); await a.p.waitForSelector(".gf-news"); await a.ctx.close();
  const { p, ctx, errors } = await site({ news: news(none) }); assert.deepEqual(await item(p), []);
  await p.click("#gfGear"); await p.click('.cd-set-item[data-set="help"], [data-ac="help"]'); await p.click('[data-ac="news"]'); await p.waitForSelector(".gf-news"); await shot(p, "settings-help-whatsnew");
  await p.keyboard.press("Escape"); assert.equal(await there(p, ".gf-news"), false); assert.ok(await there(p, '[data-ac="news"]'), "Settings is still open under it");
  assert.deepEqual(errors, []); await ctx.close();
});

test("WP6 a browser, a phone and an app from before it: no item, no window, no row in Settings, and nothing breaks", { skip }, async () => {
  for (const o of [{ web: true, on: false }, { web: true, on: false, width: 390, height: 844 }, { news: null }]) {
    const { p, ctx, errors } = await site(o); assert.deepEqual(await item(p), []); assert.equal(await p.evaluate(() => typeof window.GfNews), "undefined"); assert.equal(await there(p, ".gf-news"), false);
    await p.evaluate(() => window.CoderPage.open("help")); await p.waitForSelector('[data-ac="report"]'); assert.equal(await there(p, '[data-ac="news"]'), false); assert.deepEqual(errors, []); await ctx.close();
  }
});
