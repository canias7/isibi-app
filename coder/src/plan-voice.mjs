// VOICE MODE'S TALK, COUNTED (2026-12-25). Without plans the desktop app talks to the AI's voice straight from the person's
// computer, with a short key, so this server never learns how long a talk was. With plans on, the talk goes through here: the
// app gets a pass for this address instead of a key, and each minute of the open line is counted as it goes (and each text
// sent into it), so a talk can be neither free nor longer than the plan. Nothing said is read or kept: sound and words are
// handed on as they come; only the kind of each message from the app is looked at.
import { placeShut } from "./team-place.mjs";
import { accountBlocked, BLOCKED_WORDS } from "./coder-account-scope.mjs";
import { VOICE_MINUTE, VOICE_TEXT, SEARCH_TICKS, plansOn } from "./plan-config.mjs";
import { hold, stopWords } from "./plan-meter.mjs";

export const VOICE_LINE_PATH = "/api/coder/voice/line";
export const VOICE_PASS_MS = 2 * 60 * 1000;
const UPSTREAM = "https://api.x.ai/v1/realtime", PROTO = "xai-client-secret.";
/** A line's longest life (the app opens a new one, with the talk so far, well before). */
export const VOICE_LINE_MAX_MS = 35 * 60 * 1000;
const enc = new TextEncoder();
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function sign(env, words) {
  const raw = String((env && env.CODER_TOKEN_KEY) || "");
  if (raw.length < 32) return "";
  const k = await crypto.subtle.importKey("raw", enc.encode("coder-voice-line-v1|" + raw), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64(await crypto.subtle.sign("HMAC", k, enc.encode(words)));
}
const same = (a, b) => { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };

/** What the app is given in place of the AI's key: { token, url }, good for two minutes, for this account and model. */
export async function voicePass(env, uid, model, now = Date.now()) {
  const words = uid + "." + (now + VOICE_PASS_MS) + "." + model, mark = await sign(env, words);
  if (!mark) return null;
  return { token: b64(enc.encode(words)) + "." + mark, url: String(env.CODER_PUBLIC_URL || "https://coder.gofarther.dev").replace(/\/+$/, "").replace(/^http/, "ws") + VOICE_LINE_PATH + "?model=" + encodeURIComponent(model) };
}
export async function readPass(env, token, now = Date.now()) {
  const m = /^([\w-]{10,400})\.([\w-]{43})$/.exec(String(token || ""));
  if (!m) return null;
  let words = ""; try { words = atob(m[1].replace(/-/g, "+").replace(/_/g, "/")); } catch { return null; }
  const mark = await sign(env, words), p = /^([\w-]{1,100})\.(\d{13})\.([\w.-]{1,60})$/.exec(words);
  if (!mark || !p || !same(mark, m[2]) || Number(p[2]) <= now || (await placeShut(env, p[1]))) return null;
  return { uid: p[1], model: p[3] };
}

/** Counts one talk: `start()` before the line opens, `said(kind)` for what passes, `end()` once it is over. `onStop(words)`: the plan is used up. */
export function talkMeter(env, uid, { ctx, onStop, now = () => Date.now(), step = 60_000, timer = setInterval, untimer = clearInterval }) {
  let h = null, from = 0, extra = 0, tick = null, over = false, queue = Promise.resolve();
  const turn = "talk/" + crypto.randomUUID();
  const cost = () => Math.round(((now() - from) / 60_000) * VOICE_MINUTE) + extra;
  const next = async () => {
    const got = await hold(env, uid, { est: VOICE_MINUTE, turn, who: "voice", ctx });
    if (got.stop || got.down) return got;
    h = got; from = now(); extra = 0;
    return null;
  };
  const roll = () => (queue = queue.then(async () => {
    if (over) return;
    await h.close(cost()); h = null;
    // (Blocked while talking: the line ends within the minute. A read that fails cuts nobody off.)
    if (await accountBlocked(env, uid).catch(() => false)) return void onStop(BLOCKED_WORDS);
    const no = await next();
    if (no && !over) onStop(no.stop ? stopWords(no.stop) : "Voice was cut off. Try again.");
  }).catch(() => { if (!over) onStop("Voice was cut off. Try again."); }));
  return {
    async start() { const no = await next(); if (!no) tick = timer(roll, step); return no; },
    said(kind) { if (kind === "text") extra += VOICE_TEXT; if (kind === "search") extra += SEARCH_TICKS; },
    roll,
    end() { if (over) return queue; over = true; if (tick) untimer(tick); return (queue = queue.then(async () => { if (h) await h.close(cost()); h = null; })); },
  };
}

const no = (error, status) => new Response(JSON.stringify({ error }), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
/** GET /api/coder/voice/line (a WebSocket), with the pass in its protocol, as the AI's own line takes its key. */
export async function voiceLine(request, env, ctx, { fetchFn = fetch, pair = () => new WebSocketPair(), upgraded = (ws, proto) => new Response(null, { status: 101, webSocket: ws, headers: { "sec-websocket-protocol": proto } }) } = {}) {
  if (!plansOn(env)) return no("not found", 404);
  if (String(request.headers.get("upgrade") || "").toLowerCase() !== "websocket") return no("a voice line is a WebSocket", 426);
  const proto = String(request.headers.get("sec-websocket-protocol") || "").split(",").map((x) => x.trim()).find((x) => x.startsWith(PROTO)) || "";
  const who = await readPass(env, proto.slice(PROTO.length));
  if (!who) return no("this voice pass has ended", 403);
  const conv = new URL(request.url).searchParams.get("conversation_id") || "";
  const pipes = pair(), app = pipes[0], here = pipes[1];
  let ai = null, shut = false;
  const close = (code, why) => {
    if (shut) return; shut = true; clearTimeout(limit);
    meter.end();
    for (const w of [here, ai]) { try { w && w.close(code, why); } catch { /* closed already */ } }
  };
  const meter = talkMeter(env, who.uid, { ctx, onStop: (why) => close(4402, why.slice(0, 120)) });
  const stop = await meter.start();
  if (stop) return no(stop.stop ? stopWords(stop.stop) : "Voice couldn't connect. Try again.", stop.stop ? 402 : 503);
  let r;
  try { r = await fetchFn(UPSTREAM + "?model=" + encodeURIComponent(who.model) + (/^[\w.:-]{1,200}$/.test(conv) ? "&conversation_id=" + encodeURIComponent(conv) : ""), { headers: { upgrade: "websocket", authorization: "Bearer " + String(env.XAI_API_KEY || "") } }); } catch { r = null; }
  ai = r && r.webSocket;
  const limit = setTimeout(() => close(1000, "a new line, please"), VOICE_LINE_MAX_MS);
  if (!ai) { shut = true; clearTimeout(limit); await meter.end(); return no("Voice couldn't connect. Try again.", 502); }
  ai.accept(); here.accept();
  here.addEventListener("message", (e) => {
    if (shut) return;
    // (Text put into the talk is billed by the piece; sound by the minute.)
    if (typeof e.data === "string" && e.data.length < 200_000 && /"type"\s*:\s*"input_text"/.test(e.data)) meter.said("text");
    try { ai.send(e.data); } catch { close(1011, "the line dropped"); }
  });
  ai.addEventListener("message", (e) => {
    if (shut) return;
    if (typeof e.data === "string" && /^\{[^{]{0,300}"type"\s*:\s*"response\.web_search_call\.completed"/.test(e.data)) meter.said("search");
    try { here.send(e.data); } catch { close(1011, "the line dropped"); }
  });
  const gone = (e) => close(e && e.code >= 1000 && e.code < 5000 && ![1005, 1006, 1015].includes(e.code) ? e.code : 1011, "");
  for (const w of [here, ai]) { w.addEventListener("close", gone); w.addEventListener("error", () => close(1011, "")); }
  return upgraded(app, proto);
}
