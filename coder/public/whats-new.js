// WHAT'S NEW AFTER AN APP UPDATE (2026-12-29): in the desktop app only, whose bridge gives the page `gofartherDesktop.one.news`
// (desktop/whats-new.js keeps what was seen); a browser, the phone app and an app from before it have none, and nothing shows.
//   - "What's new <version> ›" in the sidebar, just above the account row, in Coder and in Mates, until the person opens it or
//     presses Got it.
//   - The window (the app's own look, mate-skills.css, as New skill): this version's notes, and "See all updates", every version the app carries. It opens by itself once after an
//     update, signed in; later from the app's Help menu, and from Settings, Help.
(function () {
  'use strict';
  const D = document, one = window.gofartherDesktop && window.gofartherDesktop.one, news = one && one.news;
  if (!news || typeof news.get !== 'function') return;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const svg = (d, n) => '<svg width="' + n + '" height="' + n + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const GO = svg('<path d="M9 5l7 7-7 7"/>', 16), STAR = svg('<path d="M12 3.5l2.3 6.2 6.2 2.3-6.2 2.3L12 20.5l-2.3-6.2L3.5 12l6.2-2.3z"/>', 18);
  let S = {}, over = null; // (S: { version, pending: { version, fixed, new, auto } or null })

  function item() {
    const box = D.getElementById('gfNews'); if (!box) return;
    const p = S.pending; box.hidden = !p;
    box.innerHTML = p ? '<button type="button" class="gf-upd" data-news aria-haspopup="dialog">' + STAR + '<span class="gf-upd-t">What’s new</span><span class="gf-upd-v">' + esc(p.version) + '</span>' + GO + '</button>' : '';
  }
  const seen = () => { if (!S.pending) return; S.pending = null; item(); Promise.resolve(news.shown()).catch(() => {}); };

  const part = (t, l) => (Array.isArray(l) && l.length ? '<h3>' + t + '</h3><ul>' + l.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '');
  const list = (v) => part('New', v.new) + part('Fixed', v.fixed);
  /** The window. `a`: { version, versions }, what the app carries. */
  function open(a) {
    if (over) over.close();
    const mine = a.versions.find((v) => v.version === a.version), back = D.activeElement, shown = { [a.version]: true };
    const wrap = D.createElement('div'), box = D.createElement('div');
    wrap.className = 'mks-veil is-new gf-news'; box.className = 'mks-box'; box.tabIndex = -1; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
    wrap.append(box); let all = !mine;
    const draw = (at) => {
      const name = all ? 'All updates' : 'What’s new in Go Farther ' + a.version, top = at ? box.querySelector('.gf-news-in').scrollTop : 0;
      box.setAttribute('aria-label', name);
      box.innerHTML = window.MateSkills.ui.head(name) + '<p>' + (all ? 'Every version of Go Farther, newest first.' : 'Go Farther updated. Here’s what changed.') + '</p>' +
        '<div class="mks-form gf-news-in" tabindex="0" role="group" aria-label="' + esc(name) + '">' + (!all ? list(mine) : a.versions.map((v) => '<div class="gf-news-v"><button type="button" data-ver="' + esc(v.version) + '" aria-expanded="' + !!shown[v.version] + '"><span>' + esc(v.version) + (v.version === a.version ? '<em>this version</em>' : '') + '</span>' + GO + '</button>' + (shown[v.version] ? list(v) : '') + '</div>').join('') || '<p>No update notes yet.</p>') + '</div>' +
        '<div class="mks-end">' + (!all ? '<button type="button" class="mks-b" data-all>See all updates</button>' : mine ? '<button type="button" class="mks-b" data-back>Back to what’s new</button>' : '') + '<button type="button" class="mks-b is-k" data-ok>' + (all ? 'Done' : 'Got it') + '</button></div>';
      if (at) box.querySelector('.gf-news-in').scrollTop = top;
      const f = at ? box.querySelector('[data-ver="' + at + '"]') : box.querySelector('[data-ok]'); if (f) f.focus({ preventScroll: true });
    };
    const close = () => { window.removeEventListener('keydown', key, true); wrap.remove(); over = null; if (back && back.isConnected && back.focus) back.focus({ preventScroll: true }); };
    // (Before the page's own keys: Escape here never stops a job or closes Settings under it.)
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); return close(); }
      if (e.key !== 'Tab') return;
      const f = [...box.querySelectorAll('button, .gf-news-in')], i = f.indexOf(D.activeElement); e.stopImmediatePropagation();
      if (i < 0 || (e.shiftKey ? i === 0 : i === f.length - 1)) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
    };
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap) return close();
      const b = e.target.closest('button'); if (!b) return; if (b.matches('[data-x]')) return close();
      if (b.matches('[data-ok]')) { seen(); close(); } else if (b.matches('[data-all]')) { all = true; draw(); } else if (b.matches('[data-back]')) { all = false; draw(); } else if (b.dataset.ver) { shown[b.dataset.ver] = !shown[b.dataset.ver]; draw(b.dataset.ver); }
    });
    window.addEventListener('keydown', key, true); D.body.append(wrap); over = { close }; draw();
  }
  /** Opened by the person: it is seen. */
  async function show() { const a = await Promise.resolve(news.all()).catch(() => null); if (!a || !Array.isArray(a.versions)) return; seen(); open(a); }

  // BY ITSELF, once after an update: signed in (the page's own side is up), and with nothing else asking on the screen.
  const free = () => { const s = D.getElementById('gfShell'); return !!s && !s.hidden && !D.hidden && !D.querySelector('.cd-sure:not(.cd-in-page), .tm-over, [aria-modal="true"]'); };
  let waits = 0;
  async function byItself() {
    clearTimeout(waits); if (!S.pending || !S.pending.auto) return;
    if (!free()) { waits = setTimeout(byItself, 700); return; }
    S.pending.auto = false;
    const a = await Promise.resolve(news.all()).catch(() => null); if (!a || !Array.isArray(a.versions) || over) return;
    Promise.resolve(news.opened()).catch(() => {}); open(a);
  }
  async function look() { const s = await Promise.resolve(news.get()).catch(() => null); S = s || {}; item(); if (S.asked) show(); else byItself(); }
  const start = () => {
    const box = D.getElementById('gfNews'); if (box) box.addEventListener('click', (e) => { if (e.target.closest('[data-news]')) show(); });
    if (news.onAsk) news.onAsk(look); // (the Help menu's)
    look();
  };
  window.GfNews = { show };
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', start); else start();
})();
