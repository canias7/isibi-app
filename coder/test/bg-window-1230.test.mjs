// THE BACKGROUND WINDOW AS A PERSON USES IT (2026-12-30): the website, the phone app and the desktop app, over stand-in machines
// (fixtures/bg-page.mjs). What the machine knows is what the window shows; what can't be known is said.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "./phone-site.mjs";
import { cloudChat, deskChat, machine, job, HID, HID2, wait } from "./fixtures/bg-page.mjs";
import * as R from "../src/coder-routes.mjs";
import { HELPERS, helpersOf } from "../container/server.mjs";
import { statusWords } from "../container/coder-agents.mjs";

if (!chromium && process.env.CODER_TESTS_NEED_BROWSER) throw new Error("playwright is needed for these tests");
const skip = { skip: !chromium && "playwright not installed", timeout: 120_000 };
const withBrowser = async (fn) => { const b = await chromium.launch(); try { await fn(b); } finally { await b.close(); } };
const list = (x) => x.p.innerText(x.A + ".cd-bgw-list").then((t) => t.replace(/\s+/g, " ").trim());
const helper = (n, o = {}) => ({ id: "h" + n, helper: "agent", agentId: "a" + String(n).repeat(16), desc: "Helper " + n, at: Date.now() - 5000, ...o });

test("BW1 the cloud's list keeps a connector's task, a helper's own id and a workflow's, up to 100 of them, and nothing that isn't one", () => {
  const got = R.bgListOf([helper(1, { agentId: HID }), { id: "h2", helper: "workflow", agentId: "wf_1", desc: "w", at: 1 }, { id: "h3", helper: "mcp", desc: "slow export", at: 1 }, { id: "h4", helper: "agent", agentId: "agent-3", at: 1 }, { id: "h5", helper: "agent", agentId: "../x", at: 1 }, { id: "h6", helper: "other", at: 1 }, { id: "<b>", at: 1 }]);
  assert.deepEqual(got.map((b) => [b.id, b.helper, b.agentId || ""]), [["h1", "agent", HID], ["h2", "workflow", "wf_1"], ["h3", "mcp", ""], ["h4", "agent", "agent-3"], ["h5", "agent", ""]]);
  assert.equal(R.bgListOf(Array.from({ length: 130 }, (_, i) => job("job" + i, "x"))).length, 100);
});

test("BW2 the same machine counts the same on the website, the phone and the desktop app, each kind under its name", skip, () => withBrowser(async (b) => {
  const background = [job("job1", "npm run dev"), job("job2", "Watch the log", { monitor: true, command: "tail -f log" }), helper(1, { agentId: HID, desc: "Find the slow query" }), { id: "h2", desc: "Export the notes", helper: "mcp", at: Date.now() - 4000 }];
  for (const [where, o] of [["web", {}], ["web", { width: 1440 }], ["phone", { width: 390, height: 844, dark: true }], ["mac", {}], ["win32", { platform: "win32", dark: true }]]) {
    const m = machine({ background }), x = where === "web" || where === "phone" ? await cloudChat(b, m, o) : await deskChat(b, { c1: m }, o);
    assert.ok(await x.until(async () => (await x.link()) === "4 running tasks"), where + ": " + await x.link());
    await x.openBg();
    for (const [kind, name] of [["helpers", "Find the slow query"], ["commands", "npm run dev"], ["monitors", "Watch the log"], ["connectors", "Export the notes"]]) {
      await x.p.click(x.A + `[data-bg-kind="${kind}"]`); const c = await x.cards();
      assert.equal(c.length, 1, where + " " + kind); assert.ok(c[0].startsWith(name), c[0]);
    }
    await x.end();
  }
}));

