// THE TERMINAL'S APP SIDE AT ITS LIMITS (2026-12-22; docs/features/settings-accounts-updates.md; desk.js), with a made-up shell.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const { makeDesk } = createRequire(import.meta.url)("../desk.js");
function kit() {
  const made = [], sent = [];
  const pty = { spawn: (sh, args, o) => { const p = { sh, args, o, in: "", size: null, killed: false, write: (d) => { p.in += d; }, resize: (c, r) => { p.size = [c, r]; }, kill: () => { p.killed = true; }, onData: (f) => { p.out = f; }, onExit: (f) => { p.end = (exitCode) => f({ exitCode }); } }; made.push(p); return p; } };
  const desk = makeDesk({ folders: { list: () => [{ path: "/w", trusted: true }], isTrusted: () => true, trusted: () => true }, platform: "linux", env: { SHELL: "/bin/zsh", PATH: "/bin" }, home: "/h", pty: () => pty, ptyLoad: () => pty, send: (ch, m) => sent.push([ch, m]), exists: () => true });
  return { desk, made, sent };
}
test("TM1 a paste goes whole up to 10 million characters; one past is refused plainly; empty is fine", () => {
  const { desk, made } = kit(); desk.termStart({ id: "term-1", folder: "/w" });
  assert.equal(desk.termInput({ id: "term-1", data: "x".repeat(300001) }).ok, true); assert.equal(made[0].in.length, 300001);
  assert.equal(desk.termInput({ id: "term-1", data: "y".repeat(10_000_000) }).ok, true); const r = desk.termInput({ id: "term-1", data: "z".repeat(10_000_001) });
  assert.deepEqual(r, { ok: false, error: "That is too much to paste at once." }); assert.ok(!made[0].in.includes("z")); assert.equal(desk.termInput({ id: "term-1", data: "" }).ok, true); assert.equal(desk.termInput({ id: "none", data: "x" }).ok, false);
});
test("TM2 a shell that ended keeps its last words until its tab closes; the last 20 are kept", () => {
  const { desk, made, sent } = kit(); desk.termStart({ id: "term-1", folder: "/w" }); made[0].out("last words"); made[0].end(3);
  assert.deepEqual(sent.at(-1), ["desk:term", { id: "term-1", exit: 3 }]); assert.deepEqual(desk.termBuffer({ id: "term-1" }), { ok: true, buffer: "last words", ended: true });
  desk.termStop({ id: "term-1" }); assert.equal(desk.termBuffer({ id: "term-1" }).ok, false);
  for (let i = 0; i < 21; i++) { desk.termStart({ id: "term-a" + i, folder: "/w" }); made.at(-1).end(0); } assert.equal(desk.termBuffer({ id: "term-a0" }).ok, false); assert.equal(desk.termBuffer({ id: "term-a20" }).ok, true);
});
test("TM3 sizes are kept in range, and every tab is its own shell; a made-up size or tab name never breaks it", () => {
  const { desk, made } = kit(); for (let i = 0; i < 30; i++) assert.equal(desk.termStart({ id: "term-" + i, folder: "/w", cols: 80 + i, rows: 24 }).ok, true);
  assert.equal(made.length, 30); desk.termStart({ id: "term-3", folder: "/w" }); assert.equal(made.length, 30, "asked twice: the same shell");
  for (const [c, r, want] of [[1, 1, [20, 5]], [9999, 9999, [500, 200]], ["x", null, [80, 24]], [NaN, -3, [80, 5]]]) { desk.termResize({ id: "term-3", cols: c, rows: r }); assert.deepEqual(made[3].size, want); }
  for (const id of ["", "../x", "a b", null]) assert.throws(() => desk.termStart({ id, folder: "/w" })); desk.stopAll(); assert.ok(made.every((p) => p.killed));
});
test("TM4 the app: Coder's window gone, its popped-out terminals go too; the page read again leaves no shell running", () => {
  const main = fs.readFileSync(new URL("../main.js", import.meta.url), "utf8");
  assert.match(main, /for \(const t of \[\.\.\.termWins\.values\(\)\]\) \{ try \{ if \(!t\.isDestroyed\(\)\) t\.destroy\(\)/); assert.match(main, /"did-navigate"[^\n]*termsOfPageGone/);
});
