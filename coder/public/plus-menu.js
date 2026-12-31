// THE + IN A CHAT BOX: A MATE'S, A GROUP'S AND CODER'S (2026-12-26): a small menu over it with Camera, Photos and Files; each opens the
// device's own picker for it. Camera is there on phones and tablets only: a computer's file window has none.
(function () {
  'use strict';
  const D = document, UA = navigator.userAgent, IOS = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1), HAND = IOS || /Android/.test(UA);
  const svg = (d) => '<i><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg></i>';
  const ROWS = [
    ...(HAND ? [['camera', 'Camera', '<path d="M9 4.500h6l1.500 2.500H19a2 2 0 0 1 2 2v8.500a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h2.500z"/><circle cx="12" cy="13" r="3.200"/>']] : []),
    ['photos', 'Photos', '<rect x="3.500" y="4.500" width="17" height="15" rx="3"/><circle cx="15.800" cy="9.200" r="1.700"/><path d="M3.800 16.500 8.500 11.500l7.500 7.700"/>'],
    ['files', 'Files', '<path d="M17 7.500v8.300a5 5 0 0 1-10 0V7a3.500 3.500 0 0 1 7 0v8.500a2 2 0 0 1-4 0V8.500"/>'],
  ];
  let menu = null, from = null, undo = null;
  function close(back) {
    if (!menu) return false;
    menu.remove(); menu = null; removeEventListener('resize', place);
    if (from) { from.setAttribute('aria-expanded', 'false'); if (back && from.isConnected) from.focus(); }
    from = null; return true;
  }
  function place() {
    if (!menu) return; if (!from.isConnected) return close();
    const p = menu.firstChild, at = from.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight;
    p.style.left = Math.max(12, Math.min(at.left - 6, innerWidth - w - 12)) + 'px';
    // (Coder's box has its words above the +: the menu opens above the box and the running tasks' line, not on them.)
    const box = from.closest('#gfApp .cd-compose'), line = box && document.querySelector('#gfApp .cd-bglink'), top = Math.min(at.top, ...[box, line].map((e) => (e ? e.getBoundingClientRect() : null)).filter((r) => r && r.height).map((r) => r.top));
    p.style.top = Math.max(12, top - h - (box ? 6 : 12)) + 'px';
  }
  // (The input keeps its own list of kinds; each row changes it for its one press. An iPhone asked for pictures and files together
  // shows a menu of its own, so Files there asks for no pictures: its Photos row has those.)
  function pick(kind, input) {
    // (A row pressed soon after another: the box has its own list back first, so that one is what is kept and put back.)
    if (undo) undo();
    const i = input(); if (!i) return;
    const was = i.getAttribute('accept'), many = i.multiple;
    const docs = (was || '').split(',').filter((x) => x && !/^(image|video)\/|\.(png|jpe?g|webp|gif|heic|svg|mp4|mov|webm)$/i.test(x)).join(',');
    if (kind === 'camera') { i.setAttribute('accept', 'image/*'); i.setAttribute('capture', 'environment'); i.multiple = false; }
    else if (kind === 'photos') i.setAttribute('accept', 'image/*,video/mp4,video/quicktime,video/webm');
    else if (IOS && docs) i.setAttribute('accept', docs);
    i.dataset.plus = kind;
    try { i.click(); } finally {
      const t = setTimeout(() => undo(), 500);
      undo = () => { clearTimeout(t); undo = null; delete i.dataset.plus; i.removeAttribute('capture'); if (was === null) i.removeAttribute('accept'); else i.setAttribute('accept', was); i.multiple = many; };
    }
  }
  /** Opens it over `button`, or closes it; `input()` is the box's file input as it stands when a row is pressed. `more`: rows of the place's own under these, [key, words, icon, what it does]. */
  function open(button, input, more = []) {
    if (close(true)) return;
    from = button; button.setAttribute('aria-haspopup', 'menu'); button.setAttribute('aria-expanded', 'true');
    menu = D.createElement('div'); menu.className = 'plus-veil';
    menu.innerHTML = '<div class="plus-menu" role="menu" aria-label="Attach">' + [...ROWS, ...more].map((r) => '<button type="button" role="menuitem" data-k="' + r[0] + '">' + svg(r[2]) + r[1] + '</button>').join('') + '</div>';
    // (The box keeps the typing cursor, so a phone's keyboard stays where it is.)
    menu.addEventListener('mousedown', (e) => e.preventDefault());
    menu.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('[data-k]'); if (b) { const k = b.dataset.k, own = more.find((r) => r[0] === k); close(!!own); if (own) own[3](); else pick(k, input); } else if (e.target === menu) close(true); });
    menu.addEventListener('keydown', (e) => {
      const l = [...menu.querySelectorAll('button')], n = l.indexOf(D.activeElement), step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (step) { e.preventDefault(); l[(n + step + l.length) % l.length].focus(); } else if (e.key === 'Tab') close(true);
    });
    D.body.append(menu); place(); addEventListener('resize', place);
    if (!HAND) menu.querySelector('button').focus({ focusVisible: false });
  }
  D.addEventListener('keydown', (e) => { if (menu && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(true); } }, true);
  window.gfPlus = { open, close };
})();
