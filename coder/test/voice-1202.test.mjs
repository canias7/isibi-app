// VOICE DICTATION (owner-approved, 2026-12-01): Claude Code's /voice on the page, transcribed by Workers AI Whisper through the
// Worker's AI binding. The AI binding is a stand-in here: no paid call is ever made by these tests.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { transcribeRoute, VOICE_MODEL, VOICE_DAY_SECONDS, VOICE_MAX_BYTES, VOICE_LANGS, voiceDayKey } from "../src/coder-voice.mjs";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const mem = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k), json: async () => JSON.parse(m.get(k)) } : null; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list() { return { objects: [], truncated: false }; } }; };
const ai = (text = "use the new token validation helper") => { const calls = []; return { calls, async run(model, input) { calls.push({ model, input }); return { text }; } }; };
const audio = (n = 4000) => new Uint8Array(n).fill(7);
const req = (body, { s = 3, lang = "en", type = "audio/webm" } = {}) => {
  const url = new URL("https://gofarther.dev/api/coder/transcribe?s=" + s + "&lang=" + lang);
  return { url, request: new Request(url, { method: "POST", headers: { "content-type": type }, body }) };
};

test("V1 a recording goes to Whisper (large-v3-turbo) through the AI binding and its text comes back; the audio is never kept", async () => {
  const bucket = mem(), env = { AI: ai("  use the new   token validation helper ") };
  const { url, request } = req(audio(), { s: 4, lang: "ja" });
  const r = await transcribeRoute(request, env, bucket, "u1", url, Date.UTC(2026, 11, 2, 9));
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { text: "use the new token validation helper", language: "ja" });
  assert.equal(env.AI.calls.length, 1);
  assert.equal(VOICE_MODEL, "@cf/openai/whisper-large-v3-turbo");
  assert.equal(env.AI.calls[0].model, VOICE_MODEL);
  assert.equal(env.AI.calls[0].input.language, "ja");
  assert.equal(typeof env.AI.calls[0].input.audio, "string", "base64, as the model takes it");
  // Only the day's seconds are stored: no audio, no text.
  assert.deepEqual([...bucket.m.keys()], [voiceDayKey("u1", Date.UTC(2026, 11, 2, 9))]);
  assert.deepEqual(JSON.parse(bucket.m.get("coder/u1/voice/2026-12-02.json")), { seconds: 4 });
});

test("V2 the caps: size, length, the daily allowance (before any call), a type that is not audio, and an unsupported language falls back to English", async () => {
  const bucket = mem(), env = { AI: ai(), CODER_VOICE_LIMITS: "on" };
  let x = req(audio(VOICE_MAX_BYTES + 10)); assert.equal((await transcribeRoute(x.request, env, bucket, "u2", x.url)).status, 413);
  x = req(audio(), { s: 700 }); assert.equal((await transcribeRoute(x.request, env, bucket, "u2", x.url)).status, 413);
  x = req(audio(), { s: 0 }); assert.equal((await transcribeRoute(x.request, env, bucket, "u2", x.url)).status, 400);
  x = req(audio(), { type: "text/plain" }); assert.equal((await transcribeRoute(x.request, env, bucket, "u2", x.url)).status, 400);
  x = req(audio(50)); assert.equal((await transcribeRoute(x.request, env, bucket, "u2", x.url)).status, 400, "too short to be sound");
  assert.equal(env.AI.calls.length, 0);
  const now = Date.UTC(2026, 11, 2, 9);
  await bucket.put(voiceDayKey("u2", now), JSON.stringify({ seconds: VOICE_DAY_SECONDS - 2 }));
  x = req(audio(), { s: 5 }); const r = await transcribeRoute(x.request, env, bucket, "u2", x.url, now);
  assert.equal(r.status, 429); assert.match((await r.json()).error, /today's limit/);
  assert.equal(env.AI.calls.length, 0, "no paid call past the cap");
  // (A new day starts again.)
  x = req(audio(), { s: 5, lang: "klingon" }); const r2 = await transcribeRoute(x.request, env, bucket, "u2", x.url, now + 86400000);
  assert.equal(r2.status, 200); assert.equal(env.AI.calls[0].input.language, "en");
  assert.equal(VOICE_LANGS.length, 20);
});

test("V3 errors say Claude Code's words: no binding, a failing service (never echoing it), no speech", async () => {
  let x = req(audio());
  assert.equal((await transcribeRoute(x.request, {}, mem(), "u3", x.url)).status, 503);
  x = req(audio());
  const r = await transcribeRoute(x.request, { AI: { run: async () => { throw new Error("secret detail"); } } }, mem(), "u3", x.url);
  assert.equal(r.status, 502); assert.deepEqual(await r.json(), { error: "Voice connection failed" });
  x = req(audio());
  assert.equal((await (await transcribeRoute(x.request, { AI: ai("") }, mem(), "u3", x.url)).json()).text, "");
});

test("V4 the route: signed-in accounts in CODER_USERS only", async () => {
  const R = await import("../src/coder-routes.mjs");
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_BUCKET: mem(), AI: ai("hello there") };
  const go = (who) => R.handleCoder(new Request("https://gofarther.dev/api/coder/transcribe?s=2&lang=en", { method: "POST", headers: { "content-type": "audio/webm" }, body: audio() }), env, {}, { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => who });
  assert.equal((await go(null)).status, 401);
  assert.equal((await go({ id: "u-other", email: "someone@else.z" })).status, 403);
  assert.equal(env.AI.calls.length, 0);
  const ok = await go({ id: "u-me", email: "me@x.y" });
  assert.equal(ok.status, 200); assert.equal((await ok.json()).text, "hello there");
});

