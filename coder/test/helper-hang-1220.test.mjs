// A HELPER'S ASK AFTER CODER ANSWERED (live test 2026-12-20, a local chat in Plan started by voice: "Plan a small website with a
// homepage, an about page and a contact page"). Coder started a background Explore helper, then answered ("Once that comes
// back, I'll write a plan"). The helper asked to run a read-only loop of echo and cat. The runner kept the turn open for that
// card (server.mjs asksSettled), but the page ended the turn's look at the answer (S.running false), so the card was drawn as
// not live: nothing showed, nobody could answer, the helper never finished and Coder was never woken to write the plan.
// Claude Code's sub-agents docs: "When a background subagent reaches a tool call that needs permission, Claude Code surfaces
// the prompt in your main session"; permission-modes.md, "How auto mode handles subagents": "each of its actions goes through
// the same decision order as in the parent session"; in Plan with useAutoModeDuringPlan "the classifier reviews shell
// commands ... instead of asking you to approve them".
//   HH1-HH4  the page: the held turn keeps a helper's card live (drawn, answerable, the sidebar's "Waiting for you"), its
//            helper running, and the voice's read sees the ask (waitingOn) and the helper still working
//   HH5      what a helper's command card wants, in words (the voice got "The chat needs you" and asked about a plan)
//   HH6      the runner: the turn stays open while a helper's card waits; the wake that tells Coder a helper ended is there
//   HH7      a local chat's helper in Plan goes to the checker as its chat's own command would (no card for a read-only loop)
// No network, no paid call: stand-ins only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const SERVER = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
const AGENT = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");

/** One declaration's whole text from coder.js: from `head` to its closing brace at two spaces (or its one line). */
function grab(head) {
  const i = PAGE.indexOf(head);
  assert.ok(i >= 0, "coder.js has " + head);
  const line = PAGE.slice(i, PAGE.indexOf("\n", i));
  if (head.startsWith("const ") && /;$/.test(line)) return line;
  const end = PAGE.indexOf("\n  }", i);
  return PAGE.slice(i, end + 4) + (head.startsWith("const") ? ";" : "");
}

// The chat's events as the live test saved them (shortened): the voice's request, the helper started in the background, its
// card, Coder's answer, and the helper still running.
const CALL = "call-22f7-0";
const CARD = { type: "permission", pid: "p1weh1w0", tool: "bash", id: "a4c3-call-3ef7-1", lines: ["for f in *.txt \"to do.txt\"; do echo \"===== $f =====\"; cat -- \"$f\"; echo; done"], desc: "Show contents of all text files", why: "Its agent “Explore project folder”: This Bash command contains multiple operations.", parent: CALL, agent: "Explore project folder" };
const EVS = [
  { type: "chatmsg", from: "Voice", kind: "voice", text: "Plan a small website with a homepage, an about page, and a contact page." },
  { type: "text", text: "I'll look at what's already in this folder, then plan a small three-page site around that." },
  { type: "bash", id: CALL, tool: "agent", verb: "Started an agent in the background", command: "Explore project folder" },
  { type: "agent", id: CALL, agentId: "a4c3", agentType: "Explore", description: "Explore project folder", background: true, status: "running", startedAt: 1 },
  { type: "result", id: CALL, code: 0, output: "Async agent launched successfully." },
  CARD,
  { type: "done", text: "The project folder is being checked for any existing site or setup. Once that comes back, I'll write a plan for a homepage, an about page, and a contact page." },
  { type: "agent", id: CALL, agentId: "a4c3", agentType: "Explore", description: "Explore project folder", background: true, status: "running", startedAt: 1, summary: "Reading project text files" },
];

