// "WHEN IT NEEDS MY OK" FOR A SCHEDULED TASK (owner, 2026-12-19; Claude Code's dontAsk mode and
// permissions.denyInsteadOfPrompting, `--permission-prompts none` for unattended runs): "Stop and wait for me" (the default)
// keeps the card; "Skip that step and keep going" refuses such a step at once in Claude Code's words, never runs it, goes on,
// and lists what it skipped at the end. The desktop side (scheduled.js) is desktop/test/sched-skip-1219.test.mjs.
import * as UI from "./fixtures/sched-ui.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });

/** Coder's loop on a pretend machine: what Grok saw, what ran, the cards shown. */
async function job(steps, opts = {}) {
  const { runCoder } = await import("../container/coder-agent.mjs");
  const events = [], seen = [], ran = [], cards = [];
  let n = 0;
  const r = await runCoder({
    send: async (req) => { seen.push(req); return steps[Math.min(n++, steps.length - 1)]; },
    exec: async (x) => { if (!x.tool) ran.push(x.command); return { code: 0, output: "ok\n" }; },
    emit: (e) => events.push(e),
    here: () => "/work/shop", root: "/work/shop", where: (p) => (p.startsWith("/") ? p : "/work/shop/" + p),
    ask: async (pid) => { cards.push(events.find((e) => e.type === "permission" && e.pid === pid)); return { choice: "yes" }; },
    ...(opts.connectors ? { mcp: async (name) => { ran.push(name); return { text: "ran", isError: false }; } } : {}),
  }, { text: "nightly chores", mode: "default", checker: false, checkWhere: { key: "sk-" + Math.random() }, ...opts });
  const told = (id) => (r.messages.find((m) => m.role === "tool" && m.tool_call_id === id) || {}).content || "";
  return { r, events, seen, ran, cards, told };
}

test("SK1 default (Stop and wait for me): unchanged, the step asks with a card and runs once allowed; no skipped list", async () => {
  const t = await job([say("", [call("bash", { command: "npm publish" }, "b1")]), say("Published.")]);
  assert.equal(t.cards.length, 1, "a card, as before");
  assert.deepEqual(t.ran, ["npm publish"]);
  assert.equal(t.r.skippedAsks, undefined);
  assert.ok(!t.events.some((e) => e.type === "note" && (e.skipped || e.skippedList)));
});

test("SK2 Skip: the step is refused at once in Claude Code's words, never run, and the run goes on with the rest", async () => {
  const A = await import("../container/coder-agent.mjs");
  const t = await job([
    say("", [call("bash", { command: "npm publish" }, "b1"), call("bash", { command: "ls" }, "b2")]),
    say("", [call("bash", { command: "git push origin main" }, "b3")]),
    say("I tidied up; publishing and pushing need your OK."),
  ], { skipAsks: true });
  assert.equal(t.cards.length, 0, "no card");
  assert.ok(!t.ran.includes("npm publish") && !t.ran.includes("git push origin main"), "a skipped step is never run");
  assert.ok(t.ran.includes("ls"), "a step that needs no OK still runs");
  assert.equal(t.seen.length, 3, "the run went on");
  // (What Coder is told: Claude Code's denyInsteadOfPrompting message, then what needed the OK.)
  assert.ok(t.told("b1").startsWith(A.DENY_INSTEAD_TEXT));
  assert.match(t.told("b1"), /npm publish/);
  assert.match(A.DENY_INSTEAD_TEXT, /The action was NOT performed; do not claim it succeeded, and do not retry it/);
  // (What the chat shows: each step's own line and the note; the report at the end.)
  assert.ok(t.events.some((e) => e.type === "result" && e.id === "b1" && e.output === A.SKIPPED_SHOWN && e.denied === true));
  assert.ok(t.events.some((e) => e.type === "note" && e.skipped === true && e.text.startsWith(A.SKIPPED_NOTE) && /npm publish/.test(e.text)));
  assert.equal(t.r.skippedAsks.length, 2);
  assert.match(t.r.skippedAsks[0], /npm publish/); assert.match(t.r.skippedAsks[1], /git push origin main/);
  const rep = t.events.filter((e) => e.type === "note" && Array.isArray(e.skippedList));
  assert.equal(rep.length, 1, "the report once");
  assert.equal(rep[0].text, A.skippedReport(t.r.skippedAsks));
  assert.match(rep[0].text, /^Skipped because they needed your OK:\n- .*npm publish.*\n- .*git push origin main/);
  // (ask_user is not offered, as under denyInsteadOfPrompting.)
  assert.ok(!(t.seen[0].tools || []).some((x) => x.function && x.function.name === "ask_user"));
});

test("SK2b a connector's step that was skipped is told in the words of its card, never with the tool's raw name; Coder is told which tool", async () => {
  const { connectorTools } = await import("../container/coder-agent.mjs"), connectors = connectorTools([{ name: "mcp__notion__create_page", label: "Notion: Create page", server: "notion", perm: "ask", description: "Makes a page" }]);
  for (const [opts, before] of [[{ skipAsks: true }, "Skipped, it needs your OK: "], [{ denyInstead: true }, "Refused without asking you (Settings: refuse instead of asking): "]]) {
    const t = await job([say("", [call("tool_search", { query: "select:mcp__notion__create_page" }, "s1")]), say("", [call("mcp__notion__create_page", { q: "x" }, "n1")]), say("done")], { ...opts, connectors });
    assert.deepEqual([t.cards.length, t.ran], [0, []]); assert.match(t.told("n1"), /was denied/); assert.match(t.told("n1"), /mcp__notion__create_page/);
    const notes = t.events.filter((e) => e.type === "note").map((e) => e.text); assert.ok(notes.includes(before + "Use Notion: Create page"), JSON.stringify(notes));
    assert.ok(!notes.some((x) => /mcp__/.test(x)), JSON.stringify(notes)); if (opts.skipAsks) assert.deepEqual(t.r.skippedAsks, ["Use Notion: Create page"]);
  }
});