test("V5 the AI binding is in the Worker's settings", () => {
  const w = read("wrangler.jsonc");
  assert.match(w, /"ai":\s*\{\s*"binding":\s*"AI"\s*\}/);
});

// ── The page's helpers (public/coder-voice.js), loaded as the page loads them. ──
function helpers(store = new Map()) {
  const localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
  const win = { localStorage, Intl };
  vm.runInNewContext(read("public/coder-voice.js"), { window: win, Intl });
  return win.CoderVoice;
}

test("V6 settings: off by default, hold mode, English; /voice, /voice hold|tap|off; language codes and names", () => {
  const V = helpers();
  assert.deepEqual(JSON.parse(JSON.stringify(V.settings())), { enabled: false, mode: "hold", autoSubmit: false, language: "en", languageSet: "" });
  let c = V.command("", V.settings()); assert.deepEqual(JSON.parse(JSON.stringify(c)), { patch: { enabled: true, mode: "hold" }, on: true });
  const st = V.save(c.patch);
  assert.equal(V.onText(st), "Turned on voice mode (hold). Hold space to record. Dictation language: en (Settings to change).");
  c = V.command("", V.settings()); assert.equal(c.patch.enabled, false, "/voice alone toggles");
  assert.equal(V.command("tap", V.settings()).patch.mode, "tap");
  assert.equal(V.command("off", V.settings()).patch.enabled, false);
  assert.ok(V.command("loud", V.settings()).error);
  assert.equal(V.langCode("japanese"), "ja"); assert.equal(V.langCode("pt-BR"), "pt"); assert.equal(V.langCode("klingon"), "");
  assert.equal(V.save({ language: "French" }).language, "fr");
  assert.equal(V.settings().language, "fr");
});

test("V7 the transcript goes in at the cursor, the cursor after it; three words is the auto-send rule", () => {
  const V = helpers();
  assert.deepEqual(JSON.parse(JSON.stringify(V.insertAt("refactor the auth middleware to ", 32, 32, "use the new token validation helper"))), { value: "refactor the auth middleware to use the new token validation helper", pos: 67 });
  assert.deepEqual(JSON.parse(JSON.stringify(V.insertAt("ab", 1, 1, "x"))), { value: "a x b", pos: 3 });
  assert.deepEqual(JSON.parse(JSON.stringify(V.insertAt("", 0, 0, "hi"))), { value: "hi", pos: 2 });
  assert.equal(V.wordCount("fix the bug"), 3); assert.equal(V.wordCount("  ok  "), 1); assert.equal(V.wordCount(""), 0);
});

test("V8 three failures within 10 seconds pause dictation until 10 seconds after the first; the microphone's errors", () => {
  const V = helpers(), f = V.failures();
  f.add(0); f.add(1000); assert.equal(f.paused(2000), false); f.add(2000); assert.equal(f.paused(3000), true); assert.equal(f.paused(10500), false);
  assert.match(V.micError({ name: "NotAllowedError" }), /^Microphone access is denied/);
  assert.match(V.micError({ name: "NotFoundError" }), /needs a microphone/);
  assert.equal(V.MAX_MS, 600000);
});

test("V9 the page: the mic button in the box of both tabs, Space's hold and tap, Esc cancels, /voice, the settings rows, the script", () => {
  const js = read("public/coder.js"), css = read("public/coder.css"), html = read("public/index.html");
  assert.match(js, /micHTML\(\) \+\s*\n\s*\/\/ \(And while a card/, "in the one composer both tabs draw");
  assert.match(js, /'<\/form>' \+ voiceLine\(\)/);
  for (const s of ["keep holding…", "listening…", "● REC · tap to send", "hold space to speak", "dictation stopped at its 10m limit", "dictation stopped: the prompt changed", "No audio detected from microphone", "No speech detected", "Voice connection failed", "Voice input is failing repeatedly and has been paused"]) assert.ok(js.includes(s), s);
  assert.match(js, /if \(voiceKey\(e, input\)\) return;/);
  assert.match(js, /input\.addEventListener\('keyup', \(e\) => voiceKeyUp\(e\)\)/);
  assert.match(js, /\/\^\\\/voice\(\?:\\s\|\$\)\/i\.test\(text\)\) \{ boxEmpty\(\); voiceCmd/);
  assert.match(js, /e\.key === 'Escape' \|\| \(e\.ctrlKey/);
  assert.match(js, /call\('\/transcribe\?s='/);
  assert.match(js, /sec\.browser\(\) \+ voiceSetHTML\(\)/, "Mate's settings");
  assert.match(js, /only\('voice'\) \? '<div class="cd-set-genpart">' \+ voiceSetHTML\(\)/, "Settings, General, Voice");
  assert.match(css, /#gfApp \.cd-mic \{/); // (the level bar's style, .cd-mic-lvl, named by no code, left on 2026-12-13)
  assert.ok(html.indexOf("/coder-voice.js") > 0 && html.indexOf("/coder-voice.js") < html.indexOf("/coder.js"));
  // Never logged: no console call in the voice code.
  assert.doesNotMatch(read("public/coder-voice.js") + read("src/coder-voice.mjs"), /console\./);
});

test("V10 the apps may use the microphone: the phone's Android and iPhone settings, the Mac's", () => {
  assert.match(read("mobile/android/app/src/main/AndroidManifest.xml"), /android\.permission\.RECORD_AUDIO/);
  assert.match(read("mobile/ios/App/App/Info.plist"), /<key>NSMicrophoneUsageDescription<\/key>\s*<string>[^<]+<\/string>/);
  assert.ok(JSON.parse(read("desktop/package.json")).build.mac.extendInfo.NSMicrophoneUsageDescription);
});
