// THE MATES' AND THE SCHEDULE'S WINDOWS ARE NEW SKILL'S WINDOW (2026-12-31): New Mate, Change, New group, Share, Add a shared one, Bring memory
// over, New task and a task opened (in Coder too). Held against the real New skill on a computer, a phone, in the dark and at 320 px; and
// "Turn on notifications?" and "<Mate> is added" are the "Are you sure" window. What each one does is in its own tests; here: its buttons are
// all there, in their places, and Escape, a press beside it and the X close it. No network, no model. (WINDOW_SHOTS=<folder>: also takes pictures.)
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium } from "./phone-site.mjs";
import { open, done } from "./fixtures/mate-skills-open.mjs";
import { LOOKS, named, newSkill, same, look, still, both, outside } from "./fixtures/window-look.mjs";
after(done);
const T = (n, f) => test(n, { skip: !chromium && "playwright not installed", timeout: 240_000 }, f), SHOTS = process.env.WINDOW_SHOTS || ""; if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (p, n) => { if (SHOTS) { await p.waitForTimeout(250); await p.screenshot({ path: path.join(SHOTS, n + ".png") }); } };
const D = 864e5, now = Date.now(), tz = Intl.DateTimeFormat().resolvedOptions().timeZone, tomorrow = (h) => { const t = new Date(now + D); t.setHours(h, 0, 0, 0); return +t; }, BOX = ".gls-dlg";
const MATE_TASK = { id: "t1", name: "Morning flights", task: "Look for cheap flights to Miami and tell me the best three.", since: 1, tz, every: "day", time: "08:00", next: tomorrow(8), chat: "gloopy-inbox" };
const CODER_TASK = { view: "task", id: "t1", name: "Morning orders", prompt: "Look at the new orders and tell me what is late.", cron_expression: "0 9 * * *", run_once_at: null, timezone: tz, has_schedule: true, repo: null, enabled: true, model: null, effort: "low", connectors: "all", created_at: new Date(now - 9 * D).toISOString(), next_run_at: new Date(tomorrow(9)).toISOString(), last_run: null, hooks: [], runs: [], run_counts: { total: 0 } };
const LINK = { id: "mate-abcdefghijklmnopqrstuv", url: "https://gofarther.test/?mate=mate-abcdefghijklmnopqrstuv", mate: { name: "Inbox", job: "", schedules: [], skills: [] } }, SHARED = { mate: { name: "Garden", job: "Tell me every morning what my garden needs today.", look: { shape: "cat", color: "pick-green" }, schedules: [{ id: "s1", name: "Morning garden", when: "every day at 8:00 AM", task: "Tell me what the garden needs" }], skills: [{ name: "plant-care", description: "How to look after common plants", body: "Water in the morning." }] }, mine: false };
/** The page with all of it: `link`: the Mate is shared already. */
const page = async ({ link = null, sent = [], ...o } = {}) => { const x = await open({ wait: false, ...o, answer: (k, b, u) => {
  const p = u.pathname; if (b && Object.keys(b).length) sent.push([k, b]);
  if (/gloopy\/share\/mate-/.test(p)) return /add$/.test(p) ? { ok: true, project: { id: "gloopy-inbox", name: "Garden" }, kept: ["plant-care"], full: [] } : SHARED; if (/gloopy\/share$/.test(p)) return { ok: true, link, schedules: [{ id: "s1", name: "Morning news", when: "every day at 8:00 AM", task: "Tell me the news in three lines" }], skills: [] };
  if (/gloopy\/chats$/.test(p) && b && b.name) return { ok: true, project: { id: "gloopy-inbox", name: b.name } };
  if (/\/watches$/.test(p)) return { ok: true, watches: [], apps: {}, connectors: [], devices: { count: 1 } }; if (/gloopy-main\/schedules$/.test(p)) return { ok: true, schedules: [MATE_TASK], log: [] };
  if (/schedules\/all$/.test(p)) return { ok: true, items: [] }; if (/coder\/schedules$/.test(p)) return { ok: true, cloud: true, trigger_max: 50, triggers: [CODER_TASK], alerts: [], alerts_ready: true, alert_connectors: [], devices: { count: 1 }, environments: [], crons: [], wake: null };
  return undefined; } }); x.p.setDefaultTimeout(15_000); return x; };
