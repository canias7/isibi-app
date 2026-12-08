// A LOCAL CHAT STAYS ISOLATED IN ITS WORKTREE (2026-12-08, the owner: "match Claude Code"). Turn 1 enters a worktree; turn 2
// (the next message, or a resume) comes back to it with the guard on: an edit or a command in the main checkout is refused,
// the top bar shows the worktree. And enter_worktree fetches the default branch first when it is over a day old.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile } from "node:fs/promises";
import { realpathSync, readFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCoder } from "../container/coder-agent.mjs";
import { saveLocalTurn } from "../src/coder-local.mjs";

const call = (name, args, id = name + Math.random().toString(36).slice(2, 7)) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const scripted = (steps) => { let i = 0; const seen = []; return { seen, send: async (req) => { seen.push(req); return steps[Math.min(i++, steps.length - 1)]; } }; };
const sh = (cwd, script) => { const r = spawnSync("bash", ["-c", script], { cwd, encoding: "utf8", env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } }); return { code: r.status, output: (r.stdout || "") + (r.stderr || "") }; };
const LOCAL = (folder) => ({ folder, platform: "darwin", os: "Darwin 24.0", shell: "/bin/zsh", git: true });
async function repo() {
  const d = realpathSync(await mkdtemp(join(tmpdir(), "coder-wtg-")));
  const bare = d + "-origin.git";
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", bare]);
  const g = (...a) => execFileSync("git", ["-C", d, ...a], { encoding: "utf8" });
  g("init", "-q", "-b", "main"); g("config", "user.email", "t@t"); g("config", "user.name", "t");
  await writeFile(join(d, "a.txt"), "a\n"); g("add", "."); g("commit", "-q", "-m", "one");
  g("remote", "add", "origin", bare); g("push", "-q", "origin", "main"); g("remote", "set-head", "origin", "main");
  return { d, g };
}
/** The chat's shell: a cd carries over, as the runner's does; every command is kept. */
const shell = (d) => { const st = { cwd: d, ran: [] }; st.exec = async ({ command }) => { st.ran.push(command); const r = sh(st.cwd, command + "\necho \"@@PWD $(pwd -P)\""); const p = /@@PWD (.*)/.exec(r.output); if (p) st.cwd = p[1].trim(); return { code: r.code, output: r.output.replace(/@@PWD .*\n?/, "") }; }; return st; };
const toolOut = (s) => s.seen.at(-1).messages.filter((m) => m.role === "tool").map((m) => m.content).join("\n");

test("WG1 a local chat's next message stays isolated in the worktree it entered", async () => {
  const { d } = await repo();
  const st = shell(d);
  const t1 = scripted([say("", [call("enter_worktree", { name: "fix" })]), say("In.")]);
  await runCoder({ send: t1.send, exec: st.exec, emit: () => {}, ask: async () => ({ choice: "yes" }), root: d }, { text: "go", mode: "auto", local: LOCAL(d) });
  const wt = join(d, ".claude/worktrees/fix");
  assert.equal(st.cwd, wt, "turn 1 ends in the worktree");
  // Turn 2: the runner put the commands back where they left off (the chat's saved cwd); a new job, as the next message is.
  const t2 = scripted([
    say("", [call("edit", { path: join(d, "a.txt"), old_string: "a", new_string: "MAIN" })]),
    say("", [call("bash", { command: "cd " + d + " && echo x > b.txt" })]),
    say("Done."),
  ]);
  const events = [];
  await runCoder({ send: t2.send, exec: st.exec, emit: (e) => events.push(e), ask: async () => ({ choice: "yes" }), root: d }, { text: "now change a.txt", mode: "bypassPermissions", local: LOCAL(d) });
  const out = toolOut(t2);
  assert.equal(await readFile(join(d, "a.txt"), "utf8"), "a\n", "the main checkout's file is untouched: " + out);
  assert.equal(sh(d, "test -e b.txt").code, 1, "no command ran in the main checkout: " + out);
  assert.match(out, /This session is isolated in the worktree/);
  const chip = events.filter((e) => e && e.type === "worktree").at(-1);
  assert.equal(chip && chip.path, wt, "the top bar shows the worktree on message 2");
});

test("WG2 a resume re-arms it: the saved cwd goes back to the runner and the guard is on", async () => {
  // The page keeps the turn's cwd with the local chat (local-save) and sends it with the next turn (ltBody).
  const meta = { id: "c1", where: "local", turn: 1 };
  const store = new Map();
  const bucket = { get: async (k) => (store.has(k) ? { json: async () => JSON.parse(store.get(k)), text: async () => store.get(k) } : null), put: async (k, v) => { store.set(k, typeof v === "string" ? v : String(v)); } };
  const kept = await saveLocalTurn(bucket, "u1", meta, { events: [], cwd: "/r/.claude/worktrees/fix" });
  assert.equal(kept.cwd, "/r/.claude/worktrees/fix");
  assert.equal((await saveLocalTurn(bucket, "u1", kept, { events: [] })).cwd, "/r/.claude/worktrees/fix", "kept when a save says nothing of it");
  assert.equal((await saveLocalTurn(bucket, "u1", kept, { events: [], cwd: "relative" })).cwd, "/r/.claude/worktrees/fix", "only an absolute path");
  assert.equal((await saveLocalTurn(bucket, "u1", kept, { events: [], cwd: null })).cwd, undefined);
  const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.ok(page.includes("return { ...(typeof p.cwd === 'string' && p.cwd ? { cwd: p.cwd } : {}), mode:"), "ltBody sends the saved cwd");
  assert.ok(page.includes("typeof result.cwd === 'string' && result.cwd ? { cwd: result.cwd } : {}"), "the turn's end saves it");
  // A resumed job whose shell starts in the worktree: guarded from its first call.
  const { d, g } = await repo();
  const wt = join(d, ".claude/worktrees/back");
  g("worktree", "add", "-q", "-b", "worktree-back", wt);
  const st = shell(d); st.cwd = wt;
  const t = scripted([say("", [call("write", { path: join(d, "new.txt"), content: "x" })]), say("Done.")]);
  await runCoder({ send: t.send, exec: st.exec, emit: () => {}, ask: async () => ({ choice: "yes" }), root: d }, { text: "write it", mode: "bypassPermissions", local: LOCAL(d), messages: [{ role: "user", content: "earlier" }, { role: "assistant", content: "ok" }] });
  assert.equal(sh(d, "test -e new.txt").code, 1, "refused: " + toolOut(t));
  assert.match(toolOut(t), /This session is isolated in the worktree \S+back/);
});

test("WG3 enter_worktree fetches the default branch first when it was not fetched within a day", async () => {
  const { d } = await repo();
  const st = shell(d);
  const t = scripted([say("", [call("enter_worktree", { name: "fresh" })]), say("In.")]);
  await runCoder({ send: t.send, exec: st.exec, emit: () => {}, ask: async () => ({ choice: "yes" }), root: d }, { text: "go", mode: "auto", local: LOCAL(d) });
  assert.ok(st.ran.some((c) => c.includes("fetch -q --no-tags origin")), "the fresh fetch ran");
  assert.equal(sh(d, "test -f .git/FETCH_HEAD").code, 0, "and fetched");
  // A path entry or a pull request never fetches the default branch.
  const src = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.ok(src.includes("if (!v.args.path && !v.args.pr) await freshFetchOnce(5);"), "capped at five seconds");
});
