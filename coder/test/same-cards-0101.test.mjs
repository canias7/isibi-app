// THE CARDS CODER AND THE MATES BOTH HAVE ARE ONE CARD (2027-01-01): a page's versions and what to know of a connector, in both, on a computer and a phone,
// light and dark: the same rows, in their places, sizes and colours, and their buttons do what they did. In Chromium, with stand-in servers.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "./phone-site.mjs";
import { open as coderPage, done as done1 } from "./fixtures/mate-skills-open.mjs";
import { open as matePage, done as done2 } from "./fixtures/mate-more-open.mjs";
import { connectors, rec, done as done3 } from "./fixtures/connectors-page.mjs";
import { openChat, T } from "./fixtures/phone-chat.mjs";
import { CODER, MATE, HERE, chatOf } from "./fixtures/ask-cards.mjs";

const skip = chromium || process.env.CODER_TESTS_NEED_BROWSER ? false : "no browser here"; after(async () => { for (const d of [done1, done2, done3]) await d(); });
const DARK = { dark: true, init: "try { localStorage.setItem('gf_theme','dark'); } catch (e) { /* a page's own frame */ }" }, VIEWS = [["computer", {}], ["phone", { phone: true, width: 390, height: 844 }], ["small phone", { phone: true, width: 320, height: 640 }], ["dark", DARK]];
/** Each row of `sel`: what it is and says, where it stands in the first one, its size, letters and colours. */
const calm = (p) => p.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect && a.effect.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))).then(() => 1)); // (a phone's window comes up from the bottom)
const rows = async (p, sel) => (await calm(p), p.evaluate((sel) => { const l = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length), o = l[0].getBoundingClientRect(); return l.map((e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return [e.tagName, e.children.length ? "" : e.textContent.trim(), ...[r.left - o.left, r.top - o.top, r.width, r.height].map(Math.round), s.font, s.color, s.backgroundColor, s.borderRadius, s.borderTopWidth, s.padding].join(" | "); }); }, sel));
const fits = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

