// mv ASKS EACH TIME (owner, 2026-12-14: match Claude Code). Claude Code 2.1.340: "Changed accept edits mode to ask before
// every `mv`; headless, background and scheduled runs in that mode now need an allow rule such as `Bash(mv *)`". Coder had
// mv among Accept edits' file commands, so with Bash on Always allow (the Permissions page) `mv a b` inside the folder ran
// with no card. Now it shows the normal command card; a rule the owner wrote for it (`Bash(mv *)`) still runs it; cp, mkdir,
// touch, rm, rmdir and sed -i are as they were.
//  MV1-MV6: the real decision function. MV7-MV11: the real local runner with a scripted model (no AI call).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bashDecision } from "../container/coder-perms.mjs";
import { applyToolChoices, startingChoices, migrateChoices } from "../container/coder-toolchoices.mjs";
import * as RUN from "../container/coder-local.mjs";

const page = (choices, base = { allow: [] }) => applyToolChoices(base, choices, { starting: true });
const PAGE_ASK = page({});
const PAGE_ALLOW = page({ bash: "allow" });
const RULE_ASK = page({}, { allow: ["Bash(mv *)"] });
const RULE_ALLOW = page({ bash: "allow" }, { allow: ["Bash(mv *)"] });
// (THE PERMISSIONS PAGE, 2026-12-15: the old Bash row is gone; its Always allow moved to the command rows, except "mkdir, cp,
// mv", which stays at Ask, as mv asked then. A page where that row itself is Always allow, the owner's own choice: FILES_ALLOW.)
const FILES_ALLOW = page({ bash: "allow", "cmd:bash:files": "allow" });
const ctx = (mode, rules) => ({ cwd: "/work/proj", workdirs: ["/work/proj"], home: "/home/ana", isProtected: (p) => (/\/\.git\//.test(p) ? p : ""), mode, rules });
const verdict = (cmd, mode, rules) => bashDecision(cmd, ctx(mode, rules)).verdict;
const MOVES = ["mv a b", "mv -f a b", "mv a dir/", "mv a b && ls"];

test("MV1 Bash on Ask: mv asks, as before", () => {
  for (const cmd of MOVES) assert.equal(verdict(cmd, "default", PAGE_ASK), "ask", cmd);
});

test("MV2 Bash on Always allow: mv inside the folder now asks, with the normal command card", () => {
  for (const cmd of MOVES) {
    const d = bashDecision(cmd, ctx("default", PAGE_ALLOW));
    assert.equal(d.verdict, "ask", cmd);
    // (The "mkdir, cp, mv" row's Ask is the card's reason now, 2026-12-15.)
    assert.match(String(d.why), /^Permission rule Bash\(mv \*\) requires confirmation for this command\./, cmd + ": " + d.why);
    assert.ok(!d.safety, "a plain card, not a safety one");
    assert.doesNotMatch(String(d.why), /Claude|Anthropic/);
  }
  // (Spelled by a path, behind a variable or a wrapper, or with an option Coder does not know: still mv.)
  for (const cmd of ["/bin/mv a b", "LANG=C mv a b", "timeout 5 mv a b", "nohup mv a b", "mv -t dir a", "mv --backup a b", "ls && mv a b"]) assert.equal(verdict(cmd, "default", PAGE_ALLOW), "ask", cmd);
});

test("MV3 Accept edits itself asks before every mv, as Claude Code 2.1.340", () => {
  for (const cmd of MOVES) {
    assert.equal(verdict(cmd, "acceptEdits", PAGE_ASK), "ask", cmd);
    assert.equal(verdict(cmd, "acceptEdits", PAGE_ALLOW), "ask", cmd + " (Bash on Always allow)");
    assert.equal(verdict(cmd, "acceptEdits", { allow: [] }), "ask", cmd + " (no Permissions page)");
  }
});

test("MV4 a rule the owner wrote for mv still runs it, in every mode", () => {
  for (const cmd of MOVES) for (const mode of ["default", "acceptEdits", "plan"]) {
    assert.equal(verdict(cmd, mode, RULE_ASK), "allow", `${cmd} (${mode}, Bash on Ask)`);
    assert.equal(verdict(cmd, mode, RULE_ALLOW), "allow", `${cmd} (${mode}, Bash on Always allow)`);
    assert.equal(verdict(cmd, mode, { allow: ["Bash(mv *)"] }), "allow", `${cmd} (${mode}, no Permissions page)`);
  }
  // (A whole-tool rule the owner wrote, not the page's row, and an exact rule: as rules were.)
  assert.equal(verdict("mv a b", "default", { allow: ["Bash"] }), "allow");
  // (An exact rule against the row's Ask: the machine's soft-ask yield lets the person's rule win (MV9, coder-agent.mjs); here,
  // the row's ask rule is one the yield may set aside.)
  assert.ok(page({ bash: "allow" }, { allow: ["Bash(mv a b)"] }).toolChoices.softAsk.includes("Bash(mv *)"));
  // (The rule never approved a place outside the folder or a protected file, and still does not.)
  for (const rules of [RULE_ASK, RULE_ALLOW]) {
    assert.equal(verdict("mv a /tmp/x", "default", rules), "ask");
    assert.equal(verdict("mv a .git/hooks/pre-commit", "default", rules), "ask");
  }
  // (A deny rule still refuses.)
  assert.equal(verdict("mv a b", "default", page({ bash: "allow" }, { allow: [], deny: ["Bash(mv *)"] })), "deny");
});

test("MV5 plan: mv is held with Bash on Ask and on Always allow, and runs only by the owner's rule", () => {
  for (const cmd of MOVES) {
    assert.equal(verdict(cmd, "plan", PAGE_ASK), "ask", cmd);
    assert.equal(verdict(cmd, "plan", PAGE_ALLOW), "ask", cmd);
  }
});

test("MV6 cp, mkdir, touch, rm, rmdir and sed -i are unchanged, and so is git mv", () => {
  const SAME = ["cp a b", "cp a dir/", "cp -r a dir/", "mkdir d", "mkdir -p d/e", "touch f", "rm a", "rmdir d", "sed -i s/a/b/ a", "LANG=C cp a b", "timeout 5 mkdir d", "cp a b && ls"];
  for (const cmd of SAME) {
    assert.equal(verdict(cmd, "default", PAGE_ASK), "ask", cmd + " (Ask)");
    // (cp and mkdir are on the "mkdir, cp, mv" row, which the old Bash Always allow leaves at Ask: they ask until that row is
    // Always allow. The others are on Any other command and rm's row.)
    const filesRow = /^(LANG=C |timeout 5 )?(cp|mkdir) /.test(cmd);
    assert.equal(verdict(cmd, "default", PAGE_ALLOW), filesRow ? "ask" : "allow", cmd + " (Always allow)");
    assert.equal(verdict(cmd, "default", FILES_ALLOW), "allow", cmd + " (the files row on Always allow)");
    assert.equal(verdict(cmd, "acceptEdits", PAGE_ASK), "allow", cmd + " (Accept edits)");
    assert.equal(verdict(cmd, "plan", PAGE_ASK), "ask", cmd + " (plan)");
  }
  // (touch with an option or something in front: Accept edits asks, the page's Always allow runs it; both as before.)
  for (const cmd of ["touch -c f", "LANG=C touch f"]) {
    assert.equal(verdict(cmd, "acceptEdits", PAGE_ASK), "ask", cmd);
    assert.equal(verdict(cmd, "default", PAGE_ALLOW), "allow", cmd);
  }
  // (git mv is git's own command, not one of the file commands: as any other command.)
  assert.equal(verdict("git mv a b", "default", PAGE_ASK), "ask");
  assert.equal(verdict("git mv a b", "default", PAGE_ALLOW), "allow");
  assert.equal(verdict("git mv a b", "acceptEdits", PAGE_ASK), "ask");
  assert.equal(verdict("git mv a b", "default", RULE_ASK), "ask", "Bash(mv *) is no rule for git mv");
  // (One part mv, one part cp: only the mv is asked about.)
  const d = bashDecision("cp a c && mv a b", ctx("default", PAGE_ALLOW));
  assert.equal(d.verdict, "ask");
  // (Both are on the files row now: the row's Always allow runs both, mv too, as the owner's own choice of that row.)
  assert.equal(verdict("cp a c && mv a b", "default", FILES_ALLOW), "allow");
});

// ── THE REAL RUNNER, A SCRIPTED MODEL ────────────────────────────────────────
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** A person's computer in a temp folder (a home, a project with a.txt and a folder dir/), and the runner on it. */
async function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "mv1214-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true });
  mkdirSync(join(proj, "dir"), { recursive: true });
  const box = { queue: [], checker: 0 };
  const send = async (req) => {
    if (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []))) { box.checker++; return say(box.checkOk ? '{"decision":"allow"}' : '{"decision":"block","rule":"Test","reason":"the test says no"}'); }
    if (!(req.tools || []).length) return say("ok");
    return box.queue.shift() || say("Done.");
  };
  const r = await RUN.makeLocalRunner({ folder: proj, send, home, login: {}, env: { PATH: process.env.PATH, HOME: "/wrong/home", SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux" });
  let n = 0;
  // (The old Bash row, as a saved page from before 2026-12-15 moves it: into the command rows, migrateChoices. The starting
  // choices are already of the new kind, so a bare `bash` key next to them would be dropped.)
  const shellRows = (rows) => { if (!rows.bash) return rows; const { v: _v, ...m } = migrateChoices({ bash: rows.bash }); const { bash: _b, ...rest } = rows; return { ...m, ...rest }; };
  /** One turn that runs one command, a.txt put back first: the cards it showed, what Coder was told, the checker's count. */
  const step = async (mode, pageRows, command, { answer = "no", allow = [], guard = true, checkOk = false } = {}) => {
    box.checkOk = checkOk;
    const project = "local-mv" + (++n);
    for (const f of ["b.txt", "c.txt", join("dir", "a.txt")]) rmSync(join(proj, f), { force: true });
    rmSync(join(proj, "newdir"), { recursive: true, force: true });
    writeFileSync(join(proj, "a.txt"), "hello\n");
    box.queue = [callTool("bash", { command }), say("Done.")]; box.checker = 0;
    const t = await r.call("POST", "/turn", { project, text: "go", messages: [], mode, allowBypass: true, rules: { allow, toolsPage: { ...startingChoices(), ...(guard ? {} : { guardAll: "off" }), ...shellRows(pageRows) } } });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null;
    const answered = new Set();
    for (let k = 0; k < 1200 && !(st && st.result); k++) {
      st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
      const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
      if (pid && !answered.has(pid)) { answered.add(pid); await r.call("POST", "/answer", { project, choice: answer, pid }); }
      await sleep(15);
    }
    assert.ok(st && st.result, "the turn ended: " + command);
    const cards = (st.events || []).filter((e) => e.type === "permission").map((e) => String(e.why || ""));
    const told = (st.events || []).filter((e) => e.type === "result").map((e) => String(e.output ?? e.text ?? "")).join("\n");
    return { cards, told, checker: box.checker };
  };
  const has = (f) => existsSync(join(proj, f));
  return { top, home, proj, step, has, done: async () => { try { await r.close(); } catch { /* closed */ } rmSync(top, { recursive: true, force: true }); } };
}
// Each move, and the file it leaves when it runs.
const RUNS = [["mv a.txt b.txt", "b.txt"], ["mv -f a.txt b.txt", "b.txt"], ["mv a.txt dir/", "dir/a.txt"], ["mv a.txt b.txt && ls", "b.txt"]];

test("MV7 the real runner, Bash on Ask: mv shows a card and, on no, moves nothing (unchanged)", async () => {
  const c = await computer();
  try {
    for (const [cmd, to] of RUNS) {
      const got = await c.step("default", {}, cmd);
      assert.equal(got.cards.length, 1, cmd + ": " + JSON.stringify(got));
      assert.match(got.told, /Not run: you said no\./, cmd);
      assert.ok(c.has("a.txt") && !c.has(to), cmd + ": nothing moved");
    }
  } finally { await c.done(); }
});

test("MV8 the real runner, Bash on Always allow: mv now shows the command card; no leaves the file, yes moves it", async () => {
  const c = await computer();
  try {
    for (const mode of ["default", "acceptEdits"]) for (const [cmd, to] of RUNS) {
      const no = await c.step(mode, { bash: "allow" }, cmd);
      assert.equal(no.cards.length, 1, `${mode}: ${cmd} shows one card: ${JSON.stringify(no)}`);
      // (The "mkdir, cp, mv" row's Ask is the card's reason since 2026-12-15.)
      assert.match(no.cards[0], /^Permission rule Bash\(mv \*\) requires confirmation for this command\./, `${mode}: ${cmd}: ${no.cards[0]}`);
      assert.doesNotMatch(no.cards[0], /Claude|Anthropic/);
      assert.match(no.told, /Not run: you said no\./, cmd);
      assert.equal(no.checker, 0);
      assert.ok(c.has("a.txt") && !c.has(to), `${mode}: ${cmd}: nothing moved`);
      const yes = await c.step(mode, { bash: "allow" }, cmd, { answer: "yes" });
      assert.equal(yes.cards.length, 1, `${mode}: ${cmd}`);
      assert.ok(!c.has("a.txt") && c.has(to), `${mode}: ${cmd}: moved after yes`);
    }
  } finally { await c.done(); }
});

// (Since 2026-12-15 a command a rule allows in Manual goes to the safety checker too, "Check every Always allow command" on:
// here the checker always says no, so that switch is off for this test; permissions-1215 covers it on.)
test("MV9 the real runner: the owner's rule Bash(mv *) runs mv with no card, Bash on Ask or on Always allow", async () => {
  const c = await computer();
  try {
    for (const rows of [{}, { bash: "allow" }]) for (const [cmd, to] of RUNS) {
      // (With "&& ls" the whole command is not the rule's alone, so the checker is asked, as in Auto: it says yes here.)
      const got = await c.step("default", rows, cmd, { allow: ["Bash(mv *)"], guard: false, checkOk: true });
      assert.deepEqual(got.cards, [], `${JSON.stringify(rows)}: ${cmd}: ${JSON.stringify(got)}`);
      assert.ok(!c.has("a.txt") && c.has(to), `${JSON.stringify(rows)}: ${cmd}: moved`);
    }
  } finally { await c.done(); }
});

test("MV10 the real runner, plan: mv never runs on the page's Always allow alone; the owner's rule still runs it", async () => {
  const c = await computer();
  try {
    for (const [cmd, to] of RUNS) {
      // Bash on Ask: the page's own card, as for every command in plan (unchanged).
      // (2026-12-15: the files row's Ask, with Any other command on Ask, adds no rule; Plan follows the Manual list, so the
      // command's own card asks, never the checker in its place.)
      const ask = await c.step("plan", {}, cmd);
      assert.equal(ask.cards.length, 1, cmd + ": " + JSON.stringify(ask));
      assert.match(ask.cards[0], /^mv in '.*' needs approval\./);
      assert.equal(ask.checker, 0, "the checker is not asked in its place");
      assert.ok(c.has("a.txt") && !c.has(to), cmd + ": nothing moved");
      // The old Bash on Always allow (2026-12-15: the "mkdir, cp, mv" row stays at Ask): the row's card.
      const held = await c.step("plan", { bash: "allow" }, cmd);
      assert.equal(held.cards.length, 1, cmd + ": " + JSON.stringify(held));
      assert.match(held.cards[0], /^Permission rule Bash\(mv \*\) requires confirmation/);
      assert.ok(c.has("a.txt") && !c.has(to), cmd + ": nothing moved");
      // The owner's rule: runs, with no card ("Check every Always allow command" off; with "&& ls" the checker says yes).
      const ruled = await c.step("plan", { bash: "allow" }, cmd, { allow: ["Bash(mv *)"], guard: false, checkOk: /&&/.test(cmd) });
      assert.deepEqual(ruled.cards, [], cmd + ": " + JSON.stringify(ruled));
      assert.equal(ruled.checker, /&&/.test(cmd) ? 1 : 0);
      assert.ok(!c.has("a.txt") && c.has(to), cmd + ": moved by the owner's rule");
    }
  } finally { await c.done(); }
});

test("MV11 the real runner, Bash on Always allow: cp, mkdir and touch still run with no card", async () => {
  const c = await computer();
  try {
    // (The files row on Always allow, 2026-12-15: the old Bash Always allow leaves it at Ask, so cp and mkdir ask until it is.)
    for (const mode of ["default", "acceptEdits"]) {
      // (The safety checker looks at them too, since 2026-12-15, in Manual: it says yes here.)
      const got = await c.step(mode, { bash: "allow", "cmd:bash:files": "allow" }, "cp a.txt c.txt && mkdir newdir && touch newdir/t.txt && echo ran-" + mode, { checkOk: true });
      assert.deepEqual(got.cards, [], JSON.stringify(got));
      assert.match(got.told, new RegExp("ran-" + mode));
      assert.ok(c.has("c.txt") && c.has("newdir/t.txt") && c.has("a.txt"));
      assert.equal(readFileSync(join(c.proj, "c.txt"), "utf8"), "hello\n");
    }
  } finally { await c.done(); }
});
