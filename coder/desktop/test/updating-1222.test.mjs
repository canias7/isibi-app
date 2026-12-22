// Damaged and half-written files of the app from before an update (docs/features/updating.md): put aside, never written over.
// The whole move from 0.1.89 is tried with the real apps in updating-live.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { makeScheduled } = require("../scheduled.js"), { makeFolders } = require("../folders.js");
const temp = () => fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "updating-")));
const text = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return null; } };

test("UPD3 scheduled tasks and trusted folders, half written: the app starts, what was there is kept beside it, the new list is whole", () => {
  const d = temp(), tasks = join(d, "scheduled-tasks.json"), folders = join(d, "local-folders.json"), work = join(d, "work"); fs.mkdirSync(work);
  const halfT = '{"tasks":[{"name":"nightly","folder":"', halfF = '[{"path":"/a","trusted":tr';
  fs.writeFileSync(tasks, halfT); fs.writeFileSync(folders, halfF);
  const s = makeScheduled({ dataFile: tasks, home: d }), f = makeFolders({ file: folders, home: d });
  assert.deepEqual(s.list(), []); assert.deepEqual(f.recent(), []);
  const made = s.create({ name: "Weekly", prompt: "Hi", folder: work, schedule: { kind: "manual" } }); assert.ok(!made.error, String(made.error));
  assert.equal(JSON.parse(text(tasks)).tasks.length, 1); assert.equal(text(tasks + ".damaged"), halfT); assert.equal(text(folders + ".damaged"), halfF);
  assert.deepEqual(fs.readdirSync(d).filter((n) => n.endsWith(".part")), []);
});
test("UPD4 a write that stops in the middle leaves the old file whole", () => {
  const d = temp(), file = join(d, "scheduled-tasks.json"), s = makeScheduled({ dataFile: file, home: d });
  s.create({ name: "One", prompt: "Hi", folder: d, schedule: { kind: "manual" } }); const before = text(file); assert.ok(before);
  const real = fs.writeFileSync; fs.writeFileSync = (f, t, o) => { if (String(f).startsWith(file)) { real(f, String(t).slice(0, 20), o); throw new Error("the disk is full"); } return real(f, t, o); };
  try { try { s.create({ name: "Two", prompt: "Hi", folder: d, schedule: { kind: "manual" } }); } catch { /* it says so */ } } finally { fs.writeFileSync = real; }
  assert.equal(text(file), before); assert.equal(makeScheduled({ dataFile: file, home: d }).list().length, 1);
});
test("UPD5 this computer's id damaged, emptied or gone: the copy gives the same one back, so its chats stay on the list", () => {
  const { installId } = require("../local.js"), d = temp(), file = join(d, "desktop-install.json"), id = "ab".repeat(16);
  fs.writeFileSync(file, JSON.stringify({ id })); assert.equal(installId(file), id, "0.1.89's own file, no copy yet");
  for (const bad of ['{"id":"abab', "", "null", null]) { if (bad === null) fs.rmSync(file); else fs.writeFileSync(file, bad); assert.equal(installId(file), id, String(bad)); assert.equal(JSON.parse(text(file)).id, id); }
  fs.writeFileSync(file + ".copy", "x"); assert.equal(installId(file), id); assert.equal(JSON.parse(text(file + ".copy")).id, id);
  // No file given (a test, never the app): an id for this run, nothing written anywhere.
  const here = process.cwd(); process.chdir(d); try { assert.match(installId(undefined), /^[a-f0-9]{32}$/); assert.ok(!fs.existsSync(join(d, "undefined.copy"))); } finally { process.chdir(here); }
});
