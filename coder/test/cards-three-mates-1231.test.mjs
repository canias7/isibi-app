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

// ── THE ADDRESS FOR ALERTS, WHERE IT IS SIGNED IN, YOUR SCHEDULES (50, 68, 69) ──
const URL0 = "https://gofarther.dev/api/coder/gloopy-hook/hq1w2e3r4t5y6u7i8o9p0", HOOK = X({ type: "hook", id: "hq1w2e3r4t5y6u7i8o9p0", name: "New order", task: "Tell me about each new order", url: URL0 });
const clip = (p) => p.evaluate(() => { window.__c = []; Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: (t) => { window.__c.push(t); return Promise.resolve(); } } }); });
for (const [where, o] of WAYS) test("CM50 the address for alerts, in plain words: the address and the key each with a round Copy, what a developer needs under Details: " + where, skip, async () => {
  const sent = [], api = (k, body) => (/^POST .*\/webhooks$/.test(k) ? (sent.push(body), { ok: true, key: "whk_made_up_0123456789" }) : undefined);
  const c = await open("mate", [u("Tell me about each new order"), end("It’s set up."), HOOK], { ...o, api }), { p, A } = c, K = A + ".cd-hook", x = await look(c, ".cd-hook"), at = (q) => p.locator(K + " " + q);
  assert.deepEqual([x.left, x.gray, x.corner, x.border, x.fits], [0, true, "22px", "0px", true]); assert.match(x.text.replace(/\s+/g, " "), /^Web address for alerts: New order Tell me about each new order Travel does this each time another service calls this address with its key\. Paste both into that service\. Address https:\S+ Copy Key Hidden Show key Copy Details$/);
  for (const r of x.rows) for (const b of r.l) assert.deepEqual([b[5], b[6], b[4] >= 38], [WHITE(where), "19px", true], b[0]);
  assert.equal(await at(".cd-hook-v").evaluate((e) => e.scrollWidth <= e.clientWidth + 1 && getComputedStyle(e).textOverflow !== "ellipsis"), true, "the whole address shows");
  assert.ok((await at(".cd-hook-no").evaluate((e) => e.getClientRects().length === 1 && e.scrollWidth <= e.clientWidth + 1 || e.getBoundingClientRect().height)) <= 24, "“Hidden” is one word on one line");
  await clip(p); await at("[data-hook-copy]").click(); await p.waitForFunction(() => window.__c.length === 1); assert.equal(await at("[data-hook-copy]").innerText(), "Copied");
  await at("[data-hook-keycopy]").click(); await p.waitForFunction(() => window.__c.length === 2); assert.deepEqual(await p.evaluate(() => window.__c), [URL0, "whk_made_up_0123456789"]); assert.doesNotMatch(await p.innerText(K), /whk_/, "copied, it stays hidden");
  await at("[data-hook-key]").click(); await p.waitForFunction((q) => /whk_made_up_0123456789/.test(document.querySelector(q).innerText), K); assert.equal(await at("[data-hook-key]").count(), 0); assert.deepEqual(sent, [{ reveal: HOOK.id }, { reveal: HOOK.id }]); await at("[data-hook-keycopy]").click(); await p.waitForFunction(() => window.__c.length === 3); assert.equal(sent.length, 2, "one that shows is not asked for again");
  await at("summary").click(); await p.waitForTimeout(100); await p.evaluate(() => window.GloopyView._state && window.GloopyView._draw && window.GloopyView._draw()); assert.match((await at(".cd-hook-how").innerText()).replace(/\s+/g, " "), /^This is a webhook\. Send the key as the header Authorization: Bearer <key>\. For a GitHub webhook: the address as the Payload URL, content type application\/json, and the key as the Secret\.$/);
  assert.equal((await look(c, ".cd-hook")).fits, true); await c.end();
});
const SIGNED = X({ type: "signins", sites: [{ site: "hotel.example.com", how: "saved", at: T }, { site: "a-very-long-name-for-a-shop.of-many-parts.example.com", how: "form", at: T }], saved: [{ id: "lg1", site: "mail.example.com", username: "ana@example.com" }] });
for (const [where, o] of WAYS) test("CM68 where it is signed in: the gray card, by the Mate's own name, Sign out round beside each, nothing to type: " + where, skip, async () => {
  const sent = [], api = (k, body) => (/^POST .*\/(?:signout|logins)$/.test(k) ? (sent.push([k.split("/").at(-1), body]), { ok: true, logins: [] }) : /^GET .*\/signins$/.test(k) ? { ok: true, sites: [], saved: [] } : undefined);
  const c = await open("mate", [u("Where are you signed in?"), end("Here:"), SIGNED], { ...o, api }), { p, A } = c, x = await look(c, ".cd-signins"), t = x.text.replace(/\s+/g, " ");
  assert.deepEqual([x.left, x.gray, x.corner, x.border, x.fits], [0, true, "22px", "0px", true]); assert.match(t, /^Where Travel is signed in hotel\.example\.com With your saved login · .+ Sign out a-very-long\S+ You signed in on the card · .+ Sign out Saved logins mail\.example\.com ana@example\.com Forget To sign out of any other site, open Mate settings, then Computer\.$/); assert.doesNotMatch(t, /\/signout/);
  assert.deepEqual(x.rows.map((r) => r.l.map((b) => [b[0], b[5], b[6], b[4] >= 38])), [[["Sign out", WHITE(where), "19px", true]], [["Sign out", WHITE(where), "19px", true]], [["Forget", WHITE(where), "19px", true]]]);
  assert.equal(await p.$eval(A + ".cd-signins .gf-askc-t b", (e) => { const r = document.createRange(), t = e.lastChild, n = t.length; r.setStart(t, 0); r.setEnd(t, n); return r.getClientRects().length; }), 1, "a long site goes on after a dot, never in the middle of its last word");
  await p.click(A + '[data-login-forget="lg1"]'); await p.waitForFunction((q) => /hasn’t signed in anywhere/.test(document.querySelector(q).innerText), A + ".cd-signins"); assert.deepEqual(sent, [["logins", { remove: "lg1" }]]); assert.match(await p.innerText(A + ".cd-signins"), /Travel hasn’t signed in anywhere for you yet\./); await c.end();
  if (where === "a phone") { const d = await open("mate", [u("Where?"), end("Here:"), SIGNED], { ...o, api }); await d.p.click(d.A + '[data-signout="hotel.example.com"]'); await d.p.waitForTimeout(400); assert.deepEqual(sent.at(-1), ["signout", { site: "hotel.example.com" }]); await d.end(); }
});
const SCHED = { schedules: [{ id: "s1", name: "Morning news", when: "Every day at 8:00 AM", task: "Tell me the news in three lines", nextLocal: "Fri 8:00 AM" }, { id: "s2", name: "Weekly plan", when: "Mondays at 9:00 AM", task: "Plan my week", paused: true }], log: [{ id: "r1", at: T, name: "Morning news", kind: "schedule", outcome: "succeeded" }, { id: "r2", at: T, name: "Weekly plan", kind: "schedule", outcome: "failed", why: "The site was down" }] };
for (const [where, o] of WAYS) test("CM69 your schedules: the gray card, round buttons in one row, or two and two on a small phone, Pause all on its own under them: " + where, skip, async () => {
  let now = { ...SCHED }; const sent = [], api = (k, body) => (/^POST .*\/schedules$/.test(k) ? (sent.push(body), body.pause === "all" || body.pauseAll || body.all ? (now = { ...now, paused: true }) : 0, { ok: true, ...now }) : /^GET .*\/schedules$/.test(k) ? { ok: true, ...now } : undefined);
  const c = await open("mate", [u("What do you do every week?"), end("Here:"), X({ type: "schedules", items: [], log: [] })], { ...o, api }), { p, A } = c; await p.waitForSelector(A + ".cd-scheds-i"); const x = await look(c, ".cd-scheds"), t = x.text.replace(/\s+/g, " ");
  assert.deepEqual([x.left, x.gray, x.corner, x.border, x.fits], [0, true, "22px", "0px", true]); assert.match(t, /^Your schedules Morning news Every day at 8:00 AM · Next: Fri 8:00 AM Tell me the news in three lines Run now Pause Edit Delete Weekly plan Mondays at 9:00 AM · Paused Plan my week Run now Resume Edit Delete Recent runs .+ · Weekly plan · Failed: The site was down .+ · Morning news · Succeeded Pause all$/);
  assert.equal(x.rows.length, 3); for (const r of x.rows.slice(0, 2)) { const tops = [...new Set(r.l.map((b) => b[2]))], small = /small/.test(where); assert.deepEqual(tops.map((y) => r.l.filter((b) => b[2] === y).length), small ? [2, 2] : [4], JSON.stringify(r)); for (const y of tops) { const l = r.l.filter((b) => b[2] === y); assert.ok(Math.abs(l.at(-1)[1] + l.at(-1)[3] - r.w) <= 1 && l[0][1] === 0, "they fill the row"); } for (const b of r.l) assert.deepEqual([b[5], b[6], b[4] >= 38], [WHITE(where), "19px", true], b[0]); }
  tidy(x.rows[2], ["Pause all"], where, false); await p.click(A + '[data-sched-run="s1"]'); await p.waitForTimeout(300); assert.deepEqual(sent, [{ run: "s1" }]); await p.click(A + '[data-sched-edit="Morning news"]'); await p.waitForFunction((q) => /Morning news/.test(document.querySelector(q).value), A + "#cdIn"); await c.end();
});

