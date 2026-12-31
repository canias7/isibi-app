// TIMED PROMPTS OF A CHAT AROUND THE MINUTE THEY ARE DUE: made in a turn that outlasts them, and a run that could not start.
// The page's own code runs here with a clock of the test's. No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bucketOf } from "./fixtures/cloud-rig.mjs";
import { cronState, cronTool, cronResult, nextCron } from "../container/coder-schedule.mjs";
import { applyCronTurn, readCrons } from "../src/coder-schedules.mjs";
import { addWakeups } from "../src/gloopy-schedules.mjs";
import { checkSchedule } from "../container/gloopy-schedule.mjs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const MIN = 60_000, ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
function page(now) {
  const from = PAGE.indexOf("  const LCRON = "), to = PAGE.indexOf("  // /resume (previous session) AFTER /clear");
  assert.ok(from > 0 && to > from);
  const clock = { t: now }, env = { S: { project: null, running: false }, bg: [], sent: [], bgOk: true };
  const f = new Function("env", "Date0", `
    const S = env.S, LT = new Map(), LT_ENDING = new Map(), LT_SENDING = new Map(), LT_LOOKING = new Map(), GLOOPY = false;
    const Date = class extends globalThis.Date { constructor(...a) { if (a.length) super(...a); else super(Date0.t); } static now() { return Date0.t; } };
    const ltOn = (id) => !!(S.project && S.project.id === id), localSend = (text, o) => env.sent.push({ text, ...o });
    const ltBgTurn = async (id, o) => { env.bg.push({ id, ...o }); return env.bgOk; };
    const note = () => {}, esc = (s) => String(s), draw = () => {}, setInterval = () => 1, clearInterval = () => {};
    ${PAGE.slice(from, to)}
    return { LCRON, lcApply, lcTick, lcNext };`);
  return { ...f(env, clock), env, clock };
}
const settle = () => new Promise((ok) => setTimeout(ok, 5));
/** What a turn that ran the tool at `at` hands back. */
const turn = (args, at) => { const st = cronState({ zone: ZONE }); assert.match(cronTool(st, "cron_create", args, at), /^Scheduled /); return cronResult(st); };

test("HT1 a reminder whose minute passes while the turn that made it still runs goes out as that turn ends, not a year later", async () => {
  const t0 = new Date(2026, 11, 7, 10, 1, 30).getTime(), once = { cron: "3 10 7 12 *", prompt: "look at the build", recurring: false };
  // On this computer.
  const P = page(t0 + 4 * MIN);
  P.lcApply("local-1", turn(once, t0), "remind me in two minutes"); P.lcTick(); await settle();
  assert.equal(P.env.bg.length, 1); assert.match(P.env.bg[0].text, /look at the build$/);
  P.clock.t += 5 * MIN; P.lcTick(); await settle(); assert.equal(P.env.bg.length, 1, "once");
  // In a cloud chat.
  const bucket = bucketOf(), now = t0 + 4 * MIN;
  await applyCronTurn({ CODER_BUCKET: bucket }, bucket, "u1", "e", "c1", turn(once, t0), "", now);
  const d = await readCrons(bucket, "u1", "c1"); assert.equal(d.items.length, 1); assert.ok(d.items[0].next <= now, new Date(d.items[0].next).toISOString());
  // A repeating one: its first time counts too, once, and a machine's wrong clock never makes it older than a day or later than now.
  const Q = page(now); Q.lcApply("local-1", turn({ cron: "0 9 * * *", prompt: "x" }, t0 - 30 * 24 * 60 * MIN), ""); assert.ok(Q.LCRON.get("local-1").crons[0].next > now - 24 * 60 * MIN);
  const R = page(t0); R.lcApply("local-1", { cronAdds: [{ ...turn({ cron: "0 12 * * *", prompt: "x" }, t0).cronAdds[0], at: t0 + 90 * 24 * 60 * MIN }] }, ""); assert.equal(R.LCRON.get("local-1").crons[0].next, new Date(2026, 11, 7, 12, 0).getTime());
});

test("HT2 a repeating prompt that could not start is tried again in a minute, not left out until its next time", async () => {
  const t0 = new Date(2026, 11, 7, 8, 0).getTime(), P = page(t0);
  P.lcApply("local-1", turn({ cron: "0 9 * * *", prompt: "read the news" }, t0), "");
  const c = () => P.LCRON.get("local-1").crons[0], nine = c().next;
  P.clock.t = c().fire + 1000; P.env.bgOk = false; P.lcTick(); await settle();
  assert.equal(P.env.bg.length, 1); assert.equal(c().next, nine); assert.equal(c().fire, P.clock.t + MIN);
  P.lcTick(); await settle(); assert.equal(P.env.bg.length, 1, "not at once");
  P.clock.t += MIN + 1000; P.env.bgOk = true; P.lcTick(); await settle(); assert.equal(P.env.bg.length, 2);
  assert.equal(new Date(c().next).getDate(), 8, "then its next time"); P.clock.t += MIN * 5; P.lcTick(); await settle(); assert.equal(P.env.bg.length, 2);
  // Stopped while it was being started: it stays stopped.
  P.clock.t = c().fire + 1000; P.env.bgOk = false; P.lcTick(); P.LCRON.get("local-1").crons = []; await settle(); assert.equal(P.LCRON.get("local-1").crons.length, 0);
});

test("HT3 a Mate's wake-up whose minute passes while the turn that set it still runs is kept for the next minute, not dropped", () => {
  const now = Date.UTC(2026, 11, 7, 10, 5, 20), at = now - 4 * MIN, data = { items: [], day: "", runs: 0 };
  const w = checkSchedule({ name: "Look again", task: "Look at the page.", time_zone: "Europe/Lisbon", in_minutes: 2 }, at);
  assert.equal(addWakeups(data, [w], now), 1); assert.ok(data.items[0].next > now && data.items[0].next <= now + 2 * MIN); assert.equal(data.items[0].self, true);
});

test("HT4 a day of the month of */1 or 1-31 names every day, so with a weekday it is that weekday, the same in a chat, in the cloud and on the page", () => {
  const P = page(0), from = new Date(2026, 11, 15, 12, 0).getTime(), monday = new Date(2026, 11, 21, 9, 0).getTime(), friday = new Date(2026, 11, 25, 9, 0).getTime();
  for (const f of [(c) => nextCron(c, from, ZONE), (c) => P.lcNext(c, from)]) {
    for (const c of ["0 9 * * 1", "0 9 */1 * 1", "0 9 1-31 * 1"]) assert.equal(f(c), monday, c);
    for (const c of ["0 9 25 * *", "0 9 25 * */1", "0 9 25 * 0-6", "0 9 25 * 1-7"]) assert.equal(f(c), friday, c);
    assert.equal(f("0 9 18 * 1"), new Date(2026, 11, 18, 9, 0).getTime(), "both limited: either one");
  }
});
