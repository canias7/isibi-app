// VOICE MODE'S OVERLAY (owner, 2026-12-17): the wave, its controls and the chats' cards, the microphone, and the line to the
// voice model (xAI's Grok Voice, speech to speech, over a WebSocket with a token that works for one connection only).
// The rules with no screen are in voice-logic.js; the app's side in voice.js and main.js.
//   - The line is connected only while someone talks (VoiceLogic.makeLine): the person starts talking, it connects and sends
//     what was said from just before; after VoiceLogic.QUIET_MS of quiet it hangs up, and the wave stays. Each new connection
//     gets a short summary of the talk so far. "Always connected" keeps it up while the bubble is open.
//   - Mute: the microphone sends nothing and the wave goes flat; nothing connects for talking, but the AI can still speak.
//   - Reports: a chat that finished or failed is said with one short spoken line (text to speech); a chat that needs the
//     person connects the line so they can answer by voice; its card shows above the wave too.
//   - Transcript (owner-approved, 2026-12-17): a pill at the end of the right side, off by default. Open, the darkness rises
//     higher, the talk floats on it above the wave (no box) and the wave turns white. The talk is kept on this computer.
(function () {
  "use strict";
  const L = window.VoiceLogic;
  const app = window.voiceApp || null;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const CH = '<span class="ch">&#9662;</span>';
  const MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
  const MIC_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M4 4l16 16"/></svg>';
  const SPEAKER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
  const MODE_NAME = { manual: "Manual", plan: "Plan", auto: "Auto" };
  const EFFORT_NAME = { low: "Low", medium: "Medium", high: "High", xhigh: "Extra high" };

  const S = {
    open: false, settings: { voice: "eve", voiceModel: "grok-voice-latest", speed: 1, volume: 80, alwaysConnected: false },
    pick: { models: [{ id: "grok-4.7", name: "Grok", efforts: ["low", "medium", "high", "xhigh"] }], model: "grok-4.7", effort: "medium", mode: "manual" },
    tools: [], muted: false, menu: "", cards: [], note: "", history: [], reports: [], transcript: false,
    level: 0, aiLevel: 0, aiBusy: false, calls: 0, callsInResponse: false,
  };

  // ── DRAWING ──
  function pill(id, label, extra = "") { return '<button type="button" class="pill' + extra + '" data-pill="' + id + '" aria-haspopup="true" aria-expanded="' + (S.menu === id) + '">' + label + "</button>"; }
  function popFor(id) {
    if (S.menu !== id) return "";
    const it = (attr, val, label, on, more = "") => '<div class="it' + (on ? " is-on" : "") + '" role="menuitem" ' + attr + '="' + esc(val) + '">' + esc(label) + more + "</div>";
    if (id === "vmodel") return '<div class="pop" role="menu">' + L.VOICE_MODELS.map((m) => it("data-vmodel", m.id, m.name, m.id === S.settings.voiceModel)).join("") + "</div>";
    if (id === "voice") return '<div class="pop voices" role="menu"><div class="hd">' + L.VOICES.length + " voices</div>" + L.VOICES.map((v) => it("data-voice", L.voiceId(v), v, L.voiceId(v) === S.settings.voice, '<button type="button" class="play" data-play="' + esc(L.voiceId(v)) + '" title="Play a sample of ' + esc(v) + '" aria-label="Play a sample of ' + esc(v) + '">&#9654;</button>')).join("") + "</div>";
    if (id === "speed") return '<div class="pop slider">Speaking speed: ' + L.clampSpeed(S.settings.speed).toFixed(1) + '&times;<input type="range" min="0.7" max="1.5" step="0.1" value="' + L.clampSpeed(S.settings.speed) + '" data-speed aria-label="Speaking speed"><div class="row"><span>0.7&times;</span><span>1.5&times;</span></div></div>';
    if (id === "volume") return '<div class="pop slider">Volume: ' + L.clampVolume(S.settings.volume) + '%<input type="range" min="0" max="100" step="1" value="' + L.clampVolume(S.settings.volume) + '" data-volume aria-label="Voice volume"><div class="row"><span>0</span><span>100%</span></div></div>';
    const m = S.pick.models.find((x) => x.id === S.pick.model) || S.pick.models[0] || { efforts: [] };
    if (id === "model") return '<div class="pop" role="menu">' + S.pick.models.map((x) => it("data-model", x.id, x.name, x.id === S.pick.model)).join("") + "</div>";
    if (id === "effort") return '<div class="pop" role="menu">' + (m.efforts || []).map((e) => it("data-effort", e, EFFORT_NAME[e] || e, e === S.pick.effort)).join("") + "</div>";
    if (id === "mode") return '<div class="pop" role="menu">' + ["manual", "plan", "auto"].filter((x) => x !== "auto" || !S.pick.autoOff).map((x) => it("data-mode", x, MODE_NAME[x], x === S.pick.mode)).join("") + "</div>";
    return "";
  }
  const wrap = (id, inner) => '<div style="position:relative">' + inner + popFor(id) + "</div>";
  const shortModel = (name) => String(name || "Grok").split(/\s+/)[0];
  function drawControls() {
    const vm = L.VOICE_MODELS.find((m) => m.id === S.settings.voiceModel) || L.VOICE_MODELS[0];
    $("left").innerHTML =
      wrap("vmodel", pill("vmodel", esc(vm.name) + " " + CH)) +
      wrap("voice", pill("voice", esc(L.voiceName(S.settings.voice)) + " " + CH)) +
      wrap("speed", pill("speed", L.clampSpeed(S.settings.speed).toFixed(1) + "&times;")) +
      wrap("volume", '<button type="button" class="pill icon" data-pill="volume" title="Voice volume" aria-label="Voice volume">' + SPEAKER + "</button>") +
      '<button type="button" class="pill icon' + (S.muted ? " off" : "") + '" data-mute title="' + (S.muted ? "Unmute" : "Mute") + '" aria-label="' + (S.muted ? "Unmute the microphone" : "Mute the microphone") + '" aria-pressed="' + S.muted + '">' + (S.muted ? MIC_OFF : MIC) + "</button>";
    const m = S.pick.models.find((x) => x.id === S.pick.model) || S.pick.models[0] || {};
    $("right").innerHTML =
      wrap("model", pill("model", esc(shortModel(m.name)) + " " + CH)) +
      wrap("effort", pill("effort", esc(EFFORT_NAME[S.pick.effort] || "Medium") + " " + CH)) +
      wrap("mode", pill("mode", esc(MODE_NAME[S.pick.mode] || "Manual") + " " + CH)) +
      '<button type="button" class="pill' + (S.transcript ? " is-white" : "") + '" data-transcript aria-pressed="' + S.transcript + '">Transcript</button>';
    document.body.classList.toggle("tr", !!S.transcript);
    $("note").textContent = S.note || "";
  }
  function drawTranscript() {
    const box = $("tx");
    if (!S.transcript) { box.innerHTML = ""; return; }
    const lines = L.transcriptLines(S.history, S.settings.voice);
    box.innerHTML = lines.length
      ? lines.map((l) => '<div class="ln' + (l.side === "me" ? " me" : "") + '"><small>' + esc(l.name) + "</small>" + esc(l.text) + "</div>").join("")
      : '<div class="none">Nothing said yet.</div>';
    box.scrollTop = box.scrollHeight;
  }
  let saveTimer = null;
  function remember(who, text) {
    S.history.push({ who, text: String(text || ""), at: Date.now() });
    if (S.history.length > L.TRANSCRIPT_MAX) S.history = S.history.slice(-L.TRANSCRIPT_MAX);
    if (who !== "tool") drawTranscript();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { if (app) app.saveHistory(S.history).catch(() => {}); }, 800);
  }
  function drawCards() {
    $("cards").innerHTML = S.cards.slice(-3).map((c) => {
      const plan = c.kind === "plan";
      const btns = plan
        ? '<button type="button" data-card="' + esc(c.chat + "|" + c.pid + "|reject") + '">Reject</button><button type="button" class="yes" data-card="' + esc(c.chat + "|" + c.pid + "|accept") + '">Accept plan</button>'
        : '<button type="button" data-card="' + esc(c.chat + "|" + c.pid + "|deny") + '">Deny</button><button type="button" data-card="' + esc(c.chat + "|" + c.pid + "|always") + '">Always allow</button><button type="button" class="yes" data-card="' + esc(c.chat + "|" + c.pid + "|allow") + '">Allow</button>';
      return '<div class="card" role="alertdialog" aria-label="' + esc(c.title || "A chat") + ' asks"><div class="from">' + esc(c.title || "A chat") + (plan ? " · plan ready" : " · wants to " + esc(c.tool || "go on")) + "</div>" +
        (c.what ? '<div class="what">' + esc(String(c.what).slice(0, 300)) + "</div>" : "") +
        '<div class="btns"><span class="say">or say it</span>' + btns + "</div></div>";
    }).join("");
  }
  // The wave: 64 bars, moved by the voice being heard (the person's) or played (the AI's), breathing slowly when idle.
  const bars = [];
  function makeWave() { const w = $("wave"); w.innerHTML = ""; for (let i = 0; i < L.BARS; i++) { const b = document.createElement("i"); b.style.opacity = L.barOpacity(i); w.appendChild(b); bars.push(b); } }
  let lastHeights = null;
  function drawWave(t) {
    const lv = S.muted ? S.aiLevel : Math.max(S.level, S.aiLevel);
    const h = L.waveBars({ t, level: lv, flat: S.muted && S.aiLevel < 0.01 });
    for (let i = 0; i < bars.length; i++) if (!lastHeights || lastHeights[i] !== h[i]) bars[i].style.height = h[i] + "px";
    lastHeights = h;
  }
  function frame(t) { if (S.open && !S.still) { S.aiLevel = outLevel(); drawWave(t); } requestAnimationFrame(frame); }

  // ── THE MICROPHONE AND THE SPEAKER ──
  const A = { ctx: null, stream: null, node: null, gain: null, an: null, nextAt: 0, sources: new Set(), vad: L.makeVad(), pre: L.makePreroll() };
  async function startAudio() {
    if (A.ctx) return;
    A.ctx = new AudioContext({ sampleRate: L.SAMPLE_RATE });
    A.gain = A.ctx.createGain(); A.gain.gain.value = L.clampVolume(S.settings.volume) / 100;
    A.an = A.ctx.createAnalyser(); A.an.fftSize = 512;
    A.gain.connect(A.an); A.an.connect(A.ctx.destination);
    try {
      // (The browser's echo cancelling and noise suppression: the AI's voice from the speakers isn't taken for the person.)
      A.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      await A.ctx.audioWorklet.addModule("voice-worklet.js");
      const src = A.ctx.createMediaStreamSource(A.stream);
      A.node = new AudioWorkletNode(A.ctx, "voice-tap");
      A.node.port.onmessage = (e) => onMic(e.data);
      src.connect(A.node);
      setMuted(S.muted);
    } catch (e) { say("The microphone isn't available. Check that Go Farther may use it."); }
  }
  function stopAudio() {
    stopPlayback();
    try { if (A.stream) A.stream.getTracks().forEach((t) => t.stop()); } catch (e) { /* gone */ }
    try { if (A.ctx) A.ctx.close(); } catch (e) { /* gone */ }
    A.ctx = null; A.stream = null; A.node = null; A.gain = null; A.an = null; A.vad.reset(); A.pre.take(); S.level = 0;
  }
  function setMuted(on) {
    S.muted = !!on;
    try { if (A.stream) A.stream.getAudioTracks().forEach((t) => { t.enabled = !S.muted; }); } catch (e) { /* gone */ }
    if (S.muted) { S.level = 0; A.vad.reset(); A.pre.take(); }
  }
  function b64(bytes) { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
  function unb64(s) { const bin = atob(s), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
  function onMic(f32) {
    if (!S.open || S.muted) return;
    const now = Date.now();
    S.level = L.rms(f32);
    A.vad.feed(S.level, now);
    const chunk = b64(L.floatToPcm16(f32));
    if (W.ready) W.send({ type: "input_audio_buffer.append", audio: chunk });
    else A.pre.push(chunk, now);
  }
  function play(base64) {
    if (!A.ctx) return;
    const f = L.pcm16ToFloat(unb64(base64));
    if (!f.length) return;
    const buf = A.ctx.createBuffer(1, f.length, L.SAMPLE_RATE);
    buf.copyToChannel(f, 0);
    const s = A.ctx.createBufferSource();
    s.buffer = buf; s.connect(A.gain);
    const at = Math.max(A.ctx.currentTime + 0.02, A.nextAt);
    s.start(at); A.nextAt = at + buf.duration;
    A.sources.add(s); s.onended = () => A.sources.delete(s);
  }
  function stopPlayback() { for (const s of A.sources) { try { s.stop(); } catch (e) { /* ended */ } } A.sources.clear(); A.nextAt = 0; }
  const playing = () => !!A.ctx && A.nextAt > A.ctx.currentTime;
  const outData = new Uint8Array(256);
  function outLevel() {
    if (!A.an || !playing()) return 0;
    A.an.getByteTimeDomainData(outData);
    let s = 0; for (let i = 0; i < outData.length; i++) { const v = (outData[i] - 128) / 128; s += v * v; }
    return Math.sqrt(s / outData.length);
  }
  async function playClip(r) {
    if (!r || !r.audio) return false;
    try { const a = new Audio("data:" + (r.type || "audio/mpeg") + ";base64," + r.audio); a.volume = L.clampVolume(S.settings.volume) / 100; await a.play(); return true; } catch (e) { return false; }
  }

  // ── THE LINE TO THE VOICE MODEL ──
  const W = { ws: null, ready: false, connecting: false, line: L.makeLine({ alwaysConnected: false }) };
  W.send = (m) => { try { if (W.ws && W.ws.readyState === 1) W.ws.send(JSON.stringify(m)); } catch (e) { /* closed */ } };
  async function connect() {
    if (W.ws || W.connecting) return;
    W.connecting = true;
    const t = app ? await app.token(S.history).catch(() => null) : null;
    W.connecting = false;
    if (!S.open) { W.line.dropped(); return; }
    if (!t || !t.token) { W.line.dropped(); say((t && t.error) || "Voice couldn't connect. Open Go Farther and sign in."); return; }
    const ws = new WebSocket(t.url, ["xai-client-secret." + t.token]);
    W.ws = ws;
    ws.onopen = () => {
      const news = S.reports.splice(0);
      // (The context comes with the token: the status board, memory notes, past talks, the talk so far kept short.)
      W.send(L.sessionUpdate({ voice: S.settings.voice, speed: S.settings.speed, tools: S.tools, context: String(t.context || ""), summary: t.context ? "" : L.summarize(S.history), reports: news.map((r) => r.text) }));
      W.ready = true;
      for (const c of A.pre.take()) W.send({ type: "input_audio_buffer.append", audio: c });
      if (news.length && !A.vad.talking()) W.send({ type: "response.create", response: { instructions: "Tell the person this news now, briefly: " + news.map((r) => r.text).join(" ") } });
      say("");
    };
    ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (er) { return; } onEvent(m); };
    ws.onclose = () => { if (W.ws === ws) { W.ws = null; W.ready = false; W.line.dropped(); S.aiBusy = false; } };
    ws.onerror = () => { /* onclose follows */ };
  }
  function hangUp() { const ws = W.ws; W.ws = null; W.ready = false; S.aiBusy = false; try { if (ws) ws.close(); } catch (e) { /* closed */ } }
  async function onEvent(m) {
    const t = String((m && m.type) || "");
    if (t === "response.output_audio.delta" || t === "response.audio.delta") { if (m.delta) play(m.delta); return; }
    if (t === "response.created") { S.aiBusy = true; S.callsInResponse = false; return; }
    if (t === "input_audio_buffer.speech_started") { stopPlayback(); return; } // (the person talks over the AI: it stops)
    if (t === "response.output_audio_transcript.done" && m.transcript) { remember("ai", m.transcript); return; }
    if (/^conversation\.item\.input_audio_transcription\.(completed|done)$/.test(t) && m.transcript) { remember("person", m.transcript); return; }
    if (t === "response.function_call_arguments.done") {
      S.calls++; S.callsInResponse = true;
      const out = app ? await app.tool(m.name, m.arguments || "{}").catch(() => JSON.stringify({ error: "The app didn't answer." })) : "{}";
      remember("tool", m.name + " " + String(out).slice(0, 160));
      W.send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: m.call_id, output: String(out) } });
      S.calls--;
      // ("When several calls occur, return all outputs before sending response.create.")
      if (!S.calls && !S.aiBusy) { S.callsInResponse = false; W.send({ type: "response.create" }); }
      return;
    }
    if (t === "response.done") { S.aiBusy = false; if (S.callsInResponse && !S.calls) { S.callsInResponse = false; W.send({ type: "response.create" }); } return; }
    if (t === "error") say(String((m.error && m.error.message) || "The voice model had a problem.").slice(0, 160));
  }
  // Every 200 ms: connect when the person talks, hang up after the quiet time.
  setInterval(() => {
    const act = W.line.step({ now: Date.now(), talking: A.vad.talking(), aiBusy: S.aiBusy || playing() || S.calls > 0 || W.connecting, report: S.reports.some((r) => r.kind === "needs"), muted: S.muted, open: S.open });
    if (act === "connect") connect();
    else if (act === "disconnect") hangUp();
  }, 200);

  // ── REPORTS ──
  async function report(r) {
    if (!r || !r.text) return;
    if (W.ready) { W.send({ type: "response.create", response: { instructions: "Tell the person this news now, briefly: " + r.text } }); return; }
    if (r.kind === "needs") { S.reports.push(r); return; } // (the line connects for it: the person can answer by voice)
    // (A finished or failed chat: one short spoken line, cheaper than connecting.)
    remember("ai", r.text);
    const clip = app ? await app.tts(r.text).catch(() => null) : null;
    if (!(await playClip(clip))) say(r.text);
  }
  function say(text) { S.note = String(text || ""); $("note").textContent = S.note; }

  // ── CLICKS ──
  let hit = false;
  document.addEventListener("mousemove", (e) => {
    const over = !!(e.target && e.target.closest && e.target.closest("[data-hit], .pop"));
    if (over !== hit) { hit = over; if (app) app.interactive(over); }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { if (S.menu) { S.menu = ""; drawControls(); } else if (app) app.close(); } });
  const saveSettings = (patch) => {
    S.settings = { ...S.settings, ...patch };
    if (A.gain && "volume" in patch) A.gain.gain.value = L.clampVolume(S.settings.volume) / 100;
    if (app) app.set(patch);
    if (W.ready && ("voice" in patch || "speed" in patch)) W.send({ type: "session.update", session: { voice: S.settings.voice, audio: { output: { speed: L.clampSpeed(S.settings.speed) } } } });
  };
  const savePick = (patch) => { S.pick = { ...S.pick, ...patch }; if (app) app.setPick(patch); };
  document.addEventListener("click", async (e) => {
    const el = e.target && e.target.closest ? e.target : null;
    if (!el) return;
    const play1 = el.closest("[data-play]");
    if (play1) { e.stopPropagation(); const r = app ? await app.sample(play1.dataset.play).catch(() => null) : null; if (!(await playClip(r))) say((r && r.error) || "The sample couldn't be played."); return; }
    const p = el.closest("[data-pill]");
    if (p) { S.menu = S.menu === p.dataset.pill ? "" : p.dataset.pill; drawControls(); return; }
    const pick = (attr) => { const x = el.closest("[" + attr + "]"); return x ? x.getAttribute(attr) : null; };
    let v;
    if (el.closest("[data-transcript]")) { S.transcript = !S.transcript; S.menu = ""; drawControls(); drawTranscript(); return; }
    if ((v = pick("data-vmodel")) !== null) { saveSettings({ voiceModel: v }); S.menu = ""; }
    else if ((v = pick("data-voice")) !== null) { saveSettings({ voice: v }); S.menu = ""; drawTranscript(); }
    else if ((v = pick("data-model")) !== null) { const m = S.pick.models.find((x) => x.id === v) || {}; savePick({ model: v, effort: (m.efforts || []).includes(S.pick.effort) ? S.pick.effort : m.effort || S.pick.effort }); S.menu = ""; }
    else if ((v = pick("data-effort")) !== null) { savePick({ effort: v }); S.menu = ""; }
    else if ((v = pick("data-mode")) !== null) { savePick({ mode: v }); S.menu = ""; }
    else if (el.closest("[data-mute]")) setMuted(!S.muted);
    else if ((v = pick("data-card")) !== null) { const [chat, pid, choice] = v.split("|"); S.cards = S.cards.filter((c) => c.pid !== pid); drawCards(); if (app) app.answerCard({ chat, pid, choice }); return; }
    else if (!el.closest(".pop")) { if (!S.menu) return; S.menu = ""; }
    else return;
    drawControls();
  });
  document.addEventListener("input", (e) => {
    const pop = e.target.closest && e.target.closest(".pop");
    if (e.target.matches("[data-speed]")) { saveSettings({ speed: L.clampSpeed(e.target.value) }); if (pop) pop.firstChild.textContent = "Speaking speed: " + L.clampSpeed(e.target.value).toFixed(1); }
    if (e.target.matches("[data-volume]")) { saveSettings({ volume: L.clampVolume(e.target.value) }); if (pop) pop.firstChild.textContent = "Volume: " + L.clampVolume(e.target.value) + "%"; }
  });
  document.addEventListener("change", (e) => { if (e.target.matches("[data-speed], [data-volume]")) drawControls(); });

  // ── OPEN AND CLOSE ──
  async function opened() {
    const st = app ? await app.state().catch(() => null) : null;
    if (st) { S.settings = { ...S.settings, ...st.settings }; S.tools = st.tools || []; if (st.pick) S.pick = { ...S.pick, ...st.pick }; S.cards = st.cards || []; W.line.setAlways(!!S.settings.alwaysConnected); }
    const h = app ? await app.history().catch(() => []) : [];
    S.history = L.cleanHistory(h);
    S.open = true; S.menu = ""; S.transcript = false; S.note = st && st.note ? st.note : "";
    document.body.classList.add("on");
    drawControls(); drawCards(); drawTranscript();
    await startAudio();
    const waiting = app ? await app.reports().catch(() => []) : [];
    for (const r of waiting || []) report(r);
  }
  function closing() {
    S.open = false; S.menu = ""; hit = false;
    document.body.classList.remove("on");
    hangUp(); stopAudio();
    if (app) app.saveHistory(S.history).catch(() => {});
  }
  makeWave();
  requestAnimationFrame(frame);
  if (app) {
    app.onOpen(() => { opened(); });
    app.onClosing(() => closing());
    app.onPick((p) => { if (p) { S.pick = { ...S.pick, ...p }; drawControls(); } });
    app.onCards((c) => { S.cards = Array.isArray(c) ? c : []; drawCards(); });
    app.onReport((r) => { if (S.open) report(r); });
    app.onSettings((s) => { if (s) { S.settings = { ...S.settings, ...s }; W.line.setAlways(!!S.settings.alwaysConnected); drawControls(); } });
  }
  // (For pictures of the overlay with no app behind it, and its test: a state set and a still frame drawn; audio heard.)
  window.VoiceOverlay = { S, hear: (f32) => onMic(f32), show(patch, t = 1200) { Object.assign(S, patch || {}); S.open = true; S.still = true; document.body.classList.add("on"); drawControls(); drawCards(); drawTranscript(); drawWave(t); } };
})();
