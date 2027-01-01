// REPLY AND REACT, LIKE TEXTING, AND THE SMALL LINES MATES LEAVE IN A CHAT (2026-12-25). Used by Mate's own chats (gloopys.js) and by
// group chats (mate-groups.js): the two buttons beside a message on a computer, the menu a long press opens on a phone, the quote over a
// message that answers another, the emoji under a bubble, work handed to another Mate, and the card of a routine a Mate suggests.
(function () {
  const svg = (d, s) => '<svg width="' + (s || 17) + '" height="' + (s || 17) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const SMILE = '<circle cx="12" cy="12" r="9"/><path d="M8.500 14.500c1.800 2 5.200 2 7 0M9 9.500v.01M15 9.500v.01"/>', REPLY = '<path d="M10 8L5 13l5 5M5 13h9a5 5 0 0 1 5 5v1"/>', COPY = '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>', X = '<path d="M6 6l12 12M18 6L6 18"/>';
  const EMOJI = ['👍', '❤️', '😂', '🎉', '😮', '👎'];
  const HOLD_MS = 450;

  /** The first words of a message, without its marks. */
  const plain = (t) => String(t || '').replace(/```[\s\S]*?```/g, ' ').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`#>|]+/g, '').replace(/\s+/g, ' ').trim();
  const cut = (t, n) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t);

  /**
   * The buttons and the menu, for the messages under `root` (each has data-mm). `msg(el)` → { at, who, text, mine, emoji } or null;
   * `reply(m)`; `react(m, emoji)` ("" takes it off), or null where a reaction can't be kept.
   */
  window.mateTouch = function (root, { esc, msg, reply, react }) {
    let bar = null, barFor = null, menu = null, hold = 0, held = false, from = null;
    const off = () => { if (bar) bar.remove(); bar = null; barFor = null; };
    const shut = (back) => { if (!menu) return; const el = menu.el; menu.box.remove(); menu = null; if (el) el.classList.remove('is-held'); document.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', keys, true); if (back && el && el.isConnected) el.focus({ preventScroll: true }); };
    const away = (e) => { if (menu && !menu.box.contains(e.target)) { shut(); e.stopPropagation(); } };
    const keys = (e) => {
      if (!menu) return; const l = [...menu.box.querySelectorAll('button')], i = l.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); return shut(true); }
      const n = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Tab: e.shiftKey ? -1 : 1 }[e.key];
      if (n) { e.preventDefault(); e.stopImmediatePropagation(); l[(i + n + l.length) % l.length].focus(); }
    };
    const place = (box, el, above) => {
      const r = el.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight, m = msg(el), edge = root.getBoundingClientRect();
      let x, y;
      if (above) { x = m && m.mine ? r.right - w : r.left; y = r.top - h - 8 < edge.top + 8 ? Math.min(r.bottom + 8, innerHeight - h - 8) : r.top - h - 8; }
      else { x = m && m.mine ? r.left - w - 6 : r.right + 6; y = Math.max(r.top, Math.min(r.bottom - h, r.top + (r.height - h) / 2)); }
      box.style.left = Math.max(8, Math.min(innerWidth - w - 8, x)) + 'px'; box.style.top = Math.max(8, y) + 'px';
    };
    function openMenu(el, all) {
      const m = msg(el); if (!m) return; shut(); off();
      const box = document.createElement('div'); box.className = 'mg-menu gf-menu'; box.setAttribute('role', 'menu'); box.setAttribute('aria-label', 'This message');
      const can = react && !m.mine;
      box.innerHTML = (can ? '<div class="mg-emo">' + EMOJI.map((e) => '<button type="button" role="menuitemradio" aria-checked="' + (m.emoji === e) + '" data-emo="' + e + '" aria-label="React with ' + e + '">' + e + '</button>').join('') + '</div>' : '') +
        (all || !can ? '<button type="button" role="menuitem" data-do="reply">' + svg(REPLY) + 'Reply</button><button type="button" role="menuitem" data-do="copy">' + svg(COPY) + 'Copy</button>' : '');
      document.body.append(box); menu = { box, el }; el.classList.add('is-held'); place(box, el, true);
      box.onclick = async (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.emo) { shut(); return react(m, m.emoji === b.dataset.emo ? '' : b.dataset.emo); }
        if (b.dataset.do === 'reply') { shut(); return reply(m); }
        try { await navigator.clipboard.writeText(m.text); shut(true); } catch (x) { b.lastChild.textContent = 'Could not copy'; }
      };
      document.addEventListener('pointerdown', away, true); window.addEventListener('keydown', keys, true);
      if (!held) box.querySelector('button').focus();
    }
    // A computer: two small buttons beside the message under the pointer.
    root.addEventListener('pointerover', (e) => {
      if (e.pointerType === 'touch' || menu) return;
      const el = e.target.closest && e.target.closest('[data-mm]'); if (!el || el === barFor || !root.contains(el)) return;
      const m = msg(el); off(); if (!m) return;
      bar = document.createElement('div'); bar.className = 'mg-bar'; barFor = el;
      bar.innerHTML = (react && !m.mine ? '<button type="button" aria-label="React" data-tip="React" data-do="react">' + svg(SMILE) + '</button>' : '') + '<button type="button" aria-label="Reply" data-tip="Reply" data-do="reply">' + svg(REPLY) + '</button>';
      document.body.append(bar); place(bar, el);
      bar.onclick = (x) => { const b = x.target.closest('button'); if (!b) return; if (b.dataset.do === 'reply') { off(); reply(m); } else openMenu(el, false); };
      bar.onpointerleave = (x) => { if (!el.contains(x.relatedTarget)) off(); };
    });
    root.addEventListener('pointerout', (e) => { if (bar && barFor && !barFor.contains(e.relatedTarget) && !bar.contains(e.relatedTarget)) { const was = bar; setTimeout(() => { if (bar === was && !was.matches(':hover') && !(barFor && barFor.matches(':hover'))) off(); }, 180); } });
    root.addEventListener('scroll', () => { off(); shut(); }, true);
    // A phone: press and hold.
    const stop = () => { clearTimeout(hold); hold = 0; from = null; };
    root.addEventListener('pointerdown', (e) => {
      held = false; if (e.pointerType !== 'touch') return;
      const el = e.target.closest && e.target.closest('[data-mm]'); if (!el || e.target.closest('a,button')) return;
      from = [e.clientX, e.clientY]; hold = setTimeout(() => { held = true; stop(); if (window.gfHaptic) window.gfHaptic('light'); openMenu(el, true); }, HOLD_MS);
    });
    root.addEventListener('pointermove', (e) => { if (from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 9) stop(); });
    ['pointerup', 'pointercancel'].forEach((n) => root.addEventListener(n, stop));
    root.addEventListener('contextmenu', (e) => { if (e.pointerType === 'touch' && e.target.closest && e.target.closest('[data-mm]')) e.preventDefault(); });
    root.addEventListener('click', (e) => { if (held && e.target.closest && e.target.closest('[data-mm]')) { e.preventDefault(); e.stopPropagation(); held = false; } }, true);
    // The keyboard: Enter on a message opens the same menu.
    root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.hasAttribute && e.target.hasAttribute('data-mm')) { e.preventDefault(); held = false; openMenu(e.target, true); } });
    return { off: () => { off(); shut(); } };
  };

  // ── WHAT IS DRAWN ──
  const attr = (at) => ' data-mm="' + Number(at) + '" tabindex="0"';
  /** The message this one answers, over it. */
  const quote = (esc, q, mine) => (q && q.text ? '<div class="mg-q' + (mine ? ' is-you' : '') + '"><b>' + esc(q.who || '') + '</b><span>' + esc(cut(plain(q.text), 140)) + '</span></div>' : '');
  const emo = (esc, e, mine, whose) => (e ? '<span class="mg-re' + (mine ? ' is-you' : '') + '" role="img" aria-label="' + esc(whose + ' reacted ' + e) + '">' + esc(e) + '</span>' : '');
  /** The line over the box while a reply is written. */
  const replying = (esc, r) => (r ? '<div class="mg-rep"><span class="mg-rep-i">' + svg(REPLY, 16) + '</span><div><b>' + esc(r.mine ? 'You' : r.who) + '</b><span>' + esc(cut(plain(r.text), 120)) + '</span></div><button type="button" class="gls-ib" data-mg-unreply aria-label="Do not reply to it" data-tip="Not a reply">' + svg(X, 15) + '</button></div>' : '');
  window.mateMarks = { attr, quote, emo, replying, plain, cut, EMOJI };

  /** IN MATE'S OWN CHAT (coder.js's Gloopy view): `S`, `call`, `esc`, `draw`; `name()`: the open Mate's; `open(id)` another's chat. */
  window.makeMateMarks = function ({ S, call, esc, draw, name, open, ask, tell }) {
    const canReact = () => !!S.project && !S.glOff && (!S.project.here || !!window.gfLocalGroups);
    let sending = '', bad = '';
    /** A person's message: what it answers over it, and Mate's reaction under it. `h`: as drawn. */
    function user(out, e, i, h) {
      if (e.reply) out.push(quote(esc, e.reply, true));
      const own = !!e.at && !e.local && !e.pending;
      out.push(own ? h.replace('<div class="cd-bubble', '<div' + attr(e.at) + ' class="cd-bubble') : h);
      let got = ''; for (const x of S.events.slice(i + 1)) { if (x.type === 'user') break; if (x.type === 'react') got = x.emoji; }
      if (got) out.push(emo(esc, got, true, name()));
    }
    const its = (e) => (e.at && !(S.running && S.project && S.project.here) ? attr(e.at) : '');
    /** The turn step `i` is in, as [from, last answer in it, or -1]: a suggested routine shows under that answer. */
    const turnOf = (i) => { let a = i, last = -1; while (a > 0 && S.events[a].type !== 'user') a--; for (let j = a + 1; j < S.events.length && S.events[j].type !== 'user'; j++) if (['text', 'done'].includes(S.events[j].type)) last = j; return [a, last]; };
    const under = (e) => { const i = S.events.indexOf(e), [a, last] = i < 0 ? [0, -1] : turnOf(i); return emo(esc, e.react, false, 'You') + (i >= 0 && last === i ? S.events.slice(a, i).filter((x) => x.type === 'routine').map(offer).join('') : ''); };
    /** "every Monday at 09:00 (Europe/Madrid)", as said to a person who is there: "every Monday at 9 AM", or "at 9:00" where the clock has 24 hours (it read "at 09"). */
    const said = (w) => { let z = ''; try { z = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (er) { /* none */ } return String(w || 'again').replace(' (' + z + ')', '').replace(/\b(\d\d):(\d\d)\b/, (t, h, m) => new Date(2000, 0, 1, +h, +m).toLocaleTimeString([], { hour: 'numeric', ...(+m || !Intl.DateTimeFormat([], { hour: 'numeric' }).resolvedOptions().hour12 ? { minute: '2-digit' } : {}) })); };
    /** The events of its own it may leave: → html, or null when it is not one of these. */
    function line(e, i) {
      if (e.type === 'react') return '';
      if (e.type === 'quote') return quote(esc, { who: 'You', text: e.text }, false);
      if (e.type === 'handed') return '<p class="gls-time mg-line">Handed to ' + esc(e.name) + (e.to ? ' <button type="button" class="gls-link" data-mg-open="' + esc(e.to) + '">Open</button>' : '') + '</p>';
      if (e.type === 'note' && /^(In the group “|Handed over by )/.test(String(e.text))) return '<p class="gls-time mg-line">' + esc(e.text) + '</p>';
      if (e.type === 'routine_done') return '';
      if (e.type !== 'routine') return null;
      return i < turnOf(i)[1] ? '' : offer(e);
    }
    function offer(e) {
      const done = e.did ? e : S.events.find((x) => x.type === 'routine_done' && x.id === e.id), later = Date.now() - Number(e.at || Date.now()) > 7 * 864e5;
      const st = done ? (done.did === 'add' ? 'Added to Schedule' : 'Dismissed') : later ? 'No longer offered' : '';
      return '<div class="cd-secret gls-ok mg-routine" role="group" aria-label="A suggested routine"><small>A suggestion</small><b class="cd-secret-t">Do this ' + esc(said(e.when)) + '?</b><p>' + esc(e.name) + '</p><p class="mg-task">' + esc(cut(String(e.task || ''), 220)) + '</p>' +
        (st ? '<small role="status">' + st + '</small>' : (bad && bad[0] === e.id ? '<p class="gls-err" role="alert">' + esc(bad[1]) + '</p>' : '') + '<div class="cd-secret-btns"><button type="button" class="cd-card-yes" data-mg-routine="add" data-id="' + esc(e.id) + '"' + (sending === e.id ? ' disabled' : '') + '>Add</button><button type="button" class="cd-card-no" data-mg-routine="dismiss" data-id="' + esc(e.id) + '"' + (sending === e.id ? ' disabled' : '') + '>Dismiss</button></div>') + '</div>';
    }
    async function routine(id, did) {
      if (sending) return; const chat = S.project && S.project.id; sending = id; bad = ''; draw();
      const r = await (S.project && S.project.here && window.gfLocalGroups ? window.gfLocalGroups.call : call)('/gloopy/routines', { method: 'POST', body: JSON.stringify({ id, do: did, chat }) });
      sending = ''; if (!S.project || S.project.id !== chat) return;
      if (r.status === 200 && r.data && r.data.event) S.events = [...S.events, r.data.event]; else bad = [id, (r.data && r.data.error) || 'That did not go through. Try again.'];
      draw();
    }
    async function react(m, emoji) {
      const chat = S.project && S.project.id, set = (v) => { S.events = S.events.map((e) => (e.at === m.at && ['text', 'done'].includes(e.type) ? { ...e, react: v } : e)); draw(); }, was = m.emoji || '';
      set(emoji);
      const r = await call('/projects/' + encodeURIComponent(chat) + '/react', { method: 'POST', body: JSON.stringify({ at: m.at, emoji }) });
      if (r.status !== 200 && S.project && S.project.id === chat) { set(was); tell((r.data && r.data.error) || 'Your reaction could not be saved. Check your connection.'); }
    }
    function reply(m) { S.replyTo = { of: S.project.id, at: m.at, who: m.mine ? 'You' : m.who, text: cut(plain(m.text), 300), mine: m.mine }; draw(); const i = S.root && S.root.querySelector('#cdIn'); if (i) i.focus(); }
    const replyOf = () => (S.replyTo && S.project && S.replyTo.of === S.project.id ? S.replyTo : null);
    function wire(root) {
      if (root._mg) return; root._mg = true;
      const find = (el) => { const at = Number(el.dataset.mm), mine = !!el.closest('.cd-user'), e = S.events.find((x) => x.at === at && (mine ? x.type === 'user' : ['text', 'done'].includes(x.type))); return e ? { at, mine, who: mine ? 'You' : name(), text: e.text, emoji: e.react || '' } : null; };
      window.mateTouch(root, { esc, msg: find, reply, react: (m, e) => (canReact() ? react(m, e) : tell('Reactions can’t be kept right now.')) });
      root.addEventListener('click', (e) => {
        const t = e.target.closest && e.target.closest('[data-mg-unreply],[data-mg-open],[data-mg-routine]'); if (!t) return;
        if (t.hasAttribute('data-mg-unreply')) { S.replyTo = null; draw(); const i = root.querySelector('#cdIn'); if (i) i.focus(); }
        else if (t.dataset.mgOpen) open(t.dataset.mgOpen);
        else routine(t.dataset.id, t.dataset.mgRoutine);
      });
    }
    return { user, its, under, line, wire, replyOf, bar: () => replying(esc, replyOf()) };
  };
})();
