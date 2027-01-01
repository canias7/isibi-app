// A MATE'S OWN BACKGROUND TASKS, ON THE PAGE (2026-12-30): the link over its message box only while something runs, the same window as in Coder's chat,
// "Run in background" for the step it waits for. The website and a phone, over a stand-in machine (fixtures/bg-page.mjs). No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "./phone-site.mjs";
import { cloudChat, machine, job, wait } from "./fixtures/bg-page.mjs";

if (!chromium && process.env.CODER_TESTS_NEED_BROWSER) throw new Error("playwright is needed for these tests");
const skip = { skip: !chromium && "playwright not installed", timeout: 120_000 };
const withBrowser = async (fn) => { const b = await chromium.launch(); try { await fn(b); } finally { await b.close(); } };
const list = (x) => x.p.innerText(x.A + ".cd-bgw-list").then((t) => t.replace(/\s+/g, " ").trim());
const PHONE = { width: 390, height: 844 }, step = (o = {}) => ({ type: "bash", id: "s1", command: "npm run build", at: Date.now() - 2e4, ...o });

test("MP1 the link shows only while something runs, with the right words, follows it within seconds, and a Mate with nothing running is never asked", skip, () => withBrowser(async (b) => {
  for (const o of [{}, PHONE]) {
    const m = machine(), x = await cloudChat(b, m, { ...o, mate: true });
    await wait(1200); assert.equal(await x.link(), null); assert.deepEqual(m.asked, [], "its computer is left alone"); await x.end();
    const n = machine({ background: [job("job1", "npm run dev"), job("job2", "npm test")] }), y = await cloudChat(b, n, { ...o, mate: true });
    assert.ok(await y.until(async () => (await y.link()) === "2 running tasks"), await y.link());
    n.background = n.background.slice(0, 1); n.finished = [job("job2", "npm test", { ended: "failed", endedAt: Date.now(), code: 2, why: "exit" })];
    assert.ok(await y.until(async () => (await y.link()) === "1 running task", 9000), "within seconds");
    n.background = []; const seen = new Set(); assert.ok(await y.until(async () => { const l = await y.link(); seen.add(l); return l === null; }, 9000)); assert.ok(!seen.has("0 running tasks"));
    await wait(400); n.asked.length = 0; await wait(6000); assert.deepEqual(n.asked, []); await y.end();
  }
}));

test("MP2 its window is Coder's: the same place, sizes and colours, light and dark, on the website and on a phone (kinds as icons)", skip, () => withBrowser(async (b) => {
  const m = () => machine({ background: [job("job1", "npm run dev"), job("job2", "Watch the log", { monitor: true, command: "tail -f log" })], outs: { job1: { lines: ["ready"], file: "/t/1" } } });
  const look = (x) => x.p.evaluate((A) => {
    const q = (s) => document.querySelector(A + s), of = (s) => { const e = q(s); if (!e) return s + ": none"; const r = e.getBoundingClientRect(), c = getComputedStyle(e); return [s, Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height), c.backgroundColor, c.color, c.fontSize, c.fontWeight, c.borderRadius, c.borderTopColor, c.position].join(" "); };
    return [".cd-bgp-back", ".cd-bgp", ".cd-bgp-top", ".cd-bgp-title", ".cd-bgp-top .mks-r", ".cd-bgw-nav", '[data-bg-kind="commands"]', '[data-bg-kind="monitors"]', '[data-bg-kind="commands"] .cd-bgw-kname', '[data-bg-kind="commands"] .cd-bgw-n', ".cd-bgw-list", ".cd-bgw-bar", ".cd-bgw-showb", ".cd-bgp-card", ".cd-bgp-name", ".cd-bgp-type", ".cd-bgp-link", ".cd-bgp-stop", ".cd-bg-outlines", ".cd-bg-copy"].map(of);
  }, x.A);
  for (const o of [{}, { dark: true }, PHONE, { ...PHONE, dark: true }]) {
    const got = [];
    for (const mate of [false, true]) {
      const x = await cloudChat(b, m(), { ...o, mate }); await x.until(async () => (await x.link()) === "2 running tasks"); await x.openBg("commands"); await x.p.click(x.A + '[data-bg-out="job1"]'); await x.p.waitForSelector(x.A + ".cd-bg-outlines"); await x.p.mouse.move(1, 1); await wait(500);
      got.push(await look(x));
      // (The link: over the box, and where the box's own words start.)
      const [l, box, txt] = await x.p.evaluate((A) => [".cd-bglink", ".cd-compose", ".cd-compose textarea"].map((s) => { const r = document.querySelector(A + s).getBoundingClientRect(); return [r.left, r.bottom, r.top, r.right]; }), x.A); assert.ok(l[1] <= box[2] + 1 && l[3] < box[3] && Math.abs(l[0] - txt[0]) < 14, JSON.stringify([mate, l, box, txt])); got.at(-1).push("link " + Math.round(l[0] - box[0]) + " " + Math.round(box[2] - l[1]));
      await x.end();
    }
    assert.deepEqual(got[1], got[0], JSON.stringify(o)); assert.ok(!got[0].some((t) => / none$/.test(t)), got[0].join("\n"));
  }
}));

