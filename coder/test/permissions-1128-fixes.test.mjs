// Two fixes to the new permission design from its live test (the owner, 2026-11-28):
// PF1 in Plan, Coder's own plan file is written with no card whatever the Tools page's Write or Edit row says (it had shown an
//     Allow/Deny card before the plan card); that exact file only, and rules the owner wrote still apply.
// PF2 a tool set to Never on the Tools page is refused, announced and named in the page's words ("Bash is set to Never on your
//     Tools page"), not as "a permission rule"; Ask cards say "Your Tools page says to ask before Coder uses …".
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyToolChoices } from "../container/coder-toolchoices.mjs";
import * as P from "../container/coder-perms.mjs";

const EMPTY = { allow: [], ask: [], deny: [] };
const call = (name, args, id = "x1") => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });

async function planRun(mode, calls, rules) {
  const { mkdtemp, writeFile } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const PF = await import("../container/coder-plan-file.mjs");
  const { runCoder } = await import("../container/coder-agent.mjs");
  const root = await mkdtemp(join(tmpdir(), "coder-pf1-"));
  const box = PF.planStore({ dir: await mkdtemp(join(tmpdir(), "coder-pf1-dir-")), stateFile: join(await mkdtemp(join(tmpdir(), "coder-pf1-st-")), "plan.json"), rand: () => 0 });
  const f = await box.name("Create hello");
  const events = [], cards = [], wrote = [];
  let n = 0;
  const steps = [say("", calls(f, root)), say("Done.")];
  const r = await runCoder({
    send: async (req) => { const sys = String((req.messages[0] && req.messages[0].content) || ""); if (/^You are the safety checker/.test(sys)) return { message: { role: "assistant", content: '{"decision":"allow"}' }, usage: { in: 1, out: 1 } }; return steps[Math.min(n++, steps.length - 1)]; },
    exec: async (x) => { const tm = /coder-tools\.mjs (\S+)$/.exec(String(x.command)); if (tm) { const q = tm[1] === "@REQUEST" ? JSON.parse(x.payload) : JSON.parse(Buffer.from(tm[1], "base64").toString("utf8")); if (q.tool === "write") { wrote.push(q.args.path); await writeFile(q.args.path, q.args.content); return { code: 0, output: "File created successfully at: " + q.args.path }; } } return { code: 0, output: "ok" }; },
    emit: (e) => events.push(e), here: () => root, root, chatId: "pf1", where: (p) => (p.startsWith("/") ? p : join(root, p)),
    ask: async (pid) => { cards.push(events.find((e) => e.type === "permission" && e.pid === pid)); return { choice: "yes" }; },
    plan: box, toolSearch: "false",
  }, { searchTools: true, text: "create hello.txt", mode, messages: [], rules });
  return { f, root, cards, wrote, told: (id) => String((r.messages.find((m) => m.role === "tool" && m.tool_call_id === id) || {}).content || "") };
}

test("PF1 in Plan, Coder's own plan file is written with no card while the Tools page has Write (or Edit) on Ask; another file still asks; a rule the owner wrote still applies", async () => {
  const askWrite = applyToolChoices(EMPTY, { write: "ask", edit: "ask" });
  const t = await planRun("plan", (f) => [call("write", { path: f, content: "1. Create hello.txt\n" }, "w1")], askWrite);
  assert.equal(t.cards.length, 0, "no Allow/Deny card for the plan file");
  assert.deepEqual(t.wrote, [t.f]);
  assert.equal(t.told("w1"), "File created successfully at: " + t.f);
  // Another file, beside the plan file or in the project: still asked about in Plan.
  const other = await planRun("plan", (f) => [call("write", { path: f.replace(/[^/]+$/, "other.md"), content: "x" }, "w2")], askWrite);
  assert.equal(other.cards.length, 1, "a file next to the plan file still asks");
  const proj = await planRun("plan", (f, root) => [call("write", { path: root + "/hello.txt", content: "hi" }, "w3")], askWrite);
  assert.equal(proj.cards.length, 1, "the project's file still asks");
  // The decision itself: the page's whole-tool rule is set aside for that exact file in Plan only.
  const f = "/data/memory/c1.plans/create-hello.md";
  assert.equal(P.fileToolDecision("write", f, { rules: askWrite, root: "/work", mode: "plan", planFile: f }).verdict, "");
  assert.equal(P.fileToolDecision("write", f, { rules: applyToolChoices(EMPTY, { write: "deny" }), root: "/work", mode: "plan", planFile: f }).verdict, "", "Never on the row too");
  assert.equal(P.fileToolDecision("write", f + "x", { rules: askWrite, root: "/work", mode: "plan", planFile: f }).verdict, "ask", "only that exact file");
  assert.equal(P.fileToolDecision("write", f, { rules: askWrite, root: "/work", mode: "default", planFile: f }).verdict, "ask", "Plan only");
  assert.equal(P.fileToolDecision("write", f, { rules: { ...askWrite, ask: [...askWrite.ask, "Edit(//data/**)"] }, root: "/work", mode: "plan", planFile: f }).verdict, "ask", "the owner's own rule still asks");
});

