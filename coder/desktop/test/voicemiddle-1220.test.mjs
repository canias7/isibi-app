// THE VOICE IS THE MIDDLEMAN (owner, 2026-12-20): it passes work to Coder and screen work to the screen Model, and reports
// back. It reads no files and does no screen steps itself; open_chat and open_coder became one, and so did mute_chat and
// stop_updates. Its instructions are short (under INSTRUCTIONS_MAX).
// No network, no paid call: fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const VT = require("../voice-tools.js");
const L = require("../voice-logic.js");
const TT = require("../computer-tools.js");
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

const TOOLS = ["start_chat", "send_to_chat", "switch_chat", "stop_updates", "stop_chat2", "list_chats", "read_chat2", "answer_approval", "approve_plan", "open_coder", "change_settings", "do_on_screen", "answer_screen_task", "stop_screen_task", "web_search", "x_search"];
const GONE = ["Read2", "Grep2", "Glob2", "git_info", "look2", "list_elements2", "click2", "double_click2", "right_click2", "type2", "key2", "scroll2", "drag2", "open_app2", "show_on_screen2", "open_chat", "mute_chat", "rename_chat2", "memory_read", "memory_save", "allow_app", "resume_computer", "continue_screen_task"];

test("VM-1 the voice's tools, exactly: Coder's chats, the screen Model and its answers, xAI's searches (16 since 2026-12-20: rename and memory are Coder's; the screen's three answers are one)", () => {
  assert.deepEqual(VT.voiceToolNames(), TOOLS);
  assert.deepEqual(VT.voiceToolDefs("").map((t) => t.name || t.type), TOOLS);
  for (const n of GONE) assert.ok(!VT.voiceToolNames().includes(n), n + " is not offered");
  for (const t of VT.voiceToolDefs("")) {
    if (t.type !== "function") continue;
    assert.equal(t.parameters.type, "object");
    assert.ok(t.description.length > 10, t.name);
    assert.ok(t.name.length > 0, "no empty tool");
  }
  assert.equal(new Set(TOOLS).size, TOOLS.length, "no name twice");
  assert.equal(TOOLS.length, 16);
});

test("VM-2 the screen can't be used: do_on_screen alone, saying why; App access None and a computer it doesn't run on", () => {
  for (const why of [VT.SCREEN_NONE, VT.SCREEN_UNSUPPORTED]) {
    assert.deepEqual(VT.screenOffDefs(why).map((t) => t.name), ["do_on_screen"]);
    const names = VT.voiceToolDefs(why).map((t) => t.name || t.type);
    assert.deepEqual(names, [...TOOLS.slice(0, 11), "do_on_screen", "web_search", "x_search"]);
    assert.ok(VT.voiceToolDefs(why).find((t) => t.name === "do_on_screen").description.includes(why));
  }
  assert.equal(VT.SCREEN_NONE, "App access is set to None. You can change it in Screen control → App access.");
  assert.equal(VT.SCREEN_UNSUPPORTED, "Screen control works on Mac and Windows only.");
});