const plus = (what) => async (p, phone) => { if (phone) { await p.waitForFunction(() => window.gfPhoneUI); await p.evaluate(() => window.gfPhoneUI.toList()); await p.waitForTimeout(500); } await p.waitForSelector(phone ? "#phAdd" : "#glsNew"); await p.click(phone ? "#phAdd" : "#glsNew"); await p.click('[data-new="' + what + '"]'); await p.waitForSelector(BOX); };
const settings = async (p) => { await p.waitForFunction(() => window.GloopyView && window.GloopyView._state.gloopys && document.querySelector("#gfGloopyApp.gls")); await p.evaluate(() => window.GloopyView.toChat("gloopy-inbox")); await p.waitForSelector("#gfGloopyApp [data-gl-edit]"); await p.click("#gfGloopyApp [data-gl-edit]"); await p.waitForSelector(BOX + " .gls-acts"); };
const sched = async (p) => { await p.waitForSelector(".mts-h"); await p.waitForFunction(() => !document.querySelector(".mts-wait")); }, task = async (p, phone) => { await sched(p); await p.click(phone ? ".mts-days button[aria-pressed=true] + button, #mtsNext" : "#mtsNext"); /* (the next week: on a Saturday after 9:00 this one has none left) */ const b = p.locator('.mts-it[data-id="t1"], .mts-list [data-id="t1"] [data-open], .mts-list [data-id="t1"][data-open]').first(); await b.click(); await p.waitForSelector(".mts-open"); };
/** Each window: how it opens, and the words of its buttons, left to right. */
const WINDOWS = {
  "new-mate": { go: plus("mate"), ends: ["Create"] },
  change: { go: settings, ends: ["Save"] },
  "new-group": { go: plus("group"), ends: ["Create"] },
  share: { go: async (p) => { await settings(p); await p.click("[data-share]"); await p.waitForSelector(".msh-l"); }, ends: ["Create link"] },
  "share-link": { o: { link: LINK }, go: async (p) => { await settings(p); await p.click("[data-share]"); await p.waitForSelector(".msh-link"); }, ends: ["Delete link", "Update link", "Copy"], but: ["other"] },
  add: { o: { at: "/?mate=" + LINK.id }, go: (p) => p.waitForSelector(".msh-dlg .msh-l"), ends: ["Cancel", "Add"] },
  memory: { go: async (p) => { await p.waitForFunction(() => window.CoderPage); await p.evaluate(() => window.CoderPage.open("mate-settings")); await p.click('[data-gs-page="memory"], .gls-set button:text-is("Memory")'); await p.click("[data-bring]"); await p.waitForSelector(BOX + " .msh-copy"); }, ends: ["Review"] },
  "new-task": { o: { at: "/gloopy/schedule" }, go: async (p) => { await sched(p); await p.click("#mtsNew"); await p.waitForSelector(".mts-form"); }, ends: ["Create"] },
  "a-task": { o: { at: "/gloopy/schedule" }, go: task, ends: ["Delete", "Change"], but: ["main", "other", "gap"] },
  "coder-new-task": { o: { at: "/schedule" }, go: async (p) => { await sched(p); await p.click("#mtsNew"); await p.waitForSelector(".mts-form #cdsWords"); }, ends: ["Create"] },
  "coder-a-task": { o: { at: "/schedule" }, go: task, ends: ["Delete", "Duplicate", "Change", "Run now"], but: ["other", "gap"] },
};
const ends = (p) => p.$$eval(BOX + " .mks-end > button", (l) => l.map((e) => e.getAttribute("aria-label") || e.textContent.trim()));

for (const [phone, dark] of LOOKS) for (const [id, w] of Object.entries(WINDOWS)) T("WM1 " + id + " is New skill's window: " + named(phone, dark), async () => {
  const ref = await newSkill(open, phone, dark), { p, end, errors } = await page({ at: "/gloopy", ...w.o, phone, dark }); await w.go(p, phone); await same(assert, p, BOX, ref, id, w.but); assert.deepEqual(await ends(p), w.ends); await shot(p, id + "-" + named(phone, dark));
  assert.equal(await p.locator(BOX + " .gls-dh, " + BOX + " .gls-pill.is-wide").count(), 0, "nothing of the old one"); assert.deepEqual(errors, []); await end();
});

