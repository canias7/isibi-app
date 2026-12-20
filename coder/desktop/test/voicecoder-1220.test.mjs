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

test("VCO-1 the three are gone: not offered, with the screen on or off (16 tools left with the screen's one answer tool)", () => {
  for (const why of ["", VT.SCREEN_NONE]) {
    const names = VT.voiceToolDefs(why).map((t) => t.name || t.type);
    for (const n of GONE) assert.ok(!names.includes(n), n + " is not offered");
  }
  assert.equal(VT.voiceToolNames().length, 16);
  for (const n of GONE) assert.ok(!VT.toolNames().includes(n));
  for (const set of [VT.PAGE_TOOLS, VT.TARGET_TOOLS, VT.APP_TOOLS, VT.NEEDS_CODER]) for (const n of GONE) assert.ok(!set.has(n), n);
  assert.equal(VT.makeMemoryTools, undefined);
  assert.equal(VT.MEMORY_TOOLS, undefined);
});

test("VCO-2 a call to one of them is refused and reaches nothing (not the page, the app or memory)", async () => {
  const calls = [];
  const rec = (k) => async (...a) => { calls.push([k, ...a]); return { ok: true }; };
  const tools = VT.makeVoiceTools({ page: rec("page"), app: rec("app"), computer: rec("computer"), screen: rec("screen"), memory: { memory_read: () => calls.push("mem"), memory_save: () => calls.push("mem") }, target: () => "c1" });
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
  const VT2 = require("../voice-tools.js"); for (const n of ["start_chat", "send_to_chat"]) assert.match(VT2.voiceToolDefs("").find((t) => t.name === n).description, /When the person asks to remember something, or what was remembered, send it here in their words \("Remember: \.\.\.", "What did I tell you about \.\.\.\?"\): Coder keeps the notes; you have none\. To rename the chat, send "Rename this chat to \.\.\." \(a rename is never about notes or files\)\./);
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

// ONE ANSWER FOR THE SCREEN (owner, 2026-12-20, "Ok yes pls"): allow_app, continue_screen_task and resume_computer became
// answer_screen_task, so allowing an app is one call. The paths themselves: screen-agent-1219.test.mjs SH2, SH2b, SH6, SH7.
test("VCO-6 the screen's tools are do_on_screen, answer_screen_task and stop_screen_task; the old answer names are refused", async () => {
  const SA = require("../screen-agent.js");
  assert.deepEqual(SA.SCREEN_TOOL_NAMES, ["do_on_screen", "answer_screen_task", "stop_screen_task"]);
  const d = SA.SCREEN_TOOL_DEFS.find((t) => t.name === "answer_screen_task");
  assert.deepEqual(d.parameters.properties.allow.enum, ["once", "always", "deny"]);
  assert.deepEqual(d.parameters.required, []);
  assert.match(d.description, /Go Farther wants to use Excel\. Allow\?/);
  const calls = [];
  const tools = VT.makeVoiceTools({ page: async () => ({ ok: true }), screen: async (n) => { calls.push(n); return "{}"; }, target: () => "c1" });
  for (const n of ["allow_app", "resume_computer", "continue_screen_task"]) assert.match(JSON.parse(await tools.run(n, '{"app":"Excel","answer":"once"}')).error, /^There is no tool named /, n);
  assert.deepEqual(calls, []);
  assert.match(L.INSTRUCTIONS, /Ask the person the screen Model's questions; reply with answer_screen_task\./);
  assert.ok(!/allow_app|resume_computer|continue_screen_task/.test(L.INSTRUCTIONS));
  for (const need of ["allow", "answer", "resume"]) assert.match(L.retell({ kind: "screen", screen: "needs", need, text: "?" }), /answer_screen_task/);
});

test("VCO-7 nothing waiting but computer control held (the mouse, a stop): the person's go on through answer_screen_task ends it, as resume_computer did", async () => {
  const SA = require("../screen-agent.js");
  const TT = require("../computer-tools.js");
  let paused = { at: 100 }, resumed = 0;
  const comp = { paused: () => paused, stopped: () => false, halted: () => 0, resume: () => { paused = null; resumed++; return true; }, endTurn: () => {}, letGo: () => true };
  const voice = TT.makeVoiceComputer(comp, { now: () => 1000 });
  const a = SA.makeScreenAgent({ comp, voice, callModel: async () => ({ output: [] }), settings: () => ({}), report: () => {}, now: () => 1000 });
  assert.equal(JSON.parse(await a.tool("answer_screen_task", {}, { personSpokeAt: 50 })).ok, false, "words from before the pause");
  assert.equal(resumed, 0);
  assert.equal(JSON.parse(await a.tool("answer_screen_task", {}, { personSpokeAt: 900 })).ok, true);
  assert.equal(resumed, 1);
  assert.match(JSON.parse(await a.tool("answer_screen_task", {}, { personSpokeAt: 950 })).error, /isn't waiting for anything/);
});