// ── 197: a page's versions ──
const H = 36e5, NOW = Date.now(), v = (n, x = {}) => ({ version: n, at: new Date(NOW - (10 - n) * 24 * H).toISOString(), files: 1, ...x });
/** A page with three versions, its first not kept any more; `posts`: what was asked. */
function kept() {
  const k = { posts: [], now: 3, l: [v(3, { label: "With the new flight" }), v(2), v(1, { files: 0 })] };
  k.answer = (b) => { k.posts.push(b); if (b.versions) return { ok: true, version: k.now, versions: k.l }; if (b.view) return { ok: true, url: "data:text/html," + encodeURIComponent("<h1>Version " + b.version + "</h1>") };
    if (b.source) return { ok: true, html: "<h1>Trip</h1>\n<p>" + (b.version === 2 ? "Three days" : "Four days") + "</p>" }; if (b.restore) { k.now = 4; k.l = [v(4, { label: "Restored version 2" }), ...k.l]; return { ok: true, pages: PAGES }; } return undefined; };
  return k;
}
const PAGES = [{ id: "p1", title: "Miami trip plan", version: 3, at: NOW - 50 * H, updated: NOW - 2 * H, link: "https://gofarther.test/page/" + "a".repeat(22) }];
async function versions(who, o) {
  const k = kept(), x = who === "coder" ? await coderPage({ ...o, at: "/pages", wait: false, answer: (q, b) => (/^GET .*\/pages$/.test(q) ? { ok: true, pages: PAGES, shared: [], types: [] } : /^POST .*\/pages$/.test(q) ? k.answer(b) : undefined) })
    : await matePage({ ...o, at: "/gloopy/storage", on: (q, b) => (/^POST .*pages/.test(q) ? k.answer(b) : undefined) });
  const openIt = async () => { if (who === "coder") { await x.p.click('[data-pg-more="p1"]'); await x.p.click('[data-pg-vers="p1"]'); } else { await x.p.click('[data-row="p1"] [data-do="menu"]'); await x.p.click('[data-m="vers"]'); } await x.p.waitForSelector(".mm-vers .cd-list-ver"); };
  await openIt(); return { ...x, k, openIt };
}
const IN = ".mm-vers .mks-box, .mm-vers .mks-box :is(h2, button, select, p, .cd-list-ver, .cd-list-ver *, .cd-list-cmp, .cd-list-cmp *, .cd-list-vview, .cd-list-vview *, .cd-list-diff, .cd-list-diff *)";
for (const [at, o] of VIEWS) test("SC1 a page's versions are one window for Coder and the Mates (" + at + "): open, with an old one looked at, and with two compared", { skip, timeout: 120e3 }, async () => {
  const got = [];
  for (const who of ["coder", "mate"]) {
    const x = await versions(who, o), { p } = x; try {
      const a = await rows(p, IN); assert.equal(await p.locator('.mm-vers [role="dialog"]').getAttribute("aria-label"), "Versions of Miami trip plan");
      // (The buttons stand under one another, and nothing has the browser's own look.)
      const mid = await p.$$eval(".mm-vers [data-pg-view]", (l) => l.map((e) => e.getBoundingClientRect().left)); assert.equal(new Set(mid).size, 1, "View under View"); assert.equal(await p.$eval(".mm-vers select", (e) => getComputedStyle(e).appearance), "none");
      if (o.phone) assert.deepEqual(await p.evaluate(() => { const r = document.querySelector(".mm-vers .mks-box").getBoundingClientRect(), b = document.querySelector("[data-pg-cmp]").getBoundingClientRect(), f = document.querySelector(".cd-list-cmp").getBoundingClientRect(); return [r.left, Math.round(innerWidth - r.right), Math.round(innerHeight - r.bottom), Math.round(f.width - b.width)]; }), [0, 0, 0, 0], "from the bottom of a phone, Compare as wide as its row");
      await p.click('[data-pg-view="2"]'); await p.frameLocator(".cd-list-vframe").locator("h1").waitFor(); const c = await rows(p, IN); assert.equal(await p.innerText('[data-pg-view="2"]'), "Hide"); await p.click('[data-pg-view="2"]'); await p.waitForSelector(".cd-list-vframe", { state: "detached" });
      await p.click("[data-pg-cmp]"); await p.waitForSelector(".cd-list-diff"); const d = await rows(p, IN); assert.equal(await p.innerText(".cd-list-diff"), "  <h1>Trip</h1>\n- <p>Three days</p>\n+ <p>Four days</p>"); assert.equal(await fits(p), true);
      got.push([a, c, d]); assert.deepEqual(x.errors, []);
    } finally { await x.end(); }
  }
  for (const [i, n] of ["open", "looked at", "compared"].entries()) { assert.ok(got[0][i].length > 12, n); assert.deepEqual(got[1][i], got[0][i], at + ", " + n); }
});
test("SC2 its keys and buttons, in both: Esc closes it, Restore asks first; the X, a press beside it and Back close it too; one that can't be read is said on the page", { skip, timeout: 120e3 }, async () => {
  for (const who of ["coder", "mate"]) {
    const x = await versions(who, {}), { p, k } = x, gone = () => p.waitForSelector(".mm-vers", { state: "detached" }); try {
      await p.keyboard.press("Escape"); await gone(); assert.ok(await p.evaluate((q) => document.activeElement.matches(q), who === "coder" ? '[data-pg-more="p1"]' : '[data-do="menu"]'), who + ": the keyboard is back at its three dots"); await x.openIt();
      await p.click('[data-pg-restore="2"]'); await p.click(".cd-sure-ask .cd-sure-yes"); await p.waitForFunction(() => /Version 4 · Restored version 2/.test(document.querySelector(".mm-vers").innerText)); assert.deepEqual(k.posts.find((b) => b.restore), { restore: "p1", version: 2 });
      assert.deepEqual(await p.$$eval(".mm-vers .cd-list-ver em", (l) => l.map((e) => e.textContent)), ["Current", "Not kept"]);
      await p.click(".mm-vers [data-x]"); await gone(); await x.openIt(); await p.mouse.click(4, 4); await gone(); await x.openIt(); await p.evaluate(() => history.back()); await gone(); assert.match(new URL(p.url()).pathname, who === "coder" ? /^\/pages$/ : /storage$/, who + ": still on its page");
      k.answer = null; if (who === "coder") await p.route("**/api/coder/pages", (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "The versions are away for a moment." }) })); else await p.route("**/pages**", (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "The versions are away for a moment." }) }));
      if (who === "coder") { await p.click('[data-pg-more="p1"]'); await p.click('[data-pg-vers="p1"]'); } else { await p.click('[data-row="p1"] [data-do="menu"]'); await p.click('[data-m="vers"]'); } await p.getByText("The versions are away for a moment.").waitFor(); assert.equal(await p.locator(".mm-vers").count(), 0);
    } finally { await x.end(); }
  }
});
test("SC4 with the question before a Restore open, Esc closes that question and the window under it stays, for Coder and a Mate", { skip, timeout: 60e3 }, async () => {
  for (const who of ["coder", "mate"]) {
    const x = await versions(who, {}), { p, k } = x; try {
      await p.click('[data-pg-restore="2"]'); await p.waitForSelector(".cd-sure-ask"); await p.keyboard.press("Escape"); await p.waitForSelector(".cd-sure-ask", { state: "detached" }); assert.equal(await p.locator(".mm-vers").count(), 1, who + ": the window stays"); assert.ok(!k.posts.some((b) => b.restore));
    } finally { await x.end(); }
  }
});

