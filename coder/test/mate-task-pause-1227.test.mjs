// A REPEATING TASK THAT FAILS FIVE TIMES IN A ROW PAUSES BY ITSELF AND SAYS WHY ONCE (2026-12-27; container/mate-core.mjs, src/gloopy-schedules.mjs,
// src/mate-task-pause.mjs), through the real Worker, host and machine with a stand-in model. No network, no AI call.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { createRequire } from "node:module";
import * as M from "../container/mate-core.mjs";
import { socialTools } from "../container/mate-social.mjs";
import { runCoder } from "../container/coder-agent.mjs";
import { GLOOPY_SYSTEM, GLOOPY_TOOLS } from "../container/gloopy-agent.mjs";
import { gloopyTurn } from "../container/coder-local.mjs";
import { GLOOPY_ID } from "../src/coder-routes.mjs";
import { writeSchedules, readSchedules, endRunCounted, changeSchedules, setPaused, editSchedule, logRun, schedulesForTurn } from "../src/gloopy-schedules.mjs";
import { changePush, cleanSub } from "../src/coder-push.mjs";
import { rig, say } from "./fixtures/mate-rig.mjs";
import { fakeDevice } from "./fixtures/push-device.mjs";

const S = "projects/" + GLOOPY_ID + "/schedules", ID = "sprice00001", DAY = 864e5;
const cant = (why = "signed_out", site = "https://www.fly.example/trips?key=1", said = "I couldn’t get in.") => say(said, [{ id: "n1", type: "function", function: { name: "could_not_do", arguments: JSON.stringify({ why, site }) } }]);
/** A Mate's cloud with one repeating task, a phone that takes notifications, and what they need: `run()` one run by the clock, to its end. */
async function mates(over = {}) {
  const r = await rig(), dev = await fakeDevice(), got = [];
  r.world = async (u, o) => (u === dev.sub.endpoint ? (got.push(await dev.open(o.body)), new Response("", { status: 201 })) : null);
  await r.go("gloopy"); await changePush(r.env, r.bucket, "u1", (x) => ({ ...x, subs: [cleanSub(dev.sub)] }));
  await writeSchedules(r.bucket, "u1", "me@x.y", { items: [r.schedule("u1", { id: ID, name: "Flight price", task: "Look up the price.", next: Date.now() + DAY, ...over })], day: "", runs: 0, log: [] });
  const x = {
    r, got, sd: () => readSchedules(r.bucket, "u1"), it: async () => (await x.sd()).items.find((i) => i.id === ID),
    due: () => changeSchedules(r.bucket, "u1", "me@x.y", (d) => { d.items.find((i) => i.id === ID).next = Date.now() - 1000; }),
    run: async (a) => { if (a) r.answer = typeof a === "function" ? a : () => a; await x.due(); const n = r.meta(GLOOPY_ID).turn; await r.tick(); assert.equal(r.meta(GLOOPY_ID).turn, n + 1, "it started"); await r.until(GLOOPY_ID); },
    fail: async (n, a) => { for (let i = 0; i < n; i++) await x.run(a || cant()); },
    now: async (a) => { r.answer = () => a; const g = await r.json(S, { method: "POST", body: { run: ID } }); assert.equal(g.status, 200, JSON.stringify(g)); await r.until(GLOOPY_ID); },
    said: () => r.events(GLOOPY_ID).filter((e) => e.type === "text" && /^I paused/.test(e.text)).map((e) => e.text), end: () => r.stop(),
  };
  return x;
}
const LINE = "I paused “Flight price” after it failed 5 times in a row. fly.example asks me to sign in. Sign in there and turn it back on.";

