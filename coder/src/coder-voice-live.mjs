// VOICE MODE'S PAID LINE, KEPT ON THIS SERVER'S SIDE (owner, 2026-12-17; coder/desktop/voice.js). The desktop app's voice
// mode talks to xAI's Grok Voice (speech to speech, wss://api.x.ai/v1/realtime) straight from the person's computer, but the
// xAI key never goes there: this route asks xAI for a client secret that lives a short time and is good for starting one
// connection (POST /v1/realtime/client_secrets, "Short-lived tokens for client-side apps"), and hands only that out.
// Also: a short spoken line for a report (POST /v1/tts), and the voice list's ▶ samples, kept in the bucket once made so each
// voice's sample is paid for once.
// Behind sign-in and CODER_USERS (handleCoder checks them before this). Each account has a daily cap on new connections, on
// voice minutes and on spoken characters, counted before any paid call. Nothing said is kept here.
//
// THE DAY'S COUNTS ARE KEPT SAFELY (2026-12-18): each count is changed on the record as it is now, with a conditional write
// (coder-store.mjs updateJson), so requests made at the same moment can't each see room under a cap. When the record can't be
// read or written, nothing paid is started: the answer is "storage is having trouble, try again" (503), never a free pass.

import { updateJson, StoreError, STORE_TROUBLE } from "./coder-store.mjs";
import { plansOn } from "./plan-config.mjs";
import { voicePass as linePass, VOICE_PASS_MS } from "./plan-voice.mjs";

// (PINNED, owner 2026-12-17: grok-voice-3.0, not the alias grok-voice-latest, which xAI may point at a newer model.)
export const VOICE_LIVE_MODEL = "grok-voice-3.0";
export const VOICE_LIVE_MODELS = Object.freeze(["grok-voice-3.0"]);
export const VOICE_LIVE_URL = "wss://api.x.ai/v1/realtime";
/** How long a client secret lives: long enough to open one connection, no more. */
export const VOICE_SECRET_SECONDS = 120;
/** Each account's new connections a day (each one starts when the person starts talking). */
export const VOICE_SESSIONS_DAY = 400;
/** Each account's spoken characters a day for report lines (about 25 minutes of speech). */
export const VOICE_TTS_DAY_CHARS = 20_000;
export const VOICE_TTS_MAX = 600;
/**
 * VOICE MINUTES A DAY (2026-12-18). A client secret only opens a connection; how long the connection then runs is up to the
 * app, and the Worker never sees it. So the simplest count that bounds what a day can cost: each new connection is counted as
 * VOICE_CONNECTION_SECONDS, the longest one connection may run, and is handed out with that as `maxSeconds` (the app closes
 * the line by then and opens a new one, with a summary of the talk so far, as it already does after a quiet spell). Once the
 * day's VOICE_MINUTES_DAY are used, no new connection is given until the next day (UTC). A connection that ends sooner is
 * still counted whole: the count errs on the side of spending less.
 */
export const VOICE_CONNECTION_SECONDS = 300;
/**
 * NO VOICE LIMITS FOR NOW (owner, 2026-12-18: "i dont want voice limit … later on i will add limits on usage"). Use is still
 * counted per account and day (so limits can be turned on later), but no cap refuses a connection, a spoken line or a sample,
 * no connection is given a maxSeconds, and a count that can't be stored doesn't stop anyone. Setting the Worker
 * variable CODER_VOICE_LIMITS to "on" brings back the caps above (connections, minutes, spoken characters).
 */
