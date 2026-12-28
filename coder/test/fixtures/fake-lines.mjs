// A PRETEND PHONE SERVICE, LIVE VOICE AND MEETING SERVICE (2026-12-25) for Mate's calls and meetings: nothing leaves this computer, nothing is paid.
import { twilioSignature } from "../../src/gloopy-phone.mjs";
import { sleep } from "./cloud-rig.mjs";

/** Two ends of a WebSocket, as Cloudflare's WebSocketPair. */
export class SocketPair {
  constructor() { const a = new End(), b = new End(); a.other = b; b.other = a; this[0] = a; this[1] = b; }
}
class End {
  constructor() { this.on = { message: [], close: [], error: [] }; this.open = true; }
  accept() {}
  addEventListener(k, f) { this.on[k].push(f); }
  send(data) { if (!this.open) throw new Error("closed"); const o = this.other; queueMicrotask(() => { if (o.open) for (const f of o.on.message) f({ data }); }); }
  close(code) { if (!this.open) return; this.open = false; const o = this.other; o.open = false; queueMicrotask(() => { for (const f of [...o.on.close, ...this.on.close]) f({ code }); }); }
}
export const TOKEN = "practice-token", SID = "AC" + "a".repeat(32), FROM = "+14155550100", WH = "whsec_" + Buffer.from("practice-secret").toString("base64");
export const PHONE_ENV = { MATE_LINES: "on", CALLS_ON: "on", CALLS_USERS: "me@x.y", TWILIO_ACCOUNT_SID: SID, TWILIO_AUTH_TOKEN: TOKEN, TWILIO_NUMBER: FROM, XAI_API_KEY: "practice", CODER_PUBLIC_URL: "https://coder.test" };
export const MEET_ENV = { MATE_LINES: "on", MEETINGS_ON: "on", MEETINGS_USERS: "me@x.y", RECALL_API_KEY: "practice", RECALL_WEBHOOK_SECRET: WH, RECALL_REGION: "us-west-2", CODER_PUBLIC_URL: "https://coder.test" };

process.env.MATE_LINES = "on"; // (the machine's side: phone calls and meetings are not offered without it, 2026-12-28)
/**
 * The services, in front of `real` (a fetch): `f.fetch`. f.calls: each call placed, { to, stream, state, twiml, sid }; f.posts: every request
 * to them; f.voices: each voice line opened, its own end with `.got` (what was sent to it) and `.say(event)`. f.refuse: the phone service's
 * refusal, { status, code }. f.guests: bots by id; f.none: how many times no guest is free.
 */
