// SECRETS IN A COMMIT OR A PUSH (owner-approved 2026-12-19; Claude Code's security-guidance plugin checks each commit and push
// Claude makes through its Bash tool). Before Coder's own git commit or git push runs, the lines it would add are scanned with
// the free local secret rules (container/coder-commitscan.mjs); a hit holds the command and asks the person on the secret card:
// "Remove it" or "It's fine, continue". Every key here is made up while the test runs (no key is written in this file).
//   SC1  which commands are a commit or a push, and what is scanned for each
//   SC2  the diff's added lines, with their files and line numbers; masking shows 4 characters and ••••
//   SC3  false alarms left out: made-up values, test and example files that say so, .env.example placeholders
//   SC3b a placeholder word counts only as a part of its own: twenty thousand random-looking keys of each kind are all found in test
//        and .env.example files, and so are ones whose letters happen to hold "test", "fake" or the shape of words
//   SC3c real placeholders, as people write them, still give no card
//   SC4  real git: a staged key is found; a clean commit has nothing; a push covers every unpushed commit, not pushed ones
//   SC5  the runner: a commit with a key asks (masked card); "Remove it" keeps it from running and tells Coder; a clean
//        commit runs with no card; "It's fine, continue" lets that one run; Auto and bypass still ask; a scheduled run refuses
//   SC6  the page: the card in the chat (its choices, the places, the value masked); SECRET_CARD_SHOT=<file> saves it at
//        deviceScaleFactor 1
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, execSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, realpathSync, readFileSync, existsSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import * as S from "../container/coder-commitscan.mjs";

