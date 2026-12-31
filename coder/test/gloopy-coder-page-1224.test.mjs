// THE BUBBLES OF WHAT GLOOPY HANDED TO CODER (2026-12-24; public/gloopy-coder.js), on Gloopy's page in a real browser against made-up
// answers. HANDED_SHOTS=<folder>: pictures at double size, light and dark.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys, MAIN } from "./fixtures/gloopys-site.mjs";
import { openFirst } from "./fixtures/mate-first.mjs";
import { HANDED_MAX, CHAIN_MAX, STATE_WORDS, REPORT_MAX } from "../container/gloopy-coder.mjs";
const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url), SHOTS = process.env.HANDED_SHOTS || "";
const pw = (() => { for (const p of [join(here, ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const skip = pw ? false : "no browser here";
let browser = null;
test.after(async () => { if (browser) await browser.close(); });
const STATES = [["chat-aaaa0001", "Bakery website", "working"], ["chat-aaaa0002", "Photo sorter", "needs"], ["chat-aaaa0003", "Budget script", "done"], ["chat-aaaa0004", "Snake game", "stopped"], ["chat-aaaa0005", "Price list", "waiting"], ["chat-aaaa0006", "Old thing", "deleted"]];

const HEADS = { working: "Coder is building: ", needs: "Coder asks: ", done: "Coder built: ", stopped: "Coder stopped: ", waiting: "Coder starts soon: ", deleted: "Coder: " };

for (const dark of [false, true]) for (const view of ["one", "tabs"]) test("GC1 each state of a handed-over chat, " + (dark ? "dark" : "light") + ", " + (view === "one" ? "the new layout" : "the old layout"), { skip }, async () => {
  browser = browser || await require(pw).chromium.launch();
  const now = Date.now(), g = gloopys({}), asked = [], chats = Object.fromEntries(STATES.map(([id, title, state]) => [id, { title, state, ...(state === "needs" ? { kind: "question" } : {}) }]));
  g.events[MAIN] = [{ type: "user", at: now - 9e5, text: "Make me a website for my bakery" }, ...STATES.flatMap(([id, title], i) => (i ? [{ type: "coder", at: now - 8e5 + i, chat: id, title }] : [{ type: "coder", at: now - 9e5, chat: id, title }, { type: "done", at: now - 8e5, text: "I gave it to Coder. I'll tell you when it's done." }, { type: "coder", at: now - 8e5, chat: id, title }])),
    { type: "note", at: now - 1e4, text: "Coder finished “Budget script”" }, { type: "done", at: now - 9e3, text: "Your budget script is ready. It reads your bank export and adds up each month." }];
  const { p, ctx, errors } = await oneSite(browser, { dark, gloopy: {}, scale: 2, height: 1000, ...(view === "tabs" ? { on: false } : {}) });
  try {
    p.setDefaultTimeout(10_000); await g.route(p);
    await p.route(/\/api\/coder\/gloopy\/coder\?/, (r) => { asked.push(new URL(r.request().url()).searchParams.get("chats")); return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, chats }) }); });
    await p.evaluate(() => window.GloopyView.attention());
    if (view === "tabs") { await p.waitForFunction(() => !document.querySelector('.gf-tab[data-agent="gloopy"]').hidden); await p.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click()); } else await p.click('.gf-place[data-place="assistant"]');
    await openFirst(p, MAIN); await p.waitForSelector(".gls-coder .is-needs");
    const seen = await p.$$eval(".gls-coder", (l) => l.map((b) => ({ t: b.querySelector("b").textContent, s: b.querySelector("[role=status]").textContent, open: !!b.querySelector("[data-coder-open]"), bg: getComputedStyle(b).backgroundColor, border: getComputedStyle(b).borderTopWidth })));
    assert.deepEqual(seen.map((x) => [x.t, x.s, x.open]), STATES.map(([, t, s]) => [HEADS[s] + t, STATE_WORDS[s], s !== "deleted"]), "one bubble a chat, with its state");
    for (const x of seen) assert.ok(x.bg !== "rgb(255, 255, 255)" && x.border === "0px", "no white card");
    assert.match(await p.$eval(".gls-coder:has(.is-needs)", (b) => b.innerText), /Coder waits for your answer/);
    assert.ok((await p.$$eval(".gls-time", (l) => l.map((x) => x.textContent))).includes("Coder finished “Budget script”"));
    assert.equal(asked[0].split(",").length, STATES.length);
    if (SHOTS) for (const [n, y] of [["a", 0], ["b", 1e6]]) { await p.$eval("#gfGloopyApp .cd-log", (e, v) => { e.scrollTop = v; }, y); await p.waitForTimeout(400); await p.screenshot({ path: join(SHOTS, "handed-" + view + "-" + (dark ? "dark" : "light") + "-" + n + ".png") }); }
    // (It changes by itself, and Open goes to that chat on Coder's page.)
    chats["chat-aaaa0001"].state = "done"; await p.waitForFunction(() => document.querySelector(".gls-coder [role=status]").textContent === "Done", null, { timeout: 9000 });
    await p.route(/\/api\/coder\/projects\/chat-aaaa0002$/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ project: { id: "chat-aaaa0002", title: "Photo sorter", scratch: true, status: "idle", mode: "default", at: now, turn: 1 }, events: [{ type: "chatmsg", kind: "gloopy", from: "Mate", text: "Sort my photos" }], messages: [], queue: [], running: false }) }));
    await p.click('[data-coder-open="chat-aaaa0002"]'); await p.waitForFunction(() => !document.querySelector("#gfApp").hidden && document.querySelector("#gfApp").innerText.includes("Sort my photos"));
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test("GC2 the page's own copies of the limits are the tool's", () => {
  const s = readFileSync(join(here, "..", "public", "gloopy-coder.js"), "utf8");
  assert.ok(s.includes("HANDED_MAX = " + HANDED_MAX + ", CHAIN_MAX = " + CHAIN_MAX) && s.includes("slice(0, " + REPORT_MAX + ")"));
});

