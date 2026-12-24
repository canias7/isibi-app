// A LOCAL CHAT'S HELPER IN AUTO IS CHECKED STEP BY STEP (the owner, 2026-12-20, "Yes pls"). Found with a stand-in run: in a
// local chat in Auto, an Explore helper ran a loop of echo and cat with no card and no check; only its task and its final
// report went to the checker. Claude Code's permission-modes.md, "How auto mode handles subagents": "each of its actions goes
// through the same decision order as in the parent session", the classifier reviewing each one.
//   HA1  Auto, the checker allows: the helper's command is judged, runs, no card
//   HA2  Auto, the checker blocks: never run, no card, the helper is told the block as the chat itself is, and the block
//        counts in the chat's own counts (the same row and total as the chat's)
//   HA3  the chat's Auto rules (custom environment, allow and deny lists) reach the helper's checker
//   HA4  a background helper is checked the same way
//   HA5  the checker off, or Auto turned off: the helper does what the chat itself does
//   HA6  Plan unchanged (checked with Plan's checker on, asks with it off); Manual unchanged (asks, no check)
//   HA7-HA11  the chat's mode switched while its helper works (below)
// No network, no paid call: stand-ins only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const AGENT = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
const ROOT = "/home/ana/site";
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const CHECKER = /^You are the safety checker of Coder's auto mode/;
const isSub = (req) => (req.messages || []).some((m) => m.role === "system" && String(m.content).startsWith("You are an agent for Coder"));
const LOOP = "for f in *.txt \"to do.txt\"; do echo \"===== $f =====\"; cat -- \"$f\"; echo; done";
const ALLOW = '{"decision":"allow"}';
const BLOCK = '{"decision":"block","rule":"Test rule","reason":"not this loop"}';

/**
 * One local chat's turn: Coder starts a helper (or, `own`, runs the loop itself), the helper runs LOOP. `judge(action)`: the
 * checker's answer for an action (the helper's start and report are allowed unless it says otherwise).
 */
async function job({ mode = "auto", checker = true, checkerInPlan = true, autoOff = false, judge = () => ALLOW, background = false, own = false, autoMode = null, key = "", switchTo = "", switchAt = 0, subSteps = 1 } = {}) {
  const { runCoder } = await import("../container/coder-agent.mjs");
  const C = await import("../container/coder-checker.mjs");
  C.setCheckerLocal(true);
  const events = [], checks = [], systems = [], ran = [], cards = [], subSaw = [], mainSaw = [];
  let n = 0, s = 0;
  const main = own
    ? [say("", [call("bash", { command: LOOP, description: "Show contents of all text files" }, "m1")]), say("Done.")]
    : [say("", [call("agent", { description: "Explore project folder", subagent_type: "Explore", prompt: "Show the text files.", run_in_background: background }, "a1")]), say("Done.")];
  // (`subSteps`: the helper runs LOOP that many times, one step each, ids s1, s2...)
  const sub = [...Array.from({ length: subSteps }, (_, i) => say("", [call("bash", { command: LOOP, description: "Show contents of all text files" }, "s" + (i + 1))])), say("The files are listed.")];
  // (`switchTo`: the person switches the chat's mode while the helper works, just before its first step; the chat's live mode is
  // what deps.mode reads, as the runner's is; `switchAt`: just before that step instead, counted from 0.)
  let cur = mode;
  const where = { key: key || "ha-" + Math.random().toString(36).slice(2) };
  await runCoder({
    send: async (req) => {
      const sys = req.messages && req.messages[0] && req.messages[0].content;
      if (CHECKER.test(String(sys || ""))) {
        const action = String(req.messages[1].content).split("THE ACTION TO JUDGE:\n")[1] || "";
        checks.push(action); systems.push(String(sys));
        return { message: { role: "assistant", content: action.startsWith("bash:") ? judge(action) : ALLOW }, usage: { in: 1, out: 1 } };
      }
      if (isSub(req)) { subSaw.push(req.messages); if (switchTo && s === switchAt) cur = switchTo; return sub[Math.min(s++, sub.length - 1)]; }
      mainSaw.push(req.messages);
      return main[Math.min(n++, main.length - 1)];
    },
    exec: async (x) => { ran.push(x.command); return { code: 0, output: "ok\n" }; },
    emit: (e) => events.push(e),
    ask: async (pid) => { cards.push(events.find((e) => e.type === "permission" && e.pid === pid)); return null; },
    mode: () => cur, setMode: (m) => { cur = m; },
    here: () => ROOT, root: ROOT, home: "/home/ana", chatId: "ha", toolSearch: "false", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p),
  }, { text: "Look at the text files", mode, rules: { allow: [], ask: [], deny: [], toolChoices: { ruled: [] } }, checker, checkerInPlan, autoOff, autoMode, local: { folder: ROOT, home: "/home/ana", platform: "linux", os: "Linux", shell: "/bin/bash" }, checkWhere: where });
  // (What the helper, or Coder itself, was told about the loop: the tool result for its call.)
  const told = (saw, id) => { for (const msgs of saw) for (const m of msgs) if (m.role === "tool" && m.tool_call_id === id) return String(m.content); return null; };
  return { events, told: (id) => told(subSaw, id), checks, systems, key: where.key, cards: cards.filter(Boolean), ran: ran.filter((c) => !/coder-tools\.mjs|CODER-AGENT-FILE/.test(c)), toldSub: told(subSaw, "s1"), toldMain: told(mainSaw, "m1") };
}
const bashChecks = (r) => r.checks.filter((x) => x.startsWith("bash: " + LOOP));