// ── WHAT STANDS OUTSIDE A BUBBLE (39, 44, 45, 48, 62) ── what a Mate found or paid, a picture it made, and the page Coder starts from: no card, so it starts where the words in the bubbles do.
const usd = (n) => ({ amount: n, currency: "USD" }), FOUND = X({ type: "options", id: "op1", title: "Desk lamps under $60", kind: "product", items: [{ id: "oaaaaaaaa", name: "Arc Desk Lamp, Brass", url: "https://lamps.example/arc", site: "lamps.example", from: "Lamps & Co", price: usd(49), priceText: "$49.00", rating: 4.6, reviews: 1288, facts: [{ label: "Height", value: "42 cm" }] }, { id: "obbbbbbbb", name: "Studio Clamp Light", url: "https://studio.example/clamp", site: "studio.example", price: usd(38.5), priceText: "$38.50", facts: [{ label: "Height", value: "60 cm" }] }] });
const BOUGHT = X({ type: "paid", id: "pd1", ok: true, purchase: "baaaaaaaa", kind: "buy", what: "House blend coffee", total: "$31.00", site: "bluehillcoffee.com", payWith: "Visa ending 4242", delivery: "Arrives Thursday", note: "Order 1234" }), NOT = X({ type: "paid", id: "pd2", ok: false, kind: "book", what: "Table for 2 at Luca", site: "lucasaustin.com", note: "No tables left at 7:15 PM" });
const DREW = X({ type: "file", id: "b0123456789ab", name: "Beach house.png", size: 90000, made: "picture", prompt: "A white house by the sea" }), STARTS = X({ type: "quickstart", suggested: "Dashboard", about: "A page of numbers that you can change" });
const PNG = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="560"><rect width="800" height="560" fill="#9cf"/></svg>');
for (const [where, o] of WAYS) test("CM39, 44, 45, 48 and 62 what stands outside a bubble starts where the words in the bubbles start, and stays inside the chat: " + where, skip, async () => {
  const inside = (c, q) => c.p.evaluate(([A, q]) => { const say = document.querySelector(A + ".cd-thread > .cd-ai"), b = say.querySelector(".cl-say") || say, w = document.createRange(); w.selectNodeContents(b.querySelector("p") || b); const t = document.querySelector(A + ".cd-thread"), e = document.querySelector(A + ".cd-thread > " + q), r = e.getBoundingClientRect(), first = [...e.querySelectorAll("*")].map((x) => x.getBoundingClientRect()).filter((x) => x.width && x.height).reduce((m, x) => Math.min(m, x.left), 9999), s = getComputedStyle(t); return { off: Math.round(first - w.getBoundingClientRect().left), in: r.right <= t.getBoundingClientRect().right - parseFloat(s.paddingRight) + 1, page: document.documentElement.scrollWidth <= innerWidth }; }, [c.A, q]);
  const api = (k) => (/files\/b0123456789ab\/view/.test(k) ? { url: PNG } : undefined);
  for (const [who, e, q, words] of [["mate", FOUND, ".msp", /Desk lamps under \$60[^]*Compare[^]*Choose[^]*Choose/], ["mate", BOUGHT, ".msp", /Bought: House blend coffee[^]*\$31\.00[^]*Order 1234/], ["mate", NOT, ".msp", /Not booked: Table for 2 at Luca[^]*No tables left/], ["mate", DREW, ".cd-made", /Beach house\.png\s*Download/], ["coder", STARTS, ".cd-qscard", /Starting from: Dashboard[^]*A page of numbers/]]) {
    const c = await open(who, [u("Please"), end("Here it is."), e], { ...o, api }); await c.p.waitForSelector(c.A + ".cd-thread > " + q); await c.p.waitForTimeout(200); const x = await inside(c, q); assert.ok(Math.abs(x.off) <= 1 && x.in && x.page, q + " " + JSON.stringify(x)); assert.match(await c.p.innerText(c.A + ".cd-thread > " + q), words);
    if (e === FOUND) assert.ok(await c.p.$$eval(c.A + ".msp li .msp-t", (l) => l.every((t) => t.getBoundingClientRect().width >= 80)), "the words beside a picture have room");
    if (e === FOUND) { await c.p.click(c.A + ".msp :text-is('Compare')"); await c.p.waitForSelector(c.A + ".msp-side"); const y = await inside(c, q); assert.ok(Math.abs(y.off) <= 1 && y.in && y.page, "side by side " + JSON.stringify(y)); }
    await c.end();
  }
});

