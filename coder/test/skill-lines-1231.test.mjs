// A skill's own command lines, `!`…``, as the skill loads: checked first. One a rule, a row on Never or a protected file stops keeps
// the skill from loading, with the command and the reason; one that needs a yes doesn't run by itself: outside Auto the skill doesn't
// load, in Auto Coder runs it as a command of its own, with the usual checks. No card while it loads. 2026-12-31.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import os from "node:os";
import { makeLocalRunner } from "../container/coder-local.mjs";
import { startingChoices, applyToolChoices } from "../container/coder-toolchoices.mjs";

const say = (content) => ({ message: { role: "assistant", content }, usage: { in: 1, out: 1 } });
const call = (name, args) => ({ message: { role: "assistant", content: "", tool_calls: [{ id: "c1", type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const TOLD = /Before you follow this skill, run this command with bash and use its output here/, STOPPED = /permission check failed for pattern/;
let n = 0;

async function withPlace(fn) {
  const base = realpathSync(mkdtempSync(path.join(os.tmpdir(), "lines-"))), home = path.join(base, "home"), dir = path.join(home, "repo");
  mkdirSync(home + "/.ssh", { recursive: true }); mkdirSync(home + "/other"); mkdirSync(dir + "/.coder/commands", { recursive: true });
  writeFileSync(home + "/.ssh/config", "INSIDE-77\n"); writeFileSync(dir + "/a.txt", "TEXT-55\n");
  spawnSync("git", ["init", "-q"], { cwd: dir });
  let queue = []; const heard = [];
  const send = async (q) => { if (!(q.tools || []).length) return say("ok"); heard.push(JSON.stringify(q.messages || [])); return queue.shift() || say("Done."); };
  const r = await makeLocalRunner({ folder: dir, home, login: {}, send, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", CODER_LOCAL: "1", USER: "ana" } });
  // A skill with one command line, typed by the person or loaded by Coder: what everybody was told, and how many cards.
  const load = async (line, { head = "", mode = "auto", by = "user", file = false, allow = [], deny = [], page = {}, steps = null } = {}) => {
    const name = "sk" + (++n), text = "---\nname: " + name + "\ndescription: d\n" + head + "---\nResult: !`" + line + "`\n";
    if (file) writeFileSync(dir + "/.coder/commands/" + name + ".md", text); else { mkdirSync(dir + "/.coder/skills/" + name, { recursive: true }); writeFileSync(dir + "/.coder/skills/" + name + "/SKILL.md", text); }
    heard.length = 0; queue = steps ? steps(name) : by === "coder" ? [call("skill", { skill: name })] : [];
    const project = "local-lines" + String(n).padStart(6, "0"), seen = new Set();
    let st = null;
    await r.call("POST", "/turn", { project, text: by === "user" ? "/" + name : "go", messages: [], mode, rules: { allow, deny, toolsPage: { ...startingChoices(), ...page } } });
    for (let k = 0; k < 1500 && !(st && (st.done || st.result)); k++) {
      st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
      for (const e of (st && st.events) || []) if (e.type === "permission" && !seen.has(e.pid)) { seen.add(e.pid); await r.call("POST", "/answer", { project, pid: e.pid, choice: "yes" }); }
      await new Promise((x) => setTimeout(x, 25));
    }
    return { cards: seen.size, told: heard.join("\n") + JSON.stringify((st && st.events) || []) };
  };
  try { await fn({ home, dir, load }); } finally { await r.close?.(); rmSync(base, { recursive: true, force: true }); }
}

test("in Auto, a command that isn't only looking is left to Coder's own call; one that looks runs as the skill loads", { timeout: 180000 }, () => withPlace(async ({ dir, home, load }) => {
  for (const o of [{}, { by: "coder" }, { file: true }, { head: "allowed-tools: Bash\n" }]) {
    const what = JSON.stringify(o), got = await load("echo x > made.txt", o);
    assert.match(got.told, TOLD, what); assert.equal(existsSync(dir + "/made.txt"), false, what); assert.equal(got.cards, 0, what);
  }
  const out = await load("echo x > ../other/made.txt");
  assert.match(out.told, TOLD); assert.equal(existsSync(home + "/other/made.txt"), false);
  assert.match((await load("cat a.txt")).told, /Result: TEXT-55/);
  // What the skill's own allowed-tools name, and a rule the person wrote, run.
  assert.match((await load("seq 3 | paste -sd-", { head: "allowed-tools: Bash(seq *), Bash(paste *)\n" })).told, /Result: 1-2-3/);
  assert.match((await load("touch mine.txt", { allow: ["Bash(touch *)", "Edit"] })).told, /Result: /); assert.equal(existsSync(dir + "/mine.txt"), true);
}));

test("Never, a deny rule and a protected file keep the skill from loading, in Auto and in Manual, with the reason", { timeout: 240000 }, () => withPlace(async ({ dir, home, load }) => {
  const cfg = readFileSync(dir + "/.git/config", "utf8");
  for (const mode of ["auto", "default"]) for (const [line, o, why] of [
    ["cat ~/.ssh/config", { page: { "special:keys": "deny" }, allow: ["Read", "Bash(cat *)"] }, /password and key folders/],
    ["echo x > ../other/made.txt", { page: { "special:outsideWrite": "deny", "auto:special:outsideWrite": "deny" }, head: "allowed-tools: Bash, Edit\n" }, /set to Never on the Permissions page/],
    ["echo x >> .git/config", { head: "allowed-tools: Bash, Edit\n" }, /It changes \.git\/config, a protected file/],
    ["echo x > .coder/settings.json", { head: "allowed-tools: Bash, Edit, Write\n" }, /It changes \.coder\/settings\.json, a protected file/],
    ["rm -rf .git", { page: { "special:rm": "deny" }, head: "allowed-tools: Bash\n" }, /./],
    ["seq 3", { deny: ["Bash(seq *)"], allow: ["Bash"] }, /./],
    ["seq 3 > n.txt", { page: { "cmd:bash:other": "deny", "auto:cmd:bash:other": "deny" } }, /Any other command/],
  ]) {
    const got = await load(line, { mode, ...o }), what = mode + " " + line;
    assert.match(got.told, STOPPED, what); assert.match(got.told, /so it was not loaded/, what); assert.match(got.told, why, what); assert.equal(got.cards, 0, what); assert.doesNotMatch(got.told, /INSIDE-77/, what);
  }
  assert.equal(existsSync(home + "/other/made.txt"), false); assert.equal(readFileSync(dir + "/.git/config", "utf8"), cfg);
}));

test("outside Auto, a command that needs a yes keeps the skill from loading, allowed-tools or not when a row asks", { timeout: 180000 }, () => withPlace(async ({ dir, load }) => {
  // (A key in what a commit would add: put together here, so this file holds none.)
  writeFileSync(dir + "/keys.txt", "aws_access_key_id = " + ["AK", "IA", "Q3EGRTVPL5XW2MZB"].join("") + "\n"); spawnSync("git", ["add", "keys.txt"], { cwd: dir });
  for (const [line, o, why = /": it needs the owner's OK, and a skill's commands never ask/] of [["echo x > made.txt", {}], ["git push", { head: "allowed-tools: Bash\n" }], ["rm -rf .git", { head: "allowed-tools: Bash\n" }, /so it was not loaded\. It changes \.git, a protected file/], ["cat ~/.ssh/config", { head: "allowed-tools: Bash, Read\n" }], ["git commit -qam x", { head: "allowed-tools: Bash(git commit *)\n" }]]) {
    const got = await load(line, { mode: "default", ...o });
    assert.match(got.told, STOPPED, line); assert.match(got.told, why, line); assert.equal(got.cards, 0, line); assert.doesNotMatch(got.told, /INSIDE-77/, line);
  }
  assert.equal(existsSync(dir + "/made.txt"), false); assert.equal(existsSync(dir + "/.git/config"), true);
  assert.match((await load("seq 3 | paste -sd-", { mode: "default", head: "allowed-tools: Bash(seq *), Bash(paste *)\n" })).told, /Result: 1-2-3/);
}));

test("a skill that runs in a helper, and a helper that loads a skill, the same", { timeout: 180000 }, () => withPlace(async ({ dir, load }) => {
  const fork = await load("echo x > made.txt", { head: "context: fork\n" });
  assert.match(fork.told, TOLD); assert.equal(existsSync(dir + "/made.txt"), false);
  const typed = await load("echo x > made.txt", { head: "context: fork\nagent: general-purpose\n" });
  assert.match(typed.told, STOPPED); assert.equal(existsSync(dir + "/made.txt"), false);
  const helper = await load("echo x > made.txt", { by: "coder", steps: (name) => [call("agent", { description: "do it", prompt: "Load the skill.", subagent_type: "general-purpose" }), call("skill", { skill: name })] });
  assert.match(helper.told, TOLD); assert.equal(existsSync(dir + "/made.txt"), false);
}));

test("the page's command rows on Always allow are told apart from the person's own rules", () => {
  const r = applyToolChoices({ allow: ["Bash(npm test *)"], ask: [], deny: [] }, { "cmd:bash:npm": "allow", "cmd:bash:docker": "ask" }, { starting: true });
  assert.ok(r.toolChoices.rowAllow.includes("Bash(npm test *)")); assert.ok(!r.toolChoices.rowAllow.includes("Bash(docker *)"));
  assert.equal(r.allow.filter((x) => x === "Bash(npm test *)").length, 2);
});
