// LSP, UNDO, STOP_JOB AND MEMORY AT THEIR FULL PARAMETERS AND LIMITS, NO AI CALL (2026-12-22; tool group 10 of the test program).
// Runs test/code-ai-live.mjs with its scripted model (CODEAI_DRY=1): Coder's real local runner, each scenario's calls made exactly as
// written, every check read from the answers, the chat's events and the disk.
// A check that fails is a finding in docs/tool-by-tool.md, section 17 (FC…); one still open is in KNOWN, so a change to any of
// them (fixed, or a new failure) shows. The scenarios with the longest waits run on the Mac and Windows buttons only (suite code-dry).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
/** The findings still open, by number: a failing check whose name starts with one of these is known. */
const OPEN = new Set(["FC1", "FC2", "FC3", "FC4", "FC7", "FC9", "FC10", "FC11", "FC12", "FC13", "FC14", "FC15", "FC16", "FC17", "FC18", "FC19", "FC20", "FC22", "FC27"]);
const run = (ids) => {
  const out = mkdtempSync(join(tmpdir(), "code-dry-"));
  try {
    const r = spawnSync(process.execPath, [join(HERE, "code-ai-live.mjs")], { cwd: join(HERE, ".."), env: { ...process.env, CODEAI_DRY: "1", CODEAI_QUIET: "1", CODEAI_OUT: out, CODEAI_ONLY: ids, CODEAI_SERVERS: "" }, encoding: "utf8", timeout: 580_000 });
    assert.equal(r.status, 0, (r.stderr || "").slice(0, 2000));
    return JSON.parse(readFileSync(join(out, "results-" + (process.platform === "darwin" ? "mac" : "linux") + "-dry.json"), "utf8"));
  } finally { rmSync(out, { recursive: true, force: true }); }
};
/** The four groups in two files, so the deploy's four machines share them evenly: this one, and code-limits-b-1222.test.mjs. */
const HALF = process.env.CODEAI_HALF || "a";
const GROUPS = {
  lsp: ["lsp-ops,lsp-more,lsp-input,lsp-servers,lsp-stuck,lsp-kept,lsp-news,lsp-perms,lsp-hooks", 125],
  undo: ["undo-tool,undo-basic,undo-person,undo-edges,undo-fail,undo-off", 43],
  stop: ["stop-cmd,stop-trees,stop-kinds,stop-reach,stop-perms", 70],
  memory: ["mem-basic,mem-limits,mem-paths,mem-bash,mem-off,mem-where,mem-page,file-sizes", 92],
};
for (const [name, [ids, least]] of Object.entries(GROUPS).filter(([n]) => (HALF === "b" ? ["undo", "stop"] : ["lsp", "memory"]).includes(n))) test("FC1222: " + name + " at every parameter and limit, through the real runner (scripted model)", { timeout: 600_000, skip: process.platform === "win32" ? "the Windows button runs it (suite code-dry)" : false }, () => {
  const res = run(ids), failing = [], seen = new Map();
  assert.deepEqual(res.results.filter((x) => x.error).map((x) => x.id + ": " + x.error.split("\n")[0]), []);
  let n = 0;
  for (const s of res.results) for (const c of s.checks) {
    n++;
    const fc = (/^(FC\d+)\b/.exec(c.name) || [])[1] || "";
    if (fc) seen.set(fc, (seen.get(fc) || 0) + (c.pass ? 0 : 1));
    if (!c.pass && !OPEN.has(fc)) failing.push(s.id + "|" + c.name + " — " + c.detail.slice(0, 200));
  }
  assert.ok(n >= least, "only " + n + " checks ran");
  assert.deepEqual(failing, [], "new failures");
  assert.deepEqual([...seen].filter(([fc, k]) => OPEN.has(fc) && k === 0).map(([fc]) => fc), [], "a finding now passes: take it off OPEN and the docs' list");
});
