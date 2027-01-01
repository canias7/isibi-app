// A LOCAL CHAT'S TIMED PROMPTS WHEN THE COMPUTER'S TIME ZONE OR CLOCK CHANGES WHILE THE APP IS OPEN (2027-01-01; public/coder.js lcClockMoved): "every day
// at 9" went on with the old place's 9 for its next run, and a clock put back left a repeating prompt silent for as long as it had been ahead.
// The page's own code runs here with a clock of the test's. No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cronState, cronTool, cronResult } from "../container/coder-schedule.mjs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8"), MIN = 60_000, HOUR = 60 * MIN;
function page(now) {
  const from = PAGE.indexOf("  const LCRON = "), to = PAGE.indexOf("  // /resume (previous session) AFTER /clear"), clock = { t: now }, env = { S: { project: null, running: false }, bg: [] };
  const f = new Function("env", "Date0", `
    const S = env.S, LT = new Map(), LT_ENDING = new Map(), LT_SENDING = new Map(), LT_LOOKING = new Map(), GLOOPY = false;
    const Date = class extends globalThis.Date { constructor(...a) { if (a.length) super(...a); else super(Date0.t); } static now() { return Date0.t; } };
    const ltOn = () => false, localSend = () => {}, ltBgTurn = async (id, o) => { env.bg.push({ at: Date0.t, text: o.text }); return true; };
    const note = () => {}, esc = (s) => String(s), draw = () => {}, setInterval = () => 1, clearInterval = () => {};
    ${PAGE.slice(from, to)}
    return { LCRON, lcApply, lcTick };`);
  const P = { ...f(env, clock), env, clock, ran: () => env.bg.map((x) => x.at) };
  /** Minute by minute, as the app's own timer does each second. */
  P.go = async (ms) => { for (const end = clock.t + ms; clock.t < end;) { clock.t += MIN; P.lcTick(); await null; await null; await null; await null; } };
  P.ask = (args) => { const st = cronState({ zone: process.env.TZ }); assert.match(cronTool(st, "cron_create", args, clock.t), /^Scheduled /); P.lcApply("local-1", cronResult(st), ""); };
  return P;
}
const inZone = async (zone, fn) => { const was = process.env.TZ; process.env.TZ = zone; try { await fn(); } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; } };
const hourOf = (t) => new Date(t).getHours();

test("TZ1 after a flight with the app open, every day at 9 is the new place's 9 from the first morning on; a one-time one keeps its moment", () => inZone("America/New_York", async () => {
  for (const [to, days] of [["America/Los_Angeles", 2], ["Europe/London", 2]]) {
    process.env.TZ = "America/New_York"; const P = page(Date.UTC(2027, 0, 5, 20, 0)); // (3 in the afternoon)
    P.ask({ cron: "7 9 * * *", prompt: "read the news" }); await P.go(HOUR);
    process.env.TZ = to; await P.go(days * 24 * HOUR);
    const ran = P.ran(); assert.equal(ran.length, days, to); for (const t of ran) assert.equal(hourOf(t), 9, to + " " + new Date(t));
  }
  process.env.TZ = "America/New_York"; const Q = page(Date.UTC(2027, 0, 5, 20, 0)), at = Date.UTC(2027, 0, 5, 23, 7);
  Q.ask({ cron: "7 18 5 1 *", prompt: "call back", recurring: false }); await Q.go(HOUR); process.env.TZ = "Europe/London"; await Q.go(6 * HOUR); assert.deepEqual(Q.ran(), [at]);
}));

test("TZ2 a clock that was a day ahead and is put right: a repeating prompt goes on from now, and one that is due stays due", () => inZone("America/New_York", async () => {
  const right = Date.UTC(2027, 0, 5, 20, 0), P = page(right + 24 * HOUR); P.ask({ cron: "3 * * * *", prompt: "look" }); await P.go(10 * MIN);
  P.clock.t = right; await P.go(3 * HOUR); assert.equal(P.ran().filter((t) => t < right + 4 * HOUR).length, 3);
  // (One whose minute came and that waits out its delay, and a few seconds back, as a clock kept right by the net: as they were.)
  const Q = page(right); Q.ask({ cron: "3 * * * *", prompt: "look" }); Q.lcTick(); const c = Q.LCRON.get("local-1").crons[0];
  c.fire = c.next + 10 * MIN; const { fire } = c; Q.clock.t = c.next + MIN; Q.lcTick(); process.env.TZ = "Asia/Kolkata"; Q.lcTick(); assert.equal(c.fire, fire); Q.clock.t -= 20_000; Q.lcTick(); assert.equal(c.fire, fire);
}));
