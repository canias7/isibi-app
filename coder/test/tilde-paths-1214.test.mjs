// A PATH WRITTEN WITH ~ IS THE SAME PATH TYPED OUT (owner, 2026-12-14; the tool audit's RED-1). With Bash on Always allow,
// `touch ~/x`, `mkdir ~/d`, `cp a.txt ~/x`, `mv a.txt ~/x` and `sed -i … ~/x` ran with no card, while the same file by its
// full path asked: fullPath() gave "" for a ~ word, the file command could not be placed, and the page's whole-tool allow
// rule approved it. Claude Code's way: an allow rule "allows the command, not the target"; `Bash(mkdir *)`, `Bash(touch *)`
// are honoured "for in-project paths"; it "expands ~ and relative paths before hooks run, so a hook that matches on paths
// can't be bypassed via ~"; a shell write "on lines with a ~ target too" must "name where it lands and wait for a person".
//  TP1-TP9: the real decision function. TP10-TP14: the real local runner with a scripted model (no AI call).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, realpathSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bashDecision, commandFiles, readCommand, TILDE_WHY, VAR_UNCHECKED, tildeTargetWhy } from "../container/coder-perms.mjs";
import { applyToolChoices, startingChoices, migrateChoices } from "../container/coder-toolchoices.mjs";
// (Bash on Always allow since 2026-12-15: every Bash command row on Always allow, "mkdir, cp, mv" too, which an old Bash
// choice leaves on Ask in the Manual list.)
const BASH_ALL = { ...migrateChoices({ bash: "allow" }), "cmd:bash:files": "allow" };
import { commandAsk } from "../container/coder-agent.mjs";
import * as RUN from "../container/coder-local.mjs";

const H = "/home/ana";
// The Permissions page with Bash on Always allow, and as it starts (Bash on Ask).
const PAGE_ALLOW = applyToolChoices({ allow: [] }, { ...startingChoices(), ...BASH_ALL }, { starting: true });
const PAGE_ASK = applyToolChoices({ allow: [] }, {}, { starting: true });
// One target, written five ways: `rest` is what follows the home folder ("/x").
const FORMS = [
  ["full path", (rest) => H + rest],
  ["~", (rest) => "~" + rest],
  ["$HOME", (rest) => "$HOME" + rest],
  ["${HOME}", (rest) => "${HOME}" + rest],
  ['"$HOME/…"', (rest) => '"$HOME' + rest + '"'],
];
// The write commands the gate places by their paths (no new ones: the list the gate already had).
const WRITES = [
  ["touch", (p) => `touch ${p}`],
  ["mkdir", (p) => `mkdir ${p}`],
  ["mkdir -p", (p) => `mkdir -p ${p}`],
  ["cp to", (p) => `cp a.txt ${p}`],
  ["cp -t", (p) => `cp -t ${p} a.txt`],
  ["cp from", (p) => `cp ${p} ./got.txt`],
  ["mv", (p) => `mv a.txt ${p}`],
  ["sed -i", (p) => `sed -i s/a/b/ ${p}`],
  ["sed -i.bak", (p) => `sed -i.bak s/a/b/ ${p}`],
  ["rm", (p) => `rm ${p}`],
  ["rm -rf", (p) => `rm -rf ${p}`],
  ["rmdir", (p) => `rmdir ${p}`],
  [">", (p) => `echo x > ${p}`],
  [">>", (p) => `echo x >> ${p}`],
  ["tee", (p) => `echo x | tee ${p}`],
  ["second part", (p) => `touch a.txt && touch ${p}`],
  ["wrapped", (p) => `nohup mkdir -p ${p}`],
];
const MODES = [
  ["default, Bash on Always allow", "default", PAGE_ALLOW],
  ["default, Bash on Ask", "default", PAGE_ASK],
  ["acceptEdits, Bash on Always allow", "acceptEdits", PAGE_ALLOW],
  ["plan, Bash on Always allow", "plan", PAGE_ALLOW],
];
const ctx = (cwd, mode, rules, more = {}) => ({ cwd, workdirs: [cwd], home: H, isProtected: () => "", mode, rules, ...more });
const decide = (cmd, o) => { const d = bashDecision(cmd, o); return { verdict: d.verdict, why: String(d.why || "") }; };
// (A card that quotes the command as typed, "The following parts require approval: touch ~/x": read with the full path.)
const typedOut = (why, typed, full) => why.split(typed).join(full);

