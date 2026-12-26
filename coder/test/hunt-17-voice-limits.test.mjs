// EVERY LIMIT AND PARAMETER OF THE VOICE'S ROUTES AND RULES (bug hunt, 2026-12-26): missing, empty, wrong type, smallest, largest, at
// the limit, one over, far over. The AI and the voice service are stand-ins: no paid call.
import test from "node:test";
import assert from "node:assert/strict";
import { transcribeRoute, VOICE_DAY_SECONDS, VOICE_MAX_BYTES, voiceDayKey, countedSeconds } from "../src/coder-voice.mjs";
import { voicePass, voiceTtsRoute, voiceSampleRoute, voiceLiveDayKey, VOICE_TTS_MAX, VOICE_TTS_DAY_CHARS, VOICE_SESSIONS_DAY, VOICE_MINUTES_DAY, VOICE_CONNECTION_SECONDS } from "../src/coder-voice-live.mjs";
import { mateVoiceRoute, cleanLines, talkKey, TALK_MAX_MS, TALK_GONE_MS, LINES_MAX, LINE_CHARS } from "../src/gloopy-voice.mjs";
await import("../public/coder-voice.js"); await import("../public/mate-voice-logic.js"); const CV = globalThis.CoderVoice, L = globalThis.MateVoiceLogic;
const NOW = Date.UTC(2026, 11, 26, 9);
const mem = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k), json: async () => JSON.parse(m.get(k)) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : "bytes"); return { etag: "x" }; }, async delete(k) { m.delete(k); }, async list() { return { objects: [], truncated: false }; } }; };
const listen = async (q, { n = 4000, type = "audio/webm", env = {}, bucket = mem(), text = "hi" } = {}) => {
  let calls = 0, got = null; const url = new URL("https://x.dev/api/coder/transcribe"); for (const [k, v] of Object.entries(q)) url.searchParams.set(k, v);
  const r = await transcribeRoute(new Request(url, { method: "POST", headers: type ? { "content-type": type } : {}, body: new Uint8Array(n).fill(7) }), { AI: { run: async (_m, i) => { calls++; got = i; return { text }; } }, ...env }, bucket, "u1", url, NOW);
  return { status: r.status, body: await r.json(), calls, got, bucket };
};

