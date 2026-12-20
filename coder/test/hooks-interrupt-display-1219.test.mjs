// Claude Code's Interrupt and MessageDisplay hook events in Coder (2026-12-19; code.claude.com/docs/en/hooks): Interrupt runs
// when a turn is stopped (the Stop button, Esc, the voice, the phone, another chat, a No, the checker's denial), matched on
// `source`, its output unused; MessageDisplay runs on each of Coder's answers and can change or hide what the chat shows,
// never what Coder's conversation keeps.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const H = await import("../container/coder-hooks.mjs");
const E = await import("../container/coder-hookevents.mjs");
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });

async function loop(steps, hooks, { hookRun = () => ({}), onRun = null, more = {}, opts = {}, mode = "auto" } = {}) {
  const { runCoder } = await import("../container/coder-agent.mjs");
  const events = [], seen = [], ran = [], hookCalls = [], waits = [];
  let n = 0;
  const r = await runCoder({
    send: async (req) => { seen.push(req); const s = steps[Math.min(n++, steps.length - 1)]; if (s instanceof Error) throw s; return s; },
    exec: async (x) => {
      const mark = /<<coder-hook-stderr-[a-z0-9]+>>/.exec(String(x.command));
      if (mark && x.hook === true) {
        const input = JSON.parse(x.payload);
        hookCalls.push({ input, x });
        const a = (await hookRun(input, x)) || {};
        if (a.throws) throw new Error("hook machine failed");
        return { code: Number.isInteger(a.code) ? a.code : 0, output: String(a.stdout || "") + "\n" + mark[0] + "\n" + String(a.stderr || ""), ...(a.timedOut ? { timedOut: true } : {}) };
      }
      if (/coder-tools\.mjs/.test(String(x.command)) || x.envReset) return { code: 0, output: "" };
      ran.push(x.command);
      if (typeof onRun === "function") { const o = await onRun(x.command, x); if (o) return o; }
      return { code: 0, output: "ok\n" };
    },
    emit: (e) => events.push(e),
    here: () => "/work/shop", root: "/work/shop", chatId: "shop-i1", where: (p) => (p.startsWith("/") ? p : "/work/shop/" + p),
    ask: async () => ({ choice: "yes" }),
    interrupting: (p, ms) => waits.push({ p, ms }),
    ...more,
  }, { text: "go", mode, messages: [], hooks: Array.isArray(hooks) ? hooks : H.hooksFrom({ hooks }, "settings").list, ...opts });
  await Promise.all(waits.map((w) => w.p));
  return { r, events, seen, ran, hookCalls, waits };
}
const of = (t, ev) => t.hookCalls.filter((c) => c.input.hook_event_name === ev).map((c) => c.input);