// ── ITS FIRST QUESTION (101) ──
for (const [where, o] of WAYS) test("CM101 what time: the three times stand side by side, none alone under the others, and a press answers: " + where, skip, async () => {
  const c = await open("mate", [u("Hi"), { type: "hello", kind: "pick", text: "What time do you want to hear from me?", picks: ["7:00 AM", "8:00 AM", "9:00 AM"], at: T + 1 }], o), { p, A, st } = c; await p.waitForSelector(A + ".gls-picks");
  const l = await p.$$eval(A + ".gls-picks > button", (b) => b.map((e) => { const r = e.getBoundingClientRect(); return [e.innerText.trim(), Math.round(r.top), Math.round(r.right), e.scrollWidth <= e.clientWidth + 1]; }));
  assert.deepEqual(l.map((x) => x[0]), ["7:00 AM", "8:00 AM", "9:00 AM"]); assert.equal(new Set(l.map((x) => x[1])).size, 1, JSON.stringify(l)); assert.ok(l.every((x) => x[3]) && l[2][2] <= (await p.evaluate(() => innerWidth)) - 8);
  await p.click(A + '.gls-picks >> text="8:00 AM"'); await p.waitForTimeout(400); assert.match(JSON.stringify(st.sent), /8:00 AM/); await c.end();
});