// ── 202: what to know of a connector ──
for (const [at, o] of VIEWS) test("SC3 what to know of a connector is the gray card, in Coder and in the Mates (" + at + "): not one of ours, and its tools changed", { skip, timeout: 120e3 }, async () => {
  const got = [], have = () => [rec("c9", "Shop orders", { custom: true, changes: { added: ["create_table"], changed: ["search"], removed: ["old_tool"] } })];
  for (const who of ["coder", "mate"]) {
    const x = await connectors({ ...o, ...(who === "coder" ? { gh: "on" } : {}), have: have() }), { p } = x; try {
      await x.row("Shop orders").locator("button").first().click(); await p.waitForSelector(".mcx-say [data-cx=seen]"); const t = await p.$$eval(".mcx-say", (l) => l.map((e) => e.innerText));
      assert.match(t[0], /^Custom connector\. It isn’t one of the connectors Go Farther checked\. Only connect servers you trust/); assert.match(t[1], /^Its tools changed since you last looked\.\nNew: Create table\nChanged: Search\nRemoved: Old tool\s+Mark as seen$/);
      const css = await p.$eval(".mcx-say", (e) => { const s = getComputedStyle(e), b = getComputedStyle(document.querySelector(".mcx-say button")), r = getComputedStyle(document.documentElement), c = (n) => { const i = document.createElement("i"); i.style.color = r.getPropertyValue(n); e.append(i); const v = getComputedStyle(i).color; i.remove(); return v; }; return [s.backgroundColor === c("--ga-bg"), s.borderTopWidth, s.borderRadius, b.backgroundColor === c("--ga-k"), b.borderRadius, b.fontFamily === s.fontFamily]; }); assert.deepEqual(css, [true, "0px", "22px", true, "19px", true], who + ": as an ask's card");
      got.push([(await rows(p, ".mcx-say")).map((r) => r.replace(/^DIV \|.*?\d+ \| \d+ \| (\d+) \| \d+ \|/, "$1 wide")), await rows(p, ".mcx-say + .mcx-say, .mcx-say + .mcx-say *")]); assert.equal(await fits(p), true);
      await p.evaluate(() => document.querySelector(".mcx-say [data-cx=seen]").click()); await p.waitForFunction(() => document.querySelectorAll(".mcx-say").length === 1); assert.match(await p.innerText(".mcx-say"), /^Custom connector/); assert.deepEqual(x.errors, []);
    } finally { await x.end(); }
  }
  assert.deepEqual(got[1], got[0], at);
});

