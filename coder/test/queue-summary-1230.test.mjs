// A MESSAGE SENT WHILE CODER OR A MATE WORKS, READ JUST AS THE CHAT IS SUMMARIZED (2026-12-30): the next request holds the person's own words,
// not only what a summary made of them. The real loop with a stand-in model; no network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
const A = await import("../container/coder-agent.mjs"), K = await import("../container/coder-compact.mjs");

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) } });
const text = (m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content)), tokens = (req) => Math.ceil(JSON.stringify({ m: req.messages, t: req.tools }).length / 4);

/** One job: its first step reads a big file, and `lines` were written meanwhile. */
async function job(lines, vars, { before = [] } = {}) {
  const sent = [], sums = [], sizes = []; let given = false;
  const r = await A.runCoder({
    send: async (req) => {
      if (K.isCompactRequest(req) || String(req.messages[0].content) === K.SUMMARY_SYSTEM || /summar/i.test(String(req.messages[0].content).slice(0, 200))) { sums.push(req); return { ...say(K.isCompactRequest(req) ? "<summary>\nTHE SUMMARY\n</summary>" : "THE SUMMARY"), usage: { in: 1, out: 1 } }; }
      if (!(req.tools || []).length) return { ...say("{}"), usage: { in: 1, out: 1 } };
      sent.push(JSON.parse(JSON.stringify(req.messages))); sizes.push(tokens(req)); return { ...(sent.length === 1 ? say("", [call("read", { path: "big.txt" }, "r1")]) : say("All done.")), usage: { in: tokens(req), out: 40 } };
    },
    exec: async (x) => { if (/coder-tools\.mjs/.test(String(x.command))) return { code: 0, output: "     1\t" + "z".repeat(60_000) }; return { code: 0, output: "ok\n" }; },
    emit: () => {}, sleep: async () => {}, here: () => "/work/shop", root: "/work/shop", home: "/home/dev", chatId: "shop-qs", where: (p) => (p.startsWith("/") ? p : "/work/shop/" + p), ask: async () => ({ choice: "yes" }),
    queued: () => { if (given || !sent.length) return []; given = true; return lines.map((t, i) => ({ qid: "qsum0000" + i, text: t })); }, queuedWaiting: () => !given && sent.length > 0,
  }, { text: "read the big file", mode: "acceptEdits", messages: before, compactVars: vars });
  return { r, sent, sums, first: sizes[0] };
}

test("QM-S1 Coder: read in the same moment as the chat is summarized: the next request has each of the person's messages whole, once, in order, after the summary", async () => {
  const base = await job([], {}); assert.equal(base.sums.length, 0);
  const pct = { CODER_AUTOCOMPACT_PCT_OVERRIDE: String((base.first + 8_000) / 4_800) };
  const c = await job(["stop, use the other file", "and keep the old one"], pct);
  assert.equal(c.sums.length, 1, "summarized once"); assert.equal(c.sent.length, 2);
  const next = c.sent[1].map(text), at = next.findIndex((t) => /THE SUMMARY/.test(t)), one = next.findIndex((t) => t.startsWith(A.QUEUED_HEAD + "stop, use the other file")), two = next.findIndex((t) => t.startsWith(A.QUEUED_HEAD + "and keep the old one"));
  assert.ok(at >= 0 && one > at && two > one, JSON.stringify(next.map((t) => t.slice(0, 80))));
  assert.equal(next.filter((t) => t.startsWith(A.QUEUED_HEAD)).length, 2);
  // (One it has already answered is part of the summary, as everything before.)
  const old = await job([], pct, { before: [{ role: "user", content: "first" }, { role: "user", content: A.queuedNote("an old one") }, { role: "assistant", content: "Done." }] });
  assert.ok(old.sums.length >= 1); assert.equal(old.sent.at(-1).map(text).some((t) => t.startsWith(A.QUEUED_HEAD)), false);
});
