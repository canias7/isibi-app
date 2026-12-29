// What's new after an update (2026-12-15; whats-new.js): version compare, first install, over-the-air agent
// updates never show it, the notes loading, and the publish's missing-notes check.
import { fileURLToPath } from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { compareVersions, parseNotes, loadNotes, checkNotes, makeWhatsNew, NOTES_DIR } = require("../whats-new.js");
const HERE = fileURLToPath(new URL("..", import.meta.url));
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

function notesDir(files = { "0.1.51.md": "Fixed: Stop works\n", "0.1.52.md": "# 0.1.52\n\nFixed: Faster answers\nFixed: Commands ask\nNew: This card\nsome other line\n" }) {
  const d = mkdtempSync(join(tmpdir(), "wn-notes-"));
  for (const [n, t] of Object.entries(files)) writeFileSync(join(d, n), t);
  return d;
}
const dataFile = () => join(mkdtempSync(join(tmpdir(), "wn-data-")), "whats-new.json");

test("WN1 versions compare as numbers, not text", () => {
  assert.equal(compareVersions("0.1.9", "0.1.52"), -1);
  assert.equal(compareVersions("0.1.52", "0.1.51"), 1);
  assert.equal(compareVersions("0.2.0", "0.1.99"), 1);
  assert.equal(compareVersions("0.1.52", "0.1.52"), 0);
  assert.equal(compareVersions("junk", "0.0.0"), 0);
});

test("WN2 the notes: only Fixed: and New: lines, grouped; every version newest first", () => {
  assert.deepEqual(parseNotes("Fixed: a\n- New: b\nnew:c\nNot: d\n  fixed :  e  "), { fixed: ["a", "e"], new: ["b", "c"] });
  const d = notesDir({ "0.1.9.md": "New: nine\n", "0.1.52.md": "Fixed: x\n", "0.1.10.md": "Fixed: ten\n", "readme.txt": "Fixed: no", "0.1.11.md": "nothing here\n" });
  assert.deepEqual(loadNotes(d).map((x) => x.version), ["0.1.52", "0.1.10", "0.1.9"]);
  assert.deepEqual(loadNotes(join(d, "missing")), []);
});

test("WN3 first install: no card, the version is saved", () => {
  const f = dataFile();
  const w = makeWhatsNew({ file: f, version: "0.1.52", dir: notesDir() });
  assert.equal(w.pending(), null);
  assert.deepEqual(JSON.parse(readFileSync(f, "utf8")), { lastVersionSeen: "0.1.52" });
});

test("WN4 the version went up: pending (auto: the page opens it once) until shown (Got it); never again", () => {
  const f = dataFile(), dir = notesDir();
  writeFileSync(f, JSON.stringify({ lastVersionSeen: "0.1.51" }));
  const w = makeWhatsNew({ file: f, version: "0.1.52", dir });
  assert.deepEqual(w.pending(), { version: "0.1.52", fixed: ["Faster answers", "Commands ask"], new: ["This card"], auto: true });
  assert.equal(JSON.parse(readFileSync(f, "utf8")).lastVersionSeen, "0.1.51", "not saved until it is shown");
  w.shown();
  assert.equal(JSON.parse(readFileSync(f, "utf8")).lastVersionSeen, "0.1.52");
  assert.equal(w.pending(), null, "a reload of the page in the same launch does not show it again");
  assert.equal(makeWhatsNew({ file: f, version: "0.1.52", dir }).pending(), null, "nor the next launch");
});

test("WN5 not shown when the version is the same or went down; a build with no notes just saves", () => {
  const dir = notesDir();
  const same = dataFile(); writeFileSync(same, JSON.stringify({ lastVersionSeen: "0.1.52" }));
  assert.equal(makeWhatsNew({ file: same, version: "0.1.52", dir }).pending(), null);
  const down = dataFile(); writeFileSync(down, JSON.stringify({ lastVersionSeen: "0.1.60" }));
  assert.equal(makeWhatsNew({ file: down, version: "0.1.52", dir }).pending(), null);
  assert.equal(JSON.parse(readFileSync(down, "utf8")).lastVersionSeen, "0.1.52");
  const none = dataFile(); writeFileSync(none, JSON.stringify({ lastVersionSeen: "0.1.40" }));
  assert.equal(makeWhatsNew({ file: none, version: "0.1.53", dir }).pending(), null);
  assert.equal(JSON.parse(readFileSync(none, "utf8")).lastVersionSeen, "0.1.53");
  // package.json's own 0.1.0 (an unbuilt app) after a real version: lower, no card.
  const dev = dataFile(); writeFileSync(dev, JSON.stringify({ lastVersionSeen: "0.1.52" }));
  assert.equal(makeWhatsNew({ file: dev, version: "0.1.0", dir }).pending(), null);
});