// ── 131 and 11: the chat's own cards ──
const SITE = (o = {}) => ({ width: 1180, height: 800, touch: false, ua: undefined, ...o }), once = (() => { let b = null; after(async () => { if (b) await b.close(); }); return async () => (b = b || await chromium.launch()); })();
test("SC5 a question you answered, behind Show: it says how it was answered with a Mate as in Coder; one you skipped says Declined", { skip, timeout: 90e3 }, async () => {
  const b = await once(), Q = (o) => ({ type: "question", questions: [{ header: "Payment", text: "How should people pay?", options: [{ label: "By card", description: "Stripe takes it" }, { label: "By invoice", description: "You send a bill" }] }], at: T + 1000, turn: 2, ...o });
  const say = async (who, end) => { const c = await openChat(b, who, [{ type: "user", text: "Make a buy button", at: T, turn: 2 }, Q(who === "coder" ? { pid: "q1" } : { id: "q1" }), end, { type: "done", text: "Good.", at: T + 9000, turn: 3 }], SITE()); await c.p.click(c.A + "[data-qline-show]"); await c.p.waitForSelector(".cd-qpop-box");
    const r = await c.p.evaluate(() => { const k = document.querySelector(".cd-qpop-box"), o = k.getBoundingClientRect(); return [...k.querySelectorAll(".cd-perm-done, .cd-perm-done *, .cd-ask-row, h2")].map((e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return [e.textContent.trim(), ...[r.left - o.left, r.top - o.top, r.width, r.height].map(Math.round), s.font, s.color].join(" | "); }); }); await c.end(); return r; };
  const mate = (text) => ({ type: "user", text, at: T + 5000, turn: 3 }), coder = (x) => ({ type: "permanswer", pid: "q1", at: T + 5000, turn: 2, ...x });
  for (const [m, c, word] of [[mate("By card"), coder({ choice: "answers", picks: [{ options: [0] }] }), "✓ Answered"], [mate("I skipped your question. Decide for yourself and go on."), coder({ choice: "skip" }), "Declined"]]) { const a = await say("coder", c), x = await say("mate", m); assert.deepEqual(x, a, word); assert.ok(a.some((l) => l.startsWith(word + " | ")), word + " in " + a.join("\n")); }
});
test("SC6 what a page may do, in the card before it is published, has the letters of that card's box, light and dark", { skip, timeout: 90e3 }, async () => {
  const b = await once(), caps = [{ name: "downloads", meaning: "It can save a file on your computer." }];
  for (const dark of [false, true]) {
    const who = "coder", [, says, e] = structuredClone(CODER.find((x) => x[0] === "page")), c0 = chatOf(who, says, { ...e, caps }), c = await openChat(b, who, c0.events, { ...c0.o, ...SITE({ dark }) });
    const [ul, box] = await c.p.evaluate((A) => { const u = document.querySelector(A + ".gf-askc .cd-perm-caps"), l = (e) => { const s = getComputedStyle(e); return [s.fontSize, s.lineHeight, s.color]; }; return [l(u), l(u.closest(".gf-askc-in"))]; }, c.A); assert.deepEqual(ul, box, who + (dark ? ", dark" : "")); await c.end();
  }
});