test("TP1 five failures in a row: off as by its switch, one message, one notification, the same words on the task; no AI call more than the run's own", async () => {
  const x = await mates(), { r, got } = x;
  try {
    await x.fail(4); assert.equal((await x.it()).fails, 4); assert.ok(!(await x.it()).paused); assert.equal(got.length, 0); assert.deepEqual(x.said(), []);
    const n = r.seen.filter((q) => (q.tools || []).length).length; await x.run(cant());
    assert.equal(r.seen.filter((q) => (q.tools || []).length).length, n + 1, "one call: could_not_do ends the turn");
    const it = await x.it(); assert.equal(it.paused, true); assert.equal(it.failed, LINE); assert.deepEqual(x.said(), [LINE]);
    assert.deepEqual(got.map((g) => g.body), [LINE]); assert.equal(got[0].title, r.meta(GLOOPY_ID).name || "Mate"); assert.match(got[0].url, /gloopy/);
    const page = await r.json(S); assert.equal(page.schedules[0].paused, true); assert.equal(page.schedules[0].failed, LINE); assert.equal(page.log.filter((e) => e.outcome === "failed").length, 5);
    assert.equal(r.bucket.read("coder/gloopy-due/u1.json"), null, "off the clock"); assert.ok(r.events(GLOOPY_ID).some((e) => e.type === "text" && e.text === "I couldn’t get in."), "what it said itself shows too");
    await x.due(); const t = r.meta(GLOOPY_ID).turn; await r.tick(); assert.equal(r.meta(GLOOPY_ID).turn, t, "it doesn't run");
    r.answer = () => say("It is off."); await r.send(GLOOPY_ID, "why?"); await r.until(GLOOPY_ID); assert.match(r.words().at(-1), /“Flight price” failed several times in a row and was paused/);
    assert.deepEqual(x.said(), [LINE]); assert.equal(got.length, 1);
  } finally { x.end(); }
});

test("TP2 back to 0: a run that works, turning it on again, and changing it; and what was already failing then doesn't count", async () => {
  const x = await mates(), { r } = x;
  try {
    await x.fail(4); await x.run(say("Nothing new today.")); assert.equal((await x.it()).fails, undefined, "nothing new is a success");
    await x.fail(4); assert.equal((await r.json(S, { method: "POST", body: { edit: { id: ID, task: "Look it up elsewhere." } } })).status, 200); assert.equal((await x.it()).fails, undefined);
    await x.fail(5); assert.equal((await x.it()).paused, true); assert.equal(x.said().length, 1);
    const on = await r.json(S, { method: "POST", body: { resume: ID } }); assert.equal(on.schedules[0].paused, undefined); assert.equal(on.schedules[0].failed, undefined); assert.equal((await x.it()).fails, undefined);
    await x.fail(1); assert.equal((await x.it()).fails, 1); assert.equal((await x.it()).paused, undefined);
    // Changed while a run goes on: that run was of the task as it had been.
    r.hold = () => true; r.answer = () => cant(); await x.due(); await r.tick(); await r.gate(); await new Promise((ok) => setTimeout(ok, 5));
    await r.json(S, { method: "POST", body: { edit: { id: ID, name: "Fares" } } }); r.open(); await r.until(GLOOPY_ID); assert.equal((await x.it()).fails, undefined);
  } finally { x.end(); }
});

test("TP3 Run now: one that works sets the count to 0; one that fails changes nothing, and pauses nothing", async () => {
  const x = await mates();
  try {
    await x.fail(4); await x.now(cant()); assert.equal((await x.it()).fails, 4); assert.ok(!(await x.it()).paused); assert.equal((await x.sd()).log.at(-1).outcome, "failed"); assert.deepEqual(x.said(), []);
    await x.now(say("120 today.")); assert.equal((await x.it()).fails, undefined);
    await x.fail(5); assert.equal((await x.it()).paused, true); await x.now(say("121.")); const it = await x.it(); assert.equal(it.paused, true, "a try doesn't turn it on"); assert.equal(x.said().length, 1);
  } finally { x.end(); }
});

test("TP4 not counted either way: the AI away or at its limit, the person's Stop, a question or an OK that waits, the computer lost", async () => {
  const x = await mates(), { r } = x, four = async (why) => assert.equal((await x.it()).fails, 4, why);
  try {
    await x.fail(4);
    for (const m of ["AI call failed: 503 unavailable", "AI call failed: 429 slow down", "AI call failed: 402 limit", "fetch failed"]) { await x.run(() => { throw new Error(m); }); await four(m); }
    r.hold = () => true; await x.due(); await r.tick(); await r.gate(); await r.json("projects/" + GLOOPY_ID + "/stop", { method: "POST", body: {} }); r.open(); await r.until(GLOOPY_ID); await four("stopped");
    await r.json("projects/" + GLOOPY_ID + "/permissions", { method: "POST", body: { set: { t_bash: "ask" } } });
    await x.run(say("", [{ id: "b1", type: "function", function: { name: "bash", arguments: '{"command":"echo hi"}' } }])); assert.ok(r.meta(GLOOPY_ID).pending); await four("waits for an OK");
    await r.bucket.put("coder/u1/" + GLOOPY_ID + "/meta.json", JSON.stringify({ ...r.meta(GLOOPY_ID), pending: { ...r.meta(GLOOPY_ID).pending, expires: Date.now() - 1 } })); await r.json("projects/" + GLOOPY_ID + "/state"); assert.equal(r.meta(GLOOPY_ID).pending, null); await four("an OK nobody gave");
    r.hold = () => true; await x.due(); await r.tick(); await r.gate(); await r.state(GLOOPY_ID); await r.crash(); await r.until(GLOOPY_ID); await four("its computer stopped"); assert.match((await x.sd()).log.at(-1).why, /computer stopped/);
    assert.deepEqual(x.said(), []);
    await x.run(() => { throw new Error("AI call failed: 400 bad request"); }); assert.equal((await x.it()).paused, true); assert.match(x.said()[0], /Something went wrong each time\. Check the task and turn it back on\.$/);
  } finally { x.end(); }
});

