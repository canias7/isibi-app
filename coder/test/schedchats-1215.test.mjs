// "FROM YOUR CHATS" ON THE SCHEDULE PAGE (owner-approved, 2026-12-15; mockup schedmock 1-3): the timers and watched pages a
// chat set up while it worked, taken out of the chat's Background window, are listed under the page's own tasks for every
// chat: grouped by chat (its name a link that opens it), each row its kind, text and when, a round Stop that asks "Stop this?
// Yes No" in the row and then does what the chat's own Stop did. Empty: "Nothing scheduled from your chats".
//   SCH1 the Worker's GET /chat-timers: every chat's goal, watched pages (paused marked) and kept crons; only chats with any.
//   SCH2 the page's rows: the Worker's and the open app's own local timers (LCRON) merged, grouped by chat, kinds and whens.
//   SCH3 in the browser: the section renders grouped, Stop asks then calls the right route, the chat link opens the chat,
//        the empty state.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { chatTimers } from "../src/coder-chat-timers.mjs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const ROUTES = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); } catch { chromium = null; }

function memBucket(init = {}) {
  const m = new Map(Object.entries(init).map(([k, v]) => [k, JSON.stringify(v)]));
  return { get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); }, list: async () => ({ objects: [] }) };
}

test("SCH1 GET /chat-timers: each chat's goal, watched pages (paused marked) and kept crons; chats with nothing are left out", async () => {
  const now = Date.UTC(2026, 11, 15, 14, 0);
  const b = memBucket({
    "coder/u1/shop-a1/meta.json": { id: "shop-a1", goal: { condition: "All tests pass", at: now - 5 * 60000 } },
    "coder/u1/bake-b2/meta.json": { id: "bake-b2" },
    "coder/u1/none-c3/meta.json": { id: "none-c3" },
    "coder/u1/page-watches.json": { chats: { "bake-b2": [{ owner: "u1", id: "pabcdefghij", title: "Menu draft", at: 2 }, { owner: "u1", id: "pzzzzzzzzzz", title: "Old page", at: 1 }] }, stopped: {} },
    "coder/u1/artifacts/comment-pause.json": { all: 0, pages: { pzzzzzzzzzz: 5 } },
  });
  const r = await chatTimers(b, "u1", [{ id: "shop-a1", title: "Shop", where: "local" }, { id: "bake-b2", title: "Bakery site", where: "local" }, { id: "none-c3", title: "Quiet" }], now);
  assert.equal(r.ok, true);
  assert.deepEqual(r.chats.map((c) => c.id), ["shop-a1", "bake-b2"]);
  assert.deepEqual(r.chats[0].goal, { condition: "All tests pass", at: now - 5 * 60000 });
  assert.deepEqual(r.chats[1].watches, [{ id: "pabcdefghij", title: "Menu draft" }, { id: "pzzzzzzzzzz", title: "Old page", paused: true }]);
  assert.equal(r.chats[0].where, "local");
  // (A chat whose replies were stopped: every watch paused.)
  const b2 = memBucket({ "coder/u1/page-watches.json": { chats: { "bake-b2": [{ owner: "u1", id: "pabcdefghij", title: "Menu", at: 2 }] }, stopped: { "bake-b2": 9 } } });
  assert.equal((await chatTimers(b2, "u1", [{ id: "bake-b2" }], now)).chats[0].watches[0].paused, true);
  // The route.
  assert.match(ROUTES, /parts\[0\] === "chat-timers" && parts\.length === 1 && request\.method === "GET"\) return json\(await chatTimers\(bucket, uid, await listChats\(bucket, uid\)\)\)/);
});

