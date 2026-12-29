// CODER'S VOICE: THE ENGINE (2026-12-17). The microphone, the sound, and the line to the voice model (xAI's Grok Voice, speech
// to speech, over a WebSocket with a token that works for one connection only). It runs in a window that is never shown
// (voice.html); the page draws the voice in Coder's message box from what this sends it 12 times a second (voice:live).
// The rules with no screen are in voice-logic.js; the app's side in voice.js and main.js.
//   - The line is connected only while someone talks (VoiceLogic.makeLine): the person starts talking, it connects and sends
//     what was said from just before; after VoiceLogic.QUIET_MS of quiet it hangs up (after VoiceLogic.ANSWER_WAIT_MS while the
//     voice waits on a question it asked, 2026-12-20). Each new connection gets a short summary of the talk so far.
//     "Always connected" keeps it up while voice mode is on.
//   - No nudges (2026-12-20): the voice talks only when the person spoke, or when a Coder report or question arrives. xAI's idle
//     timer is always off (VoiceLogic.TURN_DETECTION); an answer the app did not ask for and that no speech started (xAI's idle
//     check-in, or anything else) is cancelled and never played.
//   - Spoken progress (2026-12-18): while Coder works on what the voice sent it, a short line of what it is doing now
//     (VoiceLogic.makeProgress, progressLine, from the chat's latest step), said word for word with force_message; never
//     while someone speaks; it stops when the turn ends, on mute, on a switch, or when the person says stop (stop_updates).
//   - Mute: the microphone sends nothing and the wave goes flat; nothing connects for talking, but the AI can still speak.
//   - Reports (the picked chat only): its answer, approval or problem goes to the voice as CODER'S REPORT, material it
//     retells in a sentence or three, never reads out (VoiceLogic.retell); the line connects for it so they can answer.
//   - The talk is kept on this computer.
//   - ONE CHAT AT A TIME (2026-12-17): the voice talks in the chat open in Coder. A switch (a click, or by voice) sends the voice
//     new instructions and that chat's recent messages. Another chat that needs the person is said once, word for word, with
//     xAI's force_message.
//   - Resumption: a talk reopened within 30 minutes goes on where it was on xAI's side (?conversation_id=); otherwise the
//     app's short summary is sent.
//   - TALKED OVER (2026-12-18): when the person starts talking while an answer plays, the playback stops at once and the voice
//     model is told what was really heard (conversation.item.truncate with the ms played, VoiceLogic.interruptMessages;
//     xAI's server VAD cancels an answer still being made itself, and response.cancel follows only if it is still in progress
//     VoiceLogic.CANCEL_WAIT_MS later); late audio of that answer is dropped, and its line in the talk is
//     cut to about the heard part. A force_message line ("<chat> needs you.") is never cut.
(function () {
  "use strict";
  const L = window.VoiceLogic;
  const app = window.voiceApp || null;
  /** The tools that send the person's request to a chat (they carry the person's own words). */
  const SENDS = new Set(["send_to_chat", "start_chat"]);
  const S = {
    sentAt: {}, // (chat → when the voice last sent to it: the person's words after that go with the next message)
    open: false, settings: { voice: L.DEFAULT_VOICE, speed: 1, volume: 80, alwaysConnected: false },
    pick: {}, tools: [], muted: false, note: "", history: [], reports: [],
    level: 0, aiBusy: false, calls: 0, callsInResponse: false, loudCall: false, leakCut: new Set(),
    // (One chat at a time: the picked chat ("" is New chat), the words the voice should hear right, the picked chat's messages
    // to seed, xAI's conversation for resuming, alerts said this time.)
    target: { chat: "", title: "" }, terms: [], items: [], conv: null, said: new Set(), force: [], openedAt: 0,
    // (Talked over: the answer being made, the force_message lines' items and responses, the answers cut and what of them
    // was heard, the responses whose late audio is dropped, and each answer's words so far.)
    resp: "", forced: new Set(), forcedResp: new Set(), forceNext: 0, cut: new Map(), dropResp: new Set(), dropAnon: false, tx: new Map(),
    // (No nudges: Coder is working on what the voice sent it; our response.create sent and not yet started; the person talking
    // on xAI's side; they talked since the last answer started; xAI's idle event came; the answers cancelled as unasked.)
    coderBusy: false, progN: 0, asked: 0, inSpeech: false, spokeSinceDone: false, idleHit: false, unasked: new Set(),
    // (Waiting on its own question, 2026-12-20: the voice asked the person something (Coder's approval or plan read
    //  out, a tool's `ask` or `needs`), so the line waits L.ANSWER_WAIT_MS of quiet, not QUIET_MS.)
    awaiting: false,
  };

  // ── THE TALK, KEPT ON THIS COMPUTER ──
  let saveTimer = null;
  function saveSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(() => { if (app) app.saveHistory(S.history).catch(() => {}); }, 800); }
  function remember(who, text, item) {
    // (The voice's own words are kept as plain text, no code marks: L.plainSpeech, owner 2026-12-17.)
    const said = who === "ai" ? L.plainSpeech(text) : String(text || "");
    if (!said.trim()) return; // (a reply that was only a stray marker)
    S.history.push({ who, text: said, at: Date.now(), chat: S.target.chat, ...(item ? { item: String(item) } : {}) });
    if (S.history.length > L.TRANSCRIPT_MAX) S.history = S.history.slice(-L.TRANSCRIPT_MAX);
    saveSoon();
  }

  // This window never shows: what there is to draw goes to the message box, 12 times a second.
  let liveWas = "";
  setInterval(() => {
    if (!S.open || !app) { liveWas = ""; return; }
    const ai = outLevel(), lv = S.muted ? ai : Math.max(S.level, ai);
    const word = playing() ? "Speaking" : S.aiBusy || S.calls > 0 ? "Thinking" : S.muted ? "Muted" : "Listening";
    const last = [...S.history].reverse().find((h) => (h.who === "ai" || h.who === "person") && h.at >= S.openedAt);
    const v = { word, muted: !!S.muted, bars: L.waveBars({ t: Date.now() % 1e7, level: lv, flat: S.muted && ai < 0.01 }).map(Math.round), who: last ? last.who : "", text: last ? String(last.text).slice(0, 600) : "", note: S.note || "" };
    const k = JSON.stringify(v); if (k !== liveWas) { liveWas = k; app.live(v); }
  }, 80);

  // ── THE MICROPHONE AND THE SPEAKER ──
  const A = { ctx: null, stream: null, node: null, gain: null, an: null, nextAt: 0, sources: new Set(), vad: L.makeVad(), pre: L.makePreroll(), head: L.makePlayhead() };
  // (The audio clock, less the time the sound takes to reach the speakers: what has really been heard by now.)
  const clock = () => (A.ctx ? A.ctx.currentTime - (Number(A.ctx.outputLatency) || 0) : 0);
  async function startAudio() {
    if (A.ctx) return;
    const ctx = A.ctx = new AudioContext({ sampleRate: L.SAMPLE_RATE });
    A.gain = A.ctx.createGain(); A.gain.gain.value = L.clampVolume(S.settings.volume) / 100;
    A.an = A.ctx.createAnalyser(); A.an.fftSize = 512;
    A.gain.connect(A.an); A.an.connect(A.ctx.destination);
    // (Closed while the microphone was being asked for: what came is stopped, never left live. Audit 2026-12-18.)
    const stale = () => !S.open || A.ctx !== ctx; // (closing() stops the audio and clears A.ctx)
    try {
      // (The browser's echo cancelling and noise suppression: the AI's voice from the speakers isn't taken for the person.)
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      if (stale()) { try { stream.getTracks().forEach((t) => t.stop()); } catch (e) { /* gone */ } return; }
      A.stream = stream;
      await A.ctx.audioWorklet.addModule("voice-worklet.js");
      if (stale()) return;
      tapMic();
    } catch (e) { if (!stale()) { say("The microphone isn't available. Check that Go Farther may use it."); } }
  }
  /** The microphone in use, listened to; unplugged, another one takes its place (2026-12-26: it went on listening to nothing). */
  function tapMic() {
    if (A.node) { A.node.port.onmessage = null; A.node.disconnect(); }
    A.node = new AudioWorkletNode(A.ctx, "voice-tap");
    A.node.port.onmessage = (e) => onMic(e.data);
    A.ctx.createMediaStreamSource(A.stream).connect(A.node);
    for (const t of A.stream.getAudioTracks()) t.onended = nextMic;
    setMuted(S.muted);
  }
  const MIC_GONE = "The microphone was disconnected. Connect one to go on.";
  const micLive = () => !!A.stream && A.stream.getAudioTracks().some((t) => t.readyState === "live");
  async function nextMic() {
    const ctx = A.ctx;
    if (!S.open || !ctx || !A.stream || A.swapping || micLive()) return;
    A.swapping = true; A.vad.reset(); S.level = 0;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      if (!S.open || A.ctx !== ctx) { stream.getTracks().forEach((t) => t.stop()); return; }
      A.stream = stream; tapMic(); if (S.note === MIC_GONE) say("");
    } catch (e) { if (S.open && A.ctx === ctx) say(MIC_GONE); } finally { A.swapping = false; }
  }
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener("devicechange", nextMic);
  function stopAudio() {
    stopPlayback();
    try { if (A.stream) A.stream.getTracks().forEach((t) => { t.onended = null; t.stop(); }); } catch (e) { /* gone */ }
    try { if (A.ctx) A.ctx.close(); } catch (e) { /* gone */ }
    A.ctx = null; A.stream = null; A.node = null; A.gain = null; A.an = null; A.vad.reset(); A.pre.take(); S.level = 0;
  }
  function setMuted(on) {
    // (Muted in the middle of a sentence: a second of silence goes after it, so what was said is answered, as with a Mate.)
    if (on && !S.muted && W.ready && !W.down && (S.inSpeech || A.vad.talking())) for (let i = 0; i < 10; i++) W.send({ type: "input_audio_buffer.append", audio: b64(new Uint8Array(L.SAMPLE_RATE / 5)) });
    S.muted = !!on;
    try { if (A.stream) A.stream.getAudioTracks().forEach((t) => { t.enabled = !S.muted; }); } catch (e) { /* gone */ }
    if (S.muted) { P.stop(); S.level = 0; A.vad.reset(); A.pre.take(); }
  }
  function b64(bytes) { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
  function unb64(s) { const bin = atob(s), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
  function onMic(f32) {
    if (!S.open || S.muted) return;
    const now = Date.now();
    S.level = L.rms(f32);
    A.vad.feed(S.level, now);
    const chunk = b64(L.floatToPcm16(f32));
    // (While the line is down the microphone sends nothing to the network.)
    if (W.ready && !W.down) W.send({ type: "input_audio_buffer.append", audio: chunk });
    else A.pre.push(chunk, now, W.connecting || W.ws ? 8000 : undefined);
  }
  function play(base64, item) {
    if (!A.ctx) return;
    const f = L.pcm16ToFloat(unb64(base64));
    if (!f.length) return;
    const buf = A.ctx.createBuffer(1, f.length, L.SAMPLE_RATE);
    buf.copyToChannel(f, 0);
    const s = A.ctx.createBufferSource();
    s.buffer = buf; s.connect(A.gain);
    const at = Math.max(A.ctx.currentTime + 0.02, A.nextAt);
    s.start(at); A.nextAt = at + buf.duration;
    A.head.add(item, at, buf.duration);
    A.sources.add(s); s.onended = () => A.sources.delete(s);
  }
  function stopPlayback() { for (const s of A.sources) { try { s.stop(); } catch (e) { /* ended */ } } A.sources.clear(); A.nextAt = 0; A.head.clear(); }
  const playing = () => !!A.ctx && A.nextAt > A.ctx.currentTime;
  const outData = new Uint8Array(256);
  function outLevel() {
    if (!A.an || !playing()) return 0;
    A.an.getByteTimeDomainData(outData);
    let s = 0; for (let i = 0; i < outData.length; i++) { const v = (outData[i] - 128) / 128; s += v * v; }
    return Math.sqrt(s / outData.length);
  }
  /** ▶: a voice's sample, at the volume set. */
  async function playSample(voice) { const r = app ? await app.sample(voice).catch(() => null) : null; if (!(await playClip(r))) say((r && r.error) || "The sample couldn't be played."); }
  async function playClip(r) {
    if (!r || !r.audio) return false;
    try { const a = new Audio("data:" + (r.type || "audio/mpeg") + ";base64," + r.audio); a.volume = L.clampVolume(S.settings.volume) / 100; await a.play(); return true; } catch (e) { return false; }
  }

  // ── THE LINE TO THE VOICE MODEL ──
  /** The voice's tools that set Coder working on the picked chat. */
  const BUSY_TOOLS = new Set(["send_to_chat", "start_chat", "answer_approval", "approve_plan"]);
  // (down, tries, retryAt, retrying: the line dropped mid-call and the app is getting it back; goDown, the 200 ms tick.)
  const W = { ws: null, ready: false, connecting: false, line: L.makeLine({ alwaysConnected: false }), down: false, tries: 0, retryAt: 0, retrying: false, fails: 0, holdUntil: 0 };
  W.send = (m) => { try { if (W.ws && W.ws.readyState === 1) W.ws.send(JSON.stringify(m)); } catch (e) { /* closed */ } };
  // (Our own response.create, counted, so an answer nobody asked for is known (NO NUDGES: such an answer is cancelled). The
  //  only ones: a tool's output after the person's turn, and Coder's report to retell.)
  W.ask = (m) => { S.asked++; if (m && m.type === "response.create") S.askAt = Date.now(); W.send(m); };
  // (A response.create not yet started: a report waits for it, 4 s at most. 2026-12-18.)
  const askHeld = () => !!S.askAt && Date.now() - S.askAt < 4000;
  // (SPOKEN PROGRESS: the clock of the short updates while Coder works on what the voice sent it.)
  const P = L.makeProgress();
  // NO NUDGES: an answer nobody asked for is cancelled at once (it was just created, so it is in progress) and never played.
  function cancelUnasked(rid) {
    S.idleHit = false;
    if (!rid) { S.dropAnon = true; W.send({ type: "response.cancel" }); return; }
    S.dropResp.add(rid); S.unasked.add(rid);
    if (S.unasked.size > 50) S.unasked.delete(S.unasked.values().next().value);
    W.send({ type: "response.cancel", response_id: rid });
  }
  /** How long a line has to open. */
  const OPEN_MS = 10_000;
  async function connect() {
    if (W.ws || W.connecting) return;
    // (Offline: no token and no line asked for; it says so and waits for the computer to be online. 2026-12-20.)
    if (!navigator.onLine) { goDown(); return; }
    W.connecting = true;
    const opening = S.openedAt;
    const resume = !!(S.conv && S.conv.id && Date.now() - S.conv.at < L.RESUME_MS);
    const t = app ? await app.token(S.history, resume).catch(() => null) : null;
    W.connecting = false;
    if (!S.open || S.openedAt !== opening) { W.line.dropped(); return; } // (closed, or closed and opened again, maybe: this token's context isn't its)
    if (!t || !t.token) { W.holdUntil = Date.now() + L.retryDelay(W.fails++); W.line.lost(); say(!navigator.onLine ? L.NET_LOST : (t && t.error) || "Voice couldn't connect. Open Go Farther and sign in."); return; }
    // (RESUMPTION: within 30 minutes of the last talk, xAI's own copy of it goes on; the app's summary isn't needed.)
    // (The server's limit for one connection, maxSeconds: the line closes within it. 2026-12-18.)
    W.line.setMax(Number(t.maxSeconds) > 0 ? Number(t.maxSeconds) * 1000 : 0);
    const ws = new WebSocket(L.lineUrl(t.url, resume ? S.conv : null), ["xai-client-secret." + t.token]);
    W.ws = ws;
    // (A line that never opens is given up, as a dropped one: with somebody talking on, it was waited for without end.)
    setTimeout(() => { if (W.ws === ws && !W.ready) lineLost(); }, OPEN_MS);
    ws.onopen = () => {
      W.fails = 0; W.holdUntil = 0;
      W.heardBy = 0; W.probeBy = 0; W.wasTalking = false;
      // (Back after a drop: the app connected by itself, so the line's quiet time counts from now.)
      if (W.retrying) W.line.opened(Date.now());
      W.down = false; W.tries = 0; W.retryAt = 0; W.retrying = false;
      // (THE LOST QUESTION: asked about once, only if the person isn't already talking; if they are, they are just answered.)
      const lost = S.lostTurn; S.lostTurn = null;
      const news = S.reports.splice(0);
      // (The context comes with the token: the status board, memory notes, past talks, the talk so far kept short.)
      if (Array.isArray(t.terms)) S.terms = t.terms;
      // (NO NUDGES: the session says xAI's idle timer is off, L.sessionUpdate.)
      S.asked = 0; S.inSpeech = false; S.spokeSinceDone = false; S.idleHit = false; clearTimeout(S.cancelTimer);
      W.send(L.sessionUpdate({ voice: S.settings.voice, speed: S.settings.speed, tools: S.tools, context: String(t.context || ""), summary: t.context || resume ? "" : L.summarize(S.history), target: S.target, pick: S.pick, terms: S.terms }));
      // (HISTORY SEEDING: the picked chat's recent messages, unless xAI's resumed talk already has them.)
      if (!(resume && S.conv && S.conv.seeded === S.target.chat)) for (const it of S.items) W.send(it);
      W.seeded = S.target.chat;
      if (S.conv) S.conv.seeded = S.target.chat;
      W.ready = true;
      // (Another chat's "needs you", word for word: force_message is the turn, no response.create.)
      for (const x of S.force.splice(0)) sendForce(x);
      for (const c of A.pre.take()) W.send({ type: "input_audio_buffer.append", audio: c });
      // (CODER'S REPORT, RETOLD: the newest news as material for the voice to say in its own words, never read out.)
      if (lost && !A.vad.talking()) { askResume(lost); if (news.length) S.reports.unshift(...news); }
      else if (news.length && !A.vad.talking()) askRetell(newsOf(news));
      say("");
    };
    ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (er) { return; } onEvent(m); };
    // (Closed by itself, not by our own hang-up: mid-call, or offline, it is a dropped line: the message, and getting it back.)
    ws.onclose = () => { if (W.ws === ws) { const use = lineInUse(); W.ws = null; W.ready = false; W.line.dropped(); S.aiBusy = false; if (W.down || use || (!S.muted && !navigator.onLine)) goDown(); } };
    ws.onerror = () => { /* onclose follows */ };
  }
  function hangUp() { const ws = W.ws; W.ws = null; W.ready = false; S.aiBusy = false; try { if (ws) ws.close(); } catch (e) { /* closed */ } }
  async function onEvent(m) {
    const t = String((m && m.type) || "");
    if (t && t !== "ping") { W.heardBy = 0; W.probeBy = 0; } // (the line is alive)
    if (S.conv) S.conv.at = Date.now();
    if (t === "conversation.created") { const id = String((m.conversation && m.conversation.id) || ""); if (id && (!S.conv || S.conv.id !== id)) S.conv = { id, at: Date.now(), seeded: W.seeded || "" }; return; }
    if (t === "response.output_audio.delta" || t === "response.audio.delta") {
      const item = String(m.item_id || ""), rid = String(m.response_id || "");
      // (Late audio of an answer that was talked over is dropped: its item was cut, or its response cancelled.)
      if ((item && S.cut.has(item)) || (rid && S.dropResp.has(rid)) || (!item && !rid && S.dropAnon)) return;
      if (item && rid && S.forcedResp.has(rid)) S.forced.add(item);
      if (m.delta) play(m.delta, item);
      return;
    }
    if (t === "response.created") {
      S.aiBusy = true; S.askAt = 0; S.callsInResponse = false; S.dropAnon = false;
      S.resp = String((m.response && m.response.id) || "");
      // (The response xAI makes for a force_message line we just sent: that line is said in full, never cut.)
      if (S.retellCard !== undefined) { S.respCard = S.retellCard && S.resp ? { resp: S.resp, ...S.retellCard } : null; S.retellCard = undefined; }
      if (S.forceNext > 0) { S.forceNext--; if (S.resp) S.forcedResp.add(S.resp); }
      else if (S.asked > 0) S.asked--; // (one we asked for: a tool's output, or a report to retell)
      else if (S.spokeSinceDone && !S.idleHit) S.spokeSinceDone = false; // (the answer to what the person said)
      // (NO NUDGES, owner 2026-12-20: an answer nobody asked for and no speech started: xAI's idle check-in ("Sounds like you
      //  might've gone quiet"), or anything else unasked. Cancelled at once, never played or kept in the Transcript.)
      else cancelUnasked(S.resp);
      return;
    }
    if (/^(conversation\.item\.(added|created|done)|response\.output_item\.(added|done))$/.test(t) && m.item && m.item.type === "force_message" && m.item.id) { S.forced.add(String(m.item.id)); return; }
    // (The person's turn, waiting for its answer: kept until a finished answer, so a drop before it can bring it back.)
    if (t === "input_audio_buffer.committed") { S.pendingTurn = { text: "", at: Date.now() }; return; }
    if (t === "input_audio_buffer.speech_started") { S.lostTurn = null; S.awaiting = false; S.inSpeech = true; S.spokeSinceDone = true; S.idleHit = false; S.telling = null; talkedOver(); return; } // (the person talks over the AI: it stops)
    // (NO NUDGES: xAI's idle timer is never turned on, but if its event comes anyway (live test 2026-12-18: it fired after
    //  "off"), the silent turn's answer is cancelled and the timer is said off again.)
    if (t === "input_audio_buffer.timeout_triggered") { S.idleHit = true; W.send(L.idleOff()); return; }
    if (t === "input_audio_buffer.speech_stopped") { S.inSpeech = false; return; }
    if (t === "response.output_audio_transcript.delta" && m.item_id && typeof m.delta === "string") {
      const k = String(m.item_id); S.tx.set(k, (S.tx.get(k) || "") + m.delta); if (S.tx.size > 50) S.tx.delete(S.tx.keys().next().value);
      // (A LEAKED MARKUP BLOCK, live test 2026-12-20: after "Quiet until then." the voice went on with "<system_warning>Reminder:
      //  Do not mention ... </system_warning>". The moment its words start such a tag, its sound stops and the answer is cut.)
      if (L.leakStart(S.tx.get(k)) && !S.leakCut.has(k)) {
        S.leakCut.add(k); stopPlayback();
        const rid = S.resp; if (rid) S.dropResp.add(rid); else S.dropAnon = true;
        if (W.ready && S.aiBusy) W.send(rid ? { type: "response.cancel", response_id: rid } : { type: "response.cancel" });
      }
      return;
    }
    if (t === "response.output_audio_transcript.done" && m.transcript) {
      const item = String(m.item_id || "");
      const c = item && S.cut.get(item);
      S.tx.delete(item);
      if (c) { if (c.kept) return; const text = L.cutTranscript(c.text || m.transcript, c.heardMs, c.sentMs, !!c.partial); if (text) remember("ai", text, item); return; }
      if (m.response_id && S.unasked.has(String(m.response_id))) return; // (NO NUDGES: an unasked answer, cancelled, isn't kept)
      noteCheck(m.transcript);
      remember("ai", m.transcript, item);
      return;
    }
    if (t === "conversation.item.truncated") {
      // (If xAI sends the answer's words as cut on its side, those are what the Transcript keeps.)
      const it = m.item || {};
      const words = m.transcript || (Array.isArray(it.content) && it.content[0] && it.content[0].transcript) || "";
      // (A cut answer ends with "…", whoever cut its words: live test 2026-12-18 showed xAI's cut words replacing the line without it.)
      if (words && m.item_id) setLine(String(m.item_id), L.cutTranscript(words, 1, 1, true));
      return;
    }
    if (/^conversation\.item\.input_audio_transcription\.(completed|done)$/.test(t) && m.transcript && S.pendingTurn) S.pendingTurn.text = String(m.transcript); // (the words of the turn awaiting its answer)
    if (/^conversation\.item\.input_audio_transcription\.(completed|done)$/.test(t) && m.transcript) { remember("person", m.transcript); return; }
    if (t === "response.function_call_arguments.done") {
      if (!S.calls) S.loudCall = false;
      S.calls++; S.callsInResponse = true;
      // (stop_updates is this file's own: no more progress lines for this task. With a chat it goes to the app: that chat's
      //  "needs you" stays quiet. 2026-12-20.)
      // (THE PERSON'S OWN WORDS, 2026-12-19: with send_to_chat and start_chat, what the person said in this chat since the voice
      //  last sent to it, so Coder sees their words as well as the voice's message; L.personWords, L.addPersonWords.)
      const sendsTo = SENDS.has(m.name) ? String(S.target.chat || "") : null;
      const words = sendsTo != null ? L.personWords(S.history, { chat: sendsTo, since: Math.max(S.sentAt[sendsTo] || 0, S.openedAt || 0) }) : "";
      const out = m.name === "stop_updates" && L.quietOnly(m.arguments) ? (P.stop(), JSON.stringify({ ok: true, note: "No more updates until it finishes; its answer still comes." })) : app ? await app.tool(m.name, withHeard(m.name, m.arguments || "{}"), words).catch(() => JSON.stringify({ error: "The app didn't answer." })) : "{}";
      if (sendsTo != null && !/"error"\s*:/.test(String(out))) S.sentAt[sendsTo] = Date.now();
      remember("tool", m.name + " " + String(out).slice(0, 160));
      // (WAITING ON ITS OWN QUESTION: the answer tool ends the wait; a result that asks the person (ask, needs) starts it.)
      if (L.ANSWER_TOOLS.includes(m.name)) S.awaiting = false;
      if (L.awaitsAnswer(out)) S.awaiting = true;
      // (A waiting step the voice read itself (read_chat2) and then asks about counts as heard once that answer is said to the
      //  end, like a retold one. Live test 2026-12-18.)
      if (m.name === "read_chat2") { let rr = null; try { rr = JSON.parse(out); } catch (e) { rr = null; } if (rr && rr.waitingOn && rr.waitingOn.pid) S.retellCard = { chat: String(rr.chat || S.target.chat), pid: String(rr.waitingOn.pid) }; } // (another chat's question read out counts as heard for that chat: once switched there, the person's yes goes through. Live test 2026-12-20.)
      // (Coder now works on what the voice sent it: no check-in until its report comes back, and the progress clock starts.)
      if (BUSY_TOOLS.has(m.name) && !/"error"\s*:/.test(String(out))) { S.coderBusy = true; S.progN = 0; P.start(Date.now()); }
      if (m.name === "stop_chat2") { S.coderBusy = false; P.stop(); }
      W.send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: m.call_id, output: String(out) } });
      S.calls--;
      // (QUIET AFTER A PLAIN OK, live test 2026-12-20: after "Approving." the voice added "Quiet now, I'll speak up when it
      //  reports back". When every call of the turn was a hand-over or an answer that just came back ok, the voice already said
      //  its one line: no response.create, so it says nothing more until the report.)
      if (!L.quietOk(m.name, out)) S.loudCall = true;
      // ("When several calls occur, return all outputs before sending response.create.")
      if (!S.calls && !S.loudCall) { S.callsInResponse = false; return; }
      if (!S.calls && !S.aiBusy) { S.callsInResponse = false; W.ask({ type: "response.create" }); }
      return;
    }
    if (t === "response.done") {
      const rd = m.response || {};
      if (S.pendingTurn && L.answered(rd, S.callsInResponse) && !S.forcedResp.has(String(rd.id || ""))) S.pendingTurn = null;
      if (S.respCard && rd.id === S.respCard.resp) { if (rd.status === "completed") S.heardCard = { chat: S.respCard.chat, pid: S.respCard.pid }; S.respCard = null; }
    }
    if (t === "response.done") { S.aiBusy = false; if (!m.response || m.response.status === "completed") S.telling = null; if (S.callsInResponse && !S.calls) { S.callsInResponse = false; if (S.loudCall) W.ask({ type: "response.create" }); } return; }
    // (Cancelling an answer xAI had already finished or cancelled itself, or a cut it doesn't need, isn't a problem for the person.)
    if (t === "error" && /cancel|truncat|no active response/i.test(String((m.error && (m.error.code + " " + m.error.message)) || ""))) return;
    // (A response.create xAI refused never starts: it isn't waited for.)
    if (t === "error" && S.asked > 0 && /response/i.test(String((m.error && (m.error.code + " " + m.error.message)) || ""))) S.asked--;
    if (t === "error") say(String((m.error && m.error.message) || "The voice model had a problem.").slice(0, 160));
  }
  // TALKED OVER: stop at once, then tell the voice model what was heard (nothing extra when nothing was playing).
  // (A CLEAN INTERRUPT, live test 2026-12-20: xAI's server VAD cancels an answer still being made by itself, so our
  //  response.cancel only follows CANCEL_WAIT_MS later, and only if that same answer is still in progress.)
  function talkedOver() {
    const now = clock();
    const cut = A.head.queued(now).map((item) => ({ item, heardMs: A.head.heardMs(item, now), sentMs: A.head.sentMs(item), forced: S.forced.has(item) }));
    stopPlayback();
    const generating = S.aiBusy && !S.forcedResp.has(S.resp);
    if (generating) {
      // (Its late audio is dropped from now on, whoever cancels it.)
      const rid = S.resp;
      if (rid) S.dropResp.add(rid); else S.dropAnon = true;
      clearTimeout(S.cancelTimer);
      S.cancelTimer = setTimeout(() => { if (W.ready && S.aiBusy && S.resp === rid) W.send(rid ? { type: "response.cancel", response_id: rid } : { type: "response.cancel" }); }, L.CANCEL_WAIT_MS);
    }
    const msgs = L.interruptMessages({ cut });
    if (!msgs.length) return;
    for (const c of cut) {
      if (c.forced) continue;
      const partial = generating; // (cut while being made: its words so far are what there is)
      S.cut.set(c.item, { heardMs: c.heardMs, sentMs: c.sentMs, text: S.tx.get(c.item) || "", partial });
      if (S.cut.size > 50) S.cut.delete(S.cut.keys().next().value);
      cutLine(c.item);
      if (partial && !S.history.some((h) => h.who === "ai" && h.item === c.item)) {
        const t = L.cutTranscript(S.tx.get(c.item) || "", c.heardMs, c.sentMs, true);
        if (t) { remember("ai", t, c.item); S.cut.get(c.item).kept = true; }
      }
    }
    for (const x of msgs) W.send(x);
  }
  // (An answer's Transcript line, already kept, cut to about the part heard.)
  function cutLine(item) {
    const c = S.cut.get(item);
    const i = S.history.findIndex((h) => h.who === "ai" && h.item === item);
    if (!c || i < 0) return;
    setLine(item, L.cutTranscript(S.history[i].text, c.heardMs, c.sentMs, !!c.partial));
  }
  function setLine(item, text) {
    const i = S.history.findIndex((h) => h.who === "ai" && h.item === item);
    if (i < 0) return;
    const s = L.plainSpeech(text);
    if (s) S.history[i].text = s; else S.history.splice(i, 1);
    saveSoon();
  }
  /** The line went dead: dropped, and the person told; talking connects again (and carries on the same talk). */
  function lineLost() {
    const ws = W.ws;
    W.ws = null; W.ready = false; W.heardBy = 0; W.probeBy = 0; W.wasTalking = false; W.line.lost(); S.aiBusy = false;
    try { if (ws) ws.close(); } catch (e) { /* gone */ }
    say(L.NET_LOST);
    goDown();
  }
  // ── A LINE THAT DROPS MID-CALL (owner-approved, 2026-12-20) ──
  // NET_LOST at once; the person's unanswered turn is kept; reconnecting waits for navigator.onLine, then backs off
  // (L.retryDelay) and opens a line only if something needs one; otherwise the message just goes and talking connects.
  const lineInUse = () => S.aiBusy || playing() || S.calls > 0 || !!S.pendingTurn || (A.vad.talking() && !S.muted);
  const needsLine = () => !!S.lostTurn || S.reports.length > 0 || S.force.length > 0 || (!!S.settings.alwaysConnected && !S.muted);
  function goDown() {
    if (S.pendingTurn) { S.lostTurn = S.pendingTurn; S.pendingTurn = null; }
    // (News cut off by it is told again on the next line, twice at most.)
    const n = S.telling; S.telling = null;
    if (n && (!n.chat || n.chat === S.target.chat) && (n.again || 0) < 2) S.reports.unshift({ ...n, again: (n.again || 0) + 1 });
    W.line.lost();
    if (!W.down) { W.down = true; W.tries = 0; W.retryAt = Date.now() + L.retryDelay(0); }
    say(L.NET_LOST);
  }
  /** Online again and nothing needs a line: the message goes; the next talking connects as usual. */
  function netBack() { W.down = false; W.tries = 0; W.retryAt = 0; if (S.note === L.NET_LOST) say(""); }
  /** The computer went offline during a call: the line is dead (it would close by itself a moment later). */
  function wentOffline() {
    if (!S.open || W.down || !(W.ws || W.connecting)) return;
    const use = lineInUse();
    const ws = W.ws;
    if (ws) { W.ws = null; W.ready = false; W.heardBy = 0; W.probeBy = 0; W.wasTalking = false; S.aiBusy = false; try { ws.close(); } catch (e) { /* gone */ } }
    if (use || !S.muted) goDown(); else W.line.lost();
  }
  window.addEventListener("offline", wentOffline);
  window.addEventListener("online", () => { if (W.down) { W.tries = 0; W.retryAt = Date.now(); } });
  /** The lost question, asked once: one response.create, with the person's words. */
  function askResume(lost) { S.awaiting = true; W.ask({ type: "response.create", response: { instructions: L.resumeAsk(lost && lost.text) } }); }
  function sendForce(text) { S.forceNext++; W.send(L.forceMessage(text)); }

  // Every 200 ms: connect when the person talks, hang up after the quiet time (QUIET_MS), say news that waited.
  // (NO NUDGES: nothing here ever sends response.create but a report to retell; the dead-line probe is a session.update.)
  setInterval(() => {
    const busy = S.aiBusy || playing() || S.calls > 0 || W.connecting;
    // (A DEAD LINE: the person stopped talking and xAI sent nothing back but pings within HEARD_MS.)
    const talkNow = A.vad.talking() && !S.muted;
    if (W.ready && W.wasTalking && !talkNow && !W.heardBy) W.heardBy = Date.now() + L.HEARD_MS;
    W.wasTalking = W.ready && talkNow;
    // (Noise isn't speech, live test 2026-12-18: a hiss with nothing back from xAI was taken for a dead line. So nothing back
    //  first sends a harmless setting (the speed, as is) that xAI always confirms; only no answer to that either is a dead line.)
    if (W.ready && W.heardBy && Date.now() > W.heardBy) { W.heardBy = 0; W.probeBy = Date.now() + L.PROBE_MS; W.send({ type: "session.update", session: { audio: { output: { speed: L.clampSpeed(S.settings.speed) } } } }); }
    if (W.ready && W.probeBy && Date.now() > W.probeBy) lineLost();
    // (A DROPPED LINE: offline is noticed even without its event; online again, a try after the backoff, never in a loop.)
    if (S.open && !W.down && (W.ws || W.connecting) && !navigator.onLine) wentOffline();
    if (S.open && W.down && !W.ws && !W.connecting && navigator.onLine && W.tries < L.RETRY_TRIES && Date.now() >= W.retryAt) {
      if (needsLine()) { W.tries++; W.retryAt = Date.now() + L.retryDelay(W.tries); W.retrying = true; connect(); } else netBack();
    }
    if (W.ready) {
      // (News that came while the voice was busy, said now that it is quiet.)
      if (S.reports.length && !busy && !A.vad.talking() && !askHeld()) { const news = S.reports.splice(0); askRetell(newsOf(news)); }
    }
    // (SPOKEN PROGRESS: due, and nobody is speaking: what Coder is doing now, in a short line.)
    if (S.open && P.due({ now: Date.now(), busy: A.vad.talking() || busy || S.force.length > 0 || S.reports.length > 0 })) progressUpdate();
    const act = W.line.step({ now: Date.now(), talking: A.vad.talking(), aiBusy: busy, report: S.reports.length > 0 || S.force.length > 0, muted: S.muted, open: S.open, quiet: L.quietFor(S.awaiting) });
    // (While the line is down, talking connects too, but only on the backoff's clock: never a token asked every tick.)
    if (act === "connect" && W.down) { if (!navigator.onLine || Date.now() < W.retryAt) W.line.lost(); else { W.tries++; W.retryAt = Date.now() + L.retryDelay(W.tries); connect(); } }
    // (No pass was to be had: the next is asked for after a wait that grows, whether talking or news wants it. It was every tick.)
    else if (act === "connect" && Date.now() < W.holdUntil) W.line.lost();
    else if (act === "connect") connect();
    // (Closed after the wait, it says nothing more; the question stays in the history for the next connection.)
    else if (act === "disconnect") { S.awaiting = false; hangUp(); }
  }, 200);

  // SPOKEN PROGRESS: the picked chat's latest step (read_chat2, read-only), said as one short plain line.
  async function progressUpdate() {
    const out = app ? await app.tool("read_chat2", "{}").catch(() => "") : "";
    let r = null; try { r = JSON.parse(out); } catch (e) { r = null; }
    const quiet = !A.vad.talking() && !S.aiBusy && !playing() && !S.calls;
    // (The turn ended or waits for the person meanwhile: the report says it; someone started speaking: this one is skipped.)
    if (!P.active() || !S.open || S.muted || !quiet || (r && r.status && r.status !== "working")) { P.unsay(); return; }
    const steps = r && Array.isArray(r.recentSteps) ? r.recentSteps : [];
    const text = L.progressLine((r && r.lastStep) || steps[steps.length - 1] || null, S.progN++);
    remember("ai", text);
    if (W.ready) sendForce(text); else S.force.push(text);
  }

  // ── REPORTS ──
  // THE PICKED CHAT'S NEWS (its approval, its answer, its failure), retold in the voice's own words.
  async function report(r) {
    if (!r || !r.text) return;
    if (r.chat && r.chat !== S.target.chat) return; // (switched away since)
    S.coderBusy = false; P.stop(); // (the picked chat answered, asks or failed: the person is the one awaited now)
    // (CODER'S REPORT, RETOLD, owner 2026-12-17: "talking naturally like summarizing". The report goes to the voice as
    // material in clear markers, L.retell; the voice says what happened in a sentence or three, the result first.)
    if (W.ready && !S.aiBusy && !S.calls && !askHeld()) { askRetell(r); return; }
    S.reports.push(r); // (the line connects for it: an answer, approval or problem is retold, and the person can answer by voice)
  }
  // ONLY THE QUESTION THE PERSON HEARD (audit + live test 2026-12-18: the person answered alpha.txt on the card, Coder asked
  // about beta.txt, and a "yes" said before the voice told of it allowed beta). A waiting step counts as heard once the voice
  // has said its question to the end; the voice's answer_approval and approve_plan carry that step's id, and the page refuses
  // any other.
  function withHeard(name, argsText) {
    if (name !== "answer_approval" && name !== "approve_plan") return argsText;
    let a = {}; try { a = JSON.parse(argsText) || {}; } catch (e) { a = {}; }
    const h = S.heardCard && S.heardCard.chat === S.target.chat ? S.heardCard.pid : "";
    return JSON.stringify({ ...a, pid: h || "unheard" });
  }
  /** Reports that waited together: every finished one told (L.mergeReports), never only the newest; a waiting step or a
   *  problem, the newest, is what is said then (it waits on the person). Live test 2026-12-18. */
  function newsOf(news) { const xs = news.filter((r) => r && r.kind === "answer"); return xs.length === news.length ? L.mergeReports(xs) : news[news.length - 1]; }
  function askRetell(r) {
    S.telling = r || null;
    if (r && r.kind === "needs") S.awaiting = true; // (Coder's approval or plan, read out: the person is asked)
    S.retellCard = r && r.kind === "needs" && r.card && r.card.pid ? { chat: String(r.chat || S.target.chat), pid: String(r.card.pid) } : null;
    // (NEVER READ OUR NOTES ALOUD, live test 2026-12-20: the report's facts alone as an item, what to do with them only in
    //  response.create's instructions, so the voice can't echo our guidance as if it were the result.)
    W.send(L.retellItem(r));
    W.ask({ type: "response.create", response: { instructions: L.retell(r) } });
  }
  // (A CHEAP GUARD, 2026-12-20: the voice's own words with one of our instruction phrases in them is a defect: logged for the
  //  debug log (the console, read over CDP) and kept in S.defects; nothing on screen.)
  function noteCheck(text) {
    const hit = L.noteSaid(text);
    if (!hit) return;
    const d = { at: Date.now(), phrase: hit, said: String(text || "").slice(0, 300) };
    S.defects = (S.defects || []).concat(d).slice(-20);
    try { console.warn("[voice defect] read an instruction aloud:", JSON.stringify(d)); } catch (e) { /* no console */ }
  }
  function say(text) { S.note = String(text || ""); }
  // ANOTHER CHAT NEEDS THE PERSON: said once, exactly, with force_message (cheap, no answer).
  function alerted(a) {
    if (!a || !a.chat || S.said.has(a.chat) || !S.open) return;
    S.said.add(a.chat);
    const text = String(a.title || "A chat") + " needs you.";
    remember("ai", text);
    if (W.ready) sendForce(text); else S.force.push(text);
  }
  // A SWITCH (a chat opened in Coder, or the voice's switch_chat): new instructions and the chat's messages for the voice.
  function targeted(p) {
    if (!p || !p.target) return;
    const was = S.target.chat;
    // (New chat became the chat it started: the talk so far is marked as said in it, in the voice's own Transcript only.)
    if (p.started && !was) for (const h of S.history) if (!h.chat && !(h.at < S.openedAt)) h.chat = p.target.chat;
    // (A switch ends the old chat's updates; the chat start_chat just made keeps them.)
    if (String(p.target.chat || "") !== was && !p.started) { S.coderBusy = false; P.stop(); }
    S.target = { chat: String(p.target.chat || ""), title: String(p.target.title || "") };
    if (p.pick) S.pick = { ...S.pick, ...p.pick };
    if (Array.isArray(p.update && p.update.session && p.update.session.audio && p.update.session.audio.input.transcription.keyterms)) S.terms = p.update.session.audio.input.transcription.keyterms;
    S.items = Array.isArray(p.items) ? p.items : [];
    S.reports = S.reports.filter((r) => r.chat === S.target.chat);
    if (W.ready && p.update) {
      W.send(p.update);
      if (!p.started && S.target.chat !== W.seeded) for (const it of S.items) W.send(it);
      W.seeded = S.target.chat; if (S.conv) S.conv.seeded = S.target.chat;
    }
    alerted(p.alert);
  }

  // ── OPEN AND CLOSE ──
  // (OPEN THEN CLOSED QUICKLY, audit 2026-12-18: each opening has its number; after every wait, an opening that was closed
  //  or replaced meanwhile stops there, so a closed voice never turns itself back on, nor connects a paid line.)
  let openSeq = 0;
  async function opened() {
    const seq = ++openSeq;
    S.opening = true;
    const stale = () => seq !== openSeq || !S.opening;
    const st = app ? await app.state().catch(() => null) : null;
    if (stale()) return;
    if (st) {
      S.settings = { ...S.settings, ...st.settings }; S.tools = st.tools || []; if (st.pick) S.pick = { ...S.pick, ...st.pick }; W.line.setAlways(!!S.settings.alwaysConnected);
      if (st.target) S.target = { chat: String(st.target.chat || ""), title: String(st.target.title || "") };
      S.terms = Array.isArray(st.terms) ? st.terms : [];
    }
    const h = app ? await app.history().catch(() => []) : [];
    if (stale()) return;
    S.history = L.cleanHistory(h);
    S.opening = false;
    S.open = true; S.muted = false; S.note = st && st.note ? st.note : ""; S.openedAt = Date.now(); S.said = new Set(); S.force = []; S.reports = [];
    S.pendingTurn = null; S.lostTurn = null; S.telling = null; W.fails = 0; W.holdUntil = 0;
    S.coderBusy = false; S.progN = 0; P.stop(); S.asked = 0; S.inSpeech = false; S.spokeSinceDone = false; S.idleHit = false; S.unasked = new Set(); clearTimeout(S.cancelTimer);
    S.resp = ""; S.forced = new Set(); S.forcedResp = new Set(); S.forceNext = 0; S.cut = new Map(); S.dropResp = new Set(); S.dropAnon = false; S.tx = new Map();
    await startAudio();
    if (seq !== openSeq || !S.open) return;
    const waiting = app ? await app.reports().catch(() => []) : [];
    if (seq !== openSeq || !S.open) return;
    for (const r of waiting || []) report(r);
    alerted(st && st.alert);
  }
  function closing() {
    openSeq++; S.opening = false;
    S.open = false; clearTimeout(saveTimer); P.stop();
    W.down = false; W.tries = 0; W.retryAt = 0; W.retrying = false; S.pendingTurn = null; S.lostTurn = null; S.telling = null; W.fails = 0; W.holdUntil = 0;
    hangUp(); stopAudio();
    W.line.step({ now: 0, open: false }); // (told at once: opened again before the next tick, talking has to connect anew)
    if (app) app.saveHistory(S.history).catch(() => {});
  }

  if (app) {
    app.onOpen(() => { opened(); });
    app.onClosing(() => closing());
    app.onPick((p) => { if (p) S.pick = { ...S.pick, ...p }; });
    app.onReport((r) => { if (S.open) report(r); });
    app.onTarget((p) => targeted(p));
    app.onAlert((a) => { if (S.open) alerted(a); });
    // (The chat being talked in was renamed.)
    app.onRetitle((r) => { if (r && r.chat && S.target.chat === r.chat) S.target = { ...S.target, title: String(r.title || S.target.title) }; });
    app.onMute((m) => { if (S.open) setMuted(!!(m && m.on)); });
    app.onPlaySample((o) => { if (S.open && o && o.voice) playSample(o.voice); });
    // (Voice, speed and volume changed in Settings while it talks: at once.)
    app.onSettings((s) => {
      if (!s) return;
      if (A.gain) A.gain.gain.value = L.clampVolume(s.volume) / 100;
      if (W.ready && (s.voice !== S.settings.voice || s.speed !== S.settings.speed)) W.send({ type: "session.update", session: { voice: s.voice, audio: { output: { speed: L.clampSpeed(s.speed) } } } });
      S.settings = { ...S.settings, ...s }; W.line.setAlways(!!S.settings.alwaysConnected);
    });
  }
  // (For its tests.)
  window.VoiceOverlay = { S, hear: (f32) => onMic(f32), targeted, alerted };
})();
