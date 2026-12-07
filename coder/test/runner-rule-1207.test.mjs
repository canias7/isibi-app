// Environment runners' "don't ask again" rule names the inner command (owner, 2026-12-07; Claude Code's permissions docs,
// "Wrappers"): never `devbox run *`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bashDecision, runnerRule } from "../container/coder-perms.mjs";

const ask = (cmd) => bashDecision(cmd, { mode: "default", cwd: "/w", workdirs: ["/w"] }).suggest;

test("devbox run: the runner and the inner command's own rule", () => {
  assert.deepEqual(ask("devbox run npm test"), ["Bash(devbox run npm test *)"]);
  assert.deepEqual(ask("devbox run make"), ["Bash(devbox run make)"]);
});
test("mise exec with --, direnv exec with its folder; npx keeps Claude Code's own rule", () => {
  assert.equal(runnerRule("mise exec node@20 -- npm run build"), "mise exec node@20 -- npm run *");
  assert.equal(runnerRule("direnv exec . npm install lodash"), "direnv exec . npm install *");
  assert.equal(runnerRule("npx prettier --write ."), undefined);
  assert.deepEqual(ask("npx prettier --write ."), ["Bash(npx prettier *)"]);
});
test("no bare runner rule: settings it can't tell apart give the part exactly", () => {
  assert.equal(runnerRule("mise exec node@20 npm test"), "mise exec node@20 npm test");
  assert.equal(runnerRule("docker exec web npm test"), "docker exec web npm test");
  assert.equal(runnerRule("devbox run --pure npm test"), "devbox run --pure npm test");
  assert.equal(runnerRule("devbox run"), "devbox run");
  assert.equal(runnerRule("npm test"), undefined);
  for (const c of ["devbox run rm -rf x", "mise exec -- ls -la", "npx tsc --noEmit"]) for (const r of ask(c) || []) assert.doesNotMatch(r, /^Bash\((devbox run|mise exec|direnv exec|docker exec|npx) \*\)$/);
});
test("compound: each part its own rule", () => {
  assert.deepEqual(ask("devbox run npm test && devbox run npm run lint"), ["Bash(devbox run npm test *)", "Bash(devbox run npm run *)"]);
});