// THE PAGE'S PART, run here with the page's own code (as local-cron-1207's LC5): from LCRON to chatTimerGroups.
function pageCron(now) {
  const from = PAGE.indexOf("  const LCRON = new Map();"), to = PAGE.indexOf("  // /resume (previous session) AFTER /clear");
  assert.ok(from > 0 && to > from);
  const env = { S: { project: null, running: false }, LT: new Map(), LT_ENDING: new Map(), LT_SENDING: new Map(), notes: [] };
  const fn = new Function("env", "T", `
    const S = env.S, LT = env.LT, LT_ENDING = env.LT_ENDING, LT_SENDING = env.LT_SENDING, GLOOPY = false;
    const Date = class extends globalThis.Date { constructor(...a) { if (a.length) super(...a); else super(T); } static now() { return T; } };
    const ltOn = () => false, localSend = () => {}, ltBgTurn = async () => true;
    const note = (t) => env.notes.push(t);
    const esc = (s) => String(s); const draw = () => {};
    const setInterval = () => 1, clearInterval = () => {};
    ${PAGE.slice(from, to)}
    return { LCRON, lcApply, lcStop, lcClock, chatTimerGroups, lcWords };`);
  return { ...fn(env, now), env };
}

test("SCH2 the rows: the Worker's and the open app's local timers merged, grouped by chat, with their kinds and whens", () => {
  const now = new Date(2026, 11, 15, 14, 20, 0).getTime();
  const P = pageCron(now);
  P.lcApply("shop-a1", { cronAdds: [{ id: "a1b2c3d4", cron: "*/10 * * * *", prompt: "Check the deploy and tell me if anything failed", recurring: true, expires: now + 86400000 }] }, "remind me");
  P.lcApply("shop-a1", { wakeup: { at: now + 10 * 60000, prompt: "look again", reason: "waiting for the build to finish" } }, "/loop check the build");
  P.lcApply("only-local", { cronAdds: [{ id: "0badc0de", cron: "0 9 * * *", prompt: "Morning summary", recurring: false }] }, "");
  const server = [
    { id: "shop-a1", title: "", folder: "/Users/ana/projects/shop", crons: [], wake: null, goal: null, watches: [] },
    { id: "bake-b2", title: "Bakery site", crons: [], wake: null, goal: { condition: "All pages pass the accessibility check", at: now - 5 * 60000 }, watches: [{ id: "pabcdefghij", title: "Menu draft" }, { id: "pzzzzzzzzzz", title: "Old page", paused: true }] },
  ];
  const g = P.chatTimerGroups(server, [{ id: "shop-a1", title: "Shop" }], now);
  assert.deepEqual(g.map((x) => [x.id, x.title]), [["shop-a1", "Shop"], ["bake-b2", "Bakery site"], ["only-local", "Chat"]]);
  const [shop, bake, only] = g;
  assert.deepEqual(shop.rows.map((r) => [r.kind, r.text]), [["Timed prompt", "Check the deploy and tell me if anything failed"], ["Loop", "/loop check the build · waiting for the build to finish"]]);
  assert.match(shop.rows[0].when, /^Every 10 minutes · next \d{1,2}:\d{2}/);
  assert.equal(shop.rows[1].when, "wakes " + P.lcClock(now + 10 * 60000));
  assert.deepEqual(shop.rows.map((r) => r.stop), [{ how: "local", sched: "cron", cronId: "a1b2c3d4" }, { how: "local", sched: "wake" }]);
  assert.deepEqual(bake.rows.map((r) => [r.kind, r.text, r.when, !!r.stop]), [["Goal", "All pages pass the accessibility check", "5m so far", true], ["Watching page", "Menu draft", "replies to comments", true], ["Watching page", "Old page", "replies paused", false]]);
  assert.deepEqual(bake.rows[1].stop, { how: "watch", pageId: "pabcdefghij" });
  assert.match(only.rows[0].when, /^Once · Dec 16, /, "a one-time timer: once, and when it fires (tomorrow 9:00 here)");
  // A server-kept cron and wake-up (a cloud chat's): Stop goes to the Worker.
  const sv = P.chatTimerGroups([{ id: "cl-1", title: "Cloud", crons: [{ id: "c0ffee01", prompt: "ping", when: "every hour", next: now + 60000, recurring: true }], wake: { at: now + 60000, reason: "CI" } }], [], now)[0];
  assert.deepEqual(sv.rows.map((r) => [r.kind, r.text, r.stop.how]), [["Timed prompt", "ping", "cron"], ["Loop", "/loop · CI", "wake"]]);
  assert.match(sv.rows[0].when, /^Every hour · next /);
  const once = P.chatTimerGroups([{ id: "cl-2", crons: [{ id: "c0ffee02", prompt: "ping", when: "Dec 15 at 14:30 UTC", next: now + 60000, recurring: false }] }], [], now)[0];
  assert.equal(once.rows[0].when, "Once · Dec 15, " + P.lcClock(now + 60000), "the Worker's one-time one: one time, this computer's clock");
  // Stop on a local one ends it in the open app, quietly (no line in whichever chat is open).
  P.lcStop("shop-a1", shop.rows[1].stop, true);
  assert.equal(P.LCRON.get("shop-a1").wake, null);
  assert.deepEqual(P.env.notes, []);
  assert.equal(P.chatTimerGroups([], [], now).length, 2, "the Worker answered nothing: the open app's own still show");
});

