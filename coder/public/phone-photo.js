// A CHAT'S PICTURES, FULL SCREEN ON A PHONE (2026-12-30): a photo the person sent, a picture that was made, a screenshot in a result, one in a team's
// chat. The phone apps and the website at a phone's width, upright or turned; a computer shows one picture the same way, `show`, when coder.js asks (2026-12-31).
//   a press            opens it, grown from where it is in the chat
//   two fingers        zoom (up to five times), and move it; a double tap zooms to that place, and back
//   one finger         a zoomed one is moved; else to the side: the next or the one before, of this chat; down: closed, back to where it was
//   Back, Esc, Close   close it (a step of its own in the browser's history, as a window over a page has); Share or Save keeps it
// The list is made when it opens, of what the chat shows then (or the sheet of a tool line, tool-line.js: its own steps' only); the chat may draw itself again under it. Every move is a transform or an opacity on
// layers of their own, written once a frame; sizes are read when it opens, when the phone is turned and when it closes, never while a finger moves.
(function () {
  'use strict';
  const W = window, D = document, APP = !!W.gofartherDesktop || /GoFartherDesktop\//.test(navigator.userAgent);
  const LOG = '.cd-log, .ms-log, .tl-list', HOLD = '[data-file-view], .ms-pic', PICS = '.cd-thumbs img, .cd-result-pics img, .cd-cmd-pics img, [data-file-view] img, img.gls-cpic, .ms-pic img';
  const GAP = 20, MOST = 5, TAP = 2.5, EASE = 'cubic-bezier(.32,.72,0,1)', calm = matchMedia('(prefers-reduced-motion: reduce)');
  const on = () => !APP && !!((W.gfPhoneUI && W.gfPhoneUI.on()) || (innerHeight <= 500 && matchMedia('(pointer: coarse)').matches));
  const shown = (e) => e.getClientRects().length > 0 && !!e.getAttribute('src'), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), soft = (x) => x * 0.35;
  const svg = (d) => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const IC = { x: svg('<path d="M6 6l12 12M18 6 6 18"/>'), share: svg('<path d="M12 15V3.5M7.8 7.5 12 3.3l4.2 4.2M6.5 11H6a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-.5"/>'), save: svg('<path d="M12 4v11.5M7.6 11.3 12 15.7l4.4-4.4M4.5 20h15"/>'), l: svg('<path d="m14.5 5-7 7 7 7"/>'), r: svg('<path d="m9.5 5 7 7-7 7"/>') };

  let v = null, L = [], n = 0, cells = new Map(), log = null, from = null, w = 0, h = 0, raf = 0, leaving = null, step = false;
  let x = 0, y = 0, s = 1, dx = 0, dy = 0; // (the picture's own place and size; how far the row of pictures is pushed; how far it is pulled down)
  const q = (c) => v.querySelector(c), cell = () => cells.get(n), at = (a, b, k) => 'translate3d(' + a + 'px,' + b + 'px,0) scale(' + k + ')';
  const pulled = () => 1 - clamp(dy / (h * 1.6), 0, 0.4), row = () => 'translate3d(' + (dx - n * (w + GAP)) + 'px,0,0)', pic = () => at(x + (dy ? dx : 0), y + dy, s * pulled());

  // ── DRAWN ──
  function put() {
    raf = 0; if (!v) return; const c = cell(); q('.phv-row').style.transform = dy ? 'translate3d(' + -n * (w + GAP) + 'px,0,0)' : row(); if (c) c.img.style.transform = pic();
    const o = dy ? clamp(1 - dy / (h * 0.55), 0, 1) : 1; q('.phv-bg').style.opacity = o; q('.phv-top').style.opacity = dy ? clamp(1 - dy / 90, 0, 1) : 1;
  }
  const later = () => { if (!raf) raf = requestAnimationFrame(put); };
  /** From what shows now to what `x`, `y`, `s`, `dx` and `dy` say. */
  function glide(ms) {
    cancelAnimationFrame(raf); raf = 0; const c = cell(), l = [q('.phv-row'), c && c.img, q('.phv-bg'), q('.phv-top')].filter(Boolean), was = l.map((e) => { const g = getComputedStyle(e); return { transform: g.transform, opacity: g.opacity }; });
    halt(); put(); if (calm.matches) return; l.forEach((e, i) => e.animate([was[i], {}], { duration: ms || 260, easing: EASE }));
  }
  /** What still moves stops where it is now, under the finger. */
  function halt(keep) {
    const c = cell(), l = [q('.phv-row'), c && c.img].filter(Boolean), run = l.map((e) => e.getAnimations().length > 0); if (keep && run.some(Boolean)) {
      const m = (e) => { const t = getComputedStyle(e).transform; return t && t !== 'none' ? new DOMMatrix(t) : new DOMMatrix(); }; if (run[0]) dx = m(l[0]).e + n * (w + GAP); if (run[1]) { const a = m(l[1]); s = a.a / pulled(); x = a.e; y = a.f - dy; } later();
    }
    for (const e of v.querySelectorAll('.phv-row, .phv-row img, .phv-bg, .phv-top')) e.getAnimations().forEach((a) => a.cancel());
  }
  // (On a computer never larger than it is, and clear of the two buttons.)
  const fit = (o) => { const k = v.classList.contains('is-pc') ? Math.min((w - 48) / o.w, (h - 136) / o.h, 1) : Math.min(w / o.w, h / o.h, 3); return [Math.round(o.w * k), Math.round(o.h * k)]; };
  /** The picture that shows, and the ones beside it. */
  function build() {
    for (const [i, c] of cells) if (Math.abs(i - n) > 1) { c.el.remove(); cells.delete(i); }
    for (const i of [n, n - 1, n + 1]) {
      const o = L[i]; if (!o) continue; let c = cells.get(i);
      if (!c) {
        const el = D.createElement('div'), img = D.createElement('img'); el.className = 'phv-p'; img.alt = o.alt; img.draggable = false; img.decoding = i === n ? 'sync' : 'async'; c = { el, img }; cells.set(i, c); el.append(img); q('.phv-row').append(el);
        img.onload = () => { if (o.sized && img.naturalWidth && v) q('.phv-n').textContent = o.said + ' · ' + img.naturalWidth + '×' + img.naturalHeight; if (img.naturalWidth && (img.naturalWidth !== o.w || img.naturalHeight !== o.h)) { o.w = img.naturalWidth; o.h = img.naturalHeight; size(i); } }; img.onerror = () => { el.classList.add('is-bad'); el.dataset.say = 'This picture can’t be shown.'; }; img.src = o.src;
      }
      if (i !== n) { c.img.style.transform = ''; c.el.setAttribute('aria-hidden', 'true'); } else c.el.removeAttribute('aria-hidden'); size(i);
    }
    q('.phv-n').textContent = L.length > 1 ? n + 1 + ' of ' + L.length : L[n].said || ''; v.setAttribute('aria-label', L.length > 1 ? 'Picture ' + (n + 1) + ' of ' + L.length : L[n].said || 'Picture'); q('[data-go="-1"]').disabled = !n; q('[data-go="1"]').disabled = n === L.length - 1;
  }
  function size(i) { const c = cells.get(i), [a, b] = fit(L[i]); c.w = a; c.h = b; c.el.style.left = i * (w + GAP) + 'px'; c.el.style.width = w + 'px'; Object.assign(c.img.style, { width: a + 'px', height: b + 'px', marginLeft: -a / 2 + 'px', marginTop: -b / 2 + 'px' }); }
  const free = (k) => { const c = cell(); return c ? [Math.max(0, (c.w * k - w) / 2), Math.max(0, (c.h * k - h) / 2)] : [0, 0]; };
  function go(d) { if (!v || !L[n + d]) { x = y = dx = 0; s = 1; return v && glide(); } const old = cell(); n += d; dx += d * (w + GAP); cancelAnimationFrame(raf); raf = 0; const was = getComputedStyle(q('.phv-row')).transform; halt(); x = y = dx = dy = 0; s = 1; build(); put(); if (!calm.matches) { q('.phv-row').animate([{ transform: was }, {}], { duration: 300, easing: EASE }); } if (old) setTimeout(() => { if (v && old !== cell()) old.img.style.transform = ''; }, 300); return undefined; }

  // ── OPENED AND CLOSED ──
  const gather = () => [...(log && log.isConnected ? log : [...D.querySelectorAll(LOG)].find((e) => e.offsetHeight) || D.body).querySelectorAll(PICS)].filter(shown);
  /** Where the picture is in the chat now, if it is in sight. */
  function home() { const o = L[n], l = gather().filter((e) => e.getAttribute('src') === o.src), e = o.el && o.el.isConnected && shown(o.el) ? o.el : l[0]; if (!e) return null; const r = e.getBoundingClientRect(), b = (e.closest(LOG) || D.body).getBoundingClientRect(); return r.width && r.bottom > b.top + 20 && r.top < b.bottom - 20 ? r : null; }
  const toRect = (r) => { const c = cell(); return at(r.left + r.width / 2 - w / 2, r.top + r.height / 2 - h / 2, Math.max(r.width / c.w, r.height / c.h)); };
  function open(img) {
    if (v || leaving) return; log = img.closest(LOG); const l = gather(); if (!l.includes(img)) l.push(img); n = l.indexOf(img);
    begin(l.map((e, i) => { const b = e.closest(HOLD), t = (/^data:image\/([a-z]+)/.exec(e.getAttribute('src')) || [])[1]; return { el: e, src: e.getAttribute('src'), alt: e.getAttribute('alt') || (b && b.dataset.name) || 'Picture ' + (i + 1), name: (b && (b.dataset.fileName || b.dataset.name)) || 'picture-' + (i + 1) + '.' + (t === 'jpeg' || !t ? 'jpg' : t), w: e.naturalWidth || 400, h: e.naturalHeight || 400 }; }));
  }
  /** One picture by itself: `src`, `said` in the middle of the top (`sized`: its size too, once it is there), `name` for its file, `el` it grows from, `keep` in place of the download here. */
  function show(o) { if (v || leaving) return; const e = o.el; log = null; n = 0; begin([{ ...o, alt: o.said, w: (e && e.naturalWidth) || 400, h: (e && e.naturalHeight) || 400 }]); }
  function begin(list) {
    L = list; from = D.activeElement; const phone = on();
    const word = !phone ? 'Download' : W.gfPhone ? (W.gfPhone.platform === 'android' ? 'Save' : 'Share') : canShare() ? 'Share' : 'Save';
    v = D.createElement('div'); v.className = 'phv' + (phone ? '' : ' is-pc'); v.id = 'phPhoto'; v.tabIndex = -1; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true');
    v.innerHTML = '<div class="phv-bg"></div><div class="phv-row"></div><button type="button" class="phv-go" data-go="-1" aria-label="Previous picture">' + IC.l + '</button><button type="button" class="phv-go is-next" data-go="1" aria-label="Next picture">' + IC.r + '</button><div class="phv-top"><button type="button" class="phv-b" data-x aria-label="Close">' + IC.x + '</button><span class="phv-n" aria-live="polite"></span><button type="button" class="phv-b" data-keep aria-label="' + word + '">' + IC[word === 'Share' ? 'share' : 'save'] + '</button></div>';
    D.body.append(v); w = v.clientWidth; h = v.clientHeight; x = y = dx = dy = 0; s = 1; cells = new Map(); build(); put();
    v.addEventListener('touchstart', start, { passive: false }); v.addEventListener('touchmove', move, { passive: false }); v.addEventListener('touchend', end); v.addEventListener('touchcancel', end); v.addEventListener('click', press); W.addEventListener('keydown', keys, true); W.addEventListener('resize', turned);
    step = phone; if (phone) try { history.pushState({ ...(history.state || {}), photo: true }, '', location.href); } catch (e) { /* none */ }
    v.focus({ preventScroll: true }); if (calm.matches) return;
    const r = home(); cell().img.animate([r ? { transform: toRect(r) } : { transform: at(0, 0, 0.92), opacity: 0 }, {}], { duration: 300, easing: EASE }); for (const e of [q('.phv-bg'), q('.phv-top')]) e.animate([{ opacity: 0 }, {}], { duration: 220, easing: 'ease-out' });
  }
  /** `went`: the browser took the step back itself. */
  function close(went) {
    if (!v) return; const e = v, c = cell(), r = calm.matches ? null : home(), a = getComputedStyle(c.img).transform, o = [getComputedStyle(q('.phv-bg')).opacity, getComputedStyle(q('.phv-top')).opacity];
    cancelAnimationFrame(raf); raf = 0; const end = r && toRect(r), parts = [q('.phv-bg'), q('.phv-top')]; W.removeEventListener('keydown', keys, true); W.removeEventListener('resize', turned); v = null; g = null; e.removeAttribute('role'); e.removeAttribute('id'); e.setAttribute('aria-hidden', 'true'); e.classList.add('is-off');
    if (!went && step && history.state && history.state.photo) { const mine = leaving = {}; setTimeout(() => { if (leaving === mine) leaving = null; }, 800); history.back(); }
    if (from && from !== D.body && from.isConnected && !from.matches('textarea, input') && from.focus) from.focus({ preventScroll: true }); from = null; L = L.map((i) => ({ ...i, el: null })); cells = new Map(); log = null;
    if (calm.matches) return e.remove();
    const t = { duration: r ? 260 : 200, easing: EASE, fill: 'forwards' }; c.img.animate(end ? [{ transform: a, opacity: 1 }, { opacity: 1, offset: 0.7 }, { transform: end, opacity: 0 }] : [{ transform: a, opacity: 1 }, { transform: a, opacity: 0 }], t); parts.forEach((p, i) => p.animate([{ opacity: o[i] }, { opacity: 0 }], { ...t, duration: 200 })); setTimeout(() => e.remove(), t.duration + 20);
  }
  // (Listened to from the start, and this file is loaded before the page's others: at the window the first listener comes first, and each of theirs would
  // close what lies under the picture, or change the place.)
  W.addEventListener('popstate', (e) => { if (!v && !leaving) return; if (v && !step) { close(true); return; } e.stopImmediatePropagation(); leaving = null; if (v) close(true); }, true);
  function turned() { if (!v) return; w = v.clientWidth; h = v.clientHeight; halt(); x = y = dx = dy = 0; s = 1; g = null; build(); put(); }
  function keys(e) {
    e.stopImmediatePropagation(); // (nothing under it hears a key: Esc closed the sheet it was opened from)
    if (e.key === 'Escape') { e.preventDefault(); return close(); } if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); return go(e.key === 'ArrowRight' ? 1 : -1); }
    if (e.key === 'Tab') { const b = [...v.querySelectorAll('button:not(:disabled)')], i = b.indexOf(D.activeElement); e.preventDefault(); b[(i + (e.shiftKey ? -1 : 1) + b.length) % b.length].focus(); }
  }
  // (Beside the picture, with a mouse: a finger's touch gives no click here.)
  function press(e) { const b = e.target.closest('button'); if (!b) return e.target.closest('.phv-p > img') ? undefined : close(); if ('x' in b.dataset) close(); else if (b.dataset.go) go(Number(b.dataset.go)); else keep(L[n]); }

  // ── KEPT ── the phone's own sheet (Save Image, Messages, …), or the file.
  const canShare = () => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File([new Uint8Array(1)], 'a.jpg', { type: 'image/jpeg' })] })); } catch (e) { return false; } };
  const fileOf = async (o) => { const m = /^data:([^;,]+);base64,(.*)$/s.exec(o.src); if (m) return new File([Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))], o.name, { type: m[1] }); const r = await fetch(o.src); if (!r.ok) throw new Error('no file'); const b = await r.blob(); return new File([b], o.name, { type: b.type }); };
  async function keep(o) {
    if (o.keep) return o.keep();
    if (!W.gfPhone && on() && canShare()) { try { return await navigator.share({ files: [await fileOf(o)] }); } catch (e) { if (e && e.name === 'AbortError') return undefined; } }
    const a = D.createElement('a'); a.href = o.src; a.download = o.name; a.hidden = true; D.body.append(a); a.click(); a.remove(); return undefined; // (in the apps this very press is phone-app.js's: its own sheet, or Downloads)
  }

  // ── THE FINGERS ── g: what they do now: '' (not known yet), 'side', 'down', 'move' (a zoomed one), 'two'.
  let g = null, tap = null;
  const mid = (t) => [(t[0].clientX + t[1].clientX) / 2 - w / 2, (t[0].clientY + t[1].clientY) / 2 - h / 2], far = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1;
  function start(e) {
    if (e.target.closest('button')) return; e.preventDefault(); const t = e.touches; halt(true);
    if (t.length === 2) { if (dy) { dy = 0; dx = 0; } const m = mid(t); g = { how: 'two', d: far(t), m, x, y, s }; tap = null; return; } if (t.length > 2) return;
    g = { how: s > 1.01 ? 'move' : '', a: [t[0].clientX, t[0].clientY], at: [t[0].clientX, t[0].clientY], x, y, s, dx, over: 0, t: e.timeStamp, trail: [[e.timeStamp, t[0].clientX, t[0].clientY]] };
  }
  function move(e) {
    e.preventDefault(); if (!g) return; const t = e.touches;
    if (g.how === 'two') {
      if (t.length < 2) return; const m = mid(t), k = g.s * far(t) / g.d; s = k > MOST ? MOST + soft(k - MOST) * 0.5 : k < 1 ? 1 - soft(1 - k) : k; x = m[0] - (g.m[0] - g.x) * s / g.s; y = m[1] - (g.m[1] - g.y) * s / g.s; return later();
    }
    const px = t[0].clientX, py = t[0].clientY, mx = px - g.a[0], my = py - g.a[1]; g.at = [px, py]; g.trail.push([e.timeStamp, px, py]); if (g.trail.length > 6) g.trail.shift();
    if (g.how === '' && Math.hypot(mx, my) > 8) { g.how = Math.abs(mx) > Math.abs(my) ? 'side' : my > 0 ? 'down' : 'up'; g.a = [px, py]; return; }
    if (g.how === 'side') { const to = g.dx + mx; dx = (to > 0 && !L[n - 1]) || (to < 0 && !L[n + 1]) ? soft(to) : to; later(); }
    else if (g.how === 'down') { dy = Math.max(0, my); dx = dy ? mx : 0; later(); }
    else if (g.how === 'move') { const [bx, by] = free(s), nx = g.x + mx, ny = g.y + my, ex = nx - clamp(nx, -bx, bx), ey = ny - clamp(ny, -by, by); g.over = ex; x = nx - ex + soft(ex); y = ny - ey + soft(ey); later(); }
  }
  function end(e) {
    if (!g || !v) return; const k = g, t = e.touches;
    if (k.how === 'two') { if (t.length === 1) { g = { how: 'move', a: [t[0].clientX, t[0].clientY], at: [t[0].clientX, t[0].clientY], x, y, s, dx: 0, over: 0, t: 0, trail: [] }; return; } if (t.length) return; g = null; return rest(); }
    if (t.length) return; g = null; const last = k.trail[k.trail.length - 1], first = k.trail.find((p) => last[0] - p[0] < 100) || last, ms = Math.max(1, (last ? last[0] - first[0] : 1)), vx = last ? (last[1] - first[1]) / ms : 0, vy = last ? (last[2] - first[2]) / ms : 0, off = e.type === 'touchcancel';
    if (k.how === 'side') { const d = dx < 0 ? 1 : -1, sure = !off && (Math.abs(dx) > w * 0.32 || (Math.abs(vx) > 0.35 && (vx < 0 ? 1 : -1) === d)); if (sure && L[n + d]) return go(d); dx = 0; return glide(); }
    if (k.how === 'down') { if (!off && (dy > 110 || (vy > 0.5 && dy > 24))) return close(); dx = dy = 0; return glide(); }
    if (k.how === 'move') { const d = k.over < 0 ? 1 : -1; if (!off && Math.abs(k.over) > 70 && L[n + d] && Math.abs(k.x + d * free(k.s)[0]) < 2) return go(d); // (from that edge: a pull that only came to it stops there)
      if (k.t && e.timeStamp - k.t < 260 && Math.hypot(k.at[0] - k.a[0], k.at[1] - k.a[1]) < 10) return twice(k, e); return rest(); }
    if (k.how === '' && !off) twice(k, e); return undefined;
  }
  /** A tap; the second one soon after, in the same place, zooms there or back. */
  function twice(k, e) {
    const now = e.timeStamp, was = tap; tap = { t: now, a: k.a }; if (!was || now - was.t > 380 || Math.hypot(was.a[0] - k.a[0], was.a[1] - k.a[1]) > 34) return; tap = null;
    if (s > 1.01) { x = y = 0; s = 1; } else { const c = cell(), z = clamp(Math.max(TAP, w / c.w, h / c.h), 1, MOST), fx = k.a[0] - w / 2, fy = k.a[1] - h / 2; s = z; const [bx, by] = free(z); x = clamp(fx - fx * z, -bx, bx); y = clamp(fy - fy * z, -by, by); } glide();
  }
  /** Let go of: no smaller than the screen, no larger than it goes, and nothing beside it. */
  function rest() { const k = clamp(s, 1, MOST); if (k !== s) { x = x * k / s; y = y * k / s; s = k; } if (s < 1.02) { s = 1; x = y = 0; } const [bx, by] = free(s), a = clamp(x, -bx, bx), b = clamp(y, -by, by); x = a; y = b; glide(); }

  // ── A PRESS ON ONE ── before the chat's own (a small window over the page, which a computer keeps).
  D.addEventListener('click', (e) => {
    if (e.button || !on() || !e.target.closest || !e.target.closest(LOG)) return; const b = e.target.closest(HOLD), img = e.target.closest(PICS) || (b && b.querySelector(PICS)); if (!img || !shown(img) || img.closest('a[href], .is-held')) return; // (.is-held: a message held down, its menu is open)
    e.preventDefault(); e.stopImmediatePropagation(); if (D.activeElement && D.activeElement.matches('textarea, input')) D.activeElement.blur(); open(img);
  }, true);
  W.gfPhoto = { open, show, close: () => close(), on: () => !!v };
})();