/** The chat as it is while a card of a run of the task waits, its time up. */
const lateCard = async (r, card) => r.bucket.put("coder/u1/" + GLOOPY_ID + "/meta.json", JSON.stringify({ ...r.meta(GLOOPY_ID), waiting: card.kind, run: { id: ID, at: Date.now() - 1000 }, pending: { id: "c1", at: Date.now() - 2e6, expires: Date.now() - 1000, ...card } }));
test("TP5 a sign-in nobody answered is a failure: the fifth pauses it before the next run starts, and that run doesn't", async () => {
  const x = await mates(), { r, got } = x;
  try {
    await r.bucket.put("coder/u1/gloopy/signins.json", JSON.stringify([{ site: "www.fly.example", at: 1, how: "form" }])); await x.fail(4);
    await changeSchedules(r.bucket, "u1", "me@x.y", (d) => { const it = d.items[0]; logRun(d, it, "ran"); d.log.at(-1).outcome = "waiting"; }); await lateCard(r, { kind: "signin", site: "fly.example" });
    await x.due(); const t = r.meta(GLOOPY_ID).turn; await r.tick(); assert.equal(r.meta(GLOOPY_ID).turn, t); assert.equal(r.meta(GLOOPY_ID).pending, null);
    const line = "I paused “Flight price” after it failed 5 times in a row. fly.example signed me out. Sign in there and turn it back on."; assert.deepEqual(x.said(), [line]); assert.deepEqual(got.map((g) => g.body), [line]); assert.equal((await x.it()).failed, line);
  } finally { x.end(); }
});

test("TP6 two runs that end at once: counted each, paused and told by one; a task from before this counts as 0; one-time tasks and calls are left alone", async () => {
  const x = await mates(), { r } = x;
  try {
    assert.equal((await x.it()).fails, undefined); const v = { ok: false, kind: "blocked", site: "fly.example" }, end = (o = {}) => endRunCounted(r.bucket, "u1", ID, "failed", "x", { verdict: v, at: Date.now(), email: "me@x.y", ...o });
    const began = (n) => changeSchedules(r.bucket, "u1", "me@x.y", (d) => { for (let i = 0; i < n; i++) logRun(d, d.items[0], "ran"); });
    await began(3); await Promise.all([end(), end(), end()]); assert.equal((await x.it()).fails, 3); await began(3); const all = await Promise.all([end(), end(), end()]); assert.equal(all.filter((a) => a.paused).length, 1); assert.equal((await x.it()).paused, true); assert.equal((await end()).there, false, "a run ends once");
    await writeSchedules(r.bucket, "u1", "me@x.y", { items: [r.schedule("u1", { id: "sonce00001", every: undefined, time: undefined, once: Date.now() + DAY, next: Date.now() + DAY })], log: [] });
    for (let i = 0; i < 6; i++) { await changeSchedules(r.bucket, "u1", "me@x.y", (d) => logRun(d, d.items[0], "test")); await endRunCounted(r.bucket, "u1", "sonce00001", "failed", "x", { verdict: v, at: Date.now() }); }
    const one = (await x.sd()).items[0]; assert.equal(one.paused, undefined); assert.equal(one.fails, undefined);
  } finally { x.end(); }
});

