// A MATE'S TOOLS AT THEIR LIMITS (2026-12-28): questions, the checklist, helpers, schedules, pages with their saved data and comments,
// and discount codes on an order. What went wrong when each was tried with every detail it takes. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { runCoder } from "../container/coder-agent.mjs";
import { GLOOPY_SYSTEM, GLOOPY_TOOLS, HELPER_SYSTEM, HELPER_TOOLS } from "../container/gloopy-agent.mjs";
import { pageCard } from "../container/mate-cards.mjs";
import { purchaseAnswer, readPurchases } from "../src/gloopy-purchases.mjs";
import * as S from "../container/gloopy-schedule.mjs";
import { ENV, fakeBucket, mate, call, say, turn, ALLOW } from "./fixtures/mate-pages.mjs";
import { bucketOf, rig } from "./fixtures/mate-rig.mjs";
import { computer, run } from "./fixtures/mate-here-run.mjs";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys, MAIN } from "./fixtures/gloopys-site.mjs";
import { openFirst } from "./fixtures/mate-first.mjs";

const U = "u1";
/** One message to a Mate: the calls of its one step. `helper(name)`: what a helper answers, or throws. */
async function one(calls, { helper = null, ...input } = {}) {
  const b = bucketOf();
  const events = []; let i = 0;
  const send = async (q) => {
    if (!(q.tools || []).length) return say('{"decision":"allow","kind":"none","why":""}');
    if (/You are one of Mate's helpers/.test(JSON.stringify(q.messages[0]))) return helper(JSON.stringify(q.messages));
    return i++ ? say("Done.") : say("", calls);
  };
  const out = await runCoder({ send, exec: async () => ({ code: 0, output: "" }), shop: (p) => purchaseAnswer(ENV, b, U, p, { perms: {}, now: Date.now() }), shopChat: MAIN, emit: (e) => events.push(e), chatId: MAIN }, { text: "go", system: GLOOPY_SYSTEM, tools: GLOOPY_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, permissions: ALLOW, ...(helper ? { helper: { system: HELPER_SYSTEM, tools: HELPER_TOOLS, context: "TODAY" } } : {}), ...input });
  return { out, events, told: (id = "x1") => String((out.messages.find((m) => m.role === "tool" && m.tool_call_id === id) || {}).content) };
}

test("FB1 a question whose option has a description too long for its line is refused in words; 300 characters are taken", async () => {
  const q = (n) => [call("ask_user", { questions: [{ question: "Which one?", header: "Pick", options: [{ label: "A", description: "d".repeat(n) }, { label: "B", description: "b" }] }] })];
  assert.match((await one(q(301))).told(), /^error: .*a description is over 300 characters/); assert.ok((await one(q(300))).events.some((e) => e.type === "question"));
});

test("FB2 helpers: a cut answer says so, one that couldn't be reached is not said to have finished", async () => {
  const tasks = [{ name: "Anna", task: "PART-ONE" }, { name: "Ben", task: "PART-TWO" }];
  const r = await one([call("helpers", { tasks })], { helper: (all) => { if (/PART-TWO/.test(all)) throw new Error("down"); return say("long ".repeat(2000) + "THE END"); } });
  assert.match(r.told(), /HELPER “Anna” \(finished\)/); assert.match(r.told(), /\[… cut here: its answer was 10007 characters, and 6000 are kept\]/);
  const ben = /HELPER “Ben” \(([^)]*)\)/.exec(r.told()); assert.ok(ben, r.told().slice(-400)); assert.doesNotMatch(ben[1], /^(?:finished|send)$/); const row = r.events.filter((e) => e.type === "result" && /^Helpers/.test(e.label || "")).at(-1).label; assert.equal(row, "Helpers finished: Anna. Helpers that didn’t finish: Ben");
  const ok = await one([call("helpers", { tasks })], { helper: () => say("fine") }); assert.equal(ok.events.filter((e) => /^Helpers/.test(e.label || "")).at(-1).label, "Helpers finished: Anna, Ben"); assert.doesNotMatch(ok.told(), /cut here/);
});

