// VOICE MODE TALKS IN ONE CHAT AT A TIME (owner, 2026-12-17, like Grok Bot's voice chat): the chat picker above the wave, the
// picked chat's own settings, history seeding on a switch, another chat's "needs you" said once with force_message, mutes until
// the bubble closes, resumption within 30 minutes, keyterms, the pinned model, and the talk kept out of the chat (the voice's
// own message goes in instead). No network, no paid call:
// the voice model's line is a stand-in in the browser test.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const L = require("../voice-logic.js");
const V = require("../voice.js");
const T = require("../voice-tools.js");
const read = (f) => readFileSync(join(here, "..", f), "utf8");
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();

const CHATS = [{ chat: "c1", title: "Tabs test", status: "idle" }, { chat: "c2", title: "Login bug fix", status: "working" }, { chat: "c3", title: "Audit", status: "waiting" }, { chat: "c4", title: "Pricing page", status: "idle" }, { chat: "c5", title: "Peer retest", status: "idle" }, { chat: "c6", title: "Old one", status: "idle" }];

test("VC-1 the picker's menu: New chat ⌘N, a divider, Recent, the 5 newest with ⌘1–⌘5, a tick on the picked one, a dim state", () => {
  const rows = L.pickerRows(CHATS, "c1");
  assert.deepEqual(rows.map((r) => [r.title, r.key]), [["New chat", "N"], ["Tabs test", "1"], ["Login bug fix", "2"], ["Audit", "3"], ["Pricing page", "4"], ["Peer retest", "5"]]);
  assert.deepEqual(rows.filter((r) => r.on).map((r) => r.chat), ["c1"]);
  assert.equal(rows[2].state, "working"); assert.equal(rows[3].state, "needs you"); assert.equal(rows[4].state, "");
  assert.equal(L.pickerRows(CHATS, "")[0].on, true, "New chat when none is picked");
  assert.equal(L.recentKey(CHATS, "c3"), 3); assert.equal(L.recentKey(CHATS, "c6"), 0, "only the 5 newest have a key");
  assert.equal(L.pillTitle({ chat: "c1", title: "Tabs test" }), "Tabs test"); assert.equal(L.pillTitle({ chat: "" }), "New chat");
  assert.deepEqual(L.alertLine({ chat: "c3", title: "Audit", key: 3 }), { text: "Audit needs you", go: "Switch \u23183" });
  assert.deepEqual(L.alertLine({ chat: "c3", title: "Audit", key: 3 }, false), { text: "Audit needs you", go: "Switch Ctrl+3" });
  assert.equal(L.alertLine({ chat: "c6", title: "Old one", key: 0 }).go, "Switch");
});

