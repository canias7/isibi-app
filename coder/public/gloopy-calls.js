// MATE'S PHONE CALLS AND MEETINGS ON THE PAGE (2026-12-25; the tools: container/gloopy-lines.mjs, the server's side: src/gloopy-lines.mjs):
// - makeLineBubbles: in Mate's chat, a bubble for each call and meeting: the number, how long, the words as they are said, Hang up and
//   Take over; afterwards what came of it, the whole text and what it cost;
// - makeMateLines: what a Mate on this computer asks for. The page passes it on, keeps the finished text on this computer (as that chat's
//   history) and tells the Mate; the server then forgets it.
(function () {
  const OPEN = ['planned', 'calling', 'joining', 'waiting', 'on', 'taken', 'ending'], KEEP = 40, CHAIN_MAX = 4, TICK_MS = 3000, LIVE_MS = 1500, LATER_MS = 30000; // (CHAIN_MAX as in container/gloopy-lines.mjs)
  const open = (x) => !!x && OPEN.includes(x.state);
  const long = (s) => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const mins = (s) => (s < 60 ? Math.round(s) + ' sec' : Math.floor(s / 60) + ' min' + (Math.round(s) % 60 && s < 3600 ? ' ' + (Math.round(s) % 60) + ' sec' : ''));
  const WAIT = { calling: 'Ringing…', joining: 'On its way in…', waiting: 'Somebody in the meeting has to let it in.', ending: 'The last words are still coming in.' };

  /** `S`: Mate's page's state; `call`: its way to the server; `redraw`. */
  window.makeLineBubbles = function ({ S, call, esc, redraw }) {
    const seen = new Map(), ui = new Map(); let timer = null, asking = false, mine = '', lost = false, tick = null;
    const events = () => (S.events || []).filter((e) => e && e.type === 'line' && e.line), ids = () => [...new Set(events().map((e) => e.line))];
    const uiOf = (id) => { if (!ui.has(id)) ui.set(id, { busy: '', err: '', take: false, number: null, all: false }); return ui.get(id); };
    const path = (p) => (p.here ? window.gfMateLines : null);
    async function look() {
      clearTimeout(timer); timer = null;
      const p = S.project, want = ids().filter((id) => !seen.has(id) || open(seen.get(id))).slice(-20); if (!p || !want.length || asking) return;
      asking = true; let got = null;
      try { got = p.here ? (path(p) ? await path(p).views(p.id, want) : null) : await call('/gloopy/lines?chat=' + encodeURIComponent(p.id) + '&ids=' + want.join(',')).then((r) => (r.status === 200 && r.data ? r.data : null)); } catch (e) { got = null; }
      asking = false;
      if (!S.project || S.project.id !== p.id) return look();
      if (got) { lost = false; if (typeof got.mine === 'string') mine = got.mine; for (const id of want) seen.set(id, (got.lines || {})[id] || { state: 'gone' }); } else lost = true;
      for (const id of want) paint(id);
      plan();
    }
    function plan() {
      if (timer || asking) return; const l = ids().filter((id) => !seen.has(id) || open(seen.get(id))); if (!l.length) return;
      const live = l.some((id) => !seen.has(id) || seen.get(id).state !== 'planned');
      timer = setTimeout(() => { timer = null; if (document.visibilityState === 'hidden' || !S.root || S.root.hidden) return plan(); look(); }, lost ? 5000 : live ? LIVE_MS : LATER_MS);
    }
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ids().length) { clearTimeout(timer); timer = null; look(); } });
    /** One bubble drawn again where it is: the rest of the chat, and a number being typed in it, stay as they are. */
    function paint(id) {
      const el = document.querySelector('#gfGloopyApp [data-line="' + CSS.escape(id) + '"]'), e = events().find((x) => x.line === id); if (!el || !e) return e && redraw();
      const log = el.querySelector('.gls-line-words'), end = !log || log.scrollTop + log.clientHeight >= log.scrollHeight - 30, top = log ? log.scrollTop : 0;
      const a = document.activeElement, f = a && el.contains(a) ? (a.dataset.lineDo ? '[data-line-do="' + a.dataset.lineDo + '"]' : a.name === 'number' ? 'input' : a.tagName === 'SUMMARY' ? 'summary' : a === log ? '.gls-line-words' : '') : '', at = f === 'input' ? [a.selectionStart, a.selectionEnd] : null;
      const box = el.closest('.cd-log'), low = box && box.scrollTop + box.clientHeight >= box.scrollHeight - 40;
      el.innerHTML = inside(e); hold(el, end ? 1e9 : top);
      if (f) { const b = el.querySelector(f); if (b) { b.focus({ preventScroll: true }); if (at) { try { b.setSelectionRange(at[0], at[1]); } catch (er) { /* a kind without one */ } } } }
      if (low) box.scrollTop = box.scrollHeight;
    }
    const hold = (el, top) => { const l = el.querySelector('.gls-line-words'); if (l && !l.closest('details')) l.scrollTop = top; };
    const mateName = () => { const p = window.GloopyView && window.GloopyView._state && window.GloopyView._state.project; return (p && p.name) || 'Mate'; };
    const words = (x) => (x.lines || []).map((l) => (l.who === 'keys' ? '<p class="is-keys">Pressed ' + esc(l.text) + '</p>' : '<p><b>' + esc(l.who === 'mate' ? mateName() : l.who === 'them' ? x.title : l.who) + '</b> ' + esc(l.text) + '</p>')).join('');
    const btn = (what, label, kind, u) => '<button type="button" class="' + kind + '" data-line-do="' + what + '"' + (u.busy ? ' disabled' : '') + '>' + label + '</button>';
    // (As on every gray card, ask-card.css: the white one, then the black one last. 2026-12-31.)
    const row = (h) => '<div class="gf-askc gls-cb"><div class="gf-askc-b">' + h + '</div></div>';
    function inside(e) {
      const x = seen.get(e.line), u = uiOf(e.line), isCall = e.kind !== 'meeting', title = (x && x.title) || e.title || (isCall ? 'Phone call' : 'Meeting');
      const head = '<small>' + (isCall ? 'Phone call' : 'Meeting' + (x && x.service ? ' · ' + esc(x.service) : '')) + '</small><b class="cd-secret-t">' + esc(title) + '</b>';
      if (!x) return head + '<p class="gls-coder-st" role="status"><i aria-hidden="true"></i>' + (lost ? 'Can’t be reached just now. Trying again.' : 'Loading…') + '</p>';
      if (x.state === 'gone') return head + '<p class="gls-coder-st"><i aria-hidden="true"></i>Its details are no longer kept.</p>';
      const go = open(x), said = x.ending ? (isCall ? 'Hanging up…' : 'Leaving…') : x.said || '', look = x.state === 'failed' ? 'is-stopped' : x.state === 'on' || x.state === 'taken' ? 'is-working' : x.state === 'done' ? 'is-done' : x.state === 'waiting' ? 'is-needs' : '';
      const when = x.state === 'planned' && x.joinAt ? new Date(x.joinAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '';
      const time = x.startedAt && (x.state === 'on' || x.state === 'taken') ? ' <span data-line-from="' + Number(x.startedAt) + '">' + long((Date.now() - x.startedAt) / 1000) + '</span>' : '';
      let h = head + (isCall && x.number && x.number !== title ? '<p class="gls-line-no">' + esc(x.number) + '</p>' : '') + '<p class="gls-coder-st ' + look + '"><i aria-hidden="true"></i><span role="status">' + esc(said + (when ? ' ' + when : '')) + '</span>' + time + (!go && x.seconds ? ' <span>' + mins(x.seconds) + '</span>' : '') + '</p>';
      if (go) {
        if (lost) h += '<p class="gls-line-sub">Can’t be reached just now. Trying again.</p>'; else if (WAIT[x.state]) h += '<p class="gls-line-sub">' + WAIT[x.state] + '</p>';
        if ((x.lines || []).length) h += '<div class="gls-line-words" role="log" aria-label="What is said" tabindex="0">' + words(x) + '</div>';
        else if (x.state === 'on') h += '<p class="gls-line-sub">Listening…</p>';
      } else {
        if (x.why) h += '<p>' + esc(x.why) + '</p>';
        if ((x.lines || []).length) h += '<details' + (u.all ? ' open' : '') + '><summary>Text of the ' + (isCall ? 'call' : 'meeting') + '</summary><div class="gls-line-words" tabindex="0" role="region" aria-label="Text of the ' + (isCall ? 'call' : 'meeting') + '">' + words(x) + '</div></details>';
        // (With memberships on it counts in the month's use, and nothing is paid for it apart: no price, which the phone apps may not show either.)
        if (x.cost && !(window.gfPlan && window.gfPlan.on())) h += '<p class="gls-line-sub">Cost: about $' + (x.cost < 0.01 ? '0.01' : Number(x.cost).toFixed(2)) + (x.more ? ', and the phone line to that country' : '') + '</p>';
      }
      if (u.err) h += '<p class="gls-line-err" role="alert">' + esc(u.err) + '</p>';
      if (go && x.state !== 'ending' && !x.ending) {
        if (u.take && x.state === 'on') h += '<form class="gls-line-take" data-line-take><label>Your phone number<input name="number" type="tel" autocomplete="tel" inputmode="tel" placeholder="+1 415 555 0132" value="' + esc(u.number === null ? mine : u.number) + '"' + (u.busy ? ' readonly' : '') + '></label><p class="gls-line-sub">Your phone rings, and you talk to them in its place.</p>' + row(btn('back', 'Back', 'gf-askc-no', u) + '<button type="submit" class="gf-askc-yes" data-line-do="take"' + (u.busy ? ' disabled' : '') + '>' + (u.busy === 'take' ? 'Calling you…' : 'Call me') + '</button>') + '</form>';
        else h += row((isCall && x.state === 'on' ? btn('ask', 'Take over', 'gf-askc-no', u) : '') + btn('end', u.busy === 'end' ? (isCall ? 'Hanging up…' : 'Leaving…') : isCall ? 'Hang up' : x.state === 'on' || x.state === 'waiting' ? 'Leave' : 'Cancel', isCall ? 'gf-askc-yes' : 'gf-askc-no', u));
      }
      return h;
    }
    function html(e) {
      const x = seen.get(e.line); if (!x) queueMicrotask(() => { if (!asking && !timer) look(); }); else plan();
      if (!tick) tick = setInterval(clocks, 1000);
      queueMicrotask(() => { const el = document.querySelector('#gfGloopyApp [data-line="' + CSS.escape(e.line) + '"]'); if (el) hold(el, 1e9); });
      return '<div class="cd-secret gls-coder gls-line" role="group" data-line="' + esc(e.line) + '" aria-label="' + esc((e.kind === 'meeting' ? 'Meeting: ' : 'Phone call: ') + (e.title || '')) + '">' + inside(e) + '</div>';
    }
    function clocks() { const l = document.querySelectorAll('#gfGloopyApp [data-line-from]'); if (!l.length) { clearInterval(tick); tick = null; return; } l.forEach((s) => { s.textContent = long((Date.now() - Number(s.dataset.lineFrom)) / 1000); }); }
    async function press(id, what, number) {
      const u = uiOf(id), p = S.project; if (u.busy || !p) return;
      u.busy = what; u.err = ''; paint(id);
      const b = { do: what, ...(what === 'take' ? { number } : {}) };
      const r = await Promise.resolve().then(() => call('/gloopy/lines/' + id, { method: 'POST', body: JSON.stringify({ chat: p.id, ...b }) })).catch(() => null);
      u.busy = '';
      if (r && r.status === 200 && r.data) { if (r.data.line) seen.set(id, r.data.line); u.take = false; } else u.err = (r && r.data && r.data.error) || 'That did not work. Check your connection and try again.';
      paint(id); clearTimeout(timer); timer = null; plan();
    }
    const lineAt = (t) => { const el = t.closest && t.closest('#gfGloopyApp [data-line]'); return el && S.root && S.root.contains(el) ? el.dataset.line : ''; };
    document.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('[data-line-do]'), id = b && lineAt(b); if (!id) return; const what = b.dataset.lineDo, u = uiOf(id);
      if (what === 'end') return press(id, 'end');
      if (what === 'ask' || what === 'back') { u.take = what === 'ask'; u.err = ''; paint(id); const i = u.take && document.querySelector('#gfGloopyApp [data-line="' + CSS.escape(id) + '"] input'); if (i) i.focus(); }
    });
    document.addEventListener('submit', (e) => { const id = e.target.matches && e.target.matches('[data-line-take]') && lineAt(e.target); if (!id) return; e.preventDefault(); const v = e.target.elements.number.value.trim(), u = uiOf(id); u.number = v; if (!v) { u.err = 'Type your phone number.'; return paint(id); } press(id, 'take', v); });
    document.addEventListener('input', (e) => { const id = e.target.name === 'number' && lineAt(e.target); if (id) uiOf(id).number = e.target.value; });
    document.addEventListener('toggle', (e) => { const id = e.target.tagName === 'DETAILS' && lineAt(e.target); if (id) uiOf(id).all = e.target.open; }, true);
    return { html, look };
  };
  /** Whether a step says one is over: a line of its own above Mate's answer. */
  window.gfLineOver = (e) => (e.type === 'user' && !!e.byLine) || (e.type === 'note' && /^(Call with|Meeting) “.*” (ended|did not work)$/.test(e.text || ''));

  // ── ON THIS COMPUTER ──
  const KEY = 'coder.mate-lines.v1' + (window.Auth && window.Auth.team && window.Auth.team() ? '.' + window.Auth.team() : '');
  /** `X`: what this needs of coder.js's Coder view: { S, busy(id), free(id), call, turn, told }. */
  window.makeMateLines = function (X) {
    const { S, call } = X;
    const read = () => { try { const d = JSON.parse(localStorage.getItem(KEY) || '{}'); return { items: Array.isArray(d.items) ? d.items : [], chain: d.chain && typeof d.chain === 'object' ? d.chain : {} }; } catch (e) { return { items: [], chain: {} }; } };
    // (A long meeting's text can fill what a page may keep: the oldest texts go first.)
    const write = (d) => { let l = d.items.slice(-KEEP); for (;;) { try { localStorage.setItem(KEY, JSON.stringify({ items: l, chain: d.chain })); return true; } catch (e) { if (!l.some((x) => x.view)) return false; l = l.slice(); const i = l.findIndex((x) => x.view); l[i] = { ...l[i], view: null, cut: true }; } } };
    const patch = (id, set) => { const d = read(); d.items = d.items.map((x) => (x.id === id ? { ...x, ...set } : x)); return write(d); };
    const there = (mate) => (S.projects || []).some((p) => p && p.id === mate && p.gloopy && !p.archived);
    const mine = () => read().items.filter((x) => there(x.mate));
    const get = (mate, ids) => call('/gloopy/lines?chat=' + encodeURIComponent(mate) + '&ids=' + ids.join(',')).then((r) => (r && r.status === 200 && r.data ? r.data : null)).catch(() => null);
    /** Its bubbles' views: the kept ones from this computer, the others from the server; null when that can't be reached. */
    async function views(mate, ids) {
      const kept = mine().filter((x) => x.mate === mate && x.view && ids.includes(x.id)), rest = ids.filter((id) => !kept.some((x) => x.id === id)), out = Object.fromEntries(kept.map((x) => [x.id, x.view]));
      if (!rest.length) return { lines: out };
      const d = await get(mate, rest); return d ? { ...d, lines: { ...out, ...d.lines } } : null;
    }
    /** Mate's tool, from its running turn (`mate`): the ask as container/gloopy-lines.mjs lineAsk checked it. */
    async function ask(mate, a) {
      if (!there(mate)) return { error: 'only a Mate can ask this' };
      if (a.op === 'start' && (read().chain[mate] || 0) >= CHAIN_MAX) return { error: 'you have made ' + CHAIN_MAX + ' calls or meetings since the owner last wrote: say where things stand and wait for them' };
      const r = await call('/gloopy/lines', { method: 'POST', body: JSON.stringify({ chat: mate, ask: a }) }).catch(() => null), v = r && r.data;
      if (!v || (r.status !== 200 && !v.error)) return { error: 'it could not be reached. Tell the owner, and try again later' };
      if (a.op === 'start' && v.ok && v.id) { const d = read(); d.items.push({ id: v.id, mate, kind: v.kind, at: Date.now(), open: true }); d.chain[mate] = (d.chain[mate] || 0) + 1; write(d); wake(); }
      return v;
    }
    /** The person wrote to that Mate, or a job they set ran: what it asked for counts from here. */
    function person(mate) { const d = read(); if (d.chain[mate]) { delete d.chain[mate]; write(d); } }
    let timer = null, going = false;
    async function tick() {
      timer = null; if (going) return; going = true;
      try {
        for (const x of mine().filter((y) => y.open)) {
          let v = x.view; if (!v) { const d = await get(x.mate, [x.id]); if (!d) continue; v = d.lines[x.id]; if (!v) { patch(x.id, { open: false }); continue; } }
          if (open(v)) continue;
          // (Kept here first; the server forgets it once it is.)
          if (!x.view && patch(x.id, { view: v }) && read().items.some((y) => y.id === x.id && y.view)) await call('/gloopy/lines/' + x.id, { method: 'POST', body: JSON.stringify({ chat: x.mate, do: 'forget' }) }).catch(() => null);
          if (v.why === 'You called it off.') { patch(x.id, { open: false }); continue; }
          if (X.busy(x.mate) || !X.free(x.mate)) continue;
          const shown = (v.kind === 'call' ? 'Call with ' : 'Meeting ') + '“' + v.title + '” ' + (v.state === 'failed' ? 'did not work' : 'ended');
          if (await X.turn(x.mate, { text: '(From a ' + v.kind + ')', shown, nobody: true, byLine: v })) { patch(x.id, { open: false }); X.told(x.mate); }
        }
      } catch (e) { /* next time */ } finally { going = false; }
      wake();
    }
    function wake() { const l = mine().filter((x) => x.open); if (!timer && l.length) timer = setTimeout(tick, TICK_MS); }
    /** A Mate deleted on this computer: its calls end, and nothing of them is kept. */
    async function drop(mate) { const d = read(), l = d.items.filter((x) => x.mate === mate); if (!l.length) return; delete d.chain[mate]; write({ ...d, items: d.items.filter((x) => x.mate !== mate) }); await call('/gloopy/lines', { method: 'POST', body: JSON.stringify({ chat: mate, drop: true }) }).catch(() => null); }
    return { ask, views, person, wake, drop, _tick: tick };
  };
})();
