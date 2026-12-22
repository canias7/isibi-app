// FC31 (2026-12-22, privacy): the voice read a folder's memory while that folder's own switch, on the Memory page, was off. The
// page tells the app its switches (when it opens, at each change), and the voice is given memory only when the switch is known to be on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const require = createRequire(import.meta.url), T = require("../voice-tools.js");
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const memo = (forced) => ({ list: () => ({ ok: true, files: { "MEMORY.md": "- PRIVATE-WORDS\n" }, ...(forced === undefined ? {} : { forced: { on: forced } }) }) });

test("VM1 memory goes to the voice only with the folder's switch on; a setting that forces it decides over the switch", () => {
  assert.match(T.memoryText(memo(), "/p", true), /PRIVATE-WORDS/);
  for (const on of [false, undefined, null, "off"]) assert.equal(T.memoryText(memo(), "/p", on), "", String(on));
  assert.equal(T.memoryText(memo(false), "/p", true), "");
  assert.match(T.memoryText(memo(true), "/p", false), /PRIVATE-WORDS/, "as the chats: a project's setting over the switch");
  assert.equal(T.memoryText(memo(), "", true), "");
});
test("VM2 the switches as the page tells them: kept for when Coder is closed, All folders, any spelling on Windows, unknown is off", () => {
  const d = mkdtempSync(join(tmpdir(), "voicemem-")), f = join(d, "voice-memory.json");
  try {
    const s = T.makeMemorySwitch(f, { win: false });
    assert.equal(s.on("/p/a"), false, "never told: not on");
    assert.equal(s.set({ kind: "memory", all: "on", folders: { "/p/a": "off", "/p/b": "on" } }), true);
    const later = () => T.makeMemorySwitch(f, { win: false });
    for (const x of [s, later()]) { assert.equal(x.on("/p/a"), false); assert.equal(x.on("/p/a/"), false); assert.equal(x.on("/p/b"), true); assert.equal(x.on("/p/new"), true); assert.equal(x.on(""), false); }
    s.set({ all: "off", folders: { "/p/b": "on" } });
    assert.equal(later().on("/p/new"), false, "All folders off: a folder never seen starts off"); assert.equal(later().on("/p/b"), true);
    for (const bad of [null, {}, { folders: [] }, { folders: "x" }]) assert.equal(s.set(bad), false);
    assert.equal(s.on("/p/b"), true, "nonsense changes nothing");
    writeFileSync(f, "{nope"); assert.equal(later().on("/p/b"), false, "a broken file: not on");
    // A change that can't be saved: the old file, which may say on, is taken away.
    const gone = []; const w = T.makeMemorySwitch(f, { win: false, fsx: { readFileSync, mkdirSync() {}, writeFileSync() { throw new Error("full"); }, rmSync: (p) => gone.push(p) } });
    w.set({ all: "on", folders: { "/p/b": "off" } }); assert.deepEqual(gone, [f]); assert.equal(w.on("/p/b"), false);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
test("VM3 on Windows a folder's switch is found whatever its letters' case or slashes; off wins", { skip: process.platform !== "win32" ? "Windows paths" : false }, () => {
  const s = T.makeMemorySwitch(join(tmpdir(), "voicemem-none", "x.json"), { win: true, fsx: { readFileSync() { throw new Error("no"); }, mkdirSync() {}, writeFileSync() {}, rmSync() {} } });
  s.set({ all: "on", folders: { "C:\\Users\\Ana\\Shop": "off", "c:/users/ana/shop": "on" } });
  assert.equal(s.on("c:\\users\\ana\\shop\\"), false);
});
test("VM4 wired: the voice's instructions ask the switch, a change during a talk sends them again, and the file is wiped with the rest", () => {
  const m = read("main.js"), page = read("../public/coder.js");
  assert.match(m, /VT\.memoryText\(memo\(\), voiceFolder\(\), memSwitch\(\)\.on\(voiceFolder\(\)\)\)/);
  assert.match(m, /o\.kind === "memory"[^\n]*memSwitch\(\)\.set\(o\)[^\n]*voiceSetTarget\(voiceTarget\.chat, \{ seed: false \}\)/);
  assert.match(read("wipe.js"), /"voice-memory\.json"/);
  assert.match(page, /if \(DESKTOP_VOICE && !GLOOPY\) \{\n    tellMemSwitches\(\);/);
});
