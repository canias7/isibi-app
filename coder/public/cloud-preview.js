// A CLOUD CHAT'S PREVIEW PANE (2026-12-25): the web app Coder started in the chat, live beside it, as a local chat's Browser pane shows
// one on your computer. The app runs on your cloud computer and is shown from an address of its own, on another domain, that opens only
// for you (src/coder-apppreview.mjs). Until that domain is set up on the server, the pane says so.
//
//   gfCloudPreview.use({ call, icon }), button(p), menuItem(p), on(p)      as gfCloudTerm (cloud-term.js), which has the one-pane rule
//   gfCloudPreview.after(p, busy)     the page was drawn; when Coder stops working, the app is loaded again
(function () {
  'use strict';
  let H = null, P = null;
  const V = { id: '', open: false, ports: null, port: 0, path: '/', off: false, asleep: false, err: '', busy: false, phone: false, src: '', timer: 0, n: 0, was: false };
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cloud = (p) => !!(p && p.id && p.where !== 'local' && p.kind !== 'gloopy' && p.agent !== 'gloopy' && !p.archived);
  const at = () => '/projects/' + encodeURIComponent(V.id) + '/preview';
  const SVG = (d) => '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const button = (p) => { if (!cloud(p) || !H) return ''; const on = V.open && V.id === p.id; return '<button type="button" class="cd-hbtn cd-term-btn cv-btn' + (on ? ' is-sel' : '') + '" id="cvBtn" data-cv="toggle" aria-label="Preview" data-tip="Preview" aria-pressed="' + on + '">' + H.icon + '</button>'; };
  const menuItem = (p) => (!cloud(p) || !H ? '' : '<button type="button" role="menuitem" class="cv-item" data-cv="toggle">' + (window.gfIcon ? window.gfIcon('globe', 16) : '') + 'Preview</button>');

  function pane() {
    let el = $('cvPane'); if (el) return el;
    el = document.createElement('div'); el.id = 'cvPane'; el.className = 'cd-tp is-float cv-pane'; el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'Preview');
    el.innerHTML = '<div class="cd-tp-head"><form class="cv-url" id="cvForm"><input id="cvAt" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Address" placeholder="Nothing is running"></form>' +
      '<button type="button" class="cd-tp-ib" data-cv="reload" aria-label="Reload" data-tip="Reload">↻</button><button type="button" class="cd-tp-ib cv-size" data-cv="phone" aria-label="Phone size" data-tip="Phone size" aria-pressed="false">' + SVG('<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>') + '</button>' +
      '<button type="button" class="cd-tp-ib" data-cv="tab" aria-label="Open in a new tab" data-tip="Open in a new tab">' + SVG('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>') + '</button><button type="button" class="cd-tp-ib" data-cv="shut" aria-label="Close the preview" data-tip="Close">×</button></div>' +
      '<div class="cv-ports" id="cvPorts" role="tablist" aria-label="Ports" hidden></div><div class="cv-body" id="cvBody"></div>';
    document.body.append(el);
    $('cvForm').addEventListener('submit', (e) => {
      e.preventDefault(); const m = /^(?:https?:\/\/)?(?:localhost|127\.0\.0\.1|0\.0\.0\.0)?(?::?(\d+))?(\/\S*)?$/i.exec($('cvAt').value.trim());
      // (An address it can't show is said, and stays said until another is asked for. It did nothing at all. 2026-12-25)
      const bad = (t) => { V.err = t; V.typed = true; paint(); };
      if (!m || (!m[1] && !V.port)) return bad('Type where your app runs, like localhost:3000.');
      if (m[1] && !(Number(m[1]) > 0 && Number(m[1]) < 65536)) return bad('A port is a number from 1 to 65535.');
      if (m[1]) V.port = Number(m[1]); V.path = m[2] || '/'; $('cvAt').blur(); load();
    });
    return el;
  }
  const place = () => { const a = $('gfApp'); if (a) a.classList.toggle('has-cv', V.open); };
  function paint() {
    const el = $('cvPane'); if (!el) return;
    const i = $('cvAt'); if (document.activeElement !== i) i.value = V.port ? 'localhost:' + V.port + (V.path === '/' ? '' : V.path) : '';
    i.disabled = V.off; for (const k of ['reload', 'phone', 'tab']) el.querySelector('[data-cv="' + k + '"]').disabled = !V.port || V.off;
    const ph = el.querySelector('.cv-size'); ph.setAttribute('aria-pressed', String(V.phone)); ph.classList.toggle('on', V.phone);
    const l = V.ports || [], bar = $('cvPorts'); bar.hidden = l.length < 2 || V.off;
    bar.innerHTML = l.map((p) => '<button type="button" role="tab" data-cv="port" data-port="' + p + '" aria-selected="' + (p === V.port) + '">localhost:' + p + '</button>').join('');
    const b = $('cvBody'); b.classList.toggle('is-phone', V.phone);
    const say = V.off ? ['Preview isn’t set up yet', 'It needs a web address of its own on the server. Coder can still start your app and check it for you.'] : V.err ? ['The preview couldn’t open', V.err, 'again'] : V.asleep ? ['Your cloud computer is asleep', 'Send this chat a message to wake it.'] : V.ports === null || V.busy ? [''] : !V.port ? ['Nothing is running', 'When Coder starts a web app in this chat, it shows here. Ask it to run your app.'] : null;
    const html = say ? '<div class="cv-say" role="status">' + (say[0] ? '<b>' + esc(say[0]) + '</b><p>' + esc(say[1]) + '</p>' + (say[2] ? '<button type="button" data-cv="again">Try again</button>' : '') : '<span class="cd-spin" aria-hidden="true"></span> Loading…') + '</div>' : '';
    let f = b.querySelector('iframe');
    if (!html && V.src) {
      if (!f || f.dataset.n !== String(V.n)) { b.innerHTML = ''; f = document.createElement('iframe'); f.dataset.n = V.n; f.title = 'Your app on localhost:' + V.port; f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads'); f.referrerPolicy = 'no-referrer'; f.src = V.src; b.append(f); }
    } else if (b._html !== html || f) b.innerHTML = html;
    b._html = f && !html ? '' : html;
  }
  /** The app's address, good for one opening. */
  const address = async () => { const r = await H.call(at(), { method: 'POST', body: JSON.stringify({ port: V.port, path: V.path }) }).catch(() => null); return r && r.status === 200 && r.data && /^https:\/\//.test(r.data.url || '') ? { url: r.data.url } : { error: (r && r.data && r.data.error) || 'Check your connection.' }; };
  async function load() {
    const id = V.id, port = V.port; V.err = ''; V.typed = false; V.busy = !V.src; paint();
    const a = await address(); if (!V.open || V.id !== id || V.port !== port) return;
    V.busy = false; if (a.url) { V.src = a.url; V.n++; } else V.err = a.error; paint();
  }
  /** What runs there, asked now and then while the pane shows. */
  async function look() {
    clearTimeout(V.timer); if (!V.open || document.hidden) return;
    const id = V.id, r = await H.call(at()).catch(() => null); if (!V.open || V.id !== id) return;
    clearTimeout(V.timer);
    if (r && r.status === 200 && r.data && r.data.ok) {
      const had = V.port; V.off = r.data.off === true; V.asleep = r.data.asleep === true && !V.src; V.err = V.src || V.typed ? V.err : ''; if (!r.data.asleep || !V.ports) V.ports = r.data.ports || [];
      if (V.off) return paint();
      if (!V.port && V.ports.length) V.port = V.ports[0];
      // (The app that was shown stopped: said, once it is really gone.)
      if (V.src && !r.data.asleep && !V.ports.includes(V.port)) { if (V.gone) { V.src = ''; V.port = V.ports[0] || 0; V.path = '/'; V.gone = false; if (V.port) load(); } else V.gone = true; } else V.gone = false;
      if (V.port && V.port !== had && !V.src) load(); else paint();
    } else if (!V.src) { V.ports = V.ports || []; V.err = (r && r.data && r.data.error) || 'Check your connection.'; paint(); }
    V.timer = setTimeout(look, V.src ? 10000 : 4000);
  }
  function open_() { window.gfCloudPane.only('preview'); if (V.id !== P.id) Object.assign(V, { id: P.id, ports: null, port: 0, path: '/', src: '', err: '', typed: false, asleep: false, off: false, gone: false }); V.open = true; pane().hidden = false; place(); paint(); told(); look(); }
  function shut() { if (!V.open) return; V.open = false; clearTimeout(V.timer); const el = $('cvPane'); if (el) { el.hidden = true; $('cvBody').innerHTML = ''; $('cvBody')._html = ''; } V.src = ''; place(); told(); if (V.port) V.port = 0; }
  const told = () => window.dispatchEvent(new CustomEvent('gf:cloud-preview'));
  window.gfCloudPane.add('preview', shut);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && V.open) look(); });
  async function newTab() {
    const app = window.Capacitor || window.gofartherDesktop, w = app ? null : window.open('', '_blank'); if (w) w.opener = null;
    const a = await address(); if (!a.url) { if (w) w.close(); V.err = a.error; return paint(); }
    if (w) w.location.replace(a.url); else window.open(a.url, '_blank', 'noopener');
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-cv]'); if (!b || !H || !P) return; const a = b.dataset.cv;
    if (a === 'toggle') { if (V.open && V.id === P.id) shut(); else open_(); } else if (a === 'shut') shut(); else if (a === 'reload') load(); else if (a === 'tab') newTab();
    else if (a === 'again') { V.err = ''; V.typed = false; if (V.port) load(); else { V.ports = null; paint(); look(); } } else if (a === 'phone') { V.phone = !V.phone; paint(); }
    else if (a === 'port') { V.port = Number(b.dataset.port); V.path = '/'; V.src = ''; load(); }
  });
  window.gfCloudPreview = {
    use(h) { H = h; }, button, menuItem, on: (p) => V.open && !!p && V.id === p.id,
    after(p, busy) {
      P = cloud(p) ? p : null; if (V.open && (!P || P.id !== V.id)) shut(); const a = $('gfApp'); if (V.open && a && !a.classList.contains('has-cv')) place();
      if (V.was && !busy && V.open) { if (V.src) load(); look(); } V.was = !!busy;
    },
  };
})();
