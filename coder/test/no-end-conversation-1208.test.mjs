// NO end_conversation (the owner, 2026-12-08: "I dont want it"). Removed on purpose, a deliberate difference from Claude Code's
// EndConversation: Grok isn't trained for it, and a misfire would lock the owner's chat. Old chats saved as ended open normally.
// A scripted model: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runCoder } from "../container/coder-agent.mjs";
import { TOOL_ROWS, cleanToolChoices } from "../container/coder-toolchoices.mjs";
import { saveLocalTurn } from "../src/coder-local.mjs";

const call = (name, args, id = "c1") => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const scripted = (replies) => { const seen = []; let i = 0; return { seen, send: async (req) => { seen.push(JSON.parse(JSON.stringify(req))); return replies[Math.min(i++, replies.length - 1)]; } }; };
const store = () => { const m = new Map(); return { get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, v); } }; };

test("NE1 the tool is not offered, nor on the Tools page; a call to it is refused as unknown and the job goes on", async () => {
  const s = scripted([say("", [call("end_conversation", { reason: "owner_request" })]), say("still here")]);
  const ev = [];
  const r = await runCoder({ send: s.send, exec: async () => ({ code: 0, output: "" }), emit: (e) => ev.push(e) }, { text: "end it" });
  for (const req of s.seen) assert.ok(!JSON.stringify(req.tools || []).includes("end_conversation"));
  assert.notEqual(r.ended, true);
  assert.ok(!ev.some((e) => e.type === "ended"));
  assert.equal(s.seen.length, 2, "Coder was asked again after the refused call");
  assert.ok(!TOOL_ROWS.some((x) => x.id === "endconversation"));
  assert.deepEqual(cleanToolChoices({ endconversation: "deny" }), { v: 2 }, "no row for it (the saved choices are v 2 since 2026-12-15)");
});

test("NE2 an old chat saved as ended is not locked: the mark is dropped on the next save, and the page and Worker never refuse for it", async () => {
  const meta = { id: "local-old", title: "t", turn: 3, where: "local", convoEnded: true };
  const next = await saveLocalTurn(store(), "u", meta, { events: [{ type: "user", text: "hi again" }], messages: [] });
  assert.equal("convoEnded" in next, false);
  const part = await saveLocalTurn(store(), "u", meta, { partial: true, events: [{ type: "ended", reason: "abuse" }] });
  assert.equal(part.convoEnded, undefined);
  const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  for (const k of ["ENDED_LOCK_TEXT", "endedRefuses", "localEnded", "is-ended", "Coder ended this conversation"]) assert.ok(!page.includes(k), k);
  assert.ok(!/convoEnded === true/.test(routes) && !routes.includes("Coder ended this conversation"));
});
