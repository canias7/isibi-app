// PERMISSIONS, THE SAME FOR MATES AND CODER (2026-12-26): a card for each subject and, on each row, a small switch with three signs
// (✓ Always allow, ? Ask, ✕ Never) where the chosen one shows its word. A long card shows its first rows and a Show all. Only
// the look and the opening are here: what the rows are and how a choice is kept stay with each page (gloopys.js and coder.js).
// A Mate's page and a connector's Manage page have a group's one choice for all its rows (`all`), and the Mates' page has no signs and no
// Show all: a row's small arrow shows its description (`row`, 2026-12-27).
(function () {
  'use strict';
  const FIRST = 3; // (rows shown before Show all; a card with one more than that shows them all)
  const svg = (d, w) => '<svg viewBox="0 0 24 24" width="' + (w || 18) + '" height="' + (w || 18) + '" fill="none" stroke="currentColor" stroke-width="' + (w ? 2.4 : 1.8) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ICONS = {
    card: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18"/>', chat: '<path d="M20 12a8 8 0 0 1-11.6 7.100L4 20l1-4.200A8 8 0 1 1 20 12z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>', globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
    file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>', folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2.500h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    term: '<path d="M5 7l5 5-5 5M13 17h6"/>', warn: '<path d="M12 4 2.8 19.500h18.400z"/><path d="M12 10v4M12 17v.01"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    phone: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 18h2"/>', folk: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.5 2.7-5 6-5s6 1.5 6 5M16 5a3.5 3.5 0 0 1 0 6.500M18 15.500c2 .7 3 2.2 3 4.5"/>',
    plug: '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>', stop: '<circle cx="12" cy="12" r="9"/><rect x="9" y="9" width="6" height="6" rx="1"/>', box: '<path d="M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.5 8-4.500M12 12v9"/>',
    share: '<path d="M12 15V4M8 7.5 12 3.500l4 4M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/>', copy: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="8" r="2"/><path d="M6 7v10M18 10c0 4-7 3-11 6"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="15.8" cy="9.2" r="1.7"/><path d="M3.8 16.5 8.5 11.500l7.5 7.7"/>', screen: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    shield: '<path d="M12 3l7 3v5c0 4.4-2.9 8.3-7 10-4.1-1.7-7-5.6-7-10V6z"/>', star: '<path d="M12 4l2.3 5.300L20 10l-4.3 3.800L17 19.500l-5-3-5 3 1.3-5.700L4 10l5.7-.7z"/>', dots: '<path d="M6 12h.01M12 12h.01M18 12h.01"/>', coin: '<circle cx="12" cy="12" r="9"/><path d="M14.5 9.200c-.5-.8-1.4-1.2-2.5-1.2-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1.1 0-2-.4-2.5-1.200M12 6.500V8M12 16v1.5"/>',
  };
  const WORDS = [['allow', 'Allow', 'Always allow', '<path d="M5 12.500l4.5 4.500L19 7"/>'], ['ask', 'Ask', 'Ask', '<path d="M9 9a3 3 0 1 1 4.5 2.600c-1 .6-1.5 1.2-1.5 2.400M12 18v.01"/>'], ['deny', 'Never', 'Never', '<path d="M6 6l12 12M18 6L6 18"/>']];
  const LOCK = '<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>';
  let n = 0;
  /** A row's switch. `offer`: which of the three it has; `grey`: those shown that cannot be chosen; `name`: the radios' own name. */
  function pick({ label, now, offer, grey, off, name, cls, attrs }) {
    const nm = name || 'gfp' + (++n);
    return '<fieldset class="gfp-sw' + (cls ? ' ' + cls : '') + '"' + (attrs ? ' ' + attrs : '') + (off ? ' disabled' : '') + '><legend class="gfp-sr">' + esc(label) + '</legend>' +
      WORDS.filter(([v]) => !offer || offer.includes(v) || v === now).map(([v, word, full, d]) => '<label data-tip="' + full + '"><input type="radio" name="' + esc(nm) + '" value="' + v + '" aria-label="' + full + '"' + (v === now ? ' checked' : '') + (grey && grey.includes(v) ? ' disabled' : '') + '><span>' + svg(d, 14) + '<i>' + word + '</i></span></label>').join('') + '</fieldset>';
  }
  /** One that cannot be changed: its word, with a lock. */
  const locked = (label, v, tip) => { const w = WORDS.find((x) => x[0] === v) || WORDS[1]; return '<span class="gfp-sw is-locked" role="img" aria-label="' + esc(label + ': ' + w[2] + ', locked') + '"' + (tip ? ' data-tip="' + esc(tip) + '"' : '') + '><span>' + svg(LOCK, 14) + '<i>' + w[1] + '</i></span></span>'; };
  /** A card's title, with its sign. */
  const head = (icon, title, cls) => '<span class="gfp-ic">' + svg(ICONS[icon] || ICONS.dots) + '</span><h2' + (cls ? ' class="' + cls + '"' : '') + '>' + esc(title) + '</h2>';
  /** Show all, at the end of a long card. */
  const more = (count, open) => '<button type="button" class="gfp-more" aria-expanded="' + !!open + '" data-n="' + count + '">' + (open ? 'Show less' : 'Show all ' + count) + '</button>';
  /** Once a card is on the page: a short one needs no Show all; in a long one the rows after the first ones wait for it. */
  function fit(card, rows) {
    const l = [...card.querySelectorAll(rows)], b = card.querySelector('.gfp-more'), long = l.length > FIRST + 1;
    card.classList.toggle('is-short', !long);
    l.forEach((r, i) => { r.classList.toggle('is-first', !i); r.classList.toggle('is-more', long && i >= FIRST); });
    if (!b) return; if (!long) return b.remove();
    b.dataset.n = l.length; open(card, card.classList.contains('is-open'));
  }
  function open(card, on) {
    card.classList.toggle('is-open', !!on);
    const b = card.querySelector('.gfp-more'); if (b) { b.setAttribute('aria-expanded', String(!!on)); b.textContent = on ? 'Show less' : 'Show all ' + b.dataset.n; }
  }
  // ── A GROUP'S ONE CHOICE (its look: mate-connectors.css .mcx-sel): Custom is what it says while its rows differ; the others set them all. ──
  const ALL = [['', 'Custom'], ['allow', 'Allow'], ['ask', 'Ask'], ['deny', 'Never']], DOWN = '<path d="M6 9l6 6 6-6"/>';
  const line = (d, w) => '<svg width="' + w + '" height="' + w + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  /** `g`: the group's key; `now`: what all its rows are on, or ''; `open`: with its menu; `can`: the choices some row can take (all of them without it). */
  function all({ g, label, now, open, can }) {
    const at = ' data-g="' + esc(g) + '"', word = ALL.find((x) => x[0] === now)[1];
    return '<span class="mcx-sel"><button type="button" class="mcx-sb" data-cx="group"' + at + ' aria-haspopup="menu" aria-expanded="' + !!open + '" aria-label="' + esc(label) + ', all at once: ' + word + '"><span>' + word + '</span>' + line(DOWN, 14) + '</button>' +
      (open ? '<div class="mcx-menu gf-menu" role="menu" aria-label="' + esc(label) + '">' + ALL.filter((x) => x[0] || !now).map(([v, w]) => '<button type="button" role="menuitemradio" tabindex="-1" data-cx="pick"' + at + ' data-v="' + v + '" aria-checked="' + (v === now) + '"' + (v && can && !can.includes(v) ? ' disabled' : '') + '><span>' + w + '</span>' + (v === now ? line('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 14) : '') + '</button>').join('') + '</div>' : '') + '</span>';
  }
  /** A menu just opened: on what is chosen now, and in sight. */
  function menuUp(m) { (m.querySelector('[aria-checked="true"]') || m.querySelector('button:not(:disabled)')).focus({ preventScroll: true }); m.scrollIntoView({ block: 'nearest' }); }
  /** The keys of an open menu `m`; `shut` closes it, with its button focused again. */
  function menuKey(e, m, shut) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); shut(); } else if (e.key === 'Tab') shut();
    else if (/^(Arrow(Up|Down)|Home|End)$/.test(e.key)) { e.preventDefault(); const l = [...m.querySelectorAll('button:not(:disabled)')], i = l.indexOf(document.activeElement); l[e.key === 'Home' ? 0 : e.key === 'End' ? l.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length].focus({ preventScroll: true }); }
  }
  // ── A ROW'S NAME: with a description it is a button, and its arrow shows or hides that one's. ──
  /** `tag`: html after the name; `warn` and `note`: words that always show, above and under the description. */
  function row({ key, name, tag, hint, warn, note, open }) {
    const id = 'gfpd' + (++n), b = '<b>' + esc(name) + (tag || '') + '</b>';
    return '<div class="gfp-t">' + (hint ? '<button type="button" class="gfp-ar" data-gfp-row="' + esc(key) + '" aria-expanded="' + !!open + '" aria-controls="' + id + '">' + line(DOWN, 17) + b + '</button>' : b) +
      (warn ? '<small class="gls-notyet">' + esc(warn) + '</small>' : '') + (hint ? '<small id="' + id + '"' + (open ? '' : ' hidden') + '>' + esc(hint) + '</small>' : '') + (note ? '<small>' + esc(note) + '</small>' : '') + '</div>';
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-gfp-row]'), t = b && document.getElementById(b.getAttribute('aria-controls')); if (!t) return;
    t.hidden = !t.hidden; b.setAttribute('aria-expanded', String(!t.hidden));
  });
  /** The top of a group: its name, how many rows it has and its one choice (both can be left out). */
  const top = (title, count, sel) => '<div class="gfp-hd"><h2 class="gls-h2">' + esc(title) + '</h2>' + (count ? '<span class="mcx-c">' + count + '</span>' : '') + (sel || '') + '</div>';
  window.gfPerm = { pick, locked, head, more, fit, open, all, menuUp, menuKey, row, top };
})();
