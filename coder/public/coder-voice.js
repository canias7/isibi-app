// VOICE DICTATION ON THE PAGE (owner-approved, 2026-12-01): the reference app's /voice .
// This file is the part with no screen of its own: the settings (kept in this browser), the microphone and its recording,
// the word count and putting text at the cursor. coder.js draws the mic button and the line under the box, in Coder's tab
// and in Gloopy's, and sends the finished recording to /api/coder/transcribe (Workers AI Whisper). The audio is never kept:
// it lives in this page until it is sent, and in that one request.
(function (root) {
  'use strict';
  /** the reference app's supported dictation languages, with its names ("Supported dictation languages"). */
  const LANGS = [['cs', 'Czech'], ['da', 'Danish'], ['nl', 'Dutch'], ['en', 'English'], ['fr', 'French'], ['de', 'German'], ['el', 'Greek'], ['hi', 'Hindi'], ['id', 'Indonesian'], ['it', 'Italian'], ['ja', 'Japanese'], ['ko', 'Korean'], ['no', 'Norwegian'], ['pl', 'Polish'], ['pt', 'Portuguese'], ['ru', 'Russian'], ['es', 'Spanish'], ['sv', 'Swedish'], ['tr', 'Turkish'], ['uk', 'Ukrainian']];
  const KEY = 'gf_voice', SESSIONS = 'gf_voice_sessions';
  /** the reference app's limits: a recording stops by itself at 10 minutes ("dictation stopped at its 10m limit"). */
  const MAX_MS = 10 * 60 * 1000;
  /** Hold mode's warmup: recording starts at this many key-repeat events of a held Space ("keep holding…" until then). */
  const WARM_REPEATS = 3;

  /** The `voice` settings ({ enabled, mode, autoSubmit }) and the dictation `language`, as the reference app's settings file has them. */
  function clean(s) {
    const o = s && typeof s === 'object' ? s : {};
    const lang = langCode(o.language);
    return { enabled: o.enabled === true, mode: o.mode === 'tap' ? 'tap' : 'hold', autoSubmit: o.autoSubmit === true, language: lang || 'en', languageSet: String(o.language || '') };
  }
  function settings(store) {
    try { return clean(JSON.parse((store || root.localStorage).getItem(KEY) || '{}')); } catch (e) { return clean({}); }
  }
  function save(patch, store) {
    const now = settings(store), next = clean({ ...now, language: now.languageSet || now.language, ...patch });
    try { (store || root.localStorage).setItem(KEY, JSON.stringify({ enabled: next.enabled, mode: next.mode, autoSubmit: next.autoSubmit, language: next.language })); } catch (e) { /* not kept */ }
    return next;
  }
  /** A BCP 47 code or a language name ("japanese", "ja-JP") to a supported code, or '' when it is not one of them. */
  function langCode(v) {
    const t = String(v || '').trim().toLowerCase();
    if (!t) return '';
    const hit = LANGS.find(([c, n]) => c === t || n.toLowerCase() === t || c === t.split(/[-_]/)[0]);
    return hit ? hit[0] : '';
  }

  /** "For the first three sessions with voice dictation enabled": counted once per page load while it is on. */
  function countSession(store) {
    const s = store || root.localStorage;
    try { const n = Number(s.getItem(SESSIONS) || 0) + 1; s.setItem(SESSIONS, String(n)); return n; } catch (e) { return 1; }
  }
  function sessionsSeen(store) { try { return Number((store || root.localStorage).getItem(SESSIONS) || 0); } catch (e) { return 0; } }

  /** Words, for the three-word rule. Japanese, Chinese and Thai count each word (Intl.Segmenter where the browser has it). */
  function wordCount(text) {
    const t = String(text || '').trim();
    if (!t) return 0;
    if (/[぀-ヿ㐀-鿿฀-๿]/.test(t) && root.Intl && Intl.Segmenter) {
      let n = 0; for (const s of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(t)) if (s.isWordLike) n++;
      return n;
    }
    return t.split(/\s+/).filter(Boolean).length;
  }

  /** The transcript put in at the cursor ("the cursor stays at the end of the inserted text"), with a space between words. */
  function insertAt(value, start, end, text) {
    const v = String(value || ''), t = String(text || '').trim();
    const a = Math.max(0, Math.min(Number.isInteger(start) ? start : v.length, v.length)), b = Math.max(a, Math.min(Number.isInteger(end) ? end : a, v.length));
    if (!t) return { value: v, pos: a };
    const before = v.slice(0, a), after = v.slice(b);
    const lead = before && !/\s$/.test(before) ? ' ' : '';
    const tail = after && !/^\s/.test(after) ? ' ' : '';
    const value2 = before + lead + t + tail + after;
    return { value: value2, pos: (before + lead + t).length };
  }

  /** What /voice says when it turns dictation on (the reference app: "Turned on voice mode (hold). Hold space to record. Dictation
   *  language: en (/config to change)."); Settings is this page's /config. */
  function onText(st) {
    return 'Turned on voice mode (' + st.mode + '). ' + (st.mode === 'tap' ? 'Tap space to record.' : 'Hold space to record.') + ' Dictation language: ' + st.language + ' (Settings to change).';
  }
  /** /voice [hold|tap|off]: the new settings and what to say, or { error }. */
  function command(arg, now) {
    const a = String(arg || '').trim().toLowerCase();
    if (a && !['hold', 'tap', 'off'].includes(a)) return { error: 'Usage: /voice [hold|tap|off]' };
    if (a === 'off' || (!a && now.enabled)) return { patch: { enabled: false }, text: 'Voice mode disabled.' };
    return { patch: { enabled: true, mode: a || now.mode }, on: true };
  }

  /** "Voice input is failing repeatedly and has been paused": three failures within 10 seconds pause it until 10 seconds
   *  have passed since the first of them. */
  function failures() {
    let list = [];
    return {
      add(at) { list = list.filter((t) => at - t < 10000); list.push(at); },
      paused(at) { list = list.filter((t) => at - t < 10000); return list.length >= 3; },
      clear() { list = []; },
    };
  }

  /** The browser's own words for a microphone that could not open, as the reference app's troubleshooting messages. */
  function micError(e) {
    const n = e && e.name;
    if (n === 'NotAllowedError' || n === 'SecurityError') return 'Microphone access is denied. Allow the microphone for this site in your browser (or the app) and try again.';
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'Voice mode needs a microphone, and none was found.';
    if (n === 'NotReadableError' || n === 'AbortError') return 'Voice mode needs a microphone, and the browser couldn’t open one.';
    return 'Voice mode needs a microphone, and the browser couldn’t open one.';
  }
  function supported() {
    return !!(root.navigator && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && root.MediaRecorder);
  }
  /** The type to record in: Opus in WebM where the browser has it (Chrome, Firefox, Electron, Android), else MP4 (Safari, iPhone). */
  function pickType() {
    const MR = root.MediaRecorder;
    for (const t of ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4']) { try { if (MR && MR.isTypeSupported && MR.isTypeSupported(t)) return t; } catch (e) { /* next */ } }
    return '';
  }

  /** The microphone check /voice runs when it turns dictation on: opened and closed again at once. */
  async function micCheck() {
    if (!supported()) return 'Voice mode isn’t available in this browser.';
    try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach((t) => t.stop()); return ''; } catch (e) { return micError(e); }
  }

  /**
   * One recording: `start()` opens the microphone (rejecting with the reference app's words when it cannot), `level` is 0–1 for the
   * button's meter, `stop()` gives { blob, seconds, heard } and closes the microphone, `cancel()` throws it all away.
   */
  function recorder(onLevel) {
    let stream = null, rec = null, ctx = null, raf = 0, chunks = [], t0 = 0, peak = 0, done = null;
    const close = () => {
      if (raf) cancelAnimationFrame(raf); raf = 0;
      if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null;
      if (ctx) { try { ctx.close(); } catch (e) { /* closed */ } } ctx = null;
    };
    return {
      async start() {
        if (!supported()) throw new Error('Voice mode isn’t available in this browser.');
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }); } catch (e) { throw new Error(micError(e)); }
        const type = pickType();
        try { rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32000 }); } catch (e) { close(); throw new Error('Voice mode isn’t available in this browser.'); }
        chunks = []; peak = 0;
        rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = () => { const blob = new Blob(chunks, { type: (rec.mimeType || type || 'audio/webm').split(';')[0] }); chunks = []; const r = { blob, seconds: Math.max(1, Math.ceil((Date.now() - t0) / 1000)), heard: peak > 0.02 }; close(); if (done) done(r); };
        // THE LEVEL (the reference app: the cursor "rises and falls with your microphone level"): also how silence is told apart.
        try {
          const AC = root.AudioContext || root.webkitAudioContext;
          ctx = new AC(); const an = ctx.createAnalyser(); an.fftSize = 512; ctx.createMediaStreamSource(stream).connect(an);
          const buf = new Uint8Array(an.fftSize);
          const tick = () => { an.getByteTimeDomainData(buf); let sum = 0; for (let i = 0; i < buf.length; i++) { const x = (buf[i] - 128) / 128; sum += x * x; } const lvl = Math.min(1, Math.sqrt(sum / buf.length) * 4); if (lvl > peak) peak = lvl; if (onLevel) onLevel(lvl); raf = requestAnimationFrame(tick); };
          tick();
        } catch (e) { peak = 1; /* no meter: never call it silence */ }
        t0 = Date.now(); rec.start(1000);
      },
      stop() { return new Promise((res) => { if (!rec || rec.state === 'inactive') { close(); return res(null); } done = res; rec.stop(); }); },
      cancel() { done = null; try { if (rec && rec.state !== 'inactive') { rec.onstop = null; rec.stop(); } } catch (e) { /* stopped */ } chunks = []; close(); },
      get ms() { return t0 ? Date.now() - t0 : 0; },
    };
  }

  const api = { LANGS, MAX_MS, WARM_REPEATS, settings, save, langCode, countSession, sessionsSeen, wordCount, insertAt, onText, command, failures, micError, supported, pickType, micCheck, recorder };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CoderVoice = api;
})(typeof window !== 'undefined' ? window : globalThis);
