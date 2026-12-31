// A MATE'S CARDS, THE THIRD LOOK (2026-12-31, night; the numbers are those of the page with every card): Coder's work in a Mate's chat, its calls and meetings, the
// address for alerts, where it is signed in, its schedules, what it found and paid, and its groups. On a computer, a phone, a small phone and in the dark: where each
// starts, how its buttons stand, and that every button still does what it did. On the real page with made-up answers; no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, skip as noPw } from "./phone-site.mjs";
import { openChat, T } from "./fixtures/phone-chat.mjs";

const skip = { ...noPw, timeout: 180000 }; let B = null; const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const PC = { width: 1280, height: 860, touch: false, ua: undefined };
const WAYS = [["a computer", { site: PC }], ["a phone", {}], ["a phone, dark", { site: { dark: true } }], ["a computer, dark", { site: { ...PC, dark: true } }], ["a small phone", { site: { width: 320 } }]], TWO = WAYS.slice(0, 2), dark = (w) => /dark/.test(w);
let at = T - 9e5; const X = (e) => ({ at: (at += 1000), ...e }), u = (text) => X({ type: "user", text }), end = (text) => X({ type: "done", text });
const open = async (who, ev, o = {}) => openChat(await browser(), who, ev, o);
const WHITE = (w) => (dark(w) ? "rgb(71, 71, 71)" : "rgb(255, 255, 255)"), BLACK = (w) => (dark(w) ? "rgb(239, 239, 239)" : "rgb(22, 22, 22)");
/** A card as it stands: against the words' bubble over it, its ground, and its buttons, row by row: [says, left, top, width, height, ground, corners]. */
const look = (c, card, n = -1) => c.p.evaluate(([A, q, n]) => {
  const l = [...document.querySelectorAll(A + q)], k = l.at(n), o = k.getBoundingClientRect(), say = document.querySelector(A + ".cd-thread > .cd-ai"), b = (say.querySelector(".cl-say") || say).getBoundingClientRect(), S = (e) => getComputedStyle(e);
  const rows = [...k.querySelectorAll(".gf-askc-b")].map((r) => { const w = r.getBoundingClientRect(); return { w: Math.round(w.width), l: [...r.children].map((e) => { const q = e.getBoundingClientRect(); return [e.innerText.trim(), Math.round(q.left - w.left), Math.round(q.top - w.top), Math.round(q.width), Math.round(q.height), S(e).backgroundColor, S(e).borderRadius]; }) }; });
  return { left: Math.round(o.left - b.left), width: Math.round(o.width), gray: S(k).backgroundColor === S(say.querySelector(".cl-say") || say).backgroundColor, corner: S(k).borderRadius, border: S(k).borderTopWidth, rows, text: k.innerText, fits: o.right <= innerWidth && k.scrollWidth <= k.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth };
}, [c.A, card, n]);
/** A row of buttons as every gray card has it: round, white, and a black one last; side by side over the whole row, or each on a row of its own. */
function tidy(r, says, where, black = true) {
  assert.deepEqual(r.l.map((x) => x[0]), says); const tops = new Set(r.l.map((x) => x[2])), n = r.l.length;
  if (tops.size === 1) assert.ok(Math.abs(r.l.reduce((a, x) => a + x[3], 0) + 8 * (n - 1) - r.w) <= 2 && r.l[0][1] === 0, "they fill the row: " + JSON.stringify(r)); else { assert.equal(tops.size, n, "none alone under the others: " + JSON.stringify(r)); for (const x of r.l) assert.ok(x[1] === 0 && Math.abs(x[3] - r.w) <= 1, "each as wide as the row"); }
  for (const [i, x] of r.l.entries()) { assert.ok(x[4] >= 38, x[0]); assert.equal(x[6], "19px"); assert.equal(x[5], black && i === n - 1 ? BLACK(where) : WHITE(where), x[0]); }
}

