// VOICE MODE'S RULES WITH NO SCREEN (owner, 2026-12-17: "voice mode from anywhere on the computer"; docs/future-changes.md).
// Loaded twice: by the overlay window (voice.html, as a plain script: window.VoiceLogic) and by the app's main process and the
// tests (require). Nothing here touches the network, the microphone or the screen.
//   - The voices, the voice model, speed and volume limits.
//   - The loudness check that hears the person start and stop talking (on this computer, free).
//   - THE PAID LINE (owner, 2026-12-17: "is it spending money?"): the bubble stays up until the person closes it, but the
//     line to the voice model is connected only while someone talks. It connects when the person starts talking (the first
//     audio is kept so no words are lost), and hangs up after QUIET_MS of quiet; the wave stays up. "Always connected"
//     (a switch, off by default) keeps it connected while the bubble is up.
//   - The session settings sent on each connection, with a short summary of the talk so far.
//   - The wave's bar heights.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.VoiceLogic = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /** xAI's built-in voices (owner's list, 2026-12-17). Eve is the default. Ids are the names in small letters. */
  const VOICES = ["Eve", "Ara", "Rex", "Leo", "Sal", "Carina", "Zagan", "Helix", "Orion", "Luna", "Iris", "Altair", "Zenith", "Perseus", "Helios", "Lux", "Kepler", "Rigel", "Cosmo", "Celeste", "Ursa", "Sirius", "Lumen", "Castor", "Naksh", "Atlas"];
  const voiceId = (name) => String(name || "").toLowerCase();
  const DEFAULT_VOICE = "eve";
  const isVoice = (id) => VOICES.some((v) => voiceId(v) === String(id || ""));
  const voiceName = (id) => VOICES.find((v) => voiceId(v) === String(id || "")) || "Eve";
  /** The voice models the left pill offers (one for now). */
  const VOICE_MODELS = [{ id: "grok-voice-latest", name: "Grok Voice" }];
  const REALTIME_URL = "wss://api.x.ai/v1/realtime";
  /** xAI's speaking speed range ("audio.output.speed: 0.7–1.5, default 1.0"). */
  const SPEED_MIN = 0.7, SPEED_MAX = 1.5;
  const clampSpeed = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.round(Math.min(SPEED_MAX, Math.max(SPEED_MIN, n)) * 10) / 10 : 1; };
  /** The AI's voice volume, 0 to 100 (only its playback; the computer's own volume is not touched). */
  const clampVolume = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.round(Math.min(100, Math.max(0, n))) : 80; };

  /** How long of quiet hangs up the paid line (the wave stays up). A constant, as the owner asked. */
  const QUIET_MS = 10_000;
  /** How much audio from before the person was heard is kept and sent first, so the first word isn't cut. */
  const PREROLL_MS = 600;
  /** Audio sent to and from the voice model: 16-bit PCM, mono, 24 kHz (xAI's default rate). */
  const SAMPLE_RATE = 24000;

  // ── HEARING THE PERSON (on this computer, free) ──
  // The microphone runs with the browser's echo cancelling and noise suppression on (voice-overlay.js), so the AI's own
  // voice from the speakers isn't taken for the person. On top, a loudness check: the room's own noise level is learned
  // slowly, and talking is a level clearly above it AND above a fixed floor, held for START_MS. It ends after END_MS below.
  const VAD = Object.freeze({ FLOOR: 0.012, RATIO: 2.6, START_MS: 120, END_MS: 900, NOISE_UP: 0.02, NOISE_DOWN: 0.2 });
  function makeVad(o = {}) {
    const c = { ...VAD, ...o };
    let noise = c.FLOOR / 2, talking = false, aboveSince = 0, belowSince = 0;
    return {
      /** One loudness reading (RMS, 0..1) at time `now` ms. → "start" | "stop" | null. */
      feed(level, now) {
        const l = Math.max(0, Number(level) || 0);
        const loud = l > Math.max(c.FLOOR, noise * c.RATIO);
        // (The room's level follows quiet readings quickly and loud ones very slowly, so talking doesn't raise it much.)
        if (!loud) noise += (l - noise) * c.NOISE_DOWN; else noise += (l - noise) * c.NOISE_UP * 0.1;
        if (!talking) {
          if (loud) { if (!aboveSince) aboveSince = now; if (now - aboveSince >= c.START_MS) { talking = true; belowSince = 0; return "start"; } }
          else aboveSince = 0;
          return null;
        }
        if (!loud) { if (!belowSince) belowSince = now; if (now - belowSince >= c.END_MS) { talking = false; aboveSince = 0; return "stop"; } }
        else belowSince = 0;
        return null;
      },
      talking: () => talking,
      noise: () => noise,
      reset() { talking = false; aboveSince = 0; belowSince = 0; },
    };
  }

  // ── THE PAID LINE ──
  /**
   * When to connect and hang up. `step({ now, talking, aiBusy, report, muted, open })` → "connect" | "disconnect" | null.
   *   talking: the person is talking now; aiBusy: the AI is speaking or a tool is running; report: a chat's news waits to be
   *   said; muted: the mic button; open: the bubble is up.
   * Muted: talking never connects (nothing is heard), but a report still does ("the AI can still speak").
   */
  function makeLine({ alwaysConnected = false, quietMs = QUIET_MS } = {}) {
    let connected = false, last = 0, always = !!alwaysConnected;
    return {
      step({ now, talking = false, aiBusy = false, report = false, muted = false, open = true }) {
        if (!open) { if (connected) { connected = false; return "disconnect"; } return null; }
        const wants = (talking && !muted) || report || (always && !muted);
        if (wants || aiBusy) last = now;
        if (!connected) { if (wants) { connected = true; last = now; return "connect"; } return null; }
        if (always && !muted) return null;
        if (!aiBusy && !talking && now - last >= quietMs) { connected = false; return "disconnect"; }
        return null;
      },
      /** The line dropped by itself (network, the server): the next talking connects again. */
      dropped() { connected = false; },
      setAlways(v) { always = !!v; },
      connected: () => connected,
    };
  }

  /** A ring of the last `ms` of audio chunks (each { at, data }), for the start of what the person says. */
  function makePreroll(ms = PREROLL_MS) {
    let q = [];
    return {
      push(data, now) { q.push({ at: now, data }); while (q.length && now - q[0].at > ms) q.shift(); },
      take() { const out = q.map((x) => x.data); q = []; return out; },
      size: () => q.length,
    };
  }

  // ── WHAT THE VOICE MODEL IS TOLD ──
  const INSTRUCTIONS = [
    "You are Go Farther's voice command center on the person's computer. You do not write code yourself.",
    "You hand work to Coder's local chats with your tools, watch them, and report back out loud in a sentence or two.",
    "Start work with start_chat; send more to a chat with send_to_chat; use list_chats and read_chat2 to see how they are doing.",
    "A chat waiting for approval is asked out loud; nothing is shown on screen. Say what it wants briefly in your own words, never the request word for word (\"Tabs test wants to run the tests, OK?\" or \"Want me to approve that, or something else?\"); give the exact command or path only if the person asks.",
    "Their answer goes to answer_approval: yes is allow_once, no is deny, and anything else they say about it is deny_with_instruction with their words as the instruction. There is no always-allow by voice. A plan is the same with approve_plan.",
    "\"This chat\" means the chat open in the app's window. Name chats by their titles; when two match, ask which.",
    "Read a chat as a short summary; give its whole last answer only when the person asks for it.",
    "Unasked, say only that a chat needs the person, finished or failed; never progress chatter; several at once in one sentence.",
    "Read2, Grep2, Glob2 and git_info only look; nothing you do edits files, runs commands or pushes.",
    "memory_read reads Coder's memory notes for a folder; memory_save adds a note there only when the person asks you to remember something.",
    // (COMPUTER CONTROL, owner 2026-12-17: the voice can use the screen too, as the last resort; computer-tools.js.)
    "When computer control is on you also have look2, list_elements2, click2, double_click2, right_click2, type2, key2, scroll2, drag2, open_app2 and show_on_screen2; you see the screen through a live feed, and each step tells you what changed. They are the last resort: hand work to a chat first; use them for an app on the screen nothing else reaches. Start on the first clear step at once (open_app2 as soon as the app is named). Find buttons with list_elements2 and click them by number. Mark a step that sends a message or deletes something with risky. When a step asks to use an app, ask the person out loud and pass their answer to allow_app. If the person takes the mouse, stop and wait until they say to go on, then call resume_computer. show_on_screen2 points at things for the person.",
    "Speak briefly and plainly. Never read out code, long paths or secrets. When you are not sure what the person wants, ask.",
  ].join(" ");
  /** The session.update for a new connection: the voice, speed, tools and instructions, plus the summary of the talk so far. */
  function sessionUpdate({ voice = DEFAULT_VOICE, speed = 1, tools = [], summary = "", reports = [], context = "" } = {}) {
    let instructions = INSTRUCTIONS;
    // (The app's part: the status board of the chats, Coder's memory notes, past talks, the talk so far kept short. voice-board.js.)
    if (context) instructions += "\n\n" + String(context).slice(0, 8000);
    if (summary) instructions += "\n\nThe conversation so far (you were reconnected to save cost; carry on from here):\n" + summary;
    if (reports.length) instructions += "\n\nNews from the chats to tell the person now:\n" + reports.map((r) => "- " + r).join("\n");
    return {
      type: "session.update",
      session: {
        voice: isVoice(voice) ? voice : DEFAULT_VOICE,
        instructions,
        turn_detection: { type: "server_vad" },
        audio: { input: { format: { type: "audio/pcm", rate: SAMPLE_RATE } }, output: { format: { type: "audio/pcm", rate: SAMPLE_RATE }, speed: clampSpeed(speed) } },
        tools,
      },
    };
  }
  /** A short summary of the talk so far (the last turns, each cut short), for a new connection. At most `max` characters. */
  function summarize(history, max = 1500) {
    const rows = (Array.isArray(history) ? history : []).filter((h) => h && typeof h.text === "string" && h.text.trim())
      .map((h) => (h.who === "ai" ? "You: " : h.who === "tool" ? "Done: " : "Person: ") + h.text.trim().replace(/\s+/g, " ").slice(0, 240));
    const out = [];
    let n = 0;
    for (let i = rows.length - 1; i >= 0; i--) { if (n + rows[i].length + 1 > max) break; out.unshift(rows[i]); n += rows[i].length + 1; }
    return out.join("\n");
  }

  // ── THE TRANSCRIPT (owner-approved, 2026-12-17) ──
  /** How many lines of the talk are kept (on this computer only, userData/voice-transcript.json). */
  const TRANSCRIPT_MAX = 200;
  /**
   * The lines the Transcript shows, oldest first: the AI's on the left under the voice's name, the person's on the right
   * under "You". Tool steps aren't shown.
   */
  function transcriptLines(history, voice = DEFAULT_VOICE) {
    return (Array.isArray(history) ? history : []).filter((h) => h && (h.who === "ai" || h.who === "person") && typeof h.text === "string" && h.text.trim())
      .slice(-TRANSCRIPT_MAX).map((h) => ({ side: h.who === "ai" ? "ai" : "me", name: h.who === "ai" ? voiceName(voice) : "You", text: h.text.trim() }));
  }
  /** A history kept to its last TRANSCRIPT_MAX lines, each a known kind with short text. */
  function cleanHistory(h) {
    return (Array.isArray(h) ? h : []).filter((x) => x && ["ai", "person", "tool"].includes(x.who) && typeof x.text === "string").slice(-TRANSCRIPT_MAX).map((x) => ({ who: x.who, text: x.text.slice(0, 2000), ...(Number.isFinite(x.at) ? { at: x.at } : {}) }));
  }

  // ── THE WAVE ──
  const BARS = 64;
  /**
   * The bars' heights in px: a bell-shaped envelope (taller in the middle), moved by `level` (0..1, the voice being heard or
   * played) and, with no voice, a slow breathing. `t` is the time in ms; `flat` (muted) gives the smallest bars.
   */
  function waveBars({ n = BARS, h = 70, t = 0, level = 0, flat = false } = {}) {
    const out = [];
    const breath = 0.16 + 0.06 * Math.sin(t / 900);
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) / ((n - 1) / 2);
      const env = Math.exp(-x * x * 3.2);
      if (flat) { out.push(3); continue; }
      const jitter = 0.55 + 0.45 * Math.abs(Math.sin(i * 1.7 + t / 170) * Math.cos(i * 0.6 - t / 260));
      const amp = Math.min(1, breath + Math.max(0, Number(level) || 0) * 3.2);
      out.push(Math.max(3, Math.round(h * env * jitter * amp * 10) / 10));
    }
    return out;
  }
  /** A bar's opacity (the outer bars fade). */
  const barOpacity = (i, n = BARS) => { const x = (i - (n - 1) / 2) / ((n - 1) / 2); return +(0.5 + 0.5 * Math.exp(-x * x * 3.2)).toFixed(2); };

  // ── AUDIO HELPERS ──
  /** Float samples (-1..1) to 16-bit PCM bytes, little-endian. */
  function floatToPcm16(f32) {
    const out = new Uint8Array(f32.length * 2);
    const dv = new DataView(out.buffer);
    for (let i = 0; i < f32.length; i++) { const s = Math.max(-1, Math.min(1, f32[i])); dv.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
    return out;
  }
  /** 16-bit PCM bytes to float samples. */
  function pcm16ToFloat(bytes) {
    const n = Math.floor(bytes.length / 2), out = new Float32Array(n);
    const dv = new DataView(bytes.buffer, bytes.byteOffset, n * 2);
    for (let i = 0; i < n; i++) out[i] = dv.getInt16(i * 2, true) / 0x8000;
    return out;
  }
  const rms = (f32) => { let s = 0; for (let i = 0; i < f32.length; i++) s += f32[i] * f32[i]; return f32.length ? Math.sqrt(s / f32.length) : 0; };

  return { VOICES, voiceId, voiceName, isVoice, DEFAULT_VOICE, VOICE_MODELS, REALTIME_URL, SPEED_MIN, SPEED_MAX, clampSpeed, clampVolume, QUIET_MS, PREROLL_MS, SAMPLE_RATE, VAD, makeVad, makeLine, makePreroll, INSTRUCTIONS, sessionUpdate, summarize, TRANSCRIPT_MAX, transcriptLines, cleanHistory, BARS, waveBars, barOpacity, floatToPcm16, pcm16ToFloat, rms };
});
