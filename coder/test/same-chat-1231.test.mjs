// CODER'S CHAT AND A MATE'S LOOK THE SAME (2026-12-31): what was decided for both is measured in both, on a phone and on a computer, light and dark, with
// the same events. On the real page with made-up answers; no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, skip as noPw } from "./phone-site.mjs";
import { openChat, T } from "./fixtures/phone-chat.mjs";
import { DESK, queueChat } from "./fixtures/queue-server.mjs";

const skip = { ...noPw, timeout: 120000 }; let B = null; const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const PC = { width: 1440, height: 900, touch: false, ua: undefined }, WHO = ["coder", "mate"];
let at = T - 9e5; const u = (text, x) => ({ type: "user", text, at: (at += 1000), ...x }), a = (text) => ({ type: "text", text, at: (at += 1000) }), end = (text) => ({ type: "done", text, at: (at += 1000) });
/** The same chat in Coder and with a Mate: `read` is run on the page in both, with the selector of the chat's app. */
async function both(ev, o, read) {
  const out = {}; for (const who of WHO) { const c = await openChat(await browser(), who, ev(who), typeof o === "function" ? o(who) : o); out[who] = await c.p.evaluate(read, c.A); await c.end(); }
  return out;
}
const WAYS = [["a phone", {}], ["a computer", { site: PC }], ["a computer, dark", { site: { ...PC, dark: true } }]];

for (const [where, o] of WAYS) test("SC1 a message that waits is gray and dashed, not black, with both: " + where, skip, async () => {
  const r = await both(() => [u("Go"), a("I am on it")], { ...o, running: true, queue: [{ qid: "q1", text: "And a footer", at: T }] }, (A) => {
    const look = (q) => { const e = document.querySelector(A + q), s = getComputedStyle(e); return { ground: s.backgroundColor, words: s.color, line: s.borderTopStyle, h: Math.round(e.getBoundingClientRect().height * 10) / 10, w: Math.round(e.getBoundingClientRect().width) }; };
    return { waits: look(".cd-queued > .cd-bubble"), sent: look(".cd-user:not(.cd-queued) > .cd-bubble"), its: getComputedStyle(document.querySelector(A + ".cd-thread > .cd-ai .cl-say") || document.querySelector(A + ".cd-thread > .cd-ai")).backgroundColor };
  });
  assert.deepEqual(r.mate.waits, r.coder.waits); assert.equal(r.mate.waits.line, "dashed");
  assert.equal(r.mate.waits.ground, r.mate.its, "as gray as its own words"); assert.notEqual(r.mate.waits.ground, r.mate.sent.ground); assert.equal(r.mate.waits.h, r.mate.sent.h, "no taller than one it has read");
});

for (const [where, o] of WAYS) test("SC2 `code` in the words has a ground you can see, and a quote is dark enough, with both: " + where, skip, async () => {
  const r = await both(() => [u("Go"), end("See `cart.js`.\n\n> a quote")], o, (A) => {
    const s = (q) => getComputedStyle(document.querySelector(A + ".cd-thread > .cd-ai " + q)); return { ground: s("code").backgroundColor, words: s("code").color, quote: s("blockquote").color };
  });
  assert.deepEqual(r.mate, r.coder); assert.match(r.mate.ground, /^rgba\(.*0?\.\d+\)$/, "a shade over the bubble's gray, whatever that is");
});

for (const [where, o] of WAYS) test("SC3 a question with several answers has round markers, never tick boxes, with both: " + where, skip, async () => {
  // (Coder's waits inside its turn, with an id; a Mate's ends the turn and has none.)
  const q = (who) => ({ type: "question", at: T, ...(who === "coder" ? { pid: "p1" } : {}), questions: [{ header: "Color", text: "Which colors?", multi: true, options: [{ label: "Black" }, { label: "Blue" }] }] });
  const r = await both((who) => [u("Go"), q(who)], (who) => ({ ...o, project: who === "coder" ? { parked: { pid: "p1" } } : {} }), (A) => {
    const look = (e) => { const s = getComputedStyle(e); return [s.appearance, s.borderTopLeftRadius, s.borderTopColor, s.backgroundColor, s.boxShadow, s.width]; };
    const l = [...document.querySelectorAll(A + ".cd-ask-row > input")], first = look(l[0]); l[0].click(); return { kind: l.map((e) => e.type), first, picked: look(document.querySelector(A + ".cd-ask-row > input")), on: document.querySelector(A + ".cd-ask-row > input").checked };
  });
  assert.deepEqual(r.mate, r.coder); assert.deepEqual([...new Set(r.mate.kind)], ["checkbox"]); assert.equal(r.mate.first[1], "50%"); assert.equal(r.mate.on, true); assert.notDeepEqual(r.mate.picked, r.mate.first);
});

