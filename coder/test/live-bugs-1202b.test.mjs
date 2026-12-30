// FIXES FROM THE LIVE TEST OF 2026-12-02 (b) on gofarther.dev. Stand-ins only: no paid call is made.
// A. Restart on a workflow agent after the chat's turn ended: the new attempt's card was read as the owner's No and the
//    workflow ended "stopped: the owner said no"; its panel row stayed "running"; its Stop errored.
// B. A change to a public page said "as a private page" and offered "Always for Artifact".
// C. Stopped helpers announced as "failed"; the finished link and the panel counted a helper twice.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { artifactNow } from "../src/coder-artifacts.mjs";
const R = await import("../container/coder-resources.mjs");
const A = await import("../container/coder-agent.mjs");
const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
const agent = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");

test("LB12b-1 a card no one can see (the chat's turn ended) is answered 'unseen', not null (the owner's No)", () => {
  // (Since helper-cards-1202: "unseen" only where nobody can answer, a job started from GitHub; others wait as late cards.)
  assert.match(server, /if \(body\.github === true\) return \{ choice: "unseen" \};/);
  assert.doesNotMatch(server, /if \(t\.over\) return null;/);
});
test("LB12b-2 'unseen' refuses that one call with its own words and lets the helper go on", () => {
  assert.match(agent, /if \(a && a\.choice === "unseen"\) \{ emit\(\{ type: "permanswer", pid, choice: "none" \}\); return \{ choice: "no", comment: UNSEEN_DENIED, unseen: true \}; \}/);
  assert.match(A.UNSEEN_DENIED, /could not be asked/);
  // A No with words is "said": the call is refused, the run goes on (not noEnd's "stopped: the owner said no").
  // (The function itself, run. Since 2026-12-22 a background helper's No without words is "said" too, and only a background
  // helper's: in the chat, or a helper the chat waits for, it still ends the turn.)
  const src = /\n  const answerOutcome = (\(a\) => \(.*\));\n/.exec(agent);
  assert.ok(src, "answerOutcome is one line");
  assert.match(agent, /\n  const helperNo = !!subagent && typeof subagent === "object" && subagent\.background === true;\n/);
  const outcome = (a, helperNo) => new Function("now", "started", "maxMs", "helperNo", "return " + src[1])(() => 1000, 0, 5000, helperNo)(a);
  for (const helperNo of [false, true]) {
    assert.equal(outcome({ choice: "no", comment: A.UNSEEN_DENIED, unseen: true }, helperNo), "said", "unseen: that call only");
    assert.equal(outcome({ choice: "no", comment: "use the other file" }, helperNo), "said", "a No with words");
    assert.equal(outcome({ choice: "stop" }, helperNo), "stop");
    assert.equal(outcome({ choice: "none" }, helperNo), "no");
    assert.equal(outcome({ choice: "yes" }, helperNo), "go");
  }
  assert.equal(outcome({ choice: "no" }, false), "no", "a No without words in the chat ends the turn");
  assert.equal(outcome({ choice: "no" }, true), "said", "a background helper goes on");
  // (And a.bySetting since 2026-12-15: a card answered No by a Permissions row set to Never while it waited, inlinecard-1215.)
  assert.match(agent, /const saidReply = \(a\) => \(a && \(a\.denied \|\| a\.hookDenied \|\| a\.unseen \|\| a\.bySetting \|\| a\.again\) \? a\.comment/); // (a.again: the same call straight after its No, 2026-12-30)
  assert.match(agent, /a && a\.unseen \? "Not run: the chat's turn had ended, so you could not be asked\."/);
});
test("LB12b-3 the panel drops an ended workflow's row; a Stop on one that ended clears it instead of erroring", () => {
  assert.match(page, /    const wfStillLive = \(w\) => S\.running \|\| bgList\(\)\.some\(\(b\) => b && b\.helper === 'workflow' && !b\.ended && b\.agentId === w\.wfRun\);/);
  assert.match(page, /!\(S\.wfGone && S\.wfGone\[\(S\.project && S\.project\.id\) \+ ' ' \+ w\.wfRun\]\) && wfStillLive\(w\)/);
  assert.match(page, /\/that workflow is not running\/\.test\(String\(r\.data\.error \|\| r\.data\.why \|\| ''\)\)\) \{ wfOver\(id, run\); draw\(\); return true; \}/);
});
test("LB12b-4 one helper, one row: link and panel count the same list", () => {
  assert.match(page, /const list = bgOnce\(\[\.\.\.live, \.\.\.fin\]\);/);
  const m = /const bgOnce = (\(rows\) => \{.*?\});\n/.exec(page);
  assert.ok(m);
  const bgIsHelper = (b) => b.helper === "agent" || b.helper === "workflow";
  const bgOnce = new Function("bgIsHelper", "return " + m[1])(bgIsHelper);
  const rows = bgOnce([{ id: "h1", helper: "agent", agentId: "agent-1", ended: "stopped" }, { id: "f1", helper: "agent", agentId: "agent-1", ended: "stopped" }, { id: "j1" }, { id: "j2" }]);
  assert.deepEqual(rows.map((r) => r.id), ["h1", "j1", "j2"]);
});
test("LB12b-5 a stopped helper's later notification says 'was stopped', as the turn's own does", () => {
  // (Both through bgDoneLine since live fix 1215, which names the helper, not its id.)
  assert.match(agent, /bgDoneLine\(n\.kind, n\.name, \/<status>killed<\\\/status>\/\.test\(String\(n\.text \|\| ""\)\) \? "killed" : n\.ok \? "ok" : "failed"\)/);
  assert.match(agent, /bgDoneLine\(n\.kind, n\.name, n\.status === "killed" \? "killed"/);
  assert.match(agent, /\(how === "killed" \? " was stopped\." : how === "ok" \? " finished\." : " failed\."\)/);
});

// B, run for real through the artifact tool.
const KEY = "k".repeat(40);
const ENV = { CODER_TOKEN_KEY: KEY, CODER_USERS: "ana@test.dev", APP_ORIGIN: "https://gofarther.dev" };
const PAGE = "<!doctype html><html><head><title>Plan</title></head><body>one</body></html>";
function fakeBucket() {
  const m = new Map();
  return {
    async get(k) { if (!m.has(k)) return null; const v = m.get(k); return { text: async () => (typeof v === "string" ? v : new TextDecoder().decode(v)), arrayBuffer: async () => (typeof v === "string" ? new TextEncoder().encode(v) : v).buffer }; },
    async put(k, v) { m.set(k, typeof v === "string" ? v : v instanceof Uint8Array ? v : String(v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}
function harness() {
  const out = [], cards = [], bucket = fakeBucket(), files = { "a.html": PAGE };
  const envApi = (b) => artifactNow(ENV, bucket, "u1", { kind: "coder" }, b, { chat: "c1" });
  const h = {
    emit: (e) => out.push(e), reply: () => {}, deps: { envApi }, github: false, scrub: (x) => x, plain: (x) => x,
    readFile: async (_d, p) => (files[p] !== undefined ? { name: p, data: Buffer.from(files[p]).toString("base64") } : { error: "no such file" }),
    ownRules: {}, wholeRule: () => false, canAsk: () => true,
    askOwner: async (cd) => { cards.push(cd); return { choice: "yes" }; }, noOneHooks: async () => null, answerOutcome: () => "go", saidReply: () => "", REJECTED: "no", askedWhy: (t) => "asked " + t,
    approved: new Set(), seen: new Map(), readsOk: new Set(), netMode: () => "trusted", writeFile: async () => ({}),
  };
  let n = 0;
  const call = async (args) => { const before = out.length; const e = await R.resourceToolCall({ id: "t" + ++n, name: "artifact", args }, h); return out.slice(before).find((x) => x.type === "result") || e; };
  return { call, cards };
}
test("LB12b-6 a change to a public page says it is public and offers no 'don't ask again'", async () => {
  const t = harness();
  const first = await t.call({ file_path: "a.html", public: true });
  const id = (/url (p[a-z0-9]{10})/.exec(first.output) || [])[1];
  assert.ok(id, first.output);
  assert.equal(t.cards[0].rules, undefined, "publishing it public: no Always");
  await t.call({ file_path: "a.html", url: id });
  const c = t.cards.at(-1);
  assert.doesNotMatch(c.what, /as a private page/);
  assert.match(c.what, /public link/);
  assert.equal(c.rules, undefined, "no Always for Artifact on a public page");
  // A private page with capabilities: the card always asks, so no "Always for Artifact" either (2026-12-01).
  const p = harness();
  await p.call({ file_path: "a.html", capabilities: { downloads: {} } });
  assert.equal(p.cards[0].rules, undefined);
  assert.match(p.cards[0].what, /as a private page/);
});