const made = [];
const tmp = (n) => { const d = realpathSync(mkdtempSync(path.join(tmpdir(), "sc-" + n + "-"))); made.push(d); return d; };
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const GENV = { ...process.env, GIT_AUTHOR_NAME: "Ana", GIT_AUTHOR_EMAIL: "ana@x.y", GIT_COMMITTER_NAME: "Ana", GIT_COMMITTER_EMAIL: "ana@x.y", GIT_CONFIG_NOSYSTEM: "1" };
const git = (cwd, ...a) => execFileSync("git", a, { cwd, env: GENV, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
const sh = (cwd) => async (cmd) => { try { return execSync(cmd, { cwd, env: GENV, shell: "/bin/bash", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] }).toString(); } catch (e) { return String((e && e.stdout) || ""); } };

// A made-up key of the GitHub token's shape: random-looking letters worked out from a fixed seed, so every run has the same ones;
// never a real one, and never written in this file.
const B62 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
let drawn = 0;
const lettersOf = (n, from = B62) => { let s = ""; while (s.length < n) for (const b of createHash("sha256").update("coder secret scan " + drawn++).digest()) if (s.length < n && b < 256 - (256 % from.length)) s += from[b % from.length]; return s; };
const randomKey = (n) => lettersOf(n);
const fakeGhKey = () => "gh" + "p_" + randomKey(36);
const fakeAwsKey = () => "AK" + "IA" + randomKey(16).toUpperCase().replace(/[^A-Z2-7]/g, "Q");

function repo() {
  const bare = tmp("bare"), work = tmp("work");
  git(bare, "init", "-q", "--bare", "-b", "main");
  git(work, "init", "-q", "-b", "main");
  git(work, "config", "user.name", "Ana"); git(work, "config", "user.email", "ana@x.y");
  writeFileSync(path.join(work, "a.txt"), "one\n"); git(work, "add", "-A"); git(work, "commit", "-qm", "first");
  git(work, "remote", "add", "origin", bare); git(work, "push", "-q", "-u", "origin", "main");
  return { bare, work };
}

test("SC1 which commands are a commit or a push, and what is scanned", () => {
  assert.equal(S.gitActionOf("npm test"), null);
  assert.equal(S.gitActionOf("git status && git log -1"), null);
  const c = S.gitActionOf('git commit -m "Fix the cart"');
  assert.equal(c.commit, true); assert.equal(c.push, false); assert.equal(c.all, false); assert.equal(c.adds, false);
  assert.equal(S.gitActionOf("git commit -am 'x'").all, true);
  assert.equal(S.gitActionOf("git commit --all -m x").all, true);
  assert.equal(S.gitActionOf("git commit --amend --no-edit").all, false, "--amend is not -a");
  const both = S.gitActionOf("git add -A && git commit -m x && git push origin feature/cart");
  assert.equal(both.adds, true); assert.equal(both.commit, true); assert.equal(both.push, true); assert.equal(both.ref, "feature/cart"); assert.equal(S.actionWord(both), "commit and push");
  assert.equal(S.gitActionOf("git -C ../shop commit -m x").dir, "../shop");
  assert.equal(S.gitActionOf("cd 'my app' && git push").dir, "my app");
  assert.equal(S.gitActionOf("git push origin --delete old").del, true);
  assert.equal(S.gitActionOf("git push").ref, "HEAD");
  assert.match(S.scanShell(c), /diff --no-color --no-ext-diff -U0 --cached/);
  assert.doesNotMatch(S.scanShell(c), /ls-files/, "a plain commit: staged lines only");
  assert.match(S.scanShell(both), /ls-files --others --exclude-standard/, "with git add: the untracked files too");
  assert.match(S.scanShell(S.gitActionOf("git push")), /@\{u\}.*log -p.*--not --remotes/);
  assert.equal(S.scanShell(S.gitActionOf("git push origin --delete old")), "", "deleting a branch sends no content");
});

test("SC2 added lines with files and line numbers; the mask shows 4 characters and ••••", () => {
  const key = fakeGhKey();
  const diff = ["commit 0123456789abcdef0123456789abcdef01234567", "", "diff --git a/src/app.js b/src/app.js", "--- a/src/app.js", "+++ b/src/app.js", "@@ -3,0 +4,2 @@", "+const a = 1;", "+const token = \"" + key + "\";", "@@ -10 +12 @@", "-old", "+new line", "diff --git a/gone.txt b/gone.txt", "--- a/gone.txt", "+++ /dev/null", "@@ -1 +0,0 @@", "-bye"].join("\n");
  const lines = S.addedLines(diff);
  assert.deepEqual(lines.map((l) => [l.file, l.line, l.text.slice(0, 9)]), [["src/app.js", 4, "const a ="], ["src/app.js", 5, "const tok"], ["src/app.js", 12, "new line"]]);
  const hits = S.scanAdded(lines);
  assert.equal(hits.length, 1);
  assert.deepEqual({ file: hits[0].file, line: hits[0].line, kind: hits[0].kind, commit: hits[0].commit }, { file: "src/app.js", line: 5, kind: "GitHub PAT", commit: "0123456789ab" });
  assert.equal(hits[0].masked, key.slice(0, 4) + "••••");
  assert.equal(S.maskSecret(key), "ghp_••••");
  assert.ok(!JSON.stringify(hits).includes(key.slice(4, 12)), "no more of the value than its first 4 characters");
  assert.ok(!JSON.stringify(S.secretCard("b1", hits, "commit", "git commit -m x")).includes(key.slice(4)), "the card never holds the value");
  assert.ok(!S.removeTold(hits, "commit").includes(key.slice(4)), "nor what Coder is told");
});

test("SC3 false alarms left out: made-up values, test and example files that say so", () => {
  const at = (file, text) => S.scanAdded([{ file, line: 1, text, commit: "" }]);
  // (Made-up values anywhere: the AWS docs' example key, a run of one character, counting, very few characters.)
  assert.equal(at("src/a.js", "key = AK" + "IAIOSFODNN7EXAMPLE").length, 0);
  assert.equal(at("src/a.js", "t = 'gh" + "p_" + "x".repeat(36) + "'").length, 0);
  assert.equal(at("src/a.js", "t = 'gh" + "p_" + "0123456789abcdefghijklmnopqrstuvwxyz'").length, 0);
  assert.equal(at("src/a.js", "t = 'gh" + "p_" + "abababababcdcdcdcdcdababababcdcdcdcdcd'").length, 0);
  // (In test files: a line that says it is fake; a value spelled in words, as this repository's own tests write them.)
  assert.equal(at("test/pay.test.js", "const FAKE = 'gh" + "p_" + randomKey(36) + "'; // fake").length, 0);
  assert.equal(at("coder/test/gloopy.test.mjs", "const KEY = \"sk_" + "live_51HmY0aKeyForTheWeather\";").length, 0);
  assert.equal(at("coder/test/env-tools.test.mjs", "value: \"sk_" + "test_SECRETVALUE123\"").length, 0);
  // (.env.example placeholders.)
  assert.equal(at(".env.example", "GITHUB_TOKEN=gh" + "p_your_token_here_xxxxxxxxxxxxxxxxxxxxxxx").length, 0);
  assert.equal(at(".env.example", "STRIPE_KEY=sk_" + "live_placeholder00000000").length, 0);
  // (A test's short made-up private key is not a real one; a real-sized one is found anywhere.)
  const pem = (n) => ["-----BEGIN PRIVATE KEY-----", ...Array.from({ length: n }, () => randomKey(64)), "-----END PRIVATE KEY-----"];
  assert.equal(S.scanAdded(["-----BEGIN PRIVATE KEY-----", "MIIEvQIBADANBg", "kqhkiG9w0BAQEF", "-----END PRIVATE KEY-----"].map((text, i) => ({ file: "test/x.test.js", line: i + 1, text }))).length, 0);
  const real = S.scanAdded(pem(6).map((text, i) => ({ file: "deploy/key.pem", line: i + 1, text })));
  assert.deepEqual(real.map((h) => [h.kind, h.line]), [["Private Key", 1]]);
  // (But a real-looking key is still found in a test or example file when nothing says it is made up.)
  assert.equal(at("test/pay.test.js", "const T = '" + fakeGhKey() + "';").length, 1);
  assert.equal(at(".env.example", "GITHUB_TOKEN=" + fakeGhKey()).length, 1);
  assert.equal(at("src/aws.js", "id = '" + fakeAwsKey() + "'").length, 1);
});

const softHits = (file, value) => S.scanAdded([{ file, line: 1, text: "TOKEN='" + value + "'", commit: "" }]).length;
test("SC3b a placeholder word counts only as a part of its own, not as letters inside random text", () => {
  const HEX = "0123456789abcdef", U = B62 + "_-";
  const kinds = {
    github: () => "gh" + "p_" + lettersOf(36), stripe: () => "sk_" + "live_" + lettersOf(24), npm: () => "np" + "m_" + lettersOf(36), hugging: () => "h" + "f_" + lettersOf(34, B62.slice(0, 52)),
    google: () => "AI" + "za" + lettersOf(35, U), supabase: () => "sb_" + "secret_" + lettersOf(31, U), openai: () => "s" + "k-" + lettersOf(48), databricks: () => "da" + "pi" + lettersOf(32, HEX),
  };
  // (The same keys each run. Before 2026-12-22 about 600 GitHub ones and every Supabase one of these were missed.)
  const missed = {};
  for (const [kind, make] of Object.entries(kinds)) { missed[kind] = 0; for (let k = 0; k < 20000; k++) if (!softHits(k % 2 ? "test/pay.test.js" : ".env.example", make())) missed[kind]++; }
  for (const [kind, n] of Object.entries(missed)) assert.ok(n <= 1, kind + ": " + n + " of 20000 missed");
  // (Keys whose random letters hold a placeholder word, or three stretches that look like words.)
  for (const inside of ["qT7testR", "Zk2ufakeq9", "bTeStq", "Hxxxxq7", "8dummyq", "XabYcdZef", "tokenq4R", "wsampR", "Rkeyq", "pvaluew"]) {
    const key = "gh" + "p_" + ("9Kq2" + inside + "7Rw3Zb8Lp5Vt1Nc6Hd4Jg0Sf2Qm9").slice(0, 36).padEnd(36, "4");
    for (const file of ["test/pay.test.js", ".env.example", "src/a.js"]) assert.equal(softHits(file, key), 1, file + " " + inside);
  }
});

test("SC3c real placeholders, as people write them, still give no card", () => {
  const G = "gh" + "p_", K = "sk_" + "live_", T = "sk_" + "test_";
  // (Anywhere: the value itself says it is made up.)
  for (const v of [G + "x".repeat(36), G + "your_token_here_xxxxxxxxxxxxxxxxxxxxxxx", G + "FAKEfake".repeat(5).slice(0, 36), K + "FAKEkey12345", K + "placeholder00000000", K + "changeme123456", T + "dummyvalue1234", T + "myFakeToken1", "AK" + "IA" + "FAKE".repeat(4), "sb_" + "secret_your_secret_key_goes_here", "glp" + "at-your-token-goes-here1", "s" + "k-ant-api03-" + "your-key-here-".repeat(7).slice(0, 93) + "AA"]) {
    for (const file of ["src/a.js", ".env.example", "test/a.test.js"]) assert.equal(softHits(file, v), 0, file + " " + v);
  }
  // (In test and example files: a value spelled in words.)
  for (const v of [G + "YourGitHubPersonalAccessTokenGoesHere00", G + "thisIsNotARealTokenJustForTheTests000000".slice(0, 36), G + "replaceThisWithYourOwnTokenBeforeRunning".slice(0, 36), K + "51HmY0aKeyForTheWeather", T + "SHAREDKEY123", T + "SECRETVALUE123", T + "replace_me_please", "sb_" + "secret_test_key_for_local_dev"]) {
    for (const file of [".env.example", "test/a.test.js"]) assert.equal(softHits(file, v), 0, file + " " + v);
  }
});

test("SC4 real git: a staged key is found; a clean commit has nothing; a push covers every unpushed commit", async () => {
  const { work } = repo();
  const run = sh(work);
  const key = fakeGhKey();
  writeFileSync(path.join(work, "clean.js"), "export const n = 1;\n"); git(work, "add", "clean.js");
  assert.deepEqual((await S.scanCommand('git commit -m "clean"', run)).hits, [], "a clean commit");
  writeFileSync(path.join(work, "cfg.js"), "export const a = 1;\nexport const token = '" + key + "';\n");
  assert.deepEqual((await S.scanCommand('git commit -m "x"', run)).hits, [], "not staged: not in a plain commit");
  const withAdd = (await S.scanCommand('git add -A && git commit -m "x"', run)).hits;
  assert.deepEqual(withAdd.map((h) => [h.file, h.line, h.kind]), [["cfg.js", 2, "GitHub PAT"]], "with git add: the untracked file");
  git(work, "add", "cfg.js");
  const staged = (await S.scanCommand("git commit -m 'add cfg'", run)).hits;
  assert.deepEqual(staged.map((h) => [h.file, h.line, h.masked]), [["cfg.js", 2, "ghp_••••"]]);
  git(work, "commit", "-qm", "add cfg");
  const sha = git(work, "rev-parse", "HEAD");
  writeFileSync(path.join(work, "b.txt"), "two\n"); git(work, "add", "-A"); git(work, "commit", "-qm", "second, clean");
  // (Two unpushed commits; the key is in the first. The push names it, by its commit.)
  const p = (await S.scanCommand("git push", run)).hits;
  assert.deepEqual(p.map((h) => [h.file, h.line, h.commit]), [["cfg.js", 2, sha.slice(0, 12)]]);
  assert.deepEqual((await S.scanCommand("git push origin main", run)).hits.length, 1, "a named branch");
  // (Once pushed, nothing is left to push: no hit. A branch with no upstream: its commits not on any remote.)
  git(work, "push", "-q", "origin", "main");
  assert.deepEqual((await S.scanCommand("git push", run)).hits, []);
  git(work, "switch", "-q", "-c", "feature");
  writeFileSync(path.join(work, "c.js"), "const k = '" + fakeGhKey() + "';\n"); git(work, "add", "-A"); git(work, "commit", "-qm", "c");
  assert.deepEqual((await S.scanCommand("git push -u origin feature", run)).hits.map((h) => h.file), ["c.js"]);
  // (The built-in push_branch / pull_request: what would be committed and the unpushed commits.)
  writeFileSync(path.join(work, "d.js"), "const k = '" + fakeGhKey() + "';\n");
  assert.deepEqual((await S.scanCommand("", run, { builtIn: true })).hits.map((h) => h.file).sort(), ["c.js", "d.js"]);
});

// ── The runner ───────────────────────────────────────────────────────────────────────────────
const A = await import("../container/coder-agent.mjs");
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });

