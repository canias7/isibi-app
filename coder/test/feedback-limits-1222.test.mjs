// FEEDBACK AND ONBOARDING AT THEIR FULL PARAMETERS AND LIMITS, NO AI CALL (2026-12-22; the owner: test each tool group "at its full
// limits and parameters"). Runs test/feedback-ai-live.mjs with its scripted model (FEEDBACKAI_DRY=1): Coder's real local runner and
// Coder's Worker's real handlers on storage of its own, every check read from the tool's answer, the cards and that storage. Nothing
// reaches the real feedback store. The page's side is feedback-page-1222.test.mjs.
// The checks that fail today are the findings in docs/tool-by-tool.md, section 19 (FO…), not fixed yet: they are listed here so a
// change to any of them (fixed, or a new failure) shows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
// (finding: [scenario | how the check's name starts], …)
const KNOWN = {
  FO1: ["share-chat|tool_search: ", "share-chat|share_onboarding_guide: ", "share-chat|/team-onboarding asks only"],
  FO2: ["fb-otherchats|send_feedback: "],
  FO3: ["fb-helper|its card shows in the chat", "role-helper|the helper's picker shows"],
  FO4: ["drafts|a card's Dismissed and Sent are read back"],
  FO8: ["fb-private|nothing of the private chat is stored"],
  FO9: ["send-content|with the conversation: a key", "send-content|a key typed into the details"],
  FO10: ["fb-down|send_feedback: ", "fb-down|the card can be sent"],
  FO11: ["fb-deny-cc|send_feedback: ", "fb-deny-cc|nothing drafted", "fb-deny-own|send_feedback: ", "fb-deny-own|nothing drafted", "fb-ask-cc|send_feedback: ", "fb-ask-own|send_feedback: ", "fb-ask-no|nothing drafted", "role-deny-cc|show_onb", "role-deny-own|show_onb", "role-ask-cc|show_onb"],
  FO12: ["role-scheduled|show_onb"],
  FO13: ["drafts|two sends of one draft", "drafts|two drafts made"],
  FO14: ["fb-params|send_feedback: an unknown parameter", "fb-params|send_feedback: title over 200", "role-chips|show_onboarding_role_picker: an unknown", "share-guide|an unknown parameter"],
  FO15: ["send-scope|a chat with nothing saved", "send-scope|a private chat"],
  FO16: ["role-words|show_onboarding_role_picker: typed frontend"],
  FO17: ["send-scope|this project means"],
  FO18: ["send-content|the version it names"],
  FO19: ["share-guide|sharing again updates", "share-guide|the owner can take", "share-guide|the shared page says which project"],
  FO20: ["share-guide|a key in the guide", "share-guide|ONBOARDING.md that is a link"],
  "O-FO3": ["role-plan|Plan: nothing is installed"],
};
const known = Object.values(KNOWN).flat();

test("FO1222: send_feedback, share_onboarding_guide and show_onboarding_role_picker at every parameter and limit, through the real runner and Worker (scripted model)", { timeout: 600_000, skip: process.platform === "win32" ? "the Windows button runs it (suite feedback-dry)" : false }, () => {
  const out = mkdtempSync(join(tmpdir(), "feedback-dry-"));
  try {
    const r = spawnSync(process.execPath, [join(HERE, "feedback-ai-live.mjs")], { cwd: join(HERE, ".."), env: { ...process.env, FEEDBACKAI_DRY: "1", FEEDBACKAI_QUIET: "1", FEEDBACKAI_OUT: out, FEEDBACKAI_ONLY: "" }, encoding: "utf8", timeout: 580_000 });
    assert.equal(r.status, 0, r.stderr.slice(0, 2000));
    const res = JSON.parse(readFileSync(join(out, "results-" + (process.platform === "darwin" ? "mac-dry" : "linux-dry") + ".json"), "utf8"));
    assert.deepEqual(res.results.filter((x) => x.error).map((x) => x.id + ": " + x.error.split("\n")[0]), []);
    const failing = [], met = new Set();
    let n = 0;
    for (const s of res.results) for (const c of s.checks) {
      n++;
      const k = known.find((x) => (s.id + "|" + c.name).startsWith(x));
      if (!c.pass && !k) failing.push(s.id + "|" + c.name + " — " + c.detail.slice(0, 200));
      if (!c.pass && k) met.add(k);
    }
    assert.ok(n >= 170, "only " + n + " checks ran");
    assert.deepEqual(failing, [], "new failures");
    assert.deepEqual(known.filter((k) => !met.has(k)), [], "a finding now passes: take it off KNOWN and the docs' list");
  } finally { rmSync(out, { recursive: true, force: true }); }
});

test("FO1222 the paid run's hard stop: with no room left in its budget, not one model call is made", { skip: process.platform === "win32" ? "checked on Linux" : false }, () => {
  const out = mkdtempSync(join(tmpdir(), "feedback-stop-"));
  try {
    const r = spawnSync(process.execPath, [join(HERE, "feedback-ai-live.mjs")], { cwd: join(HERE, ".."), env: { ...process.env, FEEDBACKAI_DRY: "", XAI_API_KEY: "not-a-key", FEEDBACKAI_MAX_USD: "0.01", FEEDBACKAI_ONLY: "fb-manual,role-plan", FEEDBACKAI_OUT: out }, encoding: "utf8", timeout: 120_000 });
    assert.match(r.stdout, /STOPPED AT THE BUDGET/); assert.match(r.stdout, /role-plan: skipped, budget reached/); assert.match(r.stdout, /model calls: 0 .*cost \$0\.0000/);
  } finally { rmSync(out, { recursive: true, force: true }); }
});
