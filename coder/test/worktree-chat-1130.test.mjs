// WORKTREES IN THE CHAT (2026-11-30, the owner: "worktrees show in the CHAT like Claude Code does it"; no sidebar, no list
// page, no settings): the chat's worktree in its top bar (Claude Code's status line worktree.name/path/branch), the
// keep-or-remove card when removing would lose work (Claude Code's exit prompt, with the files and commits by name), the
// stale helper-worktree sweep at a job's start (Claude Code's cleanupPeriodDays sweep) and a helper's worktree on its row.
// Real git in temp folders; the page in Chromium with a stubbed API (no model calls).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, mkdir, utimes } from "node:fs/promises";
import { readFileSync, existsSync, realpathSync, statSync, mkdirSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import path, { join } from "node:path";
import * as W from "../container/coder-worktree.mjs";
import { runCoder } from "../container/coder-agent.mjs";
import { worktreeNow } from "../container/server.mjs";
import { isAppPath } from "../src/coder-page.mjs";

const call = (name, args, id = name + Math.random().toString(36).slice(2, 7)) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const scripted = (steps) => { let i = 0; const seen = []; return { seen, send: async (req) => { seen.push(req); return steps[Math.min(i++, steps.length - 1)]; } }; };
const toolMsgs = (s) => s.seen.at(-1).messages.filter((m) => m.role === "tool").map((m) => m.content);
const sh = (cwd, script) => { const r = spawnSync("bash", ["-c", script], { cwd, encoding: "utf8" }); return { code: r.status, output: (r.stdout || "") + (r.stderr || "") }; };
async function repo() {
  const d = realpathSync(await mkdtemp(join(tmpdir(), "coder-wtc-")));
  const g = (...a) => execFileSync("git", ["-C", d, ...a], { encoding: "utf8" });
  g("init", "-q", "-b", "main"); g("config", "user.email", "t@t"); g("config", "user.name", "t");
  await writeFile(join(d, "a.txt"), "a\n"); g("add", "."); g("commit", "-q", "-m", "one");
  g("update-ref", "refs/remotes/origin/main", "HEAD");
  return { d, g };
}
// The chat's shell: each command starts where the last one ended.
const shell = (d) => { const st = { cwd: d }; st.exec = async ({ command }) => { const r = sh(st.cwd, command + "\necho \"@@PWD $(pwd -P)\""); const p = /@@PWD (.*)/.exec(r.output); if (p) st.cwd = p[1].trim(); return { code: r.code, output: r.output.replace(/@@PWD .*\n?/, "") }; }; return st; };

test("WC1 hereScript and worktreeEvent: the chat's worktree (name, branch, path) inside one, nothing outside", async () => {
  const { d, g } = await repo();
  g("worktree", "add", "-q", "-b", "worktree-fix", join(d, ".coder/worktrees/fix"));
  const inside = W.markOf(sh(join(d, ".coder/worktrees/fix"), W.hereScript()).output);
  assert.equal(inside.kind, "HERE");
  assert.equal(inside.rest, join(d, ".coder/worktrees/fix") + "|worktree-fix|" + d);
  assert.equal(W.markOf(sh(d, W.hereScript()).output).kind, "NONE");
  assert.deepEqual(W.worktreeEvent(join(d, ".coder/worktrees/fix"), "worktree-fix"), { type: "worktree", name: "fix", branch: "worktree-fix", path: join(d, ".coder/worktrees/fix") });
  assert.deepEqual(W.worktreeEvent(), { type: "worktree", name: "", branch: "", path: "" });
});

test("WC2 enter_worktree shows the worktree in the top bar; exit_worktree clears it", async () => {
  const { d } = await repo();
  const st = shell(d), events = [];
  const s = scripted([say("", [call("enter_worktree", { name: "fix" })]), say("", [call("exit_worktree", { action: "keep" })]), say("Done.")]);
  await runCoder({ send: s.send, exec: st.exec, emit: (e) => events.push(e) }, { text: "work in a worktree" });
  const wt = events.filter((e) => e.type === "worktree");
  assert.equal(wt.length, 2, JSON.stringify(wt));
  assert.equal(wt[0].path, join(d, ".coder/worktrees/fix")); assert.equal(wt[0].branch, "worktree-fix"); assert.equal(wt[0].name, "fix");
  assert.equal(wt[1].path, "");
});

test("WC3 removing a worktree with work: Keep or Remove on a card that lists the uncommitted files and the unmerged commits; Keep keeps it", async () => {
  const { d } = await repo();
  const st = shell(d), events = [], cards = [];
  const s = scripted([
    say("", [call("enter_worktree", { name: "fix" })]),
    say("", [call("bash", { command: "echo x > new.txt && echo b > b.txt && git add b.txt && git commit -q -m 'Add b' && echo y > later.txt" })]),
    say("", [call("exit_worktree", { action: "remove", discard_changes: true })]),
    say("Done."),
  ]);
  const ask = async (pid) => { const c = events.find((e) => e.type === "permission" && e.pid === pid); cards.push(c); return { choice: c.tool === "exit_worktree" ? "no" : "yes" }; };
  await runCoder({ send: s.send, exec: st.exec, emit: (e) => events.push(e), ask }, { text: "work in a worktree", mode: "default" });
  const card = cards.find((c) => c.tool === "exit_worktree");
  assert.ok(card, "the card");
  assert.equal(card.keepRemove, true);
  assert.equal(card.branch, "worktree-fix");
  assert.deepEqual([...card.files].sort(), ["later.txt", "new.txt"]);
  assert.equal(card.commits.length, 1); assert.match(card.commits[0], /^[0-9a-f]+ Add b$/);
  const t = toolMsgs(s);
  const r = JSON.parse(t.find((x) => x.includes("\"action\"")));
  assert.equal(r.action, "keep"); assert.match(r.message, /The owner chose to keep the worktree\. Exited the worktree\. Your work is preserved/);
  assert.ok(existsSync(join(d, ".coder/worktrees/fix/new.txt")));
  assert.equal(st.cwd, d);
});

test("WC4 Remove on the card removes the worktree and its work; the first try (without discard_changes) shows the card, no refusal first", async () => {
  const { d } = await repo();
  const st = shell(d), events = [];
  const s = scripted([
    say("", [call("enter_worktree", { name: "gone" })]),
    say("", [call("bash", { command: "echo x > new.txt" })]),
    say("", [call("exit_worktree", { action: "remove" })]),
    say("Done."),
  ]);
  const ask = async (pid) => { const c = events.find((e) => e.type === "permission" && e.pid === pid); return { choice: "yes", c }; };
  await runCoder({ send: s.send, exec: st.exec, emit: (e) => events.push(e), ask }, { text: "x", mode: "default" });
  const t = toolMsgs(s);
  assert.ok(!t.some((x) => x === W.exitRefusedText({ files: 1, commits: 0 })), t.join("\n"));
  assert.ok(events.some((e) => e.type === "permission" && e.keepRemove === true), "the Keep/Remove card on the first try");
  assert.ok(t.some((x) => /"action":"remove"/.test(x) && /discarded 1 uncommitted file/.test(x)), t.join("\n"));
  assert.ok(!existsSync(join(d, ".coder/worktrees/gone")));
  assert.equal(events.filter((e) => e.type === "worktree").at(-1).path, "");
});

test("WC5 riskListScript names what a removal loses; a clean worktree lists nothing", async () => {
  const { d, g } = await repo();
  const wt = join(d, ".coder/worktrees/w");
  g("worktree", "add", "-q", "-b", "worktree-w", wt, "HEAD");
  assert.deepEqual(W.riskListOf(sh(wt, W.riskListScript()).output), { files: [], commits: [] });
  await writeFile(join(wt, "n.txt"), "n\n");
  assert.deepEqual(W.riskListOf(sh(wt, W.riskListScript()).output).files, ["n.txt"]);
});

// The sweep on a plain repository: real git, folders aged by hand.
async function sweepRepo() {
  const { d, g } = await repo();
  const add = async (name, aged = true) => { const p = join(d, ".coder/worktrees", name); g("worktree", "add", "-q", "-b", "worktree-" + name, p, "HEAD"); if (aged) { const old = new Date(Date.now() - 40 * 86400000); await utimes(p, old, old); const admin = readFileSync(join(p, ".git"), "utf8").replace(/^gitdir:\s*/, "").trim(); await utimes(admin, old, old); } return p; };
  const git = async (args, { workTree = "" } = {}) => { const r = spawnSync("git", ["-C", workTree || d, ...args], { encoding: "utf8" }); return { code: r.status, stdout: r.stdout || "" }; };
  const age = async (p) => { const a = statSync(p).mtimeMs; const admin = readFileSync(join(p, ".git"), "utf8").replace(/^gitdir:\s*/, "").trim(); return Math.max(a, statSync(admin).mtimeMs); };
  const remove = async (p, br) => { const r = spawnSync("git", ["-C", d, "worktree", "remove", "--force", p]); if (r.status !== 0) return false; spawnSync("git", ["-C", d, "branch", "-D", br]); return true; };
  return { d, g, add, git, age, remove };
}

test("WC6 the sweep removes old clean helper worktrees only: not one with changes, unmerged commits, a lock, a young one or the chat's own", async () => {
  const { d, g, add, git, age, remove } = await sweepRepo();
  const clean = await add("agent-a1-x");
  const dirty = await add("agent-a2-x"); await writeFile(join(dirty, "w.txt"), "w\n");
  const ahead = await add("agent-a3-x"); execFileSync("git", ["-C", ahead, "commit", "-q", "--allow-empty", "-m", "work"]);
  const locked = await add("agent-a4-x"); g("worktree", "lock", locked);
  const young = await add("agent-a5-x", false);
  const own = await add("fix");
  const gone = await W.sweepStaleWorktrees({ main: d, git, age, remove, days: 30 });
  assert.deepEqual(gone.map((x) => x.path), [clean]);
  assert.equal(gone[0].branch, "worktree-agent-a1-x");
  assert.ok(!existsSync(clean));
  for (const p of [dirty, ahead, locked, young, own]) assert.ok(existsSync(p), p);
  assert.ok(!g("branch", "--list", "worktree-agent-a1-x").trim());
  // (cleanupPeriodDays: 60 keeps a 40-day-old one.)
  const keep = await add("agent-a6-x");
  assert.deepEqual(await W.sweepStaleWorktrees({ main: d, git, age, remove, days: 60 }), []);
  assert.ok(existsSync(keep));
  assert.match(W.sweptText(gone), /^Removed 1 old helper worktree with no changes \(older than cleanupPeriodDays\): agent-a1-x\.$/);
});

test("WC7 Coder's service sweeps as root on Coder's layout; the job's start sweeps and says so in a quiet note", async () => {
  const t = realpathSync(await mkdtemp(join(tmpdir(), "coder-wts-")));
  const root = join(t, "proj"), gitRoot = join(t, "git"), d = join(root, "chat1");
  await mkdir(d, { recursive: true }); await mkdir(gitRoot, { recursive: true });
  execFileSync("git", ["init", "-q", "-b", "main", "--separate-git-dir=" + join(gitRoot, "chat1"), d]);
  const g = (...a) => execFileSync("git", ["-C", d, ...a], { encoding: "utf8" });
  g("config", "user.email", "t@t"); g("config", "user.name", "t");
  await writeFile(join(d, "a.txt"), "a\n"); g("add", "."); g("commit", "-q", "-m", "one");
  const o = { dirs: [d], gitRoot, root, owner: null, quiet: async () => () => {} };
  const made = await worktreeNow({ ...o, op: "add", main: d, name: "agent-a1-zz" });
  assert.equal(made.ok, true, JSON.stringify(made));
  assert.deepEqual((await worktreeNow({ ...o, op: "sweep", main: d, days: 30 })).removed, []);
  const old = new Date(Date.now() - 40 * 86400000); await utimes(made.path, old, old);
  await utimes(join(gitRoot, "chat1", "worktrees", "agent-a1-zz"), old, old);
  const r = await worktreeNow({ ...o, op: "sweep", main: d, days: 30 });
  assert.deepEqual(r.removed.map((x) => x.path), [made.path]);
  assert.ok(!existsSync(made.path));
  // The job's start: deps.worktree's sweep with cleanupPeriodDays (30 by default), then a quiet note.
  const events = [], asked = [];
  const s = scripted([say("Done.")]);
  const st = shell(d);
  await runCoder({ send: s.send, exec: st.exec, emit: (e) => events.push(e), worktree: async (a) => { asked.push(a); return a.op === "sweep" ? { ok: true, removed: [{ path: d + "/.coder/worktrees/agent-a9-q", branch: "worktree-agent-a9-q" }] } : { ok: false }; } }, { text: "hi", cleanupDays: 7 });
  assert.deepEqual(asked[0], { op: "sweep", days: 7 });
  const n = events.find((e) => e.type === "note" && /old helper worktree/.test(e.text));
  assert.ok(n && n.quiet === true, JSON.stringify(events.filter((e) => e.type === "note")));
  { const { at: _at, ...w0 } = events.find((e) => e.type === "worktree"); assert.deepEqual(w0, W.worktreeEvent()); }
  // (A subagent's loop and Gloopy's never sweep.)
  const a2 = [];
  await runCoder({ send: scripted([say("Done.")]).send, exec: st.exec, emit: () => {}, worktree: async (a) => { a2.push(a); return { ok: true, removed: [] }; } }, { text: "hi", who: "Mate" });
  assert.deepEqual(a2, []);
});

test("WC8 a helper with isolation worktree: its branch and folder go on its Agent row (`of` its call)", () => {
  const src = readFileSync(new URL("../container/coder-agents.mjs", import.meta.url), "utf8");
  assert.match(src, /emit\(\{ type: "worktree", of: entry\.callId \|\| "", agent: entry\.id, name: [^}]+branch: String\(made\.branch \|\| ""\), path: String\(made\.path\) \}\);/);
  // (An agent's and a fork's alike: its call's id first, the forked skills it runs, then its worktree (HL9), then on the list of helpers. 2026-12-22.)
  assert.equal((src.match(/entry\.callId = String\(\(c && c\.id\) \|\| ""\);\n  if \(c && Array\.isArray\(c\.forked\)\) entry\.forked = c\.forked;[^\n]*\n(?:  \/\/[^\n]*\n)*  if \(entry\.isolation === "worktree"\) \{ const bad = await agentWorktreeMade[^\n]*\n  k\.agents\.set\(id, entry\);/g) || []).length, 2);
  const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
  for (const line of css.split("\n").filter((l) => /\.cd-wt-/.test(l))) assert.match(line, /^#gfApp /, line);
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.ok(!/cdSideWorktree|worktrees list/i.test(js), "no sidebar or list page");
});

// ── IN THE BROWSER (Playwright, stubbed API; no model calls) ──────────────────────────────────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.WT_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "worktree-chat-1130-" + name + ".png") }); };

async function openApp(browser, events, { parked = null } = {}) {
  const projects = [{ id: "c1", title: "Fix the cart total", repo: "ana/shop", branch: "coder/c1", base: "main", at: Date.now(), ...(parked ? { parked } : {}) }];
  const API = { "GET /api/coder/github": { connected: true, login: "ana" }, "GET /api/coder/projects": { projects }, "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [] } };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [], posts = [];
  page.on("pageerror", (e) => { if (!/sandboxed/.test(String(e))) errors.push(String(e)); });
  await page.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname === "/api/coder/projects/c1") return route.fulfill({ contentType: "application/json", body: JSON.stringify({ project: projects[0], queue: [], events }) });
    if (u.pathname.startsWith("/api/")) { if (m === "POST") posts.push({ path: u.pathname, body: route.request().postData() }); return route.fulfill({ contentType: "application/json", body: JSON.stringify(API[m + " " + u.pathname] || { ok: true }) }); }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#gfRecents [data-chat='c1']", { timeout: 15000, state: "attached" });
  await page.evaluate(() => document.querySelector("#gfRecents [data-chat='c1']").click());
  await page.waitForSelector("#cdGhLine", { timeout: 15000 });
  return { page, errors, posts, ctx };
}

const WT = "/data/work/c1/.coder/worktrees/fix";
test("WC9 in Chromium: the top bar shows the worktree's branch with a worktree tag while inside, the chat's branch under the box after; a helper's row shows its worktree; the keep-or-remove card lists the work", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const base = [{ type: "user", text: "Fix it in a worktree" }, { type: "bash", id: "w1", tool: "worktree", verb: "Entered a worktree", command: "fix" }, { type: "result", id: "w1", code: 0, output: "Created worktree", label: "Created worktree fix" }, { type: "worktree", name: "fix", branch: "worktree-fix", path: WT },
      { type: "bash", id: "ag1", tool: "agent", verb: "Started an agent", command: "Check the tests" }, { type: "worktree", of: "ag1", agent: "agent-1", name: "agent-1-ab12", branch: "worktree-agent-1-ab12", path: "/data/work/c1/.coder/worktrees/agent-1-ab12" }, { type: "result", id: "ag1", code: 0, output: "All pass." }];
    // Inside the worktree.
    let a = await openApp(browser, [...base, { type: "answer", text: "Working in the worktree." }]);
    const chip = await a.page.locator(".cd-head .cd-branch").first();
    assert.match(await chip.innerText(), /worktree-fix\s*worktree/);
    assert.ok(await a.page.locator(".cd-head .cd-branch-wt .cd-wt-tag").count() === 1);
    assert.match(await chip.getAttribute("data-tip"), /the chat's branch is coder\/c1/);
    // (Finished steps fold into one summary line since 2026-12-11; the helper's row, with its worktree, is in the box.)
    // (Its row opens to show it.)
    // (One line per turn since 2026-12-12: the worktree step and the helper are in the same line, keyed by its first step.)
    if (await a.page.getAttribute('.tl-done[data-tl="sfw1"]', "aria-expanded") !== "true") await a.page.locator('.tl-done[data-tl="sfw1"]').click();
    await a.page.locator('[data-tl-row^="sfw1:ag1"]').click();
    const line = a.page.locator(".cd-wt-line");
    await line.first().waitFor({ timeout: 5000 });
    assert.equal(await line.count(), 1);
    assert.match(await line.innerText(), /Worktree · worktree-agent-1-ab12 · \/data\/work\/c1\/\.coder\/worktrees\/agent-1-ab12/);
    await shot(a.page, "inside");
    assert.deepEqual(a.errors, []);
    await a.ctx.close();
    // The keep-or-remove card, waiting.
    const card = { type: "permission", pid: "p1", tool: "exit_worktree", hookTool: "ExitWorktree", id: "x1", keepRemove: true, what: "Remove the worktree at " + WT + " and its branch worktree-fix", why: "It has 2 uncommitted files and 1 commit not pushed or not on the original branch, which would be lost.", path: WT, branch: "worktree-fix", files: ["src/cart.js", "notes.txt"], commits: ["3f2a1bc Fix the cart total"], moreFiles: 0, moreCommits: 0 };
    a = await openApp(browser, [...base, { type: "bash", id: "x1", tool: "worktree", verb: "Removed the worktree", command: "remove" }, card], { parked: { kind: "permission", pid: "p1" } });
    await a.page.waitForSelector(".cd-pl-wt", { timeout: 10000 });
    const txt = await a.page.locator(".cd-pl-wt").innerText();
    for (const w of ["Remove this copy of the folder?", "2 files and 1 commit would be lost.", WT + ", branch worktree-fix", "Files not committed", "src/cart.js", "notes.txt", "Commits not on another branch", "3f2a1bc Fix the cart total", "Keep", "Remove"]) assert.ok(txt.includes(w), w + " in " + txt);
    const labels = await a.page.locator(".cd-pl-wt [data-perm-choice]").evaluateAll((bs) => bs.map((b) => b.dataset.permChoice + ":" + b.textContent.trim()));
    assert.deepEqual(labels, ["no:Keep", "yes:Remove"]);
    await shot(a.page, "card");
    assert.deepEqual(a.errors, []);
    await a.ctx.close();
    // Answered Keep, and out of the worktree: the chat's own branch again.
    a = await openApp(browser, [...base, { type: "bash", id: "x1", tool: "worktree", verb: "Removed the worktree", command: "remove" }, card, { type: "permanswer", pid: "p1", choice: "no" }, { type: "result", id: "x1", code: 0, output: "Exited", label: "Left the worktree (kept)" }, { type: "worktree", name: "", branch: "", path: "" }, { type: "answer", text: "Kept it." }]);
    // (Under the box, not in the top bar, 2026-12-24.)
    assert.equal((await a.page.locator("#cdGhBranch").innerText()).trim(), "coder/c1");
    assert.equal(await a.page.locator(".cd-head .cd-branch").count(), 0);
    assert.equal(await a.page.locator(".cd-head .cd-wt-tag").count(), 0);
    // (An answered ask leaves nothing in the chat since it became a window, owner-approved 2026-12-12: the step says it.)
    assert.equal(await a.page.locator('.cd-pl[data-perm="p1"], .cd-permin, .gf-askc').count(), 0);
    assert.match(await a.page.locator("#cdLog").innerText({ timeout: 10000 }), /Used 2 tools, ran 1 helper/, "the ask's tool shows as a normal step, folded");
    await shot(a.page, "after");
    assert.deepEqual(a.errors, []);
    await a.ctx.close();
  } finally { await browser.close(); }
});
