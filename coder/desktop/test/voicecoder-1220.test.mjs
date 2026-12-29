// CODER'S OWN TOOLS, NOT THE VOICE'S (owner, 2026-12-20: "Coder has it, so we just use Coder's one"): the voice's rename_chat2,
// memory_read and memory_save went. To rename the chat or to remember or recall something, the voice asks Coder in the chat it
// is talking in. The voice keeps xAI's web_search and x_search for quick facts, with the rules of Coder's own web_search.
// No network, no paid call: fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const VT = require("../voice-tools.js");
const L = require("../voice-logic.js");
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const GONE = ["rename_chat2", "memory_read", "memory_save"];

test("VCO-1 the three are gone: not offered (12 tools left)", () => {
  const names = VT.voiceToolDefs().map((t) => t.name || t.type);
  for (const n of GONE) assert.ok(!names.includes(n), n + " is not offered");
  assert.equal(names.length, 12);
  for (const n of GONE) assert.ok(!VT.toolNames().includes(n));
  for (const set of [VT.PAGE_TOOLS, VT.TARGET_TOOLS, VT.APP_TOOLS]) for (const n of GONE) assert.ok(!set.has(n), n);
  assert.equal(VT.makeMemoryTools, undefined);
  assert.equal(VT.MEMORY_TOOLS, undefined);
});

test("VCO-2 a call to one of them is refused and reaches nothing (not the page, the app or memory)", async () => {
  const calls = [];
  const rec = (k) => async (...a) => { calls.push([k, ...a]); return { ok: true }; };
  const tools = VT.makeVoiceTools({ page: rec("page"), app: rec("app"), memory: { memory_read: () => calls.push("mem"), memory_save: () => calls.push("mem") }, target: () => "c1" });
  for (const n of GONE) assert.match(JSON.parse(await tools.run(n, '{"title":"Blue","text":"likes blue"}')).error, /^There is no tool named /, n);
  assert.deepEqual(calls, []);
});

test("VCO-3 a rename or a memory goes to Coder as a message in the chat being talked in", async () => {
  const got = [];
  const tools = VT.makeVoiceTools({ page: async (op, a) => { got.push([op, a]); return { ok: true }; }, target: () => "c1" });
  await tools.run("send_to_chat", JSON.stringify({ text: "Rename this chat to Game night." }));
  await tools.run("send_to_chat", JSON.stringify({ text: "Remember that my favorite color is blue." }));
  assert.deepEqual(got, [["send", { text: "Rename this chat to Game night.", chat: "c1" }], ["send", { text: "Remember that my favorite color is blue.", chat: "c1" }]]);
  // Coder has its own rename_chat (the new title reaches "Talking in" through the page's chat event, live-fixes-1220 LF10).
  assert.match(readFileSync(new URL("../../container/coder-agent.mjs", import.meta.url), "utf8"), /name: "rename_chat",/);
  assert.doesNotMatch(read("main.js"), /makeMemoryTools|op === "rename"/);
});

test("VCO-4 the instructions: one line sends renames and memory to Coder; still under the cap", () => {
  assert.match(L.INSTRUCTIONS, /To remember, recall or rename, ask Coder here; you have no memory of your own\./);
  // (live 2026-12-20: "remember my dog is Rocky" got "got it, I'll keep that in mind" and nothing was saved: the tools say so too.)
  const VT2 = require("../voice-tools.js"); for (const n of ["start_chat", "send_to_chat"]) assert.match(VT2.voiceToolDefs().find((t) => t.name === n).description, /When the person asks to remember something, or what was remembered, send it here in their words \("Remember: \.\.\.", "What did I tell you about \.\.\.\?"\): Coder keeps the notes; you have none\. To rename the chat, send "Rename this chat to \.\.\." \(a rename is never about notes or files\)\./);
  assert.ok(L.INSTRUCTIONS.length <= L.INSTRUCTIONS_MAX, L.INSTRUCTIONS.length + " characters");
  for (const n of GONE) assert.ok(!L.INSTRUCTIONS.includes(n), n);
});

test("VCO-5 web_search and x_search stay, with the rules of Coder's own web search, spoken: today's date, the source in words, no links", () => {
  assert.deepEqual(VT.XAI_TOOLS, [{ type: "web_search" }, { type: "x_search" }]);
  assert.match(L.INSTRUCTIONS, /For quick facts use web_search or x_search: go by today's date, say only what they found, and name the source in words \("according to the National Weather Service"\), never a link\./);
  // Coder's own: the date for recent information, and the sources given (coder-websearch.mjs).
  const ws = readFileSync(new URL("../../container/coder-websearch.mjs", import.meta.url), "utf8");
  assert.match(ws, /use this when searching for recent information/);
  assert.match(ws, /Sources:/);
  // The date comes with every connection's instructions, on this computer's clock.
  assert.equal(L.todayText(new Date(2026, 11, 20, 9)), "Today's date is December 20, 2026.");
  assert.match(L.instructionsFor({ now: new Date(2026, 11, 20, 9) }), /You are talking in: New chat[^\n]* Today's date is December 20, 2026\./);
  assert.match(L.sessionUpdate({}).session.instructions, /Today's date is [A-Z][a-z]+ \d{1,2}, \d{4}\./);
  assert.match(L.switchUpdate({}).session.instructions, /Today's date is /);
});
