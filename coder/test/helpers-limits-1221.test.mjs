// THE HELPER TOOLS AT THEIR FULL PARAMETERS AND LIMITS, NO AI CALL (2026-12-21; the tool group "Helpers": agent, workflow,
// monitor, send_message, list_agents, subagent_handback). Runs test/helpers-ai-live.mjs with its scripted model
// (HELPERSAI_DRY=1): Coder's real local runner, every conversation (the chat, each helper, each workflow agent) making its calls
// exactly as written, every check read from what the tools returned, the tools each was offered, the chat's events and the disk.
// The checks that fail today are the findings in docs/tool-by-tool.md (section "Helpers"), left for the owner to decide: they
// are listed here so a change to any of them (fixed, or a new failure) shows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
// (scenario | check name) of today's findings; HL = the finding's number in docs/tool-by-tool.md.
const KNOWN = new Set([
  "agent-params|no description (Claude Code: required, an input error)", // HL7
  "agent-params|the page: a fork's row shows only its own steps (Claude Code: a fork's tool calls are its own; the chat's earlier ones are not)", // HL8
  "agent-worktree-nogit|the refusal is the tool's own error, not framed as a helper's report", // HL9
  "agent-limit|two launched, one refused with \"Concurrent subagent limit reached\"", // HL2
  "agent-limit|the refused one never ran", // HL2
  "agent-limit|the refusal says not to retry and that nothing queues it", // HL2
  "agent-limit|the default limit at once (Claude Code 2.1.349: 64, or 32 with 4 GB of memory or less)", // HL1
  "handback|the chat itself is not offered subagent_handback (Claude Code: helpers only)", // HL3
  "monitor|timeout_ms 99999999: refused, naming the 30-minute cap (Claude Code: at most 30 minutes)", // HL5
  "monitor|no description: refused (Claude Code: description is required, an input error)", // HL7
]);
// (Today's findings that show on one system only; and HL4 and HL6, which depend on timing (which agent of parallel() ends
// first; whether other news happens to wake the chat), so they are not held to either result.)
const MAC_ONLY = new Set(["agent-worktree|no change: no worktree left for it"]); // HL10
const EITHER = new Set([
  "workflow|the same inside parallel() (the failed agent's slot null): resumed, the completed first agent returns its saved result", // HL4
  "monitor|its stop is told to the chat: it wakes the chat, as a deadline does", // HL6 (told when other news happens to wake the chat)
]);

test("HL1221: agent, workflow, monitor, send_message, list_agents and subagent_handback at every parameter and limit, through the real runner (scripted model)", { timeout: 900_000, skip: process.platform === "win32" ? "the Windows button runs it (suite helpers-dry)" : false }, () => {
  const out = mkdtempSync(join(tmpdir(), "helpers-dry-"));
  try {
    const r = spawnSync(process.execPath, [join(HERE, "helpers-ai-live.mjs")], { cwd: join(HERE, ".."), env: { ...process.env, HELPERSAI_DRY: "1", HELPERSAI_QUIET: "1", HELPERSAI_OUT: out }, encoding: "utf8", timeout: 880_000 });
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
      if (EITHER.has(key)) continue;
      const known = KNOWN.has(key) || (process.platform === "darwin" && MAC_ONLY.has(key));
      if (!c.pass && !known) failing.push(key + " — " + c.detail.slice(0, 200));
      if (c.pass && known) fixedNow.push(key);
    }
    assert.ok(n >= 85, "only " + n + " checks ran");
    assert.deepEqual(failing, [], "new failures");
    assert.deepEqual(fixedNow, [], "a finding now passes: take it off KNOWN and the docs' list");
  } finally { rmSync(out, { recursive: true, force: true }); }
});
