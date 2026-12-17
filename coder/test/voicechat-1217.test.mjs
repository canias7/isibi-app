// VOICE MODE TALKS IN ONE CHAT AT A TIME (owner, 2026-12-17): the page's side (coder.js) and Coder's server. The picked chat's
// own settings go with each voice turn (never the message box's), its recent messages for the voice, the sidebar's "Voice chat
// in progress", the "Voice chat" item added when the bubble closes (saved without counting a turn), and the Settings text.
// No model call.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as L from "../src/coder-local.mjs";
import { VOICE_LIVE_MODEL, VOICE_LIVE_MODELS } from "../src/coder-voice-live.mjs";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
function mkBucket() {
  const m = new Map();
  let n = 0;
  return {
    async get(k) { const x = m.get(k); return x ? { text: async () => x.v, json: async () => JSON.parse(x.v), etag: x.etag, httpEtag: '"' + x.etag + '"' } : null; },
    async put(k, v, o = {}) {
      const cur = m.get(k);
      if (o.onlyIf) { const match = o.onlyIf.get("if-match"); if (match !== null && !(cur && '"' + cur.etag + '"' === match)) return null; if (o.onlyIf.get("if-none-match") === "*" && cur) return null; }
      const etag = "e" + ++n; m.set(k, { v: String(v), etag }); return { key: k, etag };
    },
    read: (k) => (m.has(k) ? JSON.parse(m.get(k).v) : undefined),
  };
}

test("VCP1 the Voice chat item is added to the chat's steps and changes nothing else (no turn counted, its state kept)", async () => {
  const b = mkBucket(), uid = "u1", meta = { id: "c1", where: "local", turn: 4, status: "running", title: "Tabs test", at: 1 };
  await b.put("coder/u1/c1/events.json", JSON.stringify([{ type: "user", text: "hi" }]));
  const ev = { at: 5, type: "voicechat", lines: [{ who: "you", text: "Run the tests" }], secs: 30 };
  const out = await L.saveLocalTurn(b, uid, meta, { events: [ev], note: true });
  assert.deepEqual(out, meta, "the record as it was");
  assert.deepEqual(L.localTurnMeta(meta, { events: [ev], note: true }), meta, "the route's record update is a no-op too");
  assert.deepEqual(b.read("coder/u1/c1/events.json"), [{ type: "user", text: "hi" }, ev]);
  assert.equal(b.read("coder/u1/c1/messages.json"), undefined, "the conversation isn't touched");
  // (A normal save still counts its turn.)
  assert.equal(L.localTurnMeta(meta, { events: [] }).turn, 5);
});

test("VCP2 the Worker pins grok-voice-3.0", () => {
  assert.equal(VOICE_LIVE_MODEL, "grok-voice-3.0");
  assert.deepEqual([...VOICE_LIVE_MODELS], ["grok-voice-3.0"]);
});

test("VCP3 the page: the voice's ops on the picked chat with its own settings; history; sidebar; the Voice chat item; no shared settings", () => {
  const js = read("public/coder.js");
  const vm = js.slice(js.indexOf("// ── VOICE MODE (owner, 2026-12-17; desktop/voice.js)"), js.indexOf("// THE SETTINGS' VOICE MODE SECTION"));
  assert.match(vm, /if \(op === 'pickOf'\) return vmPickOf\(id\);/);
  assert.match(vm, /if \(op === 'history'\) return vmHistory\(id\);/);
  assert.match(vm, /if \(op === 'card'\) return vmCard\(id, a\);/);
  assert.match(vm, /if \(op === 'target'\) \{ VM\.voiceChat = String\(a\.chat \|\| ''\); drawSide\(\);/);
  assert.match(vm, /const pk = vmOwnPick\(a\.pick\), turn = \{ model: pk\.model, effort: pk\.effort, mode: vmRunMode\(pk\.mode\) \};/);
  assert.match(vm, /localSend\(text, \{ auto: true, voicePick: turn \}\)/, "the open chat's voice turn carries its own settings");
  assert.match(vm, /ltBgTurn\(id, \{ text, \.\.\.turn \}\)/);
  assert.match(vm, /const pk = vmOwnPick\(a\.pick\);/, "a started chat uses New chat's own settings");
  // The message box is never changed by the voice any more.
  assert.doesNotMatch(vm, /op === 'setPick'/);
  assert.doesNotMatch(vm, /savePick\(\)/);
  assert.match(vm, /body: JSON\.stringify\(\{ events: \[ev\], note: true \}\)/);
  // ltBgTurn and localSend pass the voice's settings to the runner.
  assert.match(js, /\.\.\.\(o\.mode \? \{ mode: o\.mode \} : \{\}\), messages: msgs,/);
  assert.match(js, /opts && opts\.voicePick && typeof opts\.voicePick === 'object' \? \{ model: String\(opts\.voicePick\.model/);
  // Sidebar and the item.
  assert.match(js, /VM\.voiceChat && x\.id === VM\.voiceChat \? '<small class="gf-item-voice">Voice chat in progress<\/small>'/);
  assert.match(js, /else if \(e\.type === 'voicechat' && Array\.isArray\(e\.lines\)\) out\.push\(voiceChatHTML\(e\)\);/);
  assert.match(js, /'<details class="cd-voicechat"><summary>Voice chat'/);
  // No card: it floats (owner's rule, 2026-12-16).
  const css = read("public/coder.css");
  const rule = css.match(/#gfApp \.cd-voicechat \{[^}]*\}/)[0];
  assert.match(rule, /background: transparent; border: 0; padding: 0;/);
  assert.match(read("public/coder-dark.css"), /#gfApp \.cd-vc-line \{ color:/);
});

test("VCP4 Settings › Voice mode tells of one chat at a time and the Mac's permission; every on/off is a switch; no assistant names", () => {
  const js = read("public/coder.js");
  const set = js.slice(js.indexOf("function vmodeSetHTML()"), js.indexOf("function vmAccel("));
  assert.match(set, /talk in one chat at a time: the chat open in the window, or a new one\. “Talking in” above the wave picks another/);
  assert.match(set, /tells you when another chat needs you/);
  assert.match(set, /only lets Go Farther notice two taps of Shift; nothing you type is kept/);
  assert.match(set, /s\.enabled !== false \? ' checked'/, "on by default");
  assert.doesNotMatch(set, /type="checkbox"(?![^>]*class="cd-switch")/, "switches, not tick boxes");
  assert.doesNotMatch(set, /Claude|Anthropic/);
});

test("VCP5 the guide (docs.html) and the README tell of the picker", () => {
  const docs = read("public/docs.html"), readme = read("README.md");
  assert.match(docs, /Talking in/); assert.match(docs, /needs you/);
  assert.doesNotMatch(docs, /Claude|Anthropic/);
  assert.match(readme, /one chat at a time/i);
  assert.match(readme, /force_message/);
});
