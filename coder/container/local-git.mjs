// A LOCAL CHAT'S CHANGES AND PULL REQUEST (2026-12-02, the owner's mockups pr-mock 1-4): the Changes card (in the details panel),
// its diff, Create PR and the pull request's checks, with the person's OWN git and GitHub command-line tool (`gh`) on their
// computer, in the chat's folder. Never Coder's own GitHub key: nothing here reaches Coder's server.
import { execFile } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** The paths the desktop app may call for this (also in LOCAL_PATHS and desktop/local.js PATHS). */
export const GIT_PATHS = ["/git/changes", "/git/diff", "/git/pr", "/git/prstatus", "/git/merge"];
const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
const MAX_PATCH = 400 * 1024;

/** Runs a program in the folder: { code, out, err } (never throws). */
export function runIn(cwd, env) {
  return (cmd, args, { timeout = 60000 } = {}) => new Promise((ok) => {
    execFile(cmd, args, { cwd, env: { ...env, GIT_TERMINAL_PROMPT: "0", GH_PROMPT_DISABLED: "1", NO_COLOR: "1" }, timeout, maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (e, out, err) => {
      ok({ code: e ? (typeof e.code === "number" ? e.code : 127) : 0, out: String(out || ""), err: String(err || (e && e.code === "ENOENT" ? "not found" : "")) });
    });
  });
}

const tail = (r) => (r.err || r.out).trim().split("\n").slice(-4).join("\n").slice(0, 600);

/** Lines in an untracked file (a binary or big one counts 0). */
function lineCount(file) {
  try {
    if (statSync(file).size > 2 * 1024 * 1024) return 0;
    const t = readFileSync(file);
    if (t.includes(0)) return 0;
    const s = t.toString("utf8");
    return s ? s.split("\n").length - (s.endsWith("\n") ? 1 : 0) : 0;
  } catch { return 0; }
}

/** `git diff --numstat` lines into files: { path, add, del }. */
export function parseNumstat(text) {
  const files = [];
  for (const l of String(text || "").split("\n")) {
    const m = /^(\d+|-)\t(\d+|-)\t(.+)$/.exec(l);
    if (m) files.push({ path: m[3], add: m[1] === "-" ? 0 : Number(m[1]), del: m[2] === "-" ? 0 : Number(m[2]) });
  }
  return files;
}

/** The pull request's checks, counted: { total, passed, failed, pending, failing: [names] }. */
export function sumChecks(rollup) {
  const s = { total: 0, passed: 0, failed: 0, pending: 0, failing: [] };
  for (const c of Array.isArray(rollup) ? rollup : []) {
    s.total++;
    const v = String(c.conclusion || c.state || "").toUpperCase(), st = String(c.status || "").toUpperCase();
    if (["SUCCESS", "NEUTRAL", "SKIPPED"].includes(v)) s.passed++;
    else if (["FAILURE", "ERROR", "CANCELLED", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE"].includes(v)) { s.failed++; s.failing.push(String(c.name || c.context || "check")); }
    else if ((st && st !== "COMPLETED") || ["PENDING", "EXPECTED", ""].includes(v)) s.pending++;
    else s.passed++;
  }
  return s;
}

/** A branch name from the chat's title. */
export function branchName(title) {
  return String(title || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "") || "coder-changes";
}

async function isRepo(run) { const r = await run("git", ["rev-parse", "--is-inside-work-tree"]); return r.code === 0 && r.out.trim() === "true"; }
async function base(run) { const r = await run("git", ["rev-parse", "--verify", "-q", "HEAD"]); return r.code === 0 ? "HEAD" : EMPTY_TREE; }
async function untracked(run) { const r = await run("git", ["ls-files", "--others", "--exclude-standard", "-z"]); return r.code === 0 ? r.out.split("\0").filter(Boolean) : []; }

async function changes(run, cwd) {
  if (!(await isRepo(run))) return { ok: true, repo: false };
  const b = await base(run);
  const br = await run("git", ["rev-parse", "--abbrev-ref", "HEAD"]);
  const ns = await run("git", ["diff", b, "--numstat"]);
  const files = parseNumstat(ns.out);
  for (const f of await untracked(run)) files.push({ path: f, add: lineCount(join(cwd, f)), del: 0, untracked: true });
  return { ok: true, repo: true, branch: br.code === 0 ? br.out.trim() : "", files, add: files.reduce((a, f) => a + f.add, 0), del: files.reduce((a, f) => a + f.del, 0) };
}

async function diff(run) {
  if (!(await isRepo(run))) return { ok: true, repo: false, files: [] };
  const b = await base(run);
  const out = [];
  let size = 0;
  const ns = parseNumstat((await run("git", ["diff", b, "--numstat"])).out);
  for (const f of ns) {
    const d = await run("git", ["diff", b, "--no-color", "--", f.path]);
    const patch = size > MAX_PATCH ? "" : d.out; size += patch.length;
    out.push({ ...f, patch });
  }
  for (const f of await untracked(run)) {
    const d = await run("git", ["diff", "--no-index", "--no-color", "--", process.platform === "win32" ? "NUL" : "/dev/null", f]);
    const patch = size > MAX_PATCH ? "" : d.out; size += patch.length;
    const n = parseNumstat((await run("git", ["diff", "--no-index", "--numstat", "--", process.platform === "win32" ? "NUL" : "/dev/null", f])).out)[0];
    out.push({ path: f, add: n ? n.add : 0, del: 0, untracked: true, patch });
  }
  return { ok: true, repo: true, files: out };
}

/** Is `gh` there and signed in? null when it is; else { need: "install" | "signin" }. */
async function ghReady(run) {
  const v = await run("gh", ["--version"], { timeout: 15000 });
  if (v.code !== 0) return { ok: false, need: "install" };
  const a = await run("gh", ["auth", "status"], { timeout: 20000 });
  if (a.code !== 0) return { ok: false, need: "signin" };
  return null;
}

async function defaultBranch(run) {
  const r = await run("git", ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
  if (r.code === 0 && r.out.trim()) return r.out.trim().replace(/^origin\//, "");
  for (const b of ["main", "master"]) if ((await run("git", ["rev-parse", "--verify", "-q", "refs/heads/" + b])).code === 0) return b;
  return "main";
}

async function createPr(run, body) {
  if (!(await isRepo(run))) return { ok: false, why: "This folder is not a git repository." };
  const gh = await ghReady(run); if (gh) return gh;
  const title = String((body && body.title) || "").trim().slice(0, 120) || "Changes from Coder";
  let cur = (await run("git", ["rev-parse", "--abbrev-ref", "HEAD"])).out.trim();
  const def = await defaultBranch(run);
  if (!cur || cur === "HEAD" || cur === def) {
    let name = branchName(title);
    for (let i = 2; (await run("git", ["rev-parse", "--verify", "-q", "refs/heads/" + name])).code === 0 && i < 50; i++) name = branchName(title) + "-" + i;
    const co = await run("git", ["checkout", "-b", name]);
    if (co.code !== 0) return { ok: false, step: "branch", why: tail(co) };
    cur = name;
  }
  await run("git", ["add", "-A"]);
  const staged = await run("git", ["diff", "--cached", "--quiet"]);
  if (staged.code !== 0) {
    const c = await run("git", ["commit", "-m", title]);
    if (c.code !== 0) return { ok: false, step: "commit", why: tail(c) };
  }
  const p = await run("git", ["push", "-u", "origin", cur], { timeout: 120000 });
  if (p.code !== 0) return { ok: false, step: "push", why: tail(p) };
  const pr = await run("gh", ["pr", "create", "--fill"], { timeout: 120000 });
  if (pr.code !== 0) {
    // (A pull request already open for the branch: show it.)
    const v = await run("gh", ["pr", "view", "--json", "url", "-q", ".url"]);
    if (v.code === 0 && /^https:\/\//.test(v.out.trim())) return { ok: true, branch: cur, url: v.out.trim(), existed: true };
    return { ok: false, step: "pr", why: tail(pr) };
  }
  const url = (pr.out.match(/https:\/\/\S+\/pull\/\d+/) || [""])[0];
  return { ok: true, branch: cur, url };
}

async function prStatus(run, body) {
  if (!(await isRepo(run))) return { ok: true, pr: null };
  const v = await run("gh", ["--version"], { timeout: 15000 });
  if (v.code !== 0) return { ok: true, pr: null, gh: false };
  const fb = !!(body && body.feedback);
  const r = await run("gh", ["pr", "view", "--json", "url,state,number,title,headRefOid,statusCheckRollup,autoMergeRequest" + (fb ? ",comments,reviews" : "")], { timeout: 30000 });
  if (r.code !== 0) return { ok: true, pr: null };
  let j; try { j = JSON.parse(r.out); } catch { return { ok: true, pr: null }; }
  const pr = { url: String(j.url || ""), state: String(j.state || ""), number: Number(j.number) || 0, title: String(j.title || ""), head: String(j.headRefOid || ""), autoMerge: !!j.autoMergeRequest, checks: sumChecks(j.statusCheckRollup) };
  // (Only while the chat's Auto-fix is on: who is signed in to gh, and the line comments, from GitHub's API through gh.)
  if (fb && pr.number) {
    const me = await run("gh", ["api", "user", "-q", ".login"], { timeout: 20000 });
    const il = await run("gh", ["api", "repos/{owner}/{repo}/pulls/" + pr.number + "/comments"], { timeout: 30000 });
    let inline = []; try { inline = il.code === 0 ? JSON.parse(il.out) : []; } catch { inline = []; }
    pr.feedback = reviewFeedback({ me: me.code === 0 ? me.out.trim() : "", comments: j.comments, reviews: j.reviews, inline });
  }
  return { ok: true, pr };
}

// AUTO-FIX'S REVIEW COMMENTS (2026-12-02, the reference app's docs: in a local session it "also addresses new review comments
// that someone other than you leaves. The comment's author has to be the repository's owner, an organization member, a
// collaborator, or a GitHub App"): the pull request's comments, reviews and line comments that count, oldest first.
const TRUSTED = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
const loginOf = (a) => String((a && a.login) || "");
const isBot = (a) => /\[bot\]$/.test(loginOf(a)) || String((a && (a.type || a.__typename)) || "") === "Bot" || !!(a && a.is_bot);
/** { me, comments, reviews, inline } into [{ id, author, body, path?, line?, url, at }] left by someone else who counts. */
export function reviewFeedback({ me = "", comments = [], reviews = [], inline = [] } = {}) {
  const out = [];
  const take = (kind, c, extra) => {
    const a = c && (c.author || c.user);
    const who = loginOf(a), body = String((c && c.body) || "").trim();
    if (!c || !body || !who || who.toLowerCase() === String(me || "").toLowerCase()) return;
    const assoc = String(c.authorAssociation || c.author_association || "").toUpperCase();
    if (!TRUSTED.has(assoc) && !isBot(a)) return;
    out.push({ id: kind + ":" + String(c.id || c.node_id || ""), author: who, body: body.slice(0, 2000), ...extra, url: String(c.url || c.html_url || ""), at: String(c.createdAt || c.submittedAt || c.created_at || "") });
  };
  for (const c of Array.isArray(comments) ? comments : []) take("c", c, {});
  for (const c of Array.isArray(reviews) ? reviews : []) take("r", c, {});
  for (const c of Array.isArray(inline) ? inline : []) take("l", c, { path: String(c.path || ""), line: Number(c.line || c.original_line) || 0 });
  return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

async function merge(run) {
  const gh = await ghReady(run); if (gh) return gh;
  const r = await run("gh", ["pr", "merge", "--auto", "--squash"], { timeout: 60000 });
  return r.code === 0 ? { ok: true } : { ok: false, why: tail(r) };
}

/** Answers one of GIT_PATHS in the folder: { status, body }. `run` is given by tests. */
export async function localGit(path, body, { cwd, env = process.env, run = null } = {}) {
  const R = run || runIn(cwd, env);
  const p = String(path || "").split("?")[0];
  const b = p === "/git/changes" ? await changes(R, cwd) : p === "/git/diff" ? await diff(R) : p === "/git/pr" ? await createPr(R, body) : p === "/git/prstatus" ? await prStatus(R, body) : p === "/git/merge" ? await merge(R) : null;
  return b ? { status: 200, body: b } : { status: 404, body: { error: "not found" } };
}