test("SCH2b the section's words and style: the approved text, no tick boxes, CSS under #gfApp; the chat still says its own", () => {
  assert.match(PAGE, /<h3 class="cd-lsc-chats-h">From your chats<\/h3><p class="cd-lsc-chats-sub">Timers and watched pages a chat set up while it worked\. Stop one here or in its chat\.<\/p>/);
  assert.match(PAGE, /<div class="cd-lsc-empty">Nothing scheduled from your chats<\/div>/);
  assert.match(PAGE, /Stop this\?<button type="button" class="cd-bgp-link" data-lsc-ct-yes=/);
  for (const sel of [".cd-lsc-chats ", ".cd-lsc-cr ", ".cd-lsc-empty ", ".cd-lsc-chatname "]) assert.ok(CSS.includes("#gfApp " + sel), sel);
  // (Still in the chat: the loop line over the box and the goal.)
  assert.match(PAGE, /function loopLineHTML\(\)/);
  const sec = PAGE.slice(PAGE.indexOf("let ct = null, ctAsk"), PAGE.indexOf("const ctStop"));
  assert.doesNotMatch(sec, /checkbox|Claude|Anthropic/);
});

// THE TIME ON A CARD (2026-12-15, seen live: "Dec 15 at 14:30, once · next 2:29 PM", 24-hour and 12-hour mixed, a minute
// apart): one time, in this computer's clock style, the moment it really fires.
test("SCH4 a timer's time: one-time shows once and when it fires; recurring its words in the page's clock and its next run", () => {
  const now = new Date(2026, 11, 15, 14, 20, 0).getTime();
  const P = pageCron(now);
  P.lcApply("shop-a1", { cronAdds: [{ id: "a1b2c3d4", cron: "30 14 15 12 *", prompt: "Tell me if the deploy finished", recurring: false }] }, "");
  const c = P.LCRON.get("shop-a1").crons[0];
  assert.ok(c.fire <= c.next && c.fire > c.next - 5 * 60000 - 1000, "a one-time timer on :30 fires up to 5 minutes early (SC7, 2026-12-21)");
  const [row] = P.chatTimerGroups([], [], now)[0].rows;
  assert.equal(row.when, "Once · Dec 15, " + P.lcClock(c.fire), "the moment it really fires, said once");
  assert.doesNotMatch(row.when, /next|at 14:30/);
  const clk = P.lcClock(new Date(2026, 11, 15, 14, 30).getTime());
  if (/[AP]M/.test(clk)) assert.doesNotMatch(row.when, /14:/, "12-hour page: no 24-hour time");
  // Recurring: what it repeats, in the same clock style, and its next run (the date only when not today).
  P.lcApply("bake-b2", { cronAdds: [{ id: "0badc0de", cron: "0 9 * * *", prompt: "Morning summary", recurring: true, expires: now + 86400000 * 3 }] }, "");
  const d = P.LCRON.get("bake-b2").crons[0];
  const r2 = P.chatTimerGroups([], [], now).find((g) => g.id === "bake-b2").rows[0];
  assert.equal(r2.when, "Every day at " + P.lcClock(new Date(2026, 0, 1, 9, 0).getTime()) + " · next Dec 16, " + P.lcClock(d.fire));
  P.lcApply("tick-c3", { cronAdds: [{ id: "0badc0d1", cron: "*/10 * * * *", prompt: "check", recurring: true, expires: now + 86400000 }] }, "");
  const t = P.LCRON.get("tick-c3").crons[0];
  assert.equal(P.chatTimerGroups([], [], now).find((g) => g.id === "tick-c3").rows[0].when, "Every 10 minutes · next " + P.lcClock(t.fire));
  // (What Coder reads when a timer runs is unchanged.)
  assert.equal(P.lcWords(c), "Dec 15 at 14:30");
});

