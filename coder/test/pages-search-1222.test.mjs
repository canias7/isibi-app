// THE SEARCH BOX ON THE PAGES SCREEN (2026-12-22): Coder's real Worker and app on storage in memory (pages-harness-1222.mjs),
// and the new layout (fixtures/one-site.mjs). Made-up accounts, no model call.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { site, chromium } from "./pages-harness-1222.mjs";
import { oneSite } from "./fixtures/one-site.mjs";

const SRC = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const html = (body) => "<!doctype html><html><head><title>T</title></head><body style='font:40px Georgia;padding:60px'>" + body + "</body></html>";
const web = (name, fn) => test(name, { timeout: 180_000, skip: chromium ? false : "Playwright is not here" }, async () => { const s = await site(), open = [], person = s.person; s.person = async (...a) => { const x = await person(...a); open.push(x); return x; }; try { await fn(s); } finally { for (const x of open) if (x.ctx) await x.ctx.unrouteAll({ behavior: "ignoreErrors" }); await s.close(); } });
const until = async (what, fn, ms = 20_000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 50)); } throw new Error("never: " + what); };
const BOX = "#cdPgFind", X = "#cdPgFindX", NONE = "#cdPgNone";
/** The names of the cards that show, in order. */
const shown = (g) => g.$$eval(".cd-pgc", (l) => l.filter((x) => x.getClientRects().length).map((x) => x.querySelector(".cd-pgc-name").lastChild.textContent.trim()));
const sees = (g, q) => g.$eval(q, (x) => x.getClientRects().length > 0).catch(() => false);
/** `n` more pages in someone's list, as the store keeps them. */
async function many(s, who, n) {
  const k = "coder/" + s.people[who].id + "/artifacts/pages.json", at = Date.now();
  const old = s.bucket.m.has(k) ? await (await s.bucket.get(k)).json() : [];
  await s.bucket.put(k, JSON.stringify([...Array.from({ length: n }, (_, i) => ({ id: "p" + String(i).padStart(10, "0"), title: "Page " + i, version: 1, at: at - (i + 1) * 60_000, updated: at - (i + 1) * 60_000, link: ("L" + i).padEnd(22, "x"), ...(i === n - 1 ? { description: "The very last one, about tulips" } : {}) })), ...old]));
}

test("PS1 what counts as a match: every word, any order, capitals, accents, quotes, dashes and hidden marks aside; other scripts keep their own letters", () => {
  const at = SRC.indexOf("  const foldText ="), code = SRC.slice(at, SRC.indexOf("  async function showPagesList()"));
  assert.ok(at > 0, "no search");
  const { foldText, findWords } = new Function(code + " return { foldText, findWords };")();
  const hit = (q, t) => findWords(q).every((w) => foldText(t).includes(w));
  for (const [q, t] of [
    ["report SALES", "Weekly sales report"], ["  sal   rep ", "Weekly sales report"], ["resume", "Résumé"], ["RÉSUMÉ", "resume"], ["re\u0301sume\u0301", "résumé"],
    ["strasse", "Straße"], ["orsted", "Ørsted"], ["lodz", "Łódź"], ["istanbul", "İstanbul"], ["ISPARTA", "ısparta"], ["οδος", "ΟΔΟΣ"], ["οδοσ", "Οδός"], ["елка", "Ёлка"],
    ["week's", "This week’s numbers"], ["2025-2026", "Budget 2025–2026"], ["a b", "a\u00a0b"], ["שלום", "שָׁלוֹם"], ["محمد", "مُحَمَّد"], ["كتاب", "كتـــاب"], ["שלום", "\u200fשלום\u200f"],
    ["東京", "東京の天気"], ["ガイド", "ｶﾞｲﾄﾞ"], ["서울", "서울 여행"], ["🚀", "Launch 🚀 plan"], ["100%", "100% done"], ["<b>", "A <b> tag"], [".*", "regex .* here"], ["", "anything"], [" \u200b ", "anything"],
  ]) assert.ok(hit(q, t), JSON.stringify([q, t]));
  for (const [q, t] of [["sales june", "Weekly sales report"], [".*", "Weekly"], ["か", "がく"], ["कि", "का"], ["🚀", "🎉"]]) assert.ok(!hit(q, t), JSON.stringify([q, t]));
});