test("VM-3 a name the voice no longer has is refused; nothing reaches the page, the app, the computer or the screen", async () => {
  const calls = [];
  const rec = (k) => async (...a) => { calls.push([k, ...a]); return { ok: true }; };
  const tools = VT.makeVoiceTools({ page: rec("page"), app: rec("app"), computer: rec("computer"), screen: rec("screen"), target: () => "c1" });
  for (const n of GONE) assert.match(JSON.parse(await tools.run(n, '{"path":"a","name":"Calculator","chat":"x"}')).error, /^There is no tool named /, n);
  assert.deepEqual(calls, []);
  // The voice's computer answers take no step either.
  assert.deepEqual(TT.VOICE_COMPUTER_OPS, ["allow_app", "resume_computer"], "computer control's answers, called by answer_screen_task only");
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

test("VM-5 open_coder: a chat picked with Coder open shows that chat (as open_chat did); otherwise the app opens Coder", async () => {
  let target = "c1", off = false;
  const page = [], app = [];
  const tools = VT.makeVoiceTools({ page: async (op, a) => { page.push([op, a]); return { ok: true }; }, app: async (n) => { app.push(n); return { ok: true, was: "Coder is open again." }; }, target: () => target, coderOff: () => off });
  await tools.run("open_coder", "{}");
  assert.deepEqual(page, [["open", { chat: "c1" }]]); assert.deepEqual(app, []);
  target = "";
  await tools.run("open_coder", "{}");
  assert.deepEqual(app, ["open_coder"], "New chat: Coder's window");
  target = "c1"; off = true;
  assert.equal(JSON.parse(await tools.run("open_coder", "{}")).was, "Coder is open again.");
  assert.deepEqual(app, ["open_coder", "open_coder"], "Coder off: opened again (after the person's yes)");
  assert.equal(page.length, 1);
});

test("VM-6 the instructions: short, the middleman, the screen to do_on_screen, never first; no tool it no longer has", () => {
  assert.equal(L.INSTRUCTIONS_MAX, 4000);
  assert.ok(L.INSTRUCTIONS.length < L.INSTRUCTIONS_MAX, "instructions: " + L.INSTRUCTIONS.length + " characters");
  assert.match(L.INSTRUCTIONS, /a middleman with two jobs: pass work to Coder and report back, and pass screen work to the screen Model \(the screen helper\) and report back\. You never write code, read files or work the screen yourself\./);
  assert.match(L.INSTRUCTIONS, /Code, files, commands and websites go to Coder\./);
  assert.match(L.INSTRUCTIONS, /Anything on the screen or in an app \(open it, click, type, read what it shows\) goes to do_on_screen/);
  assert.match(L.INSTRUCTIONS, /Never speak first and never fill a silence\./);
  assert.match(L.SCREEN_ON, /goes to do_on_screen with the whole task, not send_to_chat/);
  const said = L.INSTRUCTIONS + " " + L.SCREEN_ON + " " + VT.voiceToolDefs("").map((t) => t.description || "").join(" ") + " " + VT.voiceToolDefs(VT.SCREEN_NONE).map((t) => t.description || "").join(" ");
  for (const n of GONE) assert.doesNotMatch(said, new RegExp("\\b" + n + "\\b"), n);
  assert.doesNotMatch(said, /Claude|Anthropic/);
  // Every function tool named in the instructions is one the voice has.
  const names = new Set(VT.voiceToolNames());
  for (const m of L.INSTRUCTIONS.matchAll(/\b([a-z]+(?:_[a-z0-9]+)+)\b/g)) assert.ok(names.has(m[1]) || ["done_before_stop", "allow_once", "deny_with_instruction"].includes(m[1]), m[1]);
});

test("VM-7 the app's wiring: no file reads or app learning from a call; the overlay knows screen control by the screen Model's tools", () => {
  const main = read("main.js");
  assert.doesNotMatch(main, /makeLooks|voiceAppUsed|helperRunning/);
  assert.match(main, /const voiceComputer = \(\) => voiceComp \|\| \(voiceComp = makeVoiceComputer\(comp\(\)\)\);/);
  assert.match(read("voice-overlay.js"), /const screenTools = \(\) => Array\.isArray\(S\.tools\) && S\.tools\.some\(\(t\) => t && \(t\.name === "stop_screen_task" \|\| t === "stop_screen_task"\)\);/);
  assert.doesNotMatch(read("computer-tools.js"), /comp\.act\(/, "the voice's answers take no step");
});

// NO GREETING AT SIGN-IN (owner, 2026-12-20: "i dont want it"): the voice said and showed "Hi Chris, you're in. What are we
// working on today?" after signing in. Now nothing is sent, shown or said; the voice talks only after the person does.
test("VM-8 sign-in: no greeting is sent, shown or spoken", () => {
  const main = read("main.js"), ov = read("voice-overlay.js"), html = read("voice.html"), pre = read("voice-preload.js");
  const SI = require("../voice-signin.js");
  assert.equal(SI.greeting, undefined);
  assert.match(main, /async function accountIn\(\) \{\n  await account\(\)\.loadName\(\)\.catch\(\(\) => ""\);\n  if \(ONE\) voiceEnd\(\); else toVoice\("voice:account", account\(\)\.view\(\)\);[^\n]*\n  runHidden = false; coderState = "open";\n  coderOpen\(\);\n\}/);
  assert.doesNotMatch(main, /greet:|SI\.greeting|"voice:tts"/);
  assert.doesNotMatch(ov, /\bgreet\(|greetHide|v\.greet|app\.tts/);
  assert.doesNotMatch(html, /id="greet"|\.greet\b/);
  assert.doesNotMatch(pre, /\btts:/);
  assert.doesNotMatch(main + ov, /What are we working on today/);
  // The signed-in branch starts the microphone and the waiting reports, and says nothing of its own.
  const i = ov.indexOf("if (v.signedIn && !was && S.open) {"), body = ov.slice(i, ov.indexOf("\n    }\n", i));
  assert.ok(i > 0);
  assert.doesNotMatch(body, /response\.create|force_message|say\(|playClip/);
});