test("FB3 a schedule's last day has its year when that isn't this one; all seven days are every day", () => {
  const y = new Date().getUTCFullYear(), base = { every: "week", days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], time: "09:00", tz: "UTC" };
  const said = (o) => S.whenWords({ ...base, ...o }); assert.match(said({}), /^every day at 09:00/); assert.match(said({ days: ["mon"] }), /Mon/i);
  assert.match(said({ until: Date.UTC(y + 1, 5, 30, 12) }), new RegExp("until [A-Za-z]+ 30 Jun " + (y + 1))); assert.doesNotMatch(said({ until: Date.UTC(y, 11, 31, 12) }), new RegExp(String(y)));
});

const F = () => ({ "pages/a.html": "<title>Trip plan</title><h1>One</h1>", "pages/n.txt": "note" }), ASK = { ...ALLOW, t_page: "ask" };
test("FB4 Publish pages on Ask: a page, its files and its saved data each ask once, by the page's name, and the yes holds for that step; reading asks nothing", async () => {
  const b = fakeBucket(), m = mate(b, U), files = F(), run = (c, o) => turn(b, U, m, [c], { files, ...o });
  const made = await run(call("page", { file_path: "pages/a.html", capabilities: { db: {} } })), id = made.pages[0].id;
  for (const a of [{ action: "list" }, { action: "read", url: id }]) { const t = await run(call("page", a), { permissions: ASK }); assert.equal(t.card, undefined, a.action); assert.doesNotMatch(t.told(), /^waiting/); }
  const steps = [["page", { file_path: "pages/a.html", url: id, title: "Trip plan" }], ["page_data", { action: "set", url: id, collection: "trips", doc_id: "one", data: { a: 1 } }], ["page", { action: "delete", url: id }]];
  for (const [name, a] of steps) {
    const c = call(name, a), t = await run(c, { permissions: ASK }), cards = t.events.filter((e) => e.type === "approval");
    assert.equal(cards.length, 1, name + " " + t.told()); assert.match(JSON.stringify(cards[0]), /Trip plan/); assert.doesNotMatch(JSON.stringify([cards[0].card, cards[0].step]), new RegExp(id + "|artifact|a\\.html"));
    const y = await run(c, { permissions: ASK, granted: [t.out.approvalRequest.tool.grant] }); assert.equal(y.card, undefined, name + ": asked again after a yes"); assert.doesNotMatch(y.told(), /^waiting/);
  }
});

test("FB5 the cards of a page's files, data and comments: plain words, the page's name, and no more lines than fit", () => {
  const all = [["save", { n: 1, where: "Reports" }], ["save", { n: 3 }], ["unfile"], ["copy", { n: 2 }], ["upload", { n: 7, rows: ["1", "2", "3", "4", "5", "6", "7"] }], ["data", { rows: ["1", "2", "3", "4", "5", "6"] }], ["reply", { text: "x".repeat(900), open: true }], ["resolve"], ["reopen"]];
  for (const [act, o] of all) { const c = pageCard({ act, title: "Trip 🧳", ...o }), t = JSON.stringify(c); assert.match(c.step, /Trip 🧳/, act); assert.match(t, /Trip 🧳/); assert.doesNotMatch(t, /artifact|undefined|\bNaN\b/, act); assert.ok((c.card.lines || []).length <= 6, act); assert.ok((c.card.lines || []).join("").length < 420, act); assert.ok(c.card.title && c.card.no, act); }
  assert.match(JSON.stringify(pageCard({ act: "upload", title: "T", n: 7, rows: ["1", "2", "3", "4", "5", "6", "7"] })), /And 3 more\./); assert.match(JSON.stringify(pageCard({ act: "data", title: "T", rows: ["1", "2", "3", "4", "5", "6"] })), /And 2 more\./);
});

