// WITHOUT A PLAN (2026-12-31): somebody who never had a plan, or whose plan ended or was refunded, can look around and take things away;
// pressing anything that does something opens one card, "Get Pro", and nothing else happens. The server refuses the same things by itself
// (src/plan-lock.mjs): this is so the page doesn't start what will be refused. While plans are off, or not known yet, this does nothing.
//
// ONE PLACE FOR THE WHOLE PAGE. Loaded first, it hears each press, key, choice, drop and paste before the page does, and lets it through only
// when it is moving around. WHAT IT DOESN'T KNOW IS LOCKED, so a button added later is locked without anybody thinking of it. A new control
// that only opens, shows or takes away gets the mark `data-free` when none of the rules below fits it. The rules, in this order (`free`):
//   1. AREAS   parts of the page that are free as a whole: Settings, the plans and payment pages, making and joining a team, the account card
//   2. FIELDS  the message boxes (typing in them; sending is not) and search boxes
//   3. GOES    what opens or shows something, by the marks the page has already
//   4. a switch that is on: turning it off takes away (not the ones that ask or limit: those are permissions)
//   5. a button whose own words say it: Back, Close, Copy, Show …, or Delete, Disconnect, Stop …
//
//   gfPlanLock.on()     the account is locked now
//   gfPlanLock.stop()   for a thing that starts by another way than a press: true, with the card up, when it must not
//   gfPlanLock.open()   the card
//   gfPlanLock.free(element)   how a press on it is taken (the tests ask)
(function () {
  'use strict';
  const D = document, P = () => window.gfPlan, on = () => !!(P() && P().locked && P().locked());

  // ── MOVING AROUND, OR DOING SOMETHING ──
  const AREAS = '.gf-lock, #gfLanding, #gfGate, .cd-set-page, .ac-page, #acCard, .ac-sheet, .gf-me, .gf-updbox, .gf-news, .pl-page, .pl-strip, .pay-page, .ts-scr, .ts-note, [data-pl], [class^="tm-"], [class*=" tm-"]';
  const NOT_AREA = '.cd-gset'; // (what a Mate may do, inside Settings)
  const BOXES = '#cdIn, #cdNlIn, #mgIn, #hcIn, #gfAskIn';
  const GOES = [
    '[data-free]', 'a[href]', 'button[class*="-back"]', '[role="tab"]', 'summary', '[aria-expanded]:not([aria-haspopup], #cdPgNew)',
    // the sides, and what they list
    '.gf-tab', '.gf-nav', '.gls-nv button', '.gf-skip', '#cdMenu', '#gfSideBtn', '#gfTabYou', '[data-side-more]', '[data-gls-more]', '[data-ph-two]', '[data-y]', '[data-chat]:not(select)', '[data-gl]', '[data-place]', '.cd-mention:not(.cd-slash) [role="option"]', '.mg-at [role="option"]',
    // rows and what opens a row
    '[data-open]', '[data-mem]', '[data-only]', '[data-pg-type]', '[data-act-chat]', '[data-goto]', '[data-sc-pick]', '[data-sc-filter]', '[data-gs-page]', '[data-voice-set]', '#gsOutHost', '.mcx-row', '.fg-row', '[data-do="open"]', '[data-do="more"]', '.mts-days button', '#mtsPrev', '#mtsNext', '#mtsToday', '.mts-body button[data-id]:not([role])',
    '[data-mks="open"]', '[data-mks="market"]', '[data-mks="info"]', '[data-mks="file"]', '[data-mks="sort"]', '[data-cx="open"]', '[data-cx="fold"]', '[data-fg="open"]', '[data-fg="item"]', '[data-fg="file"]', '[data-w="open"]', '[data-w="back"]', '[data-w="done"]',
    '#cdMemHere', '#cdMemCloud', '#cdMemAll', '#cdsOld', '#cdLscOpen', '#cdMemRepo', '[data-repo][role="option"]', '[data-folder][role="option"]', '#cdPgSort', '#cfRepo', '#cdChRepo', '#cdCompare', '[data-pg-cmp-a]', '[data-pg-cmp-b]', '[data-pg-vers]', '[data-pg-win]', '[data-pm-list]',
    // inside a chat: its steps, files, pages and side lists
    '[data-tl]', '[data-tl-row]', '[data-tl-all]', '.cd-group-head', '[data-lpr="diff"]', '[data-lpr="tab"]', '[data-cf]', '[data-dk]:not([data-dk^="fe-"])', '[data-desk="changes"]', '[data-desk="files"]', '[data-desk^="menu"]', '[data-file-view]', '[data-file-get]', '[data-page-win]', '[data-page-winid]', '[data-pwin-size]', '[data-pwin-x]',
    '[data-peek]', '[data-upeek-pic]', '[data-upeek-file]', '[data-upeek-paste]', '[data-sent-view]', // (a picture, a file or pasted words, shown large)
    '[data-bg-tr]', '[data-bg-etr]', '[data-bg-back]', '[data-bg-kind]', '[data-bg-show]', '[data-bg-showmenu]', '[data-bg-panel]', '[data-bg-xyes]', '[data-peer-chat]', '[data-coder-open]', '[data-finding-file]', '[data-step]:not([data-allow-next])', '[data-change]', '[data-problems]', '[data-card-all]', '#cdCtxChip', '#cdEarlier', '#cdMini',
  ].join(', ');
  const SAFE = '.gfp-grid, .gfp-page, .cd-rules, .cd-tools, .cd-gset'; // (switches there ask or limit: off is not less)
  const MOVES = /^(back|close|cancel|done$|ok$|got it|not now|later|keep|copy|copied|show|hide|see|view|open|more|less|options|sort|filter|search|find|previous|next|versions?$|compare$|details|about|re(load|fresh|read)|read|download|save (as|to)|expand|minimi[sz]e|collapse|full screen|jump|go to|manage|browse|new chat$|try again$)(?![\p{L}\p{N}])/u;
  const TAKES = /^(delete|remove|disconnect|stop(?! and )|end|turn (it |them )?off|sign out|revoke|unshare|uninstall|forget|clear|dismiss|discard|pause|take this|deny|decline|don.t|no$|yes, delete|leave)(?![\p{L}\p{N}])/u;
  const ACT = 'button, a[href], input, select, textarea, summary, label, [role="button"], [role^="menuitem"], [role="option"], [role="switch"], [role="tab"], [role="checkbox"], [role="radio"], [role="link"], [role="combobox"], [contenteditable=""], [contenteditable="true"]';
  const FIELD = 'select, textarea, input:not([type]), input[type]:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="file"], [type="image"], [type="reset"]), [contenteditable=""], [contenteditable="true"]';

  const el = (t) => (t && t.nodeType === 1 ? t : t && t.parentElement) || null;
  /** What was pressed: the control around it, or what the page shows a hand over; nothing for plain words and empty places. */
  function pressed(t) {
    let e = el(t); if (!e) return null;
    const c = e.closest(ACT); if (c) return (c.tagName === 'LABEL' && c.control) || c;
    if (getComputedStyle(e).cursor !== 'pointer') return null;
    while (e.parentElement && getComputedStyle(e.parentElement).cursor === 'pointer') e = e.parentElement;
    return e;
  }
  const words = (e) => (e.getAttribute('aria-label') || e.innerText || e.textContent || '').replace(/^[^\p{L}\p{N}]+/u, '').trim().toLowerCase();
  const inArea = (e) => !!e.closest(AREAS) && !e.closest(NOT_AREA);
  /** `flipped`: a check box is changed already by the time its press is heard. */
  function free(e, flipped) {
    if (!e || inArea(e)) return true;
    if (e.matches(BOXES) || e.matches('input[type="search"], [role="search"] *')) return true;
    if (e.matches(GOES) || e.closest('[data-free]')) return true;
    if (e.matches('[role="switch"]')) {
      const now = e.matches('input') ? (flipped ? !e.checked : e.checked) : e.getAttribute('aria-checked') === 'true';
      return !e.closest(SAFE) && (e.hasAttribute('data-cx-all') ? !now : now); // ("Turn off all connectors" is the other way round)
    }
    if (e.matches('input, select, textarea, label, [role="option"], [role="radio"], [role="checkbox"], [role="combobox"]')) return false;
    const w = words(e); return MOVES.test(w) || TAKES.test(w);
  }

  // ── WHAT IS HEARD ── Nothing the page has for it runs, and the card opens once the event is over (a check box is back as it was by then).
  let soon = 0;
  const halt = (e) => { if (e.cancelable) e.preventDefault(); e.stopImmediatePropagation(); };
  const no = (e) => { halt(e); clearTimeout(soon); soon = setTimeout(open, 0); };
  const hear = (names, fn) => { for (const n of names.split(' ')) window.addEventListener(n, (e) => { if (on() && !(box && box.contains(e.target))) fn(e); }, { capture: true, passive: false }); };
  // (What starts on the way down, a drag or a held button, doesn't; a list isn't unrolled and a field isn't entered.)
  let down = null;
  const near = (e) => !!down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 10;
  hear('pointerdown mousedown touchstart', (e) => { const x = pressed(e.target), bad = !free(x); if (e.type === 'pointerdown') down = bad && e.button === 0 ? [e.clientX, e.clientY] : null; if (!bad) return; e.stopImmediatePropagation(); if (e.type === 'mousedown' && x.matches(FIELD)) e.preventDefault(); });
  // (A part drawn again while it is pressed gets no click, and the card opens all the same. A click that comes late is not the card's: `since`.)
  hear('pointerup pointercancel', (e) => { if (e.type === 'pointerup' && near(e)) { clearTimeout(soon); soon = setTimeout(() => { open(); since = Date.now(); }, 120); } });
  hear('touchend', (e) => { const x = pressed(e.target), t = e.changedTouches[0]; if (x && x.matches(FIELD) && !free(x) && t && near(t)) no(e); });
  hear('click', (e) => { const x = pressed(e.target); if (!free(x, el(e.target) === x)) no(e); });
  hear('dblclick auxclick', (e) => { if (!free(pressed(e.target), true)) halt(e); });
  hear('beforeinput', (e) => { const x = el(e.target); if (x && x.closest(FIELD) && !free(x.closest(FIELD))) no(e); });
  hear('change', (e) => { const x = el(e.target); if (!x || free(x, true)) return; if (/^(checkbox|radio)$/.test(x.type)) x.checked = !x.checked; else if (x === had.e) x.value = had.v; else if (x.type === 'file') x.value = ''; no(e); });
  const had = { e: null, v: '' }; window.addEventListener('focusin', (e) => { had.e = e.target; had.v = e.target && e.target.value; }, true);
  hear('submit', (e) => { const b = e.submitter || e.target.querySelector('[type="submit"], button:not([type])'); if (inArea(e.target) || e.target.closest('[data-free], [role="search"]') || (b && free(b))) return; no(e); });
  const files = (d) => !!d && [...(d.types || [])].includes('Files');
  hear('dragenter dragover drop', (e) => { if (!files(e.dataTransfer) || inArea(el(e.target) || D.body)) return; if (e.type === 'drop') return no(e); halt(e); e.dataTransfer.dropEffect = 'none'; });
  hear('paste', (e) => { if (e.clipboardData && e.clipboardData.files.length && !inArea(el(e.target) || D.body)) no(e); });

  // KEYS. Enter and Space press what they are on; Enter in a message box sends (not while a name is being picked from the list over it); arrows and letters choose in a list. And the page's own
  // shortcuts for doing something: the mode, the model and its effort, the terminal, a plan's file; a held Space asks stop() itself.
  const there = (q) => [...D.querySelectorAll(q)].some((x) => x.getClientRects().length);
  const shortcut = (e) => {
    const k = String(e.key || '').toLowerCase(); if (!(e.ctrlKey || e.metaKey) || e.altKey) return false;
    if (e.shiftKey) return /^[mie]$/.test(k) && there('#gfApp #cdForm, #gfApp #cdNlForm');
    return e.ctrlKey && ((e.code === 'Backquote' && there('#ctBtn, #cdTermBtn')) || (k === 'g' && there('[data-plan-text], [data-plan-edit]')));
  };
  hear('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (shortcut(e)) return no(e);
    const x = pressed(D.activeElement === D.body ? null : e.target), enter = e.key === 'Enter', space = e.key === ' ';
    if (!x) { if (enter && there('[data-perm-choice]')) no(e); return; } // (Enter answers a card that waits for a yes)
    if (x.matches(BOXES)) { if (enter && !e.shiftKey && !e.altKey && (x.id !== 'mgIn' || matchMedia('(hover: hover)').matches) && (x.value.trim() || there('[data-perm-choice]')) && !there('.cd-mention[role="listbox"]:not(.cd-slash), .mg-at')) no(e); return; }
    if (free(x)) return;
    if (enter || (space && !x.matches(FIELD)) || (/^Arrow|^Home$|^End$|^Page/.test(e.key) && x.matches('select, [type="radio"], [type="range"], [role="radio"]')) || (x.tagName === 'SELECT' && e.key.length === 1 && !e.ctrlKey && !e.metaKey)) { if (e.repeat) halt(e); else no(e); }
  });

  // ── THE CARD ── The page behind is blurred; Esc, the X and a press beside it close it, and the keyboard goes back to where it was. The price
  // is the server's. In the phone apps there is no price, nothing to buy and nothing that points to it (README.md, "Memberships").
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const svg = (d, w) => '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="' + d + '"/></svg>';
  const HAS = ['Coder', 'Mates', 'Connectors and skills', 'Usage for everyday work', 'Pictures and videos'];
  let box = null, from = null, busy = false, since = 0;
  const mates = () => '<div class="gf-lock-figs" aria-hidden="true">' + ['bunny', 'drip', 'robot'].map((k) => (window.gloopyHTML ? window.gloopyHTML(44, k) : '')).join('') + '</div>';
  function html(o) {
    const x = '<button type="button" class="gf-lock-x" data-l="close" aria-label="Close">' + svg('M6 6l12 12M18 6L6 18', 1.9) + '</button>', gap = '<div class="gf-lock-gap"></div>';
    if (!o) return x + mates() + '<h2 id="gfLockT" class="is-none">No plan on this account</h2><p>Mates and Coder need a plan to work.</p>' + gap + '<button type="button" class="gf-lock-go" data-l="close">Got it</button>';
    return x + mates() + '<h2 id="gfLockT">Get ' + esc(o.name) + '</h2><p>Do more with your Mates and Coder</p><button type="button" class="gf-lock-all" data-l="plans">Compare plans</button><ul>' + HAS.map((t) => '<li>' + svg('M5 13l4.5 4.5L19 7', 2.4) + '<span>' + t + '</span></li>').join('') + '</ul>' + gap +
      '<div class="gf-lock-err" role="alert"></div><button type="button" class="gf-lock-go" data-l="buy">Upgrade for ' + esc(o.price) + '</button><small>Renews every month. Cancel anytime.</small>';
  }
  function open() {
    clearTimeout(soon); if (box || !P() || !on()) return;
    const o = P().offer(); from = D.activeElement; busy = false; since = 0;
    box = D.createElement('div'); box.className = 'gf-lock'; box.innerHTML = '<div class="gf-lock-card" role="dialog" aria-modal="true" aria-labelledby="gfLockT" tabindex="-1">' + html(o) + '</div>';
    D.body.append(box); D.documentElement.classList.add('gf-locked');
    box.addEventListener('click', (e) => { if (e.detail && Date.now() - since < 300) return; const b = e.target.closest('[data-l]'); if (e.target === box) return close(); if (b) DO[b.dataset.l](b); });
    box.firstChild.focus({ preventScroll: true });
    P().fresh(); // (paid in another tab, or on the phone: the card goes by itself)
  }
  function close() { if (!box) return; const b = box; box = null; b.remove(); D.documentElement.classList.remove('gf-locked'); if (from && from.isConnected && from !== D.body) from.focus({ preventScroll: true }); from = null; }
  const DO = {
    close, plans: () => { from = null; close(); P().show('plans'); },
    async buy(b) {
      if (busy) return; busy = true; const was = b.textContent, mine = box; b.textContent = 'One moment…'; b.setAttribute('aria-busy', 'true'); mine.querySelector('.gf-lock-err').textContent = '';
      const r = await P().buy(); if (box !== mine) return;
      if (r && r.away) return; // (this tab is on its way to the payment page)
      busy = false; b.textContent = was; b.removeAttribute('aria-busy');
      if (r && r.err) { mine.querySelector('.gf-lock-err').textContent = r.err; return; }
      from = null; close(); P().show('plans'); // (the desktop app: it is paid in the browser, and that page waits for it)
    },
  };
  window.addEventListener('keydown', (e) => {
    if (!box) return;
    if (e.key === 'Escape') { halt(e); close(); return; }
    if (e.key === 'Tab') { const l = [...box.querySelectorAll('button')], i = l.indexOf(D.activeElement); halt(e); l[(i + (e.shiftKey ? (i < 0 ? l.length : l.length - 1) : 1)) % l.length].focus(); return; }
    if (!box.contains(D.activeElement)) { halt(e); box.firstChild.focus(); return; }
    e.stopImmediatePropagation(); // (the page's own keys wait)
  }, true);
  window.addEventListener('focusin', (e) => { if (box && !box.contains(e.target)) box.firstChild.focus({ preventScroll: true }); }, true);
  window.addEventListener('gf:plan', () => { if (box && !on()) close(); });
  window.addEventListener('pageshow', (e) => { if (e.persisted && box) close(); });
  window.addEventListener('popstate', () => close());

  window.gfPlanLock = { on, open, free: (e) => free(pressed(e)), stop: () => { if (!on()) return false; open(); return true; } };
})();
