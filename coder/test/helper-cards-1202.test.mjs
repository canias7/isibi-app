// A HELPER'S CARD AFTER THE CHAT'S TURN ENDED (2026-12-01). Before, a background helper or workflow agent that needed permission
// once Coder's turn was over (for example a workflow agent restarted from View transcript) had its call refused "unseen".
// Claude Code's sub-agents docs: "When a background subagent reaches a tool call that needs permission, Claude Code surfaces the
// prompt in your main session and names the subagent that is asking. Approve to let the subagent continue"; its workflows docs:
// "A run pauses on its own only for agent permission prompts". Now the card reaches the chat (the background list's look, kept
// with the chat for a reload) and waits; answering it continues the helper. "unseen" stays only where nobody can answer
// (Claude Code's changelog: "it may now ask, or be refused where nobody can answer"): a job started from GitHub.
// Stand-ins only: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const S = await import("../container/server.mjs");
const R = await import("../src/coder-routes.mjs");
const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");

const CARD = { type: "permission", pid: "p7late01", tool: "bash", desc: "Run the tests", lines: ["npm test"], agent: "wf-1 · checker", why: "Its agent “wf-1 · checker”: asks", rules: ["Bash(npm test)"] };

test("HC1 a card after the turn ended goes on the chat's late list, with the card as it was shown, and leaves when it stops waiting", () => {
  const t = { events: [{ type: "text", text: "x" }, CARD], answers: new Map() };
  S.lateCardAdd("shop-hc1", CARD.pid, t, 1000);
  S.lateCardAdd("shop-hc1", CARD.pid, t, 2000);
  const list = S.lateCardsOf("shop-hc1");
  assert.equal(list.length, 1, "once");
  assert.equal(list[0].late, true);
  assert.equal(list[0].agent, CARD.agent, "names the helper asking");
  assert.equal(list[0].at, 1000);
  assert.equal(S.lateCardOf("shop-hc1", CARD.pid).t, t);
  S.lateCardDrop("shop-hc1", CARD.pid);
  assert.deepEqual(S.lateCardsOf("shop-hc1"), []);
});

test("HC2 the machine's ask: late cards wait (no park, no 'unseen'); 'unseen' only for a job started from GitHub", () => {
  assert.match(server, /if \(t\.over\) \{\n\s+if \(body\.github === true\) return \{ choice: "unseen" \};\n\s+lateCardAdd\(project, String\(pid\), t\);\n\s+\}/);
  assert.match(server, /if \(park && !t\.over && Date\.now\(\) >= park\) return \{ choice: "park" \};/);
  assert.match(server, /\} finally \{ lateCardDrop\(project, String\(pid\)\);/);
  assert.doesNotMatch(server, /if \(t\.over\) return \{ choice: "unseen" \};/);
  assert.match(server, /late: lateCardsOf\(project\)/, "the background look carries them");
});

test("HC3 the machine's /answer takes an answer for a late card though its turn is over, and hands it to the waiting step", async () => {
  const http = await import("node:http");
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dirs = await Promise.all(["root", "mem", "git", "bgr"].map((n) => mkdtemp(join(tmpdir(), "coder-hc3-" + n + "-"))));
  const [root, mem, git, bgr] = dirs;
  const srv = http.createServer(S.createApp({ root, memRoot: mem, gitRoot: git, bgRoot: bgr, send: async () => ({ message: { role: "assistant", content: "ok" }, usage: { in: 1, out: 1 } }) }));
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const base = "http://127.0.0.1:" + srv.address().port;
  const post = (p, b) => fetch(base + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json());
  try {
    const t = { events: [CARD], answers: new Map(), over: true };
    S.lateCardAdd("shop-hc3", CARD.pid, t);
    const st = await fetch(base + "/bgstate?project=shop-hc3").then((r) => r.json());
    assert.equal(st.late.length, 1);
    assert.equal(st.late[0].pid, CARD.pid);
    assert.equal((await post("/answer", { project: "shop-hc3", pid: "p9nothere", choice: "yes" })).ok, false, "not a waiting card");
    assert.deepEqual(await post("/answer", { project: "shop-hc3", pid: CARD.pid, choice: "yes", comment: "" }), { ok: true, late: true });
    assert.equal(t.answers.get(CARD.pid).choice, "yes", "the helper's step takes it");
  } finally {
    S.lateCardDrop("shop-hc3", CARD.pid);
    await new Promise((ok) => srv.close(ok));
    for (const d of dirs) await rm(d, { recursive: true, force: true });
  }
});

test("HC4 the Worker keeps late cards with the chat (for a reload) and sends an answer to one to the machine though no job runs", () => {
  const out = R.lateCardsOf([CARD, { type: "permission", pid: "bad" }, { type: "permission", pid: "p1plan", tool: "plan" }, { type: "text", pid: "p2x" }, { ...CARD, pid: "p3big", lines: ["x".repeat(R.LATE_CARD_MAX)] }]);
  assert.deepEqual(out.map((c) => c.pid), [CARD.pid]);
  assert.equal(out[0].late, true);
  assert.deepEqual(R.lateCardsOf(null), []);
  assert.match(routes, /const lateCards = lateCardsOf\(st\.late\);/);
  assert.match(routes, /saved = \{ \.\.\.now, background, finished, lateCards[ ,]/);
  assert.match(routes, /if \(meta\.status !== "running" && lateCardsOf\(meta\.lateCards\)\.some\(\(c\) => c\.pid === pid\)\) \{/);
});

test("HC5 the page draws late cards live under the chat (named by helper), answers them, and keeps them answered", () => {
  assert.match(page, /if \(!GLOOPY\) for \(const e of lateCards\(\)\) if \(!S\.events\.some\(\(x\) => x\.type === 'permission' && x\.pid === e\.pid\)\) out\.push\(permFrom\(e, permHTML\(e\)\)\);/);
  assert.match(page, /const live = \(S\.running \|\| !!e\.late \|\| /);
  assert.match(page, /\|\| lateCardOf\(pid\);/);
  assert.match(page, /else if \(card && card\.late\) S\.lateDone = /);
  // lateCards, run: the chat's list and those answered here, once each.
  const m = /  function lateCards\(\) \{[\s\S]*?\n  \}\n/.exec(page);
  const f = new Function("S", m[0] + "; return lateCards;");
  const Sx = { project: { id: "c1", lateCards: [CARD] }, lateDone: { p0old: { project: "c1", card: { ...CARD, pid: "p0old" }, choice: "yes" }, [CARD.pid]: { project: "c1", card: CARD, choice: "no" } } };
  assert.deepEqual(f(Sx)().map((e) => e.pid), ["p0old", CARD.pid]);
});
