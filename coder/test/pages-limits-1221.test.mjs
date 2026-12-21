// PAGES AT THEIR FULL PARAMETERS AND LIMITS, NO AI CALL (2026-12-21; the owner: test each tool group "at its full limits and
// parameters"). Runs test/pages-ai-live.mjs with its scripted model (PAGESAI_DRY=1): Coder's real local runner and Coder's
// Worker's real handler for local chats (on storage of its own), each scenario's artifact, page_comments and page_data calls made
// exactly as written, every check read from the tool's answer, the cards and the Worker's storage.
// The checks that fail today are the findings in docs/tool-by-tool.md (section 14, the Pages section, PG…) not fixed yet: they are
// listed here so a change to any of them (fixed, or a new failure) shows. PG1 to PG8, PG10 and PG11 were fixed on 2026-12-21 and
// left this list; PG9 (deny rules on ArtifactData and ArtifactComments) is left to the fix of the deny rules of every tool.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
// (scenario | check name) of today's findings; PG = the finding's number in docs/tool-by-tool.md, section 14.
const KNOWN = new Set([
  "data-deny|page_data: deny ArtifactData: a read refused", // PG9
  "data-deny|page_data: deny ArtifactData: a write refused, nothing written", // PG9
  "comments-deny|page_comments: deny ArtifactComments: refused", // PG9
]);

test("PG1221: artifact, page_comments and page_data at every parameter and limit, through the real runner and Worker (scripted model)", { timeout: 900_000, skip: process.platform === "win32" ? "the Windows button runs it (suite pages-dry)" : false }, () => {
  const out = mkdtempSync(join(tmpdir(), "pages-dry-"));
  try {
    const r = spawnSync(process.execPath, [join(HERE, "pages-ai-live.mjs")], { cwd: join(HERE, ".."), env: { ...process.env, PAGESAI_DRY: "1", PAGESAI_QUIET: "1", PAGESAI_OUT: out }, encoding: "utf8", timeout: 880_000 });
    assert.equal(r.status, 0, r.stderr.slice(0, 2000));
    const set = process.platform === "darwin" ? "mac-dry" : "linux-dry";
    const res = JSON.parse(readFileSync(join(out, "results-" + set + ".json"), "utf8"));
    const errors = res.results.filter((x) => x.error).map((x) => x.id + ": " + x.error.split("\n")[0]);
    assert.deepEqual(errors, []);
    const failing = [], fixedNow = [];
    let n = 0;
    for (const s of res.results) for (const c of s.checks) {
      n++;
      const key = s.id + "|" + c.name;
      if (!c.pass && !KNOWN.has(key)) failing.push(key + " — " + c.detail.slice(0, 200));
      if (c.pass && KNOWN.has(key)) fixedNow.push(key);
    }
    assert.ok(n >= 200, "only " + n + " checks ran");
    assert.deepEqual(failing, [], "new failures");
    assert.deepEqual(fixedNow, [], "a finding now passes: take it off KNOWN and the docs' list");
  } finally { rmSync(out, { recursive: true, force: true }); }
});
