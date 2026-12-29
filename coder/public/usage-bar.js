// THE MONTH'S USE AT THE TOP RIGHT, ON A COMPUTER (2026-12-29): a thin bar and "38%" in a chat's bar, just left of its buttons, for Coder and for
// Mate, and in the same corner of the start page, Pages, Schedule, Plugins, Memory, Vault and Storage. Pressed, a small panel says more, with a
// way to Settings > Usage. Not on a phone (it has its own short bar, account.js), in Settings, in split view's second pane or in a voice call.
//   gfUse.html(kind)   the place it goes, for the page that draws it: 'head' (a chat's bar), 'corner' (a page with no bar), 'page' (a page's bar)
//   gfUse.paint()      every place on the page made as it is now (only what changed is touched)
// The numbers and the meter are account.js's; how it gives way in a narrow bar is usage-bar.css's alone, so nothing is measured while a chat runs.
(function () {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const D = document, A = () => window.gfAccount;
  const shut = () => !!(window.gfPhoneUI && window.gfPhoneUI.on()) || /GoFartherApp\//.test(navigator.userAgent) || D.documentElement.classList.contains('gf-pane');
  const now = () => (shut() || !A() || !A().now ? null : A().now());
  let pop = null, from = null;

  function inside() {
    const u = now(); if (!u) return '';
    const n = Math.max(0, Math.min(100, Number(u.used) || 0));
    return '<button type="button" class="ut-b' + (n >= 100 ? ' is-full' : '') + '" data-ut aria-haspopup="dialog" aria-expanded="' + !!pop + '" aria-label="Usage: ' + u.used + '% of this month’s amount is used"><span class="ut-bar" aria-hidden="true"><i style="width:' + n + '%"></i></span><span class="ut-n" aria-hidden="true">' + u.used + '%</span></button>';
  }
  const ID = { head: ' id="cdUse"', corner: ' id="cdUseTop"', page: '' };
  const html = (kind) => '<span class="ut is-' + kind + '"' + ID[kind] + '>' + inside() + '</span>';
  const panel = () => A().meter() + '<button type="button" class="ut-go">See usage</button>';

  function paint() {
    const h = inside();
    for (const x of D.querySelectorAll('.ut')) {
      const b = x.firstElementChild; if (!h) { if (b) b.remove(); continue; }
      const t = D.createElement('template'); t.innerHTML = h; const w = t.content.firstChild;
      if (!b) x.append(w);
      else if (b.outerHTML !== w.outerHTML) { // (the same button stays, with its focus)
        for (const a of w.attributes) if (b.getAttribute(a.name) !== a.value) b.setAttribute(a.name, a.value);
        if (b.innerHTML !== w.innerHTML) b.innerHTML = w.innerHTML;
      }
    }
    if (!pop) return; if (!h) return close();
    const p = panel(); if (pop._h !== p) { const f = pop.contains(D.activeElement) && D.activeElement !== pop; pop._h = p; pop.innerHTML = p; if (f) pop.querySelector('.ut-go').focus({ preventScroll: true }); }
    place();
  }
  /** Under its button, and inside the window. A button that is gone takes its panel with it. */
  function place() {
    if (!from || !from.isConnected || !from.getClientRects().length) return close();
    const r = from.getBoundingClientRect(), w = pop.offsetWidth; pop.style.top = r.bottom + 10 + 'px'; pop.style.left = Math.max(12, Math.min(window.innerWidth - w - 12, r.left + r.width / 2 - w / 2)) + 'px';
  }
  function close(back) {
    if (!pop) return; const p = pop, had = p.contains(D.activeElement); pop = null; p.remove();
    D.removeEventListener('mousedown', off, true); D.removeEventListener('keydown', key, true); D.removeEventListener('focusin', off, true);
    paint(); if ((back || had) && from && from.isConnected) from.focus({ preventScroll: true }); from = null;
  }
  const off = (e) => { if (!pop || pop.contains(e.target) || (from && from.contains(e.target))) return; close(); };
  const key = (e) => { if (e.key !== 'Escape') return; e.preventDefault(); e.stopPropagation(); close(true); };
  function open(b) {
    from = b; pop = D.createElement('div'); pop.className = 'ut-pop'; pop.id = 'utPop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Usage'); pop.tabIndex = -1;
    pop._h = panel(); pop.innerHTML = pop._h; D.body.append(pop); paint(); if (!pop) return;
    D.addEventListener('mousedown', off, true); D.addEventListener('keydown', key, true); D.addEventListener('focusin', off, true); pop.focus({ preventScroll: true });
  }
  D.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-ut]'); if (b) { if (pop) close(true); else open(b); return; }
    if (pop && e.target.closest && e.target.closest('.ut-pop .ut-go')) { from = null; close(); if (window.CoderPage) window.CoderPage.open('plan'); }
  });
  // (A page opened or left under it, or the window made narrower: the panel stays under its button, or goes.)
  window.addEventListener('popstate', () => close()); window.addEventListener('gf:plan', paint); window.addEventListener('gf-profile', paint); window.addEventListener('resize', paint);
  window.gfUse = { html, paint, close };
  paint();
})();
