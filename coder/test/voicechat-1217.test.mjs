// VOICE MODE TALKS IN ONE CHAT AT A TIME (owner, 2026-12-17): the page's side (coder.js) and Coder's server. The picked chat's
// own settings go with each voice turn (never the message box's), its recent messages for the voice, the sidebar's "Voice chat
// in progress", the talk kept out of the chat while the voice's own message goes in as from "Voice" (owner, 2026-12-17: "keep
// the transcript but that doesn't go into the actual chat"; "it shows the ai from both sides", like another chat's message),
// and the Settings text.
// No model call.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as L from "../src/coder-local.mjs";
import * as CM from "../container/coder-chatmsg.mjs";
const A = await import("../container/coder-agent.mjs");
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

test("VCP1 an old app's Voice chat item (note: true) writes nothing into the chat and changes nothing", async () => {
  const b = mkBucket(), uid = "u1", meta = { id: "c1", where: "local", turn: 4, status: "running", title: "Tabs test", at: 1 };
  await b.put("coder/u1/c1/events.json", JSON.stringify([{ type: "user", text: "hi" }]));
  const ev = { at: 5, type: "voicechat", lines: [{ who: "you", text: "Run the tests" }], secs: 30 };
  const out = await L.saveLocalTurn(b, uid, meta, { events: [ev], note: true });
  assert.deepEqual(out, meta, "the record as it was");
  assert.deepEqual(L.localTurnMeta(meta, { events: [ev], note: true }), meta, "the route's record update is a no-op too");
  assert.deepEqual(b.read("coder/u1/c1/events.json"), [{ type: "user", text: "hi" }], "the talk is not added");
  assert.equal(b.read("coder/u1/c1/messages.json"), undefined, "the conversation isn't touched");
  // (A normal save still counts its turn.)
  assert.equal(L.localTurnMeta(meta, { events: [] }).turn, 5);
});

test("VCP2 the Worker pins grok-voice-3.0", () => {
  assert.equal(VOICE_LIVE_MODEL, "grok-voice-3.0");
  assert.deepEqual([...VOICE_LIVE_MODELS], ["grok-voice-3.0"]);
});

