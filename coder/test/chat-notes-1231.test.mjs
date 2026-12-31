// THE NOTES IN A CHAT AND THE LINES AROUND ITS BOX (2026-12-31): the same in Coder and with a Mate where both have them, in the look of the gray cards where
// only Coder does: words start where the bubbles' words do, round buttons, plain words. On a computer, a phone and in the dark, on the real page with made-up
// answers; no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, skip as noPw } from "./phone-site.mjs";
import { openChat, T } from "./fixtures/phone-chat.mjs";
import { oneSite } from "./fixtures/one-site.mjs";

const skip = { ...noPw, timeout: 240000 }; let B = null; const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const PC = { width: 1440, height: 900, touch: false, ua: undefined }, WAYS = [["a computer", { site: PC }], ["a phone", {}], ["the dark", { site: { ...PC, dark: true } }], ["a small phone", { site: { width: 320, height: 568 } }]];
let at = T - 9e5; const u = (text) => ({ type: "user", text, at: (at += 1000), turn: 2 }), d = (text) => ({ type: "done", text, at: (at += 1000), turn: 2 }), x = (text) => ({ type: "text", text, at: (at += 1000), turn: 2 });
const open = async (who, ev, o = {}) => openChat(await browser(), who, ev, o);
/** What is under `sel` (the last one), each thing with words or a ground of its own: its words, its place from where the last bubble's words start, its size, font, colours and corners. */
const look = (c, sel, kids = "*") => c.p.evaluate(([A, sel, kids]) => {
  const root = [...document.querySelectorAll(A + sel)].filter((e) => e.getClientRects().length).pop(), say = [...document.querySelectorAll(A + ".cd-thread > .cd-ai")].filter((e) => e.getClientRects().length).pop(); if (!root) return null;
  const b = say && (say.querySelector(".cl-say") || say), words = b ? b.getBoundingClientRect().left + parseFloat(getComputedStyle(b).paddingLeft) : 0, o = root.getBoundingClientRect(), hex = (v) => v;
  const own = (e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()), g = document.createRange();
  const at = (e) => { let r = e.getBoundingClientRect(); if (own(e) && e.tagName !== "BUTTON") { g.selectNodeContents(e); r = [...g.getClientRects()].filter((q) => q.width > .5)[0] || r; } return Math.round(r.left - words); };
  return { words: root.innerText.replace(/\s+/g, " ").trim(), left: at(root), box: Math.round(o.left - words), w: Math.round(o.width), right: Math.round(o.right), wide: document.documentElement.scrollWidth <= innerWidth, rows: [root, ...root.querySelectorAll(kids)].filter((e) => e.getClientRects().length && !e.closest("svg svg, svg > *")).map((e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return { is: e.tagName, t: e.children.length ? "" : e.textContent.trim(), x: at(e), y: Math.round(r.top - o.top), w: Math.round(r.width), h: Math.round(r.height), f: s.fontSize + " " + s.fontWeight + " " + s.fontFamily.split(",")[0], c: hex(s.color), bg: hex(s.backgroundColor), bd: parseFloat(s.borderTopWidth) ? s.borderTopStyle + " " + s.borderTopColor : "", rad: s.borderTopLeftRadius }; }) };
}, [c.A, sel, kids]);
/** A round button: as tall as it is round at its ends, and big enough. */
const round = (r, why) => { assert.ok(r, why + ": there is a button"); assert.ok(parseFloat(r.rad) >= r.h / 2 - 1, why + ": round, " + r.rad + " on " + r.h); assert.ok(r.h >= 28, why + ": high enough, " + r.h); };
const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map(Number).map((v) => ((v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; }, contrast = (a, b) => { const [p, q] = [lum(a), lum(b)].sort((m, n) => n - m); return (p + .05) / (q + .05); };
const gray = (c, why) => { const [r, g, b] = c.match(/[\d.]+/g).map(Number); assert.ok(Math.max(r, g, b) - Math.min(r, g, b) <= 4, why + ": gray, " + c); };

const STOP = { stopped: (o) => ({ type: "stopped", at: (at += 1000), turn: 2, ...o }), note: () => ({ type: "note", text: "Stopped.", at: (at += 1000) }) };
for (const [where, o] of WAYS) test("CN104 a chat you stopped: “Stopped.” and Resume, the same row with both, for a chat on this computer too: " + where, skip, async () => {
  const got = {}; for (const who of ["coder", "mate"]) for (const how of ["stopped", "note"]) { const c = await open(who, [u("Go"), x("I’ll start."), STOP[how]()], o); got[who + how] = await look(c, ".cd-thread > .cd-note"); await c.end(); }
  const m = got.matestopped; assert.equal(m.words, "Stopped. Resume"); assert.equal(m.left, 0, "where the words in the bubbles start"); round(m.rows[1], where); assert.equal(m.wide, true);
  for (const k of ["coderstopped", "codernote", "matenote"]) assert.deepEqual({ ...got[k], w: 0, right: 0, rows: got[k].rows.map((r, i) => (i ? r : { ...r, w: 0 })) }, { ...m, w: 0, right: 0, rows: m.rows.map((r, i) => (i ? r : { ...r, w: 0 })) }, k);
});
test("CN104b Resume goes on in Coder as with a Mate: the same message, once, and what is typed in the box stays; it isn’t there while something came after, while it works, or in a chat that takes no message", skip, async () => {
  for (const who of ["coder", "mate"]) {
    const c = await open(who, [u("Go"), x("I’ll start."), STOP.stopped()], { site: PC, api: (k, b, q, st) => (/^POST .*\/message$/.test(k) ? (st.running = true, { ok: true, project: { id: who === "mate" ? "gloopy-travel" : "c1", status: "running", turn: 3 } }) : undefined) });
    await c.p.fill(c.A + "#cdIn", "And the footer"); await c.p.click(c.A + "[data-resume]"); await c.p.waitForFunction((A) => !document.querySelector(A + "[data-resume]"), c.A);
    const sent = c.st.sent.filter(([k]) => /\/message$/.test(k)); assert.deepEqual(sent.map(([, b]) => b.text), ["Carry on with what you were doing when I stopped you."], who); assert.equal(await c.p.inputValue(c.A + "#cdIn"), "And the footer", who); await c.p.waitForTimeout(300); assert.deepEqual(c.errors, []); await c.ctx.close();
  }
  const row = async (ev, o) => { const c = await open("coder", ev, { site: PC, ...o }), r = await c.p.evaluate((A) => [document.querySelectorAll(A + ".cd-thread > .cd-note").length, document.querySelectorAll(A + "[data-resume]").length], c.A); await c.end(); return r; };
  assert.deepEqual(await row([u("Go"), STOP.stopped(), u("Hello"), d("Hi!")]), [1, 0], "something came after"); assert.deepEqual(await row([u("Go"), STOP.stopped()], { running: true }), [1, 0], "it works");
  const c = await open("coder", [u("Go"), STOP.stopped()], { site: PC }), n = () => c.p.evaluate((A) => document.querySelectorAll(A + "[data-resume]").length, c.A); assert.equal(await n(), 1);
  for (const [f, why] of [[{ archived: true }, "archived"], [{ archived: false, where: "local", repo: "", folder: "/Users/sam/shop", computer: "Studio", computerId: "0123456789abcdef0123456789abcdef" }, "it lives on another computer"]]) { await set(c, f); assert.equal(await n(), 0, why); } await c.end();
});
/** The open chat's own record changed, and drawn again. */
const set = async (c, f) => { await c.p.evaluate((f) => { Object.assign(window.CoderView._state.project, f); window.CoderView.toChat("c1"); }, f); await c.p.waitForTimeout(300); };

// ONE CHAT WITH ALL THE NOTES IN IT, for each way: 106, 111, 112, 113, 114, 115.
const CTX = { model: "grok-4.7", window: 200000, used: 80000, free: 87000, buffer: 33000, parts: [{ name: "System prompt", tokens: 9000 }, { name: "System tools", tokens: 14000 }, { name: "MCP tools", tokens: 2000 }, { name: "Skills", tokens: 0 }, { name: "Memory files", tokens: 3000 }, { name: "Messages", tokens: 52000 }], memory: [{ name: "CODER.md", tokens: 3000 }], connectors: [{ name: "mcp__docs__search_all", tokens: 2000 }], agents: [{ name: "reviewer", source: "Project" }] };
const PROBLEM = [{ severity: "error", line: 12, column: 5, message: "'total' is not defined", code: "2304", source: "typescript" }, { severity: "warning", line: 20, column: 1, message: "'old' is never used", code: "", source: "" }];
const WATCH = (o = {}) => ({ type: "note", text: "Monitor event", at: (at += 1000), monitor: { job: "m1", desc: "New orders in the shop", lines: ["New order 1042: 2 small mugs"], ...o } });
const NOTES = (who) => [u("Tell me when an order comes"), x("I’m watching."), WATCH(), WATCH({ lines: [], end: { why: "exit", code: 1 } }), WATCH({ desc: "", lines: ["one", "[Monitor stopped — too much output. It was ended.]"] }), ...(who === "mate" ? [] : [
  { type: "goal", state: "working", condition: "All tests pass", reason: "Two tests still fail.", turns: 1, at: (at += 1000) }, { type: "goal", state: "met", condition: "All tests pass", reason: "All passed.", turns: 3, at: (at += 1000) },
  { type: "diagnostics", files: [{ path: "src/cart.js", problems: PROBLEM }], at: (at += 1000) }, { type: "diagnostics", files: [{ path: "a.js", problems: PROBLEM.slice(0, 1) }, { path: "b.js", problems: PROBLEM }], at: (at += 1000) },
  { type: "note", local: true, text: "Context", ctxUsage: CTX, at: (at += 1000) }, { type: "note", local: true, text: "Loops", loopUse: [{ name: "/loop 5m check the orders", runs: 6, tokens: 48200, last: T - 6e5 }, { name: "tidy up", runs: 1, tokens: 900, last: T - 6e5 }], at: (at += 1000) },
  { type: "note", local: true, text: "Scheduled tasks", cronView: { crons: [{ id: "k1", humanSchedule: "Every day at 9:00 AM", recurring: true, durable: true, next: "Jan 1, 9:00 AM", prompt: "Check the new orders and tell me what is late." }] }, at: (at += 1000) }]), x("That’s all.")];
const pages = new Map(), notes = async (who, where, o) => { const k = who + where; if (!pages.has(k)) pages.set(k, open(who, NOTES(who), who === "coder" ? { ...o, project: { context: CTX } } : o)); return pages.get(k); };
/** The ground and the words of the gray cards (ask-card.css) in this page. */
const grays = (c) => c.p.evaluate(() => { const e = document.createElement("i"), s = (k, v) => { e.style[k] = v; return getComputedStyle(e)[k]; }; document.body.append(e); const r = { bg: s("backgroundColor", "var(--ga-bg)"), tx: s("color", "var(--ga-tx)"), dm: s("color", "var(--ga-dm)") }; e.remove(); return r; });
const dark = (where) => where === "the dark", ground = (where) => (dark(where) ? "rgb(28, 28, 28)" : "rgb(255, 255, 255)");

for (const [where, o] of WAYS) test("CN106 news from a watch: the watch’s own name and its sign in a gray square, the same row with both: " + where, skip, async () => {
  const got = {}; for (const who of ["coder", "mate"]) { const c = await notes(who, where, o); got[who] = await c.p.evaluate((A) => [...document.querySelectorAll(A + ".cd-thread > .cd-monev")].map((e) => { const s = getComputedStyle(e), i = e.querySelector(".cd-sic"), q = i && getComputedStyle(i), y = [...document.querySelectorAll(A + ".cd-thread > .cd-ai")].pop(), b = y.querySelector(".cl-say") || y, r = (n) => n && [Math.round(n.getBoundingClientRect().left - b.getBoundingClientRect().left), Math.round(n.getBoundingClientRect().top - e.getBoundingClientRect().top), Math.round(n.getBoundingClientRect().height)]; return { t: e.innerText.replace(/\s+/g, " ").trim(), all: e.textContent.replace(/\s+/g, " ").trim(), at: r(e), sign: i && [...r(i), q.backgroundColor, q.borderTopLeftRadius, q.color], f: [...e.querySelectorAll("*")].filter((n) => !n.closest("svg") && n.getClientRects().length).map((n) => { const s = getComputedStyle(n); return [s.fontSize, s.fontWeight, s.color, ...r(n).slice(0, 2)].join(" "); }), c: s.color }; }), c.A); }
  assert.equal(got.coder.length, 3); assert.deepEqual(got.coder, got.mate, "the same rows"); assert.equal(got.coder[0].at[0], 14, "where the bubbles’ words start");
  assert.match(got.coder[0].t, /^New orders in the shop\b/); assert.match(got.coder[1].t, /^New orders in the shop · ended, but it didn’t work$/); assert.match(got.coder[2].t, /^Watching\b/); for (const r of got.coder) { assert.doesNotMatch(r.all, /monitor|exit code|too much output/i); assert.notEqual(r.sign[3], "rgba(0, 0, 0, 0)", "a gray square"); gray(r.sign[3], where); }
});
for (const [where, o] of WAYS) test("CN111 a goal, not there yet and reached: one gray line in plain words, where the bubbles’ words start: " + where, skip, async () => {
  const c = await notes("coder", where, o), l = await c.p.evaluate((A) => { const b = [...document.querySelectorAll(A + ".cd-thread > .cd-ai .cl-say")].pop(), n = document.querySelector(A + ".cd-thread > .cd-ai"); return [...document.querySelectorAll(A + ".cd-thread > .cd-goalline")].map((e) => { const g = document.createRange(); g.selectNodeContents(e); const s = getComputedStyle(e); return [e.innerText.trim(), Math.round(g.getBoundingClientRect().left - b.getBoundingClientRect().left), s.fontSize, s.color, s.fontWeight, s.backgroundColor, getComputedStyle(e.querySelector("*") || e).color]; }); }, c.A);
  assert.deepEqual(l.map((r) => r[0].split("\n")[0]), ["Goal: All tests pass · not there yet", "Goal reached: All tests pass"].map((t, i) => (l[i][0].startsWith(t) ? l[i][0].split("\n")[0] : t))); assert.equal(l.length, 2);
  for (const r of l) { assert.equal(r[1], 14); assert.equal(r[2], "13px"); gray(r[3], where); gray(r[6], where); assert.ok(contrast(r[3], ground(where)) >= 4.5, where); assert.equal(r[5], "rgba(0, 0, 0, 0)"); assert.doesNotMatch(r[0], /[◎✓✔⟳]|turns?\b|tokens?/); } assert.deepEqual(l[0].slice(1), l[1].slice(1), "both the same");
});
for (const [where, o] of WAYS) test("CN112 problems in the code: how many and where in plain words, gray, and a press shows the lines as they are: " + where, skip, async () => {
  const c = await notes("coder", where, o), q = c.A + ".cd-probs"; const say = () => c.p.evaluate((q) => [...document.querySelectorAll(q)].map((e) => { const h = e.querySelector(".cd-probs-row"), t = h.querySelector("span") || h, s = getComputedStyle(t), r = h.getBoundingClientRect(); return [h.innerText.replace(/\s+/g, " ").trim(), s.color, getComputedStyle(h).color, r.height > 0, e.innerText.includes("'total' is not defined")]; }), q);
  let l = await say(); assert.deepEqual(l.map((r) => r[0]), ["Found 2 problems in cart.js Show", "Found 3 problems in 2 files Show"]); for (const r of l) { for (const k of [1, 2]) { gray(r[k], where); assert.ok(contrast(r[k], ground(where)) >= 4.5); } assert.equal(r[4], false, "closed"); }
  await c.p.evaluate((q) => document.querySelector(q + " .cd-probs-row").click(), q); await c.p.waitForTimeout(150); l = await say(); assert.equal(l[0][4], true, "open"); assert.equal(l[0][0], "Found 2 problems in cart.js Hide"); const t = await c.p.evaluate((q) => document.querySelector(q).innerText, q); assert.match(t, /cart\.js/); assert.match(t, /12:5/); assert.match(t, /'old' is never used/);
  await c.p.evaluate((q) => document.querySelector(q + " .cd-probs-row").click(), q); await c.p.waitForTimeout(150); assert.equal((await say())[0][4], false, "closed again");
});
const HELP = (n) => ({ background: Array.from({ length: n }, (_, i) => ({ id: "h" + i, helper: "agent", agentId: "agent-" + i, agentType: "Explore", desc: "Look", at: Date.now() - 42e3 })) });
for (const [where, o] of WAYS) test("CN110 CN122 waiting for a helper, and a goal that is on: gray notes in plain words, no orange dot: " + where, skip, async () => {
  for (const n of [1, 2]) { const c = await open("coder", [u("Check every page"), d("Helpers look at them.")], { ...o, project: HELP(n), api: (k) => (/\/background/.test(k) ? HELP(n) : undefined) }); await c.p.waitForSelector(c.A + ".cd-bgwait"); const l = await look(c, ".cd-bgwait"); assert.match(l.words, n === 1 ? /^A helper is still working · \d+/ : /^2 helpers are still working · \d+/); assert.equal(l.left, 0); assert.ok(l.rows[0].f.startsWith("13px 400"), l.rows[0].f); for (const r of l.rows) { gray(r.c, where); assert.equal(r.bg, "rgba(0, 0, 0, 0)", "no dot"); } assert.equal(await c.p.evaluate((A) => getComputedStyle(document.querySelector(A + ".cd-bgwait"), "::before").content, c.A), "none"); assert.ok(contrast(l.rows[0].c, ground(where)) >= 4.5); await c.end(); }
  const c = await open("coder", [u("Fix the tests"), x("On it.")], { ...o, running: true, project: { goal: { condition: "All tests pass", at: Date.now() - 3e5 } } }), l = await look(c, ".cd-goalbar"), box = await c.p.evaluate((A) => { const b = document.querySelector(A + ".cd-goalbar"), g = document.createRange(); g.selectNodeContents(b); const t = document.querySelector(A + "#cdIn"), s = getComputedStyle(t); return [Math.round(g.getBoundingClientRect().left), Math.round(t.getBoundingClientRect().left + parseFloat(s.paddingLeft))]; }, c.A);
  assert.match(l.words, /^Goal is on · 5 min$/); gray(l.rows[0].c, where); assert.ok(Math.abs(box[0] - box[1]) <= 2, "over the box’s own words: " + box); assert.ok(contrast(l.rows[0].c, ground(where)) >= 4.5); await c.end();
});

// GITHUB AND THE BOX: 120, 121, 123, 125, 126.
const GH = { commits: [{ sha: "a1b2c3d", message: "Fix the discount", turn: 1, files: ["src/cart.js"] }], branch: "coder/fix", base: "main" };

// A QUESTION YOU ANSWERED, opened with Show: 131.
const PAY = [{ header: "Payment", text: "How should people pay?", options: [{ label: "By card", description: "Stripe takes the payment" }, { label: "By invoice", description: "You send a bill" }] }, { header: "Extras", text: "What else?", multi: true, options: [{ label: "Tax" }, { label: "Tips" }] }];