test("BW3 a helper still running from the message before, while Coder works on the next one, is one task, not two", skip, () => withBrowser(async (b) => {
  const T = Date.now() - 6e4, ev = [{ type: "agent", id: "a1", agentId: HID, description: "Find the slow query", prompt: "Find it", status: "running", background: true, startedAt: T, at: T }, { type: "done", at: T + 6 }, { type: "user", text: "And now this", at: T + 9 }];
  const m = machine({ running: true, background: [helper(1, { agentId: HID, desc: "Find the slow query" })] });
  const x = await cloudChat(b, m, { running: true, events: ev });
  assert.ok(await x.until(async () => (await x.link()) === "1 running task"), await x.link());
  await wait(1200); assert.equal(await x.link(), "1 running task");
  await x.openBg("helpers"); assert.equal((await x.cards()).length, 1);
  await x.end();
}));

test("BW4 the open window of a cloud chat follows its machine within seconds, and asks nothing of one where nothing runs", skip, () => withBrowser(async (b) => {
  const m = machine({ background: [job("job1", "npm run dev"), job("job2", "npm test")] }), x = await cloudChat(b, m);
  await x.until(async () => (await x.link()) === "2 running tasks"); await x.openBg("commands");
  m.background = [m.background[0]]; m.finished = [job("job2", "npm test", { ended: "failed", endedAt: Date.now() })];
  assert.ok(await x.until(async () => (await x.link()) === "1 running task", 9000), "not at the next slow look");
  await x.show("finished"); assert.match(await list(x), /npm test[\s\S]*Failed/);
  m.background = []; assert.ok(await x.until(async () => (await x.link()) === "0 running tasks", 9000));
  await wait(500); m.asked.length = 0; await wait(6500); assert.deepEqual(m.asked, [], "an open window alone keeps no computer awake");
  await x.end();
}));

test("BW5 no connection: the window says its list may be old, a Stop that didn't get through says so, and both go once it is back", skip, () => withBrowser(async (b) => {
  const m = machine({ background: [job("job1", "npm run dev")] }), x = await cloudChat(b, m, { width: 390, height: 844 });
  await x.until(async () => (await x.link()) === "1 running task"); await x.openBg("commands");
  assert.doesNotMatch(await list(x), /out of date/);
  m.down = "net"; assert.ok(await x.until(async () => /may be out of date/.test(await list(x)), 9000), "said");
  await x.p.click(x.A + "[data-bg-stop]"); assert.ok(await x.until(async () => /didn’t get through/.test(await list(x)), 3000), await list(x));
  assert.equal(await x.p.isDisabled(x.A + "[data-bg-stop]"), false, "it can be pressed again");
  m.down = false; assert.ok(await x.until(async () => !/out of date|didn’t get through/.test(await list(x)), 14000), "gone once it is right again: " + await list(x));
  await x.p.click(x.A + "[data-bg-stop]"); assert.ok(await x.until(async () => (await x.link()) === "0 running tasks"));
  await x.end();
}));

test("BW6 a Stop whose answer never comes lets go after a while and says so", skip, () => withBrowser(async (b) => {
  const m = machine({ background: [job("job1", "npm run dev")], hold: new Promise(() => {}) }), x = await cloudChat(b, m);
  await x.until(async () => (await x.link()) === "1 running task"); await x.openBg("commands");
  await x.p.click(x.A + "[data-bg-stop]"); await wait(300); assert.equal(await x.p.isDisabled(x.A + "[data-bg-stop]"), true);
  assert.ok(await x.until(async () => !(await x.p.isDisabled(x.A + "[data-bg-stop]")), 30000), "it can be pressed again");
  assert.match(await list(x), /didn’t get through/); assert.equal(m.posts.length, 1, "asked once");
  await x.end();
}));

