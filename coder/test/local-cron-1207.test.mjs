// A LOCAL CHAT'S SESSION-SCOPED SCHEDULED TASKS (2026-12-07, owner: "we gotta match claude code"). Claude Code's docs:
// scheduled-tasks.md (all), tools-reference.md (CronCreate, CronDelete, CronList, ScheduleWakeup), env-vars.md
// (CLAUDE_CODE_DISABLE_CRON), hooks.md (session_crons).
//   LC1 the tools are a local chat's again (never remote_trigger), in the app's words; the chat's instructions say so.
//   LC2 the runner answers them as Claude Code's: 8-character ids, up to 50, one-shot and recurring, next run, delete by id,
//       a wake-up clamped to 60-3600 s and stop: true ("Pending wakeup cancelled").
//   LC3 CODER_DISABLE_CRON (or CLAUDE_CODE_DISABLE_CRON): cron_create and schedule_wakeup go; list and delete stay while tasks
//       are held; the result says cronOff.
//   LC4 the page's cron times are the runner's (local time), and its jitter is the docs'.
//   LC5 the page keeps and fires them: between turns, waits while busy, no catch-up, a one-shot deletes itself, a recurring
//       one ends after a final run at 30 days, 50 at most, off stops firing, /loop off, Esc cancels a wake-up, /tasks rows.
//   LC6 /loop is a turn through the tools in a local chat (the server's slash turn), its prompt reading loop.md from the folder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LOCAL_OFF_TOOLS, LOCAL_CRON_TOOLS, CODER_TOOLS, localTool, localSystem } from "../container/coder-agent.mjs";
import { CRON_TOOL_NAMES, cronState, cronTool, cronResult, nextCron, jitterMs, LOCAL_CRON_DESCRIPTIONS, scheduledTurn } from "../container/coder-schedule.mjs";
import { cronOffOn, OWNER_CC_NAMES } from "../container/server.mjs";
import { slashTurn } from "../src/coder-routes.mjs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

