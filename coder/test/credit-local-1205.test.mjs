// THE CREDIT LINE ON THE COMMITS CODER MAKES ON THE PERSON'S COMPUTER (the owner, 2026-12-05: yes). Claude Code's settings
// reference, `attribution`: "Commits get a git trailer such as Co-Authored-By by default; pull request descriptions get plain
// text"; `attribution.commit` and `attribution.pr` replace the text, "an empty string" hides it, `attribution: false` turns
// everything off, the deprecated `includeCoAuthoredBy: false` omits both "unless attribution sets commit or pr", and all of
// them are "Any file" keys (the person's own ~/.claude/settings.json, the project's settings.json and settings.local.json).
//   CR1  the default: Coder is told its own co-author trailer, and a commit made as told carries it, once;
//   CR2  the person changes it or switches it off, from each file that may set it, the later file over the earlier;
//   CR3  the person's own `!` command is theirs: nothing is added to its commit;
//   CR4  a helper that commits for Coder is told the same lines;
//   CR5  the wording: Coder's own name and address, the rules that go with the lines.
// Through the real local runner with a made-up model, which commits with exactly the lines it was told: no paid model call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import { localGitRecipes, LOCAL_GIT_RECIPES } from "../container/coder-agent.mjs";

const DEFAULT = "Co-Authored-By: Coder <coder@gofarther.dev>";
// (A run names the model that ran it, 2026-12-07: the runner's default model is Grok 4.7.)
const RUN_DEFAULT = "Co-Authored-By: Coder (Grok 4.7) <coder@gofarther.dev>";
const LINK = "https://gofarther.dev/?chat=local-cr";
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const git = (cwd, ...args) => spawnSync("git", ["-c", "user.name=Ana", "-c", "user.email=ana@example.com", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8" });
const ENV = { PATH: process.env.PATH, HOME: "/wrong/home", SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false", GIT_AUTHOR_NAME: "Ana", GIT_AUTHOR_EMAIL: "ana@example.com", GIT_COMMITTER_NAME: "Ana", GIT_COMMITTER_EMAIL: "ana@example.com" };

/** A person's computer: a home, and a project that is a git checkout with one commit. `user`, `shared`, `mine`: the three settings files. */
function computer({ user = null, shared = null, mine = null } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "cr1205-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".claude"), { recursive: true });
  mkdirSync(join(proj, ".claude"), { recursive: true });
  if (user) writeFileSync(join(home, ".claude", "settings.json"), JSON.stringify(user));
  writeFileSync(join(proj, "a.txt"), "one\n");
  git(proj, "init", "-q", "-b", "trunk"); git(proj, "add", "a.txt"); git(proj, "commit", "-q", "-m", "First commit of the shop");
  // (Written after the first commit, and left out of the commits below, which add a.txt by name.)
  if (shared) writeFileSync(join(proj, ".claude", "settings.json"), JSON.stringify(shared));
  if (mine) writeFileSync(join(proj, ".claude", "settings.local.json"), JSON.stringify(mine));
  return { top, home, proj, done: () => rmSync(top, { recursive: true, force: true }) };
}
/** Everything one request told the model. */
const toldIn = (req) => (req.messages || []).map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n");
/** The commit credit lines a request told the model to use, as written; "" when it was told none. */
const creditTold = (req) => { const m = /COMMIT CREDIT: end every commit message you create with these lines, after a blank line, exactly as written:\n([\s\S]*?)\n\n(?:PULL REQUEST CREDIT|CREDIT RULES)/.exec(toldIn(req)); return m ? m[1] : ""; };
const prTold = (req) => { const m = /PULL REQUEST CREDIT: end the body of every pull request you create with these lines, after a blank line, exactly as written:\n([\s\S]*?)\n\nCREDIT RULES/.exec(toldIn(req)); return m ? m[1] : ""; };
const isChecker = (req) => /safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []));
const isHelper = (req) => toldIn(req).includes("GIT AND PULL REQUESTS ON THE OWNER'S COMPUTER");
/** The command a model that follows its instructions runs for "commit it": the message through a HEREDOC, ending with the lines it was told. */
const commitAsTold = (req, subject = "Add the second line.") => "printf 'two\\n' >> a.txt && git add a.txt && git commit -q -m \"$(cat <<'EOF'\n" + subject + (creditTold(req) ? "\n\n" + creditTold(req) : "") + "\nEOF\n)\" && git status --short";

async function runner(c, answer) {
  const sent = [];
  let n = 0;
  const send = async (req) => { if (isChecker(req)) return say('{"decision":"allow"}'); sent.push(req); return answer(req, ++n); };
  const r = await RUN.makeLocalRunner({ folder: c.proj, send, home: c.home, login: {}, env: ENV, platform: "linux" });
  return { r, sent };
}
async function turn(r, body) {
  const t = await r.call("POST", "/turn", { messages: [], rules: { allow: [] }, mode: "bypassPermissions", allowBypass: true, chatUrl: LINK, ...body });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  let st = null;
  for (let k = 0; k < 800 && !(st && st.result); k++) { st = (await r.call("GET", "/state?project=" + body.project + "&since=0")).body; await sleep(25); }
  assert.ok(st && st.result, "the turn ended");
  return st;
}
const trailers = (dir, key) => git(dir, "log", "-1", "--format=%(trailers:key=" + key + ",valueonly)").stdout.trim().split("\n").filter(Boolean);
const lastMessage = (dir) => git(dir, "log", "-1", "--format=%B").stdout.trim();
/** One chat on a computer with these settings files, whose model commits as told. → what it was told and what the commit holds. */
async function commitWith(files, project) {
  const c = computer(files);
  const { r, sent } = await runner(c, (req, n) => (n === 1 ? callTool("bash", { command: commitAsTold(req) }) : say("Committed.")));
  try {
    const st = await turn(r, { project, text: "commit it" });
    assert.equal(st.result.status, "done", JSON.stringify(st.events).slice(0, 600));
    return { commit: creditTold(sent[0]), pr: prTold(sent[0]), told: toldIn(sent[0]), message: lastMessage(c.proj), co: trailers(c.proj, "Co-Authored-By"), chat: trailers(c.proj, "Coder-Chat"), commits: git(c.proj, "rev-list", "--count", "HEAD").stdout.trim() };
  } finally { await r.close(); c.done(); }
}

// ── CR1 ──────────────────────────────────────────────────────────────────────
test("CR1 by default Coder is told to end its commit messages with its own co-author trailer, and a commit made as told carries it once", async () => {
  const d = await commitWith({}, "local-cr1");
  assert.equal(d.commit, RUN_DEFAULT + "\nCoder-Chat: " + LINK, "the default lines, in one block");
  assert.equal(d.pr, "Made with Coder: " + LINK, "the matching line for a pull request's body");
  assert.equal(d.commits, "2", "the commit was made");
  assert.equal(d.message, "Add the second line.\n\n" + RUN_DEFAULT + "\nCoder-Chat: " + LINK);
  assert.deepEqual(d.co, ["Coder (Grok 4.7) <coder@gofarther.dev>"], "git reads it as a trailer, and it is there once");
  assert.deepEqual(d.chat, [LINK]);
  assert.match(d.told, /CREDIT RULES: these lines go only on commits and pull requests you create yourself, once each: never add a line that is already there/);
  assert.match(d.told, /The owner's own instructions about credit lines \(in CODER\.md, CLAUDE\.md, AGENTS\.md or their memory\) come before these\./);
});

// ── CR2 ──────────────────────────────────────────────────────────────────────
test("CR2 the person changes the line or switches it off with `attribution` or includeCoAuthoredBy: false, from their own file or the project's two", async () => {
  // Off, three ways (the reference: `attribution: false`; empty strings and sessionUrl: false; the older includeCoAuthoredBy).
  for (const [what, files] of [
    ["attribution: false in ~/.claude/settings.json", { user: { attribution: false } }],
    ["includeCoAuthoredBy: false in ~/.claude/settings.json", { user: { includeCoAuthoredBy: false } }],
    ["empty strings and no link, in ~/.claude/settings.json", { user: { attribution: { commit: "", pr: "", sessionUrl: false } } }],
    ["attribution: false in the project's .claude/settings.json", { shared: { attribution: false } }],
    ["attribution: false in the project's .claude/settings.local.json", { mine: { attribution: false } }],
  ]) {
    const d = await commitWith(files, "local-cr2-off");
    assert.equal(d.commit, "", what);
    assert.equal(d.pr, "", what);
    assert.equal(/COMMIT CREDIT|PULL REQUEST CREDIT|CREDIT RULES/.test(d.told), false, what + ": nothing is said about credit");
    assert.equal(d.message, "Add the second line.", what + ": the commit has no credit line");
    assert.deepEqual(d.co, [], what);
  }
  // An empty commit text hides Coder's trailer; the chat link is its own switch (sessionUrl), and the pull request line stays.
  const empty = await commitWith({ user: { attribution: { commit: "" } } }, "local-cr2-empty");
  assert.equal(empty.commit, "Coder-Chat: " + LINK);
  assert.deepEqual(empty.co, []);
  assert.equal(empty.pr, "Made with Coder: " + LINK, "the part left unset keeps its default");
  // Their own text, trailers and all: in one block with the chat link, so git reads every trailer.
  const own = await commitWith({ user: { attribution: { commit: "Generated with AI\n\nCo-Authored-By: AI <ai@example.com>", pr: "" } } }, "local-cr2-own");
  assert.equal(own.commit, "Generated with AI\n\nCo-Authored-By: AI <ai@example.com>\nCoder-Chat: " + LINK);
  assert.deepEqual(own.co, ["AI <ai@example.com>"], "theirs in place of Coder's, not beside it");
  assert.deepEqual(own.chat, [LINK]);
  assert.equal(own.pr, "");
  assert.equal(own.message.includes(DEFAULT), false);
  // The later file over the earlier: the project's shared file over the person's, the project's local file over both.
  const shared = await commitWith({ user: { attribution: { commit: "From my own file" } }, shared: { attribution: { commit: "From the team's file" } } }, "local-cr2-shared");
  assert.equal(shared.commit, "From the team's file\n\nCoder-Chat: " + LINK);
  const mine = await commitWith({ user: { attribution: false }, shared: { attribution: { commit: "From the team's file" } }, mine: { attribution: { commit: "From my file for this project", sessionUrl: false } } }, "local-cr2-mine");
  assert.equal(mine.commit, "From my file for this project");
  assert.equal(mine.message, "Add the second line.\n\nFrom my file for this project");
  // includeCoAuthoredBy: false is ignored once commit or pr is set, and the unset one keeps its default (the reference's words).
  const both = await commitWith({ user: { includeCoAuthoredBy: false, attribution: { pr: "Opened by our bot" } } }, "local-cr2-both");
  assert.equal(both.commit, RUN_DEFAULT + "\nCoder-Chat: " + LINK);
  assert.equal(both.pr, "Opened by our bot\n\n" + LINK);
  assert.deepEqual(both.co, ["Coder (Grok 4.7) <coder@gofarther.dev>"]);
  // includeCoAuthoredBy: true is the same as unset.
  assert.deepEqual(S.localCredit(LINK, S.attributionFrom({ includeCoAuthoredBy: true })), S.localCredit(LINK, null));
  // The settings file is read again with every message: switched off in the middle of a chat, the next message has none.
  const c = computer({});
  const { r, sent } = await runner(c, () => say("Hello."));
  try {
    await turn(r, { project: "local-cr2-live", text: "hi" });
    assert.equal(creditTold(sent[0]), RUN_DEFAULT + "\nCoder-Chat: " + LINK);
    writeFileSync(join(c.home, ".claude", "settings.json"), JSON.stringify({ attribution: false }));
    await turn(r, { project: "local-cr2-live", text: "hi again" });
    assert.equal(creditTold(sent[sent.length - 1]), "", "the next message follows the file as it is now");
  } finally { await r.close(); c.done(); }
});

// ── CR3 ──────────────────────────────────────────────────────────────────────
test("CR3 the person's own `!` command is theirs: its commit gets no credit line, with the credit on", async () => {
  const c = computer({});
  const { r } = await runner(c, () => say("You committed it."));
  try {
    const st = await turn(r, { project: "local-cr3", text: "", shell: "printf 'two\\n' >> a.txt && git add a.txt && git commit -q -m 'My own commit' && echo own-done" });
    const res = st.events.find((e) => e.type === "result");
    assert.ok(res && /own-done/.test(String(res.output)), JSON.stringify(st.events).slice(0, 600));
    assert.equal(lastMessage(c.proj), "My own commit", "as they wrote it, nothing added");
    assert.deepEqual(trailers(c.proj, "Co-Authored-By"), []);
    assert.deepEqual(trailers(c.proj, "Coder-Chat"), []);
  } finally { await r.close(); c.done(); }
  // (And the runner has no code that adds one: the lines exist only in what the model is told. A commit that already ends
  // with them is left as it is: the rule against a second copy is in the same paragraph.)
  assert.match(localGitRecipes({ commit: DEFAULT, pr: "" }), /never add a line that is already there, and never rewrite a commit or pull request the owner made to add them/);
});

// ── CR4 ──────────────────────────────────────────────────────────────────────
test("CR4 a helper that commits for Coder is told the same lines, and none when the person switched them off", async () => {
  const withHelper = async (files, project) => {
    const c = computer(files);
    const { r, sent } = await runner(c, (req) => {
      if (isHelper(req)) return req.messages.some((m) => m.role === "tool") ? say("Committed. PR: none, not asked for one") : callTool("bash", { command: commitAsTold(req, "The helper's commit.") }, "h1");
      return req.messages.some((m) => m.role === "tool") ? say("The helper committed it.") : callTool("agent", { description: "commit it", prompt: "Commit the change to a.txt.", subagent_type: "general-purpose", run_in_background: false }, "c1");
    });
    try {
      const st = await turn(r, { project, text: "have a helper commit it" });
      assert.equal(st.result.status, "done", JSON.stringify(st.events).slice(0, 600));
      const h = sent.find(isHelper);
      assert.ok(h, "the helper asked the model");
      return { commit: creditTold(h), message: lastMessage(c.proj), co: trailers(c.proj, "Co-Authored-By") };
    } finally { await r.close(); c.done(); }
  };
  const on = await withHelper({}, "local-cr4");
  assert.equal(on.commit, RUN_DEFAULT + "\nCoder-Chat: " + LINK);
  assert.equal(on.message, "The helper's commit.\n\n" + RUN_DEFAULT + "\nCoder-Chat: " + LINK);
  assert.deepEqual(on.co, ["Coder (Grok 4.7) <coder@gofarther.dev>"]);
  const off = await withHelper({ user: { attribution: false } }, "local-cr4-off");
  assert.equal(off.commit, "");
  assert.equal(off.message, "The helper's commit.");
});

// ── CR5 ──────────────────────────────────────────────────────────────────────
test("CR5 the wording: Coder's own name and address, never the reference product's; no lines, no rules", () => {
  assert.equal(S.CODER_CO_AUTHOR, DEFAULT);
  assert.match(S.CODER_CO_AUTHOR, /^Co-Authored-By: Coder <[a-z]+@gofarther\.dev>$/);
  const all = localGitRecipes(S.localCredit(LINK, null));
  assert.doesNotMatch(all, /claude(?!\.md)|anthropic/i, "nothing of the reference product in what Coder is told to write");
  assert.doesNotMatch(S.localCredit(LINK, null).commit + S.localCredit(LINK, null).pr, /claude|anthropic|grok|xai/i);
  assert.equal(localGitRecipes({ commit: "", pr: "" }), LOCAL_GIT_RECIPES, "no lines: nothing is added, the rules neither");
  assert.equal(localGitRecipes(null), LOCAL_GIT_RECIPES);
  // No link known (the runner could not make the chat's address): the trailer alone, no link made up.
  assert.deepEqual(S.localCredit("", null), { commit: DEFAULT, pr: "Made with Coder." });
  assert.deepEqual(S.localCredit("http://127.0.0.1:9/?chat=x", null), { commit: DEFAULT, pr: "Made with Coder." });
});