test("FB10 results: a rating that is not on its scale is left out, and the Mate is told", async () => {
  const r = await one([call("options", { items: [{ name: "Mug", url: "https://a.example/mug", rating: 7 }, { name: "Cup", url: "https://a.example/cup", rating: -1 }, { name: "Jar", url: "https://a.example/jar" }] })]);
  assert.match(r.told(), /the rating of item 1, 2 is not on its scale/); assert.equal(r.events.find((e) => e.type === "options").items.some((x) => x.rating), false);
});

test("FB11 a Mate never makes another with its own name, in the cloud or on the person's own computer", async () => {
  const make = (name) => call("new_gloopy", { name, job: "Looks after orders." }), c = computer(), r = await rig();
  try {
    const x = await run(c, [say("", [{ ...make("ROBIN"), id: "c2" }]), say("ok")], { gloopy: { self: { name: "Robin", job: "", others: ["Money"] } } }); assert.match(x.tools[0], /there is a Mate named/i); assert.ok(!(x.st.result.gloopyAdds || []).length);
    const m = (await r.json("gloopy/chats", { method: "POST", body: { name: "Robin", job: "" } })), list = async () => (await r.json("gloopy/chats")).chats, id = (await list()).find((y) => y.name === "Robin").id; let i = 0; assert.equal(m.status, 200);
    r.answer = (q) => (!(q.tools || []).length ? say('{"decision":"allow","kind":"none","why":""}') : i++ ? say("ok") : say("", [make("robin")])); await r.send(id, "Make one"); await r.until(id); assert.deepEqual((await list()).filter((y) => /robin/i.test(y.name)).length, 1);
  } finally { c.done(); r.stop(); }
});

// ── DISCOUNT CODES ──
const LONG = "VERYLONG" + "X".repeat(52), ITEM = { name: "Mug", quantity: 1, price: "$18.00" };
async function order(more, { here = false, items = [ITEM] } = {}) {
  const events = [], b = bucketOf(); let i = 0, o = null; const page = "Your order\nTotal $24.50", el = { name: "Place order", tag: "button", type: "submit" }, at = "https://shop.example/pay";
  const steps = [say("", [call("pay", { total: "$24.50", currency: "USD", reason: "Mug", items, ship_to: "1 Practice Street", delivery: "Tuesday", cancellation: "Free returns", ...more })]), say("", [call("browser", { action: "click", ref: "e9" }, "k1")]), say("ok")];
  const out = await runCoder({ send: async (r) => (!(r.tools || []).length ? say('{"decision":"allow","why":"This places the order.","kind":"buy"}') : steps[Math.min(i++, 2)]), exec: async () => ({ code: 0, output: "" }), browser: { words: async () => page, describe: async (ref) => ({ host: "shop.example", url: at, title: "Checkout", element: ref ? el : null, frameHost: "shop.example" }), act: async () => ({ text: "Address: " + at + "\n\n" + page }) }, shop: (p) => purchaseAnswer(ENV, b, U, p, { perms: { buy: "ask", book: "ask" }, now: Date.now() }), shopChat: MAIN, order: { get: () => o, set: (x) => { o = x; }, done: () => { o = null; } }, emit: (e) => events.push(e), ...(here ? { ask: async () => ({ choice: "no" }) } : {}) },
    { text: "buy it", system: GLOOPY_SYSTEM, tools: GLOOPY_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, permissions: {}, ...(here ? { local: { folder: "/tmp" }, gloopyHere: { places: [], platform: "linux", home: "/tmp", folder: "/tmp", dirs: [] } } : {}) });
  const card = events.find((e) => e.type === (here ? "permission" : "approval")); return { card, told: String((out.messages.find((x) => x.tool_call_id === "x1") || {}).content), kept: (await readPurchases(b, U)).list };
}
test("FB6 a discount code in the cloud and on the person's own computer: one thing, several, no amount, odd text, the longest, and one over", async () => {
  for (const here of [false, true]) {
    const two = [ITEM, { name: "Watch", quantity: 1, price: "$49.00" }], c = async (more, o) => { const r = await order(more, { here, ...o }); assert.ok(r.card && r.card.order, (here ? "here " : "cloud ") + JSON.stringify(more) + r.told); return r.card.order; };
    assert.deepEqual((await c({ coupon: "WINTER10", coupon_off: "−$1.80" })).coupon, { code: "WINTER10", off: "$1.80" });
    const many = await c({ coupon: "WINTER10", coupon_off: "$6.70" }, { items: two }); assert.deepEqual([many.items.length, many.coupon], [2, { code: "WINTER10", off: "$6.70" }]);
    assert.deepEqual((await c({ coupon: "GIFT 🎁 é" })).coupon, { code: "GIFT 🎁 é" }); assert.deepEqual((await c({ coupon: "خصم١٠", coupon_off: "(€2,00)" })).coupon, { code: "خصم١٠", off: "€2,00" });
    assert.deepEqual((await c({ coupon: LONG, coupon_off: "$3.60" })).coupon, { code: LONG, off: "$3.60" }); for (const none of [{ coupon: "" }, { coupon_off: "$2.00" }, {}]) assert.equal("coupon" in (await c(none)), false);
    for (const [more, want] of [[{ coupon: LONG + "Y" }, /^error: coupon is over 60 characters/], [{ coupon: "A", coupon_off: "$1" + "0".repeat(40) }, /^error: coupon_off is over 40 characters/]]) { const r = await order(more, { here }); assert.match(r.told, want); assert.equal(r.card && r.card.order, undefined); }
  }
});