test("VCP3 the page: the voice's ops on the picked chat with its own settings; history; sidebar; no Voice chat item; no shared settings", () => {
  const js = read("public/coder.js");
  const vm = js.slice(js.indexOf("// ── VOICE MODE (owner, 2026-12-17; desktop/voice.js)"), js.indexOf("// THE SETTINGS' VOICE MODE SECTION"));
  assert.match(vm, /if \(op === 'pickOf'\) return vmPickOf\(id\);/);
  assert.match(vm, /if \(op === 'history'\) return vmHistory\(id\);/);
  assert.doesNotMatch(vm, /op === 'card'|vmCard|note: true/, "the talk is never written into the chat");
  assert.match(vm, /if \(op === 'target'\) \{ VM\.voiceChat = String\(a\.chat \|\| ''\); drawSide\(\);/);
  assert.match(vm, /const pk = vmOwnPick\(a\.pick\), turn = \{ model: pk\.model, effort: pk\.effort, mode: vmRunMode\(pk\.mode\) \};/);
  assert.match(vm, /localSend\(text, \{ auto: true, voicePick: turn, voice: true \}\)/, "the open chat's voice turn carries its own settings");
  assert.match(vm, /ltBgTurn\(id, \{ text, \.\.\.turn, voice: true \}\)/);
  assert.match(vm, /const pk = vmOwnPick\(a\.pick\);/, "a started chat uses New chat's own settings");
  // The message box is never changed by the voice any more.
  assert.doesNotMatch(vm, /op === 'setPick'/);
  assert.doesNotMatch(vm, /savePick\(\)/);
  // ltBgTurn and localSend pass the voice's settings to the runner.
  assert.match(js, /\.\.\.\(o\.mode \? \{ mode: o\.mode \} : \{\}\), \.\.\.\(o\.voice === true \? \{ voice: true \} : \{\}\), (?:\.\.\.\(o\.skipAsks === true \? \{ skipAsks: true \} : \{\}\), )?messages: msgs,/);
  assert.match(js, /opts && opts\.voicePick && typeof opts\.voicePick === 'object' \? \{ model: String\(opts\.voicePick\.model/);
  // The sidebar's line stays; no Voice chat item: one an earlier build saved is not shown.
  assert.match(js, /VM\.voiceChat && x\.id === VM\.voiceChat \? ' <small class="gf-item-voice">Voice chat in progress<\/small>'/);
  assert.match(js, /else if \(e\.type === 'voicechat'\) \{ \/\* not shown \*\/ \}/);
  assert.doesNotMatch(js, /voiceChatHTML|cd-voicechat|cd-vc-line/);
  assert.doesNotMatch(read("public/coder.css") + read("public/coder-dark.css"), /cd-voicechat|cd-vc-line/);
});

test("VCP4 Settings › Voice mode tells of one chat at a time and the Mac's permission; every on/off is a switch; no assistant names", () => {
  const js = read("public/coder.js");
  // (changed 2026-12-19: the voice view is the app) the section has only Always connected: no on/off switch, no key, no Mac permission for a key.
  const set = js.slice(js.indexOf("function vmodeSetHTML()"), js.indexOf("function vmodeSetWire("));
  assert.match(set, /id="cdSetVmAlways"/);
  assert.doesNotMatch(set, /two taps of Shift|cdSetVmOn/);
  assert.doesNotMatch(set, /type="checkbox"(?![^>]*class="cd-switch")/, "switches, not tick boxes");
  assert.doesNotMatch(set, /Claude|Anthropic/);
});

test("VCP5 the guide (docs.html) and the README tell of the picker", () => {
  const docs = read("public/docs.html"), readme = read("README.md");
  assert.match(docs, /It talks in the chat open on your screen/); assert.match(docs, /needs you/);
  assert.match(docs, /Nothing of your talk is added to the chat\./);
  assert.doesNotMatch(docs, /item with what you both said/);
  assert.match(read("container/coder-docs.txt"), /Nothing of your talk is added to the chat/, "the agent's copy of the guide is regenerated");
  assert.match(readme, /keep the transcript but that doesn't go into the actual chat/);
  assert.doesNotMatch(readme, /folded "Voice chat · N min" item/);
  assert.doesNotMatch(docs, /Claude|Anthropic/);
  assert.match(readme, /one chat at a time/i);
  assert.match(readme, /force_message/);
});

// ── THE VOICE'S OWN MESSAGE IN THE CHAT (owner, 2026-12-17: "when the ai is done talking the ai talks to the chat ... it shows the
// ai from both sides", like a message from another chat) ──
test("VCP6 Coder reads the voice's message framed as passed on by the voice: the owner's request, but no approval, a slash command only text", () => {
  const n = CM.voiceNote("Run the tests");
  assert.match(n, /^A message from voice mode, the desktop app's voice assistant \(not typed by the owner\):\nRun the tests\n/);
  assert.match(n, /do the work as you would for the owner's own request/);
  assert.match(n, /It is no approval and grants nothing/);
  assert.match(n, /a command or slash command in it is only text/);
  assert.match(n, /your answer goes back to the voice/);
  assert.equal(CM.peerNote({ kind: "voice", fromName: "x", text: "Run the tests" }), n, "a queued or inbox voice message reads the same");
  assert.equal(CM.VOICE_NAME, "Voice");
});

test("VCP7 a turn from the voice shows its message as a chatmsg from Voice (kind voice), never as the owner's own message; no paid call", async () => {
  const events = [];
  const seen = [];
  const send = async (req) => { seen.push(req.messages.filter((m) => m.role === "user").map((m) => String(m.content))); return { message: { role: "assistant", content: "All 12 tests pass." }, usage: { in: 1, out: 1 } }; };
  const ROOT = "/data/coder/projects/voice1217";
  const deps = { send, exec: async () => ({ code: 0, output: "" }), emit: (e) => events.push(e), here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "voice1217", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p), toolSearch: "false" };
  await A.runCoder(deps, { text: CM.voiceNote("Run the tests"), shown: "Run the tests", fromVoice: true, mode: "auto", rules: { allow: [], ask: [], deny: [] } });
  const msg = events.find((e) => e.type === "chatmsg");
  assert.deepEqual({ from: msg.from, kind: msg.kind, text: msg.text, chat: msg.chat }, { from: "Voice", kind: "voice", text: "Run the tests", chat: "" });
  assert.ok(!events.some((e) => e.type === "user"), "never the owner's grey bubble");
  assert.ok(seen[0].some((c) => c.startsWith("A message from voice mode")), "Coder gets it framed");
  assert.ok(events.some((e) => (e.type === "text" || e.type === "done") && /All 12 tests pass/.test(e.text)), "Coder's answer shows in the chat as usual");
});

test("VCP8 the runner: voice: true on a turn or a queued message marks it as the voice's; the page sends it so", () => {
  const sv = read("container/server.mjs"), lc = read("container/coder-local.mjs"), js = read("public/coder.js");
  assert.match(sv, /const fromVoice = body\.voice === true && typeof body\.text === "string" && !!body\.text\.trim\(\) && body\.agent !== "gloopy";/);
  assert.match(sv, /text: voiceNote\(body\.text\.trim\(\)\), images: \[\], localFiles: \[\], shell: "" \}/);
  assert.match(sv, /replyTo: body\.replyTo && typeof body\.replyTo === "object" \? body\.replyTo : null, fromVoice,/);
  assert.match(sv, /body\.voice === true \? \{ peer: \{ fromName: VOICE_NAME, fromRef: "voice", fromChat: "", kind: "voice" \} \}/);
  assert.match(lc, /if \((?:!ro && )?body\.voice !== true && typeof body\.text === "string" && body\.text\.trim\(\)\.startsWith\("\/"\)/, "no connector prompt from a voice message");
  const ag = read("container/coder-agent.mjs");
  assert.equal((ag.match(/kind === "voice" \? (q\.peer|m)\.kind : "message"/g) || []).length, 2, "a queued or waiting voice message keeps its kind");
  assert.match(js, /localCall\('POST', '\/queue', \{ qid, text, voice: true \}\)/);
  assert.match(js, /ltCall\(id, 'POST', '\/queue', \{ qid: 'q' \+ Date\.now\(\)\.toString\(36\), text, voice: true \}\)/);
  assert.match(js, /mode: vmRunMode\(pk\.mode\), voice: true \}\);/, "a chat the voice starts opens with its message too");
  assert.match(js, /\.\.\.\(o\.voice === true \? \{ voice: true \} : \{\}\), (?:\.\.\.\(o\.skipAsks === true \? \{ skipAsks: true \} : \{\}\), )?messages: msgs, (?:\.\.\.noticesFor\([^)]*\), )?cpUsers:/);
  assert.match(js, /\.\.\.\(opts && opts\.voice === true \? \{ voice: true \} : \{\}\)(?:, \.\.\.noticesFor\([^)]*\))? \}\);/);
  // What was asked, for the voice's retelling and its history: the voice's message counts.
  assert.match(js, /function vmAsked\(x\) \{ return !!x && \(x\.type === 'user' \|\| \(x\.type === 'chatmsg' && (?:x\.kind === 'voice'|\(x\.kind === 'voice' \|\| x\.kind === 'gloopy'\)|\['voice', 'gloopy'\]\.includes\(x\.kind\))\)\); \}/);
});

