// TYPING BY PASTE (2026-12-18). On GitHub's real Mac the type step's keystrokes were changed by macOS auto-capitalization
// ("hello" became "Hello"); smart quotes and autocorrect would change code and commands the same way. Other agents paste
// through the clipboard for this (Open Interpreter, Agent S) and read the field back after (browser-use, Microsoft UFO).
// Now: the text is pasted (the person's clipboard saved and put back), keystrokes only when a field takes no paste, a newline
// at the end is a real Return, an optional clear first, and the focused field is read back so the model is told plainly when
// it shows something else. No real mouse here: the helpers are fakes; the real ones run on the Mac and Windows test buttons.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const C = require("../computer.js");
const R = require("../computer-run.js");
const N = require("../computer-native.js");
const TT = require("../computer-tools.js");
const desk = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const root = (f) => readFileSync(new URL("../../../" + f, import.meta.url), "utf8");

function fakeHelper(answer = { method: "paste", field: "x" }) {
  const calls = [];
  const run = async (op, args) => { calls.push([op, args]); return op === "type" ? answer : true; };
  return { calls, native: N.makeNative({ platform: "darwin", run }) };
}

test("CCP-1 the helper pastes the text; a newline at the end is a real Return after it; newlines inside are pasted", async () => {
  const { calls, native } = fakeHelper({ method: "paste", field: "find me" });
  assert.deepEqual(await native.type("find me\n"), { method: "paste", field: "find me" });
  assert.deepEqual(calls, [["type", { text: "find me", clear: false }], ["key", { mods: [], key: "return", repeat: 1 }]]);
  calls.length = 0;
  await native.type("a\r\nb\n\n");
  assert.deepEqual(calls, [["type", { text: "a\nb", clear: false }], ["key", { mods: [], key: "return", repeat: 2 }]]);
  calls.length = 0;
  assert.deepEqual(await native.type("\n"), { method: "none", field: null }, "only Return: nothing to paste");
  assert.deepEqual(calls, [["key", { mods: [], key: "return", repeat: 1 }]]);
});

test("CCP-2 clear goes to the helper; a field that can't be read is null", async () => {
  const { calls, native } = fakeHelper({ method: "paste" });
  assert.deepEqual(await native.type("new", { clear: true }), { method: "paste", field: null });
  assert.deepEqual(calls[0], ["type", { text: "new", clear: true }]);
});

test("CCP-3 the read-back: nothing extra when the field holds the text or can't be read; the field's text when it doesn't", () => {
  assert.equal(C.typedCheck("hello", { method: "paste", field: "say hello there" }), "");
  assert.equal(C.typedCheck("hello", { method: "paste", field: null }), "");
  assert.equal(C.typedCheck("hello", null), "");
  assert.equal(C.typedCheck("a\nb\n", { method: "paste", field: "a\r\nb" }), "", "line endings and a trailing Return don't count");
  assert.equal(C.typedCheck("hello", { method: "paste", field: "Hello" }), " The text isn't in the field as typed: the field now shows: \"Hello\".");
  const long = C.typedCheck("zzz", { method: "paste", field: "y".repeat(1000) });
  assert.ok(long.length < C.FIELD_SHOWN_MAX + 120 && long.includes("…"), "a long field is cut");
  assert.match(C.typedCheck("x", { method: "keys", field: "x" }), /took no paste, so it was typed key by key/);
});

function rig(typeAnswer) {
  const did = [];
  const native = {
    frontApp: async () => ({ name: "Notes" }), appAt: async () => ({ name: "Notes" }), windows: async () => [],
    type: async (t, o) => { did.push(["type", t, o]); return typeAnswer; },
    key: async () => {}, click: async () => {}, scroll: async () => {}, drag: async () => {}, openApp: async () => {}, elements: async () => ({ elements: [] }),
  };
  const capture = async () => ({ type: "jpeg", data: "AAAA", width: 1372, height: 887, bounds: { x: 0, y: 0, width: 1728, height: 1117 } });
  const comp = R.makeComputer({ settings: () => ({ mode: "full", apps: [] }), native, capture, sleep: async () => {}, settleMs: 0, riskyMs: 0 });
  return { comp, did };
}