// THE BROWSER: the desktop bridge stubbed (sched-1215-page.mjs), /chat-timers and the Stop routes answered here.
const SERVER = (now) => [
  { id: "local-run1", title: "Shop", where: "local", crons: [{ id: "c1a2b3c4", prompt: "Check the deploy and tell me if anything failed", when: "every 10 minutes", next: now + 11 * 60000, recurring: true }], wake: { at: now + 10 * 60000, reason: "waiting for the build to finish" }, goal: null, watches: [] },
  { id: "bake-b2", title: "Bakery site", where: "local", crons: [], wake: null, goal: { condition: "All pages pass the accessibility check", at: now - 5 * 60000 }, watches: [{ id: "pabcdefghij", title: "Menu draft" }, { id: "pzzzzzzzzzz", title: "Old menu", paused: true }] },
];
export async function schedChatsPage(browser, { chats = null, width = 1200, height = 900 } = {}) {
  const { site15, openSchedule } = await import("./sched-1215-page.mjs");
  const { p, errors } = await site15(browser, { width, height });
  const state = { chats: chats === null ? SERVER(Date.now()) : chats, posts: [], gets: [] };
  await p.route("**/api/coder/chat-timers", (route) => { state.gets.push(Date.now()); route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, chats: state.chats }) }); });
  const post = (match, fn) => p.route(match, (route) => {
    const req = route.request();
    if (req.method() !== "POST") return route.fallback();
    const body = JSON.parse(req.postData() || "{}"), u = new URL(req.url());
    state.posts.push([u.pathname + u.search, body]);
    fn(u, body);
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true }) });
  });
  await post("**/api/coder/schedules?**", (u, b) => { const c = state.chats.find((x) => x.id === u.searchParams.get("chat")); if (c && b.cancel) c.crons = c.crons.filter((x) => x.id !== b.cancel); if (c && b.stopWake) c.wake = null; });
  await post("**/api/coder/projects/*/goal", (u) => { const c = state.chats.find((x) => u.pathname.includes("/" + x.id + "/")); if (c) c.goal = null; });
  await post("**/api/coder/pages", (u, b) => { for (const c of state.chats) for (const w of c.watches) if (w.id === b.pauseReplies) w.paused = true; });
  await p.emulateMedia({ colorScheme: "light" });
  await openSchedule(p);
  await p.waitForSelector("#cdLscChats");
  return { p, errors, state };
}

