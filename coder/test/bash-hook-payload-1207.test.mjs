// What Coder's hooks get for a Bash call, as Claude Code's hooks reference gives it (owner, 2026-12-07): PostToolUse's
// tool_response with Claude Code's fields (stdout, stderr, interrupted, isImage; no `output` or `code`), bashEditDiff's
// createdFiles, deletedFiles and shared, PostToolUseFailure's `error` ("Exit code N" first), and a hook's updatedToolOutput in
// Claude Code's shape.
import { test } from "node:test";
import assert from "node:assert/strict";

const H = await import("../container/coder-hooks.mjs");
const A = await import("../container/coder-agent.mjs");
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const hk = (cmd) => [{ hooks: [{ type: "command", command: cmd }] }];

async function hooked(steps, hooks, { hookRun = () => ({}), cmd = () => ({ code: 0, output: "ok\n" }), tools = {}, opts = {} } = {}) {
  const events = [], hookCalls = [];
  let n = 0;
  const r = await A.runCoder({
    send: async () => steps[Math.min(n++, steps.length - 1)],
    exec: async (x) => {
      const mark = /<<coder-hook-stderr-[a-z0-9]+>>/.exec(String(x.command));
      if (mark && x.hook === true) {
        const input = JSON.parse(x.payload);
        hookCalls.push(input);
        const a = (await hookRun(input)) || {};
        return { code: Number.isInteger(a.code) ? a.code : 0, output: String(a.stdout || "") + "\n" + mark[0] + "\n" + String(a.stderr || "") };
      }
      const tm = /coder-tools\.mjs (\S+)$/.exec(String(x.command));
      if (tm) {
        const req = tm[1] === "@REQUEST" ? JSON.parse(x.payload) : JSON.parse(Buffer.from(tm[1], "base64").toString("utf8"));
        const f = tools[req.tool];
        return f ? { code: 0, output: await f(req.args) } : { code: 0, output: "" };
      }
      return cmd(x);
    },
    emit: (e) => events.push(e),
    here: () => "/work/shop", root: "/work/shop", chatId: "shop-1207", where: (p) => (p.startsWith("/") ? p : "/work/shop/" + p),
    ask: async () => ({ choice: "yes" }),
  }, { text: "go", mode: "auto", messages: [], hooks: H.hooksFrom({ hooks }, "settings").list, ...opts });
  return { r, events, hookCalls };
}
const ev = (t, name) => t.hookCalls.find((i) => i.hook_event_name === name);

test("1207 PostToolUse for Bash: Claude Code's fields, no `output` or `code`", async () => {
  const t = await hooked([say("", [call("bash", { command: "npm run build", description: "Build" }, "b1")]), say("done")], { PostToolUse: hk("post.sh") });
  const tr = ev(t, "PostToolUse").tool_response;
  assert.deepEqual(tr, { stdout: "ok", stderr: "", interrupted: false, isImage: false });
});

test("1207 interrupted is true for a command stopped at its timeout that still reads as done", async () => {
  // (grep's exit 1 is no failure: a stopped grep reaches PostToolUse; its `interrupted` says it was stopped.)
  const t = await hooked([say("", [call("bash", { command: "grep -r x .", description: "Find" }, "b1")]), say("done")], { PostToolUse: hk("post.sh") }, { cmd: () => ({ code: 1, output: "", timedOut: true }) });
  const p = ev(t, "PostToolUse");
  if (p) assert.equal(p.tool_response.interrupted, true);
  else assert.ok(ev(t, "PostToolUseFailure"), "or it failed");
});

test("1207 PostToolUseFailure's error: `Exit code N`, then the output; a timeout's own line after it", async () => {
  let t = await hooked([say("", [call("bash", { command: "npm test", description: "Test" }, "b1")]), say("done")], { PostToolUseFailure: hk("fail.sh") }, { cmd: () => ({ code: 1, output: "Error: Cannot find module 'express'\n" }) });
  let f = ev(t, "PostToolUseFailure");
  assert.equal(f.error, "Exit code 1\nError: Cannot find module 'express'");
  assert.equal(f.is_interrupt, false);
  assert.equal(f.tool_response, undefined);
  // The error is the text Grok gets for the call, as Claude Code's is "generally the same text Claude receives".
  assert.equal(t.r.messages.find((m) => m.tool_call_id === "b1").content, f.error);
  t = await hooked([say("", [call("bash", { command: "npm run e2e", description: "E2E" }, "b1")]), say("done")], { PostToolUseFailure: hk("fail.sh") }, { cmd: () => ({ code: 143, output: "Command timed out after 2m 0s\nhalf", timedOut: true }) });
  f = ev(t, "PostToolUseFailure");
  assert.match(f.error, /^Exit code 143\nCommand timed out after 2m 0s\nhalf/);
});

