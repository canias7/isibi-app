// TALKING WITH A MATE (2026-12-25): the voice button in a Mate's chat. The voice is light: it talks and answers simple things, and gives
// real work to the Mate as a message in the same chat (its memory, tools and Permissions), which goes on in the background while the talk
// does; when it ends the voice says the result shortly. What was said is in the chat afterwards as ordinary messages; the sound is kept nowhere.
// The line to the voice goes straight from this device (src/gloopy-voice.mjs hands out a pass for each one) and is open only while there
// is talk. coder.js makes one of these for its Mate view and tells it after each drawing (`drawn`). The parts without a page: mate-voice-logic.js.
(function () {
  const svg = (d, s) => '<svg width="' + (s || 20) + '" height="' + (s || 20) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const I = { mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>', off: '<path d="M9 9V6a3 3 0 0 1 6 0v5M15 14.500a3 3 0 0 1-6-.5M5 11a7 7 0 0 0 11 5.700M19 11a7 7 0 0 1-.6 2.800M12 18v3M4 3l16 17"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', tune: '<path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.500"/><circle cx="8" cy="16" r="2.500"/>', go: '<path d="M9 5l7 7-7 7"/>', play: '<path d="M8 5l11 7-11 7z"/>' };
  const rid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  const PH = () => document.documentElement.classList.contains('ph');
  // (How loud the voice is: this device's own, as the sound it comes out of is. 0 to 100.)
  const VOL = { get: () => { try { const n = localStorage.getItem('gf_mate_volume'); return n === null || !(n >= 0 && n <= 100) ? 100 : Math.round(Number(n)); } catch (e) { return 100; } }, set: (n) => { try { localStorage.setItem('gf_mate_volume', String(n)); } catch (e) { /* not kept */ } } };
  const phone = () => { try { return !(window.gfOne || window.gofartherDesktop) && (!!window.Capacitor || window.matchMedia('(pointer: coarse)').matches); } catch (e) { return false; } };

  window.makeMateVoice = function (X) {
    const L = window.MateVoiceLogic, T = { ...L.T, ...(window.gfMateVoiceTimes || {}) }, { S, call, esc } = X;
    let R = null; // (the talk: null when there is none)
    const uid = () => (window.Auth && window.Auth.userId ? window.Auth.userId() : '');
    const fresh = (g) => ({ g, id: g.id, by: uid(), talk: rid('t'), phase: 'connecting', note: '', at: 0, keys: false, pop: false, muted: false, away: 0, limits: { max: T.max, quiet: T.idle }, sound: L.soundOf(g), info: null,
      ctx: null, stream: null, node: null, gain: null, an: null, src: new Set(), nextAt: 0, level: 0, vad: L.makeVad(), head: L.makePlayhead(), pre: [],
      ws: null, ready: false, opening: false, tries: 0, retry: 0, conv: null, last: 0, spoke: false, talking: false, asks: [], cur: null, dropped: new Set(), awaits: false, unanswered: false, silentAt: 0, probeAt: 0,
      lines: [], users: [], used: [], ended: false, lastTalk: Date.now(), work: null, running: false, next: 0, looking: false, lookAt: 0, card: null, asked: '', askedAt: 0, reports: [], timers: [] });
    const name = () => (R ? X.name(R.g) : 'Mate');
    const live = () => !!R && !R.ended && R.phase !== 'busy';
    const path = (a) => '/projects/' + encodeURIComponent(R.id) + (a ? '/' + a : '');
    const post = (p, b, o) => call(p, { method: 'POST', body: JSON.stringify(b), ...(o || {}) }).catch(() => ({ status: 0, data: null }));
    const errOf = (r, f) => (r && r.data && r.data.error) || f;

    // ── STARTING ──
    async function start(g, { take = false } = {}) {
      if (R && !R.ended && R.phase !== 'busy') {
        if (R.id === g.id) { R.keys = false; paint(); return; }
        if (!(await X.ask('End the current voice chat?', 'You are talking with ' + name() + '. Only one voice chat can be on at a time.', 'End and start'))) return;
        await end('', { quiet: true });
      }
      close(); Object.assign(T, window.gfMateVoiceTimes || {}); const r = R = fresh(g), mine = () => R === r && !r.ended;
      const AC = window.AudioContext || window.webkitAudioContext;
      // (Made while the press still counts as one: an iPhone lets sound out only then.)
      if (AC) { try { r.ctx = new AC(); r.ctx.resume().catch(() => {}); } catch (e) { r.ctx = null; } }
      paint(); focusOn('[data-mv="mute"]');
      if (!r.ctx || !window.AudioWorkletNode || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return fail('Voice chat doesn’t work in this browser. Try the app, or another browser.', false);
      await X.quiet(); if (!mine()) return;
      const s = await post('/voice/mate', { op: 'start', talk: r.talk, mate: g.id, name: name(), ...(take ? { take: true } : {}) });
      if (!mine()) return;
      if (s.status === 409 && s.data && s.data.busy) { r.phase = 'busy'; r.busy = String(s.data.name || 'Mate'); stopSound(); return paint(); }
      if (s.status !== 200) return fail(s.data && s.data.off ? 'Voice chat isn’t set up yet.' : errOf(s, 'Voice chat could not start. Check your internet and try again.'), !(s.data && s.data.off));
      Object.assign(r.limits, (s.data && s.data.limits) || {}); for (const k of ['max', 'quiet']) if (window.gfMateVoiceTimes) r.limits[k] = Math.min(r.limits[k], T[k === 'quiet' ? 'idle' : k]);
      r.at = Date.now();
      if (!(await mic(r))) return;
      await about(r); if (!mine()) return;
      r.timers.push(setInterval(tick, 250), setInterval(anim, 90), setInterval(beat, T.beat));
      wake(true); look(); open();
    }
    /** What the voice knows of this Mate and its chat before the first word. */
    async function about(r) {
      const [own, chat] = await Promise.all([r.g.where === 'local' || r.g.here ? null : call('/gloopy/chats/' + encodeURIComponent(r.id)).catch(() => null), call(path()).catch(() => null)]);
      const d = (own && own.status === 200 && own.data) || {}, evs = (chat && chat.status === 200 && chat.data && chat.data.events) || [];
      r.info = { job: r.g.job || '', memory: d.memory || '', notes: d.notes || '', lines: evs.filter((e) => e && !e.agent && ['user', 'text', 'done'].includes(e.type) && e.text).slice(-14).map((e) => ({ who: e.type === 'user' ? 'you' : 'mate', text: L.shownText(e.text) })) };
    }
    const told = () => { const P = window.gfProfile, who = P && P.get ? String(P.get().name || '').split(' ')[0] : ''; let now = ''; try { now = new Date().toLocaleString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch (e) { /* none */ }
      return L.instructions({ ...R.info, name: name(), person: who, lang: R.sound.lang, now, lines: [...((R.info && R.info.lines) || []), ...R.lines.filter((l) => l.text)], working: !!R.work }); };

    // ── THE MICROPHONE ──
    const MIC = { NotAllowedError: 'Allow the microphone to talk with your Mate: in your browser’s or device’s settings, then try again.', NotFoundError: 'No microphone was found. Connect one and try again.', OverconstrainedError: 'No microphone was found. Connect one and try again.' };
    async function mic(r, again) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
        if (R !== r || r.ended) { stream.getTracks().forEach((t) => t.stop()); return false; }
        if (!again) { await r.ctx.audioWorklet.addModule('/mate-voice-worklet.js'); r.gain = r.ctx.createGain(); r.gain.gain.value = VOL.get() / 100; r.an = r.ctx.createAnalyser(); r.an.fftSize = 512; r.gain.connect(r.an); r.an.connect(r.ctx.destination); r.ctx.onstatechange = () => { if (R === r && !r.ended && r.ctx.state === 'interrupted') lostMic(); }; navigator.mediaDevices.addEventListener && navigator.mediaDevices.addEventListener('devicechange', r.dev = () => { clearTimeout(r.devT); r.devT = setTimeout(() => { if (R === r && !r.ended && !r.away) mic(r, true); }, 600); }); }
        if (R !== r || r.ended) { stream.getTracks().forEach((t) => t.stop()); return false; }
        const old = r.stream, node = r.node; r.stream = stream;
        r.node = new AudioWorkletNode(r.ctx, 'mate-tap'); r.node.port.onmessage = (e) => { if (R === r) heard(e.data); };
        r.ctx.createMediaStreamSource(stream).connect(r.node);
        if (node) { node.port.onmessage = null; node.disconnect(); } if (old) old.getTracks().forEach((t) => { t.onended = t.onmute = null; t.stop(); });
        const t = stream.getAudioTracks()[0]; if (t) { t.enabled = !r.muted; t.onended = () => { if (R === r && !r.ended) mic(r, true); }; t.onmute = () => lostMic(); t.onunmute = () => { clearTimeout(r.takenT); r.takenT = 0; }; }
        return true;
      } catch (e) {
        if (R !== r || r.ended) return false;
        // (Another one was looked for and the one in use still works: it stays.)
        if (again && r.stream && r.stream.getAudioTracks().some((t) => t.readyState === 'live')) return true;
        if (again) end('The microphone was disconnected, so the voice chat ended.'); else fail(MIC[e && e.name] || (e && e.name === 'SecurityError' ? MIC.NotAllowedError : 'The microphone could not be used. Another app may be using it.'));
        return false;
      }
    }
    /** A phone call, or another app, took the microphone: a moment is waited out; longer ends the talk (it never comes back by itself). */
    function lostMic() { const r = R; if (!r || r.ended || r.takenT || r.away) return; r.takenT = setTimeout(() => { const t = r.stream && r.stream.getAudioTracks()[0]; r.takenT = 0; if (R === r && !r.ended && !r.away && ((t && t.muted) || r.ctx.state === 'interrupted')) end('A call or another app took the microphone, so the voice chat ended.'); }, T.taken); }
    function heard(f) {
      const r = R; if (!r || r.ended || r.muted || r.away) return;
      const lv = L.rms(f); r.level = Math.max(lv, r.level * 0.8);
      const v = r.vad.feed(lv);
      if (r.ready) return send({ type: 'input_audio_buffer.append', audio: b64(L.toPcm(f)) });
      r.pre.push(f); const keep = r.vad.on || r.held ? 375 : 15; while (r.pre.length > keep) r.pre.shift(); // (0.6 s before the first word; up to 15 s while connecting)
      if (v === 'start') { r.held = true; r.lastTalk = Date.now(); if (r.phase === 'on') open(); }
    }
    const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); };
    const unb64 = (t) => { const s = atob(t), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };

    // ── THE LINE ──
    const send = (m) => { const w = R && R.ws; if (w && w.readyState === 1) { try { w.send(JSON.stringify(m)); return true; } catch (e) { /* closing */ } } return false; };
    async function open() {
      const r = R; if (!live() || r.ws || r.opening || r.away) return;
      clearTimeout(r.retry); r.retry = 0; r.opening = true; paint();
      const p = await post('/voice/mate', { op: 'line', talk: r.talk }); r.opening = false;
      if (R !== r || r.ended || r.away) return; // (put away meanwhile: no paid line opens where nobody hears it; it does when they are back)
      if (p.status === 410) return end(errOf(p, 'The voice chat ended.'));
      if (p.status !== 200 || !p.data || !p.data.token) return again(p.status === 429 || p.status === 402 || p.data && p.data.limit ? errOf(p, '') : '');
      let ws; try { ws = new WebSocket(L.lineUrl(p.data.url, r.conv, Date.now()), ['xai-client-secret.' + p.data.token]); } catch (e) { return again(''); }
      r.ws = ws; r.asks = []; r.cur = null; r.spoke = false; r.talking = false;
      const slow = setTimeout(() => { if (r.ws === ws && !r.ready) lost(ws); }, 10000);
      ws.onopen = () => { if (r.ws === ws) send(L.sessionUpdate(r.sound, told())); };
      ws.onmessage = (e) => { if (R !== r || r.ws !== ws) return; let m; try { m = JSON.parse(e.data); } catch (x) { return; } r.silentAt = r.probeAt = 0; try { on(m); } catch (x) { try { console.log('mate voice: ' + String((x && x.message) || x).slice(0, 200)); } catch (y) { /* none */ } } };
      ws.onclose = ws.onerror = () => { clearTimeout(slow); lost(ws); };
    }
    function shut() { const r = R, w = r && r.ws; if (!w) return; r.ws = null; r.ready = false; r.cur = null; r.talking = false; r.asks = []; try { w.onclose = w.onerror = w.onmessage = null; w.close(); } catch (e) { /* closed */ } }
    /** What this line still owed (news being told, or asked for, and an answer) is kept for the next one. → whether it owed anything. */
    function owed(r) {
      const waits = r.users.some((l) => !l.drop), mid = !!(r.cur || r.talking || r.unanswered || r.asks.length || waits);
      if (r.cur && r.cur.again) r.reports.unshift(r.cur.again); r.reports.unshift(...r.asks.filter((a) => a.again).map((a) => a.again));
      r.unanswered = !!(r.talking || r.unanswered || waits || (r.cur && !r.cur.again) || r.asks.some((a) => !a.again)); return mid;
    }
    /** The line dropped by itself. */
    function lost(ws) {
      const r = R; if (!r || r.ws !== ws || r.ended) return;
      if (Date.now() - r.upAt > T.lasted) r.tries = 0;
      const mid = owed(r); stopPlay(true); shut();
      if (mid || r.phase === 'connecting' || r.reports.length) again(''); else paint();
    }
    function again(why) {
      const r = R; if (!r || r.ended) return;
      if (why || ++r.tries > T.tries) return r.phase === 'connecting' ? fail(why || 'The voice could not be reached. Check your internet and try again.') : end(why || 'The connection was lost, so the voice chat ended.');
      r.note = 'Connection problem. Trying again…'; clearTimeout(r.retry); if (navigator.onLine !== false) r.retry = setTimeout(open, window.gfMateVoiceTimes ? T.retry || 200 : L.retryDelay(r.tries - 1)); else r.retry = -1; paint();
    }
    window.addEventListener('online', () => { const r = R; if (!live()) return; if (r.retry) { r.retry = 0; open(); } else if (r.note === OFFLINE) { r.note = ''; paint(); } });
    window.addEventListener('offline', () => { const r = R; if (live() && r.ws) { const w = r.ws; r.unanswered = r.unanswered || r.talking || !!r.cur; lost(w); if (live()) { r.note = OFFLINE; paint(); } } });
    const OFFLINE = 'You’re offline. The voice comes back when your internet does.';

    // ── WHAT COMES DOWN IT ──
    function ask(kind, msgs, back) { const r = R; for (const m of msgs) send(m); r.asks.push({ kind, again: back }); r.askedOn = Date.now(); }
    function on(m) {
      const r = R;
      switch (m.type) {
        case 'conversation.created': if (m.conversation && m.conversation.id) r.conv = { id: m.conversation.id, at: Date.now() }; break;
        case 'session.updated':
          if (r.ready) break;
          r.ready = true; r.upAt = Date.now(); r.note = ''; r.phase = 'on'; r.last = Date.now(); r.held = false;
          // (The tries are counted until an answer is done: a line that opens and drops, over and over, isn't tried for ever.)
          for (const f of r.pre.splice(0)) send({ type: 'input_audio_buffer.append', audio: b64(L.toPcm(f)) });
          if (r.unanswered) { r.unanswered = false; const q = [...r.used, ...r.users].reverse().find((l) => l.text); if (r.users.length) r.used = r.users.splice(0); if (q && !r.vad.on) ask('reply', [L.respond('The line dropped before you had finished answering. Answer their last words again, shortly: “' + q.text.slice(0, 300) + '”.')]); }
          paint(); break;
        case 'input_audio_buffer.speech_started': r.talking = true; r.spoke = true; r.awaits = false; r.saidAt = Date.now(); r.last = r.lastTalk = Date.now(); stopPlay(); paint(); break;
        case 'input_audio_buffer.speech_stopped': r.talking = false; r.last = Date.now(); r.silentAt = Date.now(); paint(); break;
        case 'input_audio_buffer.committed': if (m.item_id) lineOf(m.item_id); break;
        case 'conversation.item.input_audio_transcription.completed': { const l = lineOf(m.item_id); l.text = L.said(m.transcript); l.done = true; if (!l.text) l.drop = true; break; }
        case 'conversation.item.input_audio_transcription.failed': { const l = lineOf(m.item_id); l.done = l.drop = true; break; }
        case 'response.created': {
          const id = m.response && m.response.id; let a = r.asks.shift();
          // (Only an answer to the person's words, or one asked for here, is ever said: it never speaks first.)
          if (!a && !r.spoke) { r.dropped.add(id); send({ type: 'response.cancel', response_id: id }); break; }
          if (!a) { r.spoke = false; a = { kind: 'reply' }; }
          if (a.kind === 'reply' && r.users.length) r.used = r.users.splice(0);
          r.cur = { id, kind: a.kind, again: a.again, calls: [], items: new Map() }; r.last = Date.now(); r.silentAt = 0; paint(); break;
        }
        case 'response.output_audio.delta': if (r.cur && r.cur.id === m.response_id && !r.dropped.has(m.response_id)) play(m.item_id, unb64(m.delta || '')); break;
        case 'response.output_audio_transcript.delta': if (r.cur && r.cur.id === m.response_id) r.cur.items.set(m.item_id, (r.cur.items.get(m.item_id) || '') + (m.delta || '')); break;
        case 'response.output_audio_transcript.done': if (r.cur && r.cur.id === m.response_id && m.transcript) r.cur.items.set(m.item_id, m.transcript); break;
        case 'response.function_call_arguments.done': if (r.cur && (!m.response_id || r.cur.id === m.response_id)) r.cur.calls.push(m); break;
        case 'response.done': {
          const c = r.cur, id = m.response && m.response.id; if (!c || (id && c.id !== id)) break;
          r.cur = null; r.last = Date.now(); if (r.conv) r.conv.at = Date.now(); let spoken = '';
          for (const [item, raw] of c.items) { const text = L.said(raw), cut = c.cut && c.cut.get(item), words = cut ? L.heardWords(text, cut[0], cut[1]) : c.stopped ? '' : text; if (!words) continue; spoken += words + ' '; if (c.kind === 'reply' || c.kind === 'tool') r.lines.push({ lid: rid('l'), who: 'mate', text: words, at: Date.now(), item, done: true, ack: c.calls.some((x) => x.name === 'give_work') }); }
          r.awaits = /[?？؟]\s*$/.test(spoken);
          if (c.kind === 'card' && c.again) { r.asked = c.again.card.id; r.askedAt = Date.now(); r.awaits = true; }
          if (!c.stopped) r.tries = 0;
          if (c.calls.length) tools(c, spoken.trim()); else if (c.kind === 'reply') r.used = []; paint(); break;
        }
        case 'error': { const t = String((m.error && (m.error.code || m.error.type)) || ''); if (/rate|quota|limit/i.test(t)) end('The voice is busy right now. Try again in a minute.'); } break;
        default: break;
      }
    }
    function lineOf(item) { const r = R; let l = r.lines.find((x) => x.item === item); if (!l) { l = { lid: rid('l'), who: 'you', text: '', at: Date.now(), start: r.saidAt || Date.now(), item, done: false }; r.lines.push(l); r.users.push(l); } return l; }

    // ── ITS SOUND, AND STOPPING IT ──
    const clock = () => (R && R.ctx ? R.ctx.currentTime - (Number(R.ctx.outputLatency) || 0) : 0), playing = () => !!R && R.src.size > 0;
    function play(item, bytes) {
      const r = R, f = L.fromPcm(bytes); if (!f.length || !r.gain) return;
      const b = r.ctx.createBuffer(1, f.length, 24000); b.copyToChannel(f, 0);
      const s = r.ctx.createBufferSource(); s.buffer = b; s.connect(r.gain); r.nextAt = Math.max(r.ctx.currentTime + 0.05, r.nextAt); s.start(r.nextAt); r.head.add(item, r.nextAt, b.duration); r.nextAt += b.duration;
      const was = r.src.size; r.src.add(s); s.onended = () => { r.src.delete(s); if (!r.src.size && R === r) { r.last = Date.now(); paint(); } }; if (!was) paint();
    }
    /** Talked over (or pressed): silent at once, and the voice is told how much of its answer was heard. */
    function stopPlay(quiet) {
      const r = R; if (!r || !r.ctx) return; const now = clock(), cut = r.head.queued(now), c = r.cur;
      for (const s of r.src) { try { s.onended = null; s.stop(); } catch (e) { /* over */ } } r.src.clear(); r.nextAt = 0;
      for (const id of cut) {
        const h = r.head.heard(id, now), all = r.head.sent(id), l = r.lines.find((x) => x.item === id && x.who === 'mate');
        if (l) { l.text = L.heardWords(l.text, h, all); if (!l.text) l.drop = true; } else if (c) (c.cut = c.cut || new Map()).set(id, [h, all]);
        if (!quiet) send({ type: 'conversation.item.truncate', item_id: id, content_index: 0, audio_end_ms: h });
      }
      r.head.clear(); if (!c) return;
      r.dropped.add(c.id); c.stopped = true;
      setTimeout(() => { if (R === r && r.cur === c) send({ type: 'response.cancel', response_id: c.id }); }, T.cancel);
    }
    function stopSound() { const r = R; if (!r) return; if (r.ctx) stopPlay(true); try { if (r.stream) r.stream.getTracks().forEach((t) => { t.onended = t.onmute = null; t.stop(); }); } catch (e) { /* gone */ } if (r.dev && navigator.mediaDevices.removeEventListener) navigator.mediaDevices.removeEventListener('devicechange', r.dev); try { if (r.ctx) { r.ctx.onstatechange = null; r.ctx.close().catch(() => {}); } } catch (e) { /* closed */ } r.stream = r.ctx = r.gain = r.an = null; r.pre = []; }

    // ── ITS TOOLS ──
    const wordsOf = async (ls) => { for (let i = 0; i < T.words / 100 && ls.some((l) => !l.done); i++) await new Promise((ok) => setTimeout(ok, 100)); return ls.map((l) => l.text).filter(Boolean).join(' '); };
    async function tools(c, spoken) { const r = R; r.toolsOn = true; try { await toolsDo(c, spoken); } finally { r.toolsOn = false; r.last = Date.now(); } }
    async function toolsDo(c, spoken) {
      const r = R, users = r.used; let say = '', talkMore = false;
      for (const k of c.calls) {
        let a = {}, out; try { a = JSON.parse(k.arguments || '{}') || {}; } catch (e) { a = {}; }
        if (k.name === 'give_work') { out = await give(a, users); if (!(out.ok && spoken)) { talkMore = true; say = out.ok ? 'Say in a few words that you are on it.' : 'It was not started. Say why in one short sentence.'; } }
        else if (k.name === 'check_work') { await look(); talkMore = true; out = r.card ? { waiting_for_their_ok: L.cardAsks(r.card), can_be_answered_by_voice: r.card.voice } : r.running ? { working: true, since_seconds: r.work ? Math.round((Date.now() - r.work.at) / 1000) : undefined, last_words: r.lastWords || '' } : { working: false }; }
        else if (k.name === 'stop_work') { const s = await post(path('stop'), {}); if (s.status === 200 && r.work) r.work.stopped = true; talkMore = true; out = s.status === 200 ? { stopped: true } : { error: errOf(s, 'It could not be stopped.') }; look(); X.reload(r.id); }
        else if (k.name === 'answer_ok') { out = await spokenOk(a.yes === true, users); talkMore = true; say = out.ok ? 'Say in a few words that it goes ahead, or that you leave it. Never say it is done.' : ''; }
        else if (k.name === 'end_talk') { r.bye = Date.now(); out = { ok: true }; if (!spoken) { talkMore = true; say = 'Say bye in one or two words.'; } }
        else { out = { error: 'no such tool' }; talkMore = true; }
        if (R !== r || r.ended) return;
        send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: k.call_id, output: JSON.stringify(out) } });
      }
      if (talkMore && r.ready) ask('tool', [L.respond(say)]);
    }
    async function give(a, users) {
      const r = R, task = String(a.task || '').trim(); if (!task) return { ok: false, error: 'Say what to do.' };
      if (r.card && a.instead !== true) return { ok: false, error: 'A card is waiting for their OK: ' + L.cardAsks(r.card) + '. ' + (r.card.voice ? 'Ask them about it first.' : 'They answer it on the screen first.') + ' If they clearly want this instead, call give_work again with instead: true.' };
      for (const l of users) l.given = true;
      const text = L.taskText(await wordsOf(users), task), p = X.pick();
      let m = null; const mid = 'mv' + rid(''); for (let i = 0; i < 3 && (!m || m.status === 0); i++) { if (i) await new Promise((ok) => setTimeout(ok, 700)); m = await post(path('message'), { mid, text, ...p }); }
      if (R !== r) return { ok: false };
      if (m.status !== 200) { for (const l of users) l.given = false; return { ok: false, error: errOf(m, 'The message could not be sent.') }; }
      r.work = { at: Date.now(), text }; r.running = true; r.card = null; r.next = 0; r.lookAt = 0; X.reload(r.id); paint();
      return { ok: true, ...(m.data && m.data.queued ? { queued: 'It is read by the work already going on.' } : {}) };
    }
    async function spokenOk(yes, users) {
      const r = R; await look(); const c = r.card;
      if (!c) return { ok: false, error: 'No card is waiting.' };
      if (!c.voice) return { ok: false, error: 'This one can’t be answered by voice. They use the card on the screen.' };
      if (r.asked !== c.id) { r.asked = c.id; r.askedAt = Date.now(); return { ok: false, error: 'You have not asked them about this yet. Ask now: may you do this? ' + L.cardAsks(c) }; }
      const w = await wordsOf(users), said = L.yesNo(w), after = users.length > 0 && users.every((l) => l.start >= r.askedAt - 1500);
      if (yes && (said !== 'yes' || !after)) return { ok: false, error: 'That was not a clear yes. Ask again and wait for yes or no, or tell them to use the card.' };
      if (!yes && said === 'yes') return { ok: false, error: 'They said yes, not no. Ask again.' };
      for (const l of users) l.given = true;
      const e = await answer(c, yes, true); return e ? { ok: false, error: e } : { ok: true };
    }
    /** A card's yes or no: by voice, or its buttons here. → why it did not go through, or "". */
    async function answer(c, yes, byVoice) {
      const r = R; if (r.answering === c.id) return ''; r.answering = c.id;
      try {
        const a = c.here ? await post(path('answer'), { pid: c.id, choice: yes ? 'yes' : 'no' }) : await post(path('approve'), { id: c.id, decision: yes ? 'once' : 'deny', ...(byVoice ? { by: 'voice' } : {}), go: X.pick() });
        if (a.status !== 200) { if (a.data && a.data.byHand) c.voice = false; return errOf(a, 'The answer could not be sent.'); }
        r.card = null; r.work = r.work || { at: Date.now(), text: '' }; r.running = true; r.next = 0;
        // (The server goes on by itself: 2026-12-29.)
        if (!c.here) { if (a.data && a.data.late) return a.data.late; if (!a.data || !a.data.went) { const m = await post(path('message'), { mid: 'mv' + rid(''), text: (a.data && a.data.said) || 'Answered.', card: true, ...X.pick() }); if (m.status !== 200) return errOf(m, 'The answer was kept, but your Mate could not go on.'); } r.work.text = (a.data && a.data.said) || 'Answered.'; }
        X.reload(r.id); paint(); return '';
      } finally { r.answering = ''; }
    }

    // ── THE WORK IN THE BACKGROUND ──
    async function look() {
      const r = R; if (!live() || r.looking) return; r.looking = true; r.lookAt = Date.now();
      const here = !!(r.g.where === 'local' || r.g.here);
      try {
        const q = here ? await call(path('voice')) : await call(path('state') + '?since=' + r.next), d = q && q.status === 200 ? q.data : null; if (R !== r || r.ended) return;
        if (q && q.status === 404) return end('That Mate was deleted.');
        if (!d) return;
        const evs = d.events || []; for (const e of evs) if (e && e.type === 'text' && !e.agent && e.text) r.lastWords = String(e.text).slice(0, 300);
        if (d.running) { r.apps = here ? [] : [...(r.next ? r.apps || [] : []), ...evs.filter((e) => e && (e.type === 'elicit' || e.type === 'permanswer'))]; r.next = here ? 0 : d.next || r.next; r.running = true; const c = r.card && r.card.id; setCard(here ? L.cardOf({ here: true }, evs) : L.appCard(r.apps)); if (!here && (r.card && r.card.id) !== c) X.reload(r.id); return; }
        const was = r.running, seen = !!r.card; r.running = false; r.next = 0;
        if (!was && !seen && !r.work && r.looked) return;
        r.looked = true;
        const g = await call(path()); if (R !== r || r.ended || g.status !== 200 || !g.data) return;
        const p = { ...g.data.project, ...(here ? { here: true } : {}) }, all = g.data.events || [];
        if (p.status === 'running' || (g.data.queue || []).length) { r.running = p.status === 'running'; return; }
        const c = r.card && r.card.id; setCard(L.cardOf(p, all));
        // (The chat beside the talk shows what the work ended with, and its card.)
        if (was || r.work || (r.card && r.card.id) !== c) X.reload(r.id);
        if (r.card || !r.work) return;
        const w = r.work; r.work = null; r.reports.push({ report: outcome(all, w) });
      } catch (e) { /* the next look */ } finally { r.looking = false; paint(); }
    }
    function outcome(evs, w) {
      let i = w.text ? evs.findLastIndex((e) => e && e.type === 'user' && e.text === w.text) : -1; if (i < 0) i = evs.findLastIndex((e) => e && e.type === 'user' && !e.voice);
      const l = evs.slice(i + 1).filter((e) => e && !e.agent && !e.voice), words = l.filter((e) => ['text', 'done', 'question'].includes(e.type) && e.text).map((e) => String(e.text).trim()), bad = l.filter((e) => e.type === 'error').pop();
      const stopped = w.stopped || l.some((e) => e.type === 'stopped' || (e.type === 'note' && e.text === 'Stopped.'));
      return { state: stopped ? 'stopped' : bad ? 'failed' : 'done', text: [...new Set(words.slice(-3)), ...(bad ? [bad.text] : [])].join('\n') };
    }
    /** The card on the screen. Only the talk's own work is ever spoken of. */
    function setCard(c) { const r = R, was = r.card; if (!c) { if (was) { r.card = null; r.reports = r.reports.filter((x) => !x.card); } return; } if (was && was.id === c.id) return; r.card = c; if (r.work) r.reports.push({ card: c }); }
    /** One piece of news said, when nobody is talking. */
    function news() {
      const r = R; if (!r.reports.length || r.away) return;
      if (!r.ready) { if (!r.ws && !r.opening && !r.retry) open(); return; }
      if (r.talking || r.cur || r.asks.length || playing() || r.vad.on || r.toolsOn || Date.now() - r.last < 400) return;
      const x = r.reports.shift(); if (x.card && (!r.card || r.card.id !== x.card.id)) return;
      if (x.card) { ask('card', L.cardMessages(x.card), x); } else ask('report', L.reportMessages(x.report), x);
    }

    // ── EACH QUARTER SECOND ──
    function tick() {
      const r = R, now = Date.now(); if (!live()) return;
      if (now - r.at >= r.limits.max) return end('This voice chat reached its longest time, an hour. Start a new one to go on.');
      if (r.away) { if (now - r.away > T.away) end('The voice chat ended while the app was in the background.'); return; }
      const still = !r.talking && !r.cur && !playing() && !r.asks.length;
      if (r.bye && still && now - r.bye > 700) return end('');
      if (now - r.lastTalk > r.limits.quiet && !r.work && !r.running && still) return end('It was quiet for ten minutes, so the voice chat ended.');
      if ((r.work || r.running || r.card) && now - r.lookAt > (r.card && !r.running ? T.look * 2 : T.look)) look();
      news();
      // (Nobody talks: the line, which costs by the minute, closes. The first word opens it again, and nothing of it is missed.)
      if (r.ready && still && !r.vad.on && !r.reports.length && now - r.last > (r.awaits ? T.waiting : T.quiet)) { r.tries = 0; shut(); paint(); }
      if (r.ready && r.silentAt && !r.cur && now - r.silentAt > T.heard) { if (!r.probeAt) { r.probeAt = now; const s = r.silentAt; send({ type: 'session.update', session: { turn_detection: { type: 'server_vad', idle_timeout_ms: null } } }); r.silentAt = s; } else if (now - r.probeAt > T.probe) { r.unanswered = true; lost(r.ws); } }
      // (Asked to speak and nothing came: the line is dead in some way. A new one, and what was to be said is said there.)
      if (r.ready && r.asks.length && !r.cur && now - r.askedOn > T.heard) lost(r.ws);
      if (still && !r.toolsOn && now - r.last > 1200 && now >= (r.saveAt || 0)) save();
    }
    async function beat() { const r = R; if (!live()) return; const b = await post('/voice/mate', { op: 'beat', talk: r.talk }); if (R === r && b.status === 410) end(errOf(b, 'The voice chat ended.')); }

    // ── WHAT WAS SAID, INTO THE CHAT ──
    async function save(last, r = R) {
      if (!r) return; if (r.saving) { if (!last) return; if (last !== 'gone') for (let i = 0; i < 50 && r.saving; i++) await new Promise((ok) => setTimeout(ok, 100)); } const now = Date.now(), out = [];
      let n = 0; // (the pieces so far: one request takes 40)
      for (const l of r.lines) { if (l.sent || l.drop || l.given || l.ack) continue; if (!l.done) { if (!last && now - l.at < 5000) break; if (!l.text) { l.drop = true; continue; } } if (!last && ((r.used.includes(l) && r.cur) || (r.users.includes(l) && now - l.at < 15000))) break; out.push(l); }
      if (!out.length) return; r.saving = true;
      const go = out.filter((l, i) => (n += L.pieces(l).length) <= 40 || !i), b = { lines: go.flatMap(L.pieces).slice(0, 40).map((l) => ({ lid: l.lid, who: l.who, text: l.text, at: l.at })) }, p = '/projects/' + encodeURIComponent(r.id) + '/voice'; // (this talk's own Mate: at its end the window is gone already, or another Mate's is open)
      let s = null; for (let i = 0; i < (last ? 4 : 1); i++) { if (i) await new Promise((ok) => setTimeout(ok, 1500 * i)); if (uid() !== r.by) { s = { status: 403 }; break; } /* (somebody else is signed in here since: never into their chat) */ s = await post(p, b, last === 'gone' ? { keepalive: true } : {}); if (s.status === 200 || NEVER.includes(s.status)) break; }
      r.saving = false; if (s && s.status === 200) { go.forEach((l) => { l.sent = true; }); X.reload(r.id); if (last && out.length > go.length) return save(last, r); }
      else if (s) r.saveAt = NEVER.includes(s.status) ? Infinity : Date.now() + (T.again || 5000); // (kept trying four times a second otherwise)
      return s ? s.status : 0;
    }
    /** The connection was gone at its end: its last words are kept here and sent once it is back, while the page is open. */
    const NEVER = [400, 403, 404]; // (answers that stay the same, however often it is asked: a deleted Mate's)
    async function sendLater(r) {
      const left = () => r.lines.some((l) => l.text && !l.sent && !l.drop && !l.given && !l.ack);
      for (let i = 0; i < 60 && left(); i++) { await new Promise((ok) => setTimeout(ok, T.later || 15000)); if (!left()) return; const st = await save(true, r); if (NEVER.includes(st)) return; }
    }

    // ── ENDING ──
    function fail(text, retry = true) { const r = R; if (!r) return; r.retryOk = retry; return end(text); }
    async function end(text, { quiet = false, gone = false } = {}) {
      const r = R; if (!r || r.ended) return; const had = r.at > 0;
      stopPlay(true);
      // (Ended in the middle of an answer: what was heard of it, which the chat already shows, is kept.)
      if (r.cur && ['reply', 'tool'].includes(r.cur.kind)) for (const [item, raw] of r.cur.items) { const cut = r.cur.cut && r.cur.cut.get(item), words = cut ? L.heardWords(L.said(raw), cut[0], cut[1]) : ''; if (words && !r.lines.some((l) => l.item === item)) r.lines.push({ lid: rid('l'), who: 'mate', text: words, at: Date.now(), item, done: true }); }
      r.ended = true; r.phase = 'ended'; r.note = text || ''; r.timers.forEach(clearInterval); clearTimeout(r.retry); clearTimeout(r.takenT); clearTimeout(r.devT); shut(); stopSound(); wake(false); X.keep(r.id, events());
      if (r.retryOk === undefined) r.retryOk = true;
      const fin = had ? Promise.all([save(gone ? 'gone' : true), post('/voice/mate', { op: 'end', talk: r.talk }, gone ? { keepalive: true } : {})]) : null;
      if (!text || quiet) close(); else paint();
      if (fin && !gone) { const [st] = await fin; if (!NEVER.includes(st)) await sendLater(r); if (r.lines.some((l) => l.sent)) X.reload(r.id); }
    }
    /** Nothing of it left on the page. */
    function close() { if (R && !R.ended && R.phase !== 'busy') return; R = null; paint(); }
    let lock = null;
    function wake(on) { if (!on) { if (lock) lock.release().catch(() => {}); lock = null; return; } if (navigator.wakeLock && !document.hidden) navigator.wakeLock.request('screen').then((l) => { if (live()) lock = l; else l.release().catch(() => {}); }, () => {}); }
    // THE APP IN THE BACKGROUND, OR THE SCREEN LOCKED, on a phone: nothing is heard or said meanwhile; back within two minutes, it goes on.
    document.addEventListener('visibilitychange', () => {
      const r = R; if (!live() || !r.at) return;
      if (document.hidden && phone()) { r.away = Date.now(); if (owed(r) && r.cur && !r.cur.again && r.src.size) r.unanswered = false; /* (an answer they already heard some of isn't said again) */ stopPlay(); shut(); clearTimeout(r.retry); r.note = ''; r.vad.reset(); r.pre = []; if (r.stream) r.stream.getAudioTracks().forEach((t) => { t.enabled = false; }); setTimeout(() => { if (R === r && r.away && document.hidden) end('The voice chat ended while the app was in the background.'); }, T.away); save(); }
      else if (!document.hidden && r.away) { const long = Date.now() - r.away > T.away; r.away = 0; if (long) return end('The voice chat ended while the app was in the background.'); if (r.ctx) r.ctx.resume().catch(() => {}); const t = r.stream && r.stream.getAudioTracks()[0]; if (t) t.enabled = !r.muted; if (!t || t.readyState !== 'live') mic(r, true); r.last = Date.now(); r.lastTalk = Math.max(r.lastTalk, Date.now() - T.idle / 2); r.retry = 0; if (r.timers.length && (r.phase === 'connecting' || r.unanswered || r.reports.length)) open(); wake(true); look(); }
      paint();
    });
    window.addEventListener('pagehide', () => { if (live()) end('', { gone: true }); });

    // ── ON THE PAGE (2026-12-26): on a computer a black panel at the right, with the chat and its live words beside it (under the Mate's
    // computer when that is open); on a phone a shadow from the bottom, and only the words being said now over the blurred chat. A small
    // bar over the chat while its card is answered on a phone, the computer fills the screen, or another page shows ──
    let box = null, bar = null, popEl = null, drawnAs = '';
    const word = () => { const r = R; return r.phase === 'connecting' ? 'Connecting…' : r.away ? 'Paused' : r.retry || (r.opening && r.tries) ? 'Reconnecting…' : playing() ? 'Talking' : r.cur && !r.muted ? 'Thinking…' : r.muted ? 'Muted' : 'Listening'; };
    const mood = () => { const r = R; return r.ended || r.phase === 'busy' ? 'off' : r.phase === 'connecting' || r.retry ? 'wait' : playing() ? 'talk' : r.cur ? 'think' : r.muted ? 'off' : 'listen'; };
    const btn = (k, label, ic, o = '') => '<button type="button" data-mv="' + k + '" aria-label="' + label + '" data-tip="' + label + '" ' + o + '>' + svg(I[ic]) + '</button>';
    const scr = () => { const root = X.root(); return root && root.querySelector(':scope > #cdScr'); };
    function shows() { const root = X.root(), c = scr(); return !!(R && !R.keys && !(c && c.matches('.is-full, .ph-scr')) && root && !root.hidden && root.getClientRects().length && S.project && S.project.id === R.id && !document.documentElement.classList.contains('gf-one-away') && !(window.CoderPage && window.CoderPage.cur)); }
    function cardHTML() {
      const c = R.card; if (!c) return '';
      return '<div class="mv-card" role="group" aria-label="' + esc(name()) + ' needs you"><small>' + (c.voice ? 'Needs your OK' : 'Needs you') + '</small><b>' + esc(c.what) + '</b>' + (c.sends ? '<p>' + esc(c.sends) + '</p>' : c.e.site ? '<p>' + esc(c.e.site) + '</p>' : '') + (R.cardErr ? '<p role="alert">' + esc(R.cardErr) + '</p>' : '') + '<div>' +
        (c.voice ? '<button type="button" class="gls-pill" data-mv="no">Decline</button><button type="button" class="gls-pill is-main" data-mv="yes">Allow</button>' : '<button type="button" class="gls-pill is-main" data-mv="card">Show the card</button>') + '</div></div>';
    }
    // (The words as they are heard: what was said, then what comes next, lighter.)
    const said = (l) => { const h = R.head.heard(l.item, clock()), all = R.head.sent(l.item), t = l.text; if (!playing() || !all || h >= all) return [t, '']; const a = L.heardWords(t, h, all).replace(/[\s….]+$/, ''), n = a && t.startsWith(a) ? a.length : 0; return [t.slice(0, n), t.slice(n)]; };
    /** What was said and is not in the chat's own record yet, for the chat beside the panel. The last one of its Mate's may still be being said. */
    function chat() {
      const r = R; if (!r) return []; const have = new Set((S.events || []).map((e) => e && e.lid).filter(Boolean)), on = new Set(r.head.queued(r.ctx ? clock() : 0)), out = [];
      for (const l of r.lines) if (l.text && !l.drop && !l.given && !have.has(l.lid) && (!l.ack || on.has(l.item))) out.push(l);
      if (r.cur && !r.cur.stopped && ['reply', 'tool'].includes(r.cur.kind)) for (const [item, raw] of r.cur.items) { const text = L.said(raw); if (text) out.push({ lid: 'now-' + item, who: 'mate', text, at: Date.now(), item }); }
      return out;
    }
    const MARK = '\uE000';
    const events = () => chat().map((l, i, a) => { const now = l.who === 'mate' && i === a.length - 1 && !!R.ctx, [x, y] = now ? said(l) : [l.text, '']; return { type: l.who === 'you' ? 'user' : 'text', voice: true, lid: l.lid, at: l.at, text: now ? x + MARK + y : l.text }; });
    const lit = (h) => h.replace(/\uE000([^<]*)/g, '<span class="mv-rest">$1</span>');
    /** The words being said now, for a phone: the sentence it is at, or the person's own while the answer is made. */
    function nowWords() {
      const r = R; let l = null;
      if (playing()) { const on = new Set(r.head.queued(clock())); for (const [item, raw] of (r.cur && r.cur.items) || []) if (on.has(item) && !l) l = { item, text: L.said(raw) }; l = r.lines.find((x) => x.who === 'mate' && on.has(x.item)) || l; if (!l) return ['', '']; }
      else { l = [...r.lines].reverse().find((x) => x.text && !x.drop); return l && l.who === 'you' && (r.cur || Date.now() - l.at < 6000) ? [l.text, ''] : ['', '']; }
      const [a, b] = said(l), from = Math.max(0, ...[...a.matchAll(/[.!?…。！？]["”’)]*\s+(?=\S)/g)].map((m) => m.index + m[0].length).filter((n) => n < a.length)), end = /[.!?…。！？](?=\s|$)/.exec(b);
      return [a.slice(from), end ? b.slice(0, end.index + 1) : b];
    }
    const wave = (n) => '<span class="mv-wave" aria-hidden="true">' + '<i></i>'.repeat(n) + '</span>';
    function html() {
      const r = R, ph = PH(), row = !ph && !!scr(), end = r.ended || r.phase === 'busy', more = r.note || (r.card ? '' : r.work || r.running ? 'Working on it in the background' : '');
      const what = r.phase === 'busy' ? '<p class="mv-note">You are in a voice chat with ' + esc(r.busy) + ' in another window or on another device.</p><div class="mv-row"><button type="button" class="gls-pill is-main" data-mv="take">Move it here</button><button type="button" class="gls-pill" data-mv="shut">Not now</button></div>'
        : r.ended ? '<p class="mv-note" role="alert">' + esc(r.note) + '</p><div class="mv-row">' + (r.retryOk ? '<button type="button" class="gls-pill is-main" data-mv="again">' + (r.at && r.info ? 'Talk again' : 'Try again') + '</button>' : '') + '<button type="button" class="gls-pill" data-mv="shut">Close</button></div>' : '';
      const st = end ? '' : '<p class="mv-st" role="status">' + word() + '</p>', sub = end ? what : '<p class="mv-sub"' + (r.note ? ' role="alert"' : '') + '>' + esc(more) + '</p>' + cardHTML();
      const foot = end ? '' : '<div class="mv-foot">' + (ph ? wave(41) : '') + '<div class="mv-bar">' + btn('mute', r.muted ? 'Unmute' : 'Mute', r.muted ? 'off' : 'mic', 'aria-pressed="' + r.muted + '"') + btn('opt', 'Voice settings', 'tune', 'aria-haspopup="dialog" aria-expanded="' + r.pop + '"').replace(r.pop ? / data-tip="[^"]*"/ : /$^/, '') + btn('end', 'End voice chat', 'x', 'class="is-end"') + '</div></div>';
      if (ph) return '<div class="mv-veil" aria-hidden="true"></div>' + (end ? '' : '<div class="mv-shade" aria-hidden="true"></div>') + '<div class="mv-mid"><h2>' + esc(name()) + '</h2>' + st + (end || r.card ? '' : '<button type="button" class="mv-say" data-mv="hush" aria-label="Stop talking" tabindex="' + (mood() === 'talk' ? 0 : -1) + '"><span></span><span class="mv-rest"></span></button>') + sub + '</div>' + foot;
      return '<div class="mv-mid"><div class="mv-who"><button type="button" class="mv-fig" data-mv="hush" aria-label="Stop talking" tabindex="' + (mood() === 'talk' ? 0 : -1) + '">' + X.fig(row ? 46 : 104, r.g) + '</button><div><h2>' + esc(name()) + '</h2>' + st + '</div>' + (row && !end ? wave(29) : '') + '</div>' + (row || end ? '' : wave(33)) + sub + '</div>' + foot;
    }
    const barHTML = () => { const r = R; return '<button type="button" class="mv-back" data-mv="back">' + X.fig(22, r.g) + '<b>' + esc(name()) + '</b><span role="status">' + esc(r.ended ? r.note : r.card ? 'Needs you' : word()) + '</span></button>' + (r.ended || r.phase === 'busy' ? btn('shut', 'Close', 'x') : btn('mute', r.muted ? 'Unmute' : 'Mute', r.muted ? 'off' : 'mic', 'aria-pressed="' + r.muted + '"') + btn('end', 'End voice chat', 'x')); };
    const put = (el, h, r) => { if (el._h === h) return; const a = el.contains(document.activeElement) ? document.activeElement.closest('[data-mv]') : null, k = a && a.dataset.mv; el._h = h; el.innerHTML = h; if (k) { const b = el.querySelector('[data-mv="' + k + '"]') || el.querySelector('[data-mv="mute"],[data-mv="again"],[data-mv="shut"]'); if (b) b.focus(); } };
    function paint() {
      const r = R, on = !!r, full = shows(), H = document.documentElement.classList; H.toggle('mv-live', live()); H.toggle('mv-full', full);
      const root = X.root(); if (root) { root.classList.toggle('mv-on', full); root.classList.toggle('mv-typ', on && !full); }
      // (The chat's own bar says what the voice is doing, and the chat holds its words: drawn again when either changed.)
      const as = on && live() && root && !root.hidden && S.project && S.project.id === r.id ? word() + '|' + chat().map((l) => l.lid + (l.who === 'you' ? l.text.length : '')).join() : ''; if (as !== drawnAs) { drawnAs = as; if (root && !root.hidden) setTimeout(() => X.look(), 0); }
      if (popEl && !(full && r.pop && live())) { popEl.remove(); popEl = null; if (r) r.pop = false; }
      if (!on) { if (box) box.remove(); if (bar) bar.remove(); box = bar = null; return; }
      if (full) {
        if (bar) { bar.remove(); bar = null; }
        if (!box) { box = document.createElement('section'); box.onclick = press; document.body.append(box); }
        box.className = 'mv' + (PH() ? ' is-ph' : scr() ? ' is-row' : '') + (live() ? '' : ' is-end') + (PH() && scr() ? ' has-pc' : '') + (r.card && live() ? ' has-card' : '');
        box.setAttribute('aria-label', 'Voice chat with ' + name()); box.dataset.mood = mood(); put(box, html()); words(); place();
      } else {
        if (box) { box.remove(); box = null; }
        // (Its Mate's own page not showing: the talk goes on under this small bar. One that ended with nothing to say is gone.)
        if (!bar) { bar = document.createElement('div'); bar.className = 'mv-pill'; bar.setAttribute('role', 'group'); bar.onclick = press; document.body.append(bar); }
        bar.setAttribute('aria-label', 'Voice chat with ' + name()); bar.dataset.mood = mood(); put(bar, barHTML()); place();
      }
    }
    const text = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
    /** The words of now, in place: on a phone over the chat, on a computer in the chat's last bubble. */
    function words() {
      if (!R || !box) return;
      const b = box.querySelector('.mv-say'); if (b) { const [x, y] = nowWords(); text(b.firstChild, x); text(b.lastChild, y); b.hidden = !(x || y); return; }
      const root = X.root(), e = PH() ? null : root && [...root.querySelectorAll('.cd-thread .mv-rest')].pop(), l = e && chat().filter((x) => x.who === 'mate').pop(); if (!l || !R.ctx) return;
      const log = root.querySelector('#cdLog'), low = log && log.scrollHeight - log.scrollTop - log.clientHeight < 60, [x, y] = said(l), p = e.previousSibling;
      if (p && p.nodeType === 3) { if (p.data !== x) p.data = x; } else if (x) e.before(x); text(e, y); if (low) log.scrollTop = log.scrollHeight;
    }
    function place() {
      const root = X.root(), seen = root && root.getClientRects().length, head = seen ? root.querySelector('.gls-head') : null, a = seen ? root.getBoundingClientRect() : { left: 0, right: innerWidth, top: 0, width: innerWidth, height: innerHeight, bottom: innerHeight }, hr = head && head.getClientRects().length ? head.getBoundingClientRect() : null, top = hr ? hr.bottom : a.top, c = scr(), cr = c && c.getClientRects().length ? c.getBoundingClientRect() : null, low = innerHeight <= 520;
      if (box && PH()) { Object.assign(box.style, { left: a.left + 'px', top: top + 'px', width: a.width + 'px', height: Math.max(0, innerHeight - top) + 'px' }); box.style.setProperty('--at', (cr ? Math.max(0, cr.bottom - top) + 16 : Math.max(24, Math.min(130, (innerHeight - top) * .17))) + 'px'); }
      else if (box) { const wide = innerWidth > 1100, gap = wide ? 20 : 12, w = wide ? 420 : a.width - 2 * gap, y = cr ? cr.bottom + 10 : a.top + (low ? 58 : 84); Object.assign(box.style, { left: a.right - gap - w + 'px', top: y + 'px', width: w + 'px', height: Math.max(0, a.bottom - (low ? 8 : gap) - y) + 'px' }); }
      if (bar) Object.assign(bar.style, { left: a.left + a.width / 2 + 'px', top: Math.max(8, top + 8) + 'px', maxWidth: Math.max(200, a.width - 24) + 'px' });
      if (popEl && box) { const b = box.querySelector('[data-mv="opt"]'); if (b) { const q = b.getBoundingClientRect(), w = popEl.offsetWidth; Object.assign(popEl.style, { left: Math.max(8, Math.min(innerWidth - w - 8, q.left + q.width / 2 - w / 2)) + 'px', bottom: innerHeight - q.top + 12 + 'px', maxHeight: Math.max(120, q.top - 20) + 'px' }); } }
    }
    window.addEventListener('resize', () => { if (R) place(); });
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let wasFull = null, wasScr = '';
    function anim() {
      const r = R; if (!live()) return;
      let v = 0; if (playing() && r.an) { const b = new Float32Array(r.an.fftSize); r.an.getFloatTimeDomainData(b); v = L.rms(b); } else { v = r.muted ? 0 : r.level; r.level *= 0.85; }
      const f = shows(); const c = scr(), k = c ? c.className : ''; if (f !== wasFull || k !== wasScr) { wasFull = f; wasScr = k; paint(); } else place();
      const el = box || bar, m = mood(); if (el) { const lv = Math.min(1, v * 5); el.style.setProperty('--mv', lv.toFixed(2)); if (box && !still.matches) { const w = box.querySelectorAll('.mv-wave i'), n = w.length; w.forEach((x, i) => { const e = Math.sin(Math.PI * (i + .5) / n) ** 1.6; x.style.height = Math.round(6 + 94 * Math.min(1, e * (.12 + lv * (.45 + .7 * Math.random())))) + '%'; }); } if (el.dataset.mood !== m) paint(); else words(); }
    }
    function focusOn(s) { const e = box && box.querySelector(s); if (e) e.focus(); }
    function pop(on, hand) {
      const r = R; r.pop = on; if (popEl) { popEl.remove(); popEl = null; } paint(); if (!on || !box) return;
      const p = popEl = document.createElement('div'); p.className = 'mv-pop'; p.tabIndex = -1; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Voice settings'); p.innerHTML = popHTML(r.sound) + '<p class="gls-err" role="alert" hidden></p>'; document.body.append(p); place();
      p.onkeydown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); pop(false); focusOn('[data-mv="opt"]'); } };
      p.querySelectorAll('[data-more]').forEach((b) => { b.onclick = () => { const s = b.nextElementSibling, on = s.hidden; p.querySelectorAll('[data-more]').forEach((x) => { x.nextElementSibling.hidden = true; x.setAttribute('aria-expanded', 'false'); }); s.hidden = !on; b.setAttribute('aria-expanded', String(on)); if (on) s.querySelector('input').focus(); }; });
      p.querySelectorAll('select').forEach((x) => { x.addEventListener('change', () => { x.closest('.mv-r').querySelector('em').textContent = x.selectedOptions[0].textContent; }); });
      const v = p.querySelector('[data-vol]'); v.oninput = () => { p.querySelector('.mv-volv').textContent = v.value + '%'; VOL.set(v.value); if (r.gain) r.gain.gain.value = v.value / 100; };
      bind(p, async (s) => { const was = r.sound; r.sound = s; const ok = await X.saveSound(r.g, s); if (R !== r || r.ended) return; const e = p.querySelector('.gls-err'); if (e) { e.hidden = ok === true; e.textContent = ok === true ? '' : ok; } if (JSON.stringify(was) === JSON.stringify(s)) return; if (!r.away && r.phase === 'on') { owed(r); stopPlay(true); shut(); open(); } });
      (hand ? p : p.querySelector('select')).focus(); // (its first row, from the keyboard)
    }
    document.addEventListener('pointerdown', (e) => { if (R && R.pop && box && !e.target.closest('.mv-pop,[data-mv="opt"]')) pop(false); }, true);
    async function press(e) {
      const b = e.target.closest('[data-mv]'), r = R; if (!b || !r) return; const k = b.dataset.mv;
      if (k === 'hush') { if (playing()) { stopPlay(); r.last = Date.now(); paint(); } }
      else if (k === 'opt') pop(!r.pop, e.detail > 0);
      else if (k === 'mute') { r.muted = !r.muted; if (r.stream) r.stream.getAudioTracks().forEach((t) => { t.enabled = !r.muted; }); r.vad.reset(); r.pre = []; r.level = 0;
        // (Muted in the middle of a word: a second of silence lets what was said be answered.)
        if (r.muted && r.ready) for (let i = 0; i < 25; i++) send({ type: 'input_audio_buffer.append', audio: b64(new Uint8Array(1920)) }); paint(); }
      else if (k === 'card') { if (PH()) r.keys = true; paint(); X.reload(r.id); X.typing(true); }
      else if (k === 'back') { r.keys = false; if (!shows()) X.open(r.g); paint(); focusOn('[data-mv]'); }
      else if (k === 'end') { await end(''); X.typing(); }
      else if (k === 'shut') { r.ended = true; close(); X.typing(); }
      else if (k === 'again') { const g = r.g; close(); start(X.fresh(g)); }
      else if (k === 'take') { const g = r.g; r.ended = true; close(); start(g, { take: true }); }
      else if ((k === 'yes' || k === 'no') && r.card) { b.disabled = true; const err = await answer(r.card, k === 'yes', false); if (R === r) { r.cardErr = err; if (box) box._h = ''; paint(); } }
    }

    // ── A MATE'S VOICE AND SPEED in its Edit window; those, its language and how loud it is in a talk's own settings ──
    const opt = (v, n, on) => '<option value="' + v + '"' + (on ? ' selected' : '') + '>' + n + '</option>', voices = (s) => L.VOICES.map((v) => opt(v.toLowerCase(), v, v.toLowerCase() === s.voice)).join('');
    function fieldsHTML(s) {
      return '<div class="mv-set"><label class="gls-l" for="glsVoice">Voice</label><div class="mv-v"><select id="glsVoice" class="gls-in" data-s="voice">' + voices(s) + '</select><button type="button" class="gls-pill" data-sample>' + svg(I.play, 14) + '<span>Listen</span></button></div><input type="hidden" data-s="lang" value="' + s.lang + '">' +
        '<label class="gls-l" for="glsVspeed">Speed <output>' + s.speed.toFixed(1) + '×</output></label><input id="glsVspeed" type="range" min="' + L.SPEED[0] + '" max="' + L.SPEED[1] + '" step="0.1" value="' + s.speed + '" data-s="speed"></div>';
    }
    function popHTML(s) {
      const go = '<i aria-hidden="true">' + svg(I.go, 15) + '</i>', pick = (k, n, now, os) => '<label class="mv-r"><span>' + n + '</span><em>' + now + '</em>' + go + '<select data-s="' + k + '" aria-label="' + n + '">' + os + '</select></label>', slide = (k, n, now, inp) => '<button type="button" class="mv-r" data-more="' + k + '" aria-expanded="false"><span>' + n + '</span><em>' + now + '</em>' + go + '</button><div class="mv-sl" hidden>' + inp + '</div>';
      return pick('voice', 'Voice', L.VOICES.find((v) => v.toLowerCase() === s.voice) || 'Ara', voices(s)) + pick('lang', 'Language', L.langName(s.lang), L.LANGS.map((l) => opt(l[0], l[1], l[0] === s.lang)).join('')) +
        slide('speed', 'Speed', '<output>' + s.speed.toFixed(1) + '×</output>', '<input type="range" aria-label="Speed" min="' + L.SPEED[0] + '" max="' + L.SPEED[1] + '" step="0.1" value="' + s.speed + '" data-s="speed">') +
        slide('volume', 'Volume', '<b class="mv-volv">' + VOL.get() + '%</b>', '<input type="range" aria-label="Volume" min="0" max="100" step="1" value="' + VOL.get() + '" data-vol>');
    }
    const read = (el) => ({ voice: el.querySelector('[data-s="voice"]').value, lang: el.querySelector('[data-s="lang"]').value, speed: Number(el.querySelector('[data-s="speed"]').value) });
    let sound = null;
    const hush = () => { const s = sound; sound = null; if (s) { try { s.stop(); } catch (e) { /* over */ } } };
    function bind(el, changed) {
      const sp = el.querySelector('[data-s="speed"]'), out = el.querySelector('output'); sp.oninput = () => { out.textContent = Number(sp.value).toFixed(1) + '×'; };
      el.querySelectorAll('[data-s]').forEach((x) => { x.addEventListener('change', () => { hush(); if (changed) changed(read(el)); }); });
      const b = el.querySelector('[data-sample]'); if (!b) return; const t = b.querySelector('span'), idle = () => { t.textContent = 'Listen'; b.disabled = false; };
      b.onclick = async () => {
        if (sound) { hush(); return idle(); }
        const AC = window.AudioContext || window.webkitAudioContext, err = el.closest('form') && el.closest('form').querySelector('.gls-err'), bad = (m) => { idle(); if (err) { err.textContent = m; err.hidden = !m; } };
        let ctx = null; try { ctx = new AC(); ctx.resume().catch(() => {}); } catch (e) { return bad('Sound doesn’t work in this browser.'); }
        b.disabled = true; t.textContent = 'Loading…'; const r = await post('/voice/sample', { voice: read(el).voice });
        if (r.status !== 200 || !r.data || !r.data.audio) { ctx.close(); return bad(r.status === 503 ? 'Voice chat isn’t set up yet.' : errOf(r, 'The sample could not be played.')); }
        try { const buf = await ctx.decodeAudioData(unb64(r.data.audio).buffer), s = ctx.createBufferSource(); if (!el.isConnected) return ctx.close(); s.buffer = buf; s.connect(ctx.destination); s.onended = () => { if (sound === s) sound = null; ctx.close().catch(() => {}); idle(); }; sound = s; s.start(); bad(''); t.textContent = 'Stop'; } catch (e) { ctx.close(); bad('The sample could not be played.'); }
      };
    }

    const api = { on: live, id: () => (R ? R.id : ''), start, end: (t) => end(t || ''), drawn: () => { if (R) paint(); }, fields: (g) => fieldsHTML(L.soundOf(g)), bind, read, hush, shown: L.shownText, events, lit, word: () => (live() ? word() : ''), _r: () => R };
    window.gfMateVoice = api;
    return api;
  };
})();