export function fakeLines(real = async () => new Response("{}", { status: 404 })) {
  const f = { calls: [], posts: [], voices: [], guests: new Map(), refuse: null, none: 0, noVoice: false, silent: false };
  // (A call that ends closes its socket, as the phone service does.)
  const phones = new Map(), hang = (sid) => { const p = phones.get(sid); if (p) p.close(); };
  let n = 0;
  f.fetch = async (u, o = {}) => {
    const url = new URL(String(u));
    if (url.hostname === "api.twilio.com") {
      const form = Object.fromEntries(new URLSearchParams(o.body)); f.posts.push({ path: url.pathname, form, auth: (o.headers || {}).authorization });
      if (url.pathname.endsWith("/Calls.json")) {
        if (f.refuse) return Response.json({ code: f.refuse.code }, { status: f.refuse.status });
        const sid = "CA" + String(++n).padStart(32, "0"); f.calls.push({ to: form.To, form, stream: /<Stream url="([^"]+)"/.exec(form.Twiml)[1], state: form.StatusCallback, sid });
        return Response.json({ sid }, { status: 201 });
      }
      if (form.Status === "completed") hang(url.pathname.split("/").at(-1).replace(".json", ""));
      return Response.json({ ok: true });
    }
    if (url.hostname === "api.x.ai") {
      if (f.noVoice) return new Response("no", { status: 500 });
      const pair = new SocketPair(), me = pair[0]; me.got = []; me.auth = o.headers.authorization; me.say = (e) => me.send(JSON.stringify(e));
      me.on.message.push(({ data }) => { const m = JSON.parse(data); me.got.push(m); if (m.type === "session.update" && !f.silent) me.say({ type: "session.updated" }); });
      f.voices.push(me); return { status: 101, webSocket: pair[1] };
    }
    if (url.hostname.endsWith(".recall.ai")) {
      const body = o.body ? JSON.parse(o.body) : null; f.posts.push({ path: o.method + " " + url.pathname, body, host: url.hostname, auth: o.headers.authorization });
      if (o.method === "POST" && url.pathname === "/api/v1/bot/") {
        if (f.none > 0) { f.none--; return Response.json({ code: "adhoc" }, { status: 507 }); }
        const id = "bot-" + String(++n).padStart(8, "0"); f.guests.set(id, { id, body, status_changes: [] }); return Response.json({ id }, { status: 201 });
      }
      const id = url.pathname.split("/")[4], g = f.guests.get(id); if (!g) return Response.json({}, { status: 404 });
      if (o.method === "DELETE") { f.guests.delete(id); return new Response(null, { status: 204 }); }
      if (url.pathname.endsWith("/leave_call/")) { f.stage(id, "call_ended", "bot_received_leave_call"); f.stage(id, "done"); return Response.json({}); }
      return Response.json(g);
    }
    return real(u, o);
  };
  f.stage = (id, code, sub = null, at = Date.now()) => f.guests.get(id).status_changes.push({ code, sub_code: sub, created_at: new Date(at).toISOString() });
  /** Somebody answers: the phone service opens its socket. `go(path, init)`: a request to the Worker. → the phone's own end, or the refusal. */
  f.answer = async (r, c = f.calls.at(-1), { sig = null, url = c.stream } = {}) => {
    const http = url.replace(/^wss/, "https"), headers = { upgrade: "websocket", "x-twilio-signature": sig === null ? await twilioSignature(TOKEN, url) : sig };
    const res = await r.raw(new Request(http, { headers })); if (!res.phone) return res;
    const p = res.phone; phones.set(c.sid, p); p.got = []; p.on.message.push(({ data }) => { const m = JSON.parse(data); p.got.push(m); if (m.event === "mark" && !p.deaf) p.send(JSON.stringify({ event: "mark", mark: m.mark })); });
    p.send(JSON.stringify({ event: "start", start: { streamSid: "MZ1", callSid: c.sid } })); await sleep(10); return p;
  };
  /** The phone service's news of a call that ended. */
  f.over = async (r, status = "completed", seconds = 65, c = f.calls.at(-1), { sig = null } = {}) => {
    const form = { CallSid: c.sid, CallStatus: status, CallDuration: String(seconds) }; if (sig === null) hang(c.sid);
    return r.raw(new Request(c.state, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "x-twilio-signature": sig === null ? await twilioSignature(TOKEN, c.state, form) : sig }, body: new URLSearchParams(form).toString() }));
  };
  /** Words said in a meeting, signed as the meeting service does. */
  f.words = async (r, id, who, text, t, { mid = "msg_" + ++n, secret = WH, url = f.guests.get(id).body.recording_config.realtime_endpoints[0].url } = {}) => {
    const body = JSON.stringify({ event: "transcript.data", data: { data: { words: text.split(" ").map((w, i) => ({ text: w, start_timestamp: { relative: t + i / 10 } })), participant: { id: 1, name: who } }, bot: { id } } }), at = String(Math.floor(Date.now() / 1000));
    const key = await crypto.subtle.importKey("raw", Buffer.from(secret.slice(6), "base64"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const sig = Buffer.from(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(mid + "." + at + "." + body))).toString("base64");
    return r.raw(new Request(url, { method: "POST", headers: { "webhook-id": mid, "webhook-timestamp": at, "webhook-signature": "v1," + sig, "content-type": "application/json" }, body }));
  };
  return f;
}
/** The voice says a line; the other side says one; it uses a tool. */
export const mateSays = (v, text) => { v.say({ type: "response.output_audio.delta", delta: "AAAA" }); v.say({ type: "response.output_audio_transcript.delta", delta: text.slice(0, 5) }); v.say({ type: "response.output_audio_transcript.done", transcript: text }); v.say({ type: "response.done" }); };
export const theySay = (v, id, text) => { v.say({ type: "input_audio_buffer.speech_started" }); v.say({ type: "conversation.item.input_audio_transcription.completed", item_id: id, transcript: text }); };
export const uses = (v, name, args) => { v.say({ type: "response.function_call_arguments.done", name, call_id: "k" + name, arguments: JSON.stringify(args) }); v.say({ type: "response.done" }); };
