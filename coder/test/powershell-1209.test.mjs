// PowerShell, 2026-12-09 check: the Tools page has its own PowerShell row (Ask / Always allow / Never), and a PowerShell
// command goes through the local sandbox the same way a Bash command does (sandboxing.md: "the limits apply to Bash,
// PowerShell, and Monitor commands"), except that Bash's excludedCommands list never takes a PowerShell line out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { TOOL_ROWS, TOOL_CHOICE_VALUES } from "../container/coder-toolchoices.mjs";
import { sandboxPlan } from "../container/server.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const SERVER = readFileSync(join(here, "../container/server.mjs"), "utf8");
const AGENT = readFileSync(join(here, "../container/coder-agent.mjs"), "utf8");
const BOX = readFileSync(join(here, "../container/coder-local-sandbox.mjs"), "utf8");

test("P1 the Tools page has its own PowerShell row, Ask by default, with the three choices", () => {
  const row = TOOL_ROWS.find((r) => r.id === "powershell");
  assert.ok(row, "a PowerShell row");
  assert.equal(row.name, "PowerShell");
  assert.equal(row.group, "Running and stopping"); // (the group's name since 2026-12-17; hidden either way)
  assert.deepEqual([...row.rules], ["PowerShell"]);
  assert.equal(row.def, "ask");
  assert.deepEqual([...TOOL_CHOICE_VALUES], ["allow", "ask", "deny"]);
  assert.match(row.note, /CODER_USE_POWERSHELL_TOOL=1/, "the row says how to turn it on on a Mac");
  assert.ok(!/Claude|Anthropic/.test(JSON.stringify(row)), "no outside product names on the page");
});

test("P2 the agent applies PowerShell's Tools page choice like Bash's", () => {
  assert.match(AGENT, /const sh = c\.ps \? "PowerShell" : "Bash"; if \(!sbxAuto/);
  assert.match(AGENT, /toolChoiceDenied\(sh\)/);
});

const box = (excludedCommands) => ({ status: () => ({ enabled: true, kind: "sandbox-exec", cfg: { excludedCommands } }), check: () => ({ ok: true }) });

test("P3 sandboxPlan keeps a PowerShell command inside the sandbox; the Bash exclusion list does not take it out", async () => {
  const b = box(["Get-ChildItem *", "ls *"]);
  const p = await sandboxPlan(b, "Get-ChildItem .", { ps: true });
  assert.equal(p.on, true);
  assert.equal(p.sandboxed, true);
  assert.equal(p.outside, "");
  const q = await sandboxPlan(b, "ls .", { ps: false });
  assert.equal(q.outside, "excluded", "a Bash line on the list is taken out");
  const off = await sandboxPlan({ status: () => ({ enabled: false }) }, "Get-ChildItem .", { ps: true });
  assert.equal(off.on, false, "sandbox off: nothing wrapped, same as Bash");
});

test("P4 the runner wraps a PowerShell command with the same sandbox wrap as Bash", () => {
  assert.match(SERVER, /LOCAL_SANDBOX\.wrap\(ps \? asked : command, \{ shell: t\.shell \|\| "bash", cwd: t\.cwd, ps: !!ps/);
  assert.match(SERVER, /if \(LOCAL_SANDBOX && !tool && !hook && !direct && !own\) \{/, "no PowerShell exception before the wrap");
  assert.match(BOX, /if \(!ps && isExcluded\(command, cfg\.excludedCommands\)\)/);
  assert.match(AGENT, /deps\.sandboxPlan\(command, \{ ps: !!c\.ps/, "the agent asks the sandbox plan for PowerShell too");
});
