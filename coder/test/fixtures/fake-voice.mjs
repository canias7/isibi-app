// A STAND-IN FOR THE LIVE VOICE, for a Mate's voice chat in a real browser: no network, no model, no paid call. `voice(page, g)` puts a
// made-up line (window.WebSocket) and a microphone the test speaks into on the page, and answers the server's part from memory.
// `window.__v`: sent (all the page sent), down(msg), say(words, o) the person's words, reply(words, o) the voice's, mic(on), kill().
const INIT = `(() => {
  const V = window.__v = { socks: [], sent: [], n: 0, noMic: '', stuck: false, tracks: [], asked: 0 };
  const Real = window.WebSocket;
  window.WebSocket = class { constructor(url, p) { this.url = url; this.p = p; this.readyState = 0; V.socks.push(this); setTimeout(() => { if (V.dead) { this.readyState = 3; if (this.onclose) this.onclose({}); return; } this.readyState = 1; if (this.onopen) this.onopen({}); }, 5); }
    send(t) { const m = JSON.parse(t); if (m.type !== 'input_audio_buffer.append') V.sent.push(m); else V.heard = (V.heard || 0) + 1; if (m.type === 'session.update' && !V.stuck) setTimeout(() => { V.down({ type: 'conversation.created', conversation: { id: 'conv-1' } }); V.down({ type: 'session.updated' }); }, 5); if (m.type === 'response.create' && V.auto) setTimeout(() => V.auto(m), 10); }
    close() { this.readyState = 3; } };
  window.WebSocket.OPEN = 1;
  V.sock = () => V.socks[V.socks.length - 1]; V.live = () => { const s = V.sock(); return !!s && s.readyState === 1; };
  V.down = (m) => { const s = V.sock(); if (s && s.onmessage && s.readyState === 1) s.onmessage({ data: JSON.stringify(m) }); };
  V.kill = () => { const s = V.sock(); s.readyState = 3; if (s.onclose) s.onclose({}); };
  const pcm = (ms) => { const n = 24 * ms, u = new Uint8Array(n * 2), d = new DataView(u.buffer); for (let i = 0; i < n; i++) d.setInt16(i * 2, Math.sin(i / 9) * 9000, true); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
  V.start = () => V.down({ type: 'input_audio_buffer.speech_started' });
  V.say = (words, o) => { const id = 'u' + ++V.n; if (!o || !o.started) V.start(); V.down({ type: 'input_audio_buffer.speech_stopped' }); V.down({ type: 'input_audio_buffer.committed', item_id: id }); V.down({ type: 'conversation.item.input_audio_transcription.completed', item_id: id, transcript: words }); return id; };
  V.reply = (words, o = {}) => { const r = 'r' + ++V.n, it = 'a' + V.n; V.down({ type: 'response.created', response: { id: r } });
    if (words) { V.down({ type: 'response.output_audio_transcript.delta', response_id: r, item_id: it, delta: words }); V.down({ type: 'response.output_audio.delta', response_id: r, item_id: it, delta: pcm(o.ms || 60) }); }
    for (const c of o.calls || []) V.down({ type: 'response.function_call_arguments.done', response_id: r, call_id: 'c' + ++V.n, name: c[0], arguments: JSON.stringify(c[1] || {}) });
    if (!o.open) V.down({ type: 'response.done', response: { id: r, status: 'completed' } }); return r; };
  V.done = (r, status) => V.down({ type: 'response.done', response: { id: r, status: status || 'completed' } });
  // (The browser fetches a worklet's file past the test's made-up site: it is read through the page and given as a blob.)
  const add = AudioWorklet.prototype.addModule; AudioWorklet.prototype.addModule = async function (u) { try { const t = await (await fetch(u)).text(); return await add.call(this, URL.createObjectURL(new Blob([t], { type: 'text/javascript' }))); } catch (e) { V.err = String(e); throw e; } };
  let ctx = null, gain = null;
  navigator.mediaDevices.getUserMedia = async () => { V.asked++; if (V.noMic) throw new DOMException('no', V.noMic); if (!ctx) { ctx = new AudioContext(); gain = ctx.createGain(); gain.gain.value = 0; const o = ctx.createOscillator(); o.frequency.value = 300; o.connect(gain); o.start(); } const d = ctx.createMediaStreamDestination(); gain.connect(d); V.tracks.push(d.stream.getTracks()[0]); return d.stream; };
  V.mic = (on) => { gain.gain.value = on ? 0.4 : 0; };
})()`;
/** → { posts of the voice, lines kept, talk } ; `s.fail`: what "line" answers instead; `s.busy`: another window's talk. */
export async function voice(p, g, times = {}) {
  const s = { ops: [], lines: [], off: false, busy: "", over: null, fail: null, messages: [], approve: [], state: null, stops: 0, samples: [] };
  await p.addInitScript(INIT); await p.evaluate(INIT); await p.evaluate((t) => { window.gfMateVoiceTimes = t; }, times);
  await p.route("**/api/coder/voice/**", async (r) => {
    const b = r.request().postDataJSON() || {}, say = (body, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }).catch(() => {});
    if (r.request().url().endsWith("/sample")) { s.samples.push(b.voice); return say(s.sample || { error: "Voice mode is not set up on this server yet." }, s.sample ? 200 : 503); }
    s.ops.push(b);
    if (s.off) return say({ error: "Voice chat isn’t set up yet.", off: true }, 503);
    if (b.op === "start") return s.busy && !b.take ? say({ error: "busy", busy: true, name: s.busy }, 409) : say({ ok: true, limits: { max: 3600000, quiet: 600000 } });
    if (s.over && b.op !== "end") return say({ error: s.over, over: "moved" }, 410);
    if (b.op === "line") return s.fail ? say(...s.fail) : say({ token: "pass-1", url: "wss://api.x.ai/v1/realtime?model=grok-voice-3.0" });
    return say({ ok: true });
  });
  // (The Mate's own part: a message starts its work, which goes on until the test ends it.)
  const was = g.answer;
  g.answer = (m, path, b) => {
    const [, root, id, act] = path.split("/"), c = g.chats.find((x) => x.id === id); if (root !== "projects" || !c) return was ? was(m, path, b) : null;
    const evs = (g.events[id] = g.events[id] || []);
    if (act === "voice") { s.lines.push(...b.lines); for (const l of b.lines) evs.push({ type: l.who === "mate" ? "text" : "user", text: l.text, at: l.at, voice: true, lid: l.lid }); return { body: { ok: true, project: c }, status: 200 }; }
    if (act === "message") { if (s.refuse) return { body: { error: s.refuse }, status: 500 }; s.messages.push(b); evs.push({ type: "user", text: b.text, at: Date.now() }); Object.assign(c, { status: "running", pending: null, turn: c.turn + 1 }); return { body: { ok: true, project: c }, status: 200 }; }
    if (act === "approve") { s.approve.push(b); if (s.byHand && b.by === "voice") return { body: { error: "Answer this one on the screen.", byHand: true }, status: 409 }; return { body: { ok: true, project: c, said: (b.decision === "deny" ? "Denied: " : "Allowed: ") + c.pending.step }, status: 200 }; }
    if (act === "stop") { s.stops++; evs.push({ type: "stopped", at: Date.now() }); c.status = "idle"; return { body: { ok: true, project: c }, status: 200 }; }
    return was ? was(m, path, b) : null;
  };
  /** Its work ends: with words, or on a card. */
  s.ends = (id, evs, o = {}) => { const c = g.chats.find((x) => x.id === id); (g.events[id] = g.events[id] || []).push(...evs.map((e) => ({ at: Date.now(), ...e }))); Object.assign(c, { status: "idle", pending: null, ...o }); };
  return s;
}