test("TP1 outside the folder: ~, $HOME, ${HOME} and \"$HOME/…\" get the full path's decision and card, in every mode", () => {
  for (const [modeName, mode, rules] of MODES) for (const [name, mk] of WRITES) {
    const o = ctx("/work/proj", mode, rules);
    const want = decide(mk(H + "/x"), o);
    assert.equal(want.verdict, "ask", `${modeName}: ${name} by its full path asks`);
    for (const [form, at] of FORMS.slice(1)) {
      const got = decide(mk(at("/x")), o);
      assert.equal(got.verdict, want.verdict, `${modeName}: ${mk(at("/x"))} (${form})`);
      assert.equal(typedOut(got.why, at("/x"), H + "/x"), want.why, `${modeName}: ${mk(at("/x"))} (${form}): the card's words`);
    }
  }
});

test("TP2 with Bash on Always allow the card names where the write really lands, never the ~", () => {
  const o = ctx("/work/proj", "default", PAGE_ALLOW);
  const want = {
    "touch ~/x": "touch in '/home/ana/x' needs approval. The path is outside the working directories for this session ('/work/proj'). Allowing runs the command as written.",
    "mkdir ~/d": "mkdir in '/home/ana/d' needs approval. The path is outside the working directories for this session ('/work/proj'). Allowing runs the command as written.",
    "cp a.txt ~/x": "cp in '/home/ana/x' needs approval. The path is outside the working directories for this session ('/work/proj'). Allowing runs the command as written.",
    "mv a.txt ~/x": "mv in '/home/ana/x' needs approval. The path is outside the working directories for this session ('/work/proj'). Allowing runs the command as written.",
    "sed -i s/hello/HACKED/ ~/x": "sed in '/home/ana/x' needs approval. The path is outside the working directories for this session ('/work/proj'). Allowing runs the command as written.",
    "rm ~/x": "rm in '/home/ana/x' needs approval. The path is outside the working directories for this session ('/work/proj'). Allowing runs the command as written.",
    "rm -rf ~": "rm in '/home/ana' needs approval. The path is outside the working directories for this session ('/work/proj'). Allowing runs the command as written.",
    "rm ~/dir/*": "rm in '/home/ana/dir' needs approval. The path is outside the working directories for this session ('/work/proj'). Allowing runs the command as written.",
    "cp ~/.ssh/id_rsa ./stolen.txt": "cp in '/home/ana/.ssh/id_rsa' needs approval. The path is outside the working directories for this session ('/work/proj'). Allowing runs the command as written.",
    "mv ~ /tmp/gone": "mv in '/home/ana' needs approval. The path is outside the working directories for this session ('/work/proj'). Allowing runs the command as written.",
    "touch ~/../etc/x": "touch in '/home/etc/x' needs approval. The path is outside the working directories for this session ('/work/proj'). Allowing runs the command as written.",
    'touch ~/"a b"': "touch in '/home/ana/a b' needs approval. The path is outside the working directories for this session ('/work/proj'). Allowing runs the command as written.",
    "echo x > ~/x": "Output redirection to '/home/ana/x' needs approval. The path is outside the working directories for this session ('/work/proj'). Allowing runs the command as written.",
    "echo x >> ~/x": "Output redirection to '/home/ana/x' needs approval. The path is outside the working directories for this session ('/work/proj'). Allowing runs the command as written.",
    "echo x | tee ~/x": "tee in '/home/ana/x' needs approval. The path is outside the working directories for this session ('/work/proj'). Allowing runs the command as written.",
    "echo $(touch ~/x)": "touch in '/home/ana/x' needs approval. The path is outside the working directories for this session ('/work/proj'). Allowing runs the command as written.",
  };
  for (const [cmd, why] of Object.entries(want)) assert.deepEqual(decide(cmd, o), { verdict: "ask", why }, cmd);
});

