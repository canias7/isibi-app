// A MATE'S OWN TASKS ON THIS COMPUTER (2026-12-26; scheduled.js fromChat): several at the same minute, what it is told of them, and a time
// that is no time. No app window, no AI call.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const S = createRequire(import.meta.url)("../scheduled.js"), MIN = 60_000;
function setup() {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "mtd-"))), mates = join(d, "Mate"), shop = join(d, "shop"), clock = { t: new Date(2026, 11, 26, 8, 0).getTime() }, runs = []; mkdirSync(mates); mkdirSync(shop);
  const s = S.makeScheduled({ dataFile: join(d, "t.json"), home: join(d, "h"), now: () => clock.t, deliver: (r) => { runs.push(r); return true; } });
  const ask = (op, args, chat = "local-ana") => s.fromChat({ op, folder: chat ? mates : shop, args, only: !!chat, chat, gloopy: (f) => f === mates });
  /** Minutes go by; each run takes `takes` minutes. */
  const pass = (n, takes = 10) => { for (let i = 0; i < n; i++) { clock.t += MIN; for (const r of runs) if (!r.over && r.at !== undefined && clock.t - r.at >= takes * MIN) { r.over = true; s.ended(r.chat); } s.tick(); for (const r of runs) if (r.at === undefined) { r.at = clock.t; r.chat = (r.gloopy || "c") + "-" + r.id; s.started(r.id, r.chat); } } };
  return { s, runs, clock, ask, pass, done: () => rmSync(d, { recursive: true, force: true }) };
}

test("TD1 six of a Mate's tasks at the same minute all run that day, one after another; another Mate's don't wait for them", () => {
  const x = setup(); try {
    for (let i = 0; i < 6; i++) assert.equal(x.ask("create", { taskId: "job-" + i, prompt: "Do " + i, cronExpression: "0 9 * * *" }).ok, true); assert.equal(x.ask("create", { taskId: "bea", prompt: "Hers", cronExpression: "0 9 * * *" }, "local-bea").ok, true);
    let most = 0; for (let i = 0; i < 150; i++) { x.pass(1); most = Math.max(most, x.runs.filter((r) => !r.over && r.gloopy === "local-ana").length); }
    assert.deepEqual(x.runs.map((r) => r.name).sort(), ["bea", "job-0", "job-1", "job-2", "job-3", "job-4", "job-5"]); assert.equal(most, 1, "one at a time in one conversation"); assert.ok(x.runs.every((r) => !r.catchUp), "waiting its turn is no missed run");
    const notes = x.s.list().flatMap((t) => t.history.filter((h) => h.status === "skipped")); assert.ok(notes.length <= 6, "noted once each: " + notes.length); x.runs.length = 0; x.pass(24 * 60); assert.equal(x.runs.length, 7, "and once the day after");
  } finally { x.done(); }
});

test("TD2 what it is told of its tasks: the whole prompt, so a part of it can be changed, and nothing of folders; Coder's list is as it was", () => {
  const x = setup(); try {
    const long = "Read my mail. ".repeat(40) + "THE END"; const made = x.ask("create", { taskId: "mail", prompt: long, cronExpression: "0 9 * * *", mode: "plan", folder: "/etc" }); assert.equal(made.ok, true, made.error); assert.equal(made.task.mode, "auto");
    const l = x.ask("list", {}).text; assert.match(l, /THE END$/); assert.doesNotMatch(l, /folder/); assert.equal(x.ask("list", {}, "local-bea").text, "No scheduled tasks on this computer yet."); x.ask("create", { taskId: "c", prompt: "p" }, ""); assert.match(x.ask("list", {}, "").text, / · folder .*shop$/);
  } finally { x.done(); }
});

test("TD3 a day with no time, and a day that is not there, are refused in words: never the evening before, or three days late", () => {
  const x = setup(); try {
    for (const [t, re] of [["2027-01-05", /time of day too, like 2027-01-05T09:00:00/], ["2027-02-31T09:00:00", /no such day: 2027-02-31/], ["2025-01-05T09:00:00", /in the future/], ["soon", /not a time/]]) assert.match(x.ask("create", { taskId: "once", prompt: "p", fireAt: t }).error, re);
    assert.equal(x.ask("create", { taskId: "once", prompt: "p", fireAt: "2027-01-05T09:00" }).task.schedule.at, new Date(2027, 0, 5, 9).getTime());
  } finally { x.done(); }
});
