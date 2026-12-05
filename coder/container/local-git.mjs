// A LOCAL CHAT'S CHANGES (2026-12-02, the owner's mockups pr-mock 1-2): the Changes card (in the details panel) and its diff,
// with the person's OWN git on their computer, in the chat's folder. Read only: nothing here writes to the folder, and nothing
// reaches Coder's server or GitHub.
// (NO GITHUB HERE, owner, 2026-12-05: Create PR, the pull request's status and "Merge when ready" were removed with the card's
// button: /git/pr, /git/prstatus and /git/merge are gone. Coder itself may still run git and gh in a command when asked.)
import { execFile } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** The paths the desktop app may call for this (also in LOCAL_PATHS and desktop/local.js PATHS; that list still names the
 * three removed ones until the app's next build, and the runner refuses them). */
export const GIT_PATHS = ["/git/changes", "/git/diff"];
const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
const MAX_PATCH = 400 * 1024;

/** Runs a program in the folder: { code, out, err } (never throws). */
export function runIn(cwd, env) {
  return (cmd, args, { timeout = 60000 } = {}) => new Promise((ok) => {
    execFile(cmd, args, { cwd, env: { ...env, GIT_TERMINAL_PROMPT: "0", NO_COLOR: "1" }, timeout, maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (e, out, err) => {
      ok({ code: e ? (typeof e.code === "number" ? e.code : 127) : 0, out: String(out || ""), err: String(err || (e && e.code === "ENOENT" ? "not found" : "")) });
    });
  });
}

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

/** Answers one of GIT_PATHS in the folder: { status, body }. `run` is given by tests. */
export async function localGit(path, body, { cwd, env = process.env, run = null } = {}) {
  const R = run || runIn(cwd, env);
  const p = String(path || "").split("?")[0];
  const b = p === "/git/changes" ? await changes(R, cwd) : p === "/git/diff" ? await diff(R) : null;
  return b ? { status: 200, body: b } : { status: 404, body: { error: "not found" } };
}