// ── CODER'S CARDS AND ITS RESULT, IN MATE'S CHAT (2026-12-25) ──
const L1 = "https://gofarther.test/page/" + "a".repeat(22), JPG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==";
const DEMO = "<!doctype html><body style='margin:0;font:28px system-ui;background:#f4f7f2;color:#1d2b1f'><div style='padding:44px 52px'><h1 style='margin:0 0 26px'>Workout tracker</h1><p>This week: 3 of 4</p><div style='display:flex;gap:20px'><div style='flex:1;height:230px;border-radius:24px;background:#cfe3cf;padding:26px'>Legs<br><b>12 sets</b></div><div style='flex:1;height:230px;border-radius:24px;background:#dfe8d0;padding:26px'>Back<br><b>9 sets</b></div></div></div>";
const PERM = { type: "permission", pid: "perm0001", tool: "bash", verb: "Run", lines: ["npm install vite@6.0.3", "npm run build && node scripts/" + "very-long-name-".repeat(9) + ".mjs"], text: "npm install vite@6.0.3", desc: "Install what the app needs and build it" };
const ASK = { type: "question", pid: "ques0001", questions: [{ text: "Which units should it use?", header: "Units", multi: false, options: [{ label: "Kilograms", description: "" }, { label: "Pounds <b>", description: "" }] }, { text: "What should it track?", header: "Track", multi: true, options: [{ label: "Sets", description: "" }, { label: "Runs", description: "" }] }] };
async function mate({ dark = false, phone = false, events, chats, answers = [], status = () => 200 }) {
  browser = browser || await require(pw).chromium.launch();
  const g = gloopys({}), x = { chats, answers, status, fail: false }; g.events[MAIN] = events;
  // (A phone sees the website's own layout, as the phone app does.)
  const o = await oneSite(browser, { dark, gloopy: {}, scale: 2, height: 900, on: !phone }); await g.route(o.p);
  o.p.setDefaultTimeout(10_000); if (phone) await o.p.setViewportSize({ width: 390, height: 844 });
  await o.p.route(/\/api\/coder\/gloopy\/coder\?/, (r) => (x.fail ? r.abort() : r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, chats: x.chats }) })));
  await o.p.route(/\/api\/coder\/projects\/chat-[^/]+\/answer$/, async (r) => { const b = JSON.parse(r.request().postData()); answers.push([r.request().url().split("/").at(-2), b]); const s = x.status(b); return r.fulfill({ status: s, contentType: "application/json", body: JSON.stringify(s === 200 ? { ok: true } : { error: "That question was already answered." }) }); });
  await o.ctx.route(/\/page\/a{22}/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: DEMO }));
  await o.p.evaluate(() => window.GloopyView.attention());
  if (phone) { await o.p.waitForFunction(() => !document.querySelector('.gf-tab[data-agent="gloopy"]').hidden); await o.p.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click()); } else await o.p.click('.gf-place[data-place="assistant"]');
  await openFirst(o.p, MAIN); await o.p.waitForSelector(".gls-coder", { timeout: 30_000 });
  return { ...o, x, shot: async (n) => { if (SHOTS) { await o.p.waitForTimeout(500); await o.p.screenshot({ path: join(SHOTS, n + "-" + (phone ? "phone" : "desktop") + "-" + (dark ? "dark" : "light") + ".png") }); } } };
}
const now0 = Date.now(), ASKED = [{ type: "user", at: now0 - 9e5, text: "Build me a workout tracker I can use on my phone. Kilograms, and this week at the top." }, { type: "coder", at: now0 - 8.9e5, chat: "chat-work0001", title: "Workout tracker" }, { type: "done", at: now0 - 8.8e5, text: "Coder is on it. I'll show it here when it's ready." }];