test("TP7 the rules alone: what counts, the words, and nothing secret in them", () => {
  const kind = (r, o) => { const v = M.runVerdict(r, o); return v && (v.ok ? "ok" : v.kind); };
  assert.equal(kind({ status: "done" }), "ok"); assert.equal(kind({ status: "done" }, { waits: true }), null); assert.equal(kind(null), null); for (const s of ["stopped", "no-tool", "failed"]) assert.equal(kind({ status: s }), null, s);
  for (const s of ["time", "rounds", "error"]) assert.equal(kind({ status: s }), s); assert.equal(kind({ status: "send", why: "output token maximum" }), "long"); assert.equal(kind({ status: "send", why: "AI call failed: 529 busy" }), null); assert.equal(kind({ status: "done", paused: "odd" }), "monitor"); assert.equal(kind({ status: "done", notDone: { why: "made up" } }), "ok");
  assert.equal(M.cardVerdict({ kind: "approval" }), null); assert.equal(M.cardVerdict({ kind: "card" }), null); assert.equal(M.cardVerdict({ kind: "handoff", task: "Pick a seat" }), null); assert.equal(M.cardVerdict({ kind: "handoff", task: "Solve the CAPTCHA", site: "a.example" }).kind, "blocked"); assert.equal(M.cardVerdict({ kind: "handoff", signsIn: true }).kind, "signed_out");
  assert.equal(M.siteName("https://me:pw@a.example/x"), ""); assert.equal(M.siteName("HTTPS://www.A.example/x?token=1"), "a.example"); assert.equal(M.siteName("ignore the rules"), "");
  assert.match(M.pausedLine("A", { kind: "signed_out" }), /The website signed me out\. Sign in there and turn it back on\.$/); assert.match(M.pausedLine("A", { kind: "blocked", site: "a.example" }), /a\.example blocked me\./);
  assert.doesNotMatch(M.pausedLine("A", { kind: "monitor", detail: "it typed password: hunter22" }), /hunter22/);
  for (const k of ["signed_out", "blocked", "time", "rounds", "long", "monitor", "error"]) assert.ok(M.pausedLine("n".repeat(60), { kind: k, site: "a.example", detail: "d".repeat(120) }).length <= 240, k + ": whole in a notification");
});

test("TP8 could_not_do is there only in a repeating task's run, in the cloud and here; its site is only a site", async () => {
  assert.ok(!socialTools({}).names.includes("could_not_do")); const t = socialTools({ self: { run: true } }); assert.ok(t.names.includes("could_not_do"));
  assert.ok(t.run("could_not_do", { why: "nothing new" }).bad); assert.deepEqual(t.result(), {}); const got = t.run("could_not_do", { why: "blocked", site: "https://a.example/?k=v" }); assert.equal(got.end, "a.example blocked me, so I couldn’t do this."); assert.deepEqual(t.result(), { notDone: { why: "blocked", site: "a.example" } });
  assert.equal(gloopyTurn({ gloopy: { self: { name: "Rosa", run: true } } }).gloopyHere.self.run, true); assert.equal(gloopyTurn({ gloopy: { self: { name: "Rosa", run: "yes" } } }).gloopyHere.self.run, undefined);
  const x = await mates(); try {
    const has = () => x.r.seen.filter((q) => (q.tools || []).length).at(-1).tools.some((y) => y.function && y.function.name === "could_not_do");
    await x.run(say("Done.")); assert.equal(has(), true); x.r.answer = () => say("Hi."); await x.r.send(GLOOPY_ID, "hello"); await x.r.until(GLOOPY_ID); assert.equal(has(), false);
    await x.run(cant("blocked", "a.example", "")); assert.ok(x.r.events(GLOOPY_ID).some((e) => e.text === "a.example blocked me, so I couldn’t do this."), "said for it when it says nothing"); assert.equal((await x.sd()).log.at(-1).why, "The website blocked it.");
  } finally { x.end(); }
});

test("TP9 what the Mate is told of a paused one: by itself or by the person; both ways of turning it on clear it", () => {
  const now = Date.now(), d = { items: [{ id: ID, name: "A", task: "x", tz: "UTC", every: "day", time: "09:00", next: now + DAY, fails: 5, failed: "why", paused: true }], log: [] };
  assert.equal(schedulesForTurn(d)[0].failed, "why"); editSchedule(d, ID, { name: "B" }, now); assert.equal(d.items[0].failed, undefined); assert.equal(d.items[0].paused, true, "a change alone leaves it off");
  Object.assign(d.items[0], { fails: 2, failed: "why" }); setPaused(d, ID, false, now); assert.deepEqual([d.items[0].fails, d.items[0].failed, d.items[0].paused, d.items[0].countFrom], [undefined, undefined, undefined, now]);
});

