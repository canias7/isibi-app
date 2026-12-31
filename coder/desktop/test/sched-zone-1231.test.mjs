// A LAPTOP THAT TRAVELS WITH THE APP OPEN (2026-12-31; desktop/scheduled.js tick): its tasks run at the time of the place it is in now, not of the one
// where the app was started. The computer's zone is made up here: `delete process.env.TZ` is what makes Node look at it again.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const { makeScheduled } = createRequire(import.meta.url)("../scheduled.js");

test("SZ1 a daily task at 9:00, made in New York, runs at 9:00 in Tokyo once the computer is there; a TZ the person set is left alone", () => {
  const real = process.env, was = real.TZ, home = fs.mkdtempSync(path.join(os.tmpdir(), "zone-")); let zone = "America/New_York", clock = Date.UTC(2027, 0, 4, 12, 0, 30); const ran = [];
  try {
    real.TZ = zone; process.env = new Proxy(real, { get: (t, k) => (k === "TZ" ? undefined : t[k]), deleteProperty: (t, k) => { if (k === "TZ") t.TZ = zone; else delete t[k]; return true; } });
    fs.mkdirSync(path.join(home, "shop")); const s = makeScheduled({ dataFile: path.join(home, "tasks.json"), home, isGit: () => false, now: () => clock, deliver: (r) => { ran.push(new Date(r.scheduledFor).toISOString()); return true; } });
    const t = s.create({ name: "morning", description: "Morning", prompt: "Look.", folder: path.join(home, "shop"), schedule: { kind: "daily", time: "09:00" }, mode: "auto" }); assert.ok(!t.error, JSON.stringify(t));
    const hours = (n) => { for (let i = 0; i < n * 60; i++) { clock += 60_000; s.woke(); } };
    hours(24); assert.deepEqual(ran, ["2027-01-04T14:00:00.000Z"]); zone = "Asia/Tokyo"; hours(1); ran.length = 0; hours(48);
    assert.deepEqual(ran, ["2027-01-06T00:00:00.000Z", "2027-01-07T00:00:00.000Z"]);
    process.env = real; real.TZ = "Europe/London"; clock += 60_000; s.woke(); assert.equal(process.env.TZ, "Europe/London");
  } finally { process.env = real; if (was === undefined) delete process.env.TZ; else process.env.TZ = was; fs.rmSync(home, { recursive: true, force: true }); }
});