test("VC-2 xAI's features: the pinned model, keyterms (100 at most, 50 characters each), resumption, history items, force_message", () => {
  assert.deepEqual(L.VOICE_MODELS.map((m) => m.id), ["grok-voice-3.0"]);
  const terms = L.keyterms(["Tabs test", "tabs TEST", "", null, "x".repeat(70), ...Array.from({ length: 200 }, (_, i) => "t" + i)]);
  assert.equal(terms[0], "Coder"); assert.equal(terms.length, 100);
  assert.equal(terms.filter((t) => t.toLowerCase() === "tabs test").length, 1, "deduped");
  assert.ok(terms.every((t) => t.length <= 50));
  const u = L.sessionUpdate({ terms: ["Tabs test"], target: { chat: "c1", title: "Tabs test", folder: "/u/me/shop" }, pick: { model: "grok-4.7", modelName: "Grok", effort: "high", mode: "plan" } });
  assert.deepEqual(u.session.audio.input.transcription.keyterms, ["Coder", "Tabs test"]);
  assert.deepEqual(u.session.resumption, { enabled: true });
  assert.match(u.session.instructions, /You are talking in the chat "Tabs test" \[c1\], in shop\. Its settings: model Grok, effort high, mode plan\./);
  assert.match(L.sessionUpdate({}).session.instructions, /You are talking in: New chat \(no chat yet\)/);
  const sw = L.switchUpdate({ target: { chat: "c3", title: "Audit" }, terms: ["Audit"] });
  assert.deepEqual(Object.keys(sw.session).sort(), ["audio", "instructions"], "a switch changes only the instructions and keyterms");
  // Resumption: within 30 minutes of the last talk, with xAI's conversation id.
  const now = 10_000_000;
  assert.equal(L.lineUrl("wss://api.x.ai/v1/realtime?model=grok-voice-3.0", { id: "conv_1", at: now - 60_000 }, now), "wss://api.x.ai/v1/realtime?model=grok-voice-3.0&conversation_id=conv_1");
  assert.equal(L.lineUrl("wss://x?model=m", { id: "conv_1", at: now - L.RESUME_MS - 1 }, now), "wss://x?model=m", "older than 30 minutes: our summary instead");
  assert.equal(L.lineUrl("wss://x?model=m", { id: "bad id&x=1", at: now }, now), "wss://x?model=m");
  // History seeding: the last 12, the person's as user input_text; Coder's as input_text too, marked as Coder's, never the
  // voice's own words (natural talk, 2026-12-17: as assistant text they were read back word for word).
  const items = L.historyItems([{ who: "person", text: "Fix the tabs" }, { who: "coder", text: "Done, the tabs work." }, { who: "tool", text: "x" }]);
  assert.equal(items.length, 2);
  assert.deepEqual(items[0].item.role, "user"); assert.equal(items[0].item.content[0].type, "input_text"); assert.match(items[0].item.content[0].text, /Fix the tabs/);
  assert.deepEqual(items[1].item.role, "user"); assert.equal(items[1].item.content[0].type, "input_text");
  assert.equal(items[1].item.content[0].text, "(Coder's earlier answer in this chat, for you to know, not to read out) Done, the tabs work.");
  assert.equal(L.historyItems(Array.from({ length: 30 }, () => ({ who: "person", text: "a" }))).length, L.SEED_MAX);
  // force_message: the exact words as the assistant's turn.
  assert.deepEqual(L.forceMessage("Audit needs you."), { type: "conversation.item.create", item: { type: "force_message", role: "assistant", interruptible: true, content: [{ type: "output_text", text: "Audit needs you." }] } });
});