// ── CODER'S WORK IN A MATE'S CHAT (54 to 57) ──
const LINK = "https://gofarther.dev/page/ABCDEFGHIJ0123456789ab", CH = "chat-made0001", ASKS = { type: "permission", pid: "perm0001", tool: "bash", desc: "Install the Stripe package", lines: ["npm install stripe"] };
const ONEQ = { type: "question", pid: "ques0001", questions: [{ text: "Which colour should the button be?", header: "Colour", multi: false, options: [{ label: "Black", description: "" }, { label: "Blue", description: "" }] }] };
const PLANNED = { type: "permission", pid: "plan0001", tool: "plan", verb: "Plan", text: "# A coffee page\n\n1. Write it\n2. Look at it" };
const STATES = {
  working: { state: "working", title: "Coffee page", now: "Writing the page" }, asks: { state: "needs", title: "Coffee page", kind: "permission", card: ASKS }, question: { state: "needs", title: "Coffee page", kind: "question", card: ONEQ },
  secret: { state: "needs", title: "Coffee page", kind: "secret" }, stopped: { state: "stopped", title: "Coffee page" }, done: { state: "done", title: "Coffee page", pages: [{ link: LINK, title: "Coffee page", version: 1, shared: false }] },
  two: { state: "done", title: "Coffee page", pages: [{ link: LINK, title: "Coffee page", version: 1, shared: false }, { link: LINK.replace("ab", "cd"), title: "Menu", version: 3, shared: true }] },
};
const handed = async (st, o, more = []) => {
  const got = { chats: { [CH]: STATES[st] || st }, answers: [], status: 200 }, api = (k, body) => (/^GET \/api\/coder\/gloopy\/coder$/.test(k) || /gloopy\/coder\?/.test(k) ? { ok: true, chats: got.chats } : /\/answer$/.test(k) ? (got.answers.push(body), { ok: true }) : undefined);
  const c = await open("mate", [u("Make a page for my coffee shop"), end("I asked Coder to build it."), X({ type: "coder", chat: CH, title: "Coffee page" }), ...more], { ...o, api }); await c.p.waitForSelector(c.A + ".gls-coder .gls-coder-st:not([class$='-st'])"); return { ...c, got };
};
for (const [where, o] of WAYS) test("CM54 to 57 Coder's work is one gray card, as wide in every state, its buttons in one row or all under each other, the black one last: " + where, skip, async () => {
  const seen = {}; for (const st of ["working", "asks", "question", "secret", "stopped", "done", "two"]) {
    const c = await handed(st, o); seen[st] = await look(c, ".gls-coder"); seen[st].title = await c.p.innerText(c.A + ".gls-coder .cd-secret-t"); seen[st].n = await c.p.locator(c.A + ".gls-coder [data-coder-open]").count();
    if (st === "done") seen[st].link = await c.p.$eval(c.A + ".gls-cl", (e) => ({ h: e.clientHeight, line: parseFloat(getComputedStyle(e).lineHeight), dots: getComputedStyle(e).textOverflow, href: e.href, title: e.title || e.dataset.tip || "" }));
    if (st === "asks") { await c.p.click(c.A + ".gls-coder [data-ask-add]"); seen.note = await look(c, ".gls-coder"); }
    await c.end();
  }
  for (const [k, x] of Object.entries(seen)) { assert.deepEqual([x.left, x.gray, x.corner, x.border, x.fits], [0, true, "22px", "0px", true], k); assert.equal(x.width, seen.working.width, k + ": as wide as the others"); }
  assert.deepEqual(["working", "asks", "question", "secret", "stopped", "done"].map((k) => seen[k].title), ["Coder is building: Coffee page", "Coder asks: Coffee page", "Coder asks: Coffee page", "Coder asks: Coffee page", "Coder stopped: Coffee page", "Coder built: Coffee page"]);
  tidy(seen.working.rows[0], ["Open in Coder"], where, false); tidy(seen.stopped.rows[0], ["Open in Coder"], where, false); tidy(seen.secret.rows[0], ["Open in Coder"], where);
  tidy(seen.asks.rows[0], ["Open in Coder", "Decline", "Allow"], where); assert.match(seen.asks.text, /Run this command\?[^]*npm install stripe[^]*Add a note instead/); tidy(seen.question.rows[0], ["Open in Coder", "Skip", "Answer"], where); tidy(seen.done.rows[0], ["Open in Coder", "Copy link", "Open"], where);
  assert.deepEqual(seen.note.rows[0].l.map((x) => x[0]), ["Open in Coder", "Back", "Decline and send"], "still there while a note is written");
  tidy(seen.two.rows[0], ["Copy link", "Open"], where); tidy(seen.two.rows[1], ["Open in Coder", "Copy link", "Open"], where); for (const [k, x] of Object.entries(seen)) if (k !== "note") assert.equal(x.n, 1, k + ": Open in Coder is there once");
  assert.ok(seen.done.link.h <= seen.done.link.line + 1, "the address is on one line"); assert.deepEqual([seen.done.link.dots, seen.done.link.href, seen.done.link.title], ["ellipsis", LINK, LINK]);
});
for (const [where, o] of TWO) test("CM55 to 57 each button does what it did: " + where, skip, async () => {
  const c = await handed("asks", o), { p, A, got } = c; await p.click(A + '.gls-coder [data-gca="yes"]'); await p.waitForTimeout(300); assert.deepEqual(got.answers.map((a) => [a.pid, a.choice]), [["perm0001", "yes"]]);
  got.chats = { [CH]: { ...STATES.question } }; await p.waitForSelector(A + ".gls-cq", { timeout: 9000 }); await p.click(A + '[data-gca="answers"]'); assert.match(await p.innerText(A + ".gls-coder .gls-err"), /Pick an answer/);
  await p.fill(A + '[data-gco="0"]', "Green"); await p.click(A + '[data-gca="answers"]'); await p.waitForTimeout(300); assert.deepEqual(got.answers.at(-1), { pid: "ques0001", choice: "answers", answers: [{ options: [], other: "Green" }] });
  got.chats = { [CH]: { ...STATES.done } }; await p.waitForSelector(A + ".gls-cl", { timeout: 9000 }); await p.evaluate(() => { window.__c = []; Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: (t) => { window.__c.push(t); return Promise.resolve(); } } }); });
  await p.click(A + ".gls-coder [data-page-copy]"); await p.waitForFunction(() => window.__c.length === 1); assert.deepEqual(await p.evaluate(() => window.__c), [LINK]);
  await p.click(A + ".gls-coder [data-coder-open]"); await p.waitForFunction(() => !document.querySelector("#gfApp").hidden); await c.ctx.close();
});
for (const [where, o] of WAYS) test("CM55 a plan Coder made: Open in Coder with its three answers, each on a row of its own: " + where, skip, async () => {
  const c = await handed({ state: "needs", title: "Coffee page", kind: "permission", card: PLANNED }, o), x = await look(c, ".gls-coder"); assert.equal(x.fits, true); const l = x.rows[0].l; assert.equal(l[0][0], "Open in Coder"); assert.equal(l.at(-1)[5], BLACK(where)); assert.equal(new Set(l.map((y) => y[2])).size, l.length > 3 ? l.length : 1, JSON.stringify(l)); await c.end();
});