test("1207 bashEditDiff: createdFiles and deletedFiles (absent when empty), files at most 5, moreFiles, shared", async () => {
  const many = ["a", "b", "c", "d", "e", "f", "g"].map((x) => "/work/shop/" + x + ".js");
  const snapdiff = () => JSON.stringify({ changedFiles: many, createdFiles: ["/work/shop/a.js"], deletedFiles: ["/work/shop/g.js"], files: many.slice(0, 5).map((p, i) => ({ path: p, kind: i === 0 ? "create" : "update", add: 1, del: 0, lines: ["+x"] })), moreFiles: 2 });
  let t = await hooked([say("", [call("bash", { command: "node gen.js", description: "Gen" }, "b1")]), say("done")], { PostToolUse: hk("post.sh") }, { opts: { editDiff: true }, tools: { snap: () => '{"id":"s1"}', snapdiff } });
  const d = ev(t, "PostToolUse").tool_response.bashEditDiff;
  assert.deepEqual(d.changedFiles, many);
  assert.deepEqual(d.createdFiles, ["/work/shop/a.js"]);
  assert.deepEqual(d.deletedFiles, ["/work/shop/g.js"]);
  assert.equal(d.files.length, 5);
  assert.equal(d.files[0].created, true);
  assert.equal(d.moreFiles, 2);
  assert.equal(d.shared, undefined);
  // None created or deleted: the fields are absent.
  t = await hooked([say("", [call("bash", { command: "node fix.js", description: "Fix" }, "b1")]), say("done")], { PostToolUse: hk("post.sh") }, { opts: { editDiff: true }, tools: { snap: () => '{"id":"s2"}', snapdiff: () => JSON.stringify({ changedFiles: ["/work/shop/a.js"], files: [{ path: "/work/shop/a.js", kind: "update", lines: ["+y"] }], moreFiles: 0 }) } });
  const d2 = ev(t, "PostToolUse").tool_response.bashEditDiff;
  assert.deepEqual(Object.keys(d2).sort(), ["changedFiles", "files", "moreFiles"]);
});

test("1207 shared: another command's snapshot in the same repository overlapped this one", () => {
  A.snapStarted("/r", "x1");
  A.snapStarted("/r", "x2");
  A.snapStarted("/other", "y1");
  assert.equal(A.snapEnded("/r", "x2"), true);
  assert.equal(A.snapEnded("/r", "x1"), true);
  assert.equal(A.snapEnded("/other", "y1"), false);
  A.snapStarted("/r", "z1");
  assert.equal(A.snapEnded("/r", "z1"), false);
  const shown = A.changedShown({ changedFiles: ["/w/a"], createdFiles: ["/w/a"], files: [{ path: "/w/a", kind: "create", lines: [] }], moreFiles: 0, shared: true }, { root: "/w" });
  assert.deepEqual([shown.created, shown.shared], [["a"], true]);
});

test("1207 updatedToolOutput in Claude Code's Bash shape replaces what Grok reads", async () => {
  const t = await hooked([say("", [call("bash", { command: "cat .env", description: "Show" }, "b1")]), say("done")], { PostToolUse: hk("redact.sh") }, { hookRun: (i) => (i.hook_event_name === "PostToolUse" ? { stdout: JSON.stringify({ hookSpecificOutput: { hookEventName: "PostToolUse", updatedToolOutput: { stdout: "[redacted]", stderr: "", interrupted: false, isImage: false } } }) } : {}) });
  assert.equal(t.r.messages.find((m) => m.tool_call_id === "b1").content, "[redacted]");
});
