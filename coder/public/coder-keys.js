// CODER WITH THE KEYBOARD ONLY, AND WITH A SCREEN READER (2026-12-22; docs/features/keyboard-access.md). One place for what every
// menu, window, panel and page needs, so none has to do it by itself:
//   · what is opened with the keyboard gets the keyboard, and closing it gives it back to where the person was;
//   · Tab stays in a window that covers the page; the arrow keys move in a menu, and Tab leaves it by closing it;
//   · a redraw that takes the button that has the keyboard gives it to the same button, or the next one, never to nothing;
//   · Esc goes back from the pages that had no Esc of their own;
//   · a screen reader hears each whole answer, a question or an approval card, never every streamed word.
// Nothing here acts for the mouse: it all waits for a key (a window that covers the page is the one exception).
// Loaded last: a list's or a window's own keys come first, and what they handled (defaultPrevented) is left alone.
(function () {
  'use strict';
  if (window.gfKeys) return;
  const D = document;
  const MENU = '[role="menu"], [role="listbox"]:not(.cd-mention, .mg-at)', DIALOG = '[role="dialog"], [role="alertdialog"]';
  const FOCUSABLE = 'a[href], button, input, select, textarea, summary, iframe, [tabindex], [contenteditable="true"]';
  const seen = (e) => !!e && e.isConnected && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const usable = (e) => seen(e) && !e.disabled && !(e.closest && e.closest('[inert]'));
  const tabbables = (box) => [...box.querySelectorAll(FOCUSABLE)].filter((e) => usable(e) && e.tabIndex >= 0);
  const items = (menu) => [...menu.querySelectorAll('[role^="menuitem"], [role="option"], button')].filter((e) => usable(e) && !(e.parentElement && e.parentElement.closest('[role^="menuitem"], [role="option"]')));
  const typing = (e) => !!e && !!e.matches && (e.isContentEditable || e.matches('textarea, select, input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file])'));
  const put = (e) => { if (!e) return false; try { e.focus(); } catch (er) { /* gone */ } return D.activeElement === e; };
  const box = () => ['cdIn', 'cdNlIn', 'gfAskIn'].map((id) => D.getElementById(id)).find(usable) || null;

  // ── WHERE THE PERSON WAS: a button remembered well enough to find it again after a redraw ──
  const NAMES = (e) => [...e.attributes].filter((a) => (/^data-/.test(a.name) && a.name !== 'data-tip') || a.name === 'name' || a.name === 'role').map((a) => a.name + '=' + a.value).join('|');
  const nameOf = (e) => (e.getAttribute('aria-label') || (e.textContent || '').trim()).slice(0, 80);
  function mark(e) {
    if (!e || e === D.body || e === D.documentElement || !e.tagName) return null;
    const top = surface(e), all = top ? tabbables(top) : [];
    return { e, id: e.id, tag: e.tagName, attrs: NAMES(e), cls: String(e.getAttribute('class') || '').split(/\s+/)[0], name: nameOf(e), at: all.indexOf(e), up: e.parentElement ? mark0(e.parentElement.closest('[role="button"], [role="menuitem"], button, [aria-haspopup]')) : null };
  }
  const mark0 = (e) => (e ? { e, id: e.id, tag: e.tagName, attrs: NAMES(e), cls: '', name: nameOf(e), at: -1, up: null } : null);
  function find(m) {
    if (!m) return null;
    if (usable(m.e)) return m.e;
    if (m.id) { const e = D.getElementById(m.id); if (usable(e)) return e; }
    const same = [...D.getElementsByTagName(m.tag)].filter((e) => (!m.cls || e.classList.contains(m.cls)) && NAMES(e) === m.attrs && usable(e));
    const by = same.find((e) => nameOf(e) === m.name) || (/data-/.test(m.attrs) && same.length === 1 ? same[0] : null);
    return by || (m.up ? find(m.up) : null);
  }

  // ── WHAT IS OPEN over the chat, the newest last ──
  const inPage = (e) => e.classList.contains('cd-in-page') || !!(e.parentElement && e.parentElement.classList.contains('cd-in-page'));
  const found = () => [...D.querySelectorAll(MENU + ', ' + DIALOG + ', .cd-page')].filter((e) => seen(e) && !inPage(e));
  const surface = (e) => { for (let p = e; p && p !== D.body; p = p.parentElement) if (p.matches && p.matches(MENU + ', ' + DIALOG + ', .cd-page') && !inPage(p)) return p; return null; };
  const isMenu = (e) => e.matches(MENU), covers = (e) => e.getAttribute('aria-modal') === 'true';
  const alike = (a, b) => a.tagName === b.tagName && (a.id || '') === (b.id || '') && (a.getAttribute('class') || '').split(' ')[0] === (b.getAttribute('class') || '').split(' ')[0] && (a.dataset.page || '') === (b.dataset.page || '') && a.getAttribute('aria-label') === b.getAttribute('aria-label');
  const words = (e) => JSON.stringify([...e.querySelectorAll('input, textarea')].map((x) => x.value));
  let open = []; // [{ e, from, was }]
  const top = () => open.length ? open[open.length - 1].e : null;

  let key = false, last = null, from = null, pressAt = 0, pressed = '', letter = false, timer = 0, shuts = null;
  D.addEventListener('pointerdown', (e) => { key = false; toBox = ''; pressAt = Date.now(); pressed = ''; from = mark(e.target.closest ? e.target.closest('button, a, [role="button"], [tabindex]') : null); }, true);
  D.addEventListener('focusin', (e) => { last = mark(e.target); }, true);
  window.addEventListener('keydown', (e) => {
    if (/^(Shift|Control|Alt|Meta|AltGraph|CapsLock)$/.test(e.key)) return;
    if (e.key === 'Escape') { clearTimeout(timer); check(); } // (a window that opened this very moment is the one Esc is for, not the page under it)
    key = true; toBox = ''; pressAt = Date.now(); pressed = e.key; from = mark(D.activeElement);
    letter = (e.key.length === 1 || e.key === 'Backspace') && !e.ctrlKey && !e.metaKey && !e.altKey;
    { const t = top(); shuts = t && seen(t) && !t.matches('.cd-page, #cdSidePane, #cdBrowser, #cdTerm') ? e : null; }
    if ((e.key === 'Enter' || e.key === ' ') && D.activeElement && D.activeElement.matches('.gf-item[data-chat]')) toBox = D.activeElement.dataset.chat;
    if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) tab(e);
    if (e.key === 'Escape') { const was = top(), pg = window.CoderPage && window.CoderPage.cur; setTimeout(() => esc(e, was, pg), 0); }
    look();
  }, true);

  /** Where the keyboard goes in something that has just opened. */
  function enter(e) {
    if (isMenu(e)) return put(e.querySelector('input') && usable(e.querySelector('input')) ? e.querySelector('input') : items(e).find((x) => x.getAttribute('aria-checked') === 'true' || x.getAttribute('aria-selected') === 'true') || items(e)[0]);
    const all = tabbables(e), auto = all.find((x) => x.hasAttribute('autofocus'));
    // (Settings: the section that is open, in its list. A page: its way back. A window: its first thing to press or fill in.)
    const on = e.classList.contains('cd-set-page') ? all.find((x) => x.getAttribute('aria-current') === 'page') : null;
    if (put(on || auto || all[0])) return true;
    e.tabIndex = -1; return put(e);
  }
  // THE / AND @ LISTS: the keyboard stays in the message box while the arrows move in the list, so the box says which one is on.
  function options() {
    const list = D.querySelector('.cd-mention[role="listbox"]'), i = D.activeElement;
    if (!list) { D.querySelectorAll('textarea[aria-activedescendant]').forEach((e) => { e.removeAttribute('aria-activedescendant'); e.removeAttribute('aria-controls'); }); return; }
    if (!i || i.tagName !== 'TEXTAREA') return;
    list.id = 'gfOptions'; if (!list.hasAttribute('aria-label')) list.setAttribute('aria-label', 'Suggestions');
    let on = null; list.querySelectorAll('[role="option"]').forEach((e, n) => { e.id = 'gfOption' + n; const y = e.classList.contains('on'); e.setAttribute('aria-selected', String(y)); if (y) on = e; });
    i.setAttribute('aria-controls', list.id); if (on) i.setAttribute('aria-activedescendant', on.id); else i.removeAttribute('aria-activedescendant');
  }
  function check() {
    timer = 0;
    options();
    const now = found(), a = D.activeElement, lost = !a || a === D.body || !seen(a);
    const gone = open.filter((o) => !now.includes(o.e)), fresh = now.filter((e) => !open.some((o) => o.e === e));
    let back = null, closed = false;
    for (const g of gone) {
      // (Drawn again in its place, by a redraw: the same one. A page that takes another's place, Settings' sections say, too.)
      const i = fresh.findIndex((e) => alike(e, g.e)), j = i < 0 && g.e.matches('.cd-page') ? fresh.findIndex((e) => e.matches('.cd-page')) : i;
      if (j >= 0) { const e = fresh.splice(j, 1)[0], other = i < 0; g.e = e; if (lost && key && other) { const m = find(last); if (!(m && e.contains(m) && put(m))) enter(e); return done(now); } continue; }
      closed = true; if (!back) back = g.from;
    }
    open = open.filter((o) => now.includes(o.e));
    const soon = Date.now() - pressAt < 4000;
    for (const e of fresh) {
      open.push({ e, from: back || from, was: e.matches('.cd-sc-form') ? words(e) : '' }); back = null;
      if (e.contains(D.activeElement)) continue;
      const word = typing(D.activeElement) && usable(D.activeElement);
      // (A panel beside the chat, Changes say, opened from the message box leaves the cursor there; one that opened by itself too.)
      if (covers(e) ? !(word && (letter || !key)) : key && soon && pressed !== 'Escape' && (isMenu(e) || e.matches('.cd-page') || !word)) open[open.length - 1].late = !enter(e);
    }
    // (A menu that was still being filled: "Looking…".)
    for (const o of open) if (o.late && key && soon) { if (o.e.contains(D.activeElement) || enter(o.e)) o.late = false; }
    if (!fresh.length) recover(back, closed);
    done(now);
  }
  function done(now) { for (const e of now) if (e.matches('.cd-page') && !e.hasAttribute('aria-label')) { const t = e.querySelector('h1, h2, .cd-sure-title'); e.setAttribute('role', 'region'); if (t) e.setAttribute('aria-label', (t.textContent || '').trim().slice(0, 60)); } }
  /** The keyboard was on something that is gone: the same thing drawn again, the next one, or where the person came from. */
  function recover(back, closed) {
    const a = D.activeElement;
    if (!key || (a && a !== D.body && seen(a) && !a.disabled)) return;
    if (!last || (!closed && seen(last.e) && !last.e.disabled)) return; // (let go of on purpose)
    if (!closed && last.e.disabled && seen(last.e)) return; // (busy: it is given back when it can be pressed again)
    const t = top(), inTop = (e) => e && (!t || !covers(t) || t.contains(e));
    const e = closed ? find(back) : find(last);
    if (e && inTop(e) && e.tabIndex > -2 && put(e)) return;
    if (t) { const all = tabbables(t); if (put(all[Math.min(Math.max(last.at, 0), all.length - 1)]) || enter(t)) return; }
    put(box());
  }
  const look = () => { if (!timer) timer = setTimeout(check, 40); };
  new MutationObserver(look).observe(D.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'disabled'] });

  // ── TAB: round and round in a window that covers the page; out of a menu, which closes ──
  function tab(e) {
    const a = D.activeElement, m = a && a.closest && a.closest(MENU), t = [...open].reverse().map((o) => o.e).find((x) => seen(x) && covers(x));
    if (m && usable(a)) {
      const all = tabbables(m), i = all.indexOf(a);
      if (i >= 0 && (e.shiftKey ? i > 0 : i < all.length - 1)) return;
      e.preventDefault(); e.stopPropagation(); shut(m, a); return;
    }
    if (!t) return;
    const all = tabbables(t);
    if (!all.length) { e.preventDefault(); t.tabIndex = -1; put(t); return; }
    const i = all.indexOf(a);
    if (a && a.tagName === 'IFRAME' && t.contains(a)) return;
    if (!t.contains(a) || i === (e.shiftKey ? 0 : all.length - 1)) { e.preventDefault(); put(e.shiftKey ? all[all.length - 1] : all[0]); }
  }
  /** Closes a menu as its Esc does; one with no Esc of its own, by pressing its button again. */
  function shut(m, a) {
    a.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  }
  function esc(e, was, pg) {
    if (!was || e.isComposing) return;
    if (was.matches('.cd-page')) {
      // (Pages, Schedule, Permissions and Activity; the others answer their own Esc, which first goes back from a skill or a connector to the list. Words being typed are not thrown away.)
      const P = window.CoderPage, a = D.activeElement;
      if (e.defaultPrevented || !P || !P.cur || P.cur !== pg || !/^(pages|schedule|permissions|activity)$/.test(P.cur.hash) || top() !== was || D.querySelector('.cd-sure:not(.cd-in-page)') || (typing(a) && a.value)) return;
      if (P.cur.set) P.back(); else P.close(false, true);
      return;
    }
    // (Changes and Files beside the chat, with the keyboard in them: closed, as their ✕ does. Not while words are typed there.)
    if (was.id === 'cdSidePane') { const x = was.querySelector('.cd-sp-x'), a = D.activeElement; if (x && !e.defaultPrevented && seen(was) && was.contains(a) && !typing(a)) x.click(); return; }
    // (A scheduled task's window: closed as its ✕ does, unless something was written in it.)
    if (was.matches('.cd-sc-form')) { const o = open.find((x) => x.e === was), x = was.querySelector('[data-sc-fx]'); if (o && x && !e.defaultPrevented && seen(was) && top() === was && o.was === words(was)) x.click(); return; }
    if (!isMenu(was) || !seen(was)) return;
    const o = open.find((x) => x.e === was), b = o && find(o.from);
    if (b && b.getAttribute('aria-expanded') === 'true') b.click();
  }

  // ── THE ARROW KEYS, in a menu or a row of tabs that has none of its own ──
  D.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || !e.target.closest) return;
    // (A menu opened with the mouse: the first arrow goes into it, as in the Mates' own.)
    const o = top(), m = e.target.closest(MENU) || (o && isMenu(o) && seen(o) && !typing(e.target) ? o : null), t = !m && e.target.closest('[role="tab"]') && e.target.closest('[role="tablist"]');
    const next = m ? 'ArrowDown' : 'ArrowRight', prev = m ? 'ArrowUp' : 'ArrowLeft';
    if ((!m && !t) || ![next, prev, 'Home', 'End'].includes(e.key)) return;
    if (typing(e.target) && (e.key === 'Home' || e.key === 'End')) return;
    const all = m ? items(m) : [...t.querySelectorAll('[role="tab"]')].filter(usable), i = all.findIndex((x) => x === e.target || x.contains(e.target));
    if (!all.length) return;
    e.preventDefault();
    put(all[e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : e.key === next ? (i + 1) % all.length : i <= 0 ? all.length - 1 : i - 1]);
  });

  // ── PAST THE SIDEBAR: the first Tab offers the message box (seen only while it has the keyboard) ──
  const skip = D.createElement('button');
  skip.type = 'button'; skip.className = 'gf-skip'; skip.textContent = 'Go to the message box';
  skip.addEventListener('click', () => { if (window.CoderPage && window.CoderPage.cur) { const p = tabbables(window.CoderPage.cur.page)[0]; if (put(p)) return; } put(box()); });
  D.body.prepend(skip);

  // ── WHAT A SCREEN READER HEARS ── two quiet lines: one waits for a pause, the other (Coder needs you) doesn't.
  const line = (how) => { const d = D.createElement('div'); d.className = 'gf-sr'; d.id = how === 'polite' ? 'gfSay' : 'gfSayNow'; D.body.append(d); const l = D.createElement('div'); l.setAttribute('aria-live', how); d.attachShadow({ mode: 'open' }).append(l); return l; }; // (in a shadow root: what is said there is not a second copy in the page's own text)
  const soft = line('polite'), now = line('assertive');
  function say(text, urgent) { const el = urgent ? now : soft, p = D.createElement('p'); p.textContent = String(text).replace(/\s+/g, ' ').trim().slice(0, 700); el.replaceChildren(p); setTimeout(() => p.remove(), 15000); }
  /** An answer's words without its markup: code is named, not read out. */
  const plain = (t) => String(t || '').replace(/```[\s\S]*?(```|$)/g, ' (code) ').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s*\|?[-:| ]+\|[-:| ]*$/gm, ' ').replace(/[*_`#>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  const CARDS = '.cd-perm.is-live, .cd-ask.is-live, .cd-secret-key[data-secret-pid], .cd-elicit[data-elicit-pid], .gf-askc.is-live';
  let toBox = ''; // (a chat was opened with the keyboard: its message box is next, once it is drawn)
  let C = { id: null, n: 0, on: false, said: '', cards: new Set() };
  /** From coder.js, after each redraw of the chat. */
  function chat(S, root) {
    const id = S.phase === 'chat' && S.project ? S.project.id : null, ev = S.events || [];
    const cards = id ? [...root.querySelectorAll(CARDS)].map((e) => [e.dataset.perm || e.dataset.ask || e.dataset.secretPid || e.dataset.elicitPid || '', e]) : [];
    const first = id !== C.id || ev.length < C.n;
    if (toBox && id === toBox) { const e = D.getElementById('cdIn'); if (usable(e)) { toBox = ''; put(e); } }
    if (first) C = { id, n: ev.length, on: !!S.running, said: '', cards: new Set() };
    for (const [k, e] of cards) {
      if (C.cards.has(k)) continue; C.cards.add(k);
      const h = e.querySelector('.cd-ask-qt') || e.querySelector('h1, h2, h3, .cd-perm-head, .cd-pl-h, .cd-secret-t, b') || e;
      say((e.dataset.who || 'Coder') + ' needs you: ' + (e.getAttribute('aria-label') || h.innerText || h.textContent || '').trim().slice(0, 300), true);
    }
    if (first) return;
    const add = ev.slice(C.n), ended = C.on && !S.running; C.n = ev.length; C.on = !!S.running;
    const words = [];
    for (const e of add) {
      if (!e || e.parent || (e.type !== 'text' && e.type !== 'done' && e.type !== 'error')) continue;
      const t = plain(e.text); if (!t || t === C.said) continue;
      C.said = t; words.push((e.type === 'error' ? 'Error: ' : 'Coder: ') + t);
    }
    if (words.length) say(words.join(' ')); else if (ended && !cards.length) say('Coder is done.');
  }
  window.gfKeys = { chat, say,
    /** This key was pressed with a menu or a window open: it is that one's, not the chat's (Esc that stops Coder or says No). */
    closes: (e) => !!e && shuts === e };
})();
