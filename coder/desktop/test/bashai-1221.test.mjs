// THE BASH TOOL AT ITS LIMITS ON A REAL MAC AND WINDOWS MACHINE WITH REAL GROK (2026-12-21; the owner: "run it on mac and
// windows too"). The test buttons' suite "bash-ai" (.github/workflows/test-mac.yml, test-windows.yml) runs
// coder/test/bash-ai-live.mjs: Coder's real local runner, model calls shaped as the Worker shapes them. Paid; these checks make none.
//  BASHAI-1 the Mac button: the suite, its own job on one Mac, the key on its one step only; the other suites as they were
//  BASHAI-2 the Windows button: the suite, Git Bash and no Git Bash, the key on its one step only; the other jobs skip it
//  BASHAI-3 the driver: the app's own runner and the Worker's call shaping; the key out of its environment and never printed;
//           a spending cap; nothing risky run for real
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { suitesOf, jobsOf, keyOnlyInPaidSteps, skipsToolSuites } from "./fixtures/test-buttons.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const root = (p) => readFileSync(join(ROOT, p), "utf8");
// (Its own job only: other suites' jobs come after it since 2026-12-21.)
const jobOf = (y) => jobsOf(y).get("bashai") || "";

test("BASHAI-1 the Mac button: the suite, its own job on one Mac, the key on its one step only", () => {
  const y = root(".github/workflows/test-mac.yml");
  assert.ok(suitesOf(y).includes("bash-ai"));
  keyOnlyInPaidSteps(y);
  assert.match(y, /scenarios:\n {8}description: "[^\n]*bash-ai/);
  const job = jobOf(y);
  assert.match(job, /if: \$\{\{ inputs\.suite == 'bash-ai' \}\}/);
  assert.match(job, /runs-on: macos-latest/);
  assert.match(job, /BASHAI_SET: mac/);
  assert.match(job, /BASHAI_ONLY: \$\{\{ inputs\.scenarios \}\}/);
  assert.match(job, /BASHAI_MAX_USD: "[0-9.]+"/);
  assert.match(job, /run: node test\/bash-ai-live\.mjs/);
  assert.equal(job.split("secrets.").length - 1, 1, "the key once, on the run step");
  const step = job.slice(job.indexOf("- name: The bash tool at its limits (real Grok calls)"), job.indexOf("- name: Keep the log"));
  assert.match(step, /XAI_API_KEY: \$\{\{ secrets\.XAI_API_KEY \}\}/);
  assert.doesNotMatch(step, /echo|printenv/);
  // (Computer control never runs in a bash-ai press; its jobs are as they were otherwise.)
  assert.match(jobsOf(y).get("computer"), /name: "Computer control on a real Mac screen/);
  skipsToolSuites(y, "computer", ["screen-ai"]);
});

test("BASHAI-2 the Windows button: the suite, Git Bash and no Git Bash, the key on its one step only", () => {
  const y = root(".github/workflows/test-windows.yml");
  assert.ok(suitesOf(y).includes("bash-ai"));
  keyOnlyInPaidSteps(y);
  const job = jobOf(y);
  assert.match(job, /if: \$\{\{ inputs\.suite == 'bash-ai' \}\}/);
  assert.match(job, /setup: \[gitbash, nogitbash\]/);
  assert.match(job, /WIN_SETUP: \$\{\{ matrix\.setup \}\}/);
  assert.match(job, /run: node test\/bash-ai-live\.mjs/);
  assert.equal(job.split("secrets.").length - 1, 1);
  const step = job.slice(job.indexOf("- name: The tool at its limits (real Grok calls)"), job.indexOf("- name: Keep the log"));
  assert.doesNotMatch(step, /echo|printenv|Write-Output/);
  // (The shells' job, the unit tests and computer control skip a bash-ai press.)
  for (const job of ["shells", "desktop"]) skipsToolSuites(y, job);
  assert.match(jobsOf(y).get("computer"), /name: "Computer control on a real Windows screen"/);
  skipsToolSuites(y, "computer", ["screen-ai"]);
});

test("BASHAI-3 the driver: the app's own runner, the Worker's call shaping, the key kept out, a spending cap, nothing risky for real", () => {
  const d = root("coder/test/bash-ai-live.mjs");
  for (const s of ['from "../container/coder-local.mjs"', "RUN.makeLocalRunner(", "modelCallBody(", "cacheKeyFor(", "CODER_ENDPOINT", "coderSend(", 'effort: EFFORT', 'const EFFORT = "low"']) assert.ok(d.includes(s), s);
  // (The key: read once, then taken out of the process's environment, so no command gets it; and kept out of every command's.)
  assert.match(d, /const KEY = String\(process\.env\.XAI_API_KEY \|\| ""\);\ndelete process\.env\.XAI_API_KEY;/);
  assert.match(d, /TOKEN\|SECRET\|PASSWORD\|_KEY\$/);
  assert.doesNotMatch(d, /(log|console\.log)\([^)\n]*\bKEY\b/);
  assert.match(d, /usd\(\) >= MAX_USD/);
  // (Risky programs are stand-ins first on PATH; every card in those scenarios is answered No.)
  assert.match(d, /const STUBS = \[[^\]]*"sudo"[^\]]*"mkfs\.xfs"/);
  assert.match(d, /id: "rows-risky"[\s\S]*?answer: "no"/);
  assert.doesNotMatch(d, /rm -rf \/|Format-Volume|Stop-Computer|Restart-Computer|shutdown -h|reboot now/);
  // (Every set: Mac in zsh, Windows in Git Bash and in PowerShell alone.)
  for (const s of ['"mac"', '"win-bash"', '"win-ps"', 'SET === "mac" ? "/bin/zsh"', "CODER_GIT_BASH_PATH"]) assert.ok(d.includes(s), s);
});
