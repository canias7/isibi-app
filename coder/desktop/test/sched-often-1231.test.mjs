// A TASK MADE IN WORDS IN A CHAT MAY RUN MORE OFTEN THAN ONCE AN HOUR (the guide); THE FORM MAY CHANGE ITS OTHER SETTINGS (2026-12-31): Save was refused
// with "at most once an hour", though its times were not touched. A new time in the form is still held to that. Nothing is started.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const { makeScheduled } = createRequire(import.meta.url)("../scheduled.js");

test("SF1 every ten minutes, made in a chat: its words, mode and folder can be changed in the form, and its times stay", () => {
  const d = mkdtempSync(join(tmpdir(), "often-")), folder = join(d, "p"); mkdirSync(folder);
  try {
    const s = makeScheduled({ dataFile: join(d, "t.json"), home: join(d, "h"), now: () => Date.UTC(2026, 11, 31, 8), deliver: () => true });
    assert.equal(s.fromChat({ op: "create", folder, args: { taskId: "look", description: "Look", prompt: "Look at it.", cronExpression: "*/10 * * * *" } }).ok, true);
    const was = s.get("look"), next = was.nextRunAt, save = (more) => s.edit("look", { description: was.description, prompt: was.prompt, folder, schedule: was.schedule, mode: was.mode, model: was.model, effort: was.effort, ...more });
    const r = save({ prompt: "Look at it well.", mode: "plan" }); assert.equal(r.error, undefined); assert.equal(r.task.prompt, "Look at it well."); assert.equal(r.task.mode, "plan"); assert.equal(r.task.cron, "*/10 * * * *"); assert.equal(r.task.nextRunAt, next);
    assert.match(save({ schedule: { kind: "custom", cron: "*/5 * * * *" } }).error, /at most once an hour/); assert.equal(save({ schedule: { kind: "custom", cron: "5 9,17 * * *" } }).task.cron, "5 9,17 * * *");
  } finally { rmSync(d, { recursive: true, force: true }); }
});
