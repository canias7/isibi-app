// A Bash command naming a network (UNC) path asks on Windows (owner, 2026-12-07; Claude Code's Read-only commands list).
import test from "node:test";
import assert from "node:assert/strict";
import { bashDecision, bashUncWhy, BASH_UNC_WHY } from "../container/coder-perms.mjs";

const win = (cmd, o = {}) => bashDecision(cmd, { mode: "default", cwd: "/w", workdirs: ["/w"], platform: "win32", ...o });

test("a quoted UNC path asks", () => {
  const d = win(String.raw`cat '\\server\share\f'`);
  assert.equal(d.verdict, "ask");
  assert.equal(d.why, BASH_UNC_WHY);
  assert.equal(win(String.raw`cat "\\server\share\f"`).verdict, "ask");
});

test("an unquoted UNC path and the //server form ask", () => {
  assert.equal(win(String.raw`ls \\\\server\\share`).verdict, "ask");
  assert.equal(win("cat //server/share/f").verdict, "ask");
});

test("inside a compound command, a redirection or a subshell", () => {
  assert.equal(win(String.raw`echo hi && cat '\\srv\s\f'`).verdict, "ask");
  assert.equal(win(String.raw`wc -l < '\\srv\s\f'`).verdict, "ask");
  assert.equal(win(String.raw`echo $(cat '\\srv\s\f')`).verdict, "ask");
});

test("asks in Auto too", () => {
  assert.equal(win(String.raw`cat '\\srv\s\f'`, { mode: "auto" }).verdict, "ask");
});

test("normal paths and URLs are not affected", () => {
  assert.equal(win("cat /w/a.txt").verdict, "allow");
  assert.equal(win("echo https://example.com").verdict, "allow");
  assert.equal(bashUncWhy([{ words: [{ text: "/w/a", raw: "/w/a" }] }], "win32"), "");
});

test("only on Windows, as Claude Code", () => {
  const d = bashDecision(String.raw`cat '\\server\share\f'`, { mode: "default", cwd: "/w", workdirs: ["/w"], platform: "linux" });
  assert.notEqual(d.why, BASH_UNC_WHY);
  assert.equal(bashUncWhy([{ words: [{ text: "//srv/s", raw: "//srv/s" }] }], "darwin"), "");
});

test("a deny rule still wins", () => {
  const d = win(String.raw`cat '\\server\share\f'`, { rules: { allow: [], ask: [], deny: ["Bash(cat:*)"] } });
  assert.equal(d.verdict, "deny");
});