test("VC-3 the instructions: one chat at a time, switch first, approvals spoken, no other-chat news from the voice itself", () => {
  assert.match(L.INSTRUCTIONS, /ONE of Coder's local chats at a time/);
  assert.match(L.INSTRUCTIONS, /the person must switch first: call switch_chat/);
  assert.match(L.INSTRUCTIONS, /Never act on a chat you are not talking in/);
  assert.match(L.INSTRUCTIONS, /The app itself says progress updates and when another chat needs the person/);
  // (2026-12-20: mute_chat is stop_updates with a chat.)
  assert.match(L.INSTRUCTIONS, /stop_updates \(with a chat, for that chat\)/);
  assert.doesNotMatch(L.INSTRUCTIONS, /Claude|Anthropic|command center/);
});

test("VC-4 the tools: acting tools take no chat (always the picked one); start_chat only in New chat; switch and mute are the app's", async () => {
  for (const n of ["send_to_chat", "stop_chat2", "answer_approval", "approve_plan", "open_coder", "change_settings"]) {
    const d = T.TOOL_DEFS.find((t) => t.name === n);
    assert.ok(!("chat" in d.parameters.properties), n + " names no chat");
  }
  assert.ok(T.TOOL_DEFS.find((t) => t.name === "read_chat2").parameters.properties.chat, "a look may name any chat");
  const asked = [], app = [];
  let target = "";
  const tools = T.makeVoiceTools({ page: async (op, a) => { asked.push([op, a]); return { ok: true }; }, target: () => target, match: async (q) => (q === "audit" ? { chat: "c3" } : { none: true }), app: async (n, a) => { app.push([n, a]); return { ok: true }; } });
  assert.match(JSON.parse(await tools.run("answer_approval", '{"choice":"allow_once"}')).error, /New chat, which has no chat yet/);
  await tools.run("switch_chat", '{"chat":"the audit"}'); assert.deepEqual(app.at(-1), ["switch_chat", { chat: "the audit" }], "the app matches the name itself");
  await tools.run("stop_updates", '{"chat":"audit"}'); assert.deepEqual(app.at(-1), ["mute_chat", { chat: "c3" }], "stop_updates with a chat quiets that chat (the app's mute_chat)");
  assert.deepEqual(JSON.parse(await tools.run("stop_updates", "{}")), { ok: true }); assert.equal(app.at(-1)[0], "mute_chat", "without a chat: the overlay's own, nothing for the app");
  await tools.run("change_settings", '{"effort":"high"}'); assert.deepEqual(app.at(-1), ["change_settings", { effort: "high" }]);
  target = "c1";
  await tools.run("answer_approval", '{"choice":"deny","chat":"c3"}'); assert.deepEqual(asked.at(-1), ["answer", { choice: "deny", chat: "c1" }], "a chat named by the model is ignored");
  await tools.run("read_chat2", "{}"); assert.deepEqual(asked.at(-1), ["read", { chat: "c1" }]);
});

test("VC-5 reports: the picked chat's news read back; other chats only 'needs you', once, never when muted (until the bubble closes)", () => {
  let t = 0;
  const r = V.makeReports({ now: () => ++t });
  r.setTarget("c1");
  r.note({ chat: "c1", title: "Tabs test", status: "working" });
  assert.equal(r.note({ chat: "c1", status: "waiting", card: { pid: "p1", kind: "permission", what: "npm test" } }).kind, "needs");
  assert.equal(r.note({ chat: "c1", status: "waiting", card: { pid: "p2", kind: "permission", what: "git push" } }).kind, "needs", "a second card in a row is said too");
  assert.equal(r.note({ chat: "c3", title: "Audit", status: "waiting", card: { pid: "q" } }).kind, "alert");
  assert.deepEqual(r.alerts(), [{ chat: "c3", title: "Audit" }]);
  r.mute("c3");
  assert.deepEqual(r.alerts(), [], "muted");
  r.note({ chat: "c3", status: "working" });
  assert.equal(r.note({ chat: "c3", status: "waiting", card: { pid: "q2" } }), null, "a muted chat stays quiet");
  r.unmuteAll();
  assert.deepEqual(r.alerts(), [{ chat: "c3", title: "Audit" }], "until the bubble closes");
  // Switching to it: its approval is now the picked chat's, no longer an alert.
  r.setTarget("c3");
  assert.deepEqual(r.alerts(), [{ chat: "c1", title: "Tabs test" }], "Audit is the picked chat now; the one left behind, still waiting, is the other chat");
  assert.ok(!r.take().some((l) => l.kind === "alert" && l.chat === "c3"));
});

test("VC-6 the pills are the picked chat's own: kept per chat and for New chat, adopted by the chat it starts", () => {
  const d = mkdtempSync(join(tmpdir(), "vpk-"));
  const p = V.makePicks(join(d, "p.json"));
  assert.equal(p.get("c1"), null);
  p.set("c1", { model: "grok-4.7", effort: "high", mode: "plan" });
  p.set("", { model: "grok-4.7", effort: "low", mode: "auto" });
  assert.deepEqual(p.get("c1"), { model: "grok-4.7", effort: "high", mode: "plan" });
  assert.equal(p.set("c2", { model: "x", effort: "y", mode: "sideways" }), null, "only known modes");
  p.adopt("c9");
  const again = V.makePicks(join(d, "p.json"));
  assert.deepEqual(again.get("c9"), { model: "grok-4.7", effort: "low", mode: "auto" });
  assert.deepEqual(again.get(""), { model: "grok-4.7", effort: "low", mode: "auto" });
  for (let i = 0; i < V.PICKS_MAX + 10; i++) again.set("k" + i, { model: "m", effort: "e", mode: "manual" });
  assert.equal(again.get("c1"), null, "the oldest drop");
  // No Voice chat item any more (owner, 2026-12-17: "keep the transcript but that doesn't go into the actual chat").
  assert.equal(V.voiceCard, undefined);
  assert.equal(L.cleanHistory([{ who: "ai", text: "x", chat: "c1" }])[0].chat, "c1", "each line keeps the chat it was said in");
});

test("VC-7 the voice is always there; no key, so no Accessibility question for it; settings text", () => {
  // (changed 2026-12-19: the voice view is the app) no on/off and no Double Shift, so no Accessibility question for a key.
  assert.equal("enabled" in V.DEFAULTS, false);
  assert.equal(V.cleanSettings({ voiceModel: "grok-voice-latest" }).voiceModel, "grok-voice-3.0", "an old alias setting moves to the pinned model");
  const main = read("main.js"), ov = read("voice-overlay.js");
  assert.doesNotMatch(main, /voiceAccessAsk|"voice:accessAnswer"|onFallback:/);
  assert.doesNotMatch(ov, /Double Shift|data-access=/);
});

test("VC-8 main.js: the picked chat at open, switches, the sidebar, no Voice chat item, alerts, mutes, picks", () => {
  const main = read("main.js"), pre = read("voice-preload.js");
  assert.match(main, /voiceSetTarget\(voiceOpenChat && voiceChats\.some\(\(c\) => c\.chat === voiceOpenChat\) \? voiceOpenChat : "", \{ fromPage: true \}\)/, "the open chat, or New chat");
  assert.match(main, /voicePage\.ask\("history", \{ chat: voiceTarget\.chat \}\)/, "history seeding");
  assert.match(main, /voicePage\.ask\("target", \{ chat: voiceOpen \? voiceTarget\.chat : "" \}\)/, "the sidebar's Voice chat in progress");
  assert.doesNotMatch(main, /voicePage\.ask\("card"|voiceCard/, "the talk is not written into the chat on close");
  // (changed 2026-12-19: the voice view is the app) the bubble no longer closes, so mutes are not undone on a close (voiceReports.unmuteAll).
  assert.match(main, /voicePicks\(\)\.adopt\(r\.chat\)/);
  assert.match(main, /if \(op === "start" \|\| op === "send" \|\| op === "answer" \|\| op === "plan"\) a = \{ \.\.\.a, pick:/, "the chat's own settings go with each act");
  for (const ch of ["voice:chats", "voice:switch", "voice:setPick"]) assert.match(main, new RegExp('"' + ch + '", voiceOnly'), ch); // (changed 2026-12-19: the voice view is the app) no voice:accessAnswer
  for (const k of ["chats:", "switchTo:", "onTarget:", "onAlert:"]) assert.ok(pre.includes(k), k);
  assert.doesNotMatch(main, /voiceReports\.track|voiceBundle/, "no more reporting on every chat the voice touched");
});

test("VC-9 voice.html: the picker pill, its menu and the needs-you line match the approved mockup's look", () => {
  const html = read("voice.html");
  assert.match(html, /<div class="cp" id="cp" data-hit><\/div>/);
  assert.match(html, /\.cp\{position:fixed;right:60px;bottom:168px\}/); // (above the chat's own controls, bottom right, since 2026-12-19)
  assert.match(html, /\.cm\{[^}]*width:308px/);
  assert.match(html, /\.al i\{width:7px;height:7px;border-radius:50%;background:#f5b040/);
  assert.match(html, /border:1px solid rgba\(255,190,90,\.45\)/);
  assert.match(html, /\.tx\{position:fixed;left:50%;bottom:284px;/, "the transcript sits above the picker");
});

// ── THE OVERLAY IN CHROMIUM ──
function fakes(chats) {
  const log = { sent: [], urls: [], switched: [], tokens: [] };
  window.__log = log;
  const noop = () => {};
  const subs = {};
  window.voiceApp = {
    state: async () => ({ settings: { voice: "eve", speed: 1, volume: 80, alwaysConnected: true }, tools: [], pick: { models: [{ id: "grok-4.7", name: "Grok", efforts: ["low", "medium", "high"] }], model: "grok-4.7", effort: "high", mode: "plan" }, target: { chat: "c1", title: "Tabs test" }, chats, alert: null, terms: ["Coder", "Tabs test"], mac: true }),
    set: async () => ({}), setPick: async () => ({}), interactive: noop, close: noop,
    token: async (h, resume) => { log.tokens.push(resume); return { token: "fake", url: "wss://api.x.ai/v1/realtime?model=grok-voice-3.0", context: "BOARD", terms: ["Coder", "Tabs test", "Audit"] }; },
    tool: async () => "{}", tts: async () => null, sample: async () => null, history: async () => [], saveHistory: async () => true, reports: async () => [],
    chats: async () => ({ chats }),
    switchTo: async (chat) => { log.switched.push(chat); return {}; },
    accessAnswer: async () => ({}),
    onOpen: (f) => { window.__open = f; }, onClosing: (f) => { window.__closing = f; }, onPick: noop, onReport: noop, onSettings: noop,
    onTarget: (f) => { subs.target = f; window.__target = f; }, onAlert: (f) => { window.__alert = f; },
  };
  class FakeWS {
    constructor(url) { this.readyState = 0; log.urls.push(url); window.__ws = this; setTimeout(() => { this.readyState = 1; this.onopen && this.onopen(); }, 10); }
    send(s) { log.sent.push(JSON.parse(s)); }
    close() { this.readyState = 3; if (this.onclose) this.onclose(); }
  }
  window.WebSocket = FakeWS;
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { throw new Error("no mic in tests"); };
}

test("VC-ov the overlay: the pill and menu, ⌘ keys switch, a switch sends instructions and the chat's messages, the alert is said once with force_message, resumption", { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch (e) { return; }
  try {
    const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
    await p.addInitScript(fakes, CHATS.slice(0, 5));
    await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
    await p.waitForFunction(() => window.VoiceOverlay && window.__open);
    await p.evaluate(() => window.__open());
    // (Always connected in this test: the line opens at once.)
    await p.waitForFunction(() => window.__log.sent.some((m) => m.type === "session.update"), null, { timeout: 4000 });
    const first = await p.evaluate(() => window.__log);
    assert.match(first.sent[0].session.instructions, /You are talking in the chat "Tabs test" \[c1\]/);
    assert.deepEqual(first.sent[0].session.audio.input.transcription.keyterms, ["Coder", "Tabs test", "Audit"]);
    assert.deepEqual(first.sent[0].session.resumption, { enabled: true });
    assert.equal(first.tokens[0], false, "no talk to resume yet");
    assert.match(await p.innerText("#cp"), /Talking in\s+Tabs test/);
    // The menu.
    await p.click("[data-picker]");
    const menu = await p.innerText("#cm");
    assert.match(menu, /New chat\s+⌘N[\s\S]*Recent[\s\S]*✓\s*Tabs test\s+⌘1[\s\S]*Login bug fix\s*working\s*⌘2[\s\S]*Audit\s*needs you\s*⌘3/);
    await p.click('[data-switch="c4"]');
    await p.keyboard.press("Meta+N");
    await p.keyboard.press("Meta+2");
    assert.deepEqual(await p.evaluate(() => window.__log.switched), ["c4", "", "c2"]);
    // A switch arrives from the app: new instructions and keyterms, then the chat's messages, no response.create.
    const n0 = await p.evaluate(() => window.__log.sent.length);
    await p.evaluate(() => window.__target({ target: { chat: "c3", title: "Audit" }, chats: [], alert: null, pick: { model: "grok-4.7", effort: "low", mode: "manual" }, update: { type: "session.update", session: { instructions: "NEW", audio: { input: { transcription: { keyterms: ["Coder", "Audit"] } } } } }, items: [{ type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text: "seed" }] } }] }));
    const after = (await p.evaluate(() => window.__log.sent)).slice(n0);
    assert.deepEqual(after.map((m) => m.type), ["session.update", "conversation.item.create"]);
    assert.match(await p.innerText("#cp"), /Talking in\s+Audit/);
    assert.match(await p.innerText("#right"), /Low/, "the right side shows the picked chat's own settings");
    // Another chat needs the person: the line above the bubble, said once, exactly, with force_message and no response.create.
    const n1 = await p.evaluate(() => window.__log.sent.length);
    await p.evaluate(() => { window.__alert({ chat: "c2", title: "Login bug fix", key: 2 }); window.__alert({ chat: "c2", title: "Login bug fix", key: 2 }); });
    // (Besides it, only xAI's idle timer turned off: that line is the quiet stretch's one prompt, voiceidle-1218.)
    const said = (await p.evaluate(() => window.__log.sent)).slice(n1).filter((m) => !(m.type === "session.update" && m.session.turn_detection));
    assert.deepEqual(said, [{ type: "conversation.item.create", item: { type: "force_message", role: "assistant", interruptible: true, content: [{ type: "output_text", text: "Login bug fix needs you." }] } }]);
    assert.match(await p.innerText("#al"), /Login bug fix needs you\s*Switch ⌘2/);
    await p.click("#al .go");
    assert.equal(await p.evaluate(() => window.__log.switched.at(-1)), "c2");
    // xAI's conversation id is kept; the next line within 30 minutes resumes it.
    await p.evaluate(() => window.__ws.onmessage({ data: JSON.stringify({ type: "conversation.created", conversation: { id: "conv_9" } }) }));
    await p.evaluate(() => window.__ws.close());
    await p.evaluate(() => { window.VoiceOverlay.S.settings.alwaysConnected = true; });
    await p.waitForFunction(() => window.__log.urls.length >= 2, null, { timeout: 4000 });
    const end = await p.evaluate(() => window.__log);
    assert.match(end.urls[1], /conversation_id=conv_9$/);
    assert.equal(end.tokens[1], true, "resumed: the app leaves the talk summary out");
  } finally { await b.close(); }
});

// TALK NATURALLY (owner, 2026-12-17: "instead of the ai just reading it, talking naturally like summarizing").
test("VC-10 the instructions: talk like a person, retell Coder's report in 1–3 sentences with the result first, read it exactly only when asked", () => {
  // (2026-12-20: the instructions were shortened; the same rules in fewer words. The whole answer is read_chat2's whole: true,
  //  only when the person asks: its own description.)
  const I = L.INSTRUCTIONS;
  assert.match(I, /Talk like a person on a call: short, plain, in the person's language; no markdown, code marks or labels; file names as plain words/);
  assert.match(I, /Reports \(CODER'S REPORT, SCREEN HELPER'S REPORT\) are material, not words to read out/);
  assert.match(I, /retell them in one to three short sentences, result first, no paths or lists unless asked\./);
  assert.match(I, /For errors and plans, say the gist, then ask what to do\./);
  assert.match(JSON.stringify(T.TOOL_DEFS.find((t) => t.name === "read_chat2")), /whole: true gives the whole last answer, only when the person asks for it/);
  assert.doesNotMatch(I, /you read back/);
  assert.doesNotMatch(I, /Claude|Anthropic/);
});

test("VC-11 Coder's report goes to the voice as marked material to retell (response.create instructions), never as its own words", () => {
  const r = { chat: "c1", kind: "answer", title: "Tabs test", text: "Tabs test finished", asked: "Fix the tabs", answer: "## Fixed\n- `src/tabs.js`: the close button\n\nAll 12 tests pass." };
  // (Since 2026-12-20 in two parts: what to do, only as response.create's instructions; the report's facts alone as an item.)
  const t = L.retell(r), item = L.retellItem(r).item.content[0].text;
  assert.match(t, /^INSTRUCTION, never say any of this aloud\. Tell the person now, in your own words: The work you sent is finished now, so say how it went; never "sent" or "I'll tell you" again\. Say what happened in one to three short sentences, the result first, like a person reporting back\. Offer details only if they matter\./);
  assert.match(t, /Don't read the report out, don't list, no code, paths or formatting, no backticks or asterisks, don't say "Coder says", and don't announce status \(never "Coder finished its turn" or the STATUS label\); lead with the result\./);
  assert.doesNotMatch(t, /Fix the tabs|All 12 tests/, "no report in the instructions");
  assert.equal(item, "CODER'S REPORT\nSTATUS: done\nThe person had asked: Fix the tabs\nCoder's answer:\n## Fixed\n- `src/tabs.js`: the close button\n\nAll 12 tests pass.\nEND OF CODER'S REPORT");
  // A long answer is cut; an error and a plan say so and ask.
  assert.ok(L.reportBlock({ kind: "answer", answer: "x".repeat(5000) }).length < L.REPORT_CHARS + 300);
  const f = L.retell({ kind: "failed", title: "Deploy", why: "git push: protected branch" });
  assert.match(f, /Say in a sentence what went wrong and ask what to do next\./);
  assert.match(L.retellItem({ kind: "failed", title: "Deploy", why: "git push: protected branch" }).item.content[0].text, /STATUS: problem\nThe problem: git push: protected branch\n/);
  const pl = L.retell({ kind: "needs", title: "Login", card: { kind: "plan", what: "1. Add a route" } });
  assert.match(pl, /Sum up the plan in one or two short sentences: what it makes or changes, not every detail \(no file lists, no steps\)\. Then ask if they want it\./);
  assert.match(L.reportBlock({ kind: "needs", title: "Login", card: { kind: "plan", what: "1. Add a route" } }), /STATUS: plan ready\nWhat it wants: 1\. Add a route/);
  // Plain text still works.
  assert.match(L.reportBlock("Something"), /Details: Something/);
  // The overlay sends it as the response's instructions (no conversation item in the voice's name); the app adds the
  // chat's question and whole answer for it; finished and failed chats are no longer read out by text to speech.
  const ov = read("voice-overlay.js"), main = read("main.js");
  assert.match(ov, /W\.ask\(\{ type: "response\.create", response: \{ instructions: L\.retell\(r\) \} \}\)/);
  assert.match(ov, /askRetell\(newsOf\(news\)\)/);
  assert.doesNotMatch(ov, /app\.tts\(r\.text\)/);
  assert.match(main, /voicePage\.ask\("read", \{ chat: line\.chat, whole: true, wait: true, \.\.\.\(voiceText \? \{ voiceText \} : \{\}\) \}\)/);
  assert.match(main, /const o = VL\.ownReport\(line, await read\(t\), t\);/);
  assert.doesNotMatch(main, /Its answer: /);
  // The report lines carry the chat's name and the problem for it.
  const rep = V.makeReports();
  rep.setTarget("c1");
  rep.note({ chat: "c1", title: "Deploy", status: "working" });
  rep.note({ chat: "c1", title: "Deploy", status: "failed", why: "protected branch" });
  const got = rep.take();
  assert.equal(got.length, 1);
  assert.equal(got[0].title, "Deploy"); assert.equal(got[0].why, "protected branch"); assert.equal(got[0].kind, "failed");
});

test("VC-12 the talk stays in the bubble (owner, 2026-12-17): the Transcript is the voice's own; closing adds only the past-talks summary", () => {
  const main = read("main.js"), ov = read("voice-overlay.js");
  // (changed 2026-12-19: the voice view is the app) the voice closes only when Go Farther quits: the summary is kept then.
  const close = main.slice(main.indexOf("// (QUITTING: the talk's short summary"), main.indexOf("const fromVoice ="));
  assert.match(close, /voicePast\(\)\.add\(VB\.pastSummary\(/, "the summary for later talks, in the voice's own store");
  assert.doesNotMatch(close, /voicePage\.ask\("(card|send)"/, "nothing of the talk goes to the page");
  // The Transcript pill and its view are as they were.
  assert.match(ov, /data-transcript data-tip="Transcript" aria-label="Transcript" aria-pressed="' \+ !!S\.transcript \+ '">' \+ TX_IC/);
  assert.match(ov, /L\.transcriptLines\(S\.history, S\.settings\.voice\)/);
  const dir = mkdtempSync(join(tmpdir(), "vtx-"));
  const s = V.makeTranscriptStore(join(dir, "t.json"));
  s.save([{ who: "person", text: "Run the tests", at: 1, chat: "c1" }, { who: "ai", text: "On it.", at: 2, chat: "c1" }]);
  assert.deepEqual(V.makeTranscriptStore(join(dir, "t.json")).get().map((x) => x.text), ["Run the tests", "On it."]);
});

test("VC-13 the voice sends the chat its own message, shown as from Voice; Coder's answer comes back to it (owner, 2026-12-17)", () => {
  const send = T.TOOL_DEFS.find((t) => (t.name || (t.function && t.function.name)) === "send_to_chat");
  const desc = JSON.stringify(send);
  assert.match(desc, /It shows in the chat as a message from Voice; your talk with the person stays between you\. Coder's answer comes back to you to retell\./);
  const ins = L.INSTRUCTIONS;
  assert.match(ins, /pass work to Coder and report back/);
  assert.doesNotMatch(ins + desc, /Claude|Anthropic/);
});