for (const [where, o] of WAYS) test("SC4 Stop is the round button Send is, with no ring of its own, with both: " + where, skip, async () => {
  const r = await both(() => [u("Go"), a("I am on it")], { ...o, running: true }, (A) => { const e = document.querySelector(A + "#cdStop"), s = getComputedStyle(e); return { line: s.borderTopWidth, size: [e.offsetWidth, e.offsetHeight], round: s.borderTopLeftRadius }; });
  assert.deepEqual(r.mate, r.coder); assert.equal(r.mate.line, "0px");
});

for (const [where, o] of WAYS) test("SC5 a file you sent keeps its mark whole, however long its name is, with both: " + where, skip, async () => {
  const r = await both(() => [u("See this", { files: [{ id: "f1", name: "a very long name of a file that nobody would read to its end.docx", size: 1200000 }] }), end("Thanks")], o, (A) => { const v = document.querySelector(A + ".cd-user-files svg").getBoundingClientRect(), n = document.querySelector(A + ".cd-user-files .cd-file-n"); return { mark: [v.width, v.height], cut: n.scrollWidth > n.clientWidth }; });
  for (const w of WHO) { assert.equal(r[w].mark[0], r[w].mark[1], w + ": " + r[w].mark); assert.equal(r[w].cut, true, "the name is what gives way"); }
});

for (const [where, o] of WAYS.slice(1)) test("SC6 a file dropped on the box or beside it goes in the message, once, with both: " + where, skip, async () => {
  const drop = (c, q) => c.p.evaluate((q) => { const dt = new DataTransfer(); dt.items.add(new File(["a,b"], "prices.csv", { type: "text/csv" })); return ["dragover", "drop"].map((k) => document.querySelector(q).dispatchEvent(new DragEvent(k, { dataTransfer: dt, bubbles: true, cancelable: true }))); }, q);
  for (const who of WHO) {
    let up = 0; const api = (k) => (/^PUT .*\/files$/.test(k) ? { ok: true, file: { id: "f" + (++up), name: "prices.csv", size: 3 } } : undefined);
    const c = await openChat(await browser(), who, [u("Hello"), end("Hi!")], { ...o, api }), n = (x) => c.p.waitForFunction(([q, x]) => document.querySelectorAll(q).length === x, [c.A + "#cdForm .cd-file-chip", x], { timeout: 15000 });
    for (const [i, q] of [c.A + "#cdIn", c.A + ".cd-thread .cd-ai"].entries()) { assert.deepEqual(await drop(c, q), [false, false], "the browser never opens it in place of the page"); await n(i + 1); }
    await c.p.waitForFunction((q) => !document.querySelector(q), c.A + "#cdForm .is-up"); assert.match(await c.p.textContent(c.A + "#cdForm .cd-file-chip"), /^prices/, who); assert.equal(up, 2, who + ": each sent once"); await c.end();
  }
});

for (const [where, o] of WAYS.slice(1)) test("SC7 a picture or a file in the box, and one you sent, opens when pressed, and Esc closes it, with both: " + where, skip, async () => {
  const PIC = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", seen = {};
  for (const who of WHO) {
    const api = (k) => (/^PUT .*\/files$/.test(k) ? { ok: true, file: { id: "f1", name: "prices.csv", size: 3 } } : undefined), c = await openChat(await browser(), who, [u("See this", { thumbs: [PIC] }), end("Thanks")], { ...o, api });
    await c.p.evaluate(async ([A, pic]) => { const f = document.querySelector(A + "#cdFile"), d = new DataTransfer(); d.items.add(new File(["a,b"], "prices.csv", { type: "text/csv" })); d.items.add(new File([await (await fetch(pic)).blob().catch(() => new Blob())], "a.png", { type: "image/png" })); f.files = d.files; f.dispatchEvent(new Event("change", { bubbles: true })); }, [c.A, PIC]).catch(() => {});
    await c.p.waitForSelector(c.A + "#cdForm .cd-file-chip[data-peek]");
    seen[who] = []; for (const [q, words, win, card, name] of [[c.A + "#cdForm .cd-file-chip[data-peek]", /^prices\.csv/, "#cdPeek", ".cd-peek-card", ".cd-peek-t"], [c.A + ".cd-thumbs img", /^Image · 1×1$/, "#phPhoto", "#phPhoto img", ".phv-n"]]) {
      await c.p.click(q); await c.p.waitForSelector(win, { state: "visible", timeout: 5000 }); await c.p.waitForTimeout(400); assert.match(await c.p.textContent(win + " " + name), words);
      seen[who].push(await c.p.evaluate(([win, card]) => { const r = document.querySelector(win).getBoundingClientRect(), k = document.querySelector(card).getBoundingClientRect(), s = getComputedStyle(document.querySelector(card)); return { all: [r.x, r.y, r.width, r.height], card: [k.x, k.y, k.width, k.height].map(Math.round), ground: s.backgroundColor, top: document.elementFromPoint(innerWidth / 2, 20).closest(win) !== null }; }, [win, card]));
      await c.p.keyboard.press("Escape"); await c.p.waitForSelector(win, { state: "detached" });
    }
    await c.end();
  }
  assert.deepEqual(seen.mate, seen.coder); assert.equal(seen.mate[0].top, true, "over everything else");
});