// ── ITS PHONE CALLS AND MEETINGS (52, 53) ──
const T0 = Date.now(), CALL = "gc" + "1".repeat(16), MEET = "gm" + "3".repeat(16), SAID = [{ who: "mate", text: "Hello. I'm an AI assistant calling for Ana, and I take notes of this call. Could you move her table from seven to eight?" }, { who: "them", text: "Luigi's, good evening." }];
const ON = { id: CALL, kind: "call", title: "Luigi's Restaurant", state: "on", said: "On the call", number: "+1 415 555 0132", at: T0, startedAt: T0 - 42e3, lines: SAID }, IN = { id: MEET, kind: "meeting", title: "Weekly plan", service: "Google Meet", state: "on", said: "Taking notes", at: T0, startedAt: T0 - 126e4, lines: [{ who: "Ana", text: "We ship on Friday." }] };
const line = async (v, o) => {
  const got = { v, sent: [] }, api = (k, body) => (/gloopy\/lines/.test(k) ? (/^POST/.test(k) ? (got.sent.push(body), { ok: true, line: got.v }) : { ok: true, lines: { [got.v.id]: got.v }, mine: "" }) : undefined);
  const c = await open("mate", [u("Call them"), end("I’m on it."), X({ type: "line", line: v.id, kind: v.kind, title: v.title })], { ...o, api }); await c.p.waitForFunction((A) => /On the call|Taking notes|Ringing|Ended/.test((document.querySelector(A + ".gls-line") || {}).innerText || ""), c.A); return { ...c, got };
};
for (const [where, o] of WAYS) test("CM52 CM53 a call and a meeting: what is said wraps, its letters stand as everywhere else, the white button and then the black one: " + where, skip, async () => {
  const read = (c) => c.p.evaluate((A) => { const k = document.querySelector(A + ".gls-line"), S = (e) => getComputedStyle(e), w = k.querySelector(".gls-line-words"), s = document.querySelector(A + ".cd-thread > .cd-ai p"); return { cut: w.scrollWidth > w.clientWidth, wrap: S(w).whiteSpace, letters: [...new Set([k, ...k.querySelectorAll("*")].map((e) => S(e).letterSpacing))], own: S(s).letterSpacing, lines: Math.round(w.querySelector("p").getBoundingClientRect().height / parseFloat(S(w).lineHeight)) }; }, c.A);
  const c = await line(ON, o), x = await look(c, ".gls-line"), r = await read(c); assert.deepEqual([x.left, x.gray, x.corner, x.fits], [0, true, "22px", true]); assert.deepEqual([r.cut, r.wrap, r.letters], [false, "normal", [r.own]]); assert.ok(r.lines >= 2, "a long line goes on under itself"); tidy(x.rows[0], ["Take over", "Hang up"], where);
  assert.match(x.text, /Phone call\s+Luigi's Restaurant\s+\+1 415 555 0132\s+On the call[^]*Travel Hello\. I'm an AI/);
  await c.p.click(c.A + '[data-line-do="ask"]'); const t = await look(c, ".gls-line"); tidy(t.rows[0], ["Back", "Call me"], where); assert.match(t.text, /Your phone number\s+Your phone rings, and you talk to them in its place/); await c.end();
  const m = await line(IN, o), y = await look(m, ".gls-line"), s = await read(m); assert.deepEqual([y.left, y.width, y.fits, s.cut, s.letters], [0, x.width, true, false, [s.own]]); tidy(y.rows[0], ["Leave"], where, false); assert.match(y.text, /Meeting · Google Meet\s+Weekly plan\s+Taking notes/); await m.end();
});
for (const [where, o] of TWO) test("CM52 its buttons do what they did: " + where, skip, async () => {
  const c = await line(ON, o), { p, A, got } = c; await p.click(A + '[data-line-do="ask"]'); await p.click(A + '[data-line-do="back"]'); assert.equal(await p.locator(A + "[data-line-take]").count(), 0);
  await p.click(A + '[data-line-do="ask"]'); await p.fill(A + "[data-line-take] input", "+1 415 555 0199"); await p.press(A + "[data-line-take] input", "Enter"); await p.waitForTimeout(300); await p.click(A + '[data-line-do="end"]').catch(() => {}); await p.waitForTimeout(300);
  assert.deepEqual(got.sent.map((x) => [x.do, x.number]), [["take", "+1 415 555 0199"], ["end", undefined]]); await c.end();
});