/** The page's functions for these checks, with stand-ins for what they read. `answered`: Coder's answer came (the turn held). */
function page({ answered = true, running = false, lt = true, late = [] } = {}) {
  const S = { project: { id: "c1", where: "local", title: "Plan a small website" }, projects: [{ id: "c1", where: "local", title: "Plan a small website" }], events: EVS.slice(), running, permSent: {} };
  const LT = new Map(lt ? [["c1", { id: "c1", evs: EVS.slice(), answered }]] : []);
  const src = [
    "const GLOOPY = false;", "const RC = { cache: {} };",
    grab("function turnHeld(id) {"), grab("const helperAskHeld = "), grab("function helperLines(evs) {"),
    "const helperRow = () => null;", grab("function helperState(h) {"),
    grab("function vmEvents(id) {"), grab("const vmWaiting = "), grab("function vmHelpers(v) {"),
    grab("const goneCard = "), grab("function rcCards(evs, live, held) {"), grab("function rcCardWhat(e) {"),
    "const VM_NOW_MAX = 160;", grab("function vmNow(evs, running, cards, helpers) {"), grab("function vmStepLine(s) {"),
    grab("function vmAsked(x) {"), grab("function vmSaid(x) {"), grab("function vmTurnAnswer(evs, voiceText) {"), grab("function vmTurnDid(turn) {"),
    grab("function vmState(id) {"),
    "return { turnHeld, helperAskHeld, helperState, vmEvents, vmWaiting, vmHelpers, rcCards, rcCardWhat, vmNow, vmState };",
  ].join("\n");
  const permOptions = () => [["yes", "Yes"], ["always", "Yes, and don't ask again"], ["no", "No"]];
  const fns = new Function("S", "LT", "lateCards", "permOptions", "askQuestions", "cleanTitle", src)(S, LT, () => late, permOptions, () => [], (t) => t);
  return { S, LT, ...fns };
}