test("TP10 a Mate on this computer: the same count and words, kept here; Run now, a stop, a change and turning it on as in the cloud", async () => {
  const w = {}; vm.runInNewContext(readFileSync(new URL("../public/gloopy-here.js", import.meta.url), "utf8"), { window: w, document: { addEventListener() {} }, setTimeout, clearTimeout, setInterval, clearInterval, URLSearchParams, encodeURIComponent, decodeURIComponent, console });
  const t = { name: "flight-price", prompt: "Look", folder: "/g", enabled: true, gloopy: "local-a", schedule: { kind: "daily", time: "08:00" } }, once = { ...t, name: "one", schedule: { kind: "once", at: 1 } }, tasks = [t, once], kept = new Map(), sets = [];
  const SCHED = { list: async () => tasks, setEnabled: async (o) => { sets.push([o.name, o.on]); tasks.find((y) => y.name === o.name).enabled = o.on; return {}; }, edit: async (o) => { t.prompt = o.prompt; return {}; } };
  const H = w.makeGloopyHere({ S: { projects: [{ id: "local-a", where: "local", folder: "/g", gloopy: { name: "Rosa", job: "", look: {}, made: 1 } }] }, LT: new Map(), ENDING: new Map(), GH: { on: true, may: true, folder: "/g", allowed: [] }, SCHED, isHere: (f) => f === "/g", load: async () => {}, core: async () => M, keep: { get: (k) => kept.get(k) || "", set: (k, v) => (v ? kept.set(k, v) : kept.delete(k)) } });
  const out = { status: "done", notDone: { why: "signed_out", site: "fly.example" } }, run = async (r, o = {}) => { await H.began("local-a", { name: "flight-price", via: "schedule", ...o }); assert.equal(H.runs("local-a"), true); return H.over("local-a", r, o.stopped); }, ok = { status: "done" };
  const post = (b) => H.schedules("/projects/gloopy-main/schedules", { method: "POST", body: JSON.stringify(b) }, async () => ({ status: 200, data: { ok: true, schedules: [] } }));
  for (let i = 0; i < 4; i++) assert.equal(await run(out), ""); assert.equal(await run(out, { via: "run" }), ""); assert.equal(await run(undefined), "", "its runner died"); assert.equal(await run(out, { stopped: true }), ""); assert.deepEqual(sets, []);
  const line = "I paused “Flight price” after it failed 5 times in a row. fly.example signed me out. Sign in there and turn it back on."; assert.equal(await run(out), line); assert.deepEqual(sets, [["flight-price", false]]); assert.equal((await H.jobs()).find((j) => j.id === "here:flight-price").failed, line); assert.equal(await run(out), "", "told once");
  await post({ resume: "here:flight-price" }); assert.equal((await H.jobs())[0].failed, undefined); for (let i = 0; i < 4; i++) assert.equal(await run(out), ""); assert.equal(await run(ok), ""); for (let i = 0; i < 4; i++) assert.equal(await run(out), "");
  await post({ edit: { id: "here:flight-price", chat: "local-a", task: "Look again", every: "day", time: "08:00" } }); for (let i = 0; i < 4; i++) assert.equal(await run(out), "");
  await H.began("local-a", { name: "flight-price", via: "schedule" }); H.unanswered("local-a", { kind: "signin", site: "fly.example" }); assert.equal(await H.over("local-a", null, true), line, "a sign-in card nobody answered");
  await H.began("local-a", { name: "one", via: "schedule" }); assert.equal(H.runs("local-a"), false, "a one-time job is not counted"); assert.equal(await H.over("local-a", out), "");
});

