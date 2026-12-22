// KEEP CHATS FOR, ON THIS COMPUTER (2026-12-19; chat-retention.js; the Worker's side: coder/test/retention-1219.test.mjs).
//  CR1 the chats the server deleted: their own files in every project folder go at once; memory, project.json,
//      worktree-chats.json, ~/.coder/settings.json, CODER.md, rules and plugins stay; other chats' files stay.
//  CR2 the age sweep: a chat no longer on the account whose files are older than the cutoff goes; a newer one stays; one still
//      on the account stays; one with a runner open (working or waiting on you) stays; a pinned one stays.
//  CR3 before the first-time notice is answered nothing goes by age; Forever never deletes; a call without the list sweeps
//      nothing by age; the sweep as the app starts uses the last setting; the main process and the bridge are wired.
// All in a temporary home folder; nothing real is touched.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, utimesSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { makeChatRetention, chatsIn, DAY_MS } = require("../chat-retention.js");

const NOW = Date.UTC(2026, 11, 19, 12);
function home() {
  const h = mkdtempSync(join(tmpdir(), "coder-ret-")), scratch = mkdtempSync(join(tmpdir(), "coder-scr-"));
  const p1 = join(h, ".coder", "projects", "-Users-ana-shop"), p2 = join(h, ".coder", "projects", "-Users-ana-blog");
  for (const p of [p1, p2]) for (const d of ["memory", "checkpoints", "background", "git"]) mkdirSync(join(p, d), { recursive: true });
  const w = (f, t = "x") => { mkdirSync(join(f, ".."), { recursive: true }); writeFileSync(f, t); };
  // Kept whatever happens.
  w(join(p1, "memory", "MEMORY.md"), "- remember\n"); w(join(p1, "project.json"), "{}"); w(join(p1, "worktree-chats.json"), "{}");
  w(join(h, ".coder", "settings.json"), "{}"); w(join(h, ".coder", "CODER.md"), "be brief"); w(join(h, ".coder", "rules", "a.md"), "rule");
  w(join(h, ".coder", "plugins", "lint", "plugin.json"), "{}");
  // A chat's own files.
  const chat = (p, id) => {
    w(join(p, id + ".earlier.json"), "{}"); w(join(p, id + ".plan.json"), "{}");
    for (const d of [".agents", ".out", ".seen", ".plans"]) w(join(p, id + d, "f"));
    w(join(p, "checkpoints", id, "index.json"), "{}"); w(join(p, "checkpoints", id, "blobs", "ab"));
    w(join(p, "background", id, "out.log")); w(join(p, "git", id + ".setup-last"));
    w(join(scratch, id, "tmp.txt"));
  };
  for (const id of ["local-old1", "local-old2", "local-new1", "local-run1", "local-pin1", "local-kept1"]) chat(p1, id);
  chat(p2, "local-old1");
  return { h, p1, p2, scratch, chat };
}
/** Every path under `dir`, with its own time set to `t` (seconds). */
function age(dir, id, t) {
  const at = t / 1000;
  const touch = (f) => { try { utimesSync(f, at, at); } catch { /* gone */ } };
  for (const p of [join(dir)]) {
    for (const n of readdirSync(p)) if (n.startsWith(id + ".")) { touch(join(p, n)); try { for (const m of readdirSync(join(p, n))) touch(join(p, n, m)); } catch { /* a file */ } }
    for (const d of ["checkpoints", "background"]) { const f = join(p, d, id); if (existsSync(f)) { touch(f); for (const m of readdirSync(f)) touch(join(f, m)); } }
    for (const n of readdirSync(join(p, "git"))) if (n.startsWith(id + ".")) touch(join(p, "git", n));
  }
}
const ownFiles = (p, id) => [...readdirSync(p).filter((n) => n.startsWith(id + ".")), ...["checkpoints", "background"].filter((d) => existsSync(join(p, d, id))), ...readdirSync(join(p, "git")).filter((n) => n.startsWith(id + "."))];
const keptAll = (h, p1) => {
  assert.equal(readFileSync(join(p1, "memory", "MEMORY.md"), "utf8"), "- remember\n");
  for (const f of [join(p1, "project.json"), join(p1, "worktree-chats.json"), join(h, ".coder", "settings.json"), join(h, ".coder", "CODER.md"), join(h, ".coder", "rules", "a.md"), join(h, ".coder", "plugins", "lint", "plugin.json")]) assert.ok(existsSync(f), f);
};

test("CR1 chats the server deleted: their own files go at once, in every project; nothing else does", () => {
  const { h, p1, p2, scratch } = home();
  const r = makeChatRetention({ file: join(h, "ud", "chat-retention.json"), home: h, scratchRoot: scratch, now: () => NOW });
  assert.deepEqual([...chatsIn(p1)].sort(), ["local-kept1", "local-new1", "local-old1", "local-old2", "local-pin1", "local-run1"]);
  const out = r.apply({ keep: 30, asked: true, known: ["local-new1", "local-run1", "local-pin1", "local-kept1", "local-old2"], deleted: ["local-old1"], pinned: [] });
  assert.deepEqual(out.forgot, ["local-old1"]);
  assert.deepEqual(ownFiles(p1, "local-old1"), []); assert.deepEqual(ownFiles(p2, "local-old1"), []);
  assert.equal(existsSync(join(scratch, "local-old1")), false);
  assert.equal(ownFiles(p1, "local-old2").length, 9, "another chat's files stay");
  keptAll(h, p1);
  // A bad id is never a path.
  assert.equal(r.forgetOne("../memory"), 0); assert.equal(r.forgetOne("memory"), 0);
  keptAll(h, p1);
});