test("HH1 the page: a helper's card stays live while the runner holds the turn after Coder answered", () => {
  assert.match(PAGE, /const live = \(S\.running \|\| !!e\.late \|\| helperAskHeld\(e\) \|\| /, "permCardHTML draws it live");
  assert.match(PAGE, /\(S\.running \|\| helperAskHeld\(x\) \|\| !!\(S\.project\.parked/, "permWaiting: the sidebar's Waiting for you and a typed reply");
  assert.match(PAGE, /if \(h\.status === 'running' && !S\.running && !turnHeld\(\)\) return 'ended';/, "its helper still runs (the helper line, N running tasks)");
  const p = page();
  assert.equal(p.turnHeld(), true);
  assert.equal(p.helperAskHeld(CARD), true, "the helper's card");
  assert.equal(p.helperAskHeld({ ...CARD, agent: undefined }), false, "never Coder's own card: Coder's turn is over");
  assert.equal(p.helperAskHeld({ ...CARD, late: true }), false, "a late card is live on its own");
  assert.equal(p.helperState({ status: "running" }), "running");
  // (Before the answer, S.running says it; once the runner ends the turn, LT forgets it: the helper is ended unless the machine's list has it.)
  assert.equal(page({ answered: false }).helperAskHeld(CARD), false);
  const gone = page({ lt: false });
  assert.equal(gone.turnHeld(), false);
  assert.equal(gone.helperState({ status: "running" }), "ended");
});

test("HH2 the voice's read: waiting on the helper's ask, with what it wants, and the helper named", () => {
  const p = page();
  const st = p.vmState("c1");
  assert.equal(st.status, "waiting", "not idle");
  assert.equal(st.card.pid, CARD.pid);
  assert.equal(st.card.agent, "Explore project folder");
  assert.match(st.card.what, /^A helper \(“Explore project folder”\) wants to: Show contents of all text files \(for f in \*\.txt/);
  assert.match(st.now, /^Coder is waiting for your OK: A helper/);
  assert.deepEqual(st.helpers, ["Explore project folder"]);
});

test("HH3 answered: idle, and still says a helper is working; a finished turn with no helper is plain idle", () => {
  const p = page();
  p.S.events.push({ type: "permanswer", pid: CARD.pid, choice: "yes" });
  const st = p.vmState("c1");
  assert.equal(st.status, "idle");
  assert.equal(st.card, null);
  assert.deepEqual(st.helpers, ["Explore project folder"]);
  assert.equal(st.now, "Coder answered; a helper is still working: Explore project folder");
  const q = page({ lt: false });
  q.S.events = EVS.filter((e) => e.type !== "agent" && e !== CARD);
  const st2 = q.vmState("c1");
  assert.equal(st2.status, "idle");
  assert.equal(st2.helpers, undefined);
  assert.match(st2.now, /^Coder finished: /);
});

test("HH4 a late card (a helper's, after the turn ended) and a chat that is not on screen", () => {
  const late = [{ ...CARD, pid: "plate1", late: true }];
  const p = page({ lt: false, late });
  p.S.events = EVS.filter((e) => e !== CARD);
  const st = p.vmState("c1");
  assert.equal(st.status, "waiting");
  assert.equal(st.card.pid, "plate1");
  // (Not on screen: a held turn of another chat still shows its helper's card; Coder's own card of an ended turn does not.)
  const q = page();
  q.S.project = { id: "other", where: "local" };
  const v = q.vmEvents("c1");
  assert.equal(v.running, false);
  assert.equal(v.held, true);
  assert.equal(q.vmWaiting(v).length, 1);
  assert.equal(q.rcCards([{ ...CARD, agent: undefined }], false, true).length, 0, "Coder's own card is not live in a held turn");
  assert.equal(q.rcCards([CARD], true, false).length, 1, "mid-turn as before");
  assert.equal(q.rcCards([CARD], false, false).length, 0, "nothing after the turn ended");
});

test("HH5 what a card wants, in words: its description and command, a helper's said as such", () => {
  const p = page();
  assert.equal(p.rcCardWhat({ tool: "bash", desc: "Run the tests", lines: ["npm test"] }), "Run the tests (npm test)");
  assert.equal(p.rcCardWhat({ tool: "write", path: "a.txt" }), "a.txt");
  assert.equal(p.rcCardWhat({ tool: "bash", what: "Allow it?" }), "Allow it?");
  assert.equal(p.rcCardWhat({ tool: "bash", lines: ["ls"], agent: "Look" }), "A helper (“Look”) wants to: ls");
  assert.match(PAGE, /\.\.\.\(e\.agent \? \{ agent: String\(e\.agent\)\.slice\(0, 120\) \} : \{\}\),[\s\S]{0,300}? what: String\(e\.tool === 'secret_scan'[\s\S]{0,300}: rcCardWhat\(e\)\)/);
  assert.match(PAGE, /\.\.\.\(st\.helpers \? \{ helpersRunning: st\.helpers \} : \{\}\) \};/, "read_chat2 says a helper still runs");
});

test("HH6 the runner holds the turn while a helper's card waits; a helper that ends later wakes Coder", async () => {
  const S = await import("../container/server.mjs");
  const t = { askingAll: new Set(["p1"]), stop: false };
  let over = false;
  const p = S.asksSettled(t, 5).then(() => { over = true; });
  await new Promise((ok) => setTimeout(ok, 30));
  assert.equal(over, false, "held while the card waits");
  t.askingAll.delete("p1");
  await p;
  assert.equal(over, true);
  assert.match(SERVER, /\.finally\(\(\) => \{ t\.settling = true; return asksSettled\(t\)\.then\(\(\) => \{ t\.over = true; \}\); \}\)/);
  // (The wake: a helper's news counts as untold at the turn's end, and the page's look starts the turn that tells Coder.)
  assert.match(SERVER, /untold: untoldOf\(project\)\.length \+ helperNewsOf\(project\)\.length/);
  assert.match(PAGE, /if \(Number\(lb\.body\.untold\) > 0 && !lb\.body\.running\) \{ S\.bgUntold = Number\(lb\.body\.untold\) \|\| 0; return localWake\(id\); \}/);
  assert.match(PAGE, /const answeredNow = !!\(st\.answered \|\| fresh\.some\(\(e\) => e && e\.type === 'done' && !e\.agent\)\);\n\s+if \(answeredNow && !run\.answered\) \{ run\.answered = true;/, "the page marks the turn held");
});

// ── HH7: a local chat's helper in Plan, with the checker on (the default) ──
const ROOT = "/home/ana/site";
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const CHECKER = /^You are the safety checker of Coder's auto mode/;
const isSub = (req) => (req.messages || []).some((m) => m.role === "system" && String(m.content).startsWith("You are an agent for Coder"));
const LOOP = "for f in *.txt \"to do.txt\"; do echo \"===== $f =====\"; cat -- \"$f\"; echo; done";
async function helperJob({ mode = "plan", checker = true, checkerInPlan = true, verdict = '{"decision":"allow"}' } = {}) {
  const { runCoder } = await import("../container/coder-agent.mjs");
  const C = await import("../container/coder-checker.mjs");
  C.setCheckerLocal(true);
  const events = [], checks = [], ran = [], cards = [];
  let n = 0, s = 0;
  const main = [say("", [call("agent", { description: "Explore project folder", subagent_type: "Explore", prompt: "Show the text files.", run_in_background: false }, "a1")]), say("Done.")];
  const sub = [say("", [call("bash", { command: LOOP, description: "Show contents of all text files" }, "s1")]), say("The files are listed.")];
  await runCoder({
    send: async (req) => {
      const sys = req.messages && req.messages[0] && req.messages[0].content;
      if (CHECKER.test(String(sys || ""))) { checks.push(String(req.messages[1].content).split("THE ACTION TO JUDGE:\n")[1] || ""); return { message: { role: "assistant", content: verdict }, usage: { in: 1, out: 1 } }; }
      if (isSub(req)) return sub[Math.min(s++, sub.length - 1)];
      return main[Math.min(n++, main.length - 1)];
    },
    exec: async (x) => { ran.push(x.command); return { code: 0, output: "ok\n" }; },
    emit: (e) => events.push(e),
    ask: async (pid) => { cards.push(events.find((e) => e.type === "permission" && e.pid === pid)); return null; },
    here: () => ROOT, root: ROOT, home: "/home/ana", chatId: "hh7", toolSearch: "false", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p),
  }, { text: "Plan a small website", mode, rules: { allow: [], ask: [], deny: [], toolChoices: { ruled: [] } }, checker, checkerInPlan, local: { folder: ROOT, home: "/home/ana", platform: "linux", os: "Linux", shell: "/bin/bash" }, checkWhere: { key: "hh7-" + Math.random().toString(36).slice(2) } });
  return { events, checks, cards: cards.filter(Boolean), ran: ran.filter((c) => !/coder-tools\.mjs|CODER-AGENT-FILE/.test(c)) };
}

test("HH7 Plan with the checker on: a local chat's helper's command is checked, not asked; off, it asks as before", async () => {
  // (Plan's checker reaches the helper through helperCheckFor, which hands every helper of a local chat the chat's checker
  // settings in every mode since 2026-12-20: helper-auto-check-1220 HA7-HA11.)
  assert.match(AGENT, /who: "Coder's agent “" \+ label \+ "”", asHelper: true, github: false, \.\.\.helperCheckFor\(\)/, "through helperCheckFor (helper-auto-check-1220)");
  assert.match(AGENT, /return \{ \.\.\.cloud, checker: true, checkerInPlan: planChecks, planCheckIn: planChecks, autoMode, autoOff, checkWhere \};/);
  const a = await helperJob();
  assert.equal(a.cards.length, 0, "no card");
  assert.ok(a.checks.some((x) => x.startsWith("bash: " + LOOP)), "the checker judged it: " + a.checks.join(" | "));
  assert.ok(a.ran.includes(LOOP), "and it ran");
  // (Blocked by the checker: never run, no card.)
  const b = await helperJob({ verdict: '{"decision":"block","rule":"Test","reason":"no"}' });
  assert.equal(b.cards.length, 0);
  assert.ok(!b.ran.includes(LOOP));
  // (The switch "Use Auto's checker in Plan" off: the person is asked, as Claude Code asks without useAutoModeDuringPlan.)
  const c = await helperJob({ checkerInPlan: false });
  assert.equal(c.checks.filter((x) => x.startsWith("bash:")).length, 0);
  assert.equal(c.cards.length, 1, "asked");
  assert.match(c.cards[0].why, /^Its agent “Explore project folder”: /);
  // (Manual: the helper asks as before, no checker call for it.)
  const d = await helperJob({ mode: "default" });
  assert.equal(d.checks.filter((x) => x.startsWith("bash:")).length, 0);
});