for (const [where, site] of [["a phone", {}], ["a computer", DESK]]) test("SC10 a chat that can't be read says so, with Try again, never as an empty one, with both: " + where, skip, async () => {
  for (const who of WHO) {
    const c = await queueChat(await browser(), who, site, { chats: true, running: false }), log = () => c.p.evaluate((A) => document.querySelector(A + ".cd-log").innerText.replace(/\s+/g, " ").trim(), c.A);
    await c.go(c.other); await c.p.waitForFunction((A) => !/On it/.test(document.querySelector(A + ".cd-log").innerText), c.A); await c.p.waitForSelector(c.A + ".cd-thread .cd-user");
    c.s.cut = true; await c.go(c.row); await c.p.waitForSelector(c.A + "#cdOpenRetry", { state: "visible", timeout: 15000 });
    assert.equal(await log(), "This chat could not be opened. Check your connection, then try again. Nothing in the chat was changed. Try again", who);
    c.s.cut = false; await c.p.click(c.A + "#cdOpenRetry"); await c.p.waitForFunction((A) => /On it/.test(document.querySelector(A + ".cd-log").innerText), c.A); assert.equal(await c.p.$(c.A + "#cdOpenRetry"), null, who); assert.deepEqual(c.errors, [], who); await c.ctx.close();
  }
});

for (const [where, o] of WAYS) test("SC14 the red line over the box starts where the words in the bubbles do, with both: " + where, skip, async () => {
  for (const who of WHO) {
    const c = await openChat(await browser(), who, [u("Go"), end("Hi.")], { ...o, api: (k) => (/^POST .*\/message$/.test(k) ? [429, { error: "Too many messages at once. Try again in a minute, or send them as one. Nothing was lost: the words are back in the box." }] : undefined) });
    await c.p.fill(c.A + "#cdIn", "one more"); await c.p.press(c.A + "#cdIn", "Enter"); await c.p.waitForSelector(c.A + ".cd-errbar"); await c.p.waitForTimeout(200);
    const x = await c.p.evaluate((A) => { const left = (e) => { const w = document.createTreeWalker(e, 4); let n; while ((n = w.nextNode()) && !n.data.trim()); const g = document.createRange(); g.selectNodeContents(n); return Math.round(g.getBoundingClientRect().left); }, b = document.querySelector(A + ".cd-errbar"), r = b.getBoundingClientRect(); return { line: left(b), words: left([...document.querySelectorAll(A + ".cd-thread > .cd-ai")].at(-1)), in: r.left >= 0 && r.right <= innerWidth && b.scrollWidth <= b.clientWidth }; }, c.A);
    assert.deepEqual([x.line, x.in], [x.words, true], who); await c.end();
  }
});

