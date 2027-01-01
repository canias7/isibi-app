// THE SMALL LINES OF A CHAT, ONE LOOK IN CODER AND WITH A MATE (2027-01-01): what shows after something happened and is no card.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium, skip } from "./phone-site.mjs";
import { chat, step } from "./tool-line-kit.mjs";
let b = null; before(async () => { if (chromium) b = await chromium.launch(); }); after(async () => { if (b) await b.close(); });
const look = (p, q) => p.$$eval(q, (l) => l.map((e) => { const c = getComputedStyle(e); return [c.backgroundColor, c.borderTopWidth, c.borderTopLeftRadius].join(" "); }));

for (const mate of [false, true]) for (const wide of [false, true]) test("SL1 an opened step: gray boxes without a line, What it did and What came back; one that failed is light red (" + (mate ? "a Mate" : "Coder") + ", " + (wide ? "computer" : "phone") + ")", skip, async (t) => {
  const x = await chat(b, { mate, ...(wide ? { width: 1280, height: 800 } : {}), events: [...step("a1", "", "", "npm test", "12 pass"), ...step("a2", "", "", "npm run build", "the total is wrong", {}, { code: 2 }), ...step("a3", "connector", "Used", "Notion: create_page", "Not done: you said no to this.", {}, { code: 1 }), { type: "text", text: "Done." }] }); t.after(() => x.end()); const p = x.p;
  await p.locator(x.A + ".tl-line").click(); const open = async (n) => { await p.locator(".tl-rh").nth(n).click(); await p.waitForFunction((n) => document.querySelectorAll(".tl-row")[n].classList.contains("is-open"), n); return p.locator(".tl-lab > span").allInnerTexts(); };
  assert.deepEqual(await open(0), ["What it did", "What came back"]); assert.deepEqual(await look(p, ".tl-box"), ["rgb(239, 239, 239) 0px 18px", "rgb(239, 239, 239) 0px 18px"]);
  assert.deepEqual(await p.$$eval(".tl-cp", (l) => l.map((e) => e.getAttribute("aria-label"))), ["Copy what it did", "Copy what came back"]);
  assert.deepEqual(await open(1), ["What it did", "What came back"]); assert.deepEqual(await look(p, ".tl-box.is-bad"), ["rgb(251, 227, 225) 0px 18px"]);
  assert.deepEqual(await open(2), ["What it wanted to do", "What came back"], "a step that was declined did nothing");
});

