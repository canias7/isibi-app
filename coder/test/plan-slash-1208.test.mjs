// /plan IN A LOCAL CHAT, 2026-12-08: a bare /plan while in Plan shows the current plan; /plan open opens the plan file in the
// person's editor ($VISUAL, $EDITOR, then the computer's opener); neither calls the model. /plan <task> is unchanged.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { planCall, LOCAL_PATHS } from "../container/coder-local.mjs";

const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const desk = readFileSync(new URL("../desktop/local.js", import.meta.url), "utf8");
const CHAT = "chat-abc123";
const setup = (text = "# Plan\n\n1. Do it\n") => {
  const mem = mkdtempSync(join(tmpdir(), "planslash-"));
  if (text !== null) {
    mkdirSync(join(mem, CHAT + ".plans"));
    writeFileSync(join(mem, CHAT + ".plans", "brave-plan.md"), text);
    writeFileSync(join(mem, CHAT + ".plan.json"), JSON.stringify({ slug: "brave-plan" }));
  }
  return mem;
};
const spy = () => { const calls = []; return { calls, spawn: (cmd, args, o) => { calls.push({ cmd, args, o }); return { on() {}, unref() {} }; } }; };

test("/plan is an allowed local path, in the runner and in the desktop app", () => {
  assert.ok(LOCAL_PATHS.has("/plan"));
  assert.match(desk, /"\/plan"/);
});

test("bare /plan: the plan file and its text", async () => {
  const r = await planCall({ memRoot: setup() }, { project: CHAT });
  assert.equal(r.body.ok, true);
  assert.equal(r.body.text, "# Plan\n\n1. Do it\n");
  assert.ok(r.body.file.endsWith("brave-plan.md"));
});

test("no plan yet: said plainly", async () => {
  const r = await planCall({ memRoot: setup(null) }, { project: CHAT });
  assert.equal(r.body.none, true);
  assert.match(page, /No plan written yet in this chat/);
});

test("/plan open: $VISUAL first, then $EDITOR, with the file", async () => {
  const mem = setup();
  const s = spy();
  let r = await planCall({ memRoot: mem, env: { VISUAL: "code -w", EDITOR: "vim" }, platform: "linux", spawn: s.spawn }, { project: CHAT, open: true });
  assert.equal(r.body.opened, true);
  assert.equal(s.calls[0].cmd, "code");
  assert.equal(s.calls[0].args[0], "-w");
  assert.ok(s.calls[0].args[1].endsWith("brave-plan.md"));
  r = await planCall({ memRoot: mem, env: { EDITOR: "nano" }, platform: "linux", spawn: s.spawn }, { project: CHAT, open: true });
  assert.equal(s.calls[1].cmd, "nano");
});

test("/plan open with no editor set: the computer's own opener", async () => {
  const mem = setup();
  for (const [platform, cmd] of [["darwin", "open"], ["linux", "xdg-open"], ["win32", "cmd.exe"]]) {
    const s = spy();
    await planCall({ memRoot: mem, env: {}, platform, spawn: s.spawn }, { project: CHAT, open: true });
    assert.equal(s.calls[0].cmd, cmd);
  }
});

test("/plan open with no plan: nothing is started", async () => {
  const s = spy();
  const r = await planCall({ memRoot: setup(null), env: { EDITOR: "vim" }, spawn: s.spawn }, { project: CHAT, open: true });
  assert.equal(r.body.none, true);
  assert.equal(s.calls.length, 0);
});

test("a bad chat id is refused", async () => {
  const r = await planCall({ memRoot: setup() }, { project: "../x" });
  assert.equal(r.status, 400);
});

test("the page: bare /plan in Plan and /plan open go to localPlanCmd, never to the AI; /plan <task> still sends the task", () => {
  const i = page.indexOf("return localPlanCmd(");
  assert.ok(i > 0);
  const block = page.slice(i - 400, i + 300);
  assert.ok(block.includes("/^open$/i.test(task) || (!task && chatMode() === 'plan')"));
  assert.ok(block.includes("localSend(task, { typed: true })"));
  const fn = page.slice(page.indexOf("async function localPlanCmd"), page.indexOf("async function localMemory"));
  assert.ok(fn.includes("localCall('POST', '/plan'"));
  assert.doesNotMatch(fn, /localSend|localQueue|Claude|Anthropic/);
});