test("ID1 the two events are Coder's, with Claude Code's hook kinds, matchers, timeouts and fields", () => {
  for (const e of ["Interrupt", "MessageDisplay"]) {
    assert.ok(H.HOOK_EVENTS.includes(e), e);
    assert.deepEqual(H.typesFor(e), ["command", "http", "mcp_tool"], e);
  }
  assert.equal(H.timeoutFor("Interrupt"), 30);
  assert.equal(H.timeoutFor("MessageDisplay"), 10);
  assert.equal(H.timeoutFor("MessageDisplay", 3), 3, "a hook's own timeout is kept");
  const all = H.hooksFrom({ hooks: { Interrupt: [{ matcher: "user", hooks: [{ type: "command", command: "log.sh" }] }], MessageDisplay: [{ matcher: "zzz", hooks: [{ type: "command", command: "plain.sh" }] }] } }).list;
  assert.equal(all.length, 2, "both are read, nothing refused");
  // Interrupt matches on source; MessageDisplay has no matcher support (ignored).
  assert.equal(H.hooksFor(all, "Interrupt", "user").length, 1);
  assert.equal(H.hooksFor(all, "Interrupt", "system").length, 0);
  assert.equal(H.hooksFor(all, "MessageDisplay", "").length, 1);
  // Interrupt's example carries permission_mode, MessageDisplay's none.
  assert.equal(H.hookInput("Interrupt", {}, {}).permission_mode, "auto");
  assert.equal(H.hookInput("MessageDisplay", {}, {}).permission_mode, undefined);
  // Interrupt's fields: Claude Code's values only; nothing said is a person's stop.
  assert.deepEqual(E.interruptFields({ source: "session", reason: "stop", via: "client" }), { source: "session", reason: "stop", via: "client" });
  assert.deepEqual(E.interruptFields({ source: "nobody", reason: "x", via: "phone" }), { source: "user", reason: "stop" });
  assert.deepEqual(E.stopInfoOf({ by: "user", reason: "stop", via: "terminal" }), { source: "user", reason: "stop", via: "terminal" });
  assert.deepEqual(E.stopInfoOf({}, { peer: true }), { source: "session", reason: "stop", via: "client" });
  assert.deepEqual(E.stopInfoOf(null), { source: "user", reason: "stop" });
  // Their output: Interrupt's is not used; MessageDisplay's displayContent only, checked as a string.
  const h = all[0];
  const ok = (stdout) => H.hookResult("MessageDisplay", { code: 0, stdout, stderr: "" }, h);
  assert.deepEqual(H.hooksOutcome("Interrupt", [{ hook: h, result: { kind: "ok", json: { systemMessage: "x", continue: false }, text: "hi" } }]), H.hooksOutcome("StopFailure", []));
  assert.equal(E.displayContentOf([{ hook: h, result: ok('{"hookSpecificOutput":{"hookEventName":"MessageDisplay","displayContent":"plain"}}') }]), "plain");
  assert.equal(E.displayContentOf([{ hook: h, result: ok('{"hookSpecificOutput":{"hookEventName":"MessageDisplay","displayContent":""}}') }]), "", "an empty one hides the text");
  assert.equal(E.displayContentOf([{ hook: h, result: ok('{"hookSpecificOutput":{"hookEventName":"MessageDisplay","displayContent":5}}') }]), null, "not a string: the original");
  assert.equal(E.displayContentOf([{ hook: h, result: ok('{"hookSpecificOutput":{"hookEventName":"Stop","displayContent":"x"}}') }]), null, "another event's answer");
  assert.equal(E.displayContentOf([{ hook: h, result: H.hookResult("MessageDisplay", { code: 2, stdout: "", stderr: "no" }, h) }]), null, "exit 2: the original");
  assert.equal(E.displayContentOf([{ hook: h, result: H.hookResult("MessageDisplay", { timedOut: true }, h) }]), null, "timed out: the original");
  assert.equal(E.displayContentOf([{ hook: h, result: ok('{"hookSpecificOutput":{"hookEventName":"MessageDisplay","displayContent":"a"}}') }, { hook: h, result: ok('{"hookSpecificOutput":{"hookEventName":"MessageDisplay","displayContent":"b"}}') }]), "b", "the last hook's");
});