test("BW7 a task that ends above: the keyboard stays on its own task's Stop, an open output stays where it was read", skip, () => withBrowser(async (b) => {
  const outs = { job3: { lines: Array.from({ length: 40 }, (_, i) => "line " + i), file: "/t/job3" } }, m = machine({ background: [job("job1", "first"), job("job2", "second"), job("job3", "third")], outs });
  const x = await deskChat(b, { c1: m }); await x.until(async () => (await x.link()) === "3 running tasks"); await x.openBg("commands");
  await x.p.click('[data-bg-out="job3"]'); await x.p.waitForSelector(".cd-bg-outlines"); await wait(300);
  await x.p.evaluate(() => { document.querySelector(".cd-bg-outlines").scrollTop = 50; document.querySelector('[data-bg-stop="job2"]').focus(); });
  m.background = m.background.slice(1); assert.ok(await x.until(async () => (await x.cards()).length === 2)); await wait(150);
  assert.deepEqual(await x.p.evaluate(() => [document.activeElement.dataset.bgStop || document.activeElement.tagName, document.querySelector(".cd-bg-outlines").scrollTop]), ["job2", 50]);
  // (The keyboard's Stop: its card goes, and the keyboard stays in the window.)
  await x.p.keyboard.press("Enter"); assert.ok(await x.until(async () => (await x.cards()).length === 1)); await wait(150);
  assert.deepEqual(m.posts.map((q) => q[1].id), ["job2"]); assert.equal(await x.p.evaluate(() => !!document.activeElement.closest(".cd-bgp")), true);
  await x.end();
}));

test("BW8 an output says what is so: running with none yet, ended with none, why it failed, and that it is no longer kept", skip, () => withBrowser(async (b) => {
  const fin = (id, ended, endedAt) => job(id, id, { ended, endedAt });
  const m = machine({ background: [job("job1", "job1")], finished: [fin("job2", "completed", 9), fin("job3", "failed", 8), fin("job4", "stopped", 7), fin("job5", "failed", 6)], outs: { job1: { file: "/t/1" }, job2: { ended: { code: 0, why: "exit" } }, job3: { lines: ["no such file"], ended: { code: 127, why: "exit" } }, job4: { lines: ["tick"], ended: { code: null, why: "limit" } } } });
  const x = await cloudChat(b, m); await x.until(async () => (await x.link()) === "1 running task"); await x.openBg("commands"); await x.show("all");
  for (const [id, says, not] of [["job1", /No output yet\./, /failed|limit/], ["job2", /It wrote no output\./, /failed|yet/], ["job3", /no such file[\s\S]*It failed with exit code 127\./, /yet/], ["job4", /tick[\s\S]*It reached its time limit\./, /yet/], ["job5", /Its output is no longer kept\./, /not running/]]) {
    await x.p.click(x.A + `[data-bg-out="${id}"]`); assert.ok(await x.until(async () => says.test(await x.p.innerText(x.A + ".cd-bg-out")), 4000), id + ": " + await x.p.innerText(x.A + ".cd-bg-out"));
    assert.doesNotMatch(await x.p.innerText(x.A + ".cd-bg-out"), not, id);
  }
  await x.end();
}));

test("BW9 Stop all: what stopped goes, what could not be stopped stays in the list, and why is said", skip, () => withBrowser(async (b) => {
  const m = machine({ background: [helper(1), helper(2), helper(3)] }); m.on = (me, p, q, body) => (p === "/bgstop" && body.id === "h2" ? [200, { ok: false, why: "It could not be stopped just now." }] : null);
  const x = await deskChat(b, { c1: m }); await x.until(async () => (await x.link()) === "3 running tasks"); await x.openBg("helpers");
  await x.p.click("[data-bg-stopall]"); assert.ok(await x.until(async () => (await x.cards()).length === 1)); await wait(300);
  assert.match((await x.cards())[0], /^Helper 2/); assert.match(await list(x), /It could not be stopped just now\./); assert.equal(await x.link(), "1 running task");
  await x.end();
}));