web("PS2 typing narrows the list by title and description, yours and shared; a plain line for none; ✕ and Escape clear; opening a page and leaving the screen keep the words; keyboard and screen reader", async (s) => {
  await s.publish("ana", "Café menu", html("Menu"), { description: "Spring dishes" });
  await s.publish("ana", "Weekly sales report", html("Sales"), { description: "Numbers for the team" });
  const q3 = await s.publish("bo", "Team report: Q3", html("Q3"));
  const ana = await s.person("ana"), bo = await s.person("bo"), g = ana.page;
  await bo.api("/page-share/" + q3.linkId, { who: "ana@example.com", role: "viewer" });
  await ana.pages(); await g.waitForSelector(BOX);
  assert.deepEqual(await shown(g), ["Weekly sales report", "Café menu", "Team report: Q3"]);
  assert.equal(await sees(g, X), false, "no ✕ before a word");
  const asked = () => ana.seen.filter((x) => /\/api\/coder\/pages$/.test(x)).length, n = asked();
  await g.type(BOX, "REPORT team", { delay: 0 });
  assert.deepEqual(await shown(g), ["Weekly sales report", "Team report: Q3"]);
  assert.equal(asked(), n, "the server is not asked");
  await until("said", async () => (await g.textContent(".cd-pg-find [role=status]")) === "2 pages found");
  await g.fill(BOX, "CAFE"); assert.deepEqual(await shown(g), ["Café menu"]);
  assert.equal(await sees(g, ".cd-list-sub"), false, "no heading over nothing");
  await g.fill(BOX, "q3"); assert.deepEqual(await shown(g), ["Team report: Q3"]);
  assert.equal(await sees(g, NONE), false);
  await g.fill(BOX, "<b>zebra</b>");
  assert.deepEqual(await shown(g), []);
  assert.equal(await g.innerText(NONE), "No pages match “<b>zebra</b>”.");
  await until("said", async () => /^No pages match/.test(await g.textContent(".cd-pg-find [role=status]")));
  // The ✕ by keyboard, then Escape.
  assert.equal(await g.getAttribute(X, "aria-label"), "Clear search");
  await g.focus(BOX); await g.keyboard.press("Tab"); assert.equal(await g.evaluate(() => document.activeElement.id), "cdPgFindX");
  await g.keyboard.press("Enter");
  assert.deepEqual([await g.inputValue(BOX), (await shown(g)).length, await g.evaluate(() => document.activeElement.id)], ["", 3, "cdPgFind"]);
  await g.keyboard.type("cafe"); assert.equal((await shown(g)).length, 1);
  await g.keyboard.press("Escape"); assert.deepEqual([await g.inputValue(BOX), (await shown(g)).length], ["", 3]);
  assert.equal(await g.getAttribute(BOX, "aria-label"), "Search pages");
  // Opening a page: Escape closes the page and leaves the words.
  await g.fill(BOX, "sales"); await g.click(".cd-pgc:not([hidden]) .cd-pgc-name"); await g.waitForSelector("#cdPageWin");
  await g.focus(BOX); await g.keyboard.press("Escape");
  assert.equal(await g.$$eval("#cdPageWin", (l) => l.length), 0);
  assert.deepEqual([await g.inputValue(BOX), await shown(g)], ["sales", ["Weekly sales report"]]);
  await g.click(".cd-page-back"); await g.click("#cdSidePages"); await g.waitForSelector(BOX);
  assert.deepEqual([await g.inputValue(BOX), await shown(g)], ["sales", ["Weekly sales report"]]);
  assert.deepEqual(ana.errors, []);
});

