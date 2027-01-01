// WHERE THE LOGOS BESIDE THE MESSAGES STAND, AND CODER'S BUBBLES ON A COMPUTER (2026-12-30; public/chat-look.css): the middle of a logo is the middle
// of the first line it stands beside, for Coder and the Mates, on a phone and on a computer. Measured on the real page; no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, skip as noPw } from "./phone-site.mjs";
import { openChat, T } from "./fixtures/phone-chat.mjs";
import { level } from "./fixtures/logo-level.mjs";
import { CODER, MATE, chatOf } from "./fixtures/ask-cards.mjs";

const skip = { ...noPw, timeout: 120000 }; let B = null; const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const PC = { width: 1280, height: 900, touch: false, ua: undefined }, WAYS = [["a phone", {}], ["a computer", PC]], WHO = ["coder", "mate"];
const open = async (who, ev, o) => openChat(await browser(), who, ev, o);
/** Every logo that is there is level: within 1 px, a one-line bubble's middle too. `n`: how many there must be. */
const isLevel = async (c, n, what) => { const r = await level(c.p, c.A), bad = r.filter((x) => Math.abs(x.off) > 1 || (x.one !== null && Math.abs(x.one) > 1)); assert.deepEqual(bad, [], what); assert.equal(r.length, n, what + ": " + JSON.stringify(r)); return r; };
let at = T - 9e5; const u = (text, x) => ({ type: "user", text, at: (at += 1000), ...x }), a = (text) => ({ type: "text", text, at: (at += 1000) }), end = (text) => ({ type: "done", text, at: (at += 1000) }), cmd = (id) => [{ type: "bash", id, command: "ls " + id, at: (at += 1000) }, { type: "result", id, code: 0, output: "ok", at: (at += 10) }];
const STARTS = ["Hello", "# Big\n\nWords", "## Heading\n\nWords", "#### Small\n\nWords", "- one\n- two", "1. one\n2. two", "- [ ] one\n- [x] two", "> a quote", "```js\nconst a = 1;\n```\n\nText", "| A | B |\n|---|---|\n| 1 | 2 |", "**Bold** first, `code` in it", "`code` first", "Words that are so long that they need a second line, and on a phone a third and a fourth one too, before all of them have been read by anybody at all"];