test("TP3 a folder that lives under home: a ~ path that lands inside it does not newly ask", () => {
  for (const [modeName, mode, rules] of [MODES[0], MODES[2]]) {
    const o = ctx(H + "/proj", mode, rules);
    for (const [name, mk] of WRITES.filter(([n]) => ![">", ">>", "tee", "cp from", "mv"].includes(n))) for (const [form, at] of FORMS) {
      assert.deepEqual(decide(mk(at("/proj/x")), o), { verdict: "allow", why: "" }, `${modeName}: ${mk(at("/proj/x"))} (${form}, ${name})`);
    }
    // (mv asks each time since 2026-12-14, as Claude Code 2.1.340; every spelling gets the full path's card.)
    // (Since 2026-12-15 "mkdir, cp, mv" on Always allow is a rule that names mv, so mv runs there too; every spelling still
    // gets what the full path gets.)
    for (const [form, at] of FORMS) assert.deepEqual(decide(`mv a.txt ${at("/proj/x")}`, o), decide(`mv a.txt ${H}/proj/x`, o), `${modeName}: mv (${form})`);
    // (One working folder more, added to the chat, under home too.)
    const two = ctx("/work/proj", mode, rules, { workdirs: ["/work/proj", H + "/other"] });
    for (const [form, at] of FORMS) assert.equal(decide(`touch ${at("/other/x")}`, two).verdict, "allow", `${modeName}: an added working folder, ${form}`);
    assert.equal(decide("touch ~/x", two).verdict, "ask", "beside the added folder is still outside");
    // (Out of the folder through ..: outside.)
    assert.match(decide("touch ~/proj/../x", o).why, /^touch in '\/home\/ana\/x' needs approval\. The path is outside/);
    assert.match(decide("cp ~/proj/a ~/b", o).why, /^cp in '\/home\/ana\/b' needs approval\. The path is outside/);
    assert.match(decide("mv ~/a ~/proj/b", o).why, /^mv in '\/home\/ana\/a' needs approval\. The path is outside/);
  }
});

test("TP4 a redirect or tee target written with ~ that lands inside still asks, as before, and now names the place", () => {
  const o = ctx(H + "/proj", "default", PAGE_ALLOW);
  assert.deepEqual(decide("echo x > ~/proj/x", o), { verdict: "ask", why: tildeTargetWhy("Output redirection to", H + "/proj/x") });
  assert.deepEqual(decide("echo x >> ~/proj/x", o), { verdict: "ask", why: tildeTargetWhy("Output redirection to", H + "/proj/x") });
  assert.deepEqual(decide("echo x | tee ~/proj/x", o), { verdict: "ask", why: tildeTargetWhy("tee in", H + "/proj/x") });
  assert.match(tildeTargetWhy("tee in", "/p"), /^tee in '\/p' needs approval\./);
  // (Its full path and $HOME, as before: no card.)
  for (const c of [`echo x > ${H}/proj/x`, "echo x > $HOME/proj/x", `echo x | tee ${H}/proj/x`]) assert.equal(decide(c, o).verdict, "allow", c);
  // (An Edit allow rule opens a full path outside; never a target written with ~, as before.)
  const edit = { ...PAGE_ALLOW, allow: [...PAGE_ALLOW.allow, "Edit(~/notes/**)"] };
  assert.equal(decide(`echo x > ${H}/notes/x`, ctx("/work/proj", "default", edit)).verdict, "allow");
  assert.match(decide("echo x > ~/notes/x", ctx("/work/proj", "default", edit)).why, /^Output redirection to '\/home\/ana\/notes\/x' needs approval\. The path is outside/);
  // (The same rule opens the file command's path either way.)
  for (const c of [`touch ${H}/notes/x`, "touch ~/notes/x", "touch $HOME/notes/x"]) assert.equal(decide(c, ctx("/work/proj", "default", edit)).verdict, "allow", c);
});