for (const [where, o] of WAYS) test("SC11 an answered question's Show opens it in New skill's window, with its X in the corner, and a long one scrolls inside it, with both: " + where, skip, async () => {
  const many = [1, 2, 3, 4].map((k) => ({ header: "Part " + k, text: "Which of these do you want for part " + k + "?", options: [1, 2, 3, 4, 5, 6].map((i) => ({ label: "Choice " + i, description: "What it means when you take this one, in a line that is long enough to go over the end of the row on a phone." })) })), seen = {};
  for (const who of WHO) {
    const q = { type: "question", at: T - 5e3, questions: many, ...(who === "coder" ? { pid: "p1" } : {}) }, c = await openChat(await browser(), who, [u("Go", { at: T - 9e3 }), q, ...(who === "coder" ? [{ type: "permanswer", pid: "p1", choice: "answers", picks: many.map(() => ({ options: [0] })), at: T - 4e3 }] : [u("Choice 1", { at: T - 4e3 })]), end("Thanks")], o);
    await c.p.click(c.A + "[data-qline-show]"); await c.p.waitForSelector(".cd-qpop-box"); await c.p.waitForFunction(() => !document.getAnimations().some((x) => x.playState === "running" && x.effect.target && x.effect.target.closest(".cd-qpop")));
    seen[who] = await c.p.evaluate(() => { const b = document.querySelector(".cd-qpop-box"), x = b.querySelector(".mks-r[data-x]"), f = b.querySelector(".mks-form"), r = b.getBoundingClientRect(), k = x.getBoundingClientRect(); return { in: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, w: r.width, wide: r.width === Math.min(500, innerWidth), long: f.scrollHeight > f.clientHeight, scrolls: getComputedStyle(f).overflowY, x: [Math.round(r.right - k.right) < 30, k.width, k.height] }; });
    await c.p.click(".cd-qpop [data-x]"); await c.p.waitForSelector(".cd-qpop", { state: "detached" }); await c.end();
  }
  assert.deepEqual(seen.mate, seen.coder); assert.deepEqual({ ...seen.coder, w: 0 }, { in: true, w: 0, wide: true, long: true, scrolls: "auto", x: [true, 38, 38] });
});

test("SC16 the card behind Show marks what was picked, and has your own words and notes, with both: one question, several, and one answered in your own words", skip, async () => {
  const one = [{ header: "Color", text: "Which color?", options: [{ label: "Black" }, { label: "Blue" }] }], two = [...one, { header: "Parts", text: "Which parts?", multi: true, options: [{ label: "Menu" }, { label: "Text, big" }, { label: "Footer" }] }], none = { options: [] };
  const CASES = [[one, [{ options: [1] }], "Blue"], [two, [{ options: [0], notes: "not too dark" }, { options: [2, 1], other: "A map" }], "Color: Black (note: not too dark)\nParts: Footer, Text, big, A map"], [two, [none, { options: [0] }], "Color: (no answer)\nParts: Menu"], [one, [{ options: [], other: "Black or blue, you pick" }], "Black or blue, you pick"]];
  for (const [questions, picks, words] of CASES) {
    const r = {}; for (const who of WHO) {
      const c = await openChat(await browser(), who, [u("Go"), { type: "question", at: (at += 1000), ...(who === "coder" ? { pid: "p1" } : {}), questions }, who === "coder" ? { type: "permanswer", pid: "p1", choice: "answers", picks, at: (at += 1000) } : u(words), end("Done.")], { site: PC });
      await c.p.click(c.A + "[data-qline-show]"); r[who] = await c.p.$$eval(".cd-qpop .cd-ask-one", (l) => l.map((q) => [[...q.querySelectorAll("input")].map((e) => (e.checked ? 1 : 0)).join(""), (q.querySelector(".cd-ask-other small") || {}).textContent || "", (q.querySelector(".cd-ask-notes-said") || {}).textContent || ""])); await c.end();
    }
    assert.deepEqual(r.mate, r.coder, words); assert.ok(r.mate.some(([x]) => x.includes("1")), words);
  }
});

for (const [where, o] of WAYS) test("SC8 a table's words and numbers are never broken in two, and its last column can be read, with both: " + where, skip, async () => {
  const r = await both(() => [u("Go"), end("The prices:\n\n| Item | Before | After | Notes |\n|---|---|---|---|\n| Mug | 12.00 | 10.00 | rounding happens twice in this one |\n| Hat | 3 | 4 | ok |")], o, (A) => {
    const broken = [], g = document.createRange(), tds = [...document.querySelectorAll(A + ".cd-table :is(th, td)")];
    for (const e of tds) { const n = e.firstChild; for (const m of n.data.matchAll(/\S+/g)) { g.setStart(n, m.index); g.setEnd(n, m.index + m[0].length); if (new Set([...g.getClientRects()].map((q) => Math.round(q.top))).size > 1) broken.push(m[0]); } }
    return { cells: tds.length, broken, last: tds.at(-1).getBoundingClientRect().width >= 120 };
  });
  for (const w of WHO) assert.deepEqual(r[w], { cells: 12, broken: [], last: true }, w);
});

