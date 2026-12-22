// RECORDS EVERY TOOL CALL THE AGENT LOOP READS FROM A MODEL'S ANSWER (2026-12-22, for test/tool-coverage.mjs). Loaded into a
// test's own process and its children with NODE_OPTIONS="--import <this file>" and CODER_RECORD_CALLS=<folder>: it wraps
// readCalls of container/coder-agent.mjs as the module loads, so what is recorded is a call that really went into the loop,
// never a name found in a text. It changes no file and is never loaded outside the tests.
import { registerHooks } from "node:module";
import { appendFileSync } from "node:fs";
import { join } from "node:path";

const DIR = process.env.CODER_RECORD_CALLS;
if (DIR && !globalThis.__coderRecordCall) {
  const seen = new Set();
  const file = join(DIR, process.pid + "-" + Date.now().toString(36) + ".jsonl");
  const by = process.env.CODER_RECORD_BY || (process.argv[1] || "").split(/[\\/]/).slice(-1)[0];
  globalThis.__coderRecordCall = (calls) => {
    for (const c of calls) {
      let line = "";
      try { line = JSON.stringify({ by, name: c.name, args: c.args }, (_k, v) => (typeof v === "string" && v.length > 300 ? v.slice(0, 300) + "…" + v.length : v)); } catch { continue; }
      if (line.length > 200_000 || seen.has(line)) continue;
      seen.add(line);
      try { appendFileSync(file, line + "\n"); } catch { /* the folder is gone: the test ended */ }
    }
    return calls;
  };
  const HEAD = "export function readCalls(msg) {";
  registerHooks({
    load(url, context, next) {
      const r = next(url, context);
      if (!/\/container\/coder-agent\.mjs(\?|$)/.test(url)) return r;
      const src = String(r.source);
      if (!src.includes(HEAD)) throw new Error("record-calls.mjs: readCalls was not found in coder-agent.mjs");
      return { ...r, source: src.replace(HEAD, "export function readCalls(msg) { return globalThis.__coderRecordCall(readCallsPlain(msg)); }\nfunction readCallsPlain(msg) {") };
    },
  });
}