// ── GROUPS (102, and while one works) ──
const RO = { id: "gloopy-rosa", name: "Rosa", look: { shape: "cat" } }, TR = { id: "gloopy-travel", name: "Travel", look: { shape: "bunny" } }, GID = "group-0123456789ab";
const group = async (g, o) => {
  const base = { id: GID, group: true, name: "Miami trip", at: T, status: "idle", members: [RO, TR], last: "" }, got = { g: { queue: [], now: null, waits: {}, events: [], ...g } };
  const api = (k) => (/^GET .*\/gloopy\/groups$/.test(k) ? { ok: true, groups: [base] } : /^GET .*\/gloopy\/groups\//.test(k) ? { ok: true, group: { ...base, ...got.g } } : undefined), c = await open("mate", [u("Hi"), end("Hello")], { ...o, api });
  await c.p.waitForSelector('[data-gl="' + GID + '"]', { state: "attached" }); await c.p.evaluate((q) => { if (window.gfPhoneUI.on() && !window.gfPhoneUI.listOpen()) window.gfPhoneUI.toList(); document.querySelector(q).click(); }, '[data-gl="' + GID + '"]'); await c.p.waitForSelector(".mg .cd-user"); await c.p.waitForTimeout(500); return { ...c, got };
};
const SAYS = [{ type: "user", text: "Find us a hotel and book it", at: T - 9e4, mid: "m1" }, { type: "said", by: RO.id, text: "Hotel Miramar is right on the beach.", at: T - 7e4 }, { type: "hand", by: RO.id, to: TR.id, at: T - 69e3 }];
for (const [where, o] of WAYS) test("CM102 in a group a Mate that waits for you has the gray card of a chat: what it asks, its icon, and the button of every other card: " + where, skip, async () => {
  const need = (kind, text) => ({ type: "need", by: TR.id, kind, text, at: T - 6e4 }), c = await group({ waits: { [TR.id]: "approval" }, events: [...SAYS, need("approval", "Travel needs your OK.")] }, o), { p, got } = c, seen = () => p.evaluate(() => {
    const k = [...document.querySelectorAll(".mg .mg-need")].at(-1), r = k.getBoundingClientRect(), b = document.querySelector(".mg .mg-row .cd-ai"), n = [...document.querySelectorAll(".mg .mg-name")].at(-1).getBoundingClientRect(), i = k.querySelector(".gf-askc-ic svg").getBoundingClientRect(), f = [...document.querySelectorAll(".mg .mg-face > *")].at(-1).getBoundingClientRect(), q = k.querySelector(".gf-askc-q").getBoundingClientRect(), S = getComputedStyle(k);
    return { left: Math.round(r.left - b.getBoundingClientRect().left), name: Math.round(n.left - r.left), icon: Math.round(i.left - r.left), level: Math.abs((f.top + f.bottom) / 2 - (q.top + 11)) <= 2.5 /* (its first line: on the smallest phone there are two) */, gray: S.backgroundColor === getComputedStyle(b).backgroundColor, corner: S.borderRadius, title: k.querySelector(".gf-askc-q").innerText, label: k.getAttribute("aria-label"), text: k.innerText.replace(/\s+/g, " ").trim(), page: document.documentElement.scrollWidth <= innerWidth, row: [...k.querySelectorAll(".gf-askc-b")].map((w) => { const a = w.getBoundingClientRect(); return { w: Math.round(a.width), l: [...w.children].map((e) => { const z = e.getBoundingClientRect(); return [e.innerText.trim(), Math.round(z.left - a.left), Math.round(z.top - a.top), Math.round(z.width), Math.round(z.height), getComputedStyle(e).backgroundColor, getComputedStyle(e).borderRadius]; }) }; }) };
  });
  const x = await seen(); assert.deepEqual([x.left, x.name, x.icon, x.level, x.gray, x.corner, x.title, x.label, x.page], [0, 14, 14, true, true, "22px", "Travel asks you something", "Travel asks you something", true], JSON.stringify(x)); tidy(x.row[0], ["Answer in Travel’s chat"], where);
  if (!TWO.some(([w]) => w === where)) return c.end(); // (the rest is the same in every size and colour)
  got.g = { ...got.g, waits: { [TR.id]: "signin" }, events: [...SAYS, need("signin", "Travel needs you to sign in.")] }; await p.waitForFunction(() => /needs you to sign in/.test(document.querySelector(".mg .mg-need").innerText), null, { timeout: 12000 }); assert.equal((await seen()).title, "Travel needs you to sign in", "what is more than an OK is still said");
  got.g = { ...got.g, waits: {} }; await p.waitForFunction(() => /Answered/.test(document.querySelector(".mg .mg-need").innerText), null, { timeout: 12000 }); assert.deepEqual([(await seen()).row, (await seen()).text], [[], "Travel needs you to sign in Answered"]);
  got.g = { ...got.g, waits: { [TR.id]: "approval" }, events: [...SAYS, need("approval", "Travel needs your OK.")] }; await p.waitForSelector(".mg .mg-need [data-go]", { timeout: 12000 }); await p.click(".mg .mg-need [data-go]"); await p.waitForSelector(".mg", { state: "detached" }); assert.equal(await p.innerText("#gfGloopyApp :is(.gls-me b, .gls-head .ph-who b)"), "Travel"); await c.end();
});
for (const [where, o] of WAYS) test("CM102 while a Mate works in a group: “Thinking… 12s”, the same line, letters, colours and clock as in its own chat, beside its face, with its name: " + where, skip, async () => {
  const at = Date.now() - 12e3, look1 = (p, q) => p.evaluate((q) => { const e = document.querySelector(q), S = (x) => getComputedStyle(x); return { says: e.innerText.replace(/\s+/g, " ").trim().replace(/\d+/, (n) => (n >= 12 && n < 60 ? "12" : n)), role: e.getAttribute("role"), look: [e, ...e.children].map((x) => [x.className, S(x).font.replace("-apple-system, ", ""), S(x).color, S(x).backgroundImage, S(x).animationName, S(x).backgroundColor, S(x).padding, Math.round(x.getBoundingClientRect().height)]) }; }, q);
  const one = await open("mate", [{ type: "user", text: "Find a hotel", at, turn: 1 }], { ...o, running: true }), its = await look1(one.p, one.A + ".cd-thinkline"); await one.end();
  const c = await group({ now: { to: TR.id, at, on: true }, events: SAYS }, o), { p, got } = c, L = ".mg .cd-thinkline", x = await look1(p, L); assert.deepEqual(x, its); assert.deepEqual([x.says, x.role], ["Thinking… 12s", "status"]);
  const y = await p.evaluate((L) => { const l = document.querySelectorAll(L), e = l[0].getBoundingClientRect(), row = l[0].closest(".mg-row"), f = row.querySelector(".mg-face > *").getBoundingClientRect(), b = document.querySelector(".mg .mg-row .cd-ai").getBoundingClientRect(); return { n: l.length, left: Math.round(e.left - b.left), name: row.querySelector(".mg-name").innerText, nameLeft: Math.round(row.querySelector(".mg-name").getBoundingClientRect().left - b.left), level: Math.abs((f.top + f.bottom) / 2 - (e.top + e.bottom) / 2) <= 1.5, beside: f.right <= e.left, shape: row.querySelector(".mg-face svg").dataset.shape, dots: document.querySelectorAll(".mg .mg-dotsb").length, label: l[0].getAttribute("aria-label") }; }, L);
  assert.deepEqual(y, { n: 1, left: 14, name: "Travel", nameLeft: 14, level: true, beside: true, shape: "bunny", dots: 0, label: "Travel is working" });
  if (!TWO.some(([w]) => w === where)) return c.end();
  // Its clock goes on by itself: the line is the same piece of the page three seconds later, and starts again with the next one's turn.
  await p.evaluate((L) => { window.__line = document.querySelector(L); }, L); const was = parseInt(await p.innerText(L + " .cd-boot-s"), 10); await p.waitForFunction(([L, n]) => parseInt(document.querySelector(L + " .cd-boot-s").innerText, 10) >= n + 3, [L, was], { timeout: 9000 }); assert.equal(await p.evaluate((L) => document.querySelector(L) === window.__line, L), true, "not drawn again for its seconds");
  got.g = { ...got.g, now: { to: RO.id, at: Date.now(), on: true }, events: [...SAYS, { type: "said", by: TR.id, text: "Booked.", at: Date.now() - 500 }] }; await p.waitForFunction((L) => { const e = document.querySelector(L); return e && e.closest(".mg-row").querySelector(".mg-name").innerText === "Rosa"; }, L, { timeout: 9000 }); assert.ok(parseInt(await p.innerText(L + " .cd-boot-s"), 10) <= 3, "from the start again");
  got.g = { ...got.g, now: null, events: [...got.g.events, { type: "said", by: RO.id, text: "All done.", at: Date.now() }] }; await p.waitForSelector(L, { state: "detached", timeout: 9000 }); await c.end();
});
test("CM102 on the smallest phone the group's message box says “Message the group” whole; its buttons are those of one Mate's chat there, and still do what they did", skip, async () => {
  for (const width of [320, 345, 375]) {
    const c = await group({ events: SAYS }, { site: { width } }), { p } = c;
    const x = await p.evaluate(() => { const t = document.querySelector("#mgIn"), s = document.createElement("span"), z = getComputedStyle(t, "::placeholder"); s.style.cssText = "position:fixed;white-space:nowrap;font:" + z.font; s.style.fontSize = z.fontSize; s.textContent = t.placeholder; document.body.append(s); const w = s.getBoundingClientRect().width; s.remove(); return { says: t.placeholder, fits: w <= t.clientWidth, w, in: t.clientWidth, h: Math.round(document.querySelector(".mg-box").getBoundingClientRect().height), b: [...document.querySelectorAll(".mg-box > button")].map((e) => [e.getAttribute("aria-label"), Math.round(e.getBoundingClientRect().width)]), page: document.documentElement.scrollWidth <= innerWidth }; });
    assert.deepEqual([x.says, x.fits, x.h, x.page], ["Message the group", true, 58, true], JSON.stringify(x)); assert.deepEqual(x.b.map((b) => b[0]), ["Attach a file", "Dictate", "Send"]); assert.deepEqual([...new Set(x.b.map((b) => b[1]))], [width <= 345 ? 34 : 40]); await c.end();
  }
});
