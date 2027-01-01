// WHERE A NEW CHAT RUNS (2026-12-24): the small "Local / Cloud" button and its menu, "Runs on", for Coder and Gloopy alike.
//
// It is one piece that can be put anywhere on a page: `gfRunsOn.html('coder')` or `gfRunsOn.html('gloopy')` in the markup, and
// nothing to wire: the presses are heard here, and the page that shows it draws again on the event `gf:runs-on`
// (detail: { product, picked }; `picked` when a place was chosen, not only the menu opened or closed).
//
//   gfRunsOn.now(product)               'local' or 'cloud': where a chat started now runs
//   gfRunsOn.can(product, { … })        what there is: `cloud` (the account's cloud chats are on), `local` (this app runs them);
//                                       undefined is "not known yet"
//   gfRunsOn.has(product)               the same, read
//
// In the desktop app both are there and the last choice is remembered for each product: Coder starts on Local, Gloopy on Cloud.
// The website and the phone app have cloud chats only, so there is nothing to choose: "Cloud" is a plain label there, with no menu. So it is
// for Mates in the desktop app, unless its switch for Mates on this computer is on.
(function () {
  'use strict';
  const D = window.gofartherDesktop, DESKTOP = !!(D && D.local);
  const PHONE = (() => {
    try { const C = window.Capacitor; if (C && (typeof C.isNativePlatform === 'function' ? C.isNativePlatform() : true)) return true; } catch (e) { /* no shell */ }
    return /GoFartherApp\//.test(navigator.userAgent || '');
  })();
  const FIRST = { coder: 'local', gloopy: 'cloud' }, KEY = 'gf_runs_on', NAME = { local: 'Local', cloud: 'Cloud' };
  const has = { coder: { local: DESKTOP }, gloopy: {} };
  let open = '';
  const read = () => { try { const k = JSON.parse(localStorage.getItem(KEY) || '{}'); return k && typeof k === 'object' ? k : {}; } catch (e) { return {}; } };
  /** Whether there is a choice: in the desktop app, for Coder; for Mates only while they can run on this computer too (off since 2026-12-28). */
  const choice = (product) => DESKTOP && (product !== 'gloopy' || (has.gloopy || {}).local === true);
  function now(product) {
    if (!choice(product)) return 'cloud';
    const h = has[product] || {}, kept = read()[product], want = NAME[kept] ? kept : FIRST[product] || 'cloud', other = want === 'cloud' ? 'local' : 'cloud';
    // (A place that is not there falls back to the other one, and the choice stays kept for when it is.)
    return h[want] === false && h[other] ? other : want;
  }
  const tell = (product, picked) => window.dispatchEvent(new CustomEvent('gf:runs-on', { detail: { product, picked: !!picked } }));
  function set(product, place) {
    if (!DESKTOP || !NAME[place] || (has[product] || {})[place] === false) return;
    const k = read(); k[product] = place;
    try { localStorage.setItem(KEY, JSON.stringify(k)); } catch (e) { /* for this page only */ }
  }
  function can(product, o) {
    const h = has[product] = has[product] || {}; let new1 = false;
    for (const k of ['local', 'cloud']) if (o && k in o && h[k] !== o[k]) { h[k] = o[k]; new1 = true; }
    return new1;
  }

  const svg = (d, n) => '<svg width="' + n + '" height="' + n + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const IC = {
    local: (n) => svg('<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/>', n || 15),
    cloud: (n) => svg('<path d="M7 18.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 8.6a5 5 0 0 1-.5 9.9z"/>', n || 15),
  };
  function row(product, place, cur) {
    const h = has[product] || {}, on = place === cur;
    const off = h[place] !== true;
    return '<button type="button" class="gf-ro-row' + (on ? ' is-on' : '') + '" role="menuitemradio" aria-checked="' + on + '" data-ro-pick="' + place + '" data-ro-for="' + product + '"' + (off ? ' disabled' : '') + '>' + IC[place](21) +
      '<span class="gf-ro-t"><b>' + NAME[place] + '</b><small>' + (h[place] === false ? 'Not on yet' : place === 'local' ? 'Works on this computer and its files' : 'Keeps working with your computer off') + '</small></span><span class="gf-ro-ck" aria-hidden="true">' + (on ? '✓' : '') + '</span></button>';
  }
  /** The button and, while it is open, its menu; where there is only the cloud, a label. */
  function html(product) {
    if (!choice(product)) return '<div class="gf-ro" data-ro="' + product + '"><span class="gf-ro-at">' + IC.cloud() + '<span>' + NAME.cloud + '</span></span></div>';
    const cur = now(product), isOpen = open === product;
    return '<div class="gf-ro" data-ro="' + product + '"><button type="button" class="gf-ro-btn' + (isOpen ? ' is-open' : '') + '" data-ro-btn="' + product + '" aria-haspopup="menu" aria-expanded="' + isOpen + '" aria-label="Runs on: ' + NAME[cur] + '" data-tip="Where this chat runs">' + IC[cur]() + '<span>' + NAME[cur] + '</span><i class="gf-ro-caret" aria-hidden="true">▾</i></button>' +
      (isOpen ? '<div class="gf-ro-menu gf-menu" role="menu" aria-label="Runs on"><div class="gf-ro-h" role="none">Runs on</div>' + row(product, 'cloud', cur) + row(product, 'local', cur) + '</div>' : '') + '</div>';
  }
  function shut(focus) { if (!open) return; const p = open; open = ''; tell(p); if (focus) back(p); }
  const back = (p) => { const b = document.querySelector('[data-ro-btn="' + p + '"]'); if (b) b.focus(); };

  /** The desktop app, else its download page: a link nobody answers leaves this window as it is. */
  function openApp() {
    let left = false;
    const gone = () => { left = true; }, hid = () => { if (document.hidden) left = true; };
    window.addEventListener('blur', gone); document.addEventListener('visibilitychange', hid);
    setTimeout(() => { window.removeEventListener('blur', gone); document.removeEventListener('visibilitychange', hid); if (!left) api.go('/download'); }, 1600);
    api.go('gofarther://open');
  }

  document.addEventListener('click', (e) => {
    const at = e.target && e.target.closest ? e.target : null; if (!at) return;
    const b = at.closest('[data-ro-btn]'), p = at.closest('[data-ro-pick]');
    if (at.closest('[data-ro-app]')) { openApp(); shut(); return; }
    if (b) { const was = open; open = open === b.dataset.roBtn ? '' : b.dataset.roBtn; if (was && was !== b.dataset.roBtn) tell(was); tell(b.dataset.roBtn); if (open && e.detail === 0) { const f = document.querySelector('.gf-ro-menu [aria-checked="true"]:not(:disabled), .gf-ro-menu button:not(:disabled)'); if (f) f.focus(); } return; }
    if (p) { const prod = p.dataset.roFor; set(prod, p.dataset.roPick); open = ''; tell(prod, true); back(prod); return; }
    if (!at.closest('.gf-ro-menu')) shut();
  }, true); // (before the page's own menus see it: they close on the same press)
  document.addEventListener('keydown', (e) => {
    if (!open) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); shut(true); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const xs = [...document.querySelectorAll('.gf-ro-menu button:not(:disabled)')]; if (!xs.length) return;
    e.preventDefault(); e.stopImmediatePropagation();
    xs[(xs.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : xs.length - 1) + xs.length) % xs.length].focus();
  }, true);
  const api = window.gfRunsOn = { now, set, can, has: (p) => ({ ...(has[p] || {}) }), html, shut: () => shut(), icon: IC, openApp, desktop: DESKTOP, phone: PHONE, go: (u) => { location.href = u; } };
})();
