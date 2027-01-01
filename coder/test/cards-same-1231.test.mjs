// CARDS THAT LOOKED DIFFERENT IN CODER AND WITH A MATE (2026-12-31, evening; the numbers are those of the page with every card): the same rows, places, sizes,
// fonts and colours in both, on a computer, a phone and in the dark, and every button still does what it did. On the real page with made-up answers; no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, skip as noPw } from "./phone-site.mjs";
import { openChat, T } from "./fixtures/phone-chat.mjs";
import { level } from "./fixtures/logo-level.mjs";

const skip = { ...noPw, timeout: 180000 }; let B = null; const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const PC = { width: 1280, height: 860, touch: false, ua: undefined }, WHO = ["coder", "mate"];
const WAYS = [["a computer", { site: PC }], ["a phone", {}], ["a phone, dark", { site: { dark: true } }], ["a computer, dark", { site: { ...PC, dark: true } }]];
let at = T - 9e5; const X = (e) => ({ at: (at += 1000), ...e }), u = (text) => X({ type: "user", text }), a = (text) => X({ type: "text", text }), end = (text) => X({ type: "done", text });
const open = async (who, ev, o = {}) => openChat(await browser(), who, ev, o);
/** The same chat in Coder and with a Mate; `read` runs on the page in both, with the selector of the chat's app. */
async function both(ev, o, read, arg) { const out = {}; for (const who of WHO) { const c = await open(who, ev(who), o); out[who] = await c.p.evaluate(read, [c.A, arg]); await c.end(); } return out; }
/** A card's own rows, against the left and the top of the words' bubble over it and of itself: [name, says, left, top, width, height, font, colour, ground, corners, inside]. */
const rowsOf = ([A, [card, parts]]) => {
  const k = [...document.querySelectorAll(A + card)].at(-1), o = k.getBoundingClientRect(), say = [...document.querySelectorAll(A + ".cd-thread > .cd-ai")].at(-1), b = (say.querySelector(".cl-say") || say).getBoundingClientRect();
  return { left: Math.round(o.left - b.left), rows: [k, ...k.querySelectorAll(parts)].filter((e) => e.getClientRects().length).map((e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return [e === k ? "card" : e.tagName + "." + [...e.classList].filter((c) => !/^cd-card-/.test(c)).sort().join("."), e === k ? "" : e.innerText.trim(), Math.round(r.left - o.left), Math.round(r.top - o.top), Math.round(r.width), Math.round(r.height), s.font, s.color, s.backgroundColor, s.borderRadius, s.borderTopWidth, s.padding, s.textDecorationLine]; }),
    fits: o.right <= innerWidth && k.scrollWidth <= k.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth };
};

for (const [where, o] of WAYS) test("CS70 what went wrong: with a Mate its face stands beside the red line, as Coder's logo does: " + where, skip, async () => {
  const ev = (who) => [u("Hi"), end("Hello"), u("What time is it?"), X({ type: "error", text: (who === "mate" ? "Mate" : "Coder") + "’s server could not be reached. Try again." }), u("And now?"), a("I will look."), X({ type: "error", text: "The connection was lost." })];
  const got = {}; for (const who of WHO) {
    const c = await open(who, ev(who), o), r = await level(c.p, c.A), its = r.filter((x) => x.who === "it"); assert.deepEqual(its.map((x) => x.first.replace("cl-say", "words").replace(/^(?:cd-ai|P)$/, "words")), ["words", "cd-err", "words"], who + ": beside the line that starts an answer; one after its words has theirs"); assert.deepEqual(r.filter((x) => Math.abs(x.off) > 1), [], who + ": level");
    got[who] = await c.p.evaluate((A) => {
      const first = (e) => { const w = document.createTreeWalker(e, 4); let n; while ((n = w.nextNode()) && !n.data.trim()); const g = document.createRange(); g.selectNodeContents(n); return g.getBoundingClientRect().left; };
      const all = [...document.querySelectorAll(A + ".cd-thread > .cd-err")], face = (e) => { const l = e.previousElementSibling; return l && l.matches(".cd-aav") ? (l.querySelector(".gls-g, svg") || l).getBoundingClientRect() : null; }, say = document.querySelector(A + ".cd-thread > .cd-ai"), s = getComputedStyle(all[0]), f = face(all[0]), g = face(say);
      return { words: all.map((e) => Math.round(first(e) - first(say.querySelector(".cl-say") || say))), look: [s.font, s.color, s.padding], place: [Math.round(f.left - g.left), f.width === g.width], name: [...document.querySelectorAll(A + ".gls-nm:not(.is-you)")].map((e) => e.innerText) };
    }, c.A); await c.end();
  }
  assert.deepEqual(got.mate.words, [0, 0]); assert.deepEqual([got.mate.words, got.mate.look, got.mate.place], [got.coder.words, got.coder.look, got.coder.place]); assert.deepEqual(got.mate.place, [0, true], "where the face beside a bubble stands");
  assert.deepEqual(got.mate.name, /phone/.test(where) ? ["Travel", "Travel", "Travel"] : [], "on a phone its name is over each answer, one that is only this line too");
});

