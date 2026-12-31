// TWO TASKS OF ONE NAME ON ONE COMPUTER, OF TWO ACCOUNTS (2026-12-31; scheduled.js, account-data.js): one's Personal and team, or two people. Each task's words
// are in a file named after the task, and the second one's took the place of the first one's: "Morning report" ran with somebody else's instructions.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url), { makeScheduled } = require("../scheduled.js"), { makeAccountData } = require("../account-data.js");

const MIN = 60000, T0 = new Date(2027, 0, 11, 8, 0).getTime(), DAILY = { kind: "daily", time: "09:00" };
function computer() {
  const d = fs.mkdtempSync(join(tmpdir(), "sched-two-")), home = join(d, "home"), a = makeAccountData({ dir: d }), ran = []; fs.mkdirSync(home); let t = T0, s = null;
  // (As main.js does it: another account's own files are brought in, and the list is read again.)
  const as = (who) => { a.use(who); s = makeScheduled({ dataFile: join(d, "scheduled-tasks.json"), home, now: () => t, isTrusted: () => true, deliver: (r) => { ran.push(r.prompt); s.started(r.id, "c" + ran.length); return true; }, notify: () => {}, changed: () => {} }); return s; };
  return { as, ran, home, at: (ms) => { t = ms; }, make: (o) => { const r = s.create({ name: "Morning report", folder: home, schedule: DAILY, ...o }); assert.ok(r.ok, r.error); return r.task; }, end: () => fs.rmSync(d, { recursive: true, force: true }) };
}

test("TP1 the same name in Personal and in the team: each keeps its own words, runs with them, is changed and deleted alone", () => {
  const c = computer(); try {
    c.as("me"); c.make({ prompt: "Read my own mail." }); c.as("my place in the team"); const t = c.make({ prompt: "Read the shop's orders." }); assert.deepEqual([t.name, t.title, t.prompt], ["morning-report", c.as("me").list()[0].title, "Read the shop's orders."], "named the same");
    assert.equal(c.as("me").list()[0].prompt, "Read my own mail."); assert.equal(c.as("my place in the team").list()[0].prompt, "Read the shop's orders.");
    // Changed on one side, the other's stay.
    const s = c.as("me"); s.edit("morning-report", { ...s.list()[0], prompt: "Read my mail and my calendar." }); assert.equal(c.as("my place in the team").list()[0].prompt, "Read the shop's orders."); const q = c.as("my place in the team"); q.edit("morning-report", { ...q.list()[0], prompt: "Read the orders, twice." }); assert.equal(c.as("me").list()[0].prompt, "Read my mail and my calendar.");
    // Run now, on each side.
    const mine = c.as("me"); mine.runNow("morning-report"); const theirs = c.as("my place in the team"); theirs.runNow("morning-report"); assert.equal(c.ran.length, 2); assert.match(c.ran[0], /my mail and my calendar/); assert.match(c.ran[1], /the orders, twice/);
    // Deleted and made again on one side: the other's stay.
    theirs.remove("morning-report"); c.make({ prompt: "Third." }); assert.equal(c.as("me").list()[0].prompt, "Read my mail and my calendar."); assert.equal(c.as("my place in the team").list()[0].prompt, "Third.");
  } finally { c.end(); }
});
test("TP2 three accounts, and a name with a number of its own; the same name twice in one account is refused as ever", () => {
  const c = computer(); try {
    const say = {}; for (const who of ["ana", "ben", "cyn"]) { c.as(who); for (const name of ["Morning report", "Morning report 2", "Morning report 3"]) { say[who + name] = who + " says " + name; c.make({ name, prompt: say[who + name] }); } }
    for (const who of ["ben", "ana", "cyn"]) { const l = c.as(who).list(); assert.deepEqual(l.map((t) => t.prompt), ["Morning report", "Morning report 2", "Morning report 3"].map((n) => say[who + n])); assert.match(c.as(who).create({ name: "morning report", prompt: "x", folder: c.home, schedule: DAILY }).error, /already exists/); }
  } finally { c.end(); }
});
test("TP3 two that shared one file from before: changed, one gets a file of its own", () => {
  const c = computer(); try {
    c.as("me"); c.make({ prompt: "Mine." }); const s = c.as("other"); c.make({ prompt: "Theirs." }); const list = join(c.home, "..", "scheduled-tasks.json"), j = JSON.parse(fs.readFileSync(list, "utf8")); delete j.tasks[0].dir; fs.writeFileSync(list, JSON.stringify(j)); void s;
    const o = c.as("other"); assert.equal(o.list()[0].prompt, "Mine.", "as it was"); o.edit("morning-report", { ...o.list()[0], prompt: "Theirs again." }); assert.equal(c.as("other").list()[0].prompt, "Theirs again."); assert.equal(c.as("me").list()[0].prompt, "Mine.");
  } finally { c.end(); }
});