async function job(work, steps, { mode = "auto", answers = [], scheduled = false, noAsk = false } = {}) {
  const events = [], seen = [], cards = [], ran = [];
  let n = 0, k = 0;
  const run = sh(work);
  const r = await A.runCoder({
    send: async (req) => { seen.push(req); return steps[Math.min(n++, steps.length - 1)]; },
    exec: async (x) => { if (!x.tool) ran.push(x.command); const out = await run(x.command); return { code: 0, output: out }; },
    emit: (e) => events.push(e),
    here: () => work, root: work, home: path.dirname(work), where: (p) => (p.startsWith("/") ? p : work + "/" + p),
    ...(noAsk ? {} : { ask: async (pid) => { cards.push(events.find((e) => e.type === "permission" && e.pid === pid)); return answers[k++] || null; } }),
    ...(scheduled ? { scheduledTurn: true } : {}),
  }, { text: "commit the config", mode, local: { folder: work, home: path.dirname(work), platform: "linux" }, rules: { allow: [], ask: [], deny: [] } });
  const told = (id) => { for (const q of seen) for (const m of q.messages) if (m.role === "tool" && m.tool_call_id === id) return String(m.content); for (const m of r.messages || []) if (m.role === "tool" && m.tool_call_id === id) return String(m.content); return ""; };
  return { r, events, cards: cards.filter(Boolean), told, ran };
}
const commitKey = () => { const { work } = repo(); const key = fakeGhKey(); writeFileSync(path.join(work, "cfg.js"), "export const token = '" + key + "';\n"); git(work, "add", "cfg.js"); return { work, key }; };
const commitCall = (id = "b1") => call("bash", { command: 'git commit -m "Add config"' }, id);
const commits = (work) => Number(git(work, "rev-list", "--count", "HEAD"));

