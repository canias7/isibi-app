// MATES RUN IN THE CLOUD (2026-12-28): with the app's switch for Mates on this computer off, as it starts, none is made or works here, their
// tasks start nothing and say why, and what was made before is still there to read, open and delete. Real files in temp folders.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url), { isOn, makeGloopyHome, ENDED } = require("../gloopy-home.js"), { makeScheduled } = require("../scheduled.js");
const room = () => { const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "held-"))), docs = path.join(home, "Documents"); fs.mkdirSync(docs); return { home, docs, make: (on) => makeGloopyHome({ file: path.join(home, "f.json"), home, documents: () => docs, on }), done: () => fs.rmSync(home, { recursive: true, force: true }) }; };

test("HD1 off as it starts: no folder is made; one made before keeps its folder, its files and what is in it", () => {
  const r = room(); try {
    assert.equal(isOn({}), false); assert.equal(isOn({ env: { GOFARTHER_GLOOPY_LOCAL: "1" } }), true);
    const fresh = r.make(false).view(); assert.deepEqual([fresh.on, fresh.folder], [false, ""]); assert.deepEqual(fs.readdirSync(r.docs), []);
    const f = r.make(true).ensure(); fs.writeFileSync(path.join(f, "a.txt"), "mine"); const off = r.make(false), v = off.view(); assert.deepEqual([v.on, v.folder], [false, f]); assert.equal(off.is(f), true);
    assert.deepEqual(off.files().files.map((x) => x.file), ["a.txt"]); assert.equal(off.fileAt("a.txt"), path.join(f, "a.txt")); assert.equal(fs.readFileSync(path.join(f, "a.txt"), "utf8"), "mine");
  } finally { r.done(); }
});
test("HD2 its tasks: none starts at its time or by Run now, each says why and stays as it was; Coder's run as before; with the switch on again they run", async () => {
  const r = room(), at = { t: new Date(2026, 11, 28, 8, 0).getTime() }, ran = []; let on = true; try {
    const mate = path.join(r.docs, "Mate"), work = path.join(r.home, "work"); fs.mkdirSync(mate); fs.mkdirSync(work);
    const s = makeScheduled({ dataFile: path.join(r.home, "t.json"), home: r.home, now: () => at.t, deliver: (x) => { ran.push(x.task ? x.task.name : x.name); return true; }, held: (t) => (!on && t.folder === mate ? ENDED : "") });
    for (const [name, folder] of [["mates-news", mate], ["coders-news", work]]) { const x = s.create({ name, description: name, prompt: "Read the news", folder, schedule: { kind: "daily", time: "09:00" }, mode: "auto" }); assert.ok(!x.error, JSON.stringify(x)); }
    const one = (n) => s.list().find((t) => t.name === n), before = fs.readFileSync(path.join(r.home, "t.json"), "utf8");
    on = false; assert.equal(one("mates-news").held, ENDED); assert.equal(one("mates-news").nextRunAt, null); assert.equal(one("mates-news").enabled, true); assert.ok(!one("coders-news").held); assert.ok(one("coders-news").nextRunAt > at.t);
    assert.equal(s.runNow("mates-news").error, ENDED); assert.equal(fs.readFileSync(path.join(r.home, "t.json"), "utf8"), before, "nothing of it is changed");
    at.t += 90 * 60000; await s.tick(); assert.equal(ran.length, 1); assert.equal(one("mates-news").history.length, 0); assert.equal(one("coders-news").history.length, 1);
    on = true; assert.ok(one("mates-news").nextRunAt > 0); assert.ok(s.runNow("mates-news").ok); assert.equal(ran.length, 2);
    on = false; assert.equal(s.remove("mates-news").ok, true, "it can be deleted"); s.stop();
  } finally { r.done(); }
});
test("HD3 the app: work for one is refused in the same words, the page is told, and the check before a password is this computer's own or none", () => {
  const read = (f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8"), main = read("main.js");
  assert.match(read("local.js"), /gloopy\.on\(\) !== true\) throw new Error\(require\("\.\/gloopy-home\.js"\)\.ENDED\)/); assert.match(ENDED, /^Mates run in the cloud now/);
  assert.match(main, /held: \(t\) => \(!GLOOPY_LOCAL && \(t\.gloopy \|\| gloopyHome\(\)\.is\(t\.folder\)\) \? GH\.ENDED : ""\)/);
  const check = main.slice(main.indexOf('ipcMain.handle("person:check"'), main.indexOf('ipcMain.handle("person:check"') + 500); assert.match(check, /allowed\(/); assert.match(check, /canPromptTouchID/); assert.match(check, /if \(!has\) return \{ has: false, ok: false \}/); assert.doesNotMatch(check, /password:/);
});