for (const [where, o] of WAYS) test("CS64 the list of tasks is one gray card in both: its title and how many are done in plain words, the same marks and the same line through what is done: " + where, skip, async () => {
  const LONG = "Take the discount off once, also when somebody changes the number of mugs in the cart after they typed the code", items = [{ text: "Read the cart code", status: "done" }, { text: LONG, status: "in_progress" }, { text: "Add a test", status: "pending" }];
  const r = await both(() => [u("Fix it"), a("On it."), X({ type: "todo", items })], { ...o, running: true }, ([A]) => {
    const k = document.querySelector(A + ".cd-thread > .cd-todo"), c = k.getBoundingClientRect(), left = (e) => Math.round(e.getBoundingClientRect().left), say = document.querySelector(A + ".cd-thread > .cd-ai"), bub = say.querySelector(".cl-say") || say, S = (e) => getComputedStyle(e);
    const css = (e) => { const s = S(e), q = e.getBoundingClientRect(); return [e.tagName === "BUTTON" ? "DIV" : e.tagName, e.className, e.children.length ? "" : e.innerText, Math.round(q.left - c.left), Math.round(q.top - c.top), Math.round(q.width), Math.round(q.height), s.font, s.color, s.backgroundColor, s.textDecorationLine, s.textTransform, s.borderRadius]; };
    return { rows: [...k.querySelectorAll(".cd-todo-head, .cd-todo-head *, .cd-todo-i, .cd-todo-i *")].map(css), card: [S(k).backgroundColor, S(k).borderRadius, S(k).padding, S(k).borderTopWidth, S(k).boxShadow, Math.round(c.width), Math.round(c.height)], at: left(k) - left(bub), gray: S(k).backgroundColor === S(bub).backgroundColor, head: k.querySelector(".cd-todo-head").innerText, bold: S(k.querySelector(".cd-todo-head b")).font, fits: k.scrollWidth <= k.clientWidth && c.right <= innerWidth, face: k.previousElementSibling.matches(".cd-aav") };
  });
  assert.deepEqual(r.mate, r.coder); assert.deepEqual([r.mate.head, r.mate.at, r.mate.gray, r.mate.fits, r.mate.face], ["Tasks 1 of 3 done", 0, true, true, true]); assert.deepEqual(r.mate.card.slice(1, 5), ["22px", "14px 14px 16px", "0px", "none"]); assert.match(r.mate.bold, /^650 15\.5px/);
  assert.equal(r.mate.rows.find((x) => x[1] === "cd-todo-i is-done")[10], "line-through");
});
for (const [where, o] of WAYS.slice(0, 2)) test("CS64 its title still folds Coder's list and opens it, and it keeps the gray card; a Mate's does not fold: " + where, skip, async () => {
  const ev = () => [u("Fix it"), X({ type: "todo", items: [{ text: "One", status: "done" }, { text: "Two", status: "pending" }] })], c = await open("coder", ev(), { ...o, running: true }), n = () => c.p.locator(c.A + ".cd-todo-i").count();
  assert.equal(await n(), 2); const wide = await c.box(".cd-todo"); await c.p.click(c.A + ".cd-todo-head"); await c.p.waitForSelector(c.A + ".cd-todo.is-shut"); assert.equal(await n(), 0); const shut = await c.box(".cd-todo"); assert.deepEqual([shut.x, shut.h], [wide.x, 52]); assert.equal(await c.p.getAttribute(c.A + ".cd-todo-head", "aria-expanded"), "false");
  await c.p.click(c.A + ".cd-todo-head"); await c.p.waitForSelector(c.A + ".cd-todo:not(.is-shut)"); assert.equal(await n(), 2); await c.end();
  const m = await open("mate", ev(), { ...o, running: true }); assert.equal(await m.p.locator(m.A + ".cd-todo button").count(), 0); await m.end();
});