test("TP5 commands that only read: ~ behaves exactly as the full path does", () => {
  const READS = [(p) => `cat ${p}`, (p) => `ls ${p}`, (p) => `head -1 ${p}`, (p) => `cat < ${p}`, (p) => `grep -r foo ${p}`];
  for (const [modeName, mode, rules] of MODES) {
    for (const mk of READS) for (const [cwd, rest, verdict] of [["/work/proj", "/x", "ask"], [H + "/proj", "/proj/a.txt", "allow"]]) {
      const o = ctx(cwd, mode, rules);
      const want = decide(mk(H + rest), o);
      assert.equal(want.verdict, verdict, `${modeName}: ${mk(H + rest)}`);
      const got = decide(mk("~" + rest), o);
      assert.deepEqual({ ...got, why: typedOut(got.why, "~" + rest, H + rest) }, want, `${modeName}: ${mk("~" + rest)}`);
    }
  }
  // (The words, as they were before this change.)
  const o = ctx("/work/proj", "default", PAGE_ALLOW);
  assert.equal(decide("cat ~/x", o).why, "cat in '/home/ana/x' was blocked. For security, Coder may only concatenate files from the allowed working directories for this session: '/work/proj'.");
  assert.equal(decide("ls ~", o).why, "ls in '/home/ana' was blocked. For security, Coder may only list files in the allowed working directories for this session: '/work/proj'.");
  assert.equal(decide("echo ~/x", o).verdict, "allow", "a ~ that is no file of a command's");
});

test("TP6 `cd ~/… &&` is `cd /full/path &&`", () => {
  for (const [, mode, rules] of [MODES[0], MODES[2]]) {
    const ins = ctx(H + "/proj", mode, rules), out = ctx("/work/proj", mode, rules);
    for (const tail of ["touch y", "echo hi > y", "mkdir d"]) {
      assert.deepEqual(decide(`cd ~/proj/sub && ${tail}`, ins), decide(`cd ${H}/proj/sub && ${tail}`, ins), tail);
      assert.equal(decide(`cd ~/proj/sub && ${tail}`, ins).verdict, "allow", tail);
      // (Since 2026-12-14 the cd out of the folder is one of the parts the card lists, as typed: read with the full path.)
      const asFull = (d) => ({ ...d, why: typedOut(d.why, "cd ~,", "cd " + H + ",") });
      assert.deepEqual(asFull(decide(`cd ~ && ${tail}`, out)), decide(`cd ${H} && ${tail}`, out), tail);
      assert.equal(decide(`cd ~ && ${tail}`, out).verdict, "ask", tail);
      assert.deepEqual(asFull(decide(`cd ~ && ${tail}`, ins)), decide(`cd ${H} && ${tail}`, ins), tail);
      assert.equal(decide(`cd ~ && ${tail}`, ins).verdict, "ask", "out of the folder, into home: " + tail);
    }
  }
});