test("CR2 the age sweep: gone from the account and older than the cutoff; never newer, still listed, open on this computer or pinned", () => {
  const { h, p1, p2, scratch, chat } = home();
  const old = NOW - 40 * DAY_MS, recent = NOW - 5 * DAY_MS;
  for (const id of ["local-old1", "local-old2", "local-run1", "local-pin1", "local-kept1"]) age(p1, id, old);
  // (local-old1 also has files in a second project, still recent: the chat's newest file counts, so it stays for now.)
  assert.deepEqual(makeChatRetention({ file: join(h, "ud0", "r.json"), home: h, scratchRoot: scratch, running: () => ["local-run1"], now: () => NOW }).apply({ keep: 30, asked: true, known: ["local-kept1"], pinned: ["local-pin1"] }).forgot, ["local-old2"]);
  for (const id of ["local-old1"]) age(p2, id, old);
  chat(p1, "local-old2"); age(p1, "local-old2", old);
  age(p1, "local-new1", recent);
  const r = makeChatRetention({ file: join(h, "ud", "chat-retention.json"), home: h, scratchRoot: scratch, running: () => ["local-run1"], now: () => NOW });
  const out = r.apply({ keep: 30, asked: true, known: ["local-kept1"], deleted: [], pinned: ["local-pin1"] });
  assert.deepEqual(out.forgot.sort(), ["local-old1", "local-old2"]);
  assert.deepEqual(ownFiles(p2, "local-old1"), []);
  assert.equal(ownFiles(p1, "local-new1").length, 9, "newer than 30 days");
  assert.equal(ownFiles(p1, "local-kept1").length, 9, "still on the account");
  assert.equal(ownFiles(p1, "local-run1").length, 9, "a runner open on this computer");
  assert.equal(ownFiles(p1, "local-pin1").length, 9, "pinned");
  keptAll(h, p1);
  // 7 days: the recent one (5 days) still stays; at 1 day older than 7 it goes.
  age(p1, "local-new1", NOW - 8 * DAY_MS);
  assert.deepEqual(r.apply({ keep: 7, asked: true, known: ["local-kept1"], pinned: ["local-pin1"] }).forgot, ["local-new1"]);
});

test("CR3 not yet answered, Forever, no list: nothing by age; the start's sweep uses the last setting; wired in the app", () => {
  const { h, p1, p2, scratch } = home();
  for (const id of ["local-old1", "local-old2", "local-new1", "local-run1", "local-pin1", "local-kept1"]) age(p1, id, NOW - 400 * DAY_MS);
  age(p2, "local-old1", NOW - 400 * DAY_MS);
  const file = join(h, "ud", "chat-retention.json");
  const r = makeChatRetention({ file, home: h, scratchRoot: scratch, now: () => NOW });
  assert.deepEqual(r.apply({ keep: 30, asked: false, known: [] }).forgot, [], "the notice not answered yet");
  assert.deepEqual(r.apply({ keep: "forever", asked: true, known: [] }).forgot, [], "Forever");
  // Forever still lets a chat deleted by hand on the server go (the server never deletes by age then).
  assert.deepEqual(r.apply({ keep: "forever", asked: true, known: [], deleted: ["local-old2"] }).forgot, ["local-old2"]);
  assert.equal(ownFiles(p1, "local-old1").length, 9);
  // No list in this call, none kept before: nothing by age.
  const file2 = join(h, "ud2", "chat-retention.json");
  assert.deepEqual(makeChatRetention({ file: file2, home: h, scratchRoot: scratch, now: () => NOW }).apply({ keep: 30, asked: true }).forgot, []);
  // The app's start: the last setting the page gave.
  writeFileSync(file, JSON.stringify({ keep: 30, asked: true, known: ["local-kept1"], ever: ["local-kept1"], pinned: [] }));
  const again = makeChatRetention({ file, home: h, scratchRoot: scratch, running: () => ["local-run1"], now: () => NOW });
  assert.deepEqual(again.sweep().forgot.sort(), ["local-new1", "local-old1", "local-pin1"]);
  assert.deepEqual(again.get(), { keep: 30, asked: true });
  keptAll(h, p1);
  // The main process and the bridge.
  const main = readFileSync(new URL("../main.js", import.meta.url), "utf8"), pre = readFileSync(new URL("../preload.js", import.meta.url), "utf8");
  assert.match(main, /ipcMain\.handle\("local:retention", allowed\(/);
  assert.match(main, /running: \(\) => \(localRun \? localRun\.running\(\) : \[\]\)/);
  assert.match(main, /app\.whenReady\(\)\.then\(\(\) => \{ try \{ retain\(\)\.sweep\(\); \}/);
  assert.match(pre, /retention: \(o\) => \{[^\n]*ipcRenderer\.invoke\("local:retention"/);
});