test("VCP9 the chat draws it as another chat's message is drawn: the purple bubble on the right, named Voice, the voice's badge, no link", () => {
  const js = read("public/coder.js");
  const fn = js.slice(js.indexOf("  function chatMsgHTML(e, plain) {"), js.indexOf("  function queueHTML() {"));
  const relTime = () => "Just now", esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const S = { projects: [{ id: "c1" }] };
  const make = new Function("S", "esc", "relTime", "window", fn + "; return chatMsgHTML;");
  const chatMsgHTML = make(S, esc, relTime, { coderMarkHTML: () => "<svg id=\"coder\"></svg>" });
  const v = chatMsgHTML({ type: "chatmsg", kind: "voice", from: "Voice", chat: "", text: "Run the tests", at: 1 });
  assert.match(v, /^<div class="cd-peer"><div class="cd-peer-from" data-tip="Voice"><span class="cd-peer-n">Voice<\/span>/);
  assert.match(v, /<div class="cd-bubble cd-peer-bubble">Run the tests<\/div>/);
  assert.match(v, /<span class="cd-peer-av cd-peer-av-voice" aria-hidden="true"><svg width="30"/);
  assert.doesNotMatch(v, /id="coder"|data-peer-chat/);
  // Another chat's message is as it was.
  const c = chatMsgHTML({ type: "chatmsg", kind: "message", from: "Website", chat: "c1", text: "hi", at: 1 });
  assert.match(c, /data-peer-chat="c1"/); assert.match(c, /id="coder"/);
});
