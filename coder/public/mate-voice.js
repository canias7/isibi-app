// TALKING WITH A MATE (2026-12-25): the voice button in a Mate's chat. The voice is light: it talks and answers simple things, and gives
// real work to the Mate as a message in the same chat (its memory, tools and Permissions), which goes on in the background while the talk
// does; when it ends the voice says the result shortly. What was said is in the chat afterwards as ordinary messages; the sound is kept nowhere.
// The line to the voice goes straight from this device (src/gloopy-voice.mjs hands out a pass for each one) and is open only while there
// is talk. coder.js makes one of these for its Mate view and tells it after each drawing (`drawn`). The parts without a page: mate-voice-logic.js.
(function () {
  const svg = (d, s) => '<svg width="' + (s || 20) + '" height="' + (s || 20) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const I = { mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>', off: '<path d="M9 9V6a3 3 0 0 1 6 0v5M15 14.500a3 3 0 0 1-6-.5M5 11a7 7 0 0 0 11 5.700M19 11a7 7 0 0 1-.6 2.800M12 18v3M4 3l16 17"/>', keys: '<rect x="2.500" y="6" width="19" height="12" rx="2.500"/><path d="M6.500 10h.01M10 10h.01M14 10h.01M17.500 10h.01M7.500 14h9"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', tune: '<path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.500"/><circle cx="8" cy="16" r="2.500"/>', play: '<path d="M8 5l11 7-11 7z"/>' };
  const rid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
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
        if (!again) { await r.ctx.audioWorklet.addModule('/mate-voice-worklet.js'); r.gain = r.ctx.createGain(); r.an = r.ctx.createAnalyser(); r.an.fftSize = 512; r.gain.connect(r.an); r.an.connect(r.ctx.destination); r.ctx.onstatechange = () => { if (R === r && !r.ended && r.ctx.state === 'interrupted') lostMic(); }; navigator.mediaDevices.addEventListener && navigator.mediaDevices.addEventListener('devicechange', r.dev = () => { clearTimeout(r.devT); r.devT = setTimeout(() => { if (R === r && !r.ended && !r.away) mic(r, true); }, 600); }); }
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
      if (R !== r || r.ended) return;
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
    /** The line dropped by itself. */
    function lost(ws) {
      const r = R; if (!r || r.ws !== ws || r.ended) return;
      const mid = !!(r.cur || r.talking || r.unanswered || r.asks.length); if (r.cur && r.cur.again) r.reports.unshift(r.cur.again); r.reports.unshift(...r.asks.filter((a) => a.again).map((a) => a.again));
      stopPlay(true); r.unanswered = !!(r.talking || r.unanswered || (r.cur && !r.cur.again) || r.asks.some((a) => !a.again)); shut();
      if (mid || r.phase === 'connecting' || r.reports.length) again(''); else paint();
    }
    function again(why) {
      const r = R; if (!r || r.ended) return;
      if (why || ++r.tries > T.tries) return r.phase === 'connecting' ? fail(why || 'The voice could not be reached. Check your internet and try again.') : end(why || 'The connection was lost, so the voice chat ended.');
      r.note = 'Connection problem. Trying again…'; clearTimeout(r.retry); if (navigator.onLine !== false) r.retry = setTimeout(open, window.gfMateVoiceTimes ? T.retry || 200 : L.retryDelay(r.tries - 1)); else r.retry = -1; paint();
    }
    window.addEventListener('online', () => { if (live() && r0().retry) { r0().retry = 0; open(); } });
    window.addEventListener('offline', () => { const r = R; if (live() && r.ws) { const w = r.ws; r.unanswered = r.unanswered || r.talking || !!r.cur; lost(w); if (live()) { r.note = 'You’re offline. The voice comes back when your internet does.'; paint(); } } });
    const r0 = () => R;

    // ── WHAT COMES DOWN IT ──
    function ask(kind, msgs, back) { const r = R; for (const m of msgs) send(m); r.asks.push({ kind, again: back }); r.askedOn = Date.now(); }
    function on(m) {
      const r = R;
      switch (m.type) {
        case 'conversation.created': if (m.conversation && m.conversation.id) r.conv = { id: m.conversation.id, at: Date.now() }; break;
        case 'session.updated':
          if (r.ready) break;
          r.ready = true; r.tries = 0; r.note = ''; r.phase = 'on'; r.last = Date.now(); r.held = false;
          for (const f of r.pre.splice(0)) send({ type: 'input_audio_buffer.append', audio: b64(L.toPcm(f)) });
          if (r.unanswered) { r.unanswered = false; const q = [...r.lines].reverse().find((l) => l.who === 'you' && l.text); if (q && !r.vad.on) ask('reply', [L.respond('The line dropped before you had finished answering. Answer their last words again, shortly: “' + q.text.slice(0, 300) + '”.')]); }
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
          if (c.calls.length) tools(c, spoken.trim()); paint(); break;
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
        else if (k.name === 'check_work') { await look(); talkMore = true; out = r.card ? { waiting_for_their_ok: r.card.what, can_be_answered_by_voice: r.card.voice } : r.running ? { working: true, since_seconds: r.work ? Math.round((Date.now() - r.work.at) / 1000) : undefined, last_words: r.lastWords || '' } : { working: false }; }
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
      if (r.card && a.instead !== true) return { ok: false, error: 'A card is waiting for their OK: ' + r.card.what + '. ' + (r.card.voice ? 'Ask them about it first.' : 'They answer it on the screen first.') + ' If they clearly want this instead, call give_work again with instead: true.' };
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
      if (r.asked !== c.id) { r.asked = c.id; r.askedAt = Date.now(); return { ok: false, error: 'You have not asked them about this yet. Ask now: may you do this? ' + c.what }; }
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
        const a = c.here ? await post(path('answer'), { pid: c.id, choice: yes ? 'yes' : 'no' }) : await post(path('approve'), { id: c.id, decision: yes ? 'once' : 'deny', ...(byVoice ? { by: 'voice' } : {}) });
        if (a.status !== 200) { if (a.data && a.data.byHand) c.voice = false; return errOf(a, 'The answer could not be sent.'); }
        r.card = null; r.work = r.work || { at: Date.now(), text: '' }; r.running = true; r.next = 0;
        if (!c.here) { const m = await post(path('message'), { mid: 'mv' + rid(''), text: (a.data && a.data.said) || 'Answered.', card: true, ...X.pick() }); if (m.status !== 200) return errOf(m, 'The answer was kept, but your Mate could not go on.'); r.work.text = (a.data && a.data.said) || 'Answered.'; }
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
        if (d.running) { r.next = here ? 0 : d.next || r.next; r.running = true; setCard(here ? L.cardOf({ here: true }, evs) : null); return; }
        const was = r.running, seen = !!r.card; r.running = false; r.next = 0;
        if (!was && !seen && !r.work && r.looked) return;
        r.looked = true;
        const g = await call(path()); if (R !== r || r.ended || g.status !== 200 || !g.data) return;
        const p = { ...g.data.project, ...(here ? { here: true } : {}) }, all = g.data.events || [];
        if (p.status === 'running' || (g.data.queue || []).length) { r.running = p.status === 'running'; return; }
        setCard(L.cardOf(p, all));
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
      if (r.ready && still && !r.vad.on && !r.reports.length && now - r.last > (r.awaits ? T.waiting : T.quiet)) { shut(); paint(); }
      if (r.ready && r.silentAt && !r.cur && now - r.silentAt > T.heard) { if (!r.probeAt) { r.probeAt = now; const s = r.silentAt; send({ type: 'session.update', session: { turn_detection: { type: 'server_vad', idle_timeout_ms: null } } }); r.silentAt = s; } else if (now - r.probeAt > T.probe) { r.unanswered = true; lost(r.ws); } }
      // (Asked to speak and nothing came: the line is dead in some way. A new one, and what was to be said is said there.)
      if (r.ready && r.asks.length && !r.cur && now - r.askedOn > T.heard) lost(r.ws);
      if (still && !r.toolsOn && now - r.last > 1200) save();
    }
    async function beat() { const r = R; if (!live()) return; const b = await post('/voice/mate', { op: 'beat', talk: r.talk }); if (R === r && b.status === 410) end(errOf(b, 'The voice chat ended.')); }

    // ── WHAT WAS SAID, INTO THE CHAT ──
    async function save(last, r = R) {
      if (!r) return; if (r.saving) { if (!last) return; if (last !== 'gone') for (let i = 0; i < 50 && r.saving; i++) await new Promise((ok) => setTimeout(ok, 100)); } const now = Date.now(), out = [];
      for (const l of r.lines) { if (l.sent || l.drop || l.given || l.ack) continue; if (!l.done) { if (!last && now - l.at < 5000) break; if (!l.text) { l.drop = true; continue; } } if (!last && ((r.used.includes(l) && r.cur) || (r.users.includes(l) && now - l.at < 15000))) break; out.push(l); }
      if (!out.length) return; r.saving = true;
      const b = { lines: out.slice(0, 40).map((l) => ({ lid: l.lid, who: l.who, text: l.text, at: l.at })) }, p = '/projects/' + encodeURIComponent(r.id) + '/voice'; // (this talk's own Mate: at its end the window is gone already, or another Mate's is open)
      let s = null; for (let i = 0; i < (last ? 4 : 1); i++) { if (i) await new Promise((ok) => setTimeout(ok, 1500 * i)); if (uid() !== r.by) { s = { status: 403 }; break; } /* (somebody else is signed in here since: never into their chat) */ s = await post(p, b, last === 'gone' ? { keepalive: true } : {}); if (s.status === 200 || NEVER.includes(s.status)) break; }
      r.saving = false; if (s && s.status === 200) { out.slice(0, 40).forEach((l) => { l.sent = true; }); if (last || r.keys) X.reload(r.id); if (last && out.length > 40) return save(last, r); }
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
      stopPlay(true); r.ended = true; r.phase = 'ended'; r.note = text || ''; r.timers.forEach(clearInterval); clearTimeout(r.retry); clearTimeout(r.takenT); clearTimeout(r.devT); shut(); stopSound(); wake(false);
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
      if (document.hidden && phone()) { r.away = Date.now(); stopPlay(); shut(); r.vad.reset(); r.pre = []; if (r.stream) r.stream.getAudioTracks().forEach((t) => { t.enabled = false; }); setTimeout(() => { if (R === r && r.away && document.hidden) end('The voice chat ended while the app was in the background.'); }, T.away); save(); }
      else if (!document.hidden && r.away) { const long = Date.now() - r.away > T.away; r.away = 0; if (long) return end('The voice chat ended while the app was in the background.'); if (r.ctx) r.ctx.resume().catch(() => {}); const t = r.stream && r.stream.getAudioTracks()[0]; if (t) t.enabled = !r.muted; if (!t || t.readyState !== 'live') mic(r, true); r.last = Date.now(); r.lastTalk = Math.max(r.lastTalk, Date.now() - T.idle / 2); wake(true); look(); }
      paint();
    });
    window.addEventListener('pagehide', () => { if (live()) end('', { gone: true }); });

    // ── ON THE PAGE: the talk in the Mate's own place, or a small bar over the chat once "Keyboard" is pressed or another page shows ──
    let box = null, bar = null;
    const word = () => { const r = R; return r.phase === 'connecting' ? 'Connecting…' : r.away ? 'Paused' : r.retry || (r.opening && r.tries) ? 'Reconnecting…' : playing() ? 'Talking' : r.cur && !r.muted ? 'Thinking…' : r.muted ? 'Muted' : 'Listening'; };
    const mood = () => { const r = R; return r.ended || r.phase === 'busy' ? 'off' : r.phase === 'connecting' || r.retry ? 'wait' : playing() ? 'talk' : r.cur ? 'think' : r.muted ? 'off' : 'listen'; };
    const btn = (k, label, ic, o = '') => '<button type="button" data-mv="' + k + '" aria-label="' + label + '" data-tip="' + label + '" ' + o + '>' + svg(I[ic]) + '</button>';
    function shows() { const root = X.root(); return !!(R && !R.keys && root && !root.hidden && root.getClientRects().length && S.project && S.project.id === R.id && !document.documentElement.classList.contains('gf-one-away') && !(window.CoderPage && window.CoderPage.cur)); }
    function cardHTML() {
      const c = R.card; if (!c) return '';
      return '<div class="mv-card" role="group" aria-label="' + esc(name()) + ' needs you"><small>' + (c.voice ? 'Needs your OK' : 'Needs you') + '</small><b>' + esc(c.what) + '</b>' + (c.e.site ? '<p>' + esc(c.e.site) + '</p>' : '') + (R.cardErr ? '<p role="alert">' + esc(R.cardErr) + '</p>' : '') + '<div>' +
        (c.voice ? '<button type="button" class="gls-pill is-main" data-mv="yes">Allow</button><button type="button" class="gls-pill" data-mv="no">Not now</button>' : '<button type="button" class="gls-pill is-main" data-mv="card">Show the card</button>') + '</div></div>';
    }
    function html() {
      const r = R, shape = X.fig(phone() || innerWidth < 700 ? 150 : 190, r.g), end = r.ended || r.phase === 'busy';
      return '<div class="mv-mid"><button type="button" class="mv-fig" data-mv="hush" aria-label="Stop talking" tabindex="' + (mood() === 'talk' ? 0 : -1) + '">' + shape + '</button><h2>' + esc(name()) + '</h2>' +
        (r.phase === 'busy' ? '<p class="mv-note">You are in a voice chat with ' + esc(r.busy) + ' in another window or on another device.</p><div class="mv-row"><button type="button" class="gls-pill is-main" data-mv="take">Move it here</button><button type="button" class="gls-pill" data-mv="shut">Not now</button></div>'
          : r.ended ? '<p class="mv-note" role="alert">' + esc(r.note) + '</p><div class="mv-row">' + (r.retryOk ? '<button type="button" class="gls-pill is-main" data-mv="again">' + (r.at && r.info ? 'Talk again' : 'Try again') + '</button>' : '') + '<button type="button" class="gls-pill" data-mv="shut">Close</button></div>'
          : '<p class="mv-st" role="status">' + word() + '</p><p class="mv-sub"' + (r.note ? ' role="alert"' : '') + '>' + esc(r.note || (r.card ? '' : r.work || r.running ? 'Working on it in the background' : '')) + '</p>' + cardHTML()) + '</div>' +
        (end ? '' : '<div class="mv-foot">' + '<div class="mv-bar">' + btn('opt', 'Voice, speed and language', 'tune', 'aria-haspopup="true" aria-expanded="' + r.pop + '"').replace(r.pop ? / data-tip="[^"]*"/ : /$^/, '') + btn('mute', r.muted ? 'Unmute' : 'Mute', r.muted ? 'off' : 'mic', 'aria-pressed="' + r.muted + '"') + btn('keys', 'Back to typing', 'keys') + btn('end', 'End voice chat', 'x', 'class="is-end"') + '</div></div>');
    }
    const barHTML = () => { const r = R; return '<button type="button" class="mv-back" data-mv="back">' + X.fig(22, r.g) + '<b>' + esc(name()) + '</b><span role="status">' + esc(r.ended ? r.note : r.card ? 'Needs you' : word()) + '</span></button>' + (r.ended || r.phase === 'busy' ? btn('shut', 'Close', 'x') : btn('mute', r.muted ? 'Unmute' : 'Mute', r.muted ? 'off' : 'mic', 'aria-pressed="' + r.muted + '"') + btn('end', 'End voice chat', 'x')); };
    const put = (el, h, r) => { if (el._h === h) return; const a = el.contains(document.activeElement) ? document.activeElement.closest('[data-mv]') : null, k = a && a.dataset.mv; el._h = h; el.querySelectorAll(':scope > :not(.mv-pop)').forEach((x) => x.remove()); el.insertAdjacentHTML('afterbegin', h); if (k) { const b = el.querySelector('[data-mv="' + k + '"]') || el.querySelector('[data-mv="mute"],[data-mv="again"],[data-mv="shut"]'); if (b) b.focus(); } };
    function paint() {
      const r = R, on = !!r, full = shows(); document.documentElement.classList.toggle('mv-live', live());
      const root = X.root(); if (root) { root.classList.toggle('mv-on', full); root.classList.toggle('mv-typ', on && !full); }
      if (!on) { if (box) box.remove(); if (bar) bar.remove(); box = bar = null; return; }
      if (full) {
        if (bar) { bar.remove(); bar = null; }
        if (!box) { box = document.createElement('section'); box.className = 'mv'; box.onclick = press; box.onkeydown = (e) => { if (e.key === 'Escape' && R && R.pop) { e.stopPropagation(); pop(false); focusOn('[data-mv="opt"]'); } }; document.body.append(box); }
        box.setAttribute('aria-label', 'Voice chat with ' + name()); box.dataset.mood = mood(); put(box, html()); place();
      } else {
        if (box) { box.remove(); box = null; r.pop = false; }
        // (Its Mate's own page not showing, or typing: the talk goes on under this small bar. One that ended with nothing to say is gone.)
        if (!bar) { bar = document.createElement('div'); bar.className = 'mv-pill'; bar.setAttribute('role', 'group'); bar.onclick = press; document.body.append(bar); }
        bar.setAttribute('aria-label', 'Voice chat with ' + name()); bar.dataset.mood = mood(); put(bar, barHTML()); place();
      }
    }
    function place() {
      const root = X.root(), head = root && root.getClientRects().length ? root.querySelector('.gls-head') : null, a = root && root.getClientRects().length ? root.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight, bottom: innerHeight }, top = head ? head.getBoundingClientRect().bottom : a.top;
      if (box) Object.assign(box.style, { left: a.left + 'px', top: top + 'px', width: a.width + 'px', height: Math.max(0, a.bottom - top) + 'px' });
      if (bar) Object.assign(bar.style, { left: a.left + a.width / 2 + 'px', top: Math.max(8, top + 8) + 'px', maxWidth: Math.max(200, a.width - 24) + 'px' });
    }
    window.addEventListener('resize', () => { if (R) place(); });
    let wasFull = null;
    function anim() {
      const r = R; if (!live()) return;
      let v = 0; if (playing() && r.an) { const b = new Float32Array(r.an.fftSize); r.an.getFloatTimeDomainData(b); v = L.rms(b); } else { v = r.muted ? 0 : r.level; r.level *= 0.85; }
      const f = shows(); if (f !== wasFull) { wasFull = f; paint(); } else place();
      const el = box || bar, m = mood(); if (el) { el.style.setProperty('--mv', Math.min(1, v * 5).toFixed(2)); if (el.dataset.mood !== m) paint(); }
    }
    function focusOn(s) { const e = box && box.querySelector(s); if (e) e.focus(); }
    function pop(on) {
      const r = R; r.pop = on; paint(); const old = box && box.querySelector('.mv-pop'); if (old) old.remove(); if (!on || !box) return;
      const p = document.createElement('div'); p.className = 'mv-pop'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Voice, speed and language'); p.innerHTML = fieldsHTML(r.sound, false) + '<p class="gls-err" role="alert" hidden></p>'; box.append(p);
      bind(p, async (s) => { const was = r.sound; r.sound = s; const ok = await X.saveSound(r.g, s); if (R !== r || r.ended) return; const e = p.querySelector('.gls-err'); if (e) { e.hidden = ok === true; e.textContent = ok === true ? '' : ok; } if (JSON.stringify(was) === JSON.stringify(s)) return; if (!r.away && r.phase === 'on') { stopPlay(true); shut(); open(); } });
      p.querySelector('select').focus();
    }
    document.addEventListener('pointerdown', (e) => { if (R && R.pop && box && !e.target.closest('.mv-pop,[data-mv="opt"]')) pop(false); }, true);
    async function press(e) {
      const b = e.target.closest('[data-mv]'), r = R; if (!b || !r) return; const k = b.dataset.mv;
      if (k === 'hush') { if (playing()) { stopPlay(); r.last = Date.now(); paint(); } }
      else if (k === 'opt') pop(!r.pop);
      else if (k === 'mute') { r.muted = !r.muted; if (r.stream) r.stream.getAudioTracks().forEach((t) => { t.enabled = !r.muted; }); r.vad.reset(); r.pre = []; r.level = 0;
        // (Muted in the middle of a word: a second of silence lets what was said be answered.)
        if (r.muted && r.ready) for (let i = 0; i < 25; i++) send({ type: 'input_audio_buffer.append', audio: b64(new Uint8Array(1920)) }); paint(); }
      else if (k === 'keys' || k === 'card') { r.keys = true; paint(); X.reload(r.id); X.typing(k === 'card'); }
      else if (k === 'back') { r.keys = false; if (!shows()) X.open(r.g); paint(); focusOn('[data-mv]'); }
      else if (k === 'end') { await end(''); X.typing(); }
      else if (k === 'shut') { r.ended = true; close(); X.typing(); }
      else if (k === 'again') { const g = r.g; close(); start(X.fresh(g)); }
      else if (k === 'take') { const g = r.g; r.ended = true; close(); start(g, { take: true }); }
      else if ((k === 'yes' || k === 'no') && r.card) { b.disabled = true; const err = await answer(r.card, k === 'yes', false); if (R === r) { r.cardErr = err; if (box) box._h = ''; paint(); } }
    }

    // ── A MATE'S VOICE, LANGUAGE AND SPEED: in its Edit window, and the small panel in a talk ──
    function fieldsHTML(s, sample = true) {
      const opt = (v, n, on) => '<option value="' + v + '"' + (on ? ' selected' : '') + '>' + n + '</option>', id = sample ? 'glsV' : 'mvV';
      return '<div class="mv-set"><label class="gls-l" for="' + id + 'oice">Voice</label><div class="mv-v"><select id="' + id + 'oice" class="gls-in" data-s="voice">' + L.VOICES.map((v) => opt(v.toLowerCase(), v, v.toLowerCase() === s.voice)).join('') + '</select>' + (sample ? '<button type="button" class="gls-pill" data-sample>' + svg(I.play, 14) + '<span>Listen</span></button>' : '') + '</div>' +
        '<label class="gls-l" for="' + id + 'lang">Language</label><select id="' + id + 'lang" class="gls-in" data-s="lang">' + L.LANGS.map((l) => opt(l[0], l[1], l[0] === s.lang)).join('') + '</select>' +
        '<label class="gls-l" for="' + id + 'speed">Speed <output>' + s.speed.toFixed(1) + '×</output></label><input id="' + id + 'speed" type="range" min="' + L.SPEED[0] + '" max="' + L.SPEED[1] + '" step="0.1" value="' + s.speed + '" data-s="speed"></div>';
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

    const api = { on: live, id: () => (R ? R.id : ''), start, end: (t) => end(t || ''), drawn: () => { if (R) paint(); }, fields: (g) => fieldsHTML(L.soundOf(g)), bind, read, hush, shown: L.shownText, _r: () => R };
    window.gfMateVoice = api;
    return api;
  };
})();