const FILES = () => [u("Make the files"), a("Here they are."), X({ type: "file", id: "f1", name: "Packing list for the week in Miami, both of us.png", size: 48128, caption: "Swim things first" }), X({ type: "file", id: "f2", name: "Costs.csv", size: 812 })];
for (const [where, o] of [...WAYS, ["a small phone", { site: { width: 320 } }]]) test("CS47 a file is one gray card in both, with a card that asks its look: its whole name, round buttons side by side, the logo or the face beside it: " + where, skip, async () => {
  const read = ([A]) => [...document.querySelectorAll(A + ".cd-thread > .cd-filecard")].map((k) => {
    const c = k.getBoundingClientRect(), S = (e) => getComputedStyle(e), say = document.querySelector(A + ".cd-thread > .cd-ai"), bub = say.querySelector(".cl-say") || say, q = k.querySelector(".gf-askc-q"), face = k.previousElementSibling;
    const css = (e) => { const s = S(e), r = e.getBoundingClientRect(); return [e.className, e.children.length ? "" : e.textContent, Math.round(r.left - c.left), Math.round(r.top - c.top), Math.round(r.width), Math.round(r.height), s.font, s.color, s.backgroundColor, s.borderRadius, s.borderTopWidth]; };
    return { rows: [k, ...k.querySelectorAll("div, b, p, span, button")].map(css), at: Math.round(c.left - bub.getBoundingClientRect().left), gray: S(k).backgroundColor === S(bub).backgroundColor, name: q.textContent, cut: q.scrollWidth > q.clientWidth || S(q).textOverflow === "ellipsis" || S(q).whiteSpace === "nowrap", keys: [...k.querySelectorAll("button")].map((b) => [b.innerText, b.dataset.fileView || b.dataset.fileGet, S(b).borderRadius]), fits: c.right <= innerWidth && k.scrollWidth <= k.clientWidth, face: face.matches(".cd-aav") };
  });
  const r = await both(FILES, o, read); assert.deepEqual(r.mate, r.coder); assert.equal(r.mate.length, 2);
  for (const k of r.mate) assert.deepEqual([k.at, k.gray, k.cut, k.fits, k.face], [0, true, false, true, true], k.name);
  assert.deepEqual(r.mate.map((k) => [k.name, k.keys]), [["Packing list for the week in Miami, both of us.png", [["Preview", "f1", "19px"], ["Download", "f1", "19px"]]], ["Costs.csv", [["Download", "f2", "19px"]]]]);
  for (const who of WHO) { const c = await open(who, FILES(), o); assert.deepEqual((await level(c.p, c.A)).filter((x) => Math.abs(x.off) > 1), [], who + ": the logo is level with the name"); await c.end(); }
});
for (const [where, o] of WAYS.slice(0, 2)) test("CS47 Preview still opens a picture and Download still saves the file, in both: " + where, skip, async () => {
  const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  for (const who of WHO) {
    const c = await open(who, FILES(), o), asked = []; await c.p.route(/\/projects\/[^/]+\/(?:files|file-view|view)\b/, (r) => { const at = r.request().url(); asked.push(at); return /\/view$/.test(at) ? r.fulfill({ json: { url: "data:image/png;base64," + PNG.toString("base64"), type: "image/png" } }) : r.fulfill({ contentType: "image/png", body: PNG }); }); // (a Mate's file has a signed address of its own)
    const [dl] = await Promise.all([c.p.waitForEvent("download"), c.p.click(c.A + '[data-file-get="f2"]')]); assert.equal(dl.suggestedFilename(), "Costs.csv", who);
    const n = asked.length; await c.p.click(c.A + '.cd-filecard [data-file-view="f1"]'); await c.p.waitForTimeout(500); assert.ok(asked.slice(n).some((x) => /f1/.test(x)), who + ": the picture is asked for"); await c.p.waitForSelector("#phPhoto img"); await c.ctx.close();
  }
});