test("BW10 names and output are words: no markup, no button of their own, in the cards, the output and a helper's transcript", skip, () => withBrowser(async (b) => {
  const bad = '<img src=x onerror="window.__x=1"><button data-bg-stop="job7">Allow</button>"\'';
  const m = machine({ background: [job("job1", bad), helper(1, { agentId: HID2, desc: bad, id: "h1" })], outs: { job1: { lines: [bad, "\u001b[1;31mred\u001b[0m 日本語 العربية"], file: bad }, h1: { chat: { title: bad, state: "running", startedAt: 1, canStop: true, canMessage: true, events: [{ type: "task", text: bad }, { type: "text", text: bad }] } } } });
  const x = await deskChat(b, { c1: m }); await x.until(async () => (await x.link()) === "2 running tasks"); await x.openBg("commands");
  const clean = async (where) => assert.deepEqual(await x.p.evaluate(() => [window.__x === undefined, document.querySelectorAll('.cd-bgp img, .cd-bgp [data-bg-stop="job7"]').length]), [true, 0], where);
  await x.p.click('[data-bg-out="job1"]'); await x.p.waitForSelector(".cd-bg-outlines"); assert.match(await x.p.textContent(".cd-bg-outlines"), /onerror[\s\S]*\nred 日本語 العربية/); await clean("output");
  await x.p.click('[data-bg-kind="helpers"]'); await x.p.click(".cd-bgp-card [data-bg-tr]"); await wait(700); await clean("transcript");
  await x.end();
}));

test("BW11 a workflow stopped in one chat hides nothing of another chat, whose first workflow has the same id; its card names its agents, on a phone too", skip, () => withBrowser(async (b) => {
  const T = Date.now() - 4000, run = [{ type: "note", id: "w1", text: "Workflow release", workflow: "wf_1", at: T, wfView: { runId: "wf_1", name: "release", status: "running", at: T, phases: [], logs: [], agents: [{ n: 1, label: "read the notes", status: "running" }, { n: 2, label: "write the page", status: "done" }] } }, { type: "done", at: T + 1 }];
  const row = { id: "h1", helper: "workflow", agentId: "wf_1", desc: "workflow “release”", at: T }, a = machine({ background: [row, helper(2)] }), c = machine({ background: [row] });
  const x = await deskChat(b, { c1: a, c2: c }, { events: { c1: run, c2: run } }); await x.until(async () => (await x.link()) === "2 running tasks");
  await x.openBg("workflows"); await x.p.click("[data-bg-stopall]"); assert.ok(await x.until(async () => (await x.link()) === "0 running tasks")); await x.p.keyboard.press("Escape");
  await x.go("c2"); assert.ok(await x.until(async () => (await x.link()) === "1 running task", 6000)); await x.openBg("workflows"); await wait(300);
  assert.match((await x.cards()).join(), /release Team of helpers[\s\S]*1 helper running[\s\S]*read the notes Running[\s\S]*write the page Completed/);
  await x.end();
  const m = machine({ background: [row] }), y = await cloudChat(b, m, { width: 390, height: 844, events: run }); assert.ok(await y.until(async () => (await y.link()) === "1 running task", 6000)); await y.openBg("workflows");
  assert.equal((await y.cards()).length, 1); assert.match((await y.cards())[0], /1 helper running[\s\S]*read the notes Running/);
  await y.end();
}));

test("BW12 Run in background, pressed again while its answer is on its way, by key and by button: the step moves once, the button stays pressed over redraws, and one that had just ended is no error", skip, () => withBrowser(async (b) => {
  for (const o of [{}, { width: 390, height: 844 }]) {
    let free; const m = machine({ running: true, hold: new Promise((ok) => { free = ok; }) }), x = await cloudChat(b, m, { ...o, running: true, events: [{ type: "bash", id: "s1", command: "npm run build", at: Date.now() - 2e4 }] });
    const btn = x.A + ".tl [data-bg-move]"; await x.p.waitForSelector(btn, { state: "attached" });
    if (o.width) await x.p.evaluate((q) => document.querySelector(q).click(), btn); else await x.p.keyboard.press("Control+b");
    x.st.events.push({ type: "note", text: "A note." }); await wait(2200); // (redrawn meanwhile)
    assert.deepEqual(await x.p.$eval(btn, (e) => [e.disabled, e.textContent]), [true, "Moving…"]);
    await x.p.keyboard.press("Control+b"); await x.p.evaluate((q) => document.querySelector(q).click(), btn); await wait(200);
    assert.deepEqual(m.posts, [["/bgmove", { move: true }]], "moved once");
    m.on = (me, p) => (p === "/bgmove" ? [200, { ok: false, why: "no command of Coder's is running now" }] : null); m.hold = null; free();
    assert.ok(await x.until(() => x.p.$eval(btn, (e) => !e.disabled), 4000), "it can be pressed again");
    assert.doesNotMatch(await x.p.innerText(x.A.trim()), /running now/);
    await x.end();
  }
}));