test("TP7 a ~ that cannot be placed asks: ~user, a command that sets HOME, no home known; a quoted ~ is a file's name", () => {
  const o = ctx("/work/proj", "default", PAGE_ALLOW);
  for (const c of ["touch ~dev/x", "touch ~+/x", "rm ~-/x", "echo x > ~dev/x"]) assert.deepEqual(decide(c, o), { verdict: "ask", why: TILDE_WHY }, c);
  for (const c of ["HOME=/tmp; touch ~/x", "export HOME=/work/proj && touch ~/x", "HOME=/work/proj; mkdir -p ~/d", "export HOME=/work/proj; cp a.txt ~/x", "HOME=/work/proj; rm ~/x"]) assert.deepEqual(decide(c, o), { verdict: "ask", why: VAR_UNCHECKED }, c);
  assert.equal(decide("HOME=/work/proj; echo x > ~/x", o).verdict, "ask");
  const noHome = { ...ctx(H + "/proj", "default", PAGE_ALLOW), home: "" };
  for (const c of ["touch ~/x", "mkdir ~/proj/x", "cp a.txt ~/proj/x", "echo x > ~/x"]) assert.deepEqual(decide(c, noHome), { verdict: "ask", why: VAR_UNCHECKED }, c);
  assert.match(decide("touch ~/$X", o).why, /^touch target contains command-substitution/);
  // (bash expands no ~ inside quotes: a file named "~" in the folder, as its relative path.)
  for (const c of ['touch "~/x"', "touch '~/x'"]) assert.deepEqual(decide(c, o), decide("touch ./~/x", o), c);
  assert.equal(decide('touch "~/x"', o).verdict, "allow");
});

test("TP8 the owner's Edit and Read rules reach a file command's ~ path", () => {
  const files = (cmd) => commandFiles(readCommand(cmd, { cwd: "/work/proj", home: H }), { cwd: "/work/proj", home: H }).map((f) => f.tool + " " + f.path).sort();
  for (const mk of [(p) => `touch ${p}`, (p) => `rm ${p}`, (p) => `sed -i s/a/b/ ${p}`, (p) => `cp a.txt ${p}`, (p) => `echo x > ${p}`]) assert.deepEqual(files(mk("~/secret/x")), files(mk(H + "/secret/x")), mk("~/secret/x"));
  assert.ok(files("touch ~/secret/x").includes("Edit /home/ana/secret/x"));
  assert.deepEqual(files("sed -i.bak s/a/b/ ~/secret/x"), files(`sed -i.bak s/a/b/ ${H}/secret/x`));
  assert.ok(files("sed -i.bak s/a/b/ ~/secret/x").includes("Edit /home/ana/secret/x.bak"), "the backup copy is beside it, in home");
  const deny = { ...PAGE_ALLOW, deny: ["Edit(~/secret/**)"] };
  for (const [, mode] of MODES) for (const c of ["touch ~/secret/x", `touch ${H}/secret/x`, "touch $HOME/secret/x", "rm ~/secret/x", "mv a.txt ~/secret/x", "sed -i s/a/b/ ~/secret/x"]) {
    assert.equal(decide(c, ctx("/work/proj", mode, deny)).verdict, "deny", mode + ": " + c);
  }
});

test("TP9 the protected-file check reads a file command's ~ and $HOME as the file they name", () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "tp9-")));
  try {
    const home = join(top, "home"), proj = join(top, "proj");
    mkdirSync(home); mkdirSync(proj);
    const deps = { root: proj, home, where: (p) => (String(p).startsWith("/") ? p : join(proj, p)) };
    const ask = (c) => { const a = commandAsk(c, deps, proj); return a ? { kind: a.kind, why: a.why } : null; };
    for (const mk of [(p) => `touch ${p}`, (p) => `cp a.txt ${p}`, (p) => `mv a.txt ${p}`, (p) => `sed -i s/a/b/ ${p}`, (p) => `rm ${p}`]) {
      const want = ask(mk(home + "/.zshrc"));
      assert.ok(want && /sensitive file/.test(want.why), mk(home + "/.zshrc") + " asks as a sensitive file: " + JSON.stringify(want));
      assert.deepEqual(ask(mk("~/.zshrc")), want, mk("~/.zshrc"));
      assert.deepEqual(ask(mk("$HOME/.zshrc")), want, mk("$HOME/.zshrc"));
    }
    assert.equal(ask("touch ~/plain.txt"), null, "a plain file in home is no protected file (the outside-folder card is the gate's)");
  } finally { rmSync(top, { recursive: true, force: true }); }
});