const GID = "guide-0123456789abcdef", GUIDE = (o) => X({ type: "guide_shared", id: "g1", url: "https://gofarther.dev/?share=" + GID, name: "ONBOARDING.md", project: "my-shop", ...o });
for (const [where, o] of [...WAYS, ["a small phone", { site: { width: 320 } }]]) test("CS61 the shared guide is a card that asks' own (only Coder has one): its words over the whole width, the link in the darker box, two round buttons under it: " + where, skip, async () => {
  const at = async (e, x) => { const c = await open("coder", [u("Share it"), a("Here."), e], { ...o, ...x }), r = await c.p.evaluate((A) => {
    const k = [...document.querySelectorAll(A + ".gf-askc")].at(-1), c = k.getBoundingClientRect(), S = (x) => getComputedStyle(x), one = (q) => { const x = k.querySelector(q), b = x.getBoundingClientRect(), s = S(x); return [Math.round(b.left - c.left), Math.round(b.width), s.font, s.color, s.backgroundColor, s.borderRadius, s.padding]; }, btn = (q) => { const x = one(q); return [x[0], x[1], Math.round(k.querySelector(q).getBoundingClientRect().height), ...x.slice(2)]; };
    return { card: [Math.round(c.left), Math.round(c.width), S(k).backgroundColor, S(k).borderRadius, S(k).padding, S(k).borderTopWidth], q: one(".gf-askc-q"), l: one(".gf-askc-l"), in: one(".gf-askc-in"), no: btn(".gf-askc-no"), yes: btn(".gf-askc-yes"), says: k.innerText.replace(/\n+/g, "\n"), fits: c.right <= innerWidth && k.scrollWidth <= k.clientWidth, face: k.previousElementSibling.matches(".cd-aav"), row: new Set([...k.querySelectorAll(".gf-askc-b > button")].map((x) => Math.round(x.getBoundingClientRect().top))).size };
  }, c.A); assert.deepEqual((await level(c.p, c.A)).filter((x) => Math.abs(x.off) > 1), []); await c.end(); return r; };
  const g = await at(GUIDE()), ask = await at({ type: "permission", at: T, pid: "p1", tool: "browser_risk", risk: "download", what: 'Download "prices.csv" from shop.example.com (2 KB)', why: "A high-risk step: Coder's browser asks before it, even on an allowed site." }, { project: { parked: { pid: "p1" } } });
  if (/small/.test(where)) for (const x of [g, ask]) for (const k of ["no", "yes"]) x[k] = x[k].slice(2); /* (as wide as their words need there) */ for (const k of ["card", "q", "l", "in", "no", "yes"]) assert.deepEqual(g[k], ask[k], k); assert.deepEqual([g.fits, g.face, g.row], [true, true, 1]);
  assert.equal(g.says, "Onboarding guide shared\nONBOARDING.md · my-shop\nAnyone signed in to Coder can open this link.\nhttps://gofarther.dev/?share=" + GID + "\nStop sharing\nCopy link");
});
test("CS61 its link, Copy link and Stop sharing do what they did; what it says when a key was hidden, when it was shared again, when stopping fails and when it is gone", skip, async () => {
  let del = 500; const c = await open("coder", [u("Share it"), GUIDE({ keysHidden: true, updated: true })], { site: PC, api: (k) => (k === "DELETE /api/coder/shared/" + GID ? (del === 200 ? { ok: true } : [del, { error: "Try later." }]) : k === "GET /api/coder/shared/" + GID ? { ok: true } : undefined) }), K = c.A + ".cpx-guide", says = () => c.p.locator(K).innerText();
  assert.match(await says(), /^Onboarding guide updated\n[^]*It is the same link as before\.[^]*A key in the guide was hidden in the shared copy\./); assert.deepEqual(await c.p.$eval(K + " a", (l) => [l.href, l.target, l.rel, l.closest(".gf-askc-in") !== null, getComputedStyle(l).color === getComputedStyle(l.closest(".gf-askc-in")).color]), ["https://gofarther.dev/?share=" + GID, "_blank", "noopener noreferrer", true, true]);
  await c.ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {}); await c.p.click(K + ' [data-cpx="copy"]'); await c.p.waitForFunction((q) => /Cop(ied|y failed)/.test(document.querySelector(q).innerText), K);
  await c.p.click(K + ' [data-cpx="guide-stop"]'); await c.p.click(".cd-sure-no"); assert.equal(c.st.sent.some(([k]) => /^DELETE /.test(k)), false, "Cancel keeps it");
  await c.p.click(K + ' [data-cpx="guide-stop"]'); await c.p.click(".cd-sure-yes"); await c.p.waitForFunction((q) => /The guide is still shared/.test(document.querySelector(q).innerText), K); assert.equal(await c.p.locator(K + " button").count(), 2);
  del = 200; await c.p.click(K + ' [data-cpx="guide-stop"]'); await c.p.click(".cd-sure-yes"); await c.p.waitForFunction((q) => /no longer shared/.test(document.querySelector(q).innerText), K);
  assert.equal((await says()).replace(/\n+/g, "\n"), "Onboarding guide no longer shared\nONBOARDING.md · my-shop\nIts link opens nothing now."); assert.equal(await c.p.locator(K + " :is(button, a)").count(), 0); await c.ctx.close();
});