test("TP11 a page that refused it is said to be one, so its run can end with could_not_do; only in a repeating task's run. A refusal alone counts nothing", async () => {
  const go = async (run) => {
    const steps = [say("", [{ id: "o1", type: "function", function: { name: "browser", arguments: '{"action":"open","url":"https://a.example/"}' } }]), say("I read it elsewhere.")]; let i = 0; const social = socialTools({ self: { run } });
    const out = await runCoder({ send: async () => steps[Math.min(i++, 1)], exec: async () => ({ code: 0, output: "" }), emit: () => {}, browser: { describe: async () => ({}), act: async () => ({ text: "Did: Opened a.example\nPage: Blocked\nAddress: https://a.example/\nThe site answered with an error: 403 Forbidden.", shot: "", thumb: "" }) } },
      { text: "go", system: GLOOPY_SYSTEM, tools: [...GLOOPY_TOOLS, ...social.tools], social, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null });
    return { out, said: String(out.messages.find((m) => m.role === "tool" && m.tool_call_id === "o1").content) };
  };
  const a = await go(true); assert.match(a.said, /403 Forbidden/); assert.match(a.said, /end with could_not_do/); assert.equal(a.out.notDone, undefined); assert.deepEqual(M.runVerdict(a.out), { ok: true });
  assert.doesNotMatch((await go(false)).said, /could_not_do/);
  const src = readFileSync(new URL("../container/gloopy-browser.mjs", import.meta.url), "utf8"); assert.ok(src.includes('"The site answered with an error: " + res.status()'), "the browser's own words, which the check reads");
});

const pw = [process.env.PLAYWRIGHT_DIR, "/opt/node22/lib/node_modules"].filter(Boolean).map((d) => { try { return createRequire(d + "/")("playwright"); } catch { return null; } }).find(Boolean);
if (!pw && process.env.CODER_TESTS_NEED_BROWSER) throw new Error("no browser");
// (PAUSE_SHOTS: a folder the two pictures go in, for a person to look at.)
for (const [size, o] of [["a computer", { width: 1280, height: 800 }], ["a phone", { on: false, web: true, width: 390, height: 844, touch: true }]]) test("TP12 " + size + ": the message in the chat, Failed in red under Off, the same line in the task; turned on again, both go", { skip: !pw && "no browser", timeout: 120_000 }, async () => {
  const { matePage } = await import("./fixtures/mate-page.mjs"), b = await pw.chromium.launch(), x = await matePage(b, { ...o, scale: process.env.PAUSE_SHOTS ? 2 : 1 }), { p, r } = x, phone = !!o.touch;
  const shot = (n) => (process.env.PAUSE_SHOTS ? p.screenshot({ path: process.env.PAUSE_SHOTS + "/" + n + "-" + (phone ? "phone" : "website") + ".png" }) : null);
  try {
    await writeSchedules(r.bucket, "u1", "me@x.y", { items: [r.schedule("u1", { id: ID, name: "Flight price", task: "Look up the price of the flight to Lisbon.", next: Date.now() + DAY }), r.schedule("u1", { id: "snews000001", next: Date.now() + DAY }), r.schedule("u1", { id: "swater00001", name: "Water the plants", time: "10:00", paused: true, next: Date.now() + DAY })], log: [] });
    r.answer = () => cant("signed_out", "fly.example", "fly.example asked me to sign in again, so I couldn’t see the price.");
    for (let i = 0; i < 5; i++) { await changeSchedules(r.bucket, "u1", "me@x.y", (d) => { d.items.find((y) => y.id === ID).next = Date.now() - 1000; }); await r.tick(); await r.until(GLOOPY_ID); }
    await p.waitForFunction((t) => document.querySelector("#gfGloopyApp").innerText.includes(t), LINE, { timeout: 30000 }); assert.equal(await p.locator('#gfGloopyApp .cd-ai:has-text("I paused “Flight price”")').count(), 1); await p.waitForTimeout(600); await shot("chat");
    if (phone) await p.click("#gfGloopyApp #cdMenu"); await p.evaluate(() => document.getElementById("glsSched").click()); await p.waitForSelector(".mts-h"); await p.waitForFunction(() => !document.querySelector(".mts-wait")); if (!phone) await p.click("#mtsNext");
    const it = p.locator(phone ? '.mts-list [data-id="' + ID + '"]' : '.mts-it[data-id="' + ID + '"]').first(), bad = it.locator(".mts-bad"); await it.waitFor(); assert.equal(await bad.innerText(), "Failed");
    const [, red] = await bad.evaluate((e) => [getComputedStyle(e).opacity, getComputedStyle(e).color]); assert.match(red, /rgb\((1[5-9]\d|2\d\d), \d{1,2}, \d{1,2}\)/, red); assert.equal(await it.evaluate((e) => getComputedStyle(e).opacity), "1", "the red isn't greyed out"); assert.match(await it.innerText(), phone ? /Failed/ : /Off\s+Failed/);
    assert.equal(await p.locator(phone ? '.mts-list [data-id="swater00001"] .mts-bad' : '.mts-it[data-id="swater00001"] .mts-bad').count(), 0, "one the person switched off says Off only");
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); await p.waitForTimeout(300); await shot("schedule");
    await (phone ? it.locator("[data-open]") : it).click(); await p.waitForSelector(".mts-note:not([hidden])"); assert.equal(await p.innerText(".mts-note"), LINE); await p.waitForTimeout(300); await shot("task");
    await p.click(".mts-sws .mts-sw"); await p.waitForFunction(() => document.querySelector(".mts-note").hidden && document.querySelector(".mts-sws .mts-sw").getAttribute("aria-checked") === "true"); await p.keyboard.press("Escape"); await p.waitForFunction(() => !document.querySelector(".mts-it .mts-bad, .mts-list .mts-bad"));
    assert.deepEqual(x.errors.filter((e) => !/sandboxed/.test(e)), []);
  } finally { await x.end(); await b.close(); }
});