T("WM2 at 320 px each one is inside the screen, no button alone on a row", async () => {
  for (const [id, w] of Object.entries(WINDOWS)) { const { p, end } = await page({ at: "/gloopy", ...w.o, phone: true }); await p.setViewportSize({ width: 320, height: 568 }); await w.go(p, true); await still(p); assert.deepEqual(await outside(p, BOX), [], id); const tint = await p.$$eval(BOX + " .gls-tints label", (l) => l.filter((e) => e.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(), f = e.closest(".mks-form").getBoundingClientRect(); return r.left - 5 >= f.left && r.right + 5 <= f.right; })); assert.ok(tint.every(Boolean), id + ": every colour, with its ring, is whole"); await shot(p, id + "-320"); await end(); }
});

T("WM3 the X, Escape and a press beside it close it; Enter sends", async () => {
  const sent = [], { p, end } = await page({ at: "/gloopy", sent }), go = plus("mate"), gone = () => p.waitForSelector(BOX, { state: "detached" });
  for (const out of [() => p.click(BOX + " .gls-x"), () => p.keyboard.press("Escape"), () => p.mouse.click(5, 5)]) { await go(p, false); await still(p); await out(); await gone(); }
  await go(p, false); await p.fill("#glsName", "Garden"); await p.press("#glsName", "Enter"); await gone(); assert.equal(sent.filter(([k, b]) => /chats$/.test(k) && b.name === "Garden").length, 1); await end();
});

for (const [phone, dark] of LOOKS) T("WM4 Turn on notifications? and <Mate> is added are the Are you sure window: " + named(phone, dark), async () => {
  const { ask } = await newSkill(open, phone, dark), x = await page({ at: "/?mate=" + LINK.id, phone, dark }), p = x.p; await p.waitForSelector(".msh-dlg .msh-l"); await p.click('.msh-dlg [type="submit"]'); await p.waitForSelector(".gls-dlg.is-ask");
  const plain = async () => { await still(p); return p.evaluate(() => { const b = document.querySelector(".gls-dlg.is-ask"), s = getComputedStyle(b), r = b.getBoundingClientRect(), h = getComputedStyle(b.querySelector(".gls-dh b")), g = [...b.querySelectorAll(".gls-row button")].map((e) => { const c = getComputedStyle(e); return [c.height, c.borderRadius, c.fontSize, c.fontWeight, c.backgroundColor, c.color, c.borderTopColor].join(" "); }); return { box: [r.width, s.padding, s.borderRadius, s.backgroundColor, s.boxShadow, s.color, s.fontSize].join(" "), title: [h.fontSize, h.fontWeight].join(" "), b: g, words: [...b.querySelectorAll("button")].map((e) => e.textContent.trim()) }; }); };
  const cut = { box: ask.box.split(" rgb").slice(0, -1).join(" rgb"), title: ask.title.split(" ").slice(0, 2).join(" ") }, a = await plain(); assert.equal(a.box, cut.box); assert.equal(a.title, cut.title); assert.deepEqual(a.b, [ask.main]); assert.deepEqual(a.words, ["OK"], "no X"); assert.deepEqual(await outside(p, ".gls-dlg.is-ask"), []); await shot(p, "added-" + named(phone, dark)); await p.click(".gls-dlg.is-ask .is-main"); await p.waitForSelector(BOX, { state: "detached" });
  await p.evaluate(() => { localStorage.removeItem("gf_alert_notify_asked"); window.gfNotifyOffer = async () => async () => ({ ok: false }); void window.gfSched.offer({ count: 0 }); }); await p.waitForSelector(".gls-dlg.is-ask"); const n = await plain(); assert.equal(n.box, cut.box); assert.deepEqual(n.b, [ask.other, ask.main]); assert.deepEqual(n.words, ["Not now", "Turn on"]); await shot(p, "notify-" + named(phone, dark)); assert.deepEqual(x.errors, []); await x.end();
});
