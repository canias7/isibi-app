// CODER'S GITHUB TOOLS AND WORKTREES AT EVERY PARAMETER AND LIMIT, NO AI CALL (2026-12-22; docs/tool-by-tool.md, section 18). Runs
// test/github-ai-live.mjs with its scripted model (GITHUBAI_DRY=1): the real runner, Coder's Worker's own handler, a stand-in GitHub
// and a bare repository on this computer. The checks that fail today are section 18's findings, listed here by their number, so a
// change to any of them (fixed, or a new failure) shows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
// finding → [scenario, the start of the check's name (after "tool: ")]
export const KNOWN = Object.freeze({
  // (GH1 to GH16, GH20 to GH23 and GH25 were fixed on 2026-12-22 and are off this list: github-fixes-1222.test.mjs has their parts.)
  GH17: [["wt-workspace", "enter_worktree: made"]],
  GH18: [["wt-outside-exit", "exit_worktree: keep"], ["wt-exit-busy", "exit_worktree: the folder deleted"], ["wt-nogit", "exit_worktree: exit with none"], ["wt-nogit", "exit_worktree: remove with none"]],
  GH19: [["wt-settings-home", "enter_worktree: from the local HEAD"]],
  GH24: [["hooks-wt", "exit_worktree: remove without"], ["hooks-wt", "exit_worktree: keep"]],
});
const starts = (name, k) => name.startsWith(k);

test("GH1222: the GitHub tools and worktrees at every parameter and limit (scripted model, a stand-in GitHub)", { timeout: 900_000, skip: process.platform === "win32" ? "the Windows button runs it (suite github-dry)" : false }, async () => {
  const out = mkdtempSync(join(tmpdir(), "github-dry-"));
  try {
    const p = spawn(process.execPath, [join(HERE, "github-ai-live.mjs")], { cwd: join(HERE, ".."), env: { ...process.env, GITHUBAI_DRY: "1", GITHUBAI_QUIET: "1", GITHUBAI_OUT: out, NODE_TEST_CONTEXT: "" }, stdio: ["ignore", "ignore", "pipe"] });
    let err = ""; p.stderr.on("data", (d) => { err += d; });
    const code = await new Promise((ok) => p.on("close", ok));
    assert.equal(code, 0, err.slice(0, 2000));
    const res = JSON.parse(readFileSync(join(out, "results-" + (process.platform === "darwin" ? "mac-dry" : "linux-dry") + ".json"), "utf8"));
    assert.deepEqual(res.results.filter((x) => x.error).map((x) => x.id + ": " + x.error.split("\n")[0]), []);
    const known = Object.entries(KNOWN).flatMap(([id, l]) => l.map(([s, k]) => ({ id, s, k })));
    const failing = [], fixed = []; let n = 0;
    for (const s of res.results) for (const c of s.checks) { n++; if (!c.pass && !known.some((k) => k.s === s.id && starts(c.name, k.k))) failing.push(s.id + "|" + c.name + " — " + c.detail.slice(0, 200)); }
    for (const k of known) { const c = ((res.results.find((r) => r.id === k.s) || {}).checks || []).filter((x) => starts(x.name, k.k)); if (!c.length || c.every((x) => x.pass)) fixed.push(k.id + " " + k.s + "|" + k.k); }
    assert.ok(n >= 430, "only " + n + " checks ran");
    assert.deepEqual(failing, [], "new failures");
    assert.deepEqual(fixed, [], "a finding now passes: take it off KNOWN and out of the docs' list");
  } finally { rmSync(out, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});

test("GH23: the GitHub connector's page says whose review comments auto-fix hears: yours", () => {
  // (Its row "Reply to a review comment", which no local chat has, is the owner's call O6 and stays as it is.)
  const rows = readFileSync(new URL("../container/coder-toolchoices.mjs", import.meta.url), "utf8");
  assert.match(rows, /when a check fails or you leave a review comment/);
  assert.doesNotMatch(rows, /someone leaves a review comment/);
});