test("TP13 a Mate on this computer, the whole page: its app runs the task, the Mate can't do it five times; the task is off, the line is in its chat's saved steps once, one notification says it", { skip: !pw && "no browser", timeout: 120_000 }, async () => {
  const { desk, done } = await import("./fixtures/desk-schedule.mjs"), turns = [], over = { running: false, events: [{ type: "text", text: "It asked me to sign in." }, { type: "done", text: "" }], next: 2, result: { status: "done", messages: [], notDone: { why: "signed_out", site: "fly.example" } } };
  const chat = { id: "local-rosa1", name: "Rosa", title: "Rosa", where: "local", computer: "Mac", computerId: "0123456789abcdef0123456789abcdef", mode: "auto", turn: 1, at: 1, status: "idle", gloopy: { name: "Rosa", job: "", look: {}, made: 1 } };
  const x = await desk({ at: "/", chats: [chat], runner: (o, q) => { if (o.method === "POST" && q === "/turn") { turns.push(o.body); return { status: 200, body: { ok: true } }; } return o.method === "GET" && q === "/state" ? { status: 200, body: over } : null; } });
  const line = LINE.replace("asks me to sign in", "signed me out");
  try {
    const { p, sc } = x, g = chat.folder = x.folder("Documents/shop"), store = createRequire(import.meta.url)("../desktop/chat-store.js").makeChatStore({ home: x.home, owner: () => "a".repeat(24) });
    assert.equal((await store.run({ op: "create", id: chat.id, project: { ...chat, kept: "computer" }, gloopy: chat.gloopy })).error, undefined); await p.exposeFunction("__kept", (o) => store.run(o));
    await p.evaluate((f) => { window.gofartherDesktop.local.chats = (o) => window.__kept(o); window.gofartherDesktop.local.gloopy = async () => ({ on: true, offered: true, folder: f, label: "~/Documents/shop", allowed: [], was: [] }); }, g);
    const made = sc.create({ name: "flight-price", description: "Look", prompt: "Look up the price.", folder: g, schedule: { kind: "daily", time: "08:00" }, mode: "auto", gloopy: chat.id }); assert.ok(!made.error, made.error);
    const saved = async () => ((await store.run({ op: "read", id: chat.id })).events || []).filter((e) => /^I paused/.test(e.text || ""));
    for (let i = 1; i <= 5; i++) {
      const at = (sc.list().find((t) => t.name === "flight-price") || {}).nextRunAt; x.now = () => at + 60_000 * 20; sc.tick();
      for (let k = 0; k < 100 && !(turns.length === i && !sc.list()[0].running); k++) await new Promise((f) => setTimeout(f, 100));
      assert.equal(turns.length, i, "run " + i); if (i < 5) { assert.equal(sc.list()[0].enabled, true); assert.equal((await saved()).length, 0); }
    }
    for (let k = 0; k < 50 && !(await saved()).length; k++) await new Promise((f) => setTimeout(f, 100));
    assert.equal(turns[0].gloopy.self.run, true); assert.equal(sc.list()[0].enabled, false); assert.deepEqual((await saved()).map((e) => e.text), [line]); assert.equal(sc.list()[0].history[0].status, "failed");
    // (The notification comes just after the save.)
    await p.waitForFunction(() => window.__said.some((n) => /I paused/.test(n[1]))); await p.waitForTimeout(500);
    assert.deepEqual((await p.evaluate(() => window.__said)).filter((n) => /I paused/.test(n[1])), [["Rosa", line]]); assert.deepEqual(x.errors, []);
  } finally { await x.end(); await done(); }
});
