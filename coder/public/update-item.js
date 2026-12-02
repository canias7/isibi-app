// THE DESKTOP APP'S UPDATE ITEM (owner-approved mockups, 2026-12-03): in the sidebar, just above the account row.
// The desktop app gives the page window.gofartherDesktop.update ({status, install, onStatus}); a normal browser has
// none, and then nothing shows. States: available ("Download update" and the version), downloading (the percent and a
// bar), ready ("Restart to update"). A click calls install(); on an unsigned Mac (manual) the app opens the release page.
(function () {
  'use strict';
  const ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  /** The item's HTML for one status, or '' when there is nothing to show. */
  function render(st) {
    if (!st || !st.state || st.state === 'none') return '';
    if (st.state === 'available') return '<button type="button" class="gf-upd" data-upd>' + ICON + '<span class="gf-upd-t">Download update</span>' + (st.version ? '<span class="gf-upd-v">' + esc(st.version) + '</span>' : '') + '</button>';
    if (st.state === 'downloading') {
      const p = Math.max(0, Math.min(100, Math.round(Number(st.percent) || 0)));
      return '<div class="gf-upd busy" role="status">' + ICON + '<span class="gf-upd-t">Downloading update… ' + p + '%<div class="gf-upd-bar"><i style="width:' + p + '%"></i></div></span></div>';
    }
    if (st.state === 'ready') return '<button type="button" class="gf-upd ready" data-upd>' + ICON + '<span class="gf-upd-t">Restart to update</span></button>';
    return '';
  }
  /** Draws into box from the bridge, and again on every change. Returns false when there is no bridge. */
  function mount(box, bridge) {
    if (!box) return false;
    if (!bridge || typeof bridge.status !== 'function') { box.hidden = true; box.innerHTML = ''; return false; }
    const show = (st) => { const h = render(st); box.innerHTML = h; box.hidden = !h; };
    box.addEventListener('click', (e) => {
      const b = e.target && e.target.closest ? e.target.closest('[data-upd]') : null;
      if (b && typeof bridge.install === 'function') bridge.install();
    });
    Promise.resolve().then(() => bridge.status()).then(show, () => show(null));
    if (typeof bridge.onStatus === 'function') bridge.onStatus(show);
    return true;
  }
  window.GfUpdate = { render, mount };
  const go = () => mount(document.getElementById('gfUpd'), window.gofartherDesktop && window.gofartherDesktop.update);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