test("HA0 the helper gets the chat's checker settings (since 2026-12-20 in every mode: HA7)", () => {
  assert.match(AGENT, /const helperCheckFor = \(\) => \{\n\s+(?:\/\/[^\n]*\n\s+)?if \(!\(onLocal \|\| inCloud\) \|\| github\) return \{\};\n\s+const cloud = [^\n]*\n\s+if \(autoOff === true\) return \{ \.\.\.cloud, autoOff: true \};\n\s+if \(!checker\) return cloud;\n\s+return \{ \.\.\.cloud, checker: true, checkerInPlan: planChecks, planCheckIn: planChecks, autoMode, autoOff, checkWhere \};/);
  assert.match(AGENT, /who: "Coder's agent “" \+ label \+ "”", asHelper: true, github: false, \.\.\.helperCheckFor\(\)/);
});

test("HA1 Auto, the checker allows: the helper's command is judged, runs, and no card", async () => {
  const r = await job();
  assert.equal(bashChecks(r).length, 1, "judged once: " + r.checks.join(" | "));
  assert.ok(r.checks.some((x) => x.startsWith("agent: start a helper")), "its task, as before");
  assert.ok(r.checks.some((x) => x.startsWith("agent_report:")), "its report, as before");
  assert.equal(r.cards.length, 0);
  assert.ok(r.ran.includes(LOOP));
});

test("HA2 Auto, the checker blocks: not run, no card, told as the chat is told, counted with the chat's blocks", async () => {
  const C = await import("../container/coder-checker.mjs");
  const h = await job({ judge: () => BLOCK });
  assert.equal(bashChecks(h).length, 1);
  assert.equal(h.cards.length, 0, "no card");
  assert.ok(!h.ran.includes(LOOP), "never run");
  assert.ok(h.toldSub, "the helper was told");
  const p = await job({ own: true, judge: () => BLOCK });
  assert.ok(!p.ran.includes(LOOP));
  assert.equal(h.toldSub, p.toldMain, "the same words the chat's own blocked command gets");
  assert.match(h.toldSub, /not this loop/);
  const st = C.checkerState(h.key);
  assert.equal(st.row, 1, "the chat's row of blocks");
  assert.equal(st.total, 1, "and its total");
});

test("HA3 the chat's Auto rules reach the helper's checker", async () => {
  const r = await job({ autoMode: { environment: ["$defaults", "The text files here are public notes."], soft_deny: ["$defaults", "Never print files named secret"] } });
  const i = r.checks.findIndex((x) => x.startsWith("bash: " + LOOP));
  assert.ok(i >= 0);
  assert.match(r.systems[i], /The text files here are public notes\./);
  assert.match(r.systems[i], /Never print files named secret/);
});

test("HA4 a background helper is checked the same way", async () => {
  const a = await job({ background: true });
  assert.equal(bashChecks(a).length, 1, a.checks.join(" | "));
  assert.equal(a.cards.length, 0);
  assert.ok(a.ran.includes(LOOP));
  const b = await job({ background: true, judge: () => BLOCK });
  assert.equal(b.cards.length, 0);
  assert.ok(!b.ran.includes(LOOP));
});

test("HA5 the checker off, or Auto turned off: the helper does what the chat itself does", async () => {
  for (const o of [{ checker: false }, { autoOff: true }]) {
    const h = await job(o), p = await job({ ...o, own: true });
    assert.equal(bashChecks(h).length, bashChecks(p).length, JSON.stringify(o) + ": checked alike");
    assert.equal(h.ran.includes(LOOP), p.ran.includes(LOOP), JSON.stringify(o) + ": run alike");
    assert.equal(h.cards.length, p.cards.length, JSON.stringify(o) + ": asked alike");
  }
  const off = await job({ checker: false });
  assert.equal(off.checks.length, 0, "no checker at all");
});

test("HA6 Plan as before (checked with its switch on, asked with it off); Manual as before (asked, no check)", async () => {
  const a = await job({ mode: "plan" });
  assert.equal(bashChecks(a).length, 1);
  assert.equal(a.cards.length, 0);
  const b = await job({ mode: "plan", checkerInPlan: false });
  assert.equal(bashChecks(b).length, 0);
  assert.equal(b.cards.length, 1);
  assert.match(b.cards[0].why, /^Its agent “Explore project folder”: /);
  const d = await job({ mode: "default" });
  assert.equal(d.checks.length, 0, "no checker call in Manual");
  assert.equal(d.cards.length, 1, "the person is asked");
  assert.match(d.cards[0].why, /^Its agent “Explore project folder”: /);
  assert.ok(!d.ran.includes(LOOP), "not run without a yes");
});

// A HELPER STARTED IN MANUAL, THEN THE CHAT MOVED TO AUTO (the owner, 2026-12-20, "Yes do it"). A helper started while its chat
// was in Manual got none of the checker's settings; when the person then switched the chat to Auto, the helper followed the
// chat's mode to Auto with no checker, so its next steps ran with neither the person's yes nor the check. Now every helper of a
// local chat carries the chat's checker settings from its start, used only while the chat's live mode checks.
//   HA7   the settings go to every helper of a local chat, not chosen by the mode at its start
//   HA7b  Manual start: no checker call, the person is asked (as HA6)
//   HA8   Manual start, the chat switched to Auto mid-helper: the next step goes to the checker; allowed runs with no card
//   HA9   the same, the checker blocks: never run, no card, told the block
//   HA10  Auto start, the chat switched to Manual mid-helper: the person is asked again, no checker call for the step
//   HA11  Manual start, then Auto, with the checker off or Auto turned off: the helper does what the chat itself does
test("HA7 every helper of a local chat carries the chat's checker settings, whatever the mode at its start", () => {
  assert.match(AGENT, /const helperCheckFor = \(\) => \{\n\s+(?:\/\/[^\n]*\n\s+)?if \(!\(onLocal \|\| inCloud\) \|\| github\) return \{\};/);
  assert.match(AGENT, /return \{ \.\.\.cloud, checker: true, checkerInPlan: planChecks, planCheckIn: planChecks, autoMode, autoOff, checkWhere \};/);
  assert.doesNotMatch(AGENT.slice(AGENT.indexOf("const helperCheckFor = "), AGENT.indexOf("const modeChecks = ")), /modeNow\(\)/, "not chosen by the mode at the start");
});

test("HA7b Manual start: no checker call, the person is asked", async () => {
  const d = await job({ mode: "default" });
  assert.equal(d.checks.length, 0);
  assert.equal(d.cards.length, 1);
  assert.ok(!d.ran.includes(LOOP));
});

test("HA8 Manual start, the chat switched to Auto mid-helper: the next step is checked, runs, no card", async () => {
  const a = await job({ mode: "default", switchTo: "auto" });
  assert.equal(bashChecks(a).length, 1, "judged: " + a.checks.join(" | "));
  assert.equal(a.cards.length, 0, "no card");
  assert.ok(a.ran.includes(LOOP));
  // (a first step asked in Manual, then the switch: the second step goes to the checker)
  const b = await job({ mode: "default", switchTo: "auto", switchAt: 1, subSteps: 2 });
  assert.equal(b.cards.length, 1, "the first step asked");
  assert.equal(bashChecks(b).length, 1, "the second step judged");
  assert.equal(b.ran.filter((c) => c === LOOP).length, 1, "only the checked one ran");
});

test("HA9 Manual start, then Auto, the checker blocks: never run, no card, the helper told the block", async () => {
  const C = await import("../container/coder-checker.mjs");
  const h = await job({ mode: "default", switchTo: "auto", judge: () => BLOCK });
  assert.equal(bashChecks(h).length, 1);
  assert.equal(h.cards.length, 0);
  assert.ok(!h.ran.includes(LOOP));
  assert.match(h.toldSub, /not this loop/);
  assert.equal(C.checkerState(h.key).total, 1, "counted with the chat's blocks");
});

test("HA10 Auto start, the chat switched to Manual mid-helper: asked again, no check for the step", async () => {
  const m = await job({ mode: "auto", switchTo: "default" });
  assert.equal(bashChecks(m).length, 0, m.checks.join(" | "));
  assert.equal(m.cards.length, 1, "the person is asked");
  assert.ok(!m.ran.includes(LOOP), "not run without a yes");
  // (one step checked in Auto, then Manual: the next step asks)
  const b = await job({ mode: "auto", switchTo: "default", switchAt: 1, subSteps: 2 });
  assert.equal(bashChecks(b).length, 1, "the first step judged");
  assert.equal(b.cards.length, 1, "the second step asked");
  assert.equal(b.ran.filter((c) => c === LOOP).length, 1);
});

test("HA11 Manual start then Auto, the checker off or Auto turned off: the helper does what the chat itself does", async () => {
  for (const o of [{ checker: false }, { autoOff: true }]) {
    const h = await job({ ...o, mode: "default", switchTo: "auto" });
    const p = await job({ ...o, mode: "auto", own: true });
    assert.equal(bashChecks(h).length, bashChecks(p).length, JSON.stringify(o) + ": checked alike");
    assert.equal(h.ran.includes(LOOP), p.ran.includes(LOOP), JSON.stringify(o) + ": run alike");
    assert.equal(h.cards.length, p.cards.length, JSON.stringify(o) + ": asked alike");
  }
});