/** The window over the page: every part of it, against its own corner, and where it is. */
const WIN = { coder: [".cd-sure-ask", ".cd-sure-box", ".cd-sure-title", ".cd-sure-text", ".cd-sure-no", ".cd-sure-yes"], mate: [".gls-veil:last-of-type", ".gls-dlg", ".gls-dh > b", ".gls-p", "[data-no]", "[type=submit]"], page: [".mks-veil.is-ask", ".mks-box", "h2", "p", "[data-no]", "[data-yes]"] };
const win = (p, k) => p.evaluate(([veil, ...parts]) => {
  const v = [...document.querySelectorAll(veil)].at(-1), box = v.querySelector(parts[0]), o = box.getBoundingClientRect(), S = (e) => getComputedStyle(e);
  return { veil: S(v).backgroundColor, buttons: [...box.querySelectorAll("button")].map((b) => b.innerText.trim()), fits: o.left >= 0 && o.right <= innerWidth && box.scrollWidth <= box.clientWidth, rows: [box, ...parts.slice(1).map((q) => box.querySelector(q))].map((e, i) => { const r = e.getBoundingClientRect(), s = S(e); return [["box", "title", "text", "no", "yes"][i], i ? Math.round(r.left - o.left) : Math.round(r.left), i ? Math.round(r.top - o.top) : Math.round(r.top), Math.round(r.width), Math.round(r.height), s.fontSize, s.fontWeight, s.fontFamily, s.lineHeight, s.color, s.backgroundColor, s.borderRadius, s.letterSpacing, i ? "" : s.boxShadow]; }) };
}, WIN[k]);
const delChat = async (c) => { // (as a person does it: the chat's own menu, at its title or, on a phone, the three dots; then Delete)
  await c.p.evaluate(() => { const m = document.querySelector("#cdPhMore"); (m && m.getClientRects().length ? m : document.querySelector("#gfApp #cdTitle, #gfApp .cd-title-btn, #gfApp #cdTitleBtn, #gfApp .cd-head [aria-haspopup=menu]")).click(); }); await c.p.waitForTimeout(450);
  await c.p.evaluate(() => [...document.querySelectorAll("button")].filter((e) => e.innerText.trim() === "Delete" && e.getClientRects().length).pop().click()); await c.p.waitForSelector(".cd-sure-ask"); await c.p.waitForTimeout(400);
};
for (const [where, o] of [...WAYS, ["a small phone", { site: { width: 320 } }]]) test("CS74 are you sure: one window for Coder, the Mates and the Plugins page, with round buttons and no X: " + where, skip, async () => {
  const c = await open("coder", [u("Hi"), end("Hello")], o); await delChat(c); const coder = await win(c.p, "coder"), [title, text, yes] = await c.p.evaluate(() => [".cd-sure-title", ".cd-sure-text", ".cd-sure-yes"].map((q) => document.querySelector(".cd-sure-ask " + q).textContent)); await c.p.click(".cd-sure-no"); await c.p.mouse.move(2, 2); assert.equal(await c.p.locator(".cd-sure-ask").count(), 0);
  const say = async (words) => { const got = {}; for (const [k, run] of [["mate", (w) => { window.gfDialog.ask(...w); }], ["page", (w) => { window.MateSkills.ui.ask(w[0], w[1], w[2], "", true); }]]) { await c.p.evaluate(run, words); await c.p.waitForTimeout(400); got[k] = await win(c.p, k); await c.p.keyboard.press("Escape"); await c.p.waitForFunction((q) => !document.querySelector(q), WIN[k][0]); } return got; };
  const got = await say([title, text, yes]); assert.deepEqual(got.mate, coder, "a Mate's"); assert.deepEqual(got.page, coder, "the Plugins page's"); assert.deepEqual([coder.buttons, coder.fits], [["Cancel", yes], true]); assert.equal(coder.rows[3][11], "19px");
  const long = await say(["Delete “" + "Averylongnamewithoutanyspaceinit".repeat(3) + "”?", "Nobody can bring it back. ".repeat(60), "Delete everything of it"]); assert.deepEqual(long.mate, long.page); assert.equal(long.mate.fits, true, "a long name and a long text stay inside"); await c.end();
});
test("CS74 every answer still works: Cancel, Escape, a press outside and Enter in Coder; Cancel, Escape, a press outside and the red button with a Mate", skip, async () => {
  const gone = (c) => c.st.sent.filter(([k, b]) => /^DELETE |archive|remove/.test(k + JSON.stringify(b || ""))).length, c = await open("coder", [u("Hi"), end("Hello")], { site: PC, api: (k) => (/^DELETE /.test(k) ? { ok: true } : undefined) });
  for (const no of [() => c.p.click(".cd-sure-no"), () => c.p.keyboard.press("Escape"), () => c.p.mouse.click(20, 20)]) { await delChat(c); await no(); await c.p.waitForFunction(() => !document.querySelector(".cd-sure-ask")); assert.equal(gone(c), 0); }
  await delChat(c); assert.equal(await c.p.evaluate(() => document.activeElement.className), "cd-sure-yes"); await c.p.keyboard.press("Enter"); await c.p.waitForFunction(() => !document.querySelector(".cd-sure-ask")); await c.p.waitForTimeout(500); assert.ok(gone(c) > 0, "the chat is deleted"); await c.ctx.close();
  const m = await open("mate", [u("Hi"), end("Hello")], { site: PC }), ask = () => m.p.evaluate(() => { window.said = "?"; window.gfDialog.ask("Delete Travel?", "Its messages go away for good.", "Delete").then((x) => { window.said = x; }); }), said = async (v) => { await m.p.waitForFunction(() => window.said !== "?"); assert.equal(await m.p.evaluate(() => window.said), v); assert.equal(await m.p.locator(".gls-veil").count(), 0); };
  for (const [act, v] of [[() => m.p.click(".gls-dlg [data-no]"), false], [() => m.p.keyboard.press("Escape"), false], [() => m.p.mouse.click(20, 20), false], [() => m.p.click(".gls-dlg [type=submit]"), true]]) { await ask(); assert.equal(await m.p.evaluate(() => document.activeElement.hasAttribute("data-no")), true); await act(); await said(v); }
  await m.end();
});

