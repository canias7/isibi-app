// "VIEW TRANSCRIPT" IS A CHAT (2026-12-30; public/helper-chat.js, helper-chat.css): the real page, on a phone and a computer, light and dark, with a
// stand-in server and made-up data. The machine's side: helper-transcript-1230.test.mjs. (HELPER_SHOTS: a folder to keep pictures in.)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { chromium, skip } from "./phone-site.mjs";
import { chat, step, app, wait } from "./tool-line-kit.mjs";

let b; before(async () => { if (chromium) b = await chromium.launch(); }); after(async () => { if (b) await b.close(); });
const AID = "a5c2e8f41b09d7a36", TASK = "Find every form in src/ and check that each field has a label. Report the ones that don’t, with the file and the line. Don’t change anything.";
const steps = [...step("h-s1", "bash", "Ran", "grep -rln \"<form\" src/components", "src/components/ContactForm.jsx\nsrc/components/SignupForm.jsx\nsrc/components/Footer.jsx"), ...step("h-s2", "read", "Read", "src/components/ContactForm.jsx", "     1\texport function ContactForm() {\n     2\t  return <form><input name=\"email\" /></form>;\n     3\t}"), ...step("h-s3", "read", "Read", "src/components/SignupForm.jsx", "     1\texport function SignupForm() {}")];
const live = step("h-s4", "bash", "Ran", "npx eslint src/components/Footer.jsx", null);
const RUNNING = () => [{ type: "task", text: TASK }, { type: "text", text: "I’ll list the forms first, then read each one." }, ...steps, { type: "text", text: "Three forms so far. `ContactForm.jsx` has two fields without a label." }, ...live];
const KEPT = [{ id: "earlier-1", agentId: AID, name: "", type: "general-purpose", desc: "Check the forms", prompt: TASK, status: "done", endedAt: Date.now() }]; // (a helper that ended, as the machine lists it)
/** The chat behind it, with its helper running (or ended), and the machine's answers. `say`: what it was sent. */
async function open(o = {}) {
  const at = Date.now(), m = { chat: { rev: "r1", title: "Check the forms", type: "general-purpose", state: "running", startedAt: at - 76_000, ms: 76_000, canMessage: true, canStop: true, cut: 0, events: RUNNING(), ...(o.chat || {}) }, sent: [], stops: [], asked: [], answer: { ok: true }, old: o.old || null };
  const row = { type: "agent", id: "b1", agentId: AID, name: "", agentType: "general-purpose", description: "Check the forms", background: o.background !== false, status: o.status || "running", toolUses: 4, tokens: 0, ms: o.ms || 9000, startedAt: at - 76_000, prompt: TASK };
  const events = [{ type: "bash", id: "b1", tool: "agent", verb: "Started an agent", command: "Check the forms" }, row, ...(o.events || []), ...(o.after || [{ type: "text", text: "A helper checks the forms while I go on." }])];
  const more = (key, body, u) => {
    if (key === "GET /api/coder/projects/c2/background") {
      if (!u.searchParams.get("output")) return { ok: true, background: [], finished: [], earlier: o.earlier || [] };
      m.asked.push(u.search);
      if (m.old === "none") return [404, { error: "that background command is not running" }];
      if (m.old) return { ok: true, helper: "agent", ...m.old };
      const c = m.chat; return { ok: true, helper: "agent", prompt: TASK, steps: [], count: 0, chat: u.searchParams.get("rev") === c.rev ? { ...c, same: true, events: undefined } : c };
    }
    if (key === "POST /api/coder/projects/c2/background") {
      if (body.message) { m.sent.push(body); if (m.answer.ok) m.chat = { ...m.chat, rev: m.chat.rev + "x", events: [...m.chat.events, { type: "user", text: body.message, qid: body.qid, state: "waiting" }] }; return m.answer.ok ? { ok: true } : [409, m.answer]; }
      m.stops.push(body.id); return { ok: true, background: [] };
    }
    return null;
  };
  const w = o.width || 1440, s = await chat(b, { events, running: o.running !== false, dark: !!o.dark, width: w, height: w < 761 ? 844 : 900, scale: w < 761 ? 2 : 1, more });
  return { ...s, m, row };
}
const enter = async ({ p }, id = "b1") => { await p.click(".cd-bglink"); await p.waitForSelector(".cd-bgw-win"); await p.click('.cd-bgw-win [data-bg-tr="ev:' + id + '"]'); await p.waitForSelector(".hc-win .hc-th"); await wait(450); };
const shot = async (p, name) => { if (process.env.HELPER_SHOTS) await p.screenshot({ path: path.join(process.env.HELPER_SHOTS, name + ".png") }); };
const box = (p, q) => p.evaluate((x) => { const r = document.querySelector(x).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; }, q);
const contrast = (p, q, under) => p.evaluate(([a, u]) => {
  const rgb = (c) => { const k = document.createElement("canvas").getContext("2d", { willReadFrequently: true }); k.fillStyle = c; k.fillRect(0, 0, 1, 1); return [...k.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const lum = (c) => { const [r, g, bl] = rgb(c).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  const x = lum(getComputedStyle(document.querySelector(a)).color), y = lum(getComputedStyle(document.querySelector(u)).backgroundColor); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}, [q, under]);

for (const [width, dark] of [[1440, false], [1440, true], [390, false], [390, true]]) {
  const phone = width < 761, name = (phone ? "phone" : "computer") + (dark ? "-dark" : "");
  test("HT1 a running helper's transcript is a chat: " + name, skip, async () => {
    const s = await open({ width, dark }), { p, words } = s;
    try {
      await enter(s); await shot(p, "running-" + name);
      assert.equal(await p.textContent(".hc-name h2"), "Check the forms"); assert.match(await p.textContent(".hc-name p"), /^Running · 1m [1-5]\ds$/);
      // (In order: the task, its words, its steps in one line, its words, the step it is at.)
      assert.deepEqual(await p.$$eval(".hc-th > :not(.cd-aav)", (l) => l.map((e) => (e.matches(".hc-task") ? "task" : e.matches(".cd-user") ? "user" : e.matches(".cd-ai") ? "says" : e.matches(".tl.is-live") ? "live" : e.matches(".tl") ? "steps" : e.className))), ["task", "says", "steps", "says", "live"]);
      assert.deepEqual(await words(".hc-th .tl"), ["Ran 1 command, used 2 tools", "Running npx eslint src/components/Footer.jsx"]);
      // (The chat's own bubbles: the task black on the right with Coder's logo, its words grey on the left with the helper's.)
      const task = await box(p, ".hc-task .cd-bubble"), mark = await box(p, ".hc-task .cd-uav"), says = await box(p, ".hc-th .cl-say"), face = await box(p, ".hc-th .hc-face svg"), log = await box(p, ".hc-log");
      assert.ok(mark.x >= task.r + 4 && mark.r <= log.r - 8 && face.r <= says.x - 4 && face.x >= log.x + 8, JSON.stringify([task, mark, says, face, log]));
      assert.ok(Math.abs(mark.w - 26) < 1 && Math.abs(face.w - 26) < 1); assert.ok(Math.abs(face.y + 13 - (says.y + 18)) < 6, "the logo stands at the bubble's first line " + JSON.stringify([face, says]));
      const col = (q) => p.evaluate((x) => getComputedStyle(document.querySelector(x)).backgroundColor, q), black = await col(".hc-task .cd-bubble"), chatBlack = await col("#gfApp .cd-thread > .cd-user > .cd-bubble"); assert.equal(black, chatBlack);
      const win = await box(p, ".hc-win");
      if (phone) assert.ok(win.x === 0 && win.w === 390 && Math.round(win.b) === 844 && win.y >= 40 && win.y <= 70, JSON.stringify(win)); else assert.ok(win.w === 760 && win.h <= 600 && win.h >= 560, JSON.stringify(win));
      assert.ok(await p.evaluate(() => { const l = document.querySelector(".hc-log"); return l.scrollWidth <= l.clientWidth; }), "nothing runs out at the side");
      for (const q of [".hc-name p", ".hc-name h2"]) assert.ok((await contrast(p, q, ".hc-win")) >= 4.5, q); assert.ok((await contrast(p, ".hc-task .cd-bubble", ".hc-task .cd-bubble")) >= 4.5);
      // (The clock ticks on its own.)
      const t0 = await p.textContent(".hc-name p"); await wait(1300); assert.notEqual(await p.textContent(".hc-name p"), t0);
      // Its steps open as in the chat, with what went in and what came out.
      await p.click(".hc-th .tl-done"); const list = phone ? ".tl-sheet .tl-list" : ".hc-th .tl-list"; await p.waitForSelector(list); assert.equal(await p.locator(list + " .tl-row").count(), 3);
      await p.locator(list + " .tl-rh").first().click(); await wait(500); const inn = await p.textContent(list); for (const w of ["Input", "Output", "SignupForm.jsx"]) assert.ok(inn.includes(w), w); await shot(p, "steps-" + name);
      if (phone) { await p.keyboard.press("Escape"); await wait(300); assert.equal(await p.locator(".tl-sheet").count(), 0); }
      assert.equal(await p.locator(".hc-win").count(), 1, "the transcript is still there");
      // Your message: the button waits for words, Enter sends; it is there at once, with your picture.
      assert.ok(await p.isDisabled(".hc-send")); await p.fill("#hcIn", "Check the footer’s newsletter field first."); assert.ok(!(await p.isDisabled(".hc-send"))); await shot(p, "typing-" + name);
      await p.press("#hcIn", "Enter"); await p.waitForFunction(() => [...document.querySelectorAll(".hc-th > .cd-user:not(.hc-task)")].some((e) => /newsletter/.test(e.textContent) && e.querySelector(".cd-uav")));
      await wait(500); assert.equal(await p.locator(".hc-th > .cd-user:not(.hc-task)").count(), 1, "once, not twice"); assert.equal(await p.inputValue("#hcIn"), ""); assert.equal(await p.evaluate(() => document.activeElement.id), "hcIn");
      assert.deepEqual([s.m.sent.length, s.m.sent[0].helper, s.m.sent[0].message], [1, AID, "Check the footer’s newsletter field first."]); assert.match(s.m.sent[0].qid, /^q[0-9a-z]{6,20}$/);
      assert.match(await p.textContent(".hc-why"), /next step/); await shot(p, "sent-" + name);
      assert.ok(await p.evaluate(() => { const l = document.querySelector(".hc-log"); return l.scrollHeight - l.scrollTop - l.clientHeight < 4; }), "it stays at the end");
      assert.deepEqual(s.s.errors, []);
    } finally { await s.end(); }
  });
}

test("HT2 finished: how it ended and how long, its answer at the end, no box and no Stop; the way back, by button, Escape and focus", skip, async () => {
  for (const width of [1440, 390]) {
    const done = [...RUNNING(), { type: "result", id: "h-s4", code: 0, output: "" }, { type: "user", text: "Check the footer first.", qid: "qabc123", state: "read" }, { type: "text", text: "Two fields have no label:\n\n- `ContactForm.jsx`, line 2: email\n- `Footer.jsx`, line 14: newsletter" }];
    const s = await open({ width, earlier: KEPT, status: "done", running: false, chat: { state: "done", ms: 134_000, canMessage: false, canStop: false, events: done } }), { p } = s;
    try {
      await p.click(".cd-bglink"); await p.waitForSelector(".cd-bgw-win"); await p.click("[data-bg-showmenu]"); await p.click('[data-bg-show="finished"]'); await p.click('[data-bg-etr="earlier-1"]'); await p.waitForSelector(".hc-win .hc-th"); await wait(450); await shot(p, "finished-" + (width < 761 ? "phone" : "computer"));
      assert.equal(await p.textContent(".hc-name p"), "Finished · 2m 14s"); assert.equal(await p.locator(".hc-foot, .hc-stop").count(), 0);
      assert.match(await p.locator(".hc-th > .cd-ai").last().innerText(), /newsletter/); assert.equal(await p.locator(".hc-th .is-live").count(), 0);
      assert.equal(await p.evaluate(() => document.activeElement.className), "hc-back");
      await p.keyboard.press("Escape"); await p.waitForSelector(".cd-bgw-win"); assert.equal(await p.evaluate(() => document.activeElement.dataset.bgTr || document.activeElement.dataset.bgEtr), "earlier-1", "back on the link it was opened with");
      await p.keyboard.press("Enter"); await p.waitForSelector(".hc-win"); await p.click(".hc-back"); await p.waitForSelector(".cd-bgw-win"); await p.keyboard.press("Escape"); assert.equal(await p.locator(".cd-bgp").count(), 0);
      assert.deepEqual(s.s.errors, []);
    } finally { await s.end(); }
  }
});

test("HT3 a long task is folded with Show all; one that has done nothing yet says so in one quiet line", skip, async () => {
  const s = await open({ width: 390, chat: { events: [{ type: "task", text: Array.from({ length: 30 }, (_, i) => (i + 1) + ". Look at page " + (i + 1)).join("\n") }] } }), { p } = s;
  try {
    await enter(s); const h = (await box(p, ".hc-task .cd-bubble")).h; assert.ok(h < 260, "folded " + h); assert.equal(await p.textContent(".hc-all"), "Show all"); await shot(p, "nothing-yet-phone");
    assert.deepEqual(await s.words(".hc-th .hc-quiet"), ["It has only just started. What it does shows here."]);
    await p.click(".hc-all"); await wait(200); assert.ok((await box(p, ".hc-task .cd-bubble")).h > 500); assert.equal(await p.getAttribute(".hc-all", "aria-expanded"), "true"); assert.equal(await p.textContent(".hc-all"), "Show less");
  } finally { await s.end(); }
});

test("HT4 Stop stops it by the id it runs under; what is typed stays over redraws and a look at the list", skip, async () => {
  const s = await open(), { p, m } = s;
  try {
    await enter(s); await p.fill("#hcIn", "Also the"); m.chat = { ...m.chat, rev: "r2", events: [...m.chat.events, { type: "result", id: "h-s4", code: 1, output: "1 problem" }, { type: "text", text: "The footer has one too." }] };
    await p.waitForFunction(() => /footer has one too/.test(document.querySelector(".hc-log").textContent), null, { timeout: 8000 }); assert.equal(await p.inputValue("#hcIn"), "Also the"); assert.equal(await p.evaluate(() => document.activeElement.id), "hcIn");
    assert.ok(m.asked.length >= 2 && m.asked[1].includes("rev=r1"), m.asked.join(" ")); assert.equal(await p.locator(".hc-th .tl-w").count(), 1, "a step that failed has its mark");
    await p.click(".hc-back"); await p.waitForSelector(".cd-bgw-win"); await p.click('[data-bg-tr="ev:b1"]'); await p.waitForSelector("#hcIn"); assert.equal(await p.inputValue("#hcIn"), "Also the");
    await p.click(".hc-stop"); await wait(300); assert.deepEqual(m.stops, [AID]);
  } finally { await s.end(); }
});

test("HT5 a message that can't be sent: the words come back with why; one sent to a helper that had just ended stays, and says so", skip, async () => {
  const s = await open({ width: 390 }), { p, m } = s;
  try {
    await enter(s); m.answer = { error: "It has 20 messages it has not read yet. Wait a moment." }; await p.fill("#hcIn", "One more"); await p.click(".hc-send"); await p.waitForSelector(".hc-err"); assert.match(await p.textContent(".hc-err"), /20 messages/); assert.equal(await p.inputValue("#hcIn"), "One more"); assert.equal(await p.locator(".hc-th > .cd-user:not(.hc-task)").count(), 0); await shot(p, "not-sent-phone");
    m.answer = { error: "It ended before your message.", ended: true }; m.chat = { ...m.chat, rev: "r9", state: "done", canMessage: false, canStop: false }; await p.click(".hc-send"); await p.waitForFunction(() => !document.querySelector(".hc-foot")); assert.match(await p.textContent(".hc-why"), /already ended/); assert.match(await p.textContent(".hc-name p"), /^Finished/);
    const long = await p.evaluate(() => document.querySelector(".hc-log").textContent); assert.ok(long.includes("One more"));
  } finally { await s.end(); }
});

test("HT6 an older machine (no chat in its answer, or none at all): the task and the steps in the same look, in words, and no box", skip, async () => {
  for (const width of [390, 1440]) {
    const s = await open({ width, old: { prompt: TASK, count: 3, steps: [{ tool: "bash", arg: "grep -rln form src" }, { tool: "read_file", arg: "src/a.jsx" }, { tool: "bash", arg: "rm -rf build", refused: "Not allowed here." }] } }), { p } = s;
    try {
      await enter(s); await shot(p, "older-" + (width < 761 ? "phone" : "computer")); assert.match(await p.textContent(".hc-task"), /Find every form/); assert.equal(await p.locator(".hc-th .tl").count(), 1); assert.doesNotMatch(await p.textContent(".hc-th .tl"), /Running rm/, "a refused step never ran"); assert.equal(await p.locator(".hc-foot, .hc-stop").count(), 0); assert.match(await p.textContent(".hc-name p"), /^Running/);
      await p.click(".hc-th .tl-line"); const t = await (async () => { await wait(300); return p.textContent(width < 761 ? ".tl-sheet" : ".hc-th"); })(); assert.match(t, /src\/a\.jsx|a\.jsx/); assert.doesNotMatch(t, /read_file/);
    } finally { await s.end(); }
  }
  // (Kept nowhere: what the chat itself has of a helper it waited for, its steps whole and its answer.)
  const own = [...step("h-s1", "bash", "Ran", "“Check the forms” · ls src", "a.jsx", { parent: "b1" }, { parent: "b1" })], s = await open({ earlier: KEPT, background: false, running: false, status: "done", old: "none", events: [...own, { type: "result", id: "b1", code: 0, output: "Both forms are fine.\n\nagentId: " + AID }] }), { p } = s;
  try {
    await p.click(".cd-bglink"); await p.click("[data-bg-showmenu]"); await p.click('[data-bg-show="finished"]'); await p.click('[data-bg-etr="earlier-1"]'); await p.waitForSelector(".hc-th .tl"); const t = await p.textContent(".hc-log"); assert.match(t, /Both forms are fine\./); assert.doesNotMatch(t, /agentId/); assert.equal(await p.locator(".hc-foot").count(), 0);
    await p.click(".hc-th .tl-line"); await p.click(".hc-th .tl-rh"); assert.match(await p.textContent(".hc-th .tl-in"), /ls src[\s\S]*a\.jsx/);
  } finally { await s.end(); }
});

test("HT7 what a helper wrote and what it was sent are words, never the page's own code; an app's step has its name", skip, async () => {
  const bad = '<img src=x onerror="window.__bad=1">', s = await open({ chat: { title: bad, events: [{ type: "task", text: bad }, { type: "text", text: "Look: " + bad }, { type: "note", text: bad }, { type: "user", text: bad, qid: "qzzz999", state: "read" }, ...app("h-a1", "Linear · list_issues", { state: "open" }, "[]"), ...step("h-b", "bash", "Ran", bad, bad)] } }), { p } = s;
  try { await enter(s); await p.click(".hc-th .tl-line"); await wait(300); assert.equal(await p.evaluate(() => window.__bad), undefined); assert.equal(await p.locator(".hc-win img[src=x]").count(), 0); assert.match(await p.textContent(".hc-th .tl-list"), /Linear/); } finally { await s.end(); }
});

test("HT8 a chat on this computer asks its own app: the transcript with what the page has already, a message, and an app too old for one", async () => {
  const src = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8"), from = src.indexOf("  async function localBackground("), to = src.indexOf("\n  }\n", from) + 4, calls = []; let answer = { ok: true };
  const fn = new Function("localCall", "S", src.slice(from, to) + "\nreturn localBackground;")(async (m, p, body, id) => { calls.push([m, p, body, id]); return { status: 200, body: answer }; }, { project: { id: "p1" } });
  await fn(null, new URLSearchParams("output=" + AID + "&rev=r5"), { id: "p1" }); assert.deepEqual(calls[0].slice(0, 2), ["GET", "/bgout?project=p1&id=" + AID + "&rev=r5"]);
  const send = (b2) => fn({ method: "POST", body: JSON.stringify(b2) }, new URLSearchParams(), { id: "p1" }), msg = { helper: AID, message: "hello", qid: "qabcdef" };
  assert.deepEqual(await send(msg), { status: 200, data: { ok: true } }); assert.deepEqual(calls[1], ["POST", "/wfctl", msg, "p1"]);
  answer = { ok: false, why: "It ended before your message.", ended: true }; assert.deepEqual((await send(msg)).data, { error: "It ended before your message.", ended: true });
  answer = { ok: false, why: "no such workflow" }; assert.equal((await send(msg)).data.error, "This helper can’t get messages in this chat yet.");
});