for (const who of WHO) for (const [where, site] of WAYS) {
  test("LG1 " + who + ", " + where + ": level whatever the answer starts with; yours too, with files over it, long or a command", skip, async () => {
    const c = await open(who, STARTS.flatMap((t, k) => [u((k % 2 ? "Hi " : "A question that is long enough to need more than one line on a phone, and that has a number at its very end: ") + k), end(t)]), { site });
    const r = await isLevel(c, 26, "starts"); assert.ok(r.filter((x) => x.block).length >= 2, "code and a table: by their tops"); await c.end();
    const f = await open(who, [u("See this", { files: [{ id: "f1", name: "notes.pdf", size: 12000 }] }), end("Ok"), u("npm test", who === "coder" ? { shell: true } : {}), end("Passed")], { site }); await isLevel(f, 4, "files and a command"); await f.end();
  });
  test("LG2 " + who + ", " + where + ": what it does first, a card first, a waiting message, larger letters", skip, async () => {
    const t = await open(who, [u("Go"), ...cmd("a"), ...cmd("b"), end("Done")], { site }); await isLevel(t, 2, "steps first: none there, one at its words");
    const line = t.p.locator(t.A + ":is(.cd-sf-sum, .tl-line)").first(); if (await line.count() && who === "coder" && where === "a computer") { await line.click(); await t.p.waitForTimeout(400); await isLevel(t, 2, "its list open"); } await t.end();
    const k = await open(who, [u("Go"), { type: "question", at: T, pid: "p1", questions: [{ header: "Color", text: "Which color?", options: [{ label: "Black" }, { label: "Blue" }] }] }], { site, project: { parked: { pid: "p1" } } }); await isLevel(k, 2, "a question first"); await k.end();
    const q = await open(who, [u("Go"), a("I am on it")], { site, running: true, queue: [{ qid: "q1", text: "And a footer", at: T }] }); await isLevel(q, 3, "a waiting message");
    await q.p.evaluate((A) => { for (const [e, s] of [...document.querySelectorAll(A + ".cd-thread *")].map((e) => [e, parseFloat(getComputedStyle(e).fontSize)])) e.style.fontSize = s * 1.4 + "px"; }, q.A); await isLevel(q, 3, "larger letters"); await q.end();
    const w = await open(who, [u("Go"), a("I am on it")], { site, running: true, queue: [{ qid: "q1", text: "And a footer", at: T }, { qid: "q2", text: "And a <div class=\"cd-user\">", at: T + 1 }, { qid: "q3", text: "And a map", at: T + 2 }] }); await isLevel(w, 5, "three that wait: one beside each"); await w.end();
    const F = (id, name) => ({ type: "file", id, name, size: 48200, at: (at += 1000) }), d = await open(who, [u("Make it"), F("f1", "Itinerary.pdf"), a("Here it is."), F("f2", "Costs.xlsx"), end("Done")], { site }); await isLevel(d, 5, "a file, at its name");
    await d.p.evaluate((A) => { for (const [e, s] of [...document.querySelectorAll(A + ".cd-thread *")].map((e) => [e, parseFloat(getComputedStyle(e).fontSize)])) e.style.fontSize = s * 1.4 + "px"; }, d.A); await isLevel(d, 5, "a file, larger letters"); await d.end();
  });
  test("LG3 " + who + ", " + where + ": it stays where it is while the answer comes in, and nothing shakes", skip, async () => {
    const c = await open(who, [u("Explain it")], { site, running: true }), at = () => c.p.evaluate((A) => { const l = document.querySelector(A + ".cd-thread > .cd-aav :is(.cl-tile, .gls-g)"); return l && Math.round(l.getBoundingClientRect().top * 10) / 10; }, c.A), first = await at(); await isLevel(c, 2, "before its first word");
    const seen = []; for (const text of ["Here is", "Here is how it works: the page asks the server", "Here is how it works: the page asks the server, and the server answers.\n\nThen it is drawn again, line after line, until there is nothing more to say about any of it."]) { c.st.drafting = { text }; await c.p.waitForFunction(([A, w]) => document.querySelector(A + ".cd-thread").textContent.includes(w), [c.A, text.slice(-9)], { timeout: 20000 }); await c.p.waitForTimeout(500); await isLevel(c, 2, text); seen.push(await at()); }
    assert.equal(new Set(seen).size, 1, "it moved: " + seen); assert.ok(first === null || Math.abs(first - seen[0]) <= 8, first + " and " + seen[0]); await c.end();
  });
}
for (const [where, site] of WAYS) test("LG6 a message from another chat, " + where + ": its logo is level with its first line", skip, async () => {
  const c = await open("coder", [u("Hi"), end("Hello"), { type: "chatmsg", at: T + 20, text: "The menu page is ready.", from: "Bakery site", chat: "c-other", kind: "chat" }, { type: "chatmsg", at: T + 21, text: "It has a price list and a map, and I wrote the opening hours under the address too. ".repeat(3), from: "Bakery site", chat: "c-other", kind: "chat" }], { site });
  assert.equal(await c.p.locator("#gfApp .cd-peer-av").count(), 2); await isLevel(c, 4, "from another chat"); await c.end();
});
for (const [where, site] of WAYS) test("LG7 lines with no ground of their own, " + where + ": they start where the words do, and the logo is level with one that comes first", skip, async () => {
  const P = () => [{ type: "error", text: "The connection was lost." }, { type: "note", text: "A note for you." }, { type: "goal", state: "met", condition: "All tests pass" }, { type: "github", text: "Pull request #4 was merged" }].map((e) => ({ ...e, at: (at += 1000) }));
  const c = await open("coder", [...P().flatMap((e) => [u("Hi"), e]), u("Last"), a("Words first"), ...P()], { site }), n = await isLevel(c, 10, "a line first"); assert.equal(n.filter((x) => x.block).length, 0);
  const x = await c.p.evaluate(() => { const l = (e) => { const g = document.createTreeWalker(e, 4).nextNode(), q = document.createRange(); q.selectNodeContents(g); return Math.round(q.getBoundingClientRect().left); }, w = l(document.querySelector("#gfApp .cl-say")); return [...document.querySelectorAll("#gfApp .cd-thread > :is(.cd-err, .cd-localnote, .cd-goalline, .cd-gh)")].map((e) => (e.matches(".cd-gh") && e.querySelector("svg") ? Math.round(e.querySelector("svg").getBoundingClientRect().left) : l(e)) - w); });
  assert.equal(x.length, 8); assert.deepEqual(x.filter((d) => Math.abs(d) > 2), []); await c.end();
});
for (const [where, site] of WAYS) test("LG4 a group, " + where + ": a logo at each bubble, under its name where a run starts, and yours", skip, async () => {
  const t0 = Date.now() - 6e5, G = { id: "group-0123456789ab", group: true, name: "Miami trip", at: t0, status: "idle", members: [{ id: "gloopy-rosa", name: "Rosa", look: { shape: "cat" } }, { id: "gloopy-travel", name: "Travel", look: { shape: "bunny" } }], working: "", needs: "", last: "Rosa: hi" };
  const ev = [{ type: "user", at: t0, text: "Find us a hotel near the beach, with a pool, a gym and a place to leave the car that is not too far from it" }, { type: "said", by: "gloopy-rosa", at: t0 + 10, text: "I found one" }, { type: "said", by: "gloopy-rosa", at: t0 + 20, text: "It is $180 a night" }, { type: "said", by: "gloopy-travel", at: t0 + 30, text: "And I have the flights. " + "They leave in the morning. ".repeat(6) }];
  const c = await open("mate", [u("Hi"), end("Hello")], { site, api: (k) => (k === "GET /api/coder/gloopy/groups" ? { ok: true, groups: [G] } : k.startsWith("GET /api/coder/gloopy/groups/") ? { ok: true, group: { ...G, queue: [], now: null, events: ev } } : undefined) });
  await c.p.evaluate(() => { if (window.gfPhoneUI.on()) window.gfPhoneUI.toList(); }); await c.p.waitForTimeout(500); await c.p.evaluate(() => { const e = [...document.querySelectorAll("#gfRecents *")].find((x) => x.textContent.trim() === "Miami trip"); (e.closest("button,[data-gl]") || e).click(); }); await c.p.waitForSelector("#gfGloopyApp .mg-row"); await c.p.waitForTimeout(500);
  const r = (await level(c.p, "#gfGloopyApp .mg ")).filter((x) => x.off !== undefined), faces = await c.p.evaluate(() => [...document.querySelectorAll("#gfGloopyApp .mg-face > *")].map((e) => getComputedStyle(e).visibility)); assert.deepEqual(faces, ["visible", "visible", "visible"]); assert.equal(r.length, 4, JSON.stringify(r)); assert.deepEqual(r.filter((x) => Math.abs(x.off) > 1), []); await c.end();
});
test("LG5 Coder's messages on a computer are a Mate's: yours black, its own gray, code and tables at the whole width", skip, async () => {
  const ev = () => [u("Hi"), end("Look at this:\n\n```js\nconst a = 1;\n```\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\nThat is all."), u("npm test", { shell: true }), ...cmd("z"), end("ok")], K = ["fontSize", "lineHeight", "paddingTop", "paddingLeft", "borderTopLeftRadius", "backgroundColor", "color"], look = (c, q) => c.p.evaluate(([x, K]) => { const s = getComputedStyle(document.querySelector(x)); return K.map((k) => s[k]); }, [c.A + q, K]);
  for (const dark of [false, true]) { const m = await open("mate", ev(), { site: { ...PC, dark } }), you = await look(m, ".cd-user > .cd-bubble"), it = await look(m, ".cd-ai"); await m.end();
    const c = await open("coder", ev(), { site: { ...PC, dark } }); assert.deepEqual(await look(c, ".cd-user > .cd-bubble"), you); assert.deepEqual(await look(c, ".cd-ai > .cl-say"), it);
    const say = await c.box(".cl-say"), pre = await c.box(".cd-ai > .cd-pre"), table = await c.box(".cd-ai > .cd-table"), all = await c.box(".cd-ai"); assert.deepEqual([pre.w, table.w], [all.w, all.w]); assert.ok(say.w < 200);
    const words = await c.p.evaluate(() => { const x = (q) => { const e = document.querySelector("#gfApp " + q), g = document.createRange(); g.selectNodeContents(e); return Math.round(g.getBoundingClientRect().left); }; return [x(".cl-say > p"), x(":is(.cd-sf-sum, .tl-line)"), Math.round(document.querySelector("#gfApp .cd-meta-a svg").getBoundingClientRect().left)]; }); assert.ok(Math.abs(words[0] - words[1]) <= 1 && Math.abs(words[0] - words[2]) <= 2, "one line down the left: " + words);
    assert.equal(await c.p.locator("#gfApp .cl-top").count(), 0); assert.ok(await c.p.locator("#gfApp .cd-picks").count()); await c.end(); }
});
for (const who of WHO) for (const [where, site] of WAYS) test("LG8 " + who + ", " + where + ": a logo at every message, yours too, and none at the line of what it did; no more room over it than there was", skip, async () => {
  const c = await open(who, [u("One"), u("Two"), a("First"), a("Second"), ...cmd("a"), a("Third"), ...cmd("b"), end("Done"), u("Again"), ...cmd("d"), end("Last")], { site });
  assert.deepEqual(await c.p.evaluate((A) => [...document.querySelectorAll(A + ".cd-thread > *")].map((e) => (e.matches(".cd-aav") ? "logo" : e.matches(".cd-user") ? (e.querySelector(".cd-uav") ? "yours" : "bare") : e.matches(".tl") ? "line" : e.matches(".cd-ai") ? "says" : "")).filter(Boolean), c.A), ["yours", "yours", "logo", "says", "logo", "says", "line", "logo", "says", "line", "logo", "says", "yours", "line", "logo", "says"]); await isLevel(c, 8, "each");
  const gaps = await c.p.evaluate((A) => { const l = [...document.querySelectorAll(A + ".cd-thread > :is(.cd-ai, .tl)")].slice(0, 6).map((e) => e.getBoundingClientRect()); return l.slice(1).map((r, i) => Math.round(r.top - l[i].bottom)); }, c.A); assert.equal(new Set(gaps).size, 1, "the same between all: " + gaps); await c.end();
});
for (const who of WHO) for (const [where, site] of WAYS) test("LG9 " + who + ", " + where + ": the card that asks is a message: a logo level with its question, after words and first in an answer; none at the quiet line once it is answered", skip, async () => {
  for (const [name, says, e] of who === "coder" ? CODER.filter((x) => /^(?:command|connector)$/.test(x[0])) : MATE.filter((x) => /^(?:connector|edit)$/.test(x[0]))) for (const first of [false, true]) {
    const k = chatOf(who, says, structuredClone(e)), c = await open(who, first ? [k.events[0], k.events[2]] : k.events, { ...k.o, site }), r = await isLevel(c, first ? 2 : 3, name); assert.equal(r.at(-1).first, "gf-askc"); assert.equal(r.at(-1).block, false, "by its question, not its top"); await c.end();
  }
  if (who === "mate") { const [, , e] = MATE[0], c = await open(who, [u("Go"), a("I will add it."), structuredClone(e), u("Denied: " + e.step, { card: true }), end("Left it.")], { site }); assert.equal(await c.p.locator(c.A + ".cd-rejline").count(), 1); await isLevel(c, 3, "answered: yours, and one at each of its two messages"); await c.end(); }
});

