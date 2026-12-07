// A LOCAL CHAT CODER ENDED LOCKS (the owner, 2026-12-07: match Claude Code). Claude Code's tools reference, EndConversation:
// the session locks, new prompts are refused, only /clear, /resume, /help, /exit and /feedback still run, and the end is saved
// in the transcript so reopening keeps the lock. Its hooks docs: PreToolUse, PermissionRequest and PostToolUse don't run for it.
// A scripted model: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { saveLocalTurn, endedIn } from "../src/coder-local.mjs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const store = () => { const m = new Map(); return { m, b: { get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, v); } } }; };

test("EL1 a local turn that ended the conversation is saved as ended, and stays ended on the next saves (reopen/reload)", async () => {
  const { b } = store();
  const meta = { id: "local-e1", title: "t", turn: 1, where: "local" };
  let next = await saveLocalTurn(b, "u", meta, { events: [{ type: "user", text: "end it" }, { type: "ended", reason: "owner_request" }], messages: [] });
  assert.equal(next.convoEnded, true);
  next = await saveLocalTurn(b, "u", next, { events: [{ type: "note", text: "Stopped." }] });
  assert.equal(next.convoEnded, true, "a later save keeps the lock");
  // (Steps saved as the turn goes carry it too.)
  const part = await saveLocalTurn(b, "u", meta, { partial: true, events: [{ type: "ended", reason: "abuse" }] });
  assert.equal(part.convoEnded, true);
});

test("EL2 /clear unlocks; a Restore chat keeps the lock only if the kept steps still hold the end", async () => {
  const { b } = store();
  const meta = { id: "local-e2", title: "t", turn: 1, convoEnded: true };
  const cleared = await saveLocalTurn(b, "u", meta, { events: [{ type: "note", text: "/clear", cleared: true }], messages: [], context: null, cleared: true });
  assert.equal("convoEnded" in cleared, false);
  const kept = await saveLocalTurn(b, "u", meta, { replace: true, events: [{ type: "user", text: "a" }, { type: "ended", reason: "owner_request" }], messages: [] });
  assert.equal(kept.convoEnded, true);
  const back = await saveLocalTurn(b, "u", meta, { replace: true, events: [{ type: "user", text: "a" }], messages: [] });
  assert.equal("convoEnded" in back, false);
  assert.equal(endedIn([{ type: "ended" }, { type: "note", cleared: true }]), false);
  assert.equal(endedIn([{ type: "note", cleared: true }, { type: "ended" }]), true);
});

test("EL3 the page refuses new messages in an ended local chat; only /clear, /resume, /help and /feedback run; the box says so", () => {
  const m = /var ENDED_ALLOWED = (\/.*\/i);/.exec(PAGE);
  assert.ok(m);
  const allowed = eval(m[1]);
  for (const t of ["/clear", "/reset", "/new", "/resume", "/continue", "/help", "/feedback"]) assert.ok(allowed.test(t), t);
  for (const t of ["hello", "/plan fix it", "/compact", "/goal x", "!ls", "/model", "/clearer"]) assert.ok(!allowed.test(t), t);
  assert.match(PAGE, /async function localSlash\(text\) \{\n    let t = String\(text \|\| ''\)\.trim\(\);\n    if \(endedRefuses\(S\.project, t\)\) \{ S\.error = ENDED_LOCK_TEXT; return draw\(\); \}/);
  assert.match(PAGE, /async function localSend\(text, opts\) \{[\s\S]{0,200}if \(endedRefuses\(p, /, "queued and scheduled messages are refused too");
  assert.match(PAGE, /endLock \? esc\(ENDED_LOCK_TEXT\)/);
  assert.match(PAGE, /\(endLock \? ' is-ended' : ''\)/);
  assert.match(PAGE, /Type \/clear to start again, or start a new chat\./);
  assert.match(PAGE, /p\.convoEnded === true/, "the saved record keeps the lock on reopen");
  assert.match(PAGE, /saved\.convoEnded === true\) \|\| evs\.some\(\(e\) => e && e\.type === 'ended'\) \? '' : localQueueLeft/, "a waiting message is not sent after the end");
});

test("EL4 end_conversation runs no PostToolUse hook (nor PreToolUse), as Claude Code's EndConversation", async () => {
  const { runCoder } = await import("../container/coder-agent.mjs");
  const H = await import("../container/coder-hooks.mjs");
  const hookCalls = [], ev = [];
  const hooks = H.hooksFrom({ hooks: { PreToolUse: [{ matcher: "*", hooks: [{ type: "command", command: "pre.sh" }] }], PostToolUse: [{ matcher: "*", hooks: [{ type: "command", command: "post.sh" }] }] } }, "settings").list;
  let n = 0;
  const steps = [say("", [call("end_conversation", { reason: "owner_request" }, "e1")]), say("never")];
  const r = await runCoder({
    send: async () => steps[Math.min(n++, steps.length - 1)],
    exec: async (x) => {
      const mark = /<<coder-hook-stderr-[a-z0-9]+>>/.exec(String(x.command));
      if (mark && x.hook === true) { hookCalls.push(JSON.parse(x.payload)); return { code: 0, output: "\n" + mark[0] + "\n" }; }
      return { code: 0, output: "" };
    },
    emit: (e) => ev.push(e),
    here: () => "/work/shop", root: "/work/shop", chatId: "el4", where: (p) => (p.startsWith("/") ? p : "/work/shop/" + p),
  }, { text: "yes, end it", messages: [], hooks });
  assert.equal(r.ended, true);
  assert.ok(ev.some((e) => e.type === "ended"));
  assert.deepEqual(hookCalls.filter((h) => /ToolUse/.test(String(h.hook_event_name))), []);
});
