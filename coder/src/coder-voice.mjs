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
/** NO DICTATION LIMIT A DAY FOR NOW (owner, 2026-12-18: "no limit per day rn"): still counted; the Worker variable
 * CODER_VOICE_LIMITS = "on" brings the VOICE_DAY_SECONDS cap back, as for voice mode (coder-voice-live.mjs). */
const dayCapOn = (env) => String((env && env.CODER_VOICE_LIMITS) || "").toLowerCase() === "on";
/**
 * THE SECONDS COUNTED ARE AT LEAST WHAT THE BYTES HOLD (2026-12-18): the page says how long its recording is (?s=), and the
 * count used to take that alone. Now it is at least the recording's size at the page's own recording rate (32 kbit/s, 4,000
 * bytes a second, coder-voice.js audioBitsPerSecond), so a recording is never counted as shorter than its bytes allow. (At
 * 16 kbit/s a true 32 kbit/s recording would be counted twice over, and a 10-minute one refused.)
 */
export const VOICE_BYTES_PER_SECOND = 4000;
export const countedSeconds = (claimed, bytes) => Math.max(Math.ceil(Number(claimed) || 0), Math.ceil((Number(bytes) || 0) / VOICE_BYTES_PER_SECOND));
/** Claude Code's supported dictation languages (code.claude.com/docs/en/voice-dictation, "Supported dictation languages"). */
export const VOICE_LANGS = Object.freeze(["cs", "da", "nl", "en", "fr", "de", "el", "hi", "id", "it", "ja", "ko", "no", "pl", "pt", "ru", "es", "sv", "tr", "uk"]);
/** The most text one recording gives back: far over what ten minutes of the quickest talk hold (10,000 cut the end off). */
const TEXT_MAX = 60_000;
const AUDIO_TYPES = /^audio\/(webm|ogg|mp4|mpeg|wav|x-wav|aac|x-m4a)(;.*)?$/i;

import { bodyUpTo } from "./host-cloud.mjs";
import { updateJson, StoreError, STORE_TROUBLE } from "./coder-store.mjs";
import { hold, stopWords } from "./plan-meter.mjs";
import { DICTATION_SECOND } from "./plan-config.mjs";

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
export const voiceDayKey = (uid, now = Date.now()) => "coder/" + uid + "/voice/" + new Date(now).toISOString().slice(0, 10) + ".json";

function toBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/**
 * POST /api/coder/transcribe?s=<seconds>&lang=<code>[&r=<recording id>[&interim=1]]: the recording's own bytes (audio/webm, audio/mp4…), from a signed-in
 * account in CODER_USERS (checked by handleCoder before this). Answers `{ text }`; `{ error }` with 400/413/429/503 otherwise.
 */
export async function transcribeRoute(request, env, bucket, uid, url, now = Date.now(), ctx = undefined) {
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

  // ONE RECORDING, COUNTED ONCE (2026-12-12): with `r` (the recording's id) only the seconds not yet counted for it are added, so
  // the live words' calls (`interim=1`, each sending the audio so far) and the final call never count the same second twice.
  const rid = String(url.searchParams.get("r") || "");
  const interim = url.searchParams.get("interim") === "1";
  if (rid && !/^[a-z0-9]{8,32}$/.test(rid)) return json({ error: "That recording id is not valid." }, 400);
  if (interim && !rid) return json({ error: "A live update needs its recording id." }, 400);

  const bytes = await bodyUpTo(request, VOICE_MAX_BYTES);
  if (!bytes) return json({ error: "That recording is too long (10 minutes at most)." }, 413);
  if (bytes.length < 200) return json({ error: "No audio detected from microphone" }, 400);
  const counted = countedSeconds(secs, bytes.length);

  // TODAY'S CAP, before any paid call, counted before the call so a failing call cannot be repeated past the cap. The count is
  // changed on the record as it is now, with a conditional write (coder-store.mjs updateJson), so recordings sent at the same
  // moment can't each see room under the cap; when it can't be read or written, nothing is transcribed (503), never free.
  const key = voiceDayKey(uid, now);
  let over = false, fresh = counted;
  try {
    await updateJson(bucket, key, (d) => {
      const cur = d && typeof d === "object" ? d : {};
      const used = Number(cur.seconds) || 0;
      const recs = cur.recs && typeof cur.recs === "object" ? cur.recs : {};
      const before = rid ? Number(recs[rid]) || 0 : 0;
      const add = Math.max(0, counted - before);
      fresh = add;
      over = dayCapOn(env) && used + add > VOICE_DAY_SECONDS;
      if (over) return undefined;
      const rec = {};
      if (rid) { for (const k of Object.keys(recs).filter((k) => k !== rid).slice(-49)) rec[k] = recs[k]; rec[rid] = Math.max(before, counted); }
      return rid || Object.keys(recs).length ? { seconds: used + add, recs: rid ? rec : recs } : { seconds: used + add };
    });
  } catch (e) {
    if (e instanceof StoreError) { if (dayCapOn(env)) return json({ error: STORE_TROUBLE, retry: true }, 503); }
    else throw e;
  }
  if (over) return json({ error: "Voice dictation has reached today's limit (" + Math.round(VOICE_DAY_SECONDS / 60) + " minutes). It starts again tomorrow (UTC).", limit: true }, 429);
  // (Counted for the plan too, the whole recording each time: every live update has all of it read again. plan-meter.mjs.)
  const plan = await hold(env, uid, { est: counted * DICTATION_SECOND, turn: rid && fresh < counted ? "say/" + rid : "", who: "voice", ctx });
  if (plan.stop) return json({ error: stopWords(plan.stop), plan: plan.stop }, 402);
  if (plan.down) return json({ error: STORE_TROUBLE, retry: true }, 503);
  let out;
  try {
    out = await env.AI.run(VOICE_MODEL, { audio: toBase64(bytes), language: lang, task: "transcribe", vad_filter: true });
    await plan.close(null);
  } catch {
    await plan.close(0);
    // (Never the audio, nor the service's message, which could echo it.)
    return json({ error: "Voice connection failed" }, 502);
  }
  const text = String((out && out.text) || "").replace(/\s+/g, " ").trim().slice(0, TEXT_MAX);
  return json({ text, language: lang, ...(interim ? { interim: true } : {}) });
}