for (const [where, o] of WAYS) test("CS108 while it works both say “Thinking… 12s”: the same words, clock, font, colours and place under what it said, with your waiting message under it: " + where, skip, async () => {
  const at = Date.now() - 12e3, ev = () => [{ type: "user", text: "Find me a desk lamp under $60", at, turn: 2 }, { type: "text", text: "I’m looking in three shops.", at: at + 500, turn: 2 }], got = {};
  for (const who of WHO) {
    const c = await open(who, ev(), { ...o, running: true, queue: [{ qid: "q1", text: "And look for a white one too", at }] });
    got[who] = await c.p.evaluate((A) => {
      const l = [...document.querySelectorAll(A + ".cd-thinkline")], e = l[0], say = [...document.querySelectorAll(A + ".cd-thread > .cd-ai")].at(-1), b = (say.querySelector(".cl-say") || say).getBoundingClientRect(), r = e.getBoundingClientRect(), S = (x) => getComputedStyle(x), q = document.querySelector(A + ".cd-queued, " + A + "[data-q-take]");
      return { n: l.length, says: e.innerText.replace(/\s+/g, " ").trim().replace(/\d+/, (n) => (n >= 12 && n < 60 ? "12" : n)), left: Math.round(r.left - b.left), under: r.top >= b.bottom, role: e.getAttribute("role"), dots: document.querySelectorAll(A + ".mg-dotsb").length, waits: !q || q.getBoundingClientRect().top >= r.bottom - 1,
        look: [...[e, ...e.children]].map((x) => [x.className, S(x).font, S(x).color, S(x).backgroundImage, S(x).animationName, S(x).backgroundColor, S(x).padding, Math.round(x.getBoundingClientRect().height)]) };
    }, c.A);
    const was = await c.p.innerText(c.A + ".cd-thinkline .cd-boot-s"); await c.p.waitForFunction(([s, w]) => document.querySelector(s).innerText !== w, [c.A + ".cd-thinkline .cd-boot-s", was], { timeout: 8000 }); await c.end();
  }
  assert.deepEqual(got.mate, got.coder); assert.deepEqual([got.mate.n, got.mate.says, got.mate.left, got.mate.under, got.mate.role, got.mate.dots, got.mate.waits], [1, "Thinking… 12s", 14, true, "status", 0, true]);
});
for (const [where, o] of WAYS.slice(0, 2)) test("CS108 before its first words the logo or the face stands beside it, level; under a Mate’s finished steps it stands too: " + where, skip, async () => {
  const at = Date.now() - 5e3, user = { type: "user", text: "Find me a desk lamp", at, turn: 1 }, out = {};
  for (const who of WHO) { const c = await open(who, [user], { ...o, running: true }), r = (await level(c.p, c.A)).filter((x) => x.who === "it"); assert.equal(await c.p.locator(c.A + ".cd-thinkline").count(), 1, who); out[who] = [r.length, r.every((x) => Math.abs(x.off) <= 1)]; await c.end(); }
  assert.deepEqual(out.mate, out.coder); assert.deepEqual(out.mate, [1, true]);
  for (const who of WHO) { const c = await open(who, [user], { ...o, running: true, drafting: { turn: 1, text: "I’m looking in three shops now, one moment" } }); await c.p.waitForFunction((A) => document.querySelector(A).innerText.includes("three shops"), c.A + ".cd-thread"); assert.equal(await c.p.locator(c.A + ".cd-thinkline").count(), 0, who + ": not while its words come in"); await c.end(); }
  const m = await open("mate", [user, { type: "bash", id: "s1", tool: "web_search", command: "desk lamp", at: at + 1000, turn: 1 }, { type: "result", id: "s1", code: 0, output: "Three shops", at: at + 2000 }], { ...o, running: true });
  assert.deepEqual(await m.p.evaluate((A) => { const l = document.querySelector(A + ".tl"), t = document.querySelector(A + ".cd-thinkline"); return [!!l, !!t && t.getBoundingClientRect().top >= l.getBoundingClientRect().bottom - 1]; }, m.A), [true, true]); await m.end();
});