web("PS3 with the list drawn again under it: the caret and the words stay; sort, pin, Versions, a type and a new page go together with the search", async (s) => {
  await s.publish("ana", "Alpha notes", html("a")); await s.publish("ana", "Beta notes", html("b")); await s.publish("ana", "Gamma", html("c"));
  const ana = await s.person("ana"), g = ana.page;
  await ana.api("/pages", { create: "docs" });
  await ana.pages(); await g.waitForSelector(BOX);
  const docs = (await shown(g))[0];
  await g.fill(BOX, "notes"); assert.deepEqual(await shown(g), ["Beta notes", "Alpha notes"]);
  await g.selectOption("#cdPgSort", "name"); assert.deepEqual(await shown(g), ["Alpha notes", "Beta notes"]);
  // A pin's answer that comes while the person is typing.
  s.bucket.slow = 60;
  const card = (t) => g.locator(".cd-pgc", { hasText: t });
  await card("Beta notes").locator("[data-pg-more]").click(); await card("Beta notes").locator("[data-pg-pin]").click();
  await g.focus(BOX); await g.keyboard.press("Home"); await g.keyboard.type("x");
  await g.waitForSelector(".cd-pgc.is-pinned", { state: "attached" }); s.bucket.slow = 0;
  assert.deepEqual(await g.$eval(BOX, (x) => [x.value, x.selectionStart, document.activeElement === x]), ["xnotes", 1, true]);
  assert.deepEqual(await shown(g), []);
  await g.keyboard.press("Backspace"); assert.deepEqual(await shown(g), ["Beta notes", "Alpha notes"]);
  // Versions opens over the list, and the words typed stay (2027-01-01: a window; before, a list that came and went with its card).
  await card("Beta notes").locator("[data-pg-more]").click(); await card("Beta notes").locator("[data-pg-vers]").click(); await g.waitForSelector(".mm-vers .cd-list-ver");
  await g.keyboard.press("Escape"); await g.waitForSelector(".mm-vers", { state: "detached" }); assert.deepEqual(await shown(g), ["Beta notes", "Alpha notes"]);
  await g.fill(BOX, "beta"); assert.deepEqual(await shown(g), ["Beta notes"]);
  // Within a type.
  await g.click('[data-pg-type="docs"]');
  assert.equal(await g.innerText(NONE), "No Docs pages match “beta”.");
  await g.click(X); assert.deepEqual(await shown(g), [docs]);
  // A new page shows, whatever was typed.
  await g.fill(BOX, "zzz"); await g.click("#cdPgNew"); await g.click('[data-pg-new="docs"]');
  await until("both", async () => (await shown(g)).length === 5);
  assert.equal(await g.inputValue(BOX), "");
  assert.deepEqual(ana.errors, []);
});

web("PS4 no box with no pages, while the list is slow, or when it can't be read; the box goes with the last page", async (s) => {
  const ana = await s.person("ana"), g = ana.page;
  await ana.pages();
  assert.deepEqual([await g.$$eval(BOX, (l) => l.length), await sees(g, "#cdPgEmpty")], [0, true]);
  await s.publish("ana", "Only one", html("x"));
  ana.fault = (u, m) => (m === "GET" && u.pathname === "/api/coder/pages" ? 503 : null);
  await g.goto("https://gofarther.dev/pages"); await g.waitForSelector(".cd-list-err");
  assert.deepEqual([await g.$$eval(BOX, (l) => l.length), await g.$$eval(".cd-list-none", (l) => l.filter((x) => x.getClientRects().length).length)], [0, 0], "not said to have no pages");
  ana.fault = null; s.bucket.slow = 150;
  await g.goto("https://gofarther.dev/pages"); await g.waitForSelector(".cd-list-wait");
  assert.equal(await g.$$eval(BOX, (l) => l.length), 0);
  await g.waitForSelector(BOX); s.bucket.slow = 0;
  await g.fill(BOX, "only"); await g.click("[data-pg-more]"); await g.click("[data-pg-del]"); await g.click(".cd-sure-yes");
  await g.waitForSelector("#cdPgEmpty");
  assert.deepEqual([await g.$$eval(BOX, (l) => l.length), await sees(g, "#cdPgEmpty"), await sees(g, NONE)], [0, true, false]);
  assert.deepEqual(ana.errors, []);
});