test("MP3 Stop, output, Copy, the finished list and how each ended, a list that may be old, and the words are a Mate's", skip, () => withBrowser(async (b) => {
  const fin = (id, o) => job(id, id, { ended: "failed", endedAt: 9, ...o });
  const m = machine({ background: [job("job1", "npm run dev"), job("job2", "npm test")], finished: [fin("job3", { code: 127, why: "exit" }), fin("job4", { ended: "stopped", why: "coder" })], outs: { job1: { lines: ["one", "two"], file: "/t/1", more: false }, job2: { lines: Array.from({ length: 40 }, (_, i) => "line " + i), file: "/t/2", more: false } } });
  const x = await cloudChat(b, m, { mate: true }); await x.s.ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  await x.until(async () => (await x.link()) === "2 running tasks"); await x.openBg("commands"); const out = () => x.p.innerText(x.A + ".cd-bg-out");
  await x.p.click(x.A + '[data-bg-out="job2"]'); await x.p.waitForSelector(x.A + ".cd-bg-outlines"); assert.doesNotMatch(await out(), /These are the last lines/, "exactly forty is all of it");
  m.outs.job2.more = true; assert.ok(await x.until(async () => /These are the last lines\. Full output: \/t\/2/.test(await out()), 6000));
  await x.p.click(x.A + '[data-bg-out="job1"]'); assert.ok(await x.until(async () => /one\s+two/.test(await out()))); await x.p.click(x.A + ".cd-bg-copy"); assert.ok(await x.until(async () => (await x.p.evaluate(() => navigator.clipboard.readText().catch(() => ""))).trim() === "one\ntwo", 3000));
  await x.p.click(x.A + '[data-bg-stop="job1"]'); assert.ok(await x.until(async () => (await x.link()) === "1 running task")); assert.deepEqual(m.posts, [["/bgstop", { id: "job1" }]]);
  await x.show("finished"); assert.match(await list(x), /job3 [\s\S]*Failed[\s\S]*job4 [\s\S]*Stopped/);
  for (const [id, says] of [["job3", /Its output is no longer kept\.[\s\S]*It failed with exit code 127\./], ["job4", /Its output is no longer kept\.[\s\S]*Rosa stopped it\./]]) { await x.p.click(x.A + `[data-bg-out="${id}"]`); assert.ok(await x.until(async () => says.test(await out()), 4000), await out()); }
  m.down = "net"; assert.ok(await x.until(async () => /may be out of date/.test(await list(x)), 9000)); m.down = false; assert.ok(await x.until(async () => !/out of date/.test(await list(x)), 9000));
  await x.show("running"); for (const k of ["helpers", "workflows", "monitors", "connectors"]) { await x.p.click(x.A + `[data-bg-kind="${k}"]`); const t = await list(x); assert.doesNotMatch(k === "workflows" ? t.replace("Coder has them", "") : t, /Coder|fork|Explore/, k + ": " + t); }
  // (Its last one stopped with the window open: the window stays, the link goes.)
  await x.p.click(x.A + '[data-bg-kind="commands"]'); await x.p.click(x.A + '[data-bg-stop="job2"]'); assert.ok(await x.until(async () => (await x.link()) === null)); assert.equal(await x.p.locator(x.A + ".cd-bgw-win").count(), 1);
  await x.end();
}));