test("SK3 Skip keeps the safety rules: a deny rule still refuses (not listed as skipped), an allow rule still runs, the same step twice is listed once", async () => {
  const t = await job([
    say("", [call("bash", { command: "rm -rf build" }, "d1"), call("bash", { command: "npm test" }, "a1"), call("bash", { command: "npm publish" }, "p1"), call("bash", { command: "npm publish" }, "p2")]),
    say("done"),
  ], { skipAsks: true, rules: { allow: ["Bash(npm test)"], deny: ["Bash(rm:*)"] } });
  assert.deepEqual(t.ran, ["npm test"], "only the allowed step ran");
  assert.equal(t.cards.length, 0);
  assert.ok(!t.told("d1").startsWith("Permission for this tool use was denied. It requires approval"), "blocked by the rule, not skipped");
  assert.equal(t.r.skippedAsks.length, 1);
  assert.match(t.r.skippedAsks[0], /npm publish/);
});

test("SK4 the run's turn carries it: the page sends skipAsks with a Skip task's run only, the runner passes it to the loop (never Mate's), the History gets the list", () => {
  const ui = read("public/coder.js"), server = read("container/server.mjs");
  assert.match(server, /denyInstead: homeSw\.denyInstead === true, \.\.\.\(!gloopy && body\.skipAsks === true \? \{ skipAsks: true \} : \{\}\),/);
  assert.match(ui, /\.\.\.\(lscOnAskOf\(run\) === 'skip' \? \{ skipAsks: true \} : \{\}\), hold: run \};/);
  assert.match(ui, /\.\.\.\(o\.skipAsks === true \? \{ skipAsks: true \} : \{\}\), messages: msgs,/);
  assert.match(ui, /schedOver\(run\.id, [^\n]*, result && result\.skippedAsks, [^\n]*\);/);
  assert.match(ui, /const LSC_ON_ASK = \[\['stop', 'Stop and wait for me'\], \['skip', 'Skip that step and keep going'\]\];/);
  assert.match(ui, /const SCHED_SKIPPED_HEAD = 'Skipped because they needed your OK:';/);
  // (A helper of the run skips the same way and adds to the same list.)
  assert.match(read("container/coder-agent.mjs"), /denyInstead: denyInstead === true \|\| noAskOf\(subMode \|\| modeNow\(\), agentDef\), skipAsks, skipList: skippedAsks, /);
  assert.match(read("public/coder-schedule.css"), /\.cds-asks/);
  const docs = read("public/docs.html");
  assert.match(docs, /When it needs my OK/); assert.match(docs, /Skip that step and keep going/);
  assert.match(read("container/coder-docs.txt"), /Skip that step and keep going/);
});

let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
test("SK5 browser: the form's \"When it needs my OK\" (Stop by default, Skip saved with the task, an old task reads Stop) and a run's skipped steps in History", { skip: !chromium && "playwright not installed", timeout: 120000 }, async () => {
  const { siteSkip, openSchedule } = await import("./sched-skip-1219-page.mjs");
  const browser = await chromium.launch();
  try {
    const { p, errors } = await siteSkip(browser);
    await openSchedule(p);
    // A Skip run in Recents: the list under its line.
    await UI.openTask(p, "nightly-deps"); await p.waitForSelector(".cds-asks");
    assert.equal(await p.locator(".cds-asks b").innerText(), "Skipped because they needed your OK:");
    assert.deepEqual(await p.locator(".cds-asks li").allInnerTexts(), ["running npm publish", "running git push origin main"]);
    assert.match(await p.locator(".mts-open").innerText(), /Skips steps that need your OK/);
    // An old task (no field) reads Stop in its form.
    await UI.editTask(p, "daily-code-review"); assert.equal(await p.inputValue("#cdsOk"), "stop"); await UI.shut(p);
    // A new task: Stop to start; Skip picked is sent with it, and what it means changes.
    await UI.newTask(p); const tip = () => p.getAttribute("#cdsOk", "data-tip"); assert.equal(await p.inputValue("#cdsOk"), "stop");
    assert.deepEqual(await p.locator("#cdsOk option").allInnerTexts(), ["Stop and wait for me", "Skip that step and keep going"]); assert.match(await tip(), /Needs your answer/);
    await p.selectOption("#cdsOk", "skip"); assert.match(await tip(), /is not run: Coder is told it was skipped/);
    await p.fill("#cdsName", "weekly-tidy"); await p.fill("#cdsWords", "Tidy the repo."); await UI.folder(p, "shop"); await UI.go(p);
    await p.waitForFunction(() => (window.__skipMade || []).length === 1);
    assert.equal(await p.evaluate(() => window.__skipMade[0].onAsk), "skip");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