test("PF2 Never on the Tools page is said as the Tools page's Never, not a permission rule: the refusal, the system message and the tool-search note; Ask cards say the Tools page asks", async () => {
  assert.equal(P.toolChoiceDenied("Bash"), "Permission to use Bash has been denied: Bash is set to Never on your Permissions page.");
  assert.match(P.pageNeverWords(["Bash"]), /Never on their Permissions page.*Bash/);
  const { RETRACT_CAUSES } = await import("../container/coder-toolsearch.mjs");
  assert.equal(RETRACT_CAUSES.page_never, "Set to Never on the owner's Permissions page");
  // File tools: a whole-tool page rule in the page's words; a rule the owner wrote keeps Claude Code's.
  const never = applyToolChoices(EMPTY, { write: "deny" });
  assert.equal(P.fileToolDecision("write", "/work/a.txt", { rules: never, root: "/work" }).why, P.toolChoiceDenied("Write"));
  assert.equal(P.fileToolDecision("write", "/work/a.txt", { rules: { ...EMPTY, deny: ["Write"] }, root: "/work" }).why, "Permission to use Write has been denied.");
  const ask = applyToolChoices(EMPTY, { write: "ask" });
  assert.equal(P.fileToolDecision("write", "/work/a.txt", { rules: ask, root: "/work" }).why, "Your Permissions page says to ask before Coder uses Write.");
  // On Coder's loop: the system message names Write as Never on the Permissions page; a call to it is refused in those words.
  // (It was Bash until 2026-12-15: Bash has command rows now, and a command that only looks always runs.)
  const { runCoder } = await import("../container/coder-agent.mjs");
  const seen = [];
  let n = 0;
  const steps = [say("", [call("write", { path: "a.txt", content: "x" })]), say("ok")];
  const rules = applyToolChoices(EMPTY, { write: "deny" });
  const r = await runCoder({
    send: async (req) => { seen.push(req); return steps[Math.min(n++, steps.length - 1)]; },
    exec: async () => ({ code: 0, output: "ok\n" }), emit: () => {}, here: () => "/work/shop", root: "/work/shop", where: (p) => (p.startsWith("/") ? p : "/work/shop/" + p),
    ask: async () => ({ choice: "yes" }),
  }, { text: "go", mode: "default", rules });
  const sys = String(seen[0].messages[0].content);
  assert.match(sys, /set these tools to Never on their Permissions page[^\n]*Write/);
  assert.doesNotMatch(sys, /blocked by a permission rule/);
  const told = r.messages.filter((m) => m.role === "tool").map((m) => String(m.content));
  assert.ok(told.some((t) => /set to Never on your Permissions page/.test(t)), told.join(" | "));
  assert.ok(!told.some((t) => /permission rule/.test(t)), told.join(" | "));
});

test("PF3 an Ask card for a tool on Ask on the Tools page says the Tools page asks (Bash; Write on Ask in Plan off shows its edit card)", async () => {
  const { runCoder } = await import("../container/coder-agent.mjs");
  // (Bash: "Any other command" on Ask, 2026-12-15, the command rows; ls only looks and always runs.)
  for (const [row, c] of [["cmd:bash:other", call("bash", { command: "make all" })], ["write", call("write", { path: "a.txt", content: "x" })]]) {
    const events = [], whys = [];
    let n = 0;
    const steps = [say("", [c]), say("ok")];
    await runCoder({
      send: async (req) => { const sys = String((req.messages[0] && req.messages[0].content) || ""); if (/^You are the safety checker/.test(sys)) return { message: { role: "assistant", content: '{"decision":"allow"}' }, usage: { in: 1, out: 1 } }; return steps[Math.min(n++, steps.length - 1)]; },
      exec: async () => ({ code: 0, output: "ok\n" }), emit: (e) => events.push(e), here: () => "/work/shop", root: "/work/shop", where: (p) => (p.startsWith("/") ? p : "/work/shop/" + p),
      ask: async (pid) => { const e = events.find((x) => x.type === "permission" && x.pid === pid); whys.push(e && e.why); return { choice: "no" }; },
    }, { text: "go", mode: "default", rules: applyToolChoices(EMPTY, row.startsWith("cmd:") ? { v: 2, [row]: "ask" } : { [row]: "ask" }) });
    assert.ok(whys.length >= 1, row + ": a card");
    // (A command row's Ask is the command's own ask, as Claude Code words it: "This command requires approval".)
    assert.match(String(whys[0]), /Permissions page says to ask before Coder uses|requested permissions to use|make this edit|This command requires approval/, row + ": " + whys[0]);
  }
});