test("CCP-4 the type step tells the model plainly what the field shows when it isn't the text", async () => {
  const a = rig({ method: "paste", field: "Hello from Coder" });
  const r = await a.comp.act("c", "type", { text: "hello from Coder" });
  assert.equal(r.ok, true);
  assert.match(r.text, /Done: type in Notes\. The text isn't in the field as typed: the field now shows: "Hello from Coder"\./);
  assert.deepEqual(a.did[0], ["type", "hello from Coder", { clear: false }]);
  const b = rig({ method: "paste", field: "hello from Coder" });
  const ok = await b.comp.act("c", "type", { text: "hello from Coder" });
  assert.doesNotMatch(ok.text, /field now shows/);
  const u = rig({ method: "paste", field: null });
  assert.doesNotMatch((await u.comp.act("c", "type", { text: "x" })).text, /field|key by key/, "unreadable: nothing extra");
});

test("CCP-5 clear: true (or \"true\") is passed on; clear alone may empty a field; no text and no clear is refused", async () => {
  const a = rig({ method: "none", field: "" });
  assert.equal((await a.comp.act("c", "type", { text: "abc", clear: true })).ok, true);
  assert.deepEqual(a.did.at(-1), ["type", "abc", { clear: true }]);
  await a.comp.act("c", "type", { text: "abc", clear: "true" });
  assert.deepEqual(a.did.at(-1), ["type", "abc", { clear: true }]);
  assert.equal((await a.comp.act("c", "type", { text: "", clear: true })).ok, true);
  assert.match((await a.comp.act("c", "type", { text: "" })).error, /Give the text/);
});

test("CCP-6 the Mac helper pastes: saves every type of every clipboard item, cmd+v, puts it back, keys only as the fallback, AXValue read back", () => {
  const j = desk("computer-mac.jxa");
  const type = j.slice(j.indexOf("function type(o)"), j.indexOf("function openApp"));
  assert.match(j, /function clipSave\(pb\)[\s\S]*pasteboardItems[\s\S]*dataForType/);
  assert.match(j, /function clipRestore\(pb, saved\)[\s\S]*NSPasteboardItem[\s\S]*writeObjects/);
  assert.match(type, /se\.keystroke\("v", \{ using: \["command down"\] \}\)/);
  assert.match(type, /pb\.changeCount === ours\) clipRestore/, "not put back over something copied meanwhile");
  assert.match(type, /try \{\n    if \(method === "paste"\) \{\n      se\.keystroke\("v"[\s\S]*\} finally \{[\s\S]*clipRestore/, "put back even when cmd+v fails (seen on GitHub's Mac when System Events was refused)");
  assert.match(type, /org\.nspasteboard\.TransientType/, "clipboard managers skip the text");
  assert.match(type, /method = "keys"[\s\S]*typeKeys\(se, t\)/);
  assert.doesNotMatch(type, /\\x20-\\x7e/, "no more 'plain text is typed'");
  assert.match(j, /AXFocusedUIElement[\s\S]*AXSecureTextField[\s\S]*el\.value\(\)/, "AXValue, never a password field");
  // (clear: select all, a short wait (2026-12-18: an Edit-menu cmd+a could come after the Backspace), then Backspace, before the paste.)
  assert.match(type, /if \(o\.clear\) \{ se\.keystroke\("a", \{ using: \["command down"\] \}\); pause\(0\.\d+\); se\.keyCode\(51\)/);
  assert.ok(type.indexOf("if (o.clear)") < type.indexOf("saved = clipSave(pb)"), "cleared before the clipboard is touched");
});

test("CCP-7 the Windows helper pastes: saves the clipboard's formats, ctrl+v, puts it back, keys only as the fallback, UI Automation read back", () => {
  const p = desk("computer-win.ps1");
  assert.match(p, /'type' \{ return TypeText \$q \}/);
  assert.match(p, /function ClipSave\(\)[\s\S]*GetFormats\(\$false\)[\s\S]*SetData/);
  assert.match(p, /Combo 0x11 0x56/, "ctrl+v");
  assert.match(p, /\} finally \{[\s\S]{0,200}GetClipboardSequenceNumber\(\) -eq \$ours\)\) \{ ClipRestore \$saved \}/, "put back even when ctrl+v fails");
  assert.match(p, /if \(\$method -eq 'keys'\) \{ TypeKeys \$t/);
  assert.match(p, /FocusedElement[\s\S]*IsPassword[\s\S]*ValuePattern[\s\S]*TextPattern/);
  // (clear: ctrl+a, a short wait, then Delete, before the paste; 2026-12-18.)
  assert.match(p, /if \(\$q\.clear\) \{ Combo 0x11 0x41; Start-Sleep -Milliseconds \d+; \[GfInput\]::Key\(0x2E, \$false\); \[GfInput\]::Key\(0x2E, \$true\)/);
  const tt = p.slice(p.indexOf("function TypeText"), p.indexOf("function Step"));
  assert.ok(tt.indexOf("if ($q.clear)") < tt.indexOf("$saved = ClipSave"), "cleared before the clipboard is touched");
});

// (Changed 2026-12-19: only the voice uses the screen; the chats' type tool is gone. Changed 2026-12-20: the voice has no
//  screen steps either; typing is the screen Model's own type tool, screen-agent.js.)
test("CCP-8 typing is the screen Model's: its type tool offers clear and a newline for Return; the voice has none", async () => {
  const SA = require("../screen-agent.js");
  const v = SA.HELPER_TOOLS.find((x) => x.name === "type");
  assert.equal(v.parameters.properties.clear.type, "boolean");
  assert.match(v.description, /newline at the end presses Return/);
  assert.doesNotMatch(v.description, /Claude|Anthropic/);
  const VT_ = require("../voice-tools.js");
  assert.ok(!VT_.voiceToolNames().some((n) => /type/.test(n)), "the voice types nothing itself");
});

test("CCP-9 the Mac button keeps the text substitutions on; both live drivers check the paste, the clipboard and a code line", () => {
  const y = root(".github/workflows/test-mac.yml");
  assert.doesNotMatch(y, /NSAutomaticCapitalizationEnabled -bool false|defaults write -g \$k -bool false/);
  assert.match(y, /SmartQuotes -bool true/);
  for (const f of ["test/mac-computer-live.mjs", "test/win-computer-live.mjs"]) {
    const d = desk(f);
    assert.match(d, /const CODE_LINE = 'say "hi" -- don\\'t change'/, f);
    assert.match(d, /type pasted \(not key by key\)/, f);
    assert.match(d, /the person's clipboard is back after typing/, f);
    assert.match(d, /type\("cleared and replaced", \{ clear: true \}\)/, f);
  }
});
