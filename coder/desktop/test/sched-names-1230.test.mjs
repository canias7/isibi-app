// A TASK ON THIS COMPUTER NAMED IN ANY LETTERS (2026-12-30; desktop/scheduled.js nameFor): one in Japanese, Russian or Arabic was refused with
// "Give the task a name", though it had one.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const { makeScheduled } = createRequire(import.meta.url)("../scheduled.js");

test("SX1 made with the name as typed, each its own, kept over a restart; the same name twice is refused, and a name of signs only too", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "sx-")), folder = path.join(home, "p"), dataFile = path.join(home, "s.json"); fs.mkdirSync(folder);
  try {
    const o = { dataFile, home, isTrusted: () => true, deliver: () => true, notify: () => {}, now: () => new Date(2026, 11, 30, 8, 0).getTime() }, s = makeScheduled(o);
    const make = (name) => s.create({ name, title: name, prompt: "x", folder, schedule: { kind: "daily", time: "09:00" } });
    const names = ["毎朝の確認", "Ежедневный отчёт", "تقرير", "報告 2", "отчёт 2"], made = names.map(make);
    assert.deepEqual(made.map((r) => r.error || r.task.title), names); assert.equal(new Set(made.map((r) => r.task.name)).size, 5);
    for (const r of made) assert.match(r.task.name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.match(make("毎朝の確認").error, /毎朝の確認 already exists/); assert.match(make("!!!").error, /Give the task a name/);
    assert.match(make("Daily check").task.name, /^daily-check$/); assert.match(make("daily CHECK").error, /daily-check already exists/);
    assert.deepEqual(makeScheduled(o).list().map((t) => t.title).slice(0, 5), names);
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});
