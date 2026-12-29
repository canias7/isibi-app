// THE VOICE IS THE MIDDLEMAN (2026-12-20): it passes work to Coder and reports back. It reads no files itself; mute_chat and
// stop_updates are one. Its instructions are short (under INSTRUCTIONS_MAX). No network, no paid call: fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const VT = require("../voice-tools.js");
const L = require("../voice-logic.js");
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

const TOOLS = ["start_chat", "send_to_chat", "switch_chat", "stop_updates", "stop_chat2", "list_chats", "read_chat2", "answer_approval", "approve_plan", "change_settings", "web_search", "x_search"];
const GONE = ["Read2", "Grep2", "Glob2", "git_info", "look2", "list_elements2", "click2", "double_click2", "right_click2", "type2", "key2", "scroll2", "drag2", "open_app2", "show_on_screen2", "do_on_screen", "answer_screen_task", "stop_screen_task", "open_coder", "open_chat", "mute_chat", "rename_chat2", "memory_read", "memory_save", "allow_app", "resume_computer", "continue_screen_task"];

test("VM-1 the voice's tools, exactly: Coder's chats and xAI's searches (rename and memory are Coder's)", () => {
  assert.deepEqual(VT.voiceToolDefs().map((t) => t.name || t.type), TOOLS);
  for (const n of GONE) assert.ok(!TOOLS.includes(n) && !VT.toolNames().includes(n), n + " is not offered");
  for (const t of VT.voiceToolDefs()) {
    if (t.type !== "function") continue;
    assert.equal(t.parameters.type, "object");
    assert.ok(t.description.length > 10, t.name);
    assert.ok(t.name.length > 0, "no empty tool");
  }
  assert.equal(new Set(TOOLS).size, TOOLS.length, "no name twice");
  assert.equal(TOOLS.length, 12);
});

test("VM-3 a name the voice no longer has is refused; nothing reaches the page or the app", async () => {
  const calls = [];
  const rec = (k) => async (...a) => { calls.push([k, ...a]); return { ok: true }; };
  const tools = VT.makeVoiceTools({ page: rec("page"), app: rec("app"), target: () => "c1" });
  for (const n of GONE) assert.match(JSON.parse(await tools.run(n, '{"path":"a","name":"Calculator","chat":"x"}')).error, /^There is no tool named /, n);
  assert.deepEqual(calls, []);
  assert.equal(VT.makeLooks, undefined);
});

test("VM-4 stop_updates: alone it is the overlay's (no more progress lines); with a chat it quiets that chat, as mute_chat did", async () => {
  const app = [];
  const tools = VT.makeVoiceTools({ page: async () => ({ ok: true }), target: () => "c1", match: async (q) => (q === "audit" ? { chat: "c3" } : { none: true }), app: async (n, a) => { app.push([n, a]); return { ok: true, muted: "Audit" }; } });
  assert.deepEqual(JSON.parse(await tools.run("stop_updates", "{}")), { ok: true });
  assert.deepEqual(app, []);
  assert.equal(JSON.parse(await tools.run("stop_updates", '{"chat":"audit"}')).muted, "Audit");
  assert.deepEqual(app, [["mute_chat", { chat: "c3" }]]);
  assert.match(JSON.parse(await tools.run("stop_updates", '{"chat":"nope"}')).error, /No chat matches/);
  // The overlay stops its own progress only without a chat; with one, the call goes to the app.
  assert.equal(L.quietOnly("{}"), true);
  assert.equal(L.quietOnly(""), true);
  assert.equal(L.quietOnly('{"chat":" "}'), true);
  assert.equal(L.quietOnly('{"chat":"audit"}'), false);
  assert.equal(L.quietOnly("{bad"), true);
  assert.match(read("voice-overlay.js"), /const out = m\.name === "stop_updates" && L\.quietOnly\(m\.arguments\) \? \(P\.stop\(\),/);
  assert.ok(VT.TOOL_DEFS.find((t) => t.name === "stop_updates").parameters.properties.chat);
});

test("VM-6 the instructions: short, the middleman, never first; no tool it no longer has", () => {
  assert.equal(L.INSTRUCTIONS_MAX, 4000);
  assert.ok(L.INSTRUCTIONS.length < L.INSTRUCTIONS_MAX, "instructions: " + L.INSTRUCTIONS.length + " characters");
  assert.match(L.INSTRUCTIONS, /a middleman: pass work to Coder and report back\. You never write code or read files yourself\./);
  assert.match(L.INSTRUCTIONS, /Code, files, commands and websites go to Coder\./);
  assert.match(L.INSTRUCTIONS, /Never speak first and never fill a silence\./);
  assert.match(L.INSTRUCTIONS, /Asked to use another app on the computer, say that isn't something you do here\./);
  const said = L.INSTRUCTIONS + " " + VT.voiceToolDefs().map((t) => t.description || "").join(" ");
  for (const n of GONE) assert.doesNotMatch(said, new RegExp("\\b" + n + "\\b"), n);
  assert.doesNotMatch(said, /Claude|Anthropic/);
  // Every function tool named in the instructions is one the voice has.
  const names = new Set(TOOLS);
  for (const m of L.INSTRUCTIONS.matchAll(/\b([a-z]+(?:_[a-z0-9]+)+)\b/g)) assert.ok(names.has(m[1]) || ["done_before_stop", "allow_once", "deny_with_instruction"].includes(m[1]), m[1]);
});

// No greeting at sign-in: nothing is sent or said; the voice talks only after the person does.
test("VM-8 sign-in: no greeting is sent or spoken", () => {
  const main = read("main.js"), ov = read("voice-overlay.js"), pre = read("voice-preload.js");
  assert.match(main, /function accountIn\(\) \{\n  voiceEnd\(\);\n  runHidden = false;\n  coderOpen\(\);\n\}/);
  assert.doesNotMatch(main, /greet:|SI\.greeting|"voice:tts"/);
  assert.doesNotMatch(ov, /\bgreet\(|v\.greet|app\.tts/);
  assert.doesNotMatch(pre, /\btts:/);
});
