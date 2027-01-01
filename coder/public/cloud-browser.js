// A CLOUD CHAT'S BROWSER PANE (2027-01-01): Coder's own browser on the cloud computer, live beside the chat, as a Mate's computer is beside
// its chat: watched while Coder works, taken over and handed back. One browser serves all of the account's cloud chats with Coder.
//
//   gfCloudBrowser.use({ call, icon, card, answer }), button(p), menuItem(p), on(p)      as gfCloudTerm (cloud-term.js), which has the one-pane rule
//   gfCloudBrowser.after(p, busy)     the page was drawn; `busy`: Coder works in this chat
//   gfCloudBrowser.step(card)         "Open the browser" on the card "Do this step for me?": the pane, with control, on the card's page
//   `card()`: the card that waits in the chat on screen, or null; `answer(card)`: the step is done (coder.js)
//
// A look never wakes a sleeping computer nor starts the browser; Take control does both. Control nobody has looked at for 15 minutes is over
// (server.mjs, CODER_HOLD_MS), and closing the pane hands it back.
(function () {
  'use strict';
  const EVERY = 800, IDLE = 4000, WATCH = 2 * 60_000, HOLD = 15 * 60_000, WAIT = 6000, FILE_MAX = 5 * 1024 * 1024;
  const TOUCH = !!(window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches);
  let H = null, P = null, busy = false;
  const V = { id: '', open: false };
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cloud = (p) => !!(p && p.id && p.where !== 'local' && p.kind !== 'gloopy' && p.agent !== 'gloopy' && !p.archived);
  const at = (q) => '/projects/' + encodeURIComponent(V.id) + '/browser' + (q ? '?' + q : '');
  const SVG = (d) => '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const phone = () => !!(window.matchMedia && window.matchMedia('(max-width: 640px)').matches);
  const host = (u) => { try { return /^https?:/.test(u) ? new URL(u).host.replace(/^www\./, '') : ''; } catch (e) { return ''; } };
  const button = (p) => { if (!cloud(p) || !H) return ''; const on = V.open && V.id === p.id; return '<button type="button" class="cd-hbtn cd-term-btn cw-btn' + (on ? ' is-sel' : '') + '" id="cwBtn" data-cw="toggle" aria-label="Browser" data-tip="Coder’s browser" aria-pressed="' + on + '">' + H.icon + '</button>'; };
  const menuItem = (p) => (!cloud(p) || !H ? '' : '<button type="button" role="menuitem" class="cw-item" data-cw="toggle">' + (window.gfIcon ? window.gfIcon('win', 16) : '') + 'Browser</button>');
  const waiting = () => { const c = H && H.card ? H.card() : null; return c && P && V.id === P.id ? c : null; };

  function pane() {
    let el = $('cwPane'); if (el) return el;
    el = document.createElement('div'); el.id = 'cwPane'; el.className = 'cd-tp is-float cw-pane'; el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'Coder’s browser');
    el.innerHTML = '<div class="cd-tp-head"><span class="cw-who"><b>Coder’s browser</b><span class="cw-st" id="cwSt" role="status"></span></span><span class="cd-tp-sp"></span>' +
      '<button type="button" class="cw-pill" data-cw="fresh" id="cwFresh" hidden>Refresh</button>' +
      '<button type="button" class="cd-tp-ib cw-size" data-cw="full" id="cwFull" aria-label="Full screen" data-tip="Full screen" aria-pressed="false">' + SVG('<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>') + '</button>' +
      '<button type="button" class="cd-tp-ib" data-cw="shut" aria-label="Close the browser" data-tip="Close">' + SVG('<path d="M6 6l12 12M18 6L6 18"/>') + '</button></div>' +
      '<div class="cw-tabs" id="cwTabs" role="tablist" aria-label="Tabs" hidden></div>' +
      '<form class="cw-bar" id="cwBar"><button type="button" class="cd-tp-ib" data-cw="back" aria-label="Back" data-tip="Back">' + SVG('<path d="M15 5l-7 7 7 7"/>') + '</button><button type="button" class="cd-tp-ib" data-cw="forward" aria-label="Forward" data-tip="Forward">' + SVG('<path d="M9 5l7 7-7 7"/>') + '</button>' +
      '<button type="button" class="cd-tp-ib" data-cw="reload" aria-label="Reload" data-tip="Reload">' + SVG('<path d="M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6"/>') + '</button><input id="cwAt" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Address"></form>' +
      '<div class="cw-body"><div class="cw-pic" id="cwPic"><p class="cw-say" id="cwSay" role="status"></p><img id="cwImg" alt="The page in Coder’s browser" draggable="false" hidden></div><div id="cwAsk"></div>' +
      '<div class="cw-touch" id="cwTouch" hidden><input id="cwType" type="text" placeholder="Type into the page" aria-label="Type into the page" autocomplete="off" autocapitalize="off" spellcheck="false"><button type="button" data-cw="type">Type</button><button type="button" data-cw-key="Enter">Enter</button><button type="button" data-cw-key="Tab">Tab</button><button type="button" data-cw-key="Backspace" aria-label="Backspace">⌫</button><button type="button" data-cw-by="-600" aria-label="Scroll up">↑</button><button type="button" data-cw-by="600" aria-label="Scroll down">↓</button></div>' +
      '<p class="cw-msg" id="cwTask" hidden></p><button type="button" class="cw-main" id="cwMain"></button><p class="cw-msg" id="cwMsg" role="status"></p></div>';
    document.body.append(el); wire(el);
    return el;
  }

  // ── WHAT IT SHOWS ──
  const shown = () => (V.shot && !V.asleep && !V.off && !V.none && !V.error);
  const tag = () => (V.paused ? ['', 'Paused'] : V.control ? ['is-you', 'You have control'] : V.asleep ? ['', 'Asleep'] : V.none || V.off || V.error ? ['', 'Off'] : V.shot ? ['is-live', 'Live'] : ['', 'Opening…']);
  const empty = () => (V.none ? 'This cloud computer has no browser.' : V.asleep ? 'Your cloud computer is asleep. It wakes when Coder works, or when you take control.' : V.error ? 'The browser could not be shown: ' + V.error
    : V.off ? 'The browser is closed. It opens when Coder uses it, or when you take control.' : 'Opening…');
  const set = (el, k, v) => { if (el[k] !== v) el[k] = v; };
  function paint() {
    const el = $('cwPane'); if (!el || !V.open) return;
    const [cls, word] = tag(), st = $('cwSt'), pic = $('cwPic'), img = $('cwImg'), mine = V.control && !V.none, c = waiting();
    set(st, 'className', 'cw-st ' + cls); set(st, 'textContent', word); set($('cwFresh'), 'hidden', !V.paused);
    const full = $('cwFull'), ft = V.full ? 'Leave full screen' : 'Full screen'; el.classList.toggle('is-full', !!V.full); if (full.getAttribute('aria-label') !== ft) { full.setAttribute('aria-label', ft); full.dataset.tip = ft; full.setAttribute('aria-pressed', String(!!V.full)); }
    // (The picture only changes its source, so nothing flickers; what has the focus keeps it.)
    const on = shown(); set(img, 'hidden', !on); set($('cwSay'), 'hidden', on); if (on) { if (img.getAttribute('src') !== V.shot) img.setAttribute('src', V.shot); } else set($('cwSay'), 'textContent', empty());
    pic.classList.toggle('is-you', mine); if (mine) { pic.tabIndex = 0; pic.setAttribute('role', 'application'); pic.setAttribute('aria-label', 'The page: click to use it, type to type into it'); } else { pic.removeAttribute('tabindex'); pic.removeAttribute('role'); pic.removeAttribute('aria-label'); }
    // (A page a tab opened by itself shows once it is in front there; its ✕ closes it. A tab's own page stays.)
    const all = (V.pages || []).filter((x) => x.on || mine), many = all.length > 1 && on, one = (x) => x.on && x.lane === V.lane, n = (l) => all.filter((x) => x.lane === l).length;
    const tabs = many ? all.map((x) => '<span class="cw-tab' + (one(x) ? ' on' : '') + '"><button type="button" role="tab" aria-selected="' + one(x) + '" data-cw-tab="' + x.lane + '" data-id="' + x.id + '" title="' + esc(x.url || '') + '">' + esc((x.title || host(x.url) || 'New tab').slice(0, 60)) + '</button>' + (mine && n(x.lane) > 1 ? '<button type="button" class="cw-tab-x" data-cw-end="' + x.lane + '" data-id="' + x.id + '" aria-label="Close this tab">×</button>' : '') + '</span>').join('') : '';
    const bar = $('cwTabs'); set(bar, 'hidden', !many); if (bar._h !== tabs) { bar.innerHTML = tabs; bar._h = tabs; }
    const box = $('cwAt'); set($('cwBar'), 'hidden', !on && !mine); for (const k of ['back', 'forward', 'reload']) set(el.querySelector('[data-cw="' + k + '"]'), 'hidden', !mine);
    const addr = mine ? (/^https?:/.test(V.url || '') ? V.url.replace(/^https:\/\//, '') : '') : host(V.url); // (Typed without it, an address is https too.)
    box.readOnly = !mine; set(box, 'placeholder', mine ? 'Type an address' : ''); if (document.activeElement !== box || !mine) { set(box, 'value', addr || ''); box.title = V.url || ''; }
    const ask = mine && V.chooser ? '<div class="cw-ask"><span>The page asks for a file.</span><button type="button" class="cw-pick" data-cw="pick">Choose a file</button><input type="file" id="cwFile" hidden></div>' : ''; if ($('cwAsk')._h !== ask) { $('cwAsk').innerHTML = ask; $('cwAsk')._h = ask; }
    set($('cwTouch'), 'hidden', !(mine && TOUCH));
    const task = c && mine ? c.task || '' : ''; set($('cwTask'), 'hidden', !task); set($('cwTask'), 'textContent', task);
    const b = $('cwMain'); set(b, 'hidden', !!V.none); b.dataset.cw = mine ? 'give' : 'take'; set(b, 'textContent', mine ? (c ? 'Done, hand it back' : 'Hand it back') : 'Take control'); set(b, 'disabled', !!V.going);
    set($('cwMsg'), 'textContent', V.msg || ''); set($('cwMsg'), 'hidden', !V.msg);
  }
  const place = () => {
    const a = $('gfApp'), el = $('cwPane'), v = window.visualViewport; if (a) a.classList.toggle('has-cw', V.open);
    // (A phone's keyboard covers the page's bottom: the pane ends above it, as the Terminal's does.)
    if (el) el.style.setProperty('--cw-kb', v && phone() ? Math.max(0, Math.round(innerHeight - v.height - v.offsetTop)) + 'px' : '0px');
  };
  if (window.visualViewport) for (const k of ['resize', 'scroll']) visualViewport.addEventListener(k, () => { if (V.open) place(); });
  const told = () => window.dispatchEvent(new CustomEvent('gf:cloud-browser'));

  // ── ITS PICTURES ── a look, then a stream of them for as long as it is watched; where no stream comes, looks that wait for a change.
  function take(d) {
    if (!d || typeof d !== 'object') return;
    if (typeof d.control === 'boolean') V.control = d.control;
    V.working = d.working === true; V.none = d.none === true; V.asleep = d.asleep === true; V.error = typeof d.error === 'string' && !d.shot && !d.url ? d.error : '';
    V.off = d.closed === true || (d.off === true && !(d.pages || []).length);
    if (V.none || V.asleep || V.off) { V.hash = V.shot = V.url = ''; V.pages = []; V.chooser = null; return; }
    if (Array.isArray(d.pages)) V.pages = d.pages;
    // (The tab on screen has closed, or Coder went to work in another while you only watch: that one is shown.)
    const has = (l) => (V.pages || []).some((x) => x.lane === l), to = Number.isInteger(d.used) && !V.control && !V.picked ? d.used : V.lane;
    if (has(to) && to !== V.lane) return go(to); if (d.off === true) return go(has(0) ? 0 : V.pages[0].lane);
    if ((d.lane || 0) !== V.lane) return;
    if (typeof d.url === 'string') V.url = d.url; V.chooser = d.chooser || null;
    if (typeof d.shot === 'string' && d.shot) V.shot = 'data:image/jpeg;base64,' + d.shot; if (typeof d.hash === 'string' && d.hash) V.hash = d.hash;
    if (d.said) V.msg = d.said;
  }
  function go(lane) { V.lane = lane; V.hash = ''; if (V.ctrl) V.ctrl.abort(); }
  const due = () => busy || V.working || Date.now() - V.touched <= (V.control ? HOLD : WATCH);
  const wants = (run) => V.open && V.run === run && !document.hidden && !V.quiet && due();
  const sleep = (ms, run) => new Promise((ok) => { V.wake = ok; setTimeout(ok, ms); }).then(() => V.run === run);
  async function watch() {
    const run = (V.run = (V.run || 0) + 1); if (V.ctrl) V.ctrl.abort(); if (V.wake) V.wake();
    while (V.open && V.run === run) {
      if (document.hidden || V.quiet) return; // (shown again, or answered: it starts anew)
      if (!due()) { V.paused = true; return paint(); }
      V.paused = false;
      const live = !!V.hash && shown(), lane = V.lane, ctrl = (V.ctrl = new AbortController()), q = [V.hash && 'since=' + encodeURIComponent(V.hash), lane && 'lane=' + lane].filter(Boolean);
      let next = EVERY;
      if (live && !V.noStream && (await stream(run, ctrl, [...q, 'stream=1'].join('&')))) next = 30;
      else if (V.run === run && !ctrl.signal.aborted) {
        const r = await H.call(at([...q, live && !lane && 'wait=' + WAIT].filter(Boolean).join('&')), { signal: ctrl.signal }).catch(() => null);
        if (V.run !== run) return;
        if (!ctrl.signal.aborted) { if (r && r.status === 200) { take(r.data); if (live && !lane) next = 30; } else V.error = (r && r.data && r.data.error) || 'Check your connection.'; paint(); }
        if (!shown()) next = busy || V.working ? 1500 : IDLE;
      }
      if (V.lane !== lane || ctrl.signal.aborted) next = 0;
      if (next && !(await sleep(next, run))) return;
    }
  }
  /** The stream: each event is a look's answer. True when it was read (also when it was stopped); false when it can't be had. */
  async function stream(run, ctrl, q) {
    const r = await H.call(at(q), { signal: ctrl.signal, stream: true, look: true }).catch(() => null);
    if (ctrl.signal.aborted || V.run !== run) return true; if (!r || r.status !== 200) return false;
    if (!r.stream) { if (r.data && !r.data.asleep && !r.data.closed) V.noStream = true; take(r.data); paint(); return true; }
    if (!r.stream.body || !r.stream.body.getReader) { V.noStream = true; return false; }
    const rd = r.stream.body.getReader(), dec = new TextDecoder(); let buf = '', got = 0;
    try {
      for (;;) {
        const x = await rd.read(); if (x.done) break; buf += dec.decode(x.value, { stream: true });
        for (let i = buf.indexOf('\n\n'); i >= 0; i = buf.indexOf('\n\n')) {
          const line = buf.slice(0, i).split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join(''); buf = buf.slice(i + 2);
          let d = null; try { d = line ? JSON.parse(line) : null; } catch (e) { d = null; }
          if (V.run !== run || ctrl.signal.aborted) return true;
          if (d) { got++; take(d); paint(); if (!wants(run)) { ctrl.abort(); return true; } }
        }
        if (buf.length > 4e6) buf = '';
      }
    } catch (e) { /* cut off, or stopped */ }
    if (!got && !ctrl.signal.aborted) V.noStream = true;
    return true;
  }

  // ── TAKING OVER, AND HANDING BACK ── (pictures asked for before the answer may still say who had it: none are taken meanwhile)
  const hush = (on) => { V.quiet = on; if (on) { V.run = (V.run || 0) + 1; if (V.ctrl) V.ctrl.abort(); if (V.wake) V.wake(); } };
  const send = (body) => H.call(at(), { method: 'POST', body: JSON.stringify(body) }).catch(() => null);
  async function control(card) {
    if (!V.open || V.going) return; const id = V.id, c = card || waiting();
    V.going = true; V.touched = Date.now(); V.paused = false; V.msg = V.asleep ? 'Waking your cloud computer…' : 'Taking over…'; if (c && Number(c.tab) > 0) { V.lane = Number(c.tab) - 1; V.hash = ''; } V.picked = true; paint(); hush(true);
    const r = await send({ take: true, ...(V.lane ? { lane: V.lane } : {}), ...(c && c.url ? { url: c.url } : {}) });
    V.going = false; if (!V.open || V.id !== id) return;
    hush(false); const bad = !r || r.status !== 200 ? (r && r.data && r.data.error) || 'Coder’s browser could not be taken over. Try again.' : (r.data && r.data.error) || '';
    V.msg = ''; if (r && r.status === 200) take(r.data); if (bad) { V.msg = bad; V.error = ''; } paint(); if (V.control && !TOUCH) $('cwPic').focus({ preventScroll: true }); watch();
  }
  async function give() {
    if (!V.open || V.going) return; const id = V.id, c = waiting(); flush(); await (V.queue || Promise.resolve()); if (!V.open || V.id !== id) return;
    V.going = true; V.msg = ''; paint(); hush(true);
    const r = await send({ take: false }); let bad = r && r.status === 200 ? '' : (r && r.data && r.data.error) || 'The browser could not be handed back. Try again.';
    if (!bad && c) bad = (await H.answer(c)) || '';
    V.going = false; if (!V.open || V.id !== id) return;
    hush(false); if (r && r.status === 200) V.control = false; V.picked = false; V.msg = bad; V.touched = Date.now();
    if (!bad && phone()) return shut(); paint(); watch();
  }
  // ── YOUR CLICKS AND TYPING ── in order; the picture after each comes with its answer.
  function input(x) {
    if (!V.control) return; const id = V.id, lane = V.lane; V.touched = Date.now();
    V.queue = (V.queue || Promise.resolve()).then(async () => {
      if (!V.open || V.id !== id || !V.control) return;
      const r = await send({ input: { ...x, ...(lane ? { lane } : {}) } }); if (!V.open || V.id !== id) return;
      if (r && r.status === 200 && !(r.data && r.data.error)) { V.msg = ''; if (V.control) take(r.data); } else { V.msg = (r && r.data && r.data.error) || 'That did not reach Coder’s browser.'; if (r && r.status === 409) V.control = false; }
      paint();
    });
  }
  const parts = (t) => { const out = ['']; for (const c of t) { if (out[out.length - 1].length + c.length > 1000) out.push(''); out[out.length - 1] += c; } return out; };
  let typed = '', typing = 0;
  function flush() { clearTimeout(typing); typing = 0; const t = typed; typed = ''; if (t) for (const text of parts(t)) input({ kind: 'type', text }); }
  const KEYS = ['Enter', 'Tab', 'Backspace', 'Delete', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End'];
  function key(e) {
    if (!V.control || e.isComposing) return; const mod = e.ctrlKey || e.metaKey;
    if (mod && /^v$/i.test(e.key)) return; // (what you paste is typed: below)
    if (mod && /^[a-z]$/i.test(e.key)) { e.preventDefault(); e.stopPropagation(); flush(); return input({ kind: 'key', key: 'Control+' + (e.shiftKey ? 'Shift+' + e.key.toUpperCase() : e.key.toLowerCase()) }); }
    if (KEYS.includes(e.key) && !mod) { e.preventDefault(); e.stopPropagation(); flush(); return input({ kind: 'key', key: (e.shiftKey && e.key === 'Tab' ? 'Shift+' : '') + e.key }); }
    if (e.key.length === 1 && !mod && !e.altKey) { e.preventDefault(); e.stopPropagation(); typed += e.key; clearTimeout(typing); typing = setTimeout(flush, 250); }
  }
  function file(f) {
    if (!f) return; if (f.size > FILE_MAX) { V.msg = 'That file is over 5 MB.'; return paint(); }
    const rd = new FileReader(), end = (/\.[^.\s]{1,15}$/.exec(f.name) || [''])[0]; rd.onload = () => input({ kind: 'file', name: f.name.length > 120 ? f.name.slice(0, 120 - end.length) + end : f.name, data: String(rd.result || '').replace(/^data:[^,]*,/, '') }); rd.readAsDataURL(f);
  }
  function wire(el) {
    const pic = $('cwPic'), img = $('cwImg'); let down = null, wheel = 0, rolling = 0;
    const spot = (e) => { const r = img.getBoundingClientRect(), k = (v, a, n, all) => Math.max(0, Math.min(all - 1, Math.floor(((v - a) / n) * all))); return { x: k(e.clientX, r.left, r.width, img.naturalWidth), y: k(e.clientY, r.top, r.height, img.naturalHeight) }; };
    img.addEventListener('pointerdown', (e) => { if (e.button || !V.control || !img.naturalWidth) return; e.preventDefault(); if (!TOUCH) pic.focus({ preventScroll: true }); flush(); down = { ...spot(e), at: [e.clientX, e.clientY] }; try { img.setPointerCapture(e.pointerId); } catch (er) { /* gone already */ } });
    img.addEventListener('pointerup', (e) => { const d = down; down = null; if (!d || !V.control) return; const b = spot(e), far = Math.abs(e.clientX - d.at[0]) + Math.abs(e.clientY - d.at[1]) > 6; input(far ? { kind: 'drag', x: d.x, y: d.y, x2: b.x, y2: b.y } : { kind: 'click', x: d.x, y: d.y }); });
    img.addEventListener('pointercancel', () => { down = null; });
    pic.addEventListener('wheel', (e) => { if (!V.control) return; e.preventDefault(); wheel += e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY; if (!rolling) rolling = setTimeout(() => { const dy = Math.round(wheel); wheel = rolling = 0; if (dy) input({ kind: 'scroll', dy }); }, 200); }, { passive: false });
    pic.addEventListener('keydown', key);
    pic.addEventListener('paste', (e) => { if (!V.control) return; e.preventDefault(); const t = e.clipboardData ? e.clipboardData.getData('text') : ''; if (t) { flush(); typed = t.slice(0, 20000); flush(); } });
    $('cwBar').addEventListener('submit', (e) => { e.preventDefault(); const u = $('cwAt').value.trim(); if (!V.control || !u) return; $('cwAt').blur(); input({ kind: 'open', url: u }); });
    const box = $('cwType'), put = () => { const t = box.value; box.value = ''; if (t) for (const text of parts(t)) input({ kind: 'type', text }); };
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); put(); } });
    el.addEventListener('change', (e) => { if (e.target.id === 'cwFile') file(e.target.files && e.target.files[0]); });
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
      if (d.cwKey) input({ kind: 'key', key: d.cwKey }); else if (d.cwBy) input({ kind: 'scroll', dy: Number(d.cwBy) }); else if (d.cw === 'type') put(); else if (['back', 'forward', 'reload'].includes(d.cw)) input({ kind: d.cw });
      else if (d.cwEnd) { if (Number(d.cwEnd) !== V.lane) go(Number(d.cwEnd)); V.picked = true; input({ kind: 'closetab', id: Number(d.id) }); }
      else if (d.cwTab) { const x = (V.pages || []).find((p) => String(p.id) === d.id), lane = Number(d.cwTab); V.touched = Date.now(); V.picked = true; if (lane !== V.lane) go(lane); if (x && !x.on) input({ kind: 'tab', id: x.id }); paint(); if (V.paused) watch(); }
      else if (d.cw === 'pick') $('cwFile').click(); else if (d.cw === 'take') control(); else if (d.cw === 'give') give(); else if (d.cw === 'fresh') { V.touched = Date.now(); watch(); } else if (d.cw === 'full') { V.full = !V.full; paint(); } else if (d.cw === 'shut') shut();
    });
  }

  function open_() {
    window.gfCloudPane.only('browser');
    if (V.id !== P.id || !V.open) Object.assign(V, { id: P.id, lane: 0, pages: [], url: '', shot: '', hash: '', msg: '', error: '', control: false, working: false, asleep: false, off: false, none: false, chooser: null, picked: false, paused: false, quiet: false, going: false, full: false, noStream: false });
    V.open = true; V.touched = Date.now(); pane().hidden = false; place(); paint(); told(); watch();
  }
  function shut() {
    if (!V.open) return; const mine = V.control || V.going; typed = ''; V.open = false; V.run = (V.run || 0) + 1; if (V.ctrl) V.ctrl.abort(); if (V.wake) V.wake();
    // (Closed with the control: it is Coder's again. A step it waits for stays on its card.)
    if (mine) send({ take: false }); V.control = false; const el = $('cwPane'); if (el) el.hidden = true; place(); told();
  }
  window.gfCloudPane.add('browser', shut);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && V.open && !V.quiet) watch(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && V.open && V.full && !e.defaultPrevented) { e.preventDefault(); V.full = false; paint(); } });
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-cw="toggle"]'); if (!b || !H || !P) return; if (V.open && V.id === P.id) shut(); else open_(); });
  window.gfCloudBrowser = {
    use(h) { H = h; }, button, menuItem, on: (p) => V.open && !!p && V.id === p.id,
    step(card) { if (!H || !P) return; if (!V.open || V.id !== P.id) open_(); control(card); },
    after(p, b) {
      P = cloud(p) ? p : null; const was = busy; busy = !!b; if (V.open && (!P || P.id !== V.id)) shut(); const a = $('gfApp'); if (V.open && a && !a.classList.contains('has-cw')) place();
      if (V.open) { if (busy && !was && !V.quiet) { V.touched = Date.now(); if (V.paused || !shown()) watch(); } paint(); }
    },
  };
})();
