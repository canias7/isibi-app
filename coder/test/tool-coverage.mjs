// WHICH TEST CALLS WHICH TOOL WITH WHICH PARAMETER (2026-12-22). A name found in a test's text proves nothing: a parameter counts
// as tested when a test's call of THAT tool with THAT parameter (and each value of its list, each limit) really went into
// Coder's agent loop. This runs the free suites with test/record-calls.mjs loaded, turns the recorded calls into facets
// (test/tool-facets.mjs) and writes test/tool-coverage.json: each tool's facets and the first suite that showed each.
//
//   node test/tool-coverage.mjs <folder>...      make the list from recordings that are there already
//   node test/tool-coverage.mjs --run            record first: the free suites that need no window, one after the other (about 20 minutes)
//
// To record a suite by hand: NODE_OPTIONS="--import <this folder>/record-calls.mjs" CODER_RECORD_CALLS=<folder>
// CODER_RECORD_BY=<name> <PREFIX>_DRY=1 node test/<suite>.mjs. The Browser pane's suite needs a screen (xvfb-run on Linux).
// test/tool-coverage-1222.test.mjs reads the list on every `npm test`: a new parameter or value with no test call fails it.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { toolDefs, facetsOf, facetsShown } from "./tool-facets.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
/** The free suites that run without a window: [file, the prefix of its settings]. */
const SUITES = [["params-live", "PARAMS"], ["tasks-ai-live", "TASKSAI"], ["askyou-ai-live", "ASKAI"], ["chats-ai-live", "CHATSAI"], ["files-ai-live", "FILESAI"], ["code-ai-live", "CODEAI"], ["github-ai-live", "GITHUBAI"], ["helpers-ai-live", "HELPERSAI"], ["pages-ai-live", "PAGESAI"], ["plan-ai-live", "PLANAI"], ["plugins-ai-live", "PLUGINSAI"], ["sched-ai-live", "SCHEDAI"], ["web-ai-live", "WEBAI"], ["connectors-dry-live", "CONNDRY"], ["modes-live", "MODES"], ["feedback-ai-live", "FEEDBACKAI"]];

let dirs = process.argv.slice(2).filter((x) => !x.startsWith("--"));
if (process.argv.includes("--run")) {
  const to = mkdtempSync(join(tmpdir(), "tool-calls-"));
  for (const [name, prefix] of SUITES) {
    const r = spawnSync(process.execPath, [join(HERE, name + ".mjs")], { env: { ...process.env, NODE_OPTIONS: "--import " + join(HERE, "record-calls.mjs"), CODER_RECORD_CALLS: to, CODER_RECORD_BY: name, [prefix + "_DRY"]: "1", [prefix + "_OUT"]: join(to, "out-" + name) }, encoding: "utf8", maxBuffer: 1 << 28 });
    console.log(name + ": " + ((String(r.stdout).match(/^checks: .*$/gm) || []).pop() || "ended with " + r.status));
  }
  dirs = [to, ...dirs];
}
const defs = await toolDefs(), list = {};
for (const d of dirs) for (const f of readdirSync(d).filter((x) => x.endsWith(".jsonl")).sort()) for (const line of readFileSync(join(d, f), "utf8").split("\n")) {
  let c; try { c = JSON.parse(line); } catch { continue; }
  if (!defs.has(c.name) || !c.args || typeof c.args !== "object") continue;
  for (const p of defs.get(c.name)) { const asked = facetsOf(p); for (const x of facetsShown(p, c.args)) if (asked.has(x)) { const t = list[c.name] || (list[c.name] = {}); if (!t[x] || String(c.by) < t[x]) t[x] = String(c.by); } }
}
const sorted = Object.fromEntries(Object.keys(list).sort().map((n) => [n, Object.fromEntries(Object.keys(list[n]).sort().map((x) => [x, list[n][x]]))]));
writeFileSync(join(HERE, "tool-coverage.json"), JSON.stringify(sorted, null, 1) + "\n");
let have = 0, all = 0;
for (const [n, ps] of defs) for (const x of new Set(ps.flatMap((p) => [...facetsOf(p)]))) { all++; if (list[n] && list[n][x]) have++; else console.log("no test call: " + n + " | " + x); }
console.log(have + " of " + all + " have a test call");