test("SC5a a commit with a key asks on the secret card; Remove it: not run, and Coder is told to remove it", async () => {
  const { work, key } = commitKey();
  const a = await job(work, [say("", [commitCall()]), say("I'll remove it.")], { answers: [{ choice: "no" }] });
  assert.equal(a.cards.length, 1);
  const card = a.cards[0];
  assert.equal(card.tool, "secret_scan"); assert.equal(card.action, "commit"); assert.equal(card.strict, true);
  assert.deepEqual(card.hits, [{ file: "cfg.js", line: 1, kind: "GitHub PAT", masked: "ghp_••••" }]);
  assert.ok(!JSON.stringify(a.events).includes(key.slice(4)), "the value is in no event the page gets");
  assert.equal(commits(work), 1, "not committed");
  assert.match(a.told("b1"), /^Not run: this commit adds what looks like a secret, and the owner chose "Remove it"/);
  assert.match(a.told("b1"), /cfg\.js line 1: GitHub PAT, ghp_••••/);
  assert.match(a.told("b1"), /run the commit again/);
  assert.equal(a.r.status, "done", "the turn goes on: Coder can remove it and retry");
  const res = a.events.find((e) => e.type === "result" && e.id === "b1");
  assert.match(res.output, /^Not run · possible secret in this commit: cfg\.js line 1: GitHub PAT, ghp_•••• · you chose Remove it/);
});

