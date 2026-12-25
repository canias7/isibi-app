// A MESSAGE THAT WAITS FOR A CLOUD COMPUTER (2026-12-25; src/cloud-line.mjs): under it, a small pill with its number in the line, or
// what else it waits for. It is asked again every few seconds while the page is looked at, and the chat loads once the
// message has gone.
(function () {
  /** `S`: the view's state (coder.js); `call`: its way to the server; `reload(id)`; `cloud(p)`: whether that chat runs in the cloud; `queued()`: what waits. */
  window.makeWaitLine = function ({ S, call, esc, reload, cloud, queued }) {
    const every = () => window.__gfWaitMs || 6000; // (shorter in the tests)
    let got = null, forId = '', silent = '', asking = false, timer = null;
    const here = () => { const p = S.project; return !!p && !S.running && !S.sending && !p.parked && cloud(p) && queued().length > 0; };
    const inner = () => '<i aria-hidden="true"></i><span><b>' + esc(got.title) + '</b><small>' + esc(got.sub).replace(/\. /g, '.<br>') + '</small></span>';
    const shown = () => got && forId === (S.project && S.project.id) && got.waiting;
    /** Asked, and nothing to show: the chat's own grey line stays. */
    const quiet = () => !shown() && silent === S.project.id;
    const plan = (ms) => { clearTimeout(timer); timer = setTimeout(look, ms); };
    async function look() {
      clearTimeout(timer); timer = null;
      if (!here()) { got = null; return; }
      if (asking || document.hidden || !S.root || S.root.hidden) return plan(every());
      const id = S.project.id, turn = Number(S.project.turn) || 0;
      asking = true;
      const r = await call('/projects/' + encodeURIComponent(id) + '/line').catch(() => null);
      let gone = false;
      // (Also when the line could not be asked: the chat itself says whether the message has gone.)
      if (!(r && r.status === 200 && r.data && r.data.waiting === true)) { const q = await call('/projects/' + encodeURIComponent(id) + '/state?since=0').catch(() => null), p = q && q.status === 200 && q.data ? q.data.project : null; gone = !!p && (p.status === 'running' || (Number(p.turn) || 0) > turn); }
      asking = false;
      if (!here() || S.project.id !== id) return plan(200);
      if (gone) { got = null; paint(); return reload(id); }
      // (Not reached: what was said last stays.)
      if (r && r.status === 200 && r.data) { got = r.data; forId = id; }
      silent = shown() ? '' : id; paint();
      plan(every());
    }
    /** Only the pill itself is drawn again: the chat does not move (one at its end stays there), and what is being typed stays. */
    function paint() {
      const el = S.root && S.root.querySelector('.wl'); if (!el) return;
      const on = shown(), html = on ? inner() : '', log = el.closest('.cd-log'), end = log && log.scrollHeight - log.scrollTop - log.clientHeight < 40;
      el.hidden = !on; el.toggleAttribute('data-silent', quiet()); if (el.dataset.was !== html) { el.dataset.was = html; el.innerHTML = html; }
      if (end) log.scrollTop = log.scrollHeight;
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden && here()) look(); });
    return { html() { if (!here()) { got = null; return ''; } if (!timer && !asking) plan(0); return '<div class="wl" role="status" aria-live="polite"' + (quiet() ? ' data-silent' : '') + (shown() ? '>' + inner() : ' hidden>') + '</div>'; } };
  };
})();
