// VOICE DICTATION (owner-approved, 2026-12-01): Claude Code's /voice, on the page. The page records the microphone and sends the
// finished recording here; Cloudflare Workers AI's Whisper (@cf/openai/whisper-large-v3-turbo, through the Worker's AI binding)
// turns it into text, which the page puts in the message box at the cursor. Nothing is sent to Coder or Gloopy by this.
// THE AUDIO IS NEVER LOGGED OR STORED: it lives only in this request. What is kept is how many seconds each account used
// today (coder/<uid>/voice/<day>.json), for the daily cap.

export const VOICE_MODEL = "@cf/openai/whisper-large-v3-turbo";
/** One recording at most: 10 minutes (Claude Code's tap-mode limit, "dictation stopped at its 10m limit"). */
export const VOICE_MAX_SECONDS = 600;
/** And at most this many bytes (Opus at the page's 32 kbit/s is about 2.4 MB for 10 minutes). */
export const VOICE_MAX_BYTES = 4_000_000;
/** Each account's daily allowance, in seconds of audio (60 minutes: about $0.03 a day at most). */
export const VOICE_DAY_SECONDS = 3600;
/** Claude Code's supported dictation languages (code.claude.com/docs/en/voice-dictation, "Supported dictation languages"). */
export const VOICE_LANGS = Object.freeze(["cs", "da", "nl", "en", "fr", "de", "el", "hi", "id", "it", "ja", "ko", "no", "pl", "pt", "ru", "es", "sv", "tr", "uk"]);
const AUDIO_TYPES = /^audio\/(webm|ogg|mp4|mpeg|wav|x-wav|aac|x-m4a)(;.*)?$/i;

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
export const voiceDayKey = (uid, now = Date.now()) => "coder/" + uid + "/voice/" + new Date(now).toISOString().slice(0, 10) + ".json";

function toBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/**
 * POST /api/coder/transcribe?s=<seconds>&lang=<code>: the recording's own bytes (audio/webm, audio/mp4…), from a signed-in
 * account in CODER_USERS (checked by handleCoder before this). Answers `{ text }`; `{ error }` with 400/413/429/503 otherwise.
 */
export async function transcribeRoute(request, env, bucket, uid, url, now = Date.now()) {
  if (request.method !== "POST") return json({ error: "POST the recording." }, 405);
  if (!env.AI || typeof env.AI.run !== "function") return json({ error: "Voice dictation is not set up on this server yet." }, 503);
  const type = String(request.headers.get("content-type") || "");
  if (!AUDIO_TYPES.test(type)) return json({ error: "That is not a recording." }, 400);
  const told = Number(request.headers.get("content-length") || 0);
  if (told > VOICE_MAX_BYTES) return json({ error: "That recording is too long (10 minutes at most)." }, 413);
  const secs = Math.ceil(Number(url.searchParams.get("s")));
  if (!Number.isFinite(secs) || secs < 1) return json({ error: "No audio detected from microphone" }, 400);
  if (secs > VOICE_MAX_SECONDS + 5) return json({ error: "That recording is too long (10 minutes at most)." }, 413);
  const raw = String(url.searchParams.get("lang") || "en").toLowerCase();
  const lang = VOICE_LANGS.includes(raw) ? raw : "en";

  // TODAY'S CAP, before any paid call.
  const key = voiceDayKey(uid, now);
  let used = 0;
  try { const o = await bucket.get(key); if (o) used = Number((await o.json()).seconds) || 0; } catch { used = 0; }
  if (used + secs > VOICE_DAY_SECONDS) return json({ error: "Voice dictation has reached today's limit (" + Math.round(VOICE_DAY_SECONDS / 60) + " minutes). It starts again tomorrow (UTC).", limit: true }, 429);

  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > VOICE_MAX_BYTES) return json({ error: "That recording is too long (10 minutes at most)." }, 413);
  if (bytes.length < 200) return json({ error: "No audio detected from microphone" }, 400);

  // Counted before the call, so a failing call cannot be repeated past the cap.
  await bucket.put(key, JSON.stringify({ seconds: used + secs }), { httpMetadata: { contentType: "application/json" } }).catch(() => {});
  let out;
  try {
    out = await env.AI.run(VOICE_MODEL, { audio: toBase64(bytes), language: lang, task: "transcribe", vad_filter: true });
  } catch {
    // (Never the audio, nor the service's message, which could echo it.)
    return json({ error: "Voice connection failed" }, 502);
  }
  const text = String((out && out.text) || "").replace(/\s+/g, " ").trim().slice(0, 10000);
  return json({ text, language: lang });
}