// (Owner: what stands outside the bubbles starts where the words inside them do.)
for (const who of WHO) for (const [where, site] of WAYS) test("LG12 " + who + ", " + where + ": every line and question with no bubble of its own starts where the words in the bubbles do, and stays inside the chat", skip, async () => {
  const E = (pid) => ({ type: "elicit", pid, connector: "Supabase", tool: "Supabase: Apply migration", logo: "supabase.svg", mode: "form", message: "This may remove data.\nApply it?", requestedSchema: { type: "object", properties: {} }, order: [], expires: Date.now() + 9e5, ...(who === "mate" ? { mate: true } : {}) });
  const X = (e) => ({ ...e, at: (at += 1000) }), Q = [{ header: "Color", text: "Which color?", options: [{ label: "Black" }, { label: "Blue" }] }];
  const c = await open(who, [u("Go"), a("Words first"), X({ type: "stopped" }), u("Again"), a("On it"), X({ type: "note", text: "“Wait” finished", job: "job1", end: { ok: true, label: "" } }), X({ type: "note", text: "Back as planned" }), X({ type: "notify", text: "It is done" }), X({ type: "error", text: "The connection was lost." }), X({ type: "github", text: "Pull request #4 was merged" }), X({ type: "goal", state: "met", condition: "All tests pass" }),
    a("Next"), ...cmd("a"), a("Asks"), X(E("e1")), X({ type: "permanswer", pid: "e1", choice: "decline" }), a("Not that"), X({ type: "permission", pid: "p1", tool: "connector", id: "c1", what: "Use Supabase: List tables", logo: "supabase.svg", lines: ["Supabase: List tables"] }), X({ type: "permanswer", pid: "p1", choice: "no" }),
    a("Which"), X({ type: "question", pid: "q1", questions: Q }), X({ type: "permanswer", pid: "q1", choice: "answers", picks: [{ options: [0] }] }), a("One more"), X({ type: "question", pid: "q2", questions: Q }), a("Live"), X(E("e2"))], { site, running: true, project: { parked: { pid: "e2" } } });
  const r = await c.p.evaluate((A) => {
    const vis = (e) => e.checkVisibility() && e.getBoundingClientRect().width > 1, t = document.querySelector(A + ".cd-thread"), end = t.getBoundingClientRect().right;
    const first = (e) => { let x = 1e9; const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const n = w.currentNode; if (!n.data.trim() || !vis(n.parentElement) || getComputedStyle(n.parentElement).position === "absolute") continue; const g = document.createRange(); g.selectNodeContents(n); for (const q of g.getClientRects()) if (q.width > 1) x = Math.min(x, q.left); } for (const i of e.querySelectorAll("svg, img, .cd-perm-logo, .cx-badge, .cd-ask-h")) if (vis(i)) x = Math.min(x, i.getBoundingClientRect().left); return x; };
    const words = first(t.querySelector(":scope > .cd-ai")), out = [];
    for (const e of t.querySelectorAll(":scope > *")) if (vis(e) && !e.matches(".cd-ai, .cd-user, .cd-aav, .gls-time, .cd-meta, .is-you")) out.push([(e.className || e.tagName).toString().trim(), Math.round((first(e) - words) * 10) / 10, Math.ceil(e.getBoundingClientRect().right - end)]);
    return { out, over: document.documentElement.scrollWidth - innerWidth };
  }, c.A);
  // (One look for Coder and a Mate: the app's name and its logo, and Coder's own question in the gray of its words.)
  const same = await c.p.evaluate((A) => { const q = document.querySelector(A + ".cd-thread > .cd-ask"), e = document.querySelector(A + ".cd-thread > .cd-elicit.is-live"), k = getComputedStyle(q), w = document.querySelector(A + ".cd-thread > .cd-ai"); return { head: e.querySelector(".gf-askc-h").innerText.trim(), logo: (e.querySelector(".gf-askc-h img") || {}).src, gray: k.backgroundColor === getComputedStyle(w.querySelector(".cl-say") || w).backgroundColor, box: [k.padding, k.borderTopLeftRadius, k.borderTopWidth, k.fontSize].join(" "), width: getComputedStyle(e).maxWidth, card: [getComputedStyle(e).backgroundColor === k.backgroundColor, getComputedStyle(e).borderTopLeftRadius, getComputedStyle(e.querySelector('.gf-askc-yes')).borderTopLeftRadius, e.querySelector('.gf-askc-yes').innerText].join(' '), under: !!(e.nextElementSibling && e.nextElementSibling.matches('.cd-thinkline, .gls-dots, .cd-ask-wait')) }; }, c.A);
  assert.match(same.logo || "", /supabase\.svg/); assert.deepEqual({ ...same, logo: 1 }, { head: "Supabase asks", logo: 1, gray: true, box: "14px 22px 0px 15px", width: "430px", card: "true 22px 19px Allow", under: false });
  const has = (k) => r.out.some((x) => x[0].split(" ").includes(k)); for (const k of ["cd-note", "cd-localnote", "cd-err", "cd-gh", "cd-goalline", "tl", "cd-elicit", "cd-qlines", "cd-ask", "cd-ask-wait"]) assert.ok(has(k), k + " is there: " + JSON.stringify(r.out));
  assert.deepEqual(r.out.filter((x) => x[0].includes("cd-qlines") ? x[1] < 0 || x[1] > 12 : Math.abs(x[1]) > (who === "mate" && x[0].startsWith("cd-ask is-live") ? 5 : 1.5)), [], "where the words start (a Mate's question has a bubble of its own)"); assert.deepEqual(r.out.filter((x) => x[2] > 0), [], "nothing past the chat's right edge"); assert.ok(r.over <= 0); await c.end();
});