// ── 70 and 109 in a group of Mates ──
test("SC7 in a group of Mates an error and the wait for a computer look as in a Mate's own chat: red letters without a bubble, and the gray card; on a computer, a phone and in the dark", { skip, timeout: 120e3 }, async () => {
  const b = await once(), TR = { id: "gloopy-travel", name: "Travel", look: { shape: "bunny" } }, RO = { id: "gloopy-rosa", name: "Rosa", look: { shape: "cat" } }, ERR = "The answer could not be finished because the server is busy at the moment.";
  const look = (c, sel) => c.p.evaluate((sel) => { const k = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length).pop(), o = k.getBoundingClientRect(), first = document.querySelector(".mg-thread .cd-ai, .cd-thread .cd-ai"); return { at: Math.round(o.left - first.getBoundingClientRect().left), l: [k, ...k.querySelectorAll("*")].map((e) => { const s = getComputedStyle(e); return [e.tagName, s.fontSize, s.lineHeight, s.fontWeight, s.color, s.backgroundColor, s.borderRadius, s.padding].join(" | "); }), says: k.innerText.replace(/\s+/g, " ").trim() }; }, sel);
  const group = async (g, o) => { const base = { id: "group-0123456789ab", group: true, name: "Miami trip", at: T, status: "idle", members: [RO, TR], last: "" }, says = [{ type: "user", text: "Find us a hotel", at: T, mid: "m1" }, { type: "said", by: RO.id, text: "Hotel Miramar is on the beach.", at: T + 1000 }];
    const c = await openChat(b, "mate", [{ type: "user", text: "Hi", at: T }, { type: "done", text: "Hello", at: T + 1000 }], { ...o, api: (k) => (/^GET .*\/gloopy\/groups$/.test(k) ? { ok: true, groups: [base] } : /^GET .*\/gloopy\/groups\//.test(k) ? { ok: true, group: { ...base, queue: [], now: null, waits: {}, ...g, events: [...says, ...(g.events || [])] } } : undefined) });
    await c.p.evaluate(() => window.gfPhoneUI && window.gfPhoneUI.on() && window.gfPhoneUI.toList()); await c.p.waitForSelector('[data-gl^="group-"]', { state: "attached" }); await c.p.evaluate(() => document.querySelector('[data-gl^="group-"]').click()); await c.p.waitForSelector(".mg-thread .cd-ai"); return c; };
  for (const [at, o] of [["computer", SITE()], ["phone", {}], ["dark", SITE({ dark: true })]]) {
    const own = async (ev, sel, more = {}) => { const c = await openChat(b, "mate", [{ type: "user", text: "Hi", at: T }, { type: "done", text: "Hello", at: T + 1000 }, { type: "user", text: "And now?", at: T + 2000 }, ...ev], { ...o, ...more }); await c.p.waitForSelector(sel); const r = await look(c, sel); await c.end(); return r; };
    const g = await group({ events: [{ type: "error", by: TR.id, text: ERR, at: T + 2000 }] }, o), e = await look(g, ".mg .cd-err"); await g.end(); assert.deepEqual(e, await own([{ type: "error", text: ERR, at: T + 3000 }], "#gfGloopyApp .cd-thread .cd-err"), at + ": an error");
    const w = await group({ now: { to: TR.id, at: T + 3000 }, held: "full" }, o), x = await look(w, ".mg .wl"), bg = await w.p.evaluate(() => { const d = document.createElement("div"); d.style.background = "var(--ga-bg)"; document.querySelector(".mg-thread").append(d); return getComputedStyle(d).backgroundColor; }); await w.end(); assert.equal(x.says, "All computers are in use Your message is kept and goes out by itself."); assert.deepEqual([x.at, x.l[0].split(" | ").slice(5)], [0, [bg, "22px", "14px"]], at + ": the gray card, at the bubbles' edge");
  }
});

// ── A card you said No to ──
for (const [at, site] of [["computer", { width: 1000, height: 900, touch: false, ua: undefined }], ["phone", {}], ["dark phone", { dark: true }]]) test("SC8 a card you declined leaves the same row with a Mate as in Coder, your note in quotes under it (" + at + ")", { skip, timeout: 90e3 }, async () => {
  const NOTE = "Put it in my notes instead", words = JSON.stringify({ title: "Miami packing list" }), no = (e, comment) => [{ ...e, at: T + 3 }, { type: "permanswer", pid: e.pid, choice: "no", ...(comment ? { comment } : {}), at: T + 4 }], of = (l, n) => structuredClone(l.find((x) => x[0] === n).at(-1)), say = (e, note) => [e, { type: "user", card: true, text: "Denied: " + e.step + (note ? "\n\n" + note : ""), at: T + 4 }];
  const con = { type: "permission", pid: "c1", tool: "connector", hookTool: "mcp__notion__create_page", what: "Use Notion: Create page", logo: "notion.svg", input: words }, cmd = (pid) => ({ type: "permission", pid, tool: "bash", lines: ["ls -la"] }), mine = { ...of(MATE, "command"), step: "Run a command: ls -la" };
  const look = async (who, events, project) => {
    const b = await chromium.launch(), c = await openChat(b, who, [{ type: "user", text: "Go.", at: T }, { type: who === "mate" ? "done" : "text", text: "It’s ready.", at: T + 1 }, ...events, { type: who === "mate" ? "done" : "text", text: "All right.", at: T + 5 }], { site, project }); await c.p.waitForSelector(c.A + ".cd-rejline");
    const r = await c.p.evaluate((A) => { const say = document.querySelector(A + ".cd-ai .cd-p, " + A + ".cd-ai p") || document.querySelector(A + ".cd-ai"), g = document.createRange(); g.selectNodeContents(say); const left = g.getBoundingClientRect().left; return { mine: document.querySelectorAll(A + ".cd-user").length, rows: [...document.querySelectorAll(A + ".cd-rejline")].map((e) => [".cd-rejline-ic", ".cd-cmd-verb", ".cd-st-rej", ".cd-st-why"].map((q) => { const x = e.querySelector(q); if (!x) return null; const s = getComputedStyle(x), b = x.getBoundingClientRect(); return [x.textContent.trim(), Math.round(b.left - left), Math.round(b.top - e.getBoundingClientRect().top), Math.round(b.height), s.fontSize, s.fontWeight, s.color]; })) }; }, c.A); await c.end(); await b.close(); return r;
  };
  const coder = await look("coder", [...no(con, NOTE), ...no(cmd("c2"))]); assert.deepEqual(coder.rows.map((r) => r.map((x) => x && x[0])), [["", "Add this page to Notion", "·Declined", "“" + NOTE + "”"], ["", "ls -la", "·Declined", null]]);
  assert.equal(coder.rows[0][0][1], 0, "it starts where the words in the bubbles do");
  assert.deepEqual(await look("mate", [...say(of(MATE, "connector"), NOTE), ...say(mine)], {}), coder, "a Mate in the cloud");
  assert.deepEqual(await look("mate", [...no({ ...of(HERE, "connector"), pid: "h1" }, NOTE), ...no({ ...of(HERE, "command"), pid: "h2" })], { here: true }), coder, "a Mate on this computer");
});