test("ID2 MessageDisplay: once per answer with Claude Code's fields; what it gives is shown, Coder's conversation keeps its own words", async () => {
  const hooks = { MessageDisplay: [{ matcher: "ignored", hooks: [{ type: "command", command: "plain.sh" }] }] };
  const t = await loop([say("", [call("bash", { command: "ls", description: "List" }, "b1")]), say("Here is **the plan**:\nstep `one`\n")], hooks, {
    hookRun: (i) => (i.hook_event_name === "MessageDisplay" ? { stdout: JSON.stringify({ hookSpecificOutput: { hookEventName: "MessageDisplay", displayContent: i.delta.replace(/\*\*|`/g, "") } }) } : {}),
  });
  const md = of(t, "MessageDisplay");
  assert.equal(md.length, 1, "an answer with no text (only a call) runs none");
  assert.equal(md[0].session_id, "shop-i1");
  assert.equal(md[0].cwd, "/work/shop");
  assert.match(md[0].turn_id, /^[0-9a-f-]{36}$/);
  assert.match(md[0].message_id, /^[0-9a-f-]{36}$/);
  assert.deepEqual([md[0].index, md[0].final, md[0].delta], [0, true, "Here is **the plan**:\nstep `one`"]);
  assert.equal(md[0].permission_mode, undefined);
  const texts = t.events.filter((e) => e.type === "text" || e.type === "done").map((e) => e.text);
  assert.deepEqual(texts, ["Here is the plan:\nstep one"]);
  assert.ok(t.r.messages.some((m) => m.role === "assistant" && String(m.content).includes("**the plan**")), "the conversation keeps the original");
  // Two answers in one turn: each its own message_id, the same turn_id.
  const t2 = await loop([say("First.", [call("bash", { command: "ls" }, "b1")]), say("Second.")], hooks, { hookRun: () => ({}) });
  const m2 = of(t2, "MessageDisplay");
  assert.deepEqual(m2.map((x) => x.delta), ["First.", "Second."]);
  assert.equal(m2[0].turn_id, m2[1].turn_id);
  assert.notEqual(m2[0].message_id, m2[1].message_id);
  assert.deepEqual(t2.events.filter((e) => e.type === "text" || e.type === "done").map((e) => e.text), ["First.", "Second."], "no displayContent: the original");
});

test("ID3 MessageDisplay: a hook that fails, times out, exits 2 or can't run shows the original, with nothing said in the chat; an empty displayContent hides it", async () => {
  const hooks = { MessageDisplay: [{ hooks: [{ type: "command", command: "plain.sh" }] }] };
  for (const bad of [{ code: 1, stderr: "jq: not found" }, { timedOut: true }, { code: 2, stderr: "no" }, { stdout: "{not json" }, { throws: true }]) {
    const t = await loop([say("All done.")], hooks, { hookRun: () => bad });
    assert.deepEqual(t.events.filter((e) => e.type === "done").map((e) => e.text), ["All done."], JSON.stringify(bad));
    assert.equal(t.events.filter((e) => e.type === "note" && e.hook === "MessageDisplay").length, 0, "no note in the chat");
    assert.equal(t.r.status, "done");
  }
  const t = await loop([say("Secret plan.")], hooks, { hookRun: () => ({ stdout: '{"hookSpecificOutput":{"hookEventName":"MessageDisplay","displayContent":""}}' }) });
  assert.deepEqual(t.events.filter((e) => e.type === "text" || e.type === "done").map((e) => e.text), [""], "hidden");
  assert.ok(t.r.messages.some((m) => m.role === "assistant" && m.content === "Secret plan."));
  // systemMessage and continue are discarded.
  const t3 = await loop([say("Hi.")], hooks, { hookRun: () => ({ stdout: '{"systemMessage":"shown?","continue":false,"hookSpecificOutput":{"hookEventName":"MessageDisplay","displayContent":"Hello."}}' }) });
  assert.deepEqual(t3.events.filter((e) => e.type === "done").map((e) => e.text), ["Hello."]);
  assert.equal(t3.events.filter((e) => e.type === "note" && /shown\?/.test(e.text)).length, 0);
  assert.equal(t3.r.status, "done");
});

test("ID4 Interrupt: runs once when the turn is stopped, with who stopped it; matched on source; the stop doesn't wait for it; a failing hook changes nothing", async () => {
  let stop = false;
  const hooks = { Interrupt: [{ matcher: "user", hooks: [{ type: "command", command: "log-user.sh" }] }, { matcher: "session", hooks: [{ type: "command", command: "log-peer.sh" }] }, { hooks: [{ type: "command", command: "log-all.sh" }] }] };
  const steps = [say("", [call("bash", { command: "npm test", description: "Test" }, "b1")]), say("never")];
  let t = await loop(steps, hooks, { onRun: () => { stop = true; return null; }, more: { stopped: () => stop, stopInfo: () => ({ source: "user", reason: "stop", via: "terminal" }) } });
  assert.equal(t.r.status, "stopped");
  let ii = of(t, "Interrupt");
  assert.deepEqual(t.hookCalls.filter((c) => c.input.hook_event_name === "Interrupt").map((c) => /log-(\w+)/.exec(c.x.command)[1]).sort(), ["all", "user"]);
  assert.deepEqual([ii[0].source, ii[0].reason, ii[0].via, ii[0].session_id, ii[0].permission_mode], ["user", "stop", "terminal", "shop-i1", "auto"]);
  assert.equal(t.waits.length, 1, "Coder's machine is told they run");
  assert.equal(t.waits[0].ms, 30_000, "their default time");
  // Another chat's stop_chat: source session.
  stop = false;
  t = await loop(steps, hooks, { onRun: () => { stop = true; return null; }, more: { stopped: () => stop, stopInfo: () => ({ source: "session", reason: "stop", via: "client" }) } });
  assert.deepEqual(t.hookCalls.filter((c) => c.input.hook_event_name === "Interrupt").map((c) => /log-(\w+)/.exec(c.x.command)[1]).sort(), ["all", "peer"]);
  // No word from the machine: a person's stop.
  stop = false;
  t = await loop(steps, hooks, { onRun: () => { stop = true; return null; }, more: { stopped: () => stop } });
  assert.deepEqual(of(t, "Interrupt").map((x) => [x.source, x.reason, x.via]), [["user", "stop", undefined], ["user", "stop", undefined]]);
  // A hook that fails, times out or can't run: the stop is the same.
  for (const bad of [{ code: 1, stderr: "boom" }, { timedOut: true }, { code: 2, stderr: "no" }, { throws: true }]) {
    stop = false;
    t = await loop(steps, hooks, { hookRun: () => bad, onRun: () => { stop = true; return null; }, more: { stopped: () => stop } });
    assert.equal(t.r.status, "stopped", JSON.stringify(bad));
    assert.ok(t.events.some((e) => e.type === "stopped"));
    assert.equal(t.events.filter((e) => e.type === "note" && e.hook === "Interrupt").length, 0);
  }
  // A turn that ends without a stop runs none; neither does one in a chat with no Interrupt hooks.
  t = await loop([say("Done.")], hooks);
  assert.equal(of(t, "Interrupt").length, 0);
  stop = false;
  t = await loop(steps, { Stop: [{ hooks: [{ type: "command", command: "x" }] }] }, { onRun: () => { stop = true; return null; }, more: { stopped: () => stop } });
  assert.deepEqual([t.r.status, t.waits.length], ["stopped", 0]);
  // async and asyncRewake are ignored on Interrupt: it runs as any other.
  stop = false;
  t = await loop(steps, { Interrupt: [{ hooks: [{ type: "command", command: "bg.sh", async: true }] }] }, { onRun: () => { stop = true; return null; }, more: { stopped: () => stop } });
  assert.equal(of(t, "Interrupt").length, 1);
  assert.equal(t.waits.length, 1);
});

test("ID5 Interrupt: a No that ends the turn is the person's denial; Gloopy and helpers run none", async () => {
  const hooks = { Interrupt: [{ hooks: [{ type: "command", command: "log.sh" }] }] };
  const t = await loop([say("", [call("bash", { command: "rm -rf build", description: "Clean" }, "b1")]), say("never")], hooks, { mode: "manual", more: { ask: async () => ({ choice: "no" }) } });
  const ii = of(t, "Interrupt");
  assert.deepEqual(ii.map((x) => [x.source, x.reason]), [["user", "permission_denied"]]);
  // Gloopy's job (its own tools): none.
  let stop = false;
  const g = await loop([say("", [call("bash", { command: "ls" }, "b1")]), say("never")], hooks, { onRun: () => { stop = true; return null; }, more: { stopped: () => stop }, opts: { who: "Gloopy", tools: [{ type: "function", function: { name: "bash", parameters: { type: "object", properties: {} } } }] } });
  assert.equal(of(g, "Interrupt").length, 0);
});

test("ID6 the machine and the page: who stopped is passed on; the runner is kept while Interrupt hooks run", () => {
  const server = read("container/server.mjs");
  assert.match(server, /t\.stopInfo = stopInfoOf\(body\)/, "/stop keeps who stopped it");
  assert.match(server, /t\.stopInfo = stopInfoOf\(body, \{ peer: true \}\)/, "/peerstop is another chat's");
  assert.match(server, /stopInfo: \(\) => t\.stopInfo \|\| null/);
  assert.match(server, /interrupting: hooksLeft/);
  const page = read("public/coder.js");
  assert.match(page, /STOP_HERE = \{ by: 'user', reason: 'stop', via: 'terminal' \}/);
  assert.match(page, /if \(localHere\(S\.project\) && S\.running\) return localStop\(false, STOP_HERE\)/, "the Stop button and Esc");
  // (Changed 2026-12-20: the voice's stop now also says what was done before it; the stop itself is unchanged.)
  assert.match(page, /if \(op === 'stop'\) \{[\s\S]{0,120}if \(open\) \{ if \(S\.running\) await localStop\(false, STOP_APP\)/, "the voice's stop");
  assert.match(page, /if \(c\.kind === 'stop'\) \{ if \(open\) return S\.running \? localStop\(false, STOP_APP\)/, "the phone's stop");
  assert.match(page, /await lstopHooksWait\(\(path\) => localCall\('GET'/, "the runner is ended once they finish");
  assert.match(page, /await ltCall\(id, 'POST', '\/stop', STOP_SYSTEM\)/, "a scheduled run's stop is the app's");
});

test("ID7 the guide and README list the two events", () => {
  const docs = read("public/docs.html");
  assert.match(docs, /Interrupt/);
  assert.match(docs, /MessageDisplay/);
  assert.match(read("container/coder-docs.txt"), /MessageDisplay/);
  assert.doesNotMatch(docs.slice(docs.indexOf("When you stop Coder"), docs.indexOf("When Coder's answer is shown") + 900), /Claude|Anthropic/, "nothing about the reference app on the page");
  const readme = read("README.md");
  assert.match(readme, /\*\*Interrupt and MessageDisplay hooks\*\*/);
});

test("ID8 trust: the two events come from the chat's hooks like every other, so none run where hooks don't", async () => {
  const { mkdtemp, mkdir, writeFile } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const S = await import("../container/server.mjs");
  const dir = await mkdtemp(join(tmpdir(), "coder-id8-"));
  await mkdir(join(dir, ".coder"));
  await writeFile(join(dir, ".coder", "settings.json"), JSON.stringify({ hooks: { Interrupt: [{ hooks: [{ type: "command", command: "log.sh" }] }], MessageDisplay: [{ hooks: [{ type: "command", command: "plain.sh" }] }] } }));
  // A trusted local folder's settings: both are the chat's.
  assert.deepEqual(S.hooksForTurn(dir, null).map((h) => h.event).sort(), ["Interrupt", "MessageDisplay"]);
  // A job from GitHub (strangers may write there): none of the repository's.
  assert.equal(S.hooksForTurn(dir, null, { github: true }).length, 0);
  // The owner's disableAllHooks: none.
  assert.equal(S.hooksForTurn(dir, { disableAllHooks: true }).length, 0);
  // A chat with no hooks given (an untrusted folder never starts a runner: desktop/local.js "Only a trusted folder can be
  // used."): a stop and an answer run nothing.
  let stop = false;
  const t = await loop([say("Hi.", [call("bash", { command: "ls" }, "b1")]), say("never")], [], { onRun: () => { stop = true; return null; }, more: { stopped: () => stop } });
  assert.deepEqual([t.r.status, t.hookCalls.length, t.waits.length], ["stopped", 0, 0]);
  assert.match(read("desktop/local.js"), /if \(!readOnly && !folders\.isTrusted\(folder\)\) throw new Error\("Only a trusted folder can be used\."\)/);
  // A read-only chat (a folder opened "Read only"): no hook at all, so neither of these.
  assert.equal(S.hooksForTurn(dir, null, { readOnly: true }).length, 0);
});