test("MP4 “Run in background” in a Mate's chat, by button and by key: the step moves once; not offered for a step that may not be moved", skip, () => withBrowser(async (b) => {
  for (const o of [{}, PHONE]) {
    const m = machine({ running: true }), x = await cloudChat(b, m, { ...o, mate: true, running: true, events: [step()] }), btn = x.A + "[data-bg-move]"; await x.p.waitForSelector(btn, { state: "attached" });
    if (o.width) await x.p.evaluate((q) => document.querySelector(q).click(), btn); else await x.p.keyboard.press("Control+b");
    await x.p.keyboard.press("Control+b"); await wait(300); assert.deepEqual(m.posts, [["/bgmove", { move: true }]]);
    // (It runs on in the background: the link says so while the Mate goes on working.)
    m.background = [job("job1", "npm run build")]; assert.ok(await x.until(async () => (await x.link()) === "1 running task", 6000), await x.link()); await x.end();
    const n = machine({ running: true }), y = await cloudChat(b, n, { ...o, mate: true, running: true, events: [step({ noBg: true })] }); await wait(500);
    assert.equal(await y.p.locator(y.A + "[data-bg-move]").count(), 0); await y.p.keyboard.press("Control+b"); await wait(200); assert.deepEqual(n.posts, []); await y.end();
  }
}));

test("MP5 Never on the Permissions page, met by a press that came first: why is said in its chat, once, and nothing moved", skip, () => withBrowser(async (b) => {
  const m = machine({ running: true }), why = "“Commands in the background” is set to Never in your Permissions, so nothing was moved."; m.on = (me, p) => (p === "/bgmove" ? [200, { ok: false, why }] : null);
  const x = await cloudChat(b, m, { mate: true, running: true, events: [step()] }); await x.p.waitForSelector(x.A + "[data-bg-move]", { state: "attached" }); await x.p.keyboard.press("Control+b");
  assert.ok(await x.until(async () => (await x.p.innerText(x.A.trim())).includes(why), 4000)); assert.equal(await x.link(), null); await x.end();
}));

test("MP6 a group over a Mate's chat, and a job a Mate handed to Coder: neither shows a task that isn't its own, and the key moves nothing out of sight", skip, () => withBrowser(async (b) => {
  const T = Date.now() - 6e4, card = { type: "coder", at: T + 1, title: "Fix the cart", chat: "c2" };
  const w = machine(), y = await cloudChat(b, w, { mate: true, events: [card, { type: "done", text: "Coder is on it.", at: T + 2 }] }); await wait(900); assert.equal(await y.link(), null); assert.deepEqual(w.asked, []); await y.end();
  const m = machine({ running: true, background: [job("job1", "npm run dev")] }), x = await cloudChat(b, m, { mate: true, running: true, events: [step()] }); assert.ok(await x.until(async () => (await x.link()) === "1 running task"));
  const at = await x.p.locator(x.A + ".cd-bglink").boundingBox(), top = () => x.p.evaluate(([l, t]) => !!document.elementFromPoint(l, t).closest(".cd-bgline"), [at.x + 5, at.y + 5]); assert.equal(await top(), true);
  await x.p.evaluate(() => window.gfMateGroups.open("group-aaaaaaaaaaaa")); await x.p.waitForSelector(".mg"); assert.equal(await top(), false); assert.doesNotMatch(await x.p.innerText(".mg"), /running task/);
  await x.p.keyboard.press("Control+b"); await wait(300); assert.deepEqual(m.posts, []); await x.end();
}));

test("MP7 with the window shut, Coder's chat too: one that ended and the turn that tells of it show within seconds; once nothing runs, its computer is not asked", skip, () => withBrowser(async (b) => {
  for (const mate of [false, true]) {
    const m = machine({ background: [job("job1", "npm run dev")] }), x = await cloudChat(b, m, { mate, events: [{ type: "done", text: "It runs.", at: Date.now() - 5e4 }] }); assert.ok(await x.until(async () => (await x.link()) === "1 running task"));
    m.background = []; m.untold = 1; m.finished = [job("job1", "npm run dev", { ended: "completed", endedAt: Date.now() })];
    assert.ok(await x.until(async () => (await x.link()) === (mate ? null : "0 running tasks"), 8000), "it ended");
    // (The turn that tells of it starts, a moment later.)
    m.running = true; m.untold = 0; x.st.running = true; x.st.events.push({ type: "note", text: "npm run dev ended." }); assert.ok(await x.until(() => x.p.evaluate((A) => document.querySelector(A + "#cdLog").innerText.includes("npm run dev ended."), x.A), 8000), "followed");
    m.running = false; x.st.running = false; x.st.events.push({ type: "done", text: "The site ended.", at: Date.now() }); assert.ok(await x.until(() => x.p.evaluate((A) => document.querySelector(A + "#cdLog").innerText.includes("The site ended."), x.A), 8000));
    await wait(1200); m.asked.length = 0; await wait(6500); assert.deepEqual(m.asked, [], "nothing runs"); await x.end();
  }
}));