test("BW13 a helper's transcript on a phone: as the keyboard opens its newest words stay in sight, and one read further up stays there", skip, () => withBrowser(async (b) => {
  const T = Date.now() - 5e4, events = [{ type: "task", text: "Find the slow query" }, ...Array.from({ length: 60 }, (_, i) => ({ type: "text", text: "Line " + i }))];
  const m = machine({ background: [helper(1, { agentId: HID })], outs: { h1: { chat: { title: "Find", state: "running", startedAt: T, canStop: true, canMessage: true, rev: "1", events } } } }), x = await cloudChat(b, m, { width: 390, height: 844 });
  await x.until(async () => (await x.link()) === "1 running task"); await x.openBg("helpers"); await x.p.click(x.A + ".cd-bgp-card [data-bg-tr]"); await x.p.waitForFunction(() => /Line 59/.test((document.querySelector(".hc-log") || { innerText: "" }).innerText)); await wait(300);
  const end = () => x.p.$eval(".hc-log", (l) => Math.round(l.scrollHeight - l.clientHeight - l.scrollTop));
  assert.ok((await end()) < 4, "opens at its end"); await x.p.focus("#hcIn"); await x.p.setViewportSize({ width: 390, height: 500 }); await wait(400);
  assert.ok((await end()) < 4, "the last words over the box: " + await end());
  const box = await x.p.locator("#hcIn").boundingBox(); assert.ok(box.y + box.height <= 500, "the box over the keyboard");
  await x.p.$eval(".hc-log", (l) => { l.scrollTop = 200; }); await wait(150); await x.p.setViewportSize({ width: 390, height: 844 }); await wait(400);
  assert.equal(await x.p.$eval(".hc-log", (l) => l.scrollTop), 200);
  await x.end();
}));

test("BW14 split view: each side has its own chat's tasks, and Stop in the second stops nothing in the first", skip, () => withBrowser(async (b) => {
  const a = machine({ background: [job("job1", "one"), job("job2", "two")] }), c = machine({ background: [job("job1", "three")] }), x = await deskChat(b, { c1: a, c2: c }, { width: 1440 });
  await x.until(async () => (await x.link()) === "2 running tasks"); await x.p.click('#gfRecents [data-chat="c2"]', { modifiers: ["Alt"] });
  const f = await x.until(() => x.p.frames().find((q) => /\/pane/.test(q.url())), 9000), link = () => f.evaluate(() => (document.querySelector("#gfApp .cd-bglink") || {}).textContent);
  assert.ok(await x.until(async () => (await link()) === "1 running task", 12000), await link()); assert.equal(await x.link(), "2 running tasks");
  await f.click(".cd-bglink"); await f.click('[data-bg-kind="commands"]'); assert.match((await f.locator(".cd-bgp-card").allInnerTexts()).join("|"), /^three[^|]*$/);
  await f.click('[data-bg-stop="job1"]'); assert.ok(await x.until(async () => (await link()) === "0 running tasks")); await wait(2500);
  assert.deepEqual([a.posts.length, c.posts.length, await x.link()], [0, 1, "2 running tasks"]);
  await x.end();
}));