// ── WHAT THE PERSON SEES ──
const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
const pw = (() => { for (const p of [join(here, ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })(), skip = pw ? false : "no browser here";
let browser = null; test.after(async () => { if (browser) await browser.close(); });
const at = Date.now() - 6e4, A = "#gfGloopyApp ", Q = { type: "question", questions: [{ text: "Which one?", header: "Pick", options: [{ label: "Tea", description: "Hot" }, { label: "Juice", description: "Cold" }] }], at };
async function open(events, chat = {}) {
  browser = browser || await require(pw).chromium.launch(); const g = gloopys(), x = await oneSite(browser, { dark: false, gloopy: {}, width: 1280, height: 860 }), { p } = x; p.setDefaultTimeout(10_000);
  g.events[MAIN] = [{ type: "user", at, text: "Hello" }, ...events]; Object.assign(g.chats[0], { turn: 3, ...chat }); await g.route(p); await p.evaluate(() => window.GloopyView.attention()); await p.click('.gf-place[data-place="assistant"]'); await openFirst(p, MAIN); await p.waitForFunction((s) => /Hello/.test(document.querySelector(s).innerText), A.trim());
  return { p, g, text: async () => (await p.innerText(A)).replace(/\s+/g, " "), sent: () => g.posts.filter((y) => /turn|message|send|chat/.test(y[1])).map((y) => JSON.stringify(y[2])).join("\n"), end: async () => { assert.deepEqual(x.errors.filter((y) => !/404/.test(y)), []); await x.ctx.close(); } };
}
test("FB7 a question card: Submit with nothing chosen says what to do; a skipped one reads Declined, not the words Skip sends; an answer to several stands once", { skip }, async () => {
  let x = await open([Q]); await x.p.click(A + ".cd-ask.is-live [data-ask-go]"); assert.match(await x.p.innerText(A + ".cd-ask-none"), /^Choose an answer, or press Skip\.$/); await x.p.locator(A + ".cd-ask.is-live").getByText("Tea", { exact: true }).click(); assert.equal(await x.p.locator(A + ".cd-ask-none").count(), 0); await x.end();
  x = await open([Q, { type: "user", at: at + 1, text: "I skipped your question. Decide for yourself and go on." }, { type: "text", text: "Tea, then." }]); assert.match(await x.text(), /Declined/); await x.end();
  x = await open([{ ...Q, questions: [Q.questions[0], { ...Q.questions[0], text: "And when?", header: "When" }] }, { type: "user", at: at + 1, text: "Tea at five" }, { type: "text", text: "Fine." }]); const t = await x.text(); assert.equal(t.split("Tea at five").length - 1, 1, t); assert.match(t, /Answered in the chat/); await x.end();
});
test("FB8 rows: an emptied checklist draws nothing; no path of the computer, no page id; what failed was tried, not done", { skip }, async () => {
  const x = await open([{ type: "todo", items: [], at }, { type: "bash", id: "a", tool: "read", verb: "Read", command: "/tmp/x9/gloopy-main/notes/plan.txt" }, { type: "result", id: "a", code: 0, output: "ok" }, { type: "bash", id: "b", tool: "artifact", verb: "Read the page", command: "p1a2b3c4d5e" }, { type: "result", id: "b", code: 0, output: "ok" }, { type: "bash", id: "c", tool: "new_gloopy", verb: "Made a Mate", command: "Fifty one" }, { type: "result", id: "c", code: 1, output: "error: The owner has 50 Mates" }, { type: "text", text: "There." }, { type: "done", text: "There." }]);
  for (const b of await x.p.locator(A + ".cd-ev-more, " + A + "[aria-expanded=false]").all()) await b.click({ timeout: 800 }).catch(() => {});
  const t = await x.text(); assert.doesNotMatch(t, /\/tmp\/x9|p1a2b3c4d5e|Checklist|To-?dos?/); assert.doesNotMatch(t, /Made a Mate/, t); await x.end();
});
test("FB9 the list of Mates says Needs your OK while a card waits, never the step's own command", { skip }, async () => {
  const step = "Run: cat /tmp/x9/gloopy-main/a.txt", x = await open([{ type: "approval", id: "ap1", at, step, site: "", why: "" }], { pending: { id: "ap1", step }, waiting: "approval", last: step }); await x.p.waitForTimeout(300);
  const row = await x.p.evaluate(() => [...document.querySelectorAll(".gls-bot, .gls-row, [data-gls]")].filter((n) => n.getClientRects().length).map((n) => n.innerText).join("|")); assert.match(row, /Needs your OK/, row); assert.doesNotMatch(row, /\/tmp/); await x.end();
  const y = await open([], { last: "Create a file: cd /tmp/x9/gloopy-main && printf a" }); assert.doesNotMatch(await y.p.evaluate(() => document.body.innerText), /\/tmp/, "just pressed"); await y.end();
});
test("FB12 a card that writes files with a command: its row and the line its answer leaves say so in words, never the command; a step still going names a file without the computer's path", { skip }, async () => {
  const step = "Create a file: cd /tmp/x9/gloopy-main && printf 'a,\nb' > pages/a.css", flat = step.replace(/\s+/g, " "), card = { type: "approval", id: "ap1", at, step, site: "", why: "", card: { kind: "write", title: "Write these files?", lines: ["pages/a.css"], yes: "Allow", no: "Don’t write them", command: "cd /tmp/x9/gloopy-main && printf 'a' > pages/a.css" } };
  const x = await open([{ type: "bash", id: "a", tool: "bash", verb: "Ran", command: "x" }, { type: "result", id: "a", code: 0, output: "", label: "Asked you first: " + flat }, card, { type: "user", at: at + 5, text: "Allowed: " + step, card: true }, { type: "bash", id: "b", tool: "read", verb: "Read", command: "/tmp/x9/gloopy-main/notes/plan.txt" }], { status: "running" });
  await x.p.waitForSelector(A + ".tl-live"); assert.equal(await x.p.innerText(A + ".tl-live .tl-now"), "Reading a file"); assert.equal(await x.p.innerText(A + ".tl-live .tl-what"), "notes/plan.txt"); assert.equal((await x.p.locator(A + ".gf-askc-done").last().innerText()).trim(), "Allowed Write these files"); await x.p.click(A + ".tl-done"); await x.p.click(A + ".tl-rh"); const t = await x.text(); assert.match(t, /Asked you first Asked you first Write these files Input Write these files Output You allowed it/); assert.doesNotMatch(t.replace(/Show the command.*?(?=Allowed|$)/, ""), /\/tmp\/x9|printf/); await x.end();
});