export const voiceLimitsOn = (env) => String((env && env.CODER_VOICE_LIMITS) || "").toLowerCase() === "on";
export const VOICE_MINUTES_DAY = 240;
/** xAI's built-in voices (the owner's list, 2026-12-17), as ids. */
export const VOICE_IDS = Object.freeze(["eve", "ara", "rex", "leo", "sal", "carina", "zagan", "helix", "orion", "luna", "iris", "altair", "zenith", "perseus", "helios", "lux", "kepler", "rigel", "cosmo", "celeste", "ursa", "sirius", "lumen", "castor", "naksh", "atlas"]);
export const SAMPLE_TEXT = "Hi, I'm your Go Farther voice. Tell me what to work on, and I'll keep you posted.";
/** Where a voice's sample is kept, shared by every account (it is the same words for everyone). */
export const sampleKey = (voice) => "coder-shared/voice-samples/v1/" + voice + ".mp3";
export const voiceLiveDayKey = (uid, now = Date.now()) => "coder/" + uid + "/voice-live/" + new Date(now).toISOString().slice(0, 10) + ".json";

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
function toBase64(bytes) { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
function fromBase64(b64) { const bin = atob(String(b64 || "")); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }

/**
 * Adds `add` ({ field: amount }) to the account's counts for the day, only if every field stays within `caps`. → "ok", "limit"
 * (a cap would be passed; nothing added) or "down" (storage failed; nothing paid may start).
 */
async function count(bucket, uid, now, add, caps) {
  let over = false;
  try {
    await updateJson(bucket, voiceLiveDayKey(uid, now), (d) => {
      const cur = d && typeof d === "object" ? d : {};
      over = Object.keys(add).some((f) => (Number(cur[f]) || 0) + add[f] > caps[f]);
      if (over) return undefined;
      const next = { ...cur };
      for (const f of Object.keys(add)) next[f] = (Number(cur[f]) || 0) + add[f];
      return next;
    });
  } catch (e) { if (e instanceof StoreError) return "down"; throw e; }
  return over ? "limit" : "ok";
}
const storeDown = () => json({ error: STORE_TROUBLE, retry: true }, 503);
async function body(request) { try { const b = await request.json(); return b && typeof b === "object" ? b : {}; } catch { return {}; } }

/**
 * POST /api/coder/voice/session { model? } → { token, expiresAt, url, model, maxSeconds }: a client secret for one connection,
 * which the app closes within maxSeconds.
 */
export async function voiceSessionRoute(request, env, bucket, uid, now = Date.now(), fetchFn = fetch) {
  if (request.method !== "POST") return json({ error: "POST to start a voice connection." }, 405);
  return voicePass(env, bucket, uid, await body(request), now, fetchFn);
}
/** The pass itself, for every live voice in the app (a Mate's too: gloopy-voice.mjs), counted in the same day's counts. */
export async function voicePass(env, bucket, uid, b = {}, now = Date.now(), fetchFn = fetch) {
  const key = String((env && env.XAI_API_KEY) || "");
  if (!key) return json({ error: "Voice mode is not set up on this server yet." }, 503);
  const model = VOICE_LIVE_MODELS.includes(b.model) ? b.model : VOICE_LIVE_MODEL;
  const c = await count(bucket, uid, now, { sessions: 1, seconds: VOICE_CONNECTION_SECONDS }, (voiceLimitsOn(env) ? { sessions: VOICE_SESSIONS_DAY, seconds: VOICE_MINUTES_DAY * 60 } : {}));
  if (c === "down" && voiceLimitsOn(env)) return storeDown();
  if (c === "limit") return json({ error: "Voice mode has reached today's limit. It starts again tomorrow (UTC).", limit: true }, 429);
  // (WITH PLANS ON the line goes through this server, which counts it, src/plan-voice.mjs. An app that can't yet, says so: `line`.)
  if (plansOn(env)) {
    if (b.line !== true) return json({ error: "Update the desktop app to talk: this version can't use voice any more." }, 426);
    const pass = await linePass(env, uid, model, now);
    return pass ? json({ ...pass, expiresAt: Math.floor((now + VOICE_PASS_MS) / 1000), model, ...(voiceLimitsOn(env) ? { maxSeconds: VOICE_CONNECTION_SECONDS } : {}) }) : json({ error: "Voice mode is not set up on this server yet." }, 503);
  }
  let r;
  try {
    r = await fetchFn("https://api.x.ai/v1/realtime/client_secrets", { method: "POST", headers: { authorization: "Bearer " + key, "content-type": "application/json" }, body: JSON.stringify({ expires_after: { seconds: VOICE_SECRET_SECONDS }, session: { model } }) });
  } catch { return json({ error: "Voice couldn't connect. Try again." }, 502); }
  const j = await r.json().catch(() => null);
  const value = j && (typeof j.value === "string" ? j.value : j.client_secret && typeof j.client_secret.value === "string" ? j.client_secret.value : "");
  // (Never xAI's own message: it is not for the person, and it never holds the key, but it is not passed on either.)
  if (!r.ok || !value) return json({ error: "Voice couldn't connect. Try again." }, 502);
  const exp = Number(j.expires_at || (j.client_secret && j.client_secret.expires_at)) || Math.floor(now / 1000) + VOICE_SECRET_SECONDS;
  return json({ token: value, expiresAt: exp, url: VOICE_LIVE_URL + "?model=" + encodeURIComponent(model), model, ...(voiceLimitsOn(env) ? { maxSeconds: VOICE_CONNECTION_SECONDS } : {}) });
}

async function tts(env, fetchFn, { text, voice, speed }) {
  const r = await fetchFn("https://api.x.ai/v1/tts", { method: "POST", headers: { authorization: "Bearer " + String(env.XAI_API_KEY), "content-type": "application/json" }, body: JSON.stringify({ text, voice_id: voice, language: "auto", output_format: { codec: "mp3" }, ...(speed && speed !== 1 ? { speed } : {}) }) });
  if (!r.ok) return null;
  // (xAI answers /v1/tts with the raw audio bytes, content-type audio/mpeg (docs.x.ai, text to speech); a JSON body with base64
  //  "audio" is still understood. It was only the JSON form before, so every ▶ sample and spoken report said it couldn't be made. 2026-12-18.)
  const ct = String((r.headers && r.headers.get && r.headers.get("content-type")) || "");
  if (/^audio\//i.test(ct) && typeof r.arrayBuffer === "function") {
    const bytes = new Uint8Array(await r.arrayBuffer());
    return bytes.length ? { audio: toBase64(bytes), type: ct.split(";")[0].trim() } : null;
  }
  const j = await r.json().catch(() => null);
  if (!j || typeof j.audio !== "string" || !j.audio) return null;
  return { audio: j.audio, type: typeof j.content_type === "string" && /^audio\//.test(j.content_type) ? j.content_type : "audio/mpeg" };
}

/** POST /api/coder/voice/tts { text, voice, speed } → { audio (base64), type }: one short spoken report line. */
export async function voiceTtsRoute(request, env, bucket, uid, now = Date.now(), fetchFn = fetch) {
  if (request.method !== "POST") return json({ error: "POST the words." }, 405);
  if (!env || !env.XAI_API_KEY) return json({ error: "Voice mode is not set up on this server yet." }, 503);
  const b = await body(request);
  const text = String(b.text || "").replace(/\s+/g, " ").trim();
  if (!text) return json({ error: "Nothing to say." }, 400);
  if (text.length > VOICE_TTS_MAX) return json({ error: "That is too long to say." }, 413);
  const voice = VOICE_IDS.includes(b.voice) ? b.voice : "eve";
  const sp = Number(b.speed); const speed = Number.isFinite(sp) ? Math.min(1.5, Math.max(0.7, sp)) : 1;
  const c = await count(bucket, uid, now, { ttsChars: text.length }, (voiceLimitsOn(env) ? { ttsChars: VOICE_TTS_DAY_CHARS } : {}));
  if (c === "down" && voiceLimitsOn(env)) return storeDown();
  if (c === "limit") return json({ error: "Spoken reports have reached today's limit.", limit: true }, 429);
  let out = null;
  try { out = await tts(env, fetchFn, { text, voice, speed }); } catch { out = null; }
  return out ? json(out) : json({ error: "That couldn't be spoken." }, 502);
}

/**
 * POST /api/coder/voice/sample { voice } → { audio, type, cached }: the voice list's ▶. Made once per voice and kept in the
 * bucket for everyone; each later play is free. Counted against the account's spoken characters only when it is made.
 */
export async function voiceSampleRoute(request, env, bucket, uid, now = Date.now(), fetchFn = fetch) {
  if (request.method !== "POST" && request.method !== "GET") return json({ error: "Ask for a voice." }, 405);
  const b = request.method === "POST" ? await body(request) : {};
  const voice = String(b.voice || new URL(request.url).searchParams.get("voice") || "");
  if (!VOICE_IDS.includes(voice)) return json({ error: "There is no such voice." }, 400);
  try { const o = await bucket.get(sampleKey(voice)); if (o) return json({ audio: toBase64(new Uint8Array(await o.arrayBuffer())), type: "audio/mpeg", cached: true }); } catch { /* make it */ }
  if (!env || !env.XAI_API_KEY) return json({ error: "Voice mode is not set up on this server yet." }, 503);
  const c = await count(bucket, uid, now, { ttsChars: SAMPLE_TEXT.length }, (voiceLimitsOn(env) ? { ttsChars: VOICE_TTS_DAY_CHARS } : {}));
  if (c === "down" && voiceLimitsOn(env)) return storeDown();
  if (c === "limit") return json({ error: "Spoken reports have reached today's limit.", limit: true }, 429);
  let out = null;
  try { out = await tts(env, fetchFn, { text: SAMPLE_TEXT, voice, speed: 1 }); } catch { out = null; }
  if (!out) return json({ error: "The sample couldn't be made." }, 502);
  await bucket.put(sampleKey(voice), fromBase64(out.audio), { httpMetadata: { contentType: out.type } }).catch(() => {});
  return json({ ...out, cached: false });
}
