// A LIVE PAGE'S WINDOW (2026-12-25; src/mate-live.mjs): used by the viewer in Mate's chat and by a page's own link, for its owner only. It
// reads the values again now and then, and when the page says a button was pressed it asks Run or Cancel in words from the server, never
// the page's. The page is another origin: it hears values, never a sign-in.
(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  /** `frame`: the page's own frame; `bar`: where the time and Refresh go; `call(body)` → { status, data }. Answers what stops it. */
  window.mateLive = function ({ frame, bar, id, live, call }) {
    const by = Object.fromEntries(live.buttons.map((b) => [b.id, b])), ask = document.createElement('div'); let values = live.values, open = false, last = 0, off = false, busy = false;
    const send = (m) => { if (frame.contentWindow) frame.contentWindow.postMessage({ mateLive: m }, '*'); };
    const el = document.createElement('span'); el.className = 'ml-bar'; el.innerHTML = '<span role="status"></span>' + (values.length ? '<button type="button" class="ml-re">Refresh</button><button type="button" class="ml-re" data-why hidden>Why?</button>' : ''); bar.append(el);
    const said = el.firstChild, re = el.querySelector('.ml-re'), whyB = el.querySelector('[data-why]');
    // (Why one is not refreshed, and what to do: on the words for a mouse, and behind "Why?" for a finger or the keyboard.)
    const words = (t, why = '') => { said.textContent = t; said.title = why; if (whyB) whyB.hidden = !why; };
    const age = () => { const at = Math.min(...values.map((v) => v.at || 0)), bad = values.filter((v) => v.error); words(!values.length ? '' : bad.length ? (bad.length === values.length ? 'Not refreshed' : bad.length + ' not refreshed') : at ? 'Updated ' + new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '', bad.map((v) => v.name + ': ' + v.error).join('\n')); };
    async function refresh(force) {
      if (off || busy || !values.length) return; busy = true; if (re) re.disabled = true; if (force) words('Updating…');
      const r = await call({ refresh: id, ...(force ? { force: true } : {}) }).catch(() => null); busy = false; if (off) return; if (re) re.disabled = false;
      if (r && r.status === 200 && r.data && r.data.live) { values = r.data.live.values; send({ values }); age(); } else { words('Not refreshed', (r && r.data && r.data.error) || 'Check your connection and try again.'); }
    }
    function sure(b) {
      open = true; const from = document.activeElement; ask.className = 'ml-veil mks-veil is-ask';
      ask.innerHTML = '<div class="ml-dlg mks-box" role="alertdialog" aria-modal="true" aria-labelledby="mlT" aria-describedby="mlW"><h2 id="mlT">' + esc(b.gone ? b.name : 'Run “' + b.name + '”?') + '</h2><p id="mlW">' + esc(b.gone || b.what) + '</p>' + (b.detail && !b.gone ? '<pre>' + esc(b.detail) + '</pre>' : '') + '<p class="ml-err" role="alert"></p><div class="mks-end"><button type="button" class="mks-b" data-no>' + (b.gone ? 'OK' : 'Cancel') + '</button>' + (b.gone ? '' : '<button type="button" class="mks-b is-k" data-yes>Run</button>') + '</div></div>';
      document.body.append(ask); const no = ask.querySelector('[data-no]'), yes = ask.querySelector('[data-yes]'); let going = false;
      const close = () => { ask.remove(); last = Date.now(); open = false; document.removeEventListener('keydown', key, true); if (from && from.isConnected) from.focus(); };
      const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!going) close(); } else if (e.key === 'Tab') { const l = [no, yes].filter((x) => x && !x.disabled); e.preventDefault(); if (l.length) l[(l.indexOf(document.activeElement) + 1) % l.length].focus(); } };
      document.addEventListener('keydown', key, true); no.onclick = () => { if (!going) close(); }; no.focus();
      if (yes) yes.onclick = async () => {
        if (going) return; going = true; yes.disabled = no.disabled = true; yes.textContent = 'Running…';
        const r = await call({ run: id, button: b.id }).catch(() => null); going = false; if (off) return close(); no.disabled = false;
        if (r && r.status === 200) { yes.remove(); no.textContent = 'OK'; ask.querySelector('#mlT').textContent = b.name; ask.querySelector('#mlW').textContent = (r.data && r.data.said) || 'Done.'; const p = ask.querySelector('pre'); if (p) p.remove(); no.focus(); refresh(true); } else { yes.disabled = false; yes.textContent = 'Run'; ask.querySelector('.ml-err').textContent = (r && r.data && r.data.error) || 'It could not be run. Check your connection, then look whether it happened before you press again.'; no.focus(); }
      };
    }
    const hear = (e) => {
      if (e.source !== frame.contentWindow || !e.data || !e.data.mateLive) return; const m = e.data.mateLive;
      if (m.ready) { send({ owner: true, values }); age(); refresh(); }
      // (One question at a time, and a page can't put it up again at once after Cancel.)
      if (typeof m.run === 'string' && !open && Date.now() - last > 1000 && Object.prototype.hasOwnProperty.call(by, m.run)) sure(by[m.run]);
    };
    window.addEventListener('message', hear); if (re) { re.onclick = () => refresh(true); whyB.onclick = () => { if (!open && said.title) sure({ name: said.textContent, gone: said.title }); }; }
    // (A page that took its frame somewhere else is told nothing more.)
    let loads = 0; const loaded = () => { if (++loads > 1) { off = true; window.removeEventListener('message', hear); el.remove(); } }; frame.addEventListener('load', loaded);
    const t = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 300000);
    return () => { off = true; clearInterval(t); frame.removeEventListener('load', loaded); window.removeEventListener('message', hear); ask.remove(); el.remove(); };
  };
})();
