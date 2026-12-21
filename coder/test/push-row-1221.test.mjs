// THE GIT PUSH ROW DECIDES A LOCAL CHAT'S PUSH (the owner, 2026-12-21, "B"): on the Permissions page, git push's Always allow
// pushes with no card (Manual and Auto), Ask asks (the default, in both lists), Never refuses. Before, the rule of 2026-12-10
// ("Coder never pushes on its own") asked for every push whatever the row said. The Bash tool's own push, through the real
// runner, is BV7 in bash-live-1221.test.mjs.
//   PR1  the rows: git push starts at Ask in Manual and Auto, its Auto list offers Ask too; the page's value reaches the machine
//        (toolChoices.gitPush); an old Bash row on Always allow no longer turns git push on when moved over
//   PR2  the card's words: the remote's host (github.com, gitlab.com, a company's own), "Pushing asks first." when unknown;
//        a pull request keeps its own words; which pushes the row decides (no force, no pull request)
//   PR3  push_branch follows the git push row, end to end with the real local runner and a real bare repository: Ask asks
//        (a no pushes nothing), Always allow pushes with no card, Never refuses; push_branch's own Always allow still works
//   PR4  the wiring: the push card only while the row is on Ask; a force push and the secret scan unchanged
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, realpathSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as G from "../container/local-git.mjs";
import { CMD_ROWS, rowChoices, rowDefault, startingChoices, applyToolChoices, migrateChoices } from "../container/coder-toolchoices.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..");
const made = [];
const tmp = (n) => { const d = realpathSync(mkdtempSync(path.join(tmpdir(), "pr1221-" + n + "-"))); made.push(d); return d; };
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const GENV = { ...process.env, GIT_AUTHOR_NAME: "Ana", GIT_AUTHOR_EMAIL: "ana@x.y", GIT_COMMITTER_NAME: "Ana", GIT_COMMITTER_EMAIL: "ana@x.y", GIT_CONFIG_NOSYSTEM: "1" };
const git = (cwd, ...a) => execFileSync("git", a, { cwd, env: GENV, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();

test("PR1 git push starts at Ask in Manual and Always allow in Auto (Auto: Always allow or Never only, owner 2026-12-21), and its value reaches the machine", () => {
  for (const shell of ["bash", "powershell"]) {
    const row = CMD_ROWS.find((r) => r.id === "cmd:" + shell + ":git-push");
    assert.equal(rowDefault(row, "manual"), "ask"); assert.equal(rowDefault(row, "auto"), "allow");
    assert.deepEqual(rowChoices(row, "manual"), ["allow", "ask", "deny"]);
    assert.deepEqual(rowChoices(row, "auto"), ["allow", "deny"]);
    const force = CMD_ROWS.find((r) => r.id === "cmd:" + shell + ":force-push");
    assert.deepEqual(rowChoices(force, "auto"), ["ask", "deny"], "force push unchanged");
    assert.equal(rowDefault(force, "auto"), "deny");
  }
  // (Other ordinary rows keep Auto's two choices.)
  assert.deepEqual(rowChoices(CMD_ROWS.find((r) => r.id === "cmd:bash:git-commit"), "auto"), ["allow", "deny"]);
  const tc = (choices, list) => applyToolChoices({ allow: [], ask: [], deny: [], list }, { ...startingChoices(), ...choices }).toolChoices;
  const on = (choices, list = "manual") => { const r = applyToolChoices({ allow: [], ask: [], deny: [], ...(list === "auto" ? { list: "auto" } : {}) }, { ...startingChoices(), ...choices }); return r; };
  void tc;
  assert.deepEqual(on({}).toolChoices.gitPush, { Bash: "ask", PowerShell: "ask" });
  const a = on({ "cmd:bash:git-push": "allow", "cmd:powershell:git-push": "deny" });
  assert.deepEqual(a.toolChoices.gitPush, { Bash: "allow", PowerShell: "deny" });
  assert.ok(a.allow.includes("Bash(git push *)")); assert.ok(a.deny.includes("PowerShell(git push *)"));
  // (An old Bash row on Always allow, moved over: every ordinary row on, but not git push.)
  const m = migrateChoices({ bash: "allow" });
  assert.equal(m["cmd:bash:git-push"], undefined); assert.equal(m["auto:cmd:bash:git-push"], undefined);
  assert.equal(m["cmd:bash:git-commit"], "allow");
  assert.equal(migrateChoices({ bash: "deny" })["auto:cmd:bash:git-push"], "deny");
});

test("PR2 the push card names the remote's host; which pushes the row decides", () => {
  assert.equal(G.aiPushWhy("git push origin main", "github.com"), "Pushing to github.com asks first.");
  assert.equal(G.aiPushWhy("git push gl main", "gitlab.com"), "Pushing to gitlab.com asks first.");
  assert.equal(G.aiPushWhy("git push"), "Pushing asks first.");
  assert.equal(G.aiPushWhy("gh pr create --title x"), "Opening a pull request on GitHub always asks first.");
  assert.equal(G.aiPushWhy("git status"), "");
  assert.ok(!/GitHub/.test(G.aiPushWhy("git push", "")), "never says GitHub for a push it can't place");
  for (const [u, h] of [["https://github.com/a/b.git", "github.com"], ["git@gitlab.com:a/b.git", "gitlab.com"], ["ssh://git@git.acme.dev:2222/a.git", "git.acme.dev"], ["https://user@bitbucket.org/a/b", "bitbucket.org"], ["/srv/repos/a.git", ""], ["../a.git", ""], ["file:///srv/a.git", ""], ["C:\\repos\\a.git", ""]]) assert.equal(G.hostOfUrl(u), h, u);
  // (Read in the folder: the remote named, else origin, else the only remote; a URL in the command itself.)
  const d = tmp("host"); git(d, "init", "-q", "-b", "main");
  assert.equal(G.pushHostOf("git push", d, GENV), "", "no remote");
  git(d, "remote", "add", "work", "git@git.acme.dev:team/app.git");
  assert.equal(G.pushHostOf("git push", d, GENV), "git.acme.dev", "the only remote");
  git(d, "remote", "add", "origin", "https://github.com/ana/shop.git");
  git(d, "config", "url./elsewhere.pushInsteadOf", "https://github.com/ana/shop.git");
  assert.equal(G.pushHostOf("git push -u", d, GENV), "github.com", "origin, as written (not its insteadOf)");
  assert.equal(G.pushHostOf("cd x && git push work HEAD", d, GENV), "git.acme.dev");
  assert.equal(G.pushHostOf("git push https://gitlab.com/a/b.git main", d, GENV), "gitlab.com");
  // (The row decides a plain push only: a force push and a pull request keep their own way.)
  for (const c of ["git push", "git push origin main", "git push -u origin HEAD", "env A=1 git push", "git push --tags"]) assert.equal(G.plainGitPush(c), true, c);
  for (const c of ["git push --force", "git push -f origin x", "git push origin +main", "git push --force-with-lease", "git push --mirror", "gh pr create", "git push && gh pr create --fill", "git status"]) assert.equal(G.plainGitPush(c), false, c);
});

function clone() {
  const bare = tmp("bare"), seed = tmp("seed"), work = tmp("work");
  git(bare, "init", "-q", "--bare", "-b", "main");
  git(seed, "init", "-q", "-b", "main"); writeFileSync(path.join(seed, "a.txt"), "one\n"); git(seed, "add", "-A"); git(seed, "commit", "-qm", "first");
  git(seed, "push", "-q", bare, "main");
  git(work, "clone", "-q", bare, ".");
  git(work, "remote", "set-url", "origin", "https://github.com/ana/shop.git");
  git(work, "config", "url." + bare + ".pushInsteadOf", "https://github.com/ana/shop.git");
  git(work, "config", "user.name", "Ana"); git(work, "config", "user.email", "ana@x.y");
  return { bare, work };
}
function harness(spec) {
  const dir = tmp("spec"), file = path.join(dir, "spec.json");
  writeFileSync(file, JSON.stringify({ agent: path.join(ROOT, "container"), home: tmp("home"), worker: true, ...spec }));
  return new Promise((ok, no) => {
    const p = spawn(process.execPath, [path.join(HERE, "local-bugs-harness.mjs"), file], { env: { ...GENV, NODE_TEST_CONTEXT: "" }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err += d; });
    const t = setTimeout(() => p.kill("SIGKILL"), 110_000);
    p.on("close", () => { clearTimeout(t); let j = null; try { j = JSON.parse(out.trim().split("\n").pop()); } catch { j = null; } if (!j || j.error) return no(new Error("harness: " + ((j && j.error) || err.slice(-600)))); ok(j); });
  });
}
const has = (bare, b) => { try { git(bare, "rev-parse", "--verify", b); return true; } catch { return false; } };
const page = (x) => ({ allow: [], toolsPage: { ...startingChoices(), guardAll: "off", write: "allow", "auto:write": "allow", ...x } });
const cards = (j) => j.events.filter((e) => e.type === "permission");

test("PR3 push_branch follows the git push row: Ask asks, Always allow pushes with no card, Never refuses", { timeout: 300_000 }, async () => {
  const run = (folder, rules, extra = {}) => harness({ folder, turn: { kind: "github" }, ghConnected: true, mode: "default", rules, answer: false, waitMs: 8000, calls: [{ name: "write", args: { path: "c.txt", content: "hi\n" } }, { name: "push_branch", args: { message: "Add c" } }], ...extra });
  // Ask (the default): one card (push_branch's own row's, which stands for the push card); answered no, nothing pushed.
  const a = clone();
  const ask = await run(a.work, page({}));
  assert.equal(cards(ask).length, 1, JSON.stringify(cards(ask)));
  assert.equal(has(a.bare, "coder/local-bugs1"), false);
  // With no Permissions page sent: the push card, naming the remote's host.
  const a2 = clone();
  const ask2 = await run(a2.work, { allow: [] }, { mode: "acceptEdits" });
  assert.deepEqual(cards(ask2).map((e) => e.why), ["Pushing to github.com asks first."]);
  assert.equal(has(a2.bare, "coder/local-bugs1"), false);
  // Always allow: no card, pushed.
  const b = clone();
  const yes = await run(b.work, page({ "cmd:bash:git-push": "allow" }));
  assert.deepEqual(cards(yes), [], JSON.stringify(cards(yes)));
  assert.equal(has(b.bare, "coder/local-bugs1"), true, JSON.stringify(yes.replies));
  assert.equal(has(b.bare, "main") && git(b.bare, "log", "-1", "--format=%s", "main"), "first", "main untouched");
  // Never: refused, whatever push_branch's own row says.
  const c = clone();
  const never = await run(c.work, page({ "cmd:bash:git-push": "deny", "github:push_branch": "allow" }));
  assert.deepEqual(cards(never), []);
  assert.equal(has(c.bare, "coder/local-bugs1"), false);
  assert.match(String(never.replies[1].output), /"git push" is set to Never/);
  // push_branch's own row on Always allow still lets it go with git push on Ask.
  const d = clone();
  const own = await run(d.work, page({ "github:push_branch": "allow" }));
  assert.deepEqual(cards(own), []);
  assert.equal(has(d.bare, "coder/local-bugs1"), true);
  // Auto with git push on Always allow: no push card; the safety checker looks first (here it gives no verdict, so the person
  // is asked on the checker's card, and a no pushes nothing).
  const e = clone();
  const au = await run(e.work, page({ "auto:cmd:bash:git-push": "allow" }), { mode: "auto" });
  assert.ok(!cards(au).some((x) => /^Pushing/.test(String(x.why))), JSON.stringify(cards(au)));
  assert.ok(cards(au).every((x) => /checker/i.test(String(x.why))), JSON.stringify(cards(au)));
});

test("PR4 the wiring: the push card only on Ask; a force push, a pull request and the secret scan unchanged", () => {
  const AGENT = readFileSync(path.join(ROOT, "container/coder-agent.mjs"), "utf8");
  assert.match(AGENT, /if \(!ask && onLocal && !c\.rerun && !\(plainGitPush\(command\) && pushRowOf\(c\.ps \? "PowerShell" : "Bash"\) === "allow"\)\)/);
  assert.match(AGENT, /aiPushWhy\(command, pushHostOf\(command, /);
  // (The secret scan comes after, for every push: an Always allow push is scanned too, BV7.)
  const wire = AGENT.indexOf("pushRowOf(c.ps ? \"PowerShell\" : \"Bash\") === \"allow\"");
  assert.ok(wire > 0 && AGENT.indexOf("const sc = await secretScan(command);", wire) > wire);
  // (push_branch: the secret scan first, then the row.)
  const gate = AGENT.indexOf("const pushGate = async");
  assert.ok(AGENT.indexOf("const sc = await secretScan(\"\", true);", gate) < AGENT.indexOf("const pushRow = kind === \"push_branch\" ? pushRowOf(\"Bash\") : \"ask\";", gate));
  assert.doesNotMatch(AGENT, /Pushing to GitHub always asks first/);
  // (The page's rows come from the same module: the Auto list's Ask for git push is offered there.)
  assert.match(readFileSync(path.join(ROOT, "src/coder-routes.mjs"), "utf8"), /offer: Object\.fromEntries\(LISTS\.map\(\(l\) => \[l, rowChoices\(r, l\)\]\)\)/);
});