web("PS5 1,200 pages: the last one is found, the words half typed load no preview and ask nothing, and each letter is quick", async (s) => {
  await many(s, "ana", 1200);
  const ana = await s.person("ana"), g = ana.page;
  await ana.pages(); await g.waitForSelector(".cd-pgc-frame"); await g.waitForTimeout(1500);
  let reads = 0; s.bucket.onGet = () => { reads++; };
  const loads = () => ana.seen.filter((x) => /page-link\//.test(x)).length, n = loads();
  await g.type(BOX, "tulips LAST", { delay: 30 });
  assert.deepEqual(await shown(g), ["Page 1199"]);
  assert.equal(reads, 0, "read while typing");
  await g.waitForTimeout(1500);
  assert.ok(loads() - n <= 1, loads() - n + " previews loaded");
  await g.fill(BOX, "1199"); assert.deepEqual(await shown(g), ["Page 1199"]);
  const ms = await g.evaluate(() => { const i = document.querySelector("#cdPgFind"), t = performance.now(); for (const v of ["p", "pa", "pag", "page", "page 1", "page 11", "", "p", "", "é"]) { i.value = v; i.dispatchEvent(new Event("input", { bubbles: true })); void i.offsetHeight; } return (performance.now() - t) / 10; });
  assert.ok(ms < 250, ms + " ms a letter");
  assert.deepEqual(ana.errors, []);
});

web("PS6 on a phone and a computer, light and dark: the box, long and right-to-left words fit", async (s) => {
  await s.publish("ana", "תקציב שנתי", html("x")); await s.publish("ana", "Weekly sales report", html("y"));
  for (const theme of ["light", "dark"]) for (const phone of [true, false]) {
    const ana = await s.person("ana", { ...(phone ? { width: 360, height: 740, phone: true } : {}), theme }), g = ana.page, tag = theme + (phone ? " phone" : "");
    await ana.pages(); await g.waitForSelector(BOX);
    await g.fill(BOX, "שנתי תקציב"); assert.deepEqual(await shown(g), ["תקציב שנתי"], tag);
    assert.equal(await g.$eval(BOX, (x) => x.matches(":dir(rtl)")), true, tag);
    await g.fill(BOX, "W".repeat(3000));
    assert.equal((await g.innerText(NONE)).length, 'No pages match “”.'.length + 81, tag);
    for (const q of [".cd-pg-find .gf-search", X, NONE]) { const r = await g.$eval(q, (x) => { const b = x.getBoundingClientRect(); return [b.left >= 0 && b.right <= innerWidth, document.documentElement.scrollWidth <= innerWidth]; }); assert.deepEqual(r, [true, true], tag + " " + q); }
    if (phone) assert.equal(await g.$eval(BOX, (x) => getComputedStyle(x).fontSize), "16px", "a phone doesn't zoom in");
    const [bg, fg] = await g.$eval(BOX, (x) => [getComputedStyle(x.parentNode).backgroundColor, getComputedStyle(x).color]);
    const sum = (c) => c.match(/\d+/g).slice(0, 3).reduce((a, b) => a + Number(b), 0);
    assert.equal(sum(bg) > sum(fg), theme === "light", tag + " colours");
    assert.deepEqual(ana.errors, []);
  }
});

test("PS7 in the new layout, light and dark, wide and small: the same box", { timeout: 120_000, skip: chromium ? false : "Playwright is not here" }, async () => {
  const browser = await chromium.launch();
  try {
    for (const [dark, width, height] of [[true, 1440, 900], [false, 800, 600]]) {
      const { p, ctx, errors } = await oneSite(browser, { dark, width, height });
      await ctx.route("**/api/coder/pages", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, pages: ["Weekly sales report", "Café menu"].map((title, i) => ({ id: "p" + i, title, version: 1, at: Date.now(), link: "https://gofarther.dev/page/" + ("L" + i).padEnd(22, "x") })), shared: [], types: [] }) }));
      await ctx.route("https://gofarther.dev/**", (r) => r.fulfill({ contentType: "text/html", body: "" }));
      await p.click("#cdSidePages"); await p.waitForSelector(BOX);
      await p.fill(BOX, "cafe"); assert.deepEqual(await shown(p), ["Café menu"]);
      const b = await p.$eval(".cd-pg-find", (x) => { const r = x.getBoundingClientRect(), a = document.querySelector("#gfApp").getBoundingClientRect(); return r.left >= a.left && r.right <= a.right && r.width > 200; });
      assert.equal(b, true, width + " wide");
      await p.keyboard.press("Escape"); assert.equal((await shown(p)).length, 2);
      assert.deepEqual(errors, []); await ctx.close();
    }
  } finally { await browser.close(); }
});
