// VOICE MODE'S SERVER SIDE (owner, 2026-12-17; src/coder-voice-live.mjs): a short-lived client secret for one connection to
// xAI's voice model (the xAI key never leaves the Worker), spoken report lines and the voice samples (made once, kept).
// xAI is a stand-in here: no paid call is ever made by these tests. Also the page's voice code (coder.js) and its settings.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { voiceSessionRoute, voiceTtsRoute, voiceSampleRoute, VOICE_SECRET_SECONDS, VOICE_SESSIONS_DAY, VOICE_TTS_DAY_CHARS, VOICE_IDS, sampleKey, voiceLiveDayKey, VOICE_LIVE_URL, VOICE_CONNECTION_SECONDS, VOICE_MINUTES_DAY } from "../src/coder-voice-live.mjs";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const mem = () => { const m = new Map(); return { m, async get(k) { if (!m.has(k)) return null; const v = m.get(k); return { text: async () => String(v), json: async () => JSON.parse(v), arrayBuffer: async () => (v instanceof Uint8Array ? v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) : new TextEncoder().encode(v).buffer) }; }, async put(k, v) { m.set(k, v instanceof Uint8Array ? v : String(v)); } }; };
const KEY = "test-key-not-real";
const fakeXai = (answer) => { const calls = []; const f = async (url, init) => { calls.push({ url, init, body: JSON.parse(init.body) }); const a = typeof answer === "function" ? answer(url) : answer; return new Response(JSON.stringify(a.body), { status: a.status || 200 }); }; f.calls = calls; return f; };
const post = (body) => new Request("https://gofarther.dev/api/coder/voice/x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}) });
const NOW = Date.UTC(2026, 11, 17, 10);

test("VL1 a client secret for one connection: xAI asked with the key, only the short-lived secret handed out", async () => {
  const bucket = mem(), x = fakeXai({ body: { value: "eph-123", expires_at: 1_900_000_000 } });
  const r = await voiceSessionRoute(post({ model: "grok-voice-3.0" }), { XAI_API_KEY: KEY, CODER_VOICE_LIMITS: "on" }, bucket, "u1", NOW, x);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.deepEqual(j, { token: "eph-123", expiresAt: 1_900_000_000, url: VOICE_LIVE_URL + "?model=grok-voice-3.0", model: "grok-voice-3.0", maxSeconds: VOICE_CONNECTION_SECONDS });
  assert.equal(x.calls[0].url, "https://api.x.ai/v1/realtime/client_secrets");
  assert.equal(x.calls[0].init.headers.authorization, "Bearer " + KEY);
  assert.deepEqual(x.calls[0].body, { expires_after: { seconds: VOICE_SECRET_SECONDS }, session: { model: "grok-voice-3.0" } });
  assert.ok(VOICE_SECRET_SECONDS <= 300);
  assert.doesNotMatch(JSON.stringify(j), new RegExp(KEY), "the key never goes out");
  // A model it doesn't know, or the alias: the pinned one (owner, 2026-12-17: grok-voice-3.0, not grok-voice-latest).
  await voiceSessionRoute(post({ model: "something-else" }), { XAI_API_KEY: KEY, CODER_VOICE_LIMITS: "on" }, bucket, "u1", NOW, x);
  assert.equal(x.calls[1].body.session.model, "grok-voice-3.0");
  await voiceSessionRoute(post({ model: "grok-voice-latest" }), { XAI_API_KEY: KEY, CODER_VOICE_LIMITS: "on" }, bucket, "u1", NOW, x);
  assert.equal(x.calls[2].body.session.model, "grok-voice-3.0");
});
test("VL2 refused plainly: no key, not POST, xAI failing (its words not passed on), the day's cap counted before the call", async () => {
  assert.equal((await voiceSessionRoute(post(), {}, mem(), "u1", NOW, fakeXai({ body: {} }))).status, 503);
  assert.equal((await voiceSessionRoute(new Request("https://gofarther.dev/x"), { XAI_API_KEY: KEY, CODER_VOICE_LIMITS: "on" }, mem(), "u1", NOW, fakeXai({ body: {} }))).status, 405);
  const bad = await voiceSessionRoute(post(), { XAI_API_KEY: KEY, CODER_VOICE_LIMITS: "on" }, mem(), "u1", NOW, fakeXai({ status: 401, body: { error: "bad key " + KEY } }));
  assert.equal(bad.status, 502); assert.doesNotMatch(await bad.text(), /bad key/);
  const bucket = mem();
  await bucket.put(voiceLiveDayKey("u1", NOW), JSON.stringify({ sessions: VOICE_SESSIONS_DAY }));
  const x = fakeXai({ body: { value: "v" } });
  const r = await voiceSessionRoute(post(), { XAI_API_KEY: KEY, CODER_VOICE_LIMITS: "on" }, bucket, "u1", NOW, x);
  assert.equal(r.status, 429); assert.equal(x.calls.length, 0, "no paid call over the cap");
});
test("VL3 a spoken report line: the voice and speed passed, length and the day's characters capped", async () => {
  const bucket = mem(), x = fakeXai({ body: { audio: "QUJD", content_type: "audio/mpeg" } });
  const r = await voiceTtsRoute(post({ text: "Sign-in fix finished.", voice: "luna", speed: 1.2 }), { XAI_API_KEY: KEY, CODER_VOICE_LIMITS: "on" }, bucket, "u1", NOW, x);
  assert.deepEqual(await r.json(), { audio: "QUJD", type: "audio/mpeg" });
  assert.equal(x.calls[0].url, "https://api.x.ai/v1/tts");
  assert.deepEqual(x.calls[0].body, { text: "Sign-in fix finished.", voice_id: "luna", language: "auto", output_format: { codec: "mp3" }, speed: 1.2 });
  assert.equal((await voiceTtsRoute(post({ text: "x".repeat(601) }), { XAI_API_KEY: KEY, CODER_VOICE_LIMITS: "on" }, bucket, "u1", NOW, x)).status, 413);
  assert.equal((await voiceTtsRoute(post({ text: " " }), { XAI_API_KEY: KEY, CODER_VOICE_LIMITS: "on" }, bucket, "u1", NOW, x)).status, 400);
  await voiceTtsRoute(post({ text: "hi", voice: "nobody" }), { XAI_API_KEY: KEY, CODER_VOICE_LIMITS: "on" }, bucket, "u1", NOW, x);
  assert.equal(x.calls.at(-1).body.voice_id, "eve");
  await bucket.put(voiceLiveDayKey("u2", NOW), JSON.stringify({ ttsChars: VOICE_TTS_DAY_CHARS - 2 }));
  const n = x.calls.length;
  assert.equal((await voiceTtsRoute(post({ text: "three" }), { XAI_API_KEY: KEY, CODER_VOICE_LIMITS: "on" }, bucket, "u2", NOW, x)).status, 429);
  assert.equal(x.calls.length, n);
});
test("VL4 the voice samples: 26 voices, each made once and kept for everyone, later plays free", async () => {
  assert.equal(VOICE_IDS.length, 26);
  const bucket = mem(), x = fakeXai({ body: { audio: btoa("mp3bytes"), content_type: "audio/mpeg" } });
  const a = await (await voiceSampleRoute(post({ voice: "rex" }), { XAI_API_KEY: KEY, CODER_VOICE_LIMITS: "on" }, bucket, "u1", NOW, x)).json();
  assert.equal(a.cached, false); assert.equal(atob(a.audio), "mp3bytes");
  assert.ok(bucket.m.has(sampleKey("rex")));
  const b = await (await voiceSampleRoute(post({ voice: "rex" }), { XAI_API_KEY: KEY, CODER_VOICE_LIMITS: "on" }, bucket, "u9", NOW, x)).json();
  assert.equal(b.cached, true); assert.equal(atob(b.audio), "mp3bytes");
  assert.equal(x.calls.length, 1, "paid for once");
  assert.equal((await voiceSampleRoute(post({ voice: "../x" }), { XAI_API_KEY: KEY, CODER_VOICE_LIMITS: "on" }, bucket, "u1", NOW, x)).status, 400);
});
test("VL5 the routes are behind sign-in and CODER_USERS (after handleCoder's checks)", () => {
  const src = read("src/coder-routes.mjs");
  const at = src.indexOf('parts[0] === "voice" && parts.length === 2 && parts[1] === "session"');
  assert.ok(at > 0);
  assert.ok(src.indexOf("if (!coderAllowed(env, user))") < at, "after the CODER_USERS check");
});
test("VL6 the page: the voice's tools done as the phone's commands are; settings with switches, never tick boxes", () => {
  const js = read("public/coder.js");
  assert.match(js, /const DESKTOP_VOICE = /);
  for (const op of ["'session'", "'tts' || op === 'sample'", "'list'", "'target'", "'pickOf'", "'history'", "'start'", "'read'", "'send'", "'stop'", "'answer'", "'plan'", "'open'"]) assert.ok(js.includes("op === " + op), op);
  // (2026-12-20: no 'rename' op: the voice asks Coder to rename the chat, and Coder uses its own rename_chat.)
  assert.ok(!js.includes("op === 'rename'"));
  assert.match(js, /call\('\/voice\/session', \{ method: 'POST'/);
  // A new voice target starts from the message box's model, effort and mode; after that each chat keeps its own (the app
  // stores them, voicechat-1217.test.mjs), and the voice never changes the message box (no 'setPick' any more, 2026-12-17).
  assert.match(js, /function vmPick\(\) \{[\s\S]{0,400}S\.pick[\s\S]{0,200}nlModeNow\(\)/);
  assert.ok(!js.includes("op === 'setPick'"));
  // (changed 2026-12-19: the voice view is the app) only Always connected is left: no on/off, no voice key.
  const html = js.slice(js.indexOf("function vmodeSetHTML"), js.indexOf("function vmodeSetWire"));
  const boxes = html.match(/type="checkbox"[^>]*>/g) || [];
  assert.equal(boxes.length, 1);
  for (const b of boxes) assert.match(b, /class="cd-switch" role="switch"/);
  assert.doesNotMatch(html, /Double Shift|Hold a key to talk/); assert.match(html, /Always connected/);
  assert.doesNotMatch(html, /Claude|Anthropic/);
  assert.match(js, /only\('voice'\) \? '<div class=\"cd-set-genpart\">' \+ voiceSetHTML\(\) \+ vmodeSetHTML\(\) \+ '<\/div>'/); // (Computer control was between them, 2026-12-17; moved to the voice view 2026-12-20: computer-1217.test.mjs CC6)
  // What the voice model sends is its own wording, not typed by the person: a "!" in it never runs as a shell command.
  const send = js.slice(js.indexOf("if (op === 'send') {"), js.indexOf("if (op === 'send') {") + 1600);
  assert.ok(send.includes("localSend(text, { auto: true, voicePick: turn, voice: true })") && send.includes("ltBgTurn(id, { text, ...turn, voice: true })"));
  assert.doesNotMatch(send, /typed: true/);
  // An approval by voice (owner, 2026-12-17): Yes is the card's one-time allow, No a plain No, anything else a No with the
  // person's words, as the chat card's "No, and tell Coder what to do differently" sends them. Never "always".
  const ans = js.slice(js.indexOf("if (op === 'answer') {"), js.indexOf("if (op === 'plan')"));
  assert.match(ans, /ch === 'allow_once' \? 'yes' : 'no'/);
  assert.match(ans, /ch === 'deny_with_instruction' \? String\(a\.instruction/);
  assert.doesNotMatch(ans, /'always'/);
  const va = js.slice(js.indexOf("async function vmAnswer("), js.indexOf("async function vmDo("));
  assert.match(va, /S\.permNotes = \{ \.\.\.\(S\.permNotes \|\| \{\}\), \[c\.pid\]: comment \|\| '' \}; await answerPerm\(c\.pid, choice\)/);
  assert.match(va, /x !== 'no' && x !== 'claudeDir'/);
  assert.doesNotMatch(js.slice(js.indexOf("function vmWatch("), js.indexOf("async function vmFolder(")), /kind: 'cards'/);
});
test("VL7 xAI answers /v1/tts with the raw audio bytes (found live, 2026-12-18): a sample and a spoken line are made from them", async () => {
  const bytes = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0]);
  const calls = [];
  const raw = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return new Response(bytes, { status: 200, headers: { "content-type": "audio/mpeg" } }); };
  const bucket = mem();
  const t = await voiceTtsRoute(post({ text: "Done.", voice: "eve" }), { XAI_API_KEY: KEY, CODER_VOICE_LIMITS: "on" }, bucket, "u1", NOW, raw);
  assert.equal(t.status, 200);
  assert.deepEqual(await t.json(), { audio: Buffer.from(bytes).toString("base64"), type: "audio/mpeg" });
  const s = await voiceSampleRoute(post({ voice: "rex" }), { XAI_API_KEY: KEY, CODER_VOICE_LIMITS: "on" }, bucket, "u1", NOW, raw);
  assert.equal(s.status, 200); const sj = await s.json(); assert.equal(sj.audio, Buffer.from(bytes).toString("base64")); assert.equal(sj.cached, false);
  const again = await voiceSampleRoute(post({ voice: "rex" }), { XAI_API_KEY: KEY, CODER_VOICE_LIMITS: "on" }, bucket, "u1", NOW, raw);
  assert.equal((await again.json()).cached, true, "kept for everyone");
  const empty = async () => new Response(new Uint8Array(0), { status: 200, headers: { "content-type": "audio/mpeg" } });
  assert.equal((await voiceSampleRoute(post({ voice: "leo" }), { XAI_API_KEY: KEY, CODER_VOICE_LIMITS: "on" }, bucket, "u1", NOW, empty)).status, 502, "no audio is an error, not a silent sample");
});
test("VL8 no voice limits for now (owner, 2026-12-18): with CODER_VOICE_LIMITS unset nothing is refused, no maxSeconds, use is still counted", async () => {
  const bucket = mem();
  await bucket.put(voiceLiveDayKey("u1", NOW), JSON.stringify({ sessions: VOICE_SESSIONS_DAY, ttsChars: VOICE_TTS_DAY_CHARS }));
  const x = fakeXai({ body: { value: "v", audio: "QUJD", content_type: "audio/mpeg" } });
  const r = await voiceSessionRoute(post(), { XAI_API_KEY: KEY }, bucket, "u1", NOW, x);
  assert.equal(r.status, 200, "past the old cap, still given"); assert.equal("maxSeconds" in (await r.json()), false);
  assert.equal((await voiceTtsRoute(post({ text: "Done." }), { XAI_API_KEY: KEY }, bucket, "u1", NOW, x)).status, 200);
  const day = JSON.parse(await (await bucket.get(voiceLiveDayKey("u1", NOW))).text());
  assert.equal(day.sessions, VOICE_SESSIONS_DAY + 1, "still counted, for later");
});
