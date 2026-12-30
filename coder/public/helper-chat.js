// A HELPER'S TRANSCRIPT AS A CHAT (2026-12-30; helper-chat.css): "View transcript" in the Background window. First what it was asked, then what it
// wrote and what it did in the order it came, with the chat's own bubbles and its tool line, its answer at the end, and while it runs a box to
// write to it. What it draws comes from the machine (`chat`, container/coder-helperlog.mjs); from an older one, which sends its task and
// its steps' names alone, the same from those (`old`), and there is no box.
//   makeHelperChat(X) → { html, old, send, typed, follow }     `X`: what coder.js lends it (see makeHelperChat there)
(function () {
  'use strict';
  const svg = (d, w) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (w || 1.8) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const BACK = svg('<path d="M14.500 6l-6 6 6 6"/>'), UP = svg('<path d="M12 18.500V5.500M6.500 11 12 5.500 17.500 11"/>');
  const FACE = '<svg viewBox="0 0 26 26" aria-hidden="true"><circle class="hc-fc" cx="13" cy="13" r="13"/><g class="hc-fp" transform="translate(5.300 5.100) scale(.64)" fill="none" stroke-width="2.300" stroke-linecap="round" stroke-linejoin="round"><circle cx="9.300" cy="8.300" r="3.500"/><path d="M2.800 19.500c.5-3.600 3-5.400 6.500-5.400s6 1.800 6.500 5.400M15.500 5.100a3.500 3.500 0 0 1 0 6.400M17.800 14.600c1.900.7 3.100 2.300 3.400 4.900"/></g></svg>';
  const LONG = 420, LINES = 8, MOST = 8000;
  const WORD = { running: 'Running', done: 'Finished', failed: 'Failed', stopped: 'Stopped', ended: 'Ended' };
  const NO_OUT = 'What this step gave back isn’t kept.';
  // (An older machine names a step by its tool alone: its words here, for those the tool line has none for.)
  const DID = { agent: 'Started an agent', send_message: 'Messaged an agent', todo: 'Updated its list', todo_write: 'Updated its list', ask_user: 'Asked a question', browser: 'Used the browser', connector: 'Used' };
  const isLong = (t) => t.length > LONG || t.split('\n').length > LINES;

  /** What an older machine sends, as the same events: { prompt, steps: [{ tool, arg, refused }], answer, running }. */
  function old(o) {
    const out = []; let report = ''; if (o.prompt) out.push({ type: 'task', text: String(o.prompt) });
    const l = Array.isArray(o.steps) ? o.steps : [];
    l.forEach((x, i) => {
      if (x.e && x.e.tool === 'agent' && /^Handed back/.test(String(x.e.verb || ''))) { report = String(x.e.command || ''); return; } // (its report's first line, said at the end when no more of it is here)
      if (x.e) { out.push(x.e); if (x.r) out.push(x.r); return; } // (a step of the chat's own, whole: localTranscript)
      const tool = String(x.tool || 'bash'), id = 'old' + i, cmd = tool === 'bash' || tool === 'powershell' || tool === 'monitor'; if (tool === 'subagent_handback') return;
      out.push({ type: 'bash', id, ...(cmd ? {} : { tool, verb: DID[tool] || 'Used ' + tool.replace(/^mcp__/, '').replace(/_+/g, ' ') }), command: String(x.arg || '') });
      if (x.refused || !(o.running && i === l.length - 1)) out.push({ type: 'result', id, code: x.refused ? -1 : 0, ...(x.refused ? { ran: false } : {}), output: x.refused ? String(x.refused) : NO_OUT });
    });
    if (o.answer || (report && !o.running)) out.push({ type: 'text', text: String(o.answer || report) });
    return out;
  }

  window.makeHelperChat = function (X) {
    const { S, esc } = X;
    const log = () => { const r = X.root(); return r && r.querySelector('.hc-log'); }, box = () => document.getElementById('hcIn');
    const drafts = new Map(), keyOf = (o) => ((S.project && S.project.id) || '') + ' ' + o.id;
    /** Drawn again; what was at its end stays there (always, with `end`). */
    function follow(end) { const l = log(), at = end || !l || l.scrollHeight - l.scrollTop - l.clientHeight < 60; X.draw(); const n = log(); if (n && at) n.scrollTop = n.scrollHeight; kept(n); }
    // (Its newest words stay in sight as the phone's keyboard opens, as in the chat: they went behind it. 2026-12-30.)
    let RO = null, seen = null, atEnd = false;
    function kept(l) {
      if (!l) return; atEnd = l.scrollHeight - l.scrollTop - l.clientHeight < 60;
      if (l === seen || typeof ResizeObserver !== 'function') return;
      if (RO) RO.disconnect(); else RO = new ResizeObserver(() => { const n = log(); if (n && n === seen && atEnd) n.scrollTop = n.scrollHeight; });
      seen = l; RO.observe(l); l.addEventListener('scroll', () => { atEnd = l.scrollHeight - l.scrollTop - l.clientHeight < 60; }, { passive: true });
    }

    function mine(e) {
      const why = e.state === 'waiting' ? 'It reads this at its next step' : e.state === 'missed' ? 'It ended before reading this' : e.state === 'unsent' ? 'Not sent: it had already ended' : '';
      return X.withMe('<div class="cd-user"><div class="cd-bubble">' + esc(e.text) + '</div></div>') + (why ? '<div class="hc-why">' + why + '</div>' : '');
    }
    function task(e, n, o) {
      const t = String(e.text || ''), long = isLong(t), all = !!(o.all && o.all[n]);
      return '<div class="cd-user hc-task"><span class="cd-uav hc-mark" aria-hidden="true">' + X.mark() + '</span><div class="cd-bubble"><span class="gf-sr">' + (n ? 'Message to it: ' : 'What it was asked: ') + '</span><span class="hc-t' + (long && !all ? ' is-cut' : '') + '">' + esc(t) + '</span>' + (long ? '<button type="button" class="hc-all" data-hc-all="' + n + '" aria-expanded="' + all + '">' + (all ? 'Show less' : 'Show all') + '</button>' : '') + '</div></div>';
    }
    function thread(v, o) {
      const l = v.events, res = {}, out = []; let group = [], tasks = 0; for (const e of l) if (e.type === 'result') res[e.id] = e;
      const flush = (last) => {
        if (!group.length) return; const k = 'ht' + v.key + ':' + group[0].id;
        // (As in the chat: the step it is at, and between two steps the one before, until it writes.)
        const cur = v.running ? group.find((e) => !res[e.id]) || (last && res[group[group.length - 1].id].ran !== false ? group[group.length - 1] : null) : null; // (never one that was refused)
        const items = group.map((e, i) => { const r = res[e.id]; return { e, i, r, rk: k + ':' + e.id, run: !!cur && !r, stopped: !r && !v.running, bad: !!r && r.background !== true && (r.ran === false || Number(r.code) !== 0) }; });
        out.push(X.line(k, items, cur ? { e: cur, from: Number(cur.at) || 0 } : null)); group = [];
      };
      for (const e of l) {
        if (e.type === 'result') continue;
        if (e.type === 'bash') { group.push(e); continue; }
        flush(false);
        if (e.type === 'task') { out.push(task(e, tasks++, o)); if (tasks === 1 && v.cut) out.push('<p class="hc-quiet">Its first steps are no longer kept.</p>'); }
        else if (e.type === 'user') out.push(mine(e));
        else if (e.type === 'text') out.push('<div class="cd-aav hc-face" aria-hidden="true">' + FACE + '</div><div class="cd-ai" role="group" aria-label="The helper wrote">' + X.say(e.text) + '</div>');
        else if (e.type === 'note') out.push('<p class="hc-quiet is-note">' + esc(e.text) + '</p>');
      }
      flush(true);
      const has = new Set(l.filter((e) => e.type === 'user').map((e) => e.qid)); for (const m of o.sent || []) if (!has.has(m.qid)) out.push(mine(m));
      if (!l.some((e) => e.type === 'bash' || e.type === 'text' || e.type === 'note')) out.push('<p class="hc-quiet" role="status">' + (v.running ? 'It has only just started. What it does shows here.' : 'It ended without writing anything.') + '</p>');
      return out.join('');
    }
    /**
     * `v`: { key, title, state, at, ms, running, events, cut, stopId, stopping, write, nav, error, loading }; `o`: S.bgTr (what is open in it).
     */
    function html(v, o) {
      const time = v.running && v.at ? '<span class="cd-bgp-when" data-bg-at="' + v.at + '">' + esc(X.clock(v.at)) + '</span>' : v.ms ? '<span>' + esc(X.took(v.ms)) + '</span>' : '', word = WORD[v.state] || '';
      const text = drafts.get(keyOf(o)) || '', err = o.err || S.bgErr || '';
      return '<div class="hc-top"><button type="button" class="hc-back" data-bg-back="1" aria-label="Back to Background" data-tip="Back">' + BACK + '</button><div class="hc-name"><h2 data-tip="' + esc(v.title) + '">' + esc(v.title) + '</h2>' + (word ? '<p>' + word + (time ? ' · ' + time : '') + '</p>' : '') + '</div>' +
        (v.stopId ? '<button type="button" class="hc-stop" data-bg-stop="' + esc(v.stopId) + '"' + (v.stopping ? ' disabled aria-busy="true"' : '') + ' aria-label="Stop this helper" data-tip="Stop"><span aria-hidden="true"></span></button>' : '<span class="hc-gap"></span>') + '</div>' +
        '<div class="hc-log" tabindex="0" role="region" aria-label="Transcript">' + (v.nav || '') + (v.loading ? '<p class="hc-quiet" role="status">Loading…</p>' : v.error ? '<p class="hc-quiet">' + esc(v.error) + '</p>' : '<div class="cd-thread cd-av-on hc-th">' + thread(v, o) + '</div>') + '</div>' +
        (err ? '<p class="cd-errline hc-err" role="alert">' + esc(err) + '</p>' : '') +
        (v.write ? '<div class="hc-foot"><div class="hc-box"><textarea id="hcIn" rows="1" placeholder="Message this helper" aria-label="Message this helper" autocomplete="off">' + esc(text) + '</textarea><button type="button" class="hc-send" data-hc-send="1" aria-label="Send"' + (text.trim() ? '' : ' disabled') + '>' + UP + '</button></div></div>' : '');
    }

    const now = () => (S.bgPanel && S.bgPanel.tr && S.bgTr && S.bgTr.id === S.bgPanel.tr ? S.bgTr : null);
    /** The words in the box, kept by helper: a redraw, or a look at the list and back, loses none. */
    function typed(el) { const o = now(); if (!o) return; drafts.set(keyOf(o), el.value); const b = el.parentNode.querySelector('.hc-send'); if (b) b.disabled = !el.value.trim(); }
    async function send() {
      const o = now(), el = box(), p = S.project; if (!o || !el || !p || !o.chat) return; const text = el.value.trim(), k = keyOf(o); if (!text) return;
      if (text.length > MOST) { o.err = 'That message is too long. Keep it under ' + MOST.toLocaleString('en-US') + ' characters.'; return X.draw(); }
      const m = { qid: 'q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), text, state: 'read' };
      // (In the transcript at once; the machine's own copy, by the same id, takes its place.)
      o.sent = [...(o.sent || []), m]; o.err = ''; drafts.delete(k); el.value = ''; follow(true); { const b = box(); if (b) b.focus({ preventScroll: true }); }
      let r = null; try { r = await X.post(p, { helper: X.idOf(o), message: text, qid: m.qid }); } catch (e) { r = null; }
      if (!(r && r.status === 200 && r.data && r.data.ok)) {
        if (r && r.data && r.data.ended) m.state = 'unsent';
        else { o.sent = o.sent.filter((x) => x !== m); if (!(drafts.get(k) || '').trim()) drafts.set(k, text); o.err = (r && r.data && r.data.error) || 'The message was not sent. Check your connection and try again.'; }
      }
      if (S.bgTr === o) { follow(); const n = box(), t = drafts.get(k); if (n && t && !n.value) { n.value = t; typed(n); } X.tick(); } // (the words back in the box, which keeps what is in it over a redraw)
    }
    const here = (e) => { const r = X.root(); return !!r && r.contains(e.target); };
    document.addEventListener('input', (e) => { if (e.target.id === 'hcIn' && here(e)) typed(e.target); });
    document.addEventListener('keydown', (e) => { if (e.target.id === 'hcIn' && here(e) && e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); send(); } });
    document.addEventListener('click', (e) => {
      const b = here(e) && e.target.closest('[data-hc-send], [data-hc-all]'); if (!b) return;
      if (b.dataset.hcSend) return void send();
      const o = now(), n = b.dataset.hcAll; if (o) { o.all = { ...(o.all || {}), [n]: !(o.all && o.all[n]) }; X.draw(); }
    });
    return { html, old, send, follow, now };
  };
  window.makeHelperChat.old = old;
})();