test("SC5b a clean commit runs with no card", async () => {
  const { work } = repo();
  writeFileSync(path.join(work, "b.txt"), "two\n"); git(work, "add", "b.txt");
  const a = await job(work, [say("", [commitCall()]), say("Committed.")]);
  assert.equal(a.cards.length, 0);
  assert.equal(commits(work), 2);
});

test("SC5c It's fine, continue: that one commit runs once; the next one asks again", async () => {
  const { work } = commitKey();
  const a = await job(work, [say("", [commitCall()]), say("Committed.")], { answers: [{ choice: "yes" }] });
  assert.equal(a.cards.length, 1);
  assert.equal(commits(work), 2, "committed once");
  writeFileSync(path.join(work, "more.js"), "export const t = '" + fakeGhKey() + "';\n"); git(work, "add", "more.js");
  const b = await job(work, [say("", [commitCall("b2")]), say("ok")], { answers: [{ choice: "no" }] });
  assert.equal(b.cards.length, 1, "asked again: the Yes was for that commit only");
  assert.equal(commits(work), 2);
});

test("SC5d Auto and bypass still ask; a push asks once (the secret card in place of the push card)", async () => {
  for (const mode of ["auto", "bypassPermissions"]) {
    const { work } = commitKey();
    const a = await job(work, [say("", [commitCall()]), say("ok")], { mode });
    assert.equal(a.cards.length, 1, mode); assert.equal(a.cards[0].tool, "secret_scan", mode);
    assert.equal(commits(work), 1, mode + ": not committed with no answer");
  }
  const { work, bare } = (() => { const { work, key } = commitKey(); git(work, "commit", "-qm", "cfg"); return { work, key, bare: git(work, "remote", "get-url", "origin") }; })();
  const p = await job(work, [say("", [call("bash", { command: "git push" }, "p1")]), say("Pushed.")], { answers: [{ choice: "yes" }] });
  assert.equal(p.cards.length, 1, "one card");
  assert.equal(p.cards[0].action, "push");
  assert.match(p.cards[0].hits[0].commit, /^[0-9a-f]{12}$/);
  assert.equal(git(bare, "rev-parse", "main"), git(work, "rev-parse", "HEAD"), "pushed once");
});