for (const [where, o] of WAYS.slice(0, 2)) test("SC13 a photo this browser can't show goes along as a file, and nothing says it failed; a broken picture is refused in the name of who is asked, with both: " + where, skip, async () => {
  for (const who of WHO) {
    const api = (k) => (/^PUT .*\/files$/.test(k) ? { ok: true, file: { id: "f1", name: "IMG_1.heic", size: 3 } } : undefined), c = await openChat(await browser(), who, [u("Hi"), end("Hi.")], { ...o, api }), put = (name, type) => c.p.evaluate(([A, name, type]) => { const f = document.querySelector(A + "#cdFile"), d = new DataTransfer(); d.items.add(new File(["abc"], name, { type })); f.files = d.files; f.dispatchEvent(new Event("change", { bubbles: true })); }, [c.A, name, type]), said = () => c.p.evaluate((A) => document.querySelector(A + ".cd-log").innerText, c.A);
    await put("IMG_1.heic", "image/heic"); await c.p.waitForSelector(c.A + "#cdForm .cd-file-chip:not(.is-up)"); await c.p.waitForTimeout(300); assert.doesNotMatch(await said(), /Unable to/, who); assert.equal(await c.p.locator(c.A + "#cdForm .cd-file-chip").count(), 1);
    await put("a.png", "image/png"); await c.p.waitForFunction((A) => /Unable to resize image/.test(document.querySelector(A + ".cd-log").innerText), c.A); assert.match(await said(), who === "mate" ? /an encoding (?!Coder)\S.* cannot read/ : /an encoding Coder cannot read/, who); await c.end();
  }
});

for (const [where, o] of WAYS) test("SC12 the microphone's line under the box, when it was refused, is the same small red line with both: " + where, skip, async () => {
  const init = "navigator.mediaDevices && Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { enumerateDevices: async () => [], addEventListener() {}, removeEventListener() {}, getUserMedia: async () => { const e = new Error('no'); e.name = 'NotAllowedError'; throw e; } } });", seen = {};
  for (const who of WHO) {
    const c = await openChat(await browser(), who, [u("Go"), end("Hi.")], { ...o, site: { ...(o.site || {}), init } }); await c.p.click(c.A + "#cdMic"); await c.p.waitForSelector(c.A + ".cd-voiceline.is-err", { timeout: 10000 });
    seen[who] = await c.p.evaluate((A) => { const e = document.querySelector(A + ".cd-voiceline"), s = getComputedStyle(e), f = document.querySelector(A + "#cdForm").getBoundingClientRect(), r = e.getBoundingClientRect(); return { words: e.textContent, colour: s.color, size: s.fontSize, in: Math.round(r.left - f.left), under: Math.round(r.top - f.bottom), red: s.color !== getComputedStyle(document.querySelector(A + ".cd-ai")).color }; }, c.A); await c.end();
  }
  assert.deepEqual(seen.mate, seen.coder); assert.deepEqual([seen.mate.size, seen.mate.red], ["12px", true]);
});

for (const [where, o] of WAYS) test("SC9 its list of tasks starts where its words do, with both: " + where, skip, async () => {
  const r = await both(() => [u("Go"), a("I will look."), { type: "todo", at: T - 1e3, items: [{ text: "Read the cart", status: "done" }, { text: "Fix the total", status: "in_progress" }] }], { ...o, running: true }, (A) => {
    const x = (q) => { const e = document.querySelector(A + q), w = document.createTreeWalker(e, 4); let n; while ((n = w.nextNode()) && !n.data.trim()); const g = document.createRange(); g.selectNodeContents(n); return Math.round(g.getBoundingClientRect().left); };
    return { words: x(".cd-thread > .cd-ai"), title: x(".cd-todo"), dot: Math.round(document.querySelector(A + ".cd-todo-dot").getBoundingClientRect().left) };
  });
  for (const w of WHO) assert.deepEqual([r[w].title, r[w].dot], [r[w].words, r[w].words], w);
});