test("LC1 a local chat has cron_create, cron_delete, cron_list and schedule_wakeup again, in the app's words; never remote_trigger", () => {
  assert.deepEqual([...LOCAL_CRON_TOOLS].sort(), ["cron_create", "cron_delete", "cron_list", "schedule_wakeup"]);
  for (const n of CRON_TOOL_NAMES) assert.equal(LOCAL_OFF_TOOLS.includes(n), n === "remote_trigger", n);
  for (const n of LOCAL_CRON_TOOLS) {
    const t = localTool(CODER_TOOLS.find((x) => x.function.name === n));
    assert.equal(t.function.description, LOCAL_CRON_DESCRIPTIONS[n], n);
    assert.doesNotMatch(t.function.description, /gofarther\.dev|paid model call|survives the machine/, n);
  }
  const cc = localTool(CODER_TOOLS.find((x) => x.function.name === "cron_create")).function;
  assert.match(cc.description, /## Session-scoped/);
  assert.match(cc.description, /When the app opens again, the jobs come back, except one-shot jobs whose time has passed and recurring jobs past their 30 days/); // (since 2026-12-21, the owner's call O1)
  assert.match(cc.description, /up to 50 scheduled tasks at once/);
  assert.match(cc.description, /Recurring tasks auto-expire after 30 days — they fire one final time, then are deleted/);
  assert.match(cc.description, /Avoid the :00 and :30 minute marks/);
  assert.match(cc.parameters.properties.durable.description, /comes back when the desktop app opens again/);
  assert.match(localTool(CODER_TOOLS.find((x) => x.function.name === "schedule_wakeup")).function.description, /Pending wakeup cancelled/);
  const sys = localSystem("You are Coder.", { platform: "darwin", folder: "/Users/ana/shop", git: true, shell: "/bin/zsh" });
  assert.match(sys, /SCHEDULING: cron_create, cron_list and cron_delete schedule prompts in THIS chat/);
  assert.match(sys, /schedule_wakeup paces a self-paced \/loop/);
  assert.doesNotMatch(sys, /you have no scheduling tools/);
});

test("LC2 the runner answers them as Claude Code's: ids, 50 at most, one-shot and recurring, next run, delete, wake-up clamp and stop", () => {
  const now = Date.UTC(2026, 11, 7, 15, 10);
  const st = cronState({ zone: ZONE });
  const a = cronTool(st, "cron_create", { cron: "*/5 * * * *", prompt: "check the deploy" }, now);
  assert.match(a, /^Scheduled [0-9a-f]{8} \(every 5 minutes, session-only\)\. Next run /);
  const b = cronTool(st, "cron_create", { cron: "3 9 8 12 *", prompt: "push the release branch", recurring: false }, now);
  assert.match(b, /It deletes itself after running\./);
  assert.equal(st.adds.length, 2);
  assert.ok(st.adds.every((c) => /^[0-9a-f]{8}$/.test(c.id)));
  assert.equal(st.adds[0].expires, now + 30 * 86400000);
  const list = cronTool(st, "cron_list", {}, now);
  assert.match(list, /next run /);
  assert.equal(JSON.parse(list.split("\n").at(-1)).jobs.length, 2);
  assert.match(cronTool(st, "cron_delete", { id: st.adds[1].id }, now), /^Cancelled job /);
  assert.match(cronTool(st, "cron_delete", { id: "deadbeef" }, now), /^Error: no scheduled job/);
  // 50 at most ("A session can hold up to 50 scheduled tasks at once").
  const full = cronState({ zone: ZONE, crons: Array.from({ length: 50 }, (_, k) => ({ id: k.toString(16).padStart(8, "0"), cron: "7 * * * *", prompt: "p", recurring: true, at: now, next: now + 60000 })) });
  assert.match(cronTool(full, "cron_create", { cron: "* * * * *", prompt: "x" }, now), /already has 50 scheduled tasks/);
  // ScheduleWakeup: clamped to [60, 3600]; stop: true cancels the pending one.
  const w = cronState({ zone: ZONE });
  assert.match(cronTool(w, "schedule_wakeup", { delaySeconds: 10, reason: "build", prompt: "P", noop: false }, now), /clamped to 60-3600 seconds/);
  assert.equal(w.wakeup.at, now + 60000);
  assert.match(cronTool(w, "schedule_wakeup", { stop: true }, now), /^Pending wakeup cancelled\. The loop won't fire again\./);
  assert.deepEqual(cronResult(w).wakeup, { stop: true });
  // A fire's words are a scheduled turn (the machine knows nobody typed it).
  assert.ok(scheduledTurn("(Scheduled task ab12cd34, every 5 minutes.)\n\ncheck the deploy"));
  assert.ok(scheduledTurn("(Self-paced /loop wake-up: all quiet)\n\nP"));
  assert.ok(PAGE.includes("text = '(Scheduled task ' + c.id + ', ' + lcWords(c) + (c.recurring ? '' : ', once') + '.)\\n\\n' + c.prompt;"));
  assert.ok(PAGE.includes("text = '(Self-paced /loop wake-up: ' + String(w.reason || '').slice(0, 200) + ')\\n\\n' + w.prompt;"));
});

test("LC3 CODER_DISABLE_CRON (or Claude Code's name) turns the scheduler off in a local chat", () => {
  assert.equal(cronOffOn({ CODER_DISABLE_CRON: "1" }), true);
  assert.equal(cronOffOn({ CLAUDE_CODE_DISABLE_CRON: "1" }), true);
  assert.equal(cronOffOn({}), false);
  assert.equal(OWNER_CC_NAMES.CLAUDE_CODE_DISABLE_CRON, "CODER_DISABLE_CRON");
  const AG = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.match(AG, /const localCronGone = \(n\) => !!\(schedule && schedule\.off === true\) && LOCAL_CRON_TOOLS\.includes\(n\) && \(\(n !== "cron_list" && n !== "cron_delete"\) \|\| !cronHeld\);/);
  assert.match(AG, /\.\.\.\(isLocal && schedule && schedule\.off === true \? \{ cronOff: true \} : \{\}\)/);
  const SRV = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.match(SRV, /\.\.\.\(LOCAL && cronOffOn\(rawVars\) \? \{ off: true \} : \{\}\)/);
});

// THE PAGE'S PART, run here with the page's own code: from LCRON to lcStop.
function pageCron({ now = Date.now() } = {}) {
  const from = PAGE.indexOf("  const LCRON = "), to = PAGE.indexOf("  // /resume (previous session) AFTER /clear");
  assert.ok(from > 0 && to > from);
  const clock = { t: now };
  const env = { S: { project: null, running: false }, LT: new Map(), LT_ENDING: new Map(), LT_SENDING: new Map(), sent: [], bg: [], notes: [], bgOk: true };
  const fn = new Function("env", "Date0", `
    const S = env.S, LT = env.LT, LT_ENDING = env.LT_ENDING, LT_SENDING = env.LT_SENDING, LT_LOOKING = new Map(), GLOOPY = false;
    const Date = class extends globalThis.Date { constructor(...a) { if (a.length) super(...a); else super(Date0.t); } static now() { return Date0.t; } };
    const ltOn = (id) => !!(S.project && S.project.id === id);
    const localSend = (text, o) => env.sent.push({ text, ...o });
    const ltBgTurn = async (id, o) => { env.bg.push({ id, ...o }); return env.bgOk; };
    const note = (t) => env.notes.push(t);
    const esc = (s) => String(s); const draw = () => {};
    const setInterval = () => 1, clearInterval = () => {};
    ${PAGE.slice(from, to)}
    return { LCRON, lcNext, lcJitter, lcParse, lcSched, lcApply, lcTick, lcRows, lcStop, lcLoopOff, lcEscWake, loopLineHTML };`);
  return { ...fn(env, clock), env, clock };
}

test("LC4 the page's cron times match the runner's (local time), and its jitter is the docs'", () => {
  const P = pageCron();
  const exprs = ["*/5 * * * *", "0 * * * *", "7 * * * *", "0 9 * * *", "0 9 * * 1-5", "30 14 15 3 *", "1,15,30 * * * *", "0 0 1 * 0", "15 10 * * 7", "*/20 8-17 * * 1-5", "59 23 31 12 *"];
  const starts = [Date.UTC(2026, 11, 7, 15, 10, 30), Date.UTC(2026, 2, 7, 9, 59), Date.UTC(2026, 9, 31, 23, 59)];
  for (const e of exprs) for (const s of starts) assert.equal(P.lcNext(e, s), nextCron(e, s, ZONE), e + " after " + new Date(s).toISOString());
  assert.equal(P.lcNext("61 * * * *", starts[0]), null, "not a cron");
  assert.equal(P.lcNext("L * * * *", starts[0]), null, "extended syntax is not supported");
  // Jitter: recurring late by up to half the gap (at most 30 minutes); */5 15 s early; one-shot :00, :15, :30, :45 up to 5 minutes early.
  for (const [cron, recurring] of [["*/10 * * * *", true], ["0 * * * *", true], ["0 9 * * *", true], ["*/5 * * * *", true], ["0 9 8 12 *", false], ["3 9 8 12 *", false], ["30 9 8 12 *", false]]) {
    const id = "9f3a2b1c", next = nextCron(cron, starts[0], ZONE);
    assert.equal(P.lcJitter({ id, cron, recurring }, next), jitterMs(id, cron, next, recurring, ZONE), cron);
  }
  const next = nextCron("0 * * * *", starts[0], ZONE);
  const j = P.lcJitter({ id: "ffffffff", cron: "0 * * * *", recurring: true }, next);
  assert.ok(j >= 0 && j <= 30 * 60000);
  assert.equal(P.lcJitter({ id: "ffffffff", cron: "*/5 * * * *", recurring: true }, next), -15000);
  const once = P.lcJitter({ id: "ffffffff", cron: "0 9 8 12 *", recurring: false }, nextCron("0 9 8 12 *", starts[0], ZONE));
  assert.ok(once <= 0 && once >= -5 * 60000); // (up to 5 minutes early since 2026-12-21, SC7)
});

test("LC5 the page keeps and fires them: between turns, no catch-up, one-shot gone after it runs, 30-day final run, 50 at most, off, /loop off, Esc, /tasks", async () => {
  const t0 = new Date(2026, 11, 7, 10, 2, 0).getTime();
  const P = pageCron({ now: t0 });
  const { env, clock } = P;
  env.S.project = { id: "c1", where: "local" };
  const add = (over) => ({ id: "a1b2c3d4", cron: "*/5 * * * *", prompt: "check the deploy", recurring: true, durable: false, expires: t0 + 30 * 86400000, ...over });
  P.lcApply("c1", { cronAdds: [add(), add({ id: "0badc0de", cron: "3 10 7 12 *", prompt: "push the release", recurring: false })] }, "remind me");
  assert.equal(P.LCRON.get("c1").crons.length, 2);
  // Its tasks go with every turn, for cron_list.
  const sch = P.lcSched("c1");
  assert.deepEqual(sch.crons.map((c) => c.id), ["a1b2c3d4", "0badc0de"]);
  assert.equal(sch.zone, ZONE);
  // /tasks rows: each with its next run, Stop-able.
  const rows = P.lcRows("c1");
  assert.equal(rows.length, 2);
  assert.match(rows[0].when, /^every 5 minutes · next run /);
  assert.match(rows[1].when, /^Dec 7 at 10:03, once · next run /);
  // Nothing due yet.
  P.lcTick(); assert.equal(env.sent.length, 0);
  // 10:03: the one-shot is due ("fires between turns"): it runs and deletes itself.
  clock.t = new Date(2026, 11, 7, 10, 3, 1).getTime();
  P.lcTick();
  assert.equal(env.sent.length, 1);
  assert.equal(env.sent[0].text, "(Scheduled task 0badc0de, Dec 7 at 10:03, once.)\n\npush the release");
  assert.equal(env.sent[0].shown, "push the release");
  assert.deepEqual(P.LCRON.get("c1").crons.map((c) => c.id), ["a1b2c3d4"], "a one-shot deletes itself after firing");
  // Busy: the recurring one comes due while a turn runs; it waits, then fires ONCE (no catch-up for the runs it missed).
  env.S.running = true;
  clock.t = new Date(2026, 11, 7, 10, 22, 0).getTime();
  P.lcTick(); assert.equal(env.sent.length, 1, "waits while Coder works");
  env.S.running = false;
  P.lcTick(); assert.equal(env.sent.length, 2);
  assert.equal(env.sent[1].text, "(Scheduled task a1b2c3d4, every 5 minutes.)\n\ncheck the deploy");
  P.lcTick(); assert.equal(env.sent.length, 2, "once, not once per missed time");
  const c = P.LCRON.get("c1").crons[0];
  assert.ok(c.next > clock.t, "its next run is after now");
  // Off screen: the run goes to that chat in the background; one that could not start is tried again.
  env.S.project = { id: "other", where: "local" };
  clock.t = c.fire + 1000;
  P.lcTick();
  assert.equal(env.bg.length, 1); assert.equal(env.bg[0].id, "c1");
  await new Promise((ok) => setTimeout(ok, 0));
  // 30 days: one final run, then it is gone.
  P.LCRON.get("c1").crons[0].expires = clock.t + 1;
  clock.t = P.LCRON.get("c1").crons[0].fire + 1000;
  P.lcTick();
  assert.equal(env.bg.length, 2, "the final run");
  await new Promise((ok) => setTimeout(ok, 0));
  P.lcTick();
  assert.equal(P.LCRON.has("c1"), false, "then it deletes itself");
  // 50 at most.
  P.lcApply("c2", { cronAdds: Array.from({ length: 60 }, (_, k) => add({ id: k.toString(16).padStart(8, "0") })) }, "");
  assert.equal(P.LCRON.get("c2").crons.length, 50);
  P.lcApply("c2", { cronRemovals: P.LCRON.get("c2").crons.map((x) => x.id) }, "");
  assert.equal(P.LCRON.has("c2"), false);
  // CODER_DISABLE_CRON: held, never fired.
  env.S.project = { id: "c3", where: "local" };
  P.lcApply("c3", { cronOff: true, cronAdds: [add({ id: "c3c3c3c3", cron: "* * * * *" })] }, "");
  clock.t += 5 * 60000; const n = env.sent.length;
  P.lcTick(); assert.equal(env.sent.length, n, "off: nothing fires");
  assert.match(P.lcRows("c3")[0].when, / · off$/);
  P.lcApply("c3", { cronRemovals: ["c3c3c3c3"] }, "");
  // A /loop's task: the line over the box, and /loop off.
  P.lcApply("c3", { cronAdds: [add({ id: "dddddddd" })] }, "/loop 5m check the deploy");
  assert.match(P.loopLineHTML(), /Looping every 5 minutes · next round .*: \/loop 5m check the deploy/);
  P.lcLoopOff("c3");
  assert.equal(env.notes.at(-1), "Loop stopped.");
  assert.equal(P.loopLineHTML(), "");
  // A self-paced loop's wake-up: clamped, fires when due, keeps the loop's name; Esc cancels a pending one.
  P.lcApply("c3", { wakeup: { at: clock.t + 5000, prompt: "P", reason: "waiting on CI", started: clock.t } }, "/loop check CI");
  const w = P.LCRON.get("c3").wake;
  assert.equal(w.at, clock.t + 60000, "at least a minute");
  assert.match(P.lcRows("c3")[0].desc, /^\/loop check CI · waiting on CI$/);
  clock.t += 61000; P.lcTick();
  assert.equal(env.sent.at(-1).text, "(Self-paced /loop wake-up: waiting on CI)\n\nP");
  assert.equal(env.sent.at(-1).shown, "Coder resuming /loop wake-up: waiting on CI");
  P.lcApply("c3", { wakeup: { at: clock.t + 600000, prompt: "P", reason: "idle tick" } }, "(wake)");
  assert.equal(P.LCRON.get("c3").wake.loop, "/loop check CI", "the loop keeps its name");
  assert.equal(P.lcEscWake("c3"), true);
  assert.equal(env.notes.at(-1), "Pending wakeup cancelled");
  assert.equal(P.lcEscWake("c3"), false);
  // CODER_LOOP_KEEPALIVE: a wake-up's run that scheduled nothing gets one more run about 20 minutes later, once.
  P.lcApply("c4", { wakeup: { at: clock.t + 120000, prompt: "Q", reason: "r" } }, "/loop");
  clock.t += 121000; env.S.project = { id: "c4", where: "local" }; P.lcTick();
  P.lcApply("c4", { loopKeepalive: true }, "/loop");
  assert.equal(P.LCRON.get("c4").wake.at, clock.t + 20 * 60000);
  assert.equal(P.LCRON.get("c4").wake.keepalive, true);
  // Stop in /tasks.
  P.lcApply("c5", { cronAdds: [add({ id: "eeeeeeee" })] }, "");
  P.lcStop("c5", { sched: "cron", cronId: "eeeeeeee" });
  assert.equal(P.LCRON.has("c5"), false);
  assert.equal(env.notes.at(-1), "Cancelled job eeeeeeee.");
});

test("LC6 /loop in a local chat is a turn through the tools, as the reference's; Esc on an empty box cancels a wake-up; /tasks lists the tasks", () => {
  const fixed = slashTurn("/loop 5m check the deploy", { local: true });
  assert.match(fixed.text, /Call cron_create once with cron "\*\/5 \* \* \* \*", recurring true/);
  assert.match(fixed.text, /or when the desktop app closes/);
  const self = slashTurn("/loop", { local: true });
  assert.match(self.text, /schedule_wakeup/); assert.match(self.text, /this chat's folder/); assert.doesNotMatch(self.text, /repository/);
  assert.doesNotMatch(slashTurn("/loop", { local: false }).text, /this chat's folder/);
  assert.match(PAGE, /if \(\/\^\\\/\(loop\|proactive\)\\s\+\(off\|stop\|cancel\)\\s\*\$\/i\.test\(t\)\) \{ boxEmpty\(\); lcLoopOff\(S\.project\.id\); return; \}/);
  assert.match(PAGE, /!String\(input\.value \|\| ''\)\.trim\(\) && lcEscWake\(S\.project\.id\)\) \{ e\.preventDefault\(\); S\.escAt = 0; return draw\(\); \}/);
  assert.match(PAGE, /out\.push\(\.\.\.lcRows\(S\.project\.id\)\)/);
  assert.match(PAGE, /if \(row\.local\) \{ lcStop\(id, row\); return draw\(\); \}/);
  assert.match(PAGE, /schedule: lcSched\(p\.id\), [^\n]*\.\.\.more \};/);
  assert.match(PAGE, /lcApply\(run\.id, result, run\.text\);/);
  // The scheduler checks every second.
  assert.match(PAGE, /S\.lcT = setInterval\(lcTick, 1000\)/);
});