for (const dark of [false, true]) for (const phone of [false, true]) test("GC3 Coder's step and its question, answered in Mate's chat, " + (phone ? "phone" : "desktop") + ", " + (dark ? "dark" : "light"), { skip }, async () => {
  let no = true;
  const m = await mate({ dark, phone, events: ASKED, chats: { "chat-work0001": { title: "Workout tracker", state: "working", now: "Wrote index.html" } }, status: () => (no ? 409 : 200) }), { p, x, ctx, errors } = m;
  try {
    await p.waitForSelector(".gls-coder .is-working"); assert.match(await p.$eval(".gls-coder", (e) => e.innerText), /Coder is building: Workout tracker\s+Working · Wrote index\.html/); await m.shot("building");
    x.chats["chat-work0001"] = { title: "Workout tracker", state: "needs", kind: "permission", card: PERM }; await p.waitForSelector("[data-gca]", { timeout: 9000 });
    assert.equal(await p.$eval(".gls-coder [data-ask-in]", (e) => e.textContent), PERM.lines.join("\n"), "all of what it would run");
    const keys = await p.$$eval("[data-gca]", (l) => l.map((b) => b.dataset.gca)); assert.deepEqual(keys, ["no", "yes"]);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector(".gls-coder").scrollWidth <= document.querySelector(".gls-coder").clientWidth + 1), "nothing runs off the side");
    await m.shot("card-step");
    // (Refused as already answered on another device: said, and nothing pretends it went.)
    await p.click('[data-gca="yes"]'); await p.waitForSelector(".gls-coder .gf-askc-err"); assert.match(await p.$eval(".gls-coder .gf-askc-err", (e) => e.textContent), /already answered/);
    no = false; await p.evaluate(() => { const b = document.querySelector('[data-gca="yes"]'); b.click(); b.click(); }); await p.waitForFunction(() => document.querySelector('[data-gca="yes"]').disabled);
    assert.deepEqual(x.answers.map((a) => [a[0], a[1].pid, a[1].choice]), [["chat-work0001", "perm0001", "yes"], ["chat-work0001", "perm0001", "yes"]], "a double tap is one answer");
    // (The command is said once, in its box, not also cut short above it. Live test 2026-12-29.)
    await p.evaluate(() => { window.CoderView._state.project = null; }); // (no chat open on Coder's side)
    x.chats["chat-work0001"] = { title: "Workout tracker", state: "needs", kind: "permission", card: { ...PERM, pid: "perm0002", why: "This command requires approval" } }; await p.waitForFunction(() => /requires approval/.test(document.querySelector(".gls-coder .gf-askc")?.textContent || ""), null, { timeout: 9000 });
    assert.equal(await p.$eval(".gls-coder .gf-askc-q", (e) => e.textContent), "Run this command?"); assert.equal(await p.$eval(".gls-coder [data-ask-in]", (e) => e.textContent), PERM.lines.join("\n"));
    // The question: what is typed and picked stays through the redraws of a live chat.
    x.chats["chat-work0001"] = { title: "Workout tracker", state: "needs", kind: "question", card: ASK }; await p.waitForSelector(".gls-cq", { timeout: 9000 });
    await p.click('[data-gca="answers"]'); assert.match(await p.$eval(".gls-coder .gls-err", (e) => e.textContent), /Pick an answer/);
    await p.click('.gls-cq:nth-of-type(1) label:nth-of-type(2)'); await p.click('.gls-cq:nth-of-type(2) label:nth-of-type(1)'); await p.fill('[data-gco="1"]', "Heart rate");
    x.chats["chat-work0001"].title = "Workout tracker 2"; await p.waitForFunction(() => document.querySelector(".gls-coder b").textContent.endsWith("tracker 2"), null, { timeout: 9000 }); assert.equal(await p.inputValue('[data-gco="1"]'), "Heart rate"); assert.equal(await p.$eval(".gls-cq label:nth-of-type(2) span", (e) => e.textContent), "Pounds <b>");
    assert.equal(await p.$eval(".gls-cq legend", (e) => e.textContent), "Which units should it use?"); assert.equal(await p.$(".gls-coder .gls-err"), null, "the hint goes once it is answered"); await m.shot("card-question");
    // (Several answers have round markers, as on Coder's own question, never tick boxes: a dark dot in the picked one.)
    const mark = await p.$$eval('.gls-cq input[type="checkbox"]', (l) => l.map((e) => { const s = getComputedStyle(e); return [s.appearance, s.borderTopLeftRadius, s.backgroundColor]; })); assert.deepEqual(mark.map((k) => k.slice(0, 2)), [["none", "50%"], ["none", "50%"]]); assert.notEqual(mark[0][2], mark[1][2]);
    await p.click('[data-gca="answers"]'); await p.waitForFunction(() => document.querySelector(".gls-cq").disabled);
    assert.deepEqual(x.answers.at(-1)[1], { pid: "ques0001", choice: "answers", answers: [{ options: [1], other: "" }, { options: [0], other: "Heart rate" }] });
    x.chats["chat-work0001"] = { title: "Workout tracker", state: "needs", kind: "secret" }; await p.waitForFunction(() => /You add it in Coder/.test(document.querySelector(".gls-coder").innerText), null, { timeout: 9000 }); assert.equal(await p.$(".gls-cc"), null, "a key is never typed here");
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// (THE SAME CARD AS IN CODER'S OWN CHAT, 2026-12-31: gray, all of the plan in the box, its choices as Coder gives them; to edit it, open Coder.)
for (const phone of [false, true]) test("GC3b Coder's plan in Mate's chat is the gray ask card, " + (phone ? "phone" : "desktop"), { skip }, async () => {
  const plan = { type: "permission", pid: "plan0001", tool: "plan", plan: "# Workout tracker\n\n1. Make `index.html`\n2. Add this week\n\n" + "One more thing to look at.\n\n".repeat(20) };
  const m = await mate({ phone, events: ASKED, chats: { "chat-work0001": { title: "Workout tracker", state: "needs", kind: "permission", card: plan } }, status: () => 200 }), { p, x, ctx, errors } = m;
  try {
    await p.waitForSelector(".gls-coder .gf-askc.is-plan"); await m.shot("card-plan");
    assert.deepEqual(await p.$eval(".gls-coder .gf-askc", (k) => [k.querySelector(".gf-askc-q").innerText, k.querySelector("[data-ask-in] h4").innerText, k.querySelectorAll("[data-ask-in] ol > li").length, [...k.querySelectorAll(".gf-askc-b button")].map((b) => [b.innerText.trim(), b.dataset.gca, b.className]), k.querySelectorAll("textarea, [data-plan-edit]").length, k.scrollWidth <= k.clientWidth + 1 && k.getBoundingClientRect().right <= innerWidth]),
      ["Go ahead with this plan?", "Workout tracker", 2, [["Open in Coder", undefined, "gf-askc-no"], ["No, keep planning", "no", "gf-askc-no"], ["Yes, and use Auto", "auto", "gf-askc-yes"], ["Yes, and use Manual", "acceptEdits", "gf-askc-yes"]], 0, true]);
    assert.equal(await p.$(".gls-coder :is(.gls-cw, .gls-ca)"), null, "nothing of the older card"); await p.click(".gls-coder .gf-askc-all"); await p.waitForSelector(".gls-coder [data-ask-in].is-all");
    await p.dblclick('.gls-coder [data-gca="acceptEdits"]'); await p.waitForTimeout(300); assert.deepEqual(x.answers.map((a) => [a[0], a[1].pid, a[1].choice]), [["chat-work0001", "plan0001", "acceptEdits"]]);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

for (const dark of [false, true]) for (const phone of [false, true]) test("GC4 what Coder made, under its news: preview, address, Open; once, as it is now; offline is said, " + (phone ? "phone" : "desktop") + ", " + (dark ? "dark" : "light"), { skip }, async () => {
  const page = { id: "p1", title: "Workout tracker", version: 2, link: L1, shared: false };
  const m = await mate({ dark, phone, chats: { "chat-work0001": { title: "Workout tracker", state: "done", pages: [page, { ...page, title: "Bad", link: "javascript:alert(1)" }] }, "chat-pict0001": { title: "Icon", state: "done", pic: JPG } },
    events: [...ASKED, { type: "note", at: now0 - 5e5, text: "Coder finished “Workout tracker”" }, { type: "done", at: now0 - 4.9e5, text: "Your workout tracker is ready. It keeps your sets, and this week is at the top. Tell me what to change." }, { type: "coder", at: now0 - 3e5, chat: "chat-pict0001", title: "Icon" }] }), { p, x, ctx, errors } = m;
  try {
    await p.waitForSelector(".gls-coder-r .gls-cp iframe.is-shown", { state: "attached" }); assert.equal(await p.$$eval(".gls-cr", (l) => l.length), 1, "only a real page's address, and once");
    assert.deepEqual(await p.$eval(".gls-cr", (e) => [e.querySelector("a").href, e.querySelector("small").textContent, e.querySelector("[data-page-win].gf-askc-yes").dataset.pageWin]), [L1, "Version 2 · Only you can open it. Share it from its page.", L1]);
    assert.ok(await p.$eval(".gls-coder-r", (e) => /Coder finished/.test(e.previousElementSibling.textContent))); assert.equal(await p.$$eval(".gls-cpic", (l) => l.length), 1);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.$eval(".gls-coder-r", (e) => e.scrollIntoView({ block: "center" })); await m.shot("result");
    x.chats["chat-work0001"].pages[0].version = 3; await p.waitForSelector('.gls-cp iframe[src$="?v=3"].is-shown', { state: "attached", timeout: 25_000 }); // (a new version is drawn anew)
    x.fail = true; await p.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); }); await p.waitForTimeout(300); await p.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
    await p.waitForFunction(() => /Trying again/.test(document.querySelector(".gls-coder [role=status]").textContent)); assert.ok(await p.$(".gls-cp iframe.is-shown"), "what was seen stays, its preview too, after a redraw"); await m.shot("offline");
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});