test("SC15 in high contrast (Windows' contrast themes) the picked answers of a question with several can still be told from the others, with both", skip, async () => {
  for (const who of WHO) {
    const c = await openChat(await browser(), who, [u("Go"), { type: "question", at: T, ...(who === "coder" ? { pid: "p1" } : {}), questions: [{ header: "Color", text: "Which colors?", multi: true, options: [{ label: "Black" }, { label: "Blue" }] }] }], { site: PC, project: who === "coder" ? { parked: { pid: "p1" } } : {} });
    await c.p.emulateMedia({ forcedColors: "active" }); await c.p.click(c.A + ".cd-ask-row > input"); assert.deepEqual(await c.p.$$eval(c.A + ".cd-ask-row > input", (l) => l.map((e) => [getComputedStyle(e).appearance, e.checked])), [["auto", true], ["auto", false], ["auto", false]], who + ": the system's own box"); await c.end();
  }
});

test("SC17 words that go right to left (Arabic, Hebrew) stand in their own order in a chat with both, in the bubbles, a list, a question and the box; others stay as they are", skip, async () => {
  const yours = "افتح الملف index.html من فضلك", its = "تم فتح الملف index.html الآن\n\n- السطر الأول app.js هنا\n\nAll good, it works.";
  for (const site of [PC, {}]) { const r = {};
    for (const who of WHO) {
      const c = await openChat(await browser(), who, [u(yours), a(its), end("Done."), u("Ask me"), { type: "question", at: (at += 1000), ...(who === "coder" ? { pid: "p1" } : {}), questions: [{ header: "x", text: "أي ملف index.html تريد؟", options: [{ label: "A" }, { label: "B" }] }] }], { site, project: who === "coder" ? { parked: { pid: "p1" } } : {} });
      r[who] = await c.p.evaluate((A) => {
        const way = (e, first) => { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let f = null, l = null; const x = (n, i) => { const g = document.createRange(); g.setStart(n, i); g.setEnd(n, i + 1); return g.getBoundingClientRect().x; }; for (let n = w.nextNode(); n; n = w.nextNode()) { const i = n.data.indexOf(first), j = n.data.search(/\.(html|js)/); if (i >= 0) f = x(n, i); if (j >= 0) l = x(n, j); } return f > l ? "right to left" : "left to right"; };
        const q = (s) => document.querySelector(A + s), p = [...document.querySelectorAll(A + ".cd-ai p")];
        return [way(q(".cd-user .cd-bubble"), "افتح"), way(p[0], "تم"), way(q(".cd-ai li"), "السطر"), way(q(".cd-ask-qt"), "أي"), getComputedStyle(q("#cdIn")).unicodeBidi, p.some((e) => e.textContent === "All good, it works." && e.firstChild && (() => { const g = document.createRange(); g.selectNodeContents(e); return Math.abs(g.getBoundingClientRect().x - e.getBoundingClientRect().x) < 1; })())];
      }, c.A); await c.end();
    }
    assert.deepEqual(r.coder, ["right to left", "right to left", "right to left", "right to left", "plaintext", true]); assert.deepEqual(r.mate, r.coder, "a Mate's");
  }
});

test("SC18 the guide names the two buttons the cards have, Decline and Allow, and no older pair", async () => {
  const { readFileSync } = await import("node:fs"), read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
  const card = /<button type="button" class="gf-askc-no"' \+ answer\(false\) \+ off \+ '>(\w+)<\/button><button type="button" class="gf-askc-yes"' \+ answer\(w\.yes \|\| true\) \+ off \+ '>(\w+)<\/button>/.exec(read("public/ask-card.js"));
  assert.deepEqual(card && card.slice(1), ["Decline", "Allow"]);
  for (const f of ["public/docs.html", "container/coder-docs.txt"]) assert.doesNotMatch(read(f), /Don[’'](?:t|&rsquo;t) (?:allow|install|delete)\b/, f);
});

test("SC19 a file with a long name stays on the screen of a very small phone, with both", skip, async () => {
  const r = await both(() => [u("See this", { files: [{ id: "f1", name: "a very long name of a file that nobody would read to its end.docx", size: 1200000 }] }), end("Thanks")], { site: { width: 320, height: 568 } }, (A) => { const f = document.querySelector(A + ".cd-user-att .cd-file-chip").getBoundingClientRect(), b = document.querySelector(A + ".cd-user .cd-bubble").getBoundingClientRect(); return { wide: innerWidth, left: f.left, over: Math.round(f.right - b.right) }; });
  for (const w of WHO) { assert.equal(r[w].wide, 320); assert.ok(r[w].left >= 16, w + " starts at " + r[w].left); assert.equal(r[w].over, 0, w + ": it ends where the words' bubble ends"); }
});
