// A Bash or monitor command over 10,000 characters always asks in Manual (the owner, 2026-12-07; Claude Code's permissions.md,
// Read-only commands: "Commands longer than 10,000 characters always prompt because they exceed what the analysis parses").
import { test } from "node:test";
import assert from "node:assert/strict";
import { bashDecision, sandboxAutoAllow, LONG_COMMAND_MAX, LONG_COMMAND_WHY, MONITOR_SETTINGS } from "../container/coder-perms.mjs";

const cat = (n) => "cat " + "x".repeat(n - 4);
const ctx = { mode: "default", cwd: "/w", workdirs: ["/w"], home: "/home/u" };

test("the limit is 10,000 characters", () => {
  assert.equal(LONG_COMMAND_MAX, 10000);
  assert.equal(cat(9999).length, 9999);
  assert.equal(cat(10001).length, 10001);
});

test("a read-only command of 9,999 characters runs; 10,001 asks with a plain reason", () => {
  assert.equal(bashDecision(cat(9999), ctx).verdict, "allow");
  const d = bashDecision(cat(10001), ctx);
  assert.equal(d.verdict, "ask");
  assert.equal(d.why, LONG_COMMAND_WHY);
  assert.match(d.why, /10,000 characters/);
});

test("an allow rule does not approve it (always prompts)", () => {
  const rules = { allow: ["Bash(cat *)", "Bash"], ask: [], deny: [] };
  assert.equal(bashDecision(cat(9999), { ...ctx, rules }).verdict, "allow");
  assert.equal(bashDecision(cat(10001), { ...ctx, rules }).verdict, "ask");
  const page = { allow: ["Bash"], ask: [], deny: [], toolChoices: { ruled: ["Bash"] } };
  assert.equal(bashDecision(cat(10001), { ...ctx, rules: page }).verdict, "ask");
});

test("the sandbox's auto-allow does not skip it", () => {
  const dec = bashDecision(cat(10001), ctx);
  assert.equal(sandboxAutoAllow({ sandboxed: true, autoAllow: true, mode: "default", command: cat(10001), dec }).skip, false);
});

test("a deny rule still refuses it", () => {
  const rules = { allow: [], ask: [], deny: ["Bash(cat *)"] };
  assert.equal(bashDecision(cat(10001), { ...ctx, rules }).verdict, "deny");
});

test("a monitor's command asks the same", () => {
  assert.equal(bashDecision(cat(10001), { ...ctx, settings: MONITOR_SETTINGS }).verdict, "ask");
});

test("other modes are unchanged by this check", () => {
  assert.notEqual(bashDecision(cat(10001), { ...ctx, mode: "auto" }).why, LONG_COMMAND_WHY);
  assert.notEqual(bashDecision(cat(10001), { ...ctx, mode: "acceptEdits" }).why, LONG_COMMAND_WHY);
});
