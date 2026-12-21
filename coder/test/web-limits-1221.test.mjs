// WEB_SEARCH AND WEB_FETCH AT THEIR FULL PARAMETERS AND LIMITS, NO AI CALL (2026-12-21; the owner: test the Web tools "at their
// full limit and parameters"). Runs test/web-ai-live.mjs with its scripted model (WEBAI_DRY=1): Coder's real local runner, each
// scenario's tool calls made exactly as written, the web played by the script's own site and gate, every check read from what the
// tool gave the model, the site's log and what the search's and reader's requests carried.
// The checks that fail today are the findings in docs/tool-by-tool.md (section 8), left for the owner to decide: they are listed
// here so a change to any of them (fixed, or a new failure) shows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
// (scenario | check name) of today's findings; W = the finding's number in docs/tool-by-tool.md.
const KNOWN = new Set([
  "fetch-basic|web_fetch: content type in capitals still converted (2.1.334)", // WF1
  "fetch-errors|web_fetch: http upgraded, the site refuses https: says it switched to HTTPS (2.1.353)", // WF2
  "fetch-env|web_fetch: silence: Claude Code's words, \"The site or this network isn't answering.\"", // WF3
  "search-params|web_search: a URL or *. in the list: the search still works, bare hosts sent (2.1.353)", // WS1
  "search-params|web_search: a duplicate in the list: sent once (2.1.332)", // WS2
]);

test("WL1221: web_search and web_fetch at every parameter and limit, through the real runner (scripted model, the script's own web)", { timeout: 900_000, skip: process.platform === "win32" ? "the Windows button runs it (suite web-dry)" : false }, () => {
  const out = mkdtempSync(join(tmpdir(), "web-dry-"));
  try {
    const r = spawnSync(process.execPath, [join(HERE, "web-ai-live.mjs")], { cwd: join(HERE, ".."), env: { ...process.env, WEBAI_DRY: "1", WEBAI_QUIET: "1", WEBAI_OUT: out }, encoding: "utf8", timeout: 880_000 });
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
    assert.ok(n >= 85, "only " + n + " checks ran");
    assert.deepEqual(failing, [], "new failures");
    assert.deepEqual(fixedNow, [], "a finding now passes: take it off KNOWN and the docs' list");
  } finally { rmSync(out, { recursive: true, force: true }); }
});