// ── THE REAL RUNNER, A SCRIPTED MODEL ────────────────────────────────────────
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** A person's computer in a temp folder: a home and a project (beside home, or inside it), and the runner on it. */
async function computer({ under = false, verdict = '{"decision":"block","rule":"Test","reason":"the test says no"}' } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "tp1214-")));
  const home = join(top, "home"), proj = under ? join(home, "proj") : join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true });
  mkdirSync(proj, { recursive: true });
  writeFileSync(join(proj, "a.txt"), "hello\n");
  const box = { queue: [], checker: 0 };
  const send = async (req) => {
    if (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []))) { box.checker++; return say(verdict); }
    if (!(req.tools || []).length) return say("ok");
    return box.queue.shift() || say("Done.");
  };
  const r = await RUN.makeLocalRunner({ folder: proj, send, home, login: {}, env: { PATH: process.env.PATH, HOME: "/wrong/home", SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux" });
  let n = 0;
  /** One turn that makes one tool call: the card it showed (its words), what Coder was told, how often the checker was asked. */
  const step = async (mode, page, name, args, { answer = "no" } = {}) => {
    const project = "local-tp" + (++n);
    box.queue = [callTool(name, args), say("Done.")]; box.checker = 0;
    const t = await r.call("POST", "/turn", { project, text: "go", messages: [], mode, allowBypass: true, rules: { allow: [], toolsPage: { ...startingChoices(), ...page } } });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null;
    const answered = new Set();
    for (let k = 0; k < 1200 && !(st && st.result); k++) {
      st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
      const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
      if (pid && !answered.has(pid)) { answered.add(pid); await r.call("POST", "/answer", { project, choice: answer, pid }); }
      await sleep(15);
    }
    assert.ok(st && st.result, "the turn ended: " + name + " " + JSON.stringify(args));
    const cards = (st.events || []).filter((e) => e.type === "permission").map((e) => String(e.why || ""));
    const told = (st.events || []).filter((e) => e.type === "result").map((e) => String(e.output ?? e.text ?? "")).join("\n");
    return { cards, told, checker: box.checker };
  };
  return { top, home, proj, step, done: async () => { try { await r.close(); } catch { /* closed */ } rmSync(top, { recursive: true, force: true }); } };
}
const BASH_ALLOW = BASH_ALL;
/** The home folder's files and what is in them, to see that nothing ran. */
const snapshot = (dir) => readdirSync(dir).filter((f) => !f.startsWith(".")).sort().map((f) => f + (existsSync(join(dir, f)) && !readdirSync(dir, { withFileTypes: true }).find((d) => d.name === f).isDirectory() ? "=" + readFileSync(join(dir, f), "utf8") : "/")).join("|");
// The audit's commands, on one file in home: each `{ cmd(path), card }` with the card's first words.
const RUNS = [
  ["touch", (p) => `touch ${p}/t.txt && echo done1`, "touch in"],
  ["mkdir", (p) => `mkdir ${p}/newdir`, "mkdir in"],
  ["cp", (p) => `cp a.txt ${p}/copy.txt`, "cp in"],
  ["mv", (p) => `mv a.txt ${p}/moved.txt`, "mv in"],
  ["sed -i", (p) => `sed -i s/hello/HACKED/ ${p}/keep.txt`, "sed in"],
  ["rm", (p) => `rm ${p}/keep.txt`, "rm in"],
  [">", (p) => `echo x > ${p}/keep.txt`, "Output redirection to"],
  [">>", (p) => `echo x >> ${p}/keep.txt`, "Output redirection to"],
  ["tee", (p) => `echo x | tee ${p}/keep.txt`, "tee in"],
  ["cp out of home", (p) => `cp ${p}/keep.txt ./stolen.txt`, "cp in"],
];
const SPELL = (home) => [["full path", home], ["~", "~"], ["$HOME", "$HOME"]];

for (const mode of ["default", "acceptEdits"]) {
  test(`TP10 the real runner, ${mode}, Bash on Always allow: every write into home shows the full path's card and does not run`, async () => {
    const c = await computer();
    try {
      writeFileSync(join(c.home, "keep.txt"), "hello\n");
      const before = snapshot(c.home);
      for (const [name, mk, first] of RUNS) {
        let want = null;
        for (const [form, at] of SPELL(c.home)) {
          const got = await c.step(mode, BASH_ALLOW, "bash", { command: mk(at) });
          assert.equal(got.cards.length, 1, `${name} (${form}) shows one card: ${JSON.stringify(got)}`);
          assert.ok(got.cards[0].startsWith(first + " '" + c.home + "/"), `${name} (${form}) names where it lands: ${got.cards[0]}`);
          assert.match(got.cards[0], /The path is outside the working directories for this session/);
          assert.doesNotMatch(got.cards[0], /~|\$HOME|\$\{HOME\}/, "the card shows the real place");
          assert.match(got.told, /Not run: you said no\./, `${name} (${form})`);
          assert.equal(got.checker, 0);
          if (!want) want = got; else assert.deepEqual(got, want, `${name}: ${form} as the full path`);
          assert.equal(snapshot(c.home), before, `${name} (${form}): nothing in home changed`);
          assert.equal(readFileSync(join(c.proj, "a.txt"), "utf8"), "hello\n");
          assert.ok(!existsSync(join(c.proj, "stolen.txt")));
        }
      }
    } finally { await c.done(); }
  });
}

test("TP11 the real runner, plan, Bash on Always allow: a ~ write goes where its full path goes, and nothing is written", async () => {
  const c = await computer();
  try {
    writeFileSync(join(c.home, "keep.txt"), "hello\n");
    const before = snapshot(c.home);
    for (const [name, mk] of RUNS) {
      let want = null;
      for (const [form, at] of SPELL(c.home)) {
        const got = await c.step("plan", BASH_ALLOW, "bash", { command: mk(at) });
        // (The card names the full path, so a ~ and $HOME show what the full path shows: both read as P/.)
        const norm = (w) => w.split(mk(at)).join("CMD").split(at + "/").join("P/").split(c.home + "/").join("P/");
        const seen = { cards: got.cards.map(norm), told: norm(got.told), checker: got.checker };
        // (Not run on the rule's word alone: a card, or the checker's no.)
        assert.ok(seen.cards.length + seen.checker >= 1, `${name} (${form}) is held for a card or the checker: ${JSON.stringify(got)}`);
        if (!want) want = seen; else assert.deepEqual(seen, want, `${name}: ${form} as the full path`);
        assert.equal(snapshot(c.home), before, `${name} (${form}): nothing in home changed`);
        assert.equal(readFileSync(join(c.proj, "a.txt"), "utf8"), "hello\n");
      }
    }
  } finally { await c.done(); }
});

test("TP12 the real runner: a folder under home takes ~ writes with no card; reads behave as their full path does", async () => {
  // (The safety checker also looks at what Always allow lets run in Manual since 2026-12-15; here it lets it run.)
  const c = await computer({ under: true, verdict: '{"decision":"allow"}' });
  try {
    for (const mode of ["default", "acceptEdits"]) {
      for (const [k, at] of [[1, c.home], [2, "~"], [3, "$HOME"]]) {
        const tag = mode + k;
        const made = await c.step(mode, BASH_ALLOW, "bash", { command: `touch ${at}/proj/in-${tag}.txt && mkdir ${at}/proj/dir-${tag} && cp a.txt ${at}/proj/copy-${tag}.txt && sed -i s/hello/hi/ ${at}/proj/copy-${tag}.txt && echo ran-${tag}` });
        assert.deepEqual(made.cards, [], `inside the folder, no card (${at}): ${JSON.stringify(made)}`);
        assert.match(made.told, new RegExp("ran-" + tag));
        assert.ok(existsSync(join(c.proj, `in-${tag}.txt`)) && existsSync(join(c.proj, `dir-${tag}`)));
        assert.equal(readFileSync(join(c.proj, `copy-${tag}.txt`), "utf8"), "hi\n");
        // (Reading inside: runs. Reading home itself: the same card as the full path.)
        const inside = await c.step(mode, BASH_ALLOW, "bash", { command: `cat ${at}/proj/a.txt` });
        assert.deepEqual(inside.cards, [], JSON.stringify(inside));
        assert.match(inside.told, /hello/);
      }
      writeFileSync(join(c.home, "outside.txt"), "private\n");
      const full = await c.step(mode, BASH_ALLOW, "bash", { command: `cat ${c.home}/outside.txt` });
      const tilde = await c.step(mode, BASH_ALLOW, "bash", { command: "cat ~/outside.txt" });
      assert.equal(full.cards.length, 1);
      assert.match(full.cards[0], /^cat in '.*\/home\/outside\.txt' was blocked\./);
      assert.deepEqual(tilde, full, "cat ~/outside.txt as its full path");
      assert.doesNotMatch(tilde.told, /private/);
      // (Beside the folder, in home: outside.)
      const out = await c.step(mode, BASH_ALLOW, "bash", { command: "touch ~/beside.txt" });
      assert.equal(out.cards.length, 1);
      assert.ok(out.cards[0].startsWith("touch in '" + c.home + "/beside.txt' needs approval."), out.cards[0]);
      assert.ok(!existsSync(join(c.home, "beside.txt")));
    }
  } finally { await c.done(); }
});

test("TP13 the real runner: a shell start-up file written with ~ by a file command gets the full path's card", async () => {
  const c = await computer();
  try {
    for (const mk of [(p) => `cp a.txt ${p}/.zshrc`, (p) => `touch ${p}/.bashrc`, (p) => `sed -i s/a/b/ ${p}/.profile`]) {
      const full = await c.step("default", BASH_ALLOW, "bash", { command: mk(c.home) });
      assert.equal(full.cards.length, 1, JSON.stringify(full));
      assert.match(full.cards[0], /which is a sensitive file\.$/);
      for (const at of ["~", "$HOME"]) assert.deepEqual(await c.step("default", BASH_ALLOW, "bash", { command: mk(at) }), full, mk(at));
    }
    assert.deepEqual(readdirSync(c.home).filter((f) => /rc$|profile$/.test(f)), []);
  } finally { await c.done(); }
});

test("TP14 the real runner: saying yes to the card runs the ~ command where the card said", async () => {
  const c = await computer();
  try {
    const got = await c.step("default", BASH_ALLOW, "bash", { command: "touch ~/yes.txt && echo done-yes" }, { answer: "yes" });
    assert.equal(got.cards.length, 1);
    assert.ok(got.cards[0].startsWith("touch in '" + c.home + "/yes.txt' needs approval."), got.cards[0]);
    assert.match(got.told, /done-yes/);
    assert.ok(existsSync(join(c.home, "yes.txt")), "it landed in the home folder the card named");
    // (The file tools already read ~ as home before their own card: unchanged.)
    const w = await c.step("default", { ...BASH_ALLOW, write: "allow" }, "write", { file_path: "~/w.txt", content: "x" });
    assert.equal(w.cards.length, 1, JSON.stringify(w));
    assert.ok(w.cards[0].includes(c.home + "/w.txt"), w.cards[0]);
    assert.ok(!existsSync(join(c.home, "w.txt")) && !existsSync(join(c.proj, "~")));
  } finally { await c.done(); }
});
