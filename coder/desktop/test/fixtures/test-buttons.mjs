// THE TWO TEST BUTTONS' WORKFLOWS, READ FOR THEIR RULES (.github/workflows/test-mac.yml, test-windows.yml; 2026-12-22). The
// tool-by-tool program (2026-12-21) gave each tool group its own pair of suites, <group>-ai (real Grok, paid) and <group>-dry
// (no AI call), each in its own job, so the rules are checked for every suite there is, not against a written list.
import assert from "node:assert/strict";

/** The suites the button offers, in order. */
export const suitesOf = (y) => (/\n +options: \[((?:basic|places),[^\]]*)\]/.exec(y) || ["", ""])[1].split(",").map((s) => s.trim()).filter(Boolean);
/** Each job's own text, by its name. */
export function jobsOf(y) {
  const body = y.slice(y.indexOf("\njobs:") + 6), at = [...body.matchAll(/\n {2}([a-z]+):\n/g)];
  return new Map(at.map((m, i) => [m[1], body.slice(m.index, i + 1 < at.length ? at[i + 1].index : body.length)]));
}
/** Every paid suite has the AI key on exactly one step, which runs for that suite only and prints nothing of it; no other secret. */
export function keyOnlyInPaidSteps(y) {
  const paid = suitesOf(y).filter((s) => s.endsWith("-ai")), found = [];
  for (const [job, text] of jobsOf(y)) {
    const steps = text.split(/\n {6}- /), head = steps.shift();
    assert.doesNotMatch(head, /secrets\./, job + ": the key is never the whole job's");
    for (const step of steps) {
      if (!step.includes("secrets.")) continue;
      assert.deepEqual(step.match(/secrets\.\w+/g), ["secrets.XAI_API_KEY"], job);
      assert.match(step, /\n {10}XAI_API_KEY: \$\{\{ secrets\.XAI_API_KEY \}\}/, job);
      assert.doesNotMatch(step, /echo|printenv|Write-Output/, job + ": nothing on that step prints");
      const own = /\n {8}if: ([^\n]*)/.exec(step), gate = own ? own[1] : (/\n {4}if: ([^\n]*)/.exec(head) || ["", ""])[1];
      const m = /^\$\{\{ (?:!cancelled\(\) && )?inputs\.suite == '([a-z]+(?:-[a-z]+)*-ai)' \}\}$/.exec(gate);
      assert.ok(m, job + ": the step with the key runs for one paid suite only: " + gate);
      found.push(m[1]);
    }
  }
  assert.deepEqual(found.sort(), paid.slice().sort(), "each paid suite has the key once");
  assert.equal(y.split("secrets.").length - 1, paid.length, "and it is nowhere else in the file");
}
/** The job `name` is left out of every press of a suite that has its own job: every -ai and -dry one, but for `except`. */
export function skipsToolSuites(y, name, except = []) {
  const gate = (/\n {4}if: ([^\n]*)/.exec(jobsOf(y).get(name) || "") || ["", ""])[1];
  for (const s of suitesOf(y).filter((x) => /-(ai|dry)$/.test(x) && !except.includes(x))) assert.ok(gate.includes("inputs.suite != '" + s + "'"), name + " skips " + s);
}