const note = (text, more = {}) => ({ type: "note", text, ...more });
for (const mate of [false, true]) test("SL2 the gray lines: the same plain words for what Coder's machine and a Mate's send, also in an older chat; what the line leaves out is on it with the mouse (" + (mate ? "a Mate" : "Coder") + ")", skip, async (t) => {
  const who = mate ? "Mate" : "Coder", me = mate ? "Rosa" : "Coder", goes = me + " goes on from a summary of what came before.", bg = (s) => 'Background command "Run the tests" ' + s, lines = [
    ["Conversation compacted", "This chat was made shorter. You still see all of it.", goes, { compacted: { trigger: "manual" } }],
    ["Conversation compacted", "This chat was made shorter, to make room. You still see all of it.", goes, { compacted: { trigger: "auto" } }],
    ["Compacted: the conversation so far is now a summary for " + who + ". The chat still shows it all.", "This chat was made shorter. You still see all of it.", goes],
    ["Compacted: the conversation so far is now a summary for " + who + " (kept in focus: the names). The chat still shows it all.", "This chat was made shorter (kept in mind: the names). You still see all of it.", goes],
    ["Compacted: the earlier part of this chat is now a summary for " + who + ", to make room. The chat still shows it all.", "This chat was made shorter, to make room. You still see all of it.", goes],
    ["Compacted: the earlier steps of this job are now a summary for " + who + ", to make room. The chat still shows them all.", "The earlier steps were made shorter, to make room. You still see all of them.", goes],
    ["/clear · Started a new conversation with empty context. Coder's machine, its files and the branch stay as they are, and so does the memory.", "New start. Your files, the branch and the memory stay as they are.", null, { cleared: true }],
    ["/clear · Started a new conversation with empty context. Your files and the memory stay as they are. The conversation before it is named “Shop”.", "New start. Your files and the memory stay as they are. The conversation before it is named “Shop”.", null, { cleared: true }],
    [bg("completed (exit code 0)"), "“Run the tests” finished", null, { end: { ok: true, label: "" } }], [bg("completed (exit code 1: No matches found)"), "“Run the tests” finished", "Exit code 1: No matches found"],
    [bg("failed with exit code 3"), "“Run the tests” ended, but it didn’t work", "Exit code 3", { end: { ok: false, label: "exit 3" } }], ["“Run the tests” ended, but it didn’t work", "“Run the tests” ended, but it didn’t work", "Exit code 3", { end: { ok: false, label: "exit 3" } }],
    [bg("was stopped"), "“Run the tests” was stopped", null], [bg("ended"), "“Run the tests” ended", null], [bg("was stopped after reaching its background time limit"), "“Run the tests” reached its time limit and was stopped", null], [bg("was stopped: its output passed 5 GB"), "“Run the tests” was stopped: it wrote too much", "It wrote more than 5 GB."],
    [bg("was stopped because the system is running low on memory"), "“Run the tests” was stopped: the computer was running out of memory", null], [bg("appears to be waiting for interactive input"), "“Run the tests” looks stuck, waiting for an answer to be typed", null],
    ["Background helper “Find hotels” finished.", "Background helper “Find hotels” finished.", null], ['He wrote: Background command "x" was stopped', 'He wrote: Background command "x" was stopped', null] ];
  const x = await chat(b, { mate, width: 1280, height: 800, events: [...lines.map(([text, , , more]) => note(text, more)), { type: "text", text: "Done." }] }); t.after(() => x.end());
  assert.deepEqual(await x.p.$$eval(x.A + ".cd-localnote", (l) => l.map((e) => [e.textContent, e.getAttribute("data-tip")])), lines.map(([, says, tip]) => [says, tip]));
});
for (const mate of [false, true]) test("SL3 a warning is gray as every other line, what was stopped in black, light and dark (" + (mate ? "a Mate" : "Coder") + ")", skip, async (t) => {
  for (const dark of [false, true]) {
    const x = await chat(b, { mate, dark, events: [note("Saved 2 memories"), note("Stopped: Click “Send”. You didn’t ask for this.", { warn: true, stopped: true }), note("Possible prompt injection on shop.example: it is treated as text only.", { warn: true }), note("Skipped, it needs your OK: Send a mail", { denied: true }), { type: "text", text: "Done." }] }); t.after(() => x.end());
    const [plain, ...warn] = await x.p.$$eval(x.A + ".cd-localnote", (l) => l.map((e) => getComputedStyle(e).color)); assert.deepEqual(warn, [plain, plain, plain]);
    assert.deepEqual(await x.p.$$eval(x.A + ".cd-localnote b", (l) => l.map((e) => [e.textContent, getComputedStyle(e).color])), [["Stopped", dark ? "rgb(237, 237, 237)" : "rgb(21, 21, 21)"]]);
  }
});
for (const mate of [false, true]) test("SL4 on a phone what the microphone says under the box is over the tabs and where they fade in (" + (mate ? "a Mate" : "Coder") + ")", skip, async (t) => {
  for (const [width, height] of [[393, 852], [320, 568]]) {
    const x = await chat(b, { mate, width, height, events: [{ type: "text", text: "Done." }] }); t.after(() => x.end());
    await x.p.evaluate(() => Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: async () => { throw new DOMException("no", "NotAllowedError"); } }, configurable: true })); await x.p.locator(x.A + "#cdMic").click(); await x.p.waitForSelector(x.A + ".cd-voiceline.is-err");
    const at = await x.p.evaluate((A) => { const r = document.querySelector(".gf-rail").getBoundingClientRect().top, g = parseFloat(getComputedStyle(document.querySelector(".gf-rail"), "::before").top); return { line: document.querySelector(A + ".cd-voiceline").getBoundingClientRect().bottom, fade: r + g }; }, x.A); assert.ok(at.line <= at.fade + 0.5, JSON.stringify(at));
  }
});
test("SL5 a step that never ran, and what a person's own command says while it runs: the same in Coder and with a Mate, where the words of a bubble start", skip, async (t) => {
  for (const wide of [true, false]) {
    const got = []; for (const mate of [false, true]) {
      const x = await chat(b, { mate, ...(wide ? { width: 1280, height: 800 } : {}), events: [{ type: "text", text: "I will look." }, ...step("a1", "", "", "rm -r x", "not run", {}, { code: 1, denied: true, notRun: true, ran: false }), note("Checking the style", { hook: "PreToolUse", hookStatus: true }), { type: "text", text: "Done." }] }); t.after(() => x.end());
      got.push(await x.p.evaluate((A) => { const q = (s) => document.querySelector(A + s), r = (e) => e.getBoundingClientRect(), say = r(q(".cd-ai")).left, ic = q(".cd-cmd .cd-sic"), c = getComputedStyle(ic); return { ic: [Math.round(r(ic).left - say), r(ic).width, c.backgroundColor].join(" "), row: getComputedStyle(q(".cd-cmd-row")).fontSize, text: getComputedStyle(q(".cd-cmd-text")).fontSize, hook: Math.round(r(q(".cd-note-status")).left + parseFloat(getComputedStyle(q(".cd-note-status")).paddingLeft) - say) }; }, x.A));
    }
    assert.deepEqual(got[1], got[0], wide ? "computer" : "phone"); assert.match(got[0].ic, /^14 18 rgba\(0, 0, 0, 0\)$/);
  }
});
test("SL6 “Jump to latest” over the box is one look in Coder and with a Mate", skip, async (t) => {
  for (const dark of [false, true]) {
    const got = []; for (const mate of [false, true]) {
      const x = await chat(b, { mate, dark, width: 1280, height: 800, running: true, events: Array.from({ length: 30 }, (_, i) => [{ type: "text", text: "Answer " + i }, { type: "user", text: "Question " + i }]).flat() }); t.after(() => x.end());
      await x.p.evaluate((A) => { const l = document.querySelector(A + "#cdLog"); l.scrollTop = 0; l.dispatchEvent(new Event("scroll")); }, x.A); await x.p.waitForSelector(x.A + "#cdJump:not([hidden])");
      got.push(await x.p.$eval(x.A + "#cdJump", (e) => { const c = getComputedStyle(e); return [Math.round(e.getBoundingClientRect().height), c.color, c.backgroundColor, c.borderTopColor, c.boxShadow, c.font].join(" | "); }));
    }
    assert.equal(got[1], got[0], dark ? "dark" : "light");
  }
});