test("SCH3 the browser: grouped rows, Stop asks then calls the right route, the chat link opens the chat, the empty state", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, state } = await schedChatsPage(browser);
    assert.ok(state.gets.length >= 1, "read when the page opens");
    const names = await p.$$eval("#cdLscChats .cd-lsc-chatname", (els) => els.map((e) => e.textContent.trim()));
    assert.deepEqual(names, ["Shop ›", "Bakery site ›"]);
    const rows = () => p.$$eval("#cdLscChats .cd-lsc-cr", (els) => els.map((e) => [e.querySelector(".cd-lsc-cr-kind").textContent, e.querySelector(".cd-lsc-cr-text").textContent, e.querySelector(".cd-lsc-cr-when").textContent, !!e.querySelector("[data-lsc-ct-stop]")]));
    const r0 = await rows();
    assert.deepEqual(r0.map((r) => r[0]), ["Timed prompt", "Loop", "Goal", "Watching page", "Watching page"]);
    assert.match(r0[0][2], /^Every 10 minutes · next \d{1,2}:\d{2}/);
    assert.match(r0[1][1], /^\/loop · waiting for the build to finish$/);
    assert.match(r0[1][2], /^wakes /);
    assert.equal(r0[2][2], "5m so far");
    assert.deepEqual(r0[3].slice(2), ["replies to comments", true]);
    assert.deepEqual(r0[4].slice(2), ["replies paused", false], "a paused page has no Stop");
    // The section is under the page's own tasks, in the left column.
    assert.equal(await p.evaluate(() => document.querySelector("#cdLscChats").parentElement.classList.contains("cd-sc-left")), true);
    // Stop asks first; No keeps it.
    await p.click('[data-lsc-ct-stop="local-run1|cron:c1a2b3c4"]');
    assert.match(await p.textContent('[data-lsc-ct-row="local-run1|cron:c1a2b3c4"]'), /Stop this\?YesNo/);
    assert.equal(await p.$('[data-lsc-ct-row="local-run1|cron:c1a2b3c4"] [data-lsc-ct-stop]'), null, "the round Stop turns into the question");
    await p.click("[data-lsc-ct-no]");
    assert.equal(state.posts.length, 0);
    // Yes: each kind its route.
    const stop = async (key) => { await p.click('[data-lsc-ct-stop="' + key + '"]'); await p.click('[data-lsc-ct-yes="' + key + '"]'); await p.waitForSelector('[data-lsc-ct-row="' + key + '"] [data-lsc-ct-stop], [data-lsc-ct-row="' + key + '"].is-paused', { timeout: 300 }).catch(() => {}); await p.waitForFunction((k) => !document.querySelector('[data-lsc-ct-yes="' + k + '"]'), key); };
    const n0 = state.gets.length;
    await stop("local-run1|cron:c1a2b3c4");
    await p.waitForFunction(() => !document.querySelector('[data-lsc-ct-row="local-run1|cron:c1a2b3c4"]'));
    assert.ok(state.gets.length > n0, "read again after a Stop");
    await stop("local-run1|wake");
    await stop("bake-b2|goal");
    await stop("bake-b2|watch:pabcdefghij");
    assert.deepEqual(state.posts, [
      ["/api/coder/schedules?chat=local-run1", { cancel: "c1a2b3c4" }],
      ["/api/coder/schedules?chat=local-run1", { stopWake: true }],
      ["/api/coder/projects/bake-b2/goal", { clear: true }],
      ["/api/coder/pages", { pauseReplies: "pabcdefghij", on: true }],
    ]);
    await p.waitForFunction(() => document.querySelectorAll("#cdLscChats .cd-lsc-cr").length === 2);
    assert.deepEqual((await rows()).map((r) => r[2]), ["replies paused", "replies paused"]);
    assert.equal(await p.$("#cdLscChats [data-lsc-ct-stop]"), null);
    // The chat's name opens the chat.
    state.chats.unshift(SERVER(Date.now())[0]);
    await p.click("#cdSideSchedule"); await p.waitForSelector('[data-lsc-ct-chat="local-run1"]');
    const opened = p.waitForRequest((r) => /\/api\/coder\/projects\/local-run1(\?|$)/.test(r.url()) && r.method() === "GET");
    await p.click('[data-lsc-ct-chat="local-run1"]');
    await opened;
    await p.waitForFunction(() => !document.querySelector("#cdLscChats"));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SCH3b the browser: nothing scheduled shows the dashed box", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await schedChatsPage(browser, { chats: [] });
    assert.equal((await p.textContent("#cdLscChats .cd-lsc-empty")).trim(), "Nothing scheduled from your chats");
    assert.equal(await p.$("#cdLscChats .cd-lsc-cr"), null);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SCH4b the browser: a one-time timer's card reads once, in the page's clock; a recurring one its words and next run", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const now = Date.now(), at = now + 3 * 3600000;
    const chats = [{ id: "local-run1", title: "Shop", where: "local", crons: [{ id: "c1a2b3c4", prompt: "Tell me if the deploy finished", when: "Dec 15 at 14:30", next: at, recurring: false }, { id: "c1a2b3c5", prompt: "Check the deploy and tell me if anything failed", when: "every 10 minutes", next: now + 11 * 60000, recurring: true }], wake: null, goal: null, watches: [] }];
    const { p, errors } = await schedChatsPage(browser, { chats });
    const whens = await p.$$eval("#cdLscChats .cd-lsc-cr-when", (els) => els.map((e) => e.textContent));
    const want = await p.evaluate((t) => "Once · " + new Date(t).toLocaleDateString([], { month: "short", day: "numeric" }) + ", " + new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), at);
    assert.equal(whens[0], want);
    assert.doesNotMatch(whens[0], /next|14:30/);
    assert.match(whens[1], /^Every 10 minutes · next \d{1,2}:\d{2}/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