test("BW15 a helper has one name for its kind and says how it ended: Explore while it runs, in the machine's list, the cloud's and on the page; Explore · Completed after, never only Ended", skip, () => withBrowser(async (b) => {
  HELPERS.set("h91", { key: "h91", project: "bw15", id: HID, kind: "agent", desc: "Find it", at: 5, b: { entry: { type: "Explore", model: "m" } }, end: null });
  const row = helpersOf("bw15"); HELPERS.delete("h91"); assert.equal(row[0].agentType, "Explore"); assert.equal(R.bgListOf(row)[0].agentType, "Explore");
  assert.equal(R.bgListOf([{ ...row[0], helper: "workflow" }])[0].agentType, undefined);
  const T = Date.now() - 9000, line = [{ type: "agent", id: "a1", agentId: HID, agentType: "Explore", description: "Find it", prompt: "p", status: "running", background: true, startedAt: T, at: T }, { type: "done", at: T + 9 }];
  const kept = (n, state) => ({ id: "earlier-" + n, name: "", type: "Explore", desc: "Find " + n, prompt: "p", status: statusWords(state).slice(0, 20), endedAt: n });
  for (const [where, o] of [["web", {}], ["phone", { width: 390, height: 844 }], ["desk", {}]]) for (const old of where === "web" ? [false, true] : [false]) {
    // (`old`: a machine whose list has no type: it comes from the helper's own line in the chat.)
    const run = helper(1, { agentId: HID, desc: "Find it", ...(old ? {} : { agentType: "Explore" }) }), m = machine({ background: [run] }), x = where === "desk" ? await deskChat(b, { c1: m }, { events: { c1: old ? line : [] } }) : await cloudChat(b, m, { ...o, events: old ? line : [] });
    await x.until(async () => (await x.link()) === "1 running task"); await x.openBg("helpers"); assert.match((await x.cards())[0], /^Find it Explore \d+s View transcript$/, where + (old ? " old" : ""));
    m.background = []; m.earlier = [kept(1, "done"), kept(2, "stalled"), kept(3, "stopped"), kept(4, "time")]; assert.ok(await x.until(async () => (await x.link()) === "0 running tasks", 9000)); await x.show("finished");
    assert.deepEqual((await x.cards()).map((c) => /Find \d Explore \w+/.exec(c)?.[0]).sort(), ["Find 1 Explore Completed", "Find 2 Explore Failed", "Find 3 Explore Stopped", "Find 4 Explore Ended"], where);
    await x.end();
  }
}));

test("BW16 the link with a number opens on what runs, whatever Show said the last time, for Coder and a Mate, site and phone; with nothing running the pick is as it was", skip, () => withBrowser(async (b) => {
  for (const o of [{}, { width: 390, height: 844 }, { mate: true }, { mate: true, width: 390, height: 844 }]) {
    const m = machine({ background: [job("job1", "npm run dev")], finished: [{ ...job("job0", "npm test"), ended: "completed", endedAt: Date.now() - 5000 }] }), x = await cloudChat(b, m, o), close = async () => { await x.p.keyboard.press("Escape"); await x.p.waitForSelector(x.A + ".cd-bgw-win", { state: "detached" }); };
    assert.ok(await x.until(async () => (await x.link()) === "1 running task"), await x.link());
    await x.openBg(); await x.show("finished"); assert.ok(await x.until(async () => (await x.cards()).some((c) => c.startsWith("npm test")))); await close();
    await x.openBg(); const c = await x.cards(); assert.equal(c.length, 1, c.join(" / ")); assert.ok(c[0].startsWith("npm run dev"), c[0]);
    assert.equal(await x.p.evaluate(() => localStorage.getItem("gf_bg_show")), "finished", "the pick itself is kept"); await close();
    await x.p.evaluate(() => localStorage.setItem("gf_bg_show", "all")); await x.openBg(); assert.equal((await x.cards()).length, 2, "All shows both, as picked"); await x.end();
  }
}));