test("SC5e a scheduled run, or a machine with no one to ask: refused with a plain reason, no card", async () => {
  for (const o of [{ scheduled: true }, { noAsk: true }]) {
    const { work } = commitKey();
    const a = await job(work, [say("", [commitCall()]), say("ok")], o);
    assert.equal(a.cards.length, 0, JSON.stringify(o));
    assert.equal(commits(work), 1);
    assert.match(a.told("b1"), /no one is here to say it is fine/);
  }
});

// ── The page ─────────────────────────────────────────────────────────────────────────────────
const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), onChange: () => {} };";
const CID = "0123456789abcdef0123456789abcdef";
const FOLDER = "/Users/ana/work/shop-front";
const CARD = { type: "permission", pid: "p1", tool: "secret_scan", id: "b1", action: "commit", what: 'git commit -m "Add the payments config"', hits: [{ file: "src/config/payments.js", line: 14, kind: "Stripe Access Token", masked: "sk_l••••" }, { file: ".env", line: 3, kind: "GitHub PAT", masked: "ghp_••••" }], why: "This commit adds what looks like 2 secrets. Secrets that leave this computer always ask first.", strict: true };
const bridge = (CARD) => `(() => { window.__calls = [];
  let ev = [], last = null, stage = 0, ans = {}, done = false, n = 0;
  const push = (...xs) => { for (const x of xs) ev.push(Object.assign({ at: Date.now() + (n++) }, x)); };
  const step = () => {
    if (done) return;
    if (stage === 0) { push({ type: 'text', text: 'Committing the payments config.' }, { type: 'bash', id: 'b1', command: ${JSON.stringify(CARD.what)} }, ${JSON.stringify(CARD)}); stage = 1; }
    else if (ans.p1) { push({ type: 'permanswer', pid: 'p1', choice: ans.p1.choice }, { type: 'done', text: 'Answered ' + ans.p1.choice + '.' }); done = true; }
  };
  window.gofartherDesktop = {
    desk: { apps: async () => [{ id: 'terminal', label: 'Terminal' }], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'shop-front', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (q) => { const path = q.path.split('?')[0]; window.__calls.push([q.method, path, q.body]);
      if (path === '/turn') { last = q.body; stage = 0; ans = {}; done = false; ev = []; push({ type: 'user', text: q.body.text }); return { status: 200, body: { ok: true } }; }
      if (path === '/answer') { ans[q.body.pid] = { choice: q.body.choice, comment: q.body.comment }; return { status: 200, body: { ok: true } }; }
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
        if (!last) return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length } };
        step();
        return { status: 200, body: Object.assign({ running: !done, events: ev.slice(since), next: ev.length }, done ? { result: { status: 'done', messages: [...(last.messages || []), { role: 'user', content: last.text }, { role: 'assistant', content: 'ok' }] } } : {}) }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-sc1", name: "shop-front", repo: "", title: "Payments config", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "auto", turn: 1, at: Date.now(), status: "idle" };

async function site(browser, card = CARD) {
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 760 }, serviceWorkers: "block", deviceScaleFactor: 1 });
  await ctx.addInitScript(bridge(card));
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-sc1";
      if (m === "POST" && u.pathname === P + "/local-save") return j({ ok: true, project: LOCALP });
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "auto" });
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: "local-sc1", title: "Payments config", repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() }] },
        ["GET " + P]: { project: LOCALP, events: [{ type: "user", text: "Add the payments config" }, { type: "done", text: "Added src/config/payments.js." }], messages: [{ role: "user", content: "Add the payments config" }, { role: "assistant", content: "Added." }], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  await p.click('.gf-item[data-chat="local-sc1"]');
  await p.waitForSelector("#cdIn");
  return { p, errors };
}

test("SC6 browser: the secret card floats in the chat with its places, the value masked, and its two choices", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.fill("#cdIn", "commit it"); await p.press("#cdIn", "Enter");
    const card = p.locator(".cd-pl.is-live");
    await card.waitFor({ timeout: 15000 });
    const opts = await card.locator("[data-perm-choice]").evaluateAll((b) => b.map((x) => x.dataset.permChoice + "=" + x.textContent.trim()));
    assert.deepEqual(opts, ["yes=It\u2019s fine, continue↵", "no=Remove itesc"]);
    const text = await card.textContent();
    assert.match(text, /Possible secret in this commit/);
    assert.match(text, /2 places/);
    assert.match(text, /src\/config\/payments\.js:14·Stripe Access Token·sk_l••••/);
    assert.match(text, /\.env:3·GitHub PAT·ghp_••••/);
    // (No white card: the card floats, as every ask in the chat.)
    const bg = await card.evaluate((el) => getComputedStyle(el).backgroundColor);
    assert.ok(/rgba\(0, 0, 0, 0\)|transparent/.test(bg), bg);
    if (process.env.SECRET_CARD_SHOT) { mkdirSync(path.dirname(process.env.SECRET_CARD_SHOT), { recursive: true }); await p.screenshot({ path: process.env.SECRET_CARD_SHOT }); }
    await p.click('.cd-pl.is-live [data-perm-choice="no"]');
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/answer"), null, { timeout: 10000 });
    const ans = await p.evaluate(() => window.__calls.filter((c) => c[1] === "/answer").map((c) => c[2].choice));
    assert.deepEqual(ans, ["no"], "Remove it is a plain No (no box to type in)");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SC8 browser: a change too large to check whole asks on the same card, with what was not read", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { ...CARD, hits: [], left: ["3 more new files"], why: "This change is too large to check fully for keys. Not checked: 3 more new files." });
    await p.fill("#cdIn", "commit it"); await p.press("#cdIn", "Enter");
    const card = p.locator(".cd-pl.is-live"); await card.waitFor({ timeout: 15000 });
    assert.deepEqual(await card.locator("[data-perm-choice]").evaluateAll((b) => b.map((x) => x.dataset.permChoice + "=" + x.textContent.trim())), ["yes=Continue\u21b5", "no=Don\u2019t commitesc"]);
    const text = await card.textContent(); assert.match(text, /This change is too large to check fully for keys/); assert.match(text, /Not checked: 3 more new files\. Commit it anyway\?/); assert.doesNotMatch(text, /Possible secret|0 places/);
    if (process.env.SECRET_CARD_SHOT) await p.screenshot({ path: process.env.SECRET_CARD_SHOT });
    await p.click('.cd-pl.is-live [data-perm-choice="no"]');
    await p.waitForFunction(() => document.querySelector("#cdLog").textContent.includes("Answered no."), null, { timeout: 10000 });
    assert.doesNotMatch(await p.locator("#cdLog").textContent(), /remove it/i); assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SC7 the page names no vendor", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.ok(!/Claude|Anthropic/.test(js));
  assert.ok(js.includes("if (e.tool === 'secret_scan') return [['yes', 'It\\u2019s fine, continue'], ['no', 'Remove it']];"));
});