test("WN6 over-the-air agent updates never show it: the app's own version decides, and agent-ota has nothing to do with it", () => {
  const f = dataFile(), dir = notesDir();
  writeFileSync(f, JSON.stringify({ lastVersionSeen: "0.1.52" }));
  // The agent's versions live in <userData>/agent (agent-ota.js); a new one there changes nothing here.
  const agent = join(f, "..", "agent"); mkdirSync(join(agent, "v-2026-12-15"), { recursive: true });
  writeFileSync(join(agent, "current.json"), JSON.stringify({ version: "2026-12-15.1" }));
  assert.equal(makeWhatsNew({ file: f, version: "0.1.52", dir }).pending(), null);
  const main = read("main.js");
  assert.match(main, /makeWhatsNew\(\{ file: path\.join\(app\.getPath\("userData"\), "whats-new\.json"\), version: app\.getVersion\(\), dir: NOTES_DIR \}\)/);
  assert.doesNotMatch(read("agent-ota.js"), /whats-new|whatsNew|news:/);
  assert.doesNotMatch(read("whats-new.js"), /require\("\.\/agent-ota/);
});

test("WN7 all(): the running version and every bundled version newest first", () => {
  const w = makeWhatsNew({ file: dataFile(), version: "0.1.52", dir: notesDir() });
  const a = w.all();
  assert.equal(a.version, "0.1.52");
  assert.deepEqual(a.versions.map((x) => x.version), ["0.1.52", "0.1.51"]);
});

test("WN8 the publish's check: a missing or empty notes file stops it with a clear message", () => {
  const d = notesDir({ "0.1.52.md": "Fixed: x\n", "0.1.53.md": "just words\n" });
  assert.equal(checkNotes(d, "0.1.52"), null);
  assert.match(checkNotes(d, "0.1.54"), /release notes for version 0\.1\.54 are missing\. Add coder\/desktop\/release-notes\/0\.1\.54\.md/);
  assert.match(checkNotes(d, "0.1.53"), /has no lines starting "Fixed:" or "New:"/);
  assert.match(checkNotes(d, "x"), /Not a version number/);
  const bad = spawnSync(process.execPath, ["whats-new.js", "--check", "0.0.999"], { cwd: HERE, encoding: "utf8" });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /::error::The release notes for version 0\.0\.999 are missing/);
  const yml = readFileSync(new URL("../../../.github/workflows/build-desktop.yml", import.meta.url), "utf8");
  const step = yml.indexOf("Check this version's release notes (publish only)");
  assert.ok(step > 0 && step < yml.indexOf("Install the app's packages"), "checked before anything is built");
  assert.match(yml.slice(step, step + 200), /if: \$\{\{ inputs\.publish \}\}\n\s+run: node whats-new\.js --check "0\.1\.\$\{\{ github\.run_number \}\}"/);
});

test("WN9 the build bundles the notes, the repository's notes are well formed, and the page gets them only through the bridge", () => {
  const files = JSON.parse(read("package.json")).build.files;
  assert.ok(files.includes("whats-new.js") && files.includes("release-notes/*.md"));
  const all = readdirSync(NOTES_DIR).filter((n) => n.endsWith(".md"));
  assert.ok(all.length >= 1);
  for (const n of all) assert.equal(checkNotes(NOTES_DIR, n.slice(0, -3)), null, n);
  assert.ok(existsSync(join(NOTES_DIR, "0.1.65.md")));
  const n52 = loadNotes(NOTES_DIR).find((x) => x.version === "0.1.65");
  assert.ok(n52.fixed.length + n52.new.length >= 1 && n52.fixed.length + n52.new.length <= 6);
  for (const t of [...n52.fixed, ...n52.new]) assert.doesNotMatch(t, /Claude|Anthropic|\p{Extended_Pictographic}/u);
  // (The page: public/whats-new.js, through these alone, 2026-12-29; coder/test/whats-new-page-1229.test.mjs.)
  const pre = read("preload.js"), main = read("main.js");
  for (const [k, ch] of [["get", "one:news"], ["all", "one:newsAll"], ["opened", "one:newsOpened"], ["shown", "one:newsShown"]]) { assert.ok(pre.includes(k + ': () => ipcRenderer.invoke("' + ch + '")'), k); assert.ok(main.includes('ipcMain.handle("' + ch + '", oneOnly('), ch); }
});

test("WN10 opened by itself once: not again after a restart, still in the sidebar until it is shown; an older app's saved record carries on", () => {
  const f = dataFile(), dir = notesDir();
  writeFileSync(f, JSON.stringify({ lastVersionSeen: "0.1.51" })); // (as every app before wrote it)
  const w = makeWhatsNew({ file: f, version: "0.1.52", dir }); assert.equal(w.pending().auto, true);
  w.opened(); assert.equal(w.pending().auto, false);
  const again = makeWhatsNew({ file: f, version: "0.1.52", dir }); assert.equal(again.pending().auto, false, "a restart doesn't open it again"); assert.equal(again.pending().version, "0.1.52");
  again.shown(); assert.equal(again.pending(), null);
});