test("H17-L1 dictation's length, size, type and id: each at its limit, over it, missing and wrong", async () => {
  for (const s of ["1", "0.2", "600", "605"]) assert.equal((await listen({ s })).status, 200, "s=" + s);
  for (const s of ["606", "1e9"]) { const r = await listen({ s }); assert.equal(r.status, 413, "s=" + s); assert.match(r.body.error, /10 minutes at most/); assert.equal(r.calls, 0); }
  for (const s of ["", "0", "-5", "abc", "NaN", "Infinity"]) { const r = await listen({ s }); assert.equal(r.status, 400, "s=" + s); assert.equal(r.calls, 0); }
  assert.equal((await listen({})).status, 400, "no length");
  for (const [n, st] of [[0, 400], [199, 400], [200, 200], [VOICE_MAX_BYTES, 200], [VOICE_MAX_BYTES + 1, 413]]) assert.equal((await listen({ s: "5" }, { n })).status, st, n + " bytes");
  for (const [t, st] of [["audio/webm;codecs=opus", 200], ["audio/mp4", 200], ["AUDIO/OGG", 200], ["audio/x-m4a", 200], ["video/webm", 400], ["", 400], ["audio/webmx", 400]]) assert.equal((await listen({ s: "5" }, { type: t })).status, st, t);
  for (const [r, st] of [["a".repeat(8), 200], ["a".repeat(32), 200], ["a".repeat(7), 400], ["a".repeat(33), 400], ["ABCDEFGH", 400], ["../../../x", 400]]) assert.equal((await listen({ s: "5", r })).status, st, "r=" + r);
  assert.equal((await listen({ s: "5", interim: "1" })).status, 400, "a live update without its recording");
  for (const [l, want] of [["", "en"], ["JA", "ja"], ["xx", "en"], ["pt", "pt"], ["ja-JP", "en"]]) assert.equal((await listen({ s: "5", lang: l })).got.language, want, "lang=" + l);
  assert.equal(countedSeconds(-4, 0), 0); assert.equal(countedSeconds("x", 8001), 3);
});
test("H17-L2 dictation's day, with the limits switched on: exactly full is fine, one second over is said, nothing is asked of the AI", async () => {
  const env = { CODER_VOICE_LIMITS: "on" }, at = async (used, s) => { const bucket = mem(); await bucket.put(voiceDayKey("u1", NOW), JSON.stringify({ seconds: used })); return listen({ s: String(s) }, { env, bucket }); };
  assert.equal((await at(VOICE_DAY_SECONDS - 5, 5)).status, 200); const r = await at(VOICE_DAY_SECONDS - 5, 6); assert.equal(r.status, 429); assert.equal(r.calls, 0); assert.match(r.body.error, /60 minutes/);
});
test("H17-L3 ten minutes of quick talk come back whole: nothing of it is cut", async () => {
  const words = Array.from({ length: 2400 }, (_, i) => "word" + i).join(" "); assert.ok(words.length > 15000);
  assert.equal((await listen({ s: "600" }, { text: words })).body.text, words);
});
test("H17-L4 the page never says a recording is longer than ten minutes: one that stopped late (a sleeping tab) is still transcribed", async () => {
  const real = [globalThis.MediaRecorder, Date.now, globalThis.navigator], root = globalThis; let t = 1_000_000, mr = null;
  root.MediaRecorder = class { static isTypeSupported() { return true; } constructor() { mr = this; this.state = "inactive"; this.mimeType = "audio/webm"; } start() { this.state = "recording"; this.ondataavailable({ data: new Blob([new Uint8Array(3000)]) }); } stop() { this.state = "inactive"; this.onstop(); } };
  Object.defineProperty(root, "navigator", { value: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }) } }, configurable: true }); Date.now = () => t;
  try { const rec = CV.recorder(null, {}); await rec.start(); t += 11 * 60_000; assert.ok(rec.snapshot().seconds <= 605); assert.ok((await rec.stop()).seconds <= 605); assert.ok(mr); } finally { root.MediaRecorder = real[0]; Date.now = real[1]; Object.defineProperty(root, "navigator", { value: real[2], configurable: true }); }
});
test("H17-L5 spoken lines and samples: length, voice, speed and the day, at the limit and over", async () => {
  let last = null; const x = async (_u, i) => { last = JSON.parse(i.body); return new Response(JSON.stringify({ audio: "QUJD" })); }, env = { XAI_API_KEY: "test", CODER_VOICE_LIMITS: "on" };
  const say = async (b, bucket = mem()) => (await voiceTtsRoute(new Request("https://x.dev/", { method: "POST", body: typeof b === "string" ? b : JSON.stringify(b) }), env, bucket, "u1", NOW, x)).status;
  assert.equal(await say({ text: "x".repeat(VOICE_TTS_MAX) }), 200); assert.equal(await say({ text: "x".repeat(VOICE_TTS_MAX + 1) }), 413); for (const b of [{}, { text: "" }, { text: "  " }, "not json", "null"]) assert.equal(await say(b), 400);
  for (const [s, want] of [[0.7, 0.7], [1.5, 1.5], [0.1, 0.7], [9, 1.5], [-1, 0.7], ["fast", undefined], [undefined, undefined], [1, undefined]]) { await say({ text: "a", speed: s }); assert.equal(last.speed, want, "speed " + s); }
  for (const v of [undefined, "", "Eve", 5, "nobody"]) { await say({ text: "a", voice: v }); assert.equal(last.voice_id, "eve"); }
  const day = async (n, len) => { const b = mem(); await b.put(voiceLiveDayKey("u1", NOW), JSON.stringify({ ttsChars: n })); return say({ text: "x".repeat(len) }, b); };
  assert.equal(await day(VOICE_TTS_DAY_CHARS - 10, 10), 200); assert.equal(await day(VOICE_TTS_DAY_CHARS - 10, 11), 429);
  for (const v of ["", "EVE", "../x", "eve "]) assert.equal((await voiceSampleRoute(new Request("https://x.dev/", { method: "POST", body: JSON.stringify({ voice: v }) }), env, mem(), "u1", NOW, x)).status, 400, "voice " + v);
});
test("H17-L6 a pass for the line: the day's lines and minutes, the last one given and the next refused before anything is asked for", async () => {
  let n = 0; const x = async () => { n++; return new Response(JSON.stringify({ value: "v" })); }, env = { XAI_API_KEY: "test", CODER_VOICE_LIMITS: "on" };
  const at = async (d) => { const b = mem(); await b.put(voiceLiveDayKey("u1", NOW), JSON.stringify(d)); return (await voicePass(env, b, "u1", {}, NOW, x)).status; };
  assert.equal(await at({ sessions: VOICE_SESSIONS_DAY - 1 }), 200); assert.equal(await at({ sessions: VOICE_SESSIONS_DAY }), 429);
  assert.equal(await at({ seconds: VOICE_MINUTES_DAY * 60 - VOICE_CONNECTION_SECONDS }), 200); assert.equal(await at({ seconds: VOICE_MINUTES_DAY * 60 - VOICE_CONNECTION_SECONDS + 1 }), 429); assert.equal(n, 2);
});
test("H17-L7 a Mate's voice chat: every field missing, wrong and at its limit; the hour and the minute and a half without a sign, to the moment", async () => {
  const env = { XAI_API_KEY: "test" }, x = async () => new Response(JSON.stringify({ value: "v" })), b = mem(), T1 = "t" + "a".repeat(8), T2 = "t" + "b".repeat(40), M = "gloopy-main";
  const go = async (body, now = NOW) => { const r = await mateVoiceRoute(new Request("https://x.dev/v", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }), env, b, "u1", now, x); return [r.status, await r.json()]; };
  for (const q of ["", "null", "[]", "5", {}, { op: "start" }, { op: "fly", talk: T1 }, { op: "start", talk: "t" + "a".repeat(7), mate: M }, { op: "start", talk: "t" + "a".repeat(41), mate: M }, { op: "start", talk: 5, mate: M }, { op: "start", talk: T1 }, { op: "start", talk: T1, mate: "x" }, { op: "start", talk: T1, mate: "gloopy-chat-0123456789a" }, { op: "start", talk: T1, mate: "local-abc" }]) assert.equal((await go(q))[0], 400, JSON.stringify(q));
  assert.equal((await go({ op: "start", talk: T1, mate: "gloopy-chat-0123456789ab", name: "n".repeat(500) }))[0], 200); assert.ok(JSON.parse(b.m.get(talkKey("u1"))).name.length <= 40);
  assert.equal((await go({ op: "start", talk: T2, mate: M }, NOW + TALK_GONE_MS - 1))[0], 409); assert.equal((await go({ op: "start", talk: T2, mate: M, take: "yes" }, NOW + 5))[0], 409, "only a true takes it over"); assert.equal((await go({ op: "start", talk: T2, mate: M }, NOW + TALK_GONE_MS))[0], 200, "not heard of: gone");
  const from = NOW + TALK_GONE_MS; assert.equal((await go({ op: "line", talk: T2 }, from + TALK_MAX_MS - 1))[0], 200); const o = await go({ op: "line", talk: T2 }, from + TALK_MAX_MS); assert.equal(o[0], 410); assert.match(o[1].error, /an hour/); assert.equal((await go({ op: "beat", talk: T1 }))[1].over, "moved");
});
test("H17-L8 what was said: every odd shape is left out, a time out of reach becomes now, a request's lines and a line's length", () => {
  for (const l of [null, undefined, "x", {}, 5, [null, 5, {}, { lid: "abcdef" }, { lid: "abcdef", text: 5 }, { lid: "abc", text: "a" }, { lid: "a".repeat(41), text: "a" }, { lid: "ABCDEF", text: "a" }, { lid: "abcdef", text: " \u0000 " }]]) assert.deepEqual(cleanLines(l, NOW), []);
  const at = (t) => cleanLines([{ lid: "abcdef", text: "a", at: t }], NOW)[0].at; assert.equal(at(NOW - 5), NOW - 5); assert.equal(at(NOW + 60_000), NOW + 60_000); for (const t of [NOW + 60_001, NOW - TALK_MAX_MS * 2, "x", null]) assert.equal(at(t), NOW);
  assert.equal(cleanLines(Array.from({ length: 60 }, (_, i) => ({ lid: "line" + 1000 + i, text: "a" })), NOW).length, LINES_MAX); assert.equal(cleanLines([{ lid: "abcdef", text: "é".repeat(LINE_CHARS + 5) }], NOW)[0].text.length, LINE_CHARS);
});
test("H17-L9 long words said to a Mate go to it whole, and are kept in the chat in pieces the server takes", () => {
  const long = Array.from({ length: 1500 }, (_, i) => "word" + i).join(" "); assert.ok(long.length > LINE_CHARS * 2);
  assert.ok(L.taskText(long, "Do it").startsWith(long), "the task"); const p = L.pieces({ lid: "labc123", who: "you", text: long, at: NOW });
  assert.equal(p.map((l) => l.text).join(" "), long); assert.equal(cleanLines(p, NOW).map((l) => l.text).join(" "), long); assert.equal(p[0].lid, "labc123");
  assert.equal(L.pieces({ lid: "labc123", text: "x".repeat(LINE_CHARS) }).length, 1); const q = L.pieces({ lid: "labc123", text: "x".repeat(LINE_CHARS + 1) }); assert.deepEqual(q.map((l) => l.text.length), [LINE_CHARS, 1]);
});
test("H17-L10 a Mate's sound: what is not a voice, a language or a speed becomes one that is", () => {
  for (const s of [null, undefined, {}, { voice: "nobody", lang: "xx", speed: "fast" }, { voice: 5, lang: null, speed: NaN }]) assert.deepEqual(L.soundOf({ sound: s }), L.soundOf({}));
  for (const [v, want] of [[0.7, 0.7], [1.5, 1.5]]) assert.equal(L.soundOf({ sound: { speed: v } }).speed, want);
  for (const v of [0.69, 1.51, -1, 99]) { const n = L.soundOf({ sound: { speed: v } }).speed; assert.ok(n >= 0.7 && n <= 1.5, v + " → " + n); }
});
test("H17-L11 dictation's settings: wrong values fall back, each language by its code, its name and a longer code; ten minutes; the three-word rule", () => {
  assert.deepEqual(CV.settings({ getItem: () => "{bad" }), { enabled: false, mode: "hold", autoSubmit: false, language: "en", languageSet: "" }); const s = CV.settings({ getItem: () => JSON.stringify({ enabled: "yes", mode: "loud", autoSubmit: 1, language: 5 }) }); assert.deepEqual([s.enabled, s.mode, s.autoSubmit, s.language], [false, "hold", false, "en"]);
  for (const [c, n] of CV.LANGS) for (const v of [c, n, n.toUpperCase(), c + "-XX"]) assert.equal(CV.langCode(v), c, v); assert.equal(CV.langCode("xx"), "");
  assert.equal(CV.MAX_MS, 600_000); for (const [t, n] of [["", 0], ["one two", 2], ["one two three", 3], [null, 0]]) assert.equal(CV.wordCount(t), n);
  assert.equal(CV.clock(0), "0:00"); assert.equal(CV.clock(600_000), "10:00"); assert.equal(CV.clock("x"), "0:00");
});
