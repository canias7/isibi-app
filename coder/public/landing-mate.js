// THE FIRST PAGE'S MATES WINDOW (2026-12-25): the app's own New Mate screen, played with code, not a recording. Press +, pick a figure,
// give it a name and a job, Create: it says hello, asks when to write, and shows the first morning's email. What it says is made up;
// its first words are the ones the app really gives (src/gloopy-hello.mjs). landing.js plays, pauses and shows it.
//   const film = gfMateFilm(host, { ended, changed }); film.play(); film.pause(); film.end(); film.again(); film.playing()
(function () {
  'use strict';
  const I = {
    pc: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>', plus: '<path d="M12 5v14M5 12h14"/>', find: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
    plug: '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>', shield: '<path d="M12 3l7 3v5c0 4.4-2.9 8.3-7 10-4.1-1.7-7-5.6-7-10V6z"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', back: '<path d="M15 5l-7 7 7 7"/>',
    cloud: '<path d="M7 18a4.5 4.5 0 0 1-.5-9 6 6 0 0 1 11.5 1.5A3.8 3.8 0 0 1 17.5 18z"/>', mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>', wave: '<path d="M5 10v4M8.5 7.5v9M12 5v14M15.5 7.5v9M19 10v4"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.9 2.9l-.1-.1a1.7 1.7 0 0 0-2.8 1.2V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 7.2 19.700l-.1.1a2 2 0 1 1-2.9-2.900l.1-.1A1.7 1.7 0 0 0 3.1 14H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.3 7.200l-.1-.1a2 2 0 1 1 2.9-2.900l.1.1A1.7 1.7 0 0 0 10 3.100V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.8 1.200l.1-.1a2 2 0 1 1 2.9 2.900l-.1.1A1.7 1.7 0 0 0 20.9 10H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  };
  const ic = (n, s, w) => '<svg viewBox="0 0 24 24" width="' + (s || 18) + '" height="' + (s || 18) + '" fill="none" stroke="currentColor" stroke-width="' + (w || 1.8) + '" stroke-linecap="round" stroke-linejoin="round">' + I[n] + '</svg>';
  const fig = (s, k) => '<span class="lpm-f">' + (window.gloopyHTML ? window.gloopyHTML(s, k + ' own') : '') + '</span>';
  const NAME = 'Inbox', JOB = 'Read my email every morning and tell me what matters.', ONE = 'cat';
  const row = (k, n, t, w, c) => '<i class="lpm-m ' + (c || '') + '">' + fig(35, k) + '<i class="w"><span><b>' + n + '</b><small>' + t + '</small></span><em>' + w + '</em></i></i>';
  const head = (k, n, s) => '<span class="lpm-back">' + ic('back', 20) + '</span>' + fig(24, k) + '<b>' + n + '</b><small>' + s + '</small>' + ic('pc', 17);
  const ai = (h, c) => '<div class="lpm-ai ' + (c || '') + '">' + h + '</div>';

  window.gfMateFilm = function (host, on) {
    const phone = () => host.classList.contains('ph');
    let run = 0, going = false, done = false, begun = false, t = 0, last = 0, raf = 0, jobs = [], st = null, px = 0, py = 0;
    const $ = (q) => st.querySelector(q);
    const fit = () => { if (st && host.clientWidth) st.style.transform = 'scale(' + host.clientWidth / (phone() ? 390 : 1280) + ')'; };
    new ResizeObserver(fit).observe(host);

    /** Its own clock: it stands still while paused, so nothing is skipped. Each job is told how far it is, 0 to 1. */
    const tick = (now) => {
      if (!going) return;
      t += Math.min(now - last, 250); last = now;
      for (const j of jobs.slice()) { const k = Math.min(1, (t - j.from) / j.ms); if (j.each) j.each(k); if (k >= 1) { jobs.splice(jobs.indexOf(j), 1); j.ok(); } }
      raf = requestAnimationFrame(tick);
    };
    const over = (ms, each) => new Promise((ok) => jobs.push({ from: t, ms, each, ok }));
    const wait = (ms) => over(ms);
    const at = (x, y) => { px = x; py = y; $('.lpm-ptr').style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)'; };
    const ease = (k) => (k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
    /** The pointer goes to something, along a slight curve, as a hand does. */
    async function to(e, ms, dx, dy) {
      const s = st.getBoundingClientRect(), r = e.getBoundingClientRect(), z = s.width / st.offsetWidth || 1, x0 = px, y0 = py;
      const x = (r.left - s.left + r.width * (dx || .5)) / z, y = (r.top - s.top + r.height * (dy || .5)) / z;
      if (phone()) { at(x, y); return wait(ms * .55); }
      const d = Math.hypot(x - x0, y - y0) || 1, bend = Math.min(26, d * .07);
      await over(ms, (k) => { const q = ease(k), a = Math.sin(q * Math.PI) * bend; at(x0 + (x - x0) * q + a * (y - y0) / d, y0 + (y - y0) * q - a * (x - x0) / d); });
    }
    async function press(e, act) { const p = $('.lpm-ptr'); await wait(90); p.classList.add('on'); if (e) e.classList.add('on'); await wait(130); p.classList.remove('on'); act(); }
    async function type(e, words, pace) {
      const car = '<i class="lpm-car"></i>'; e.innerHTML = car;
      await wait(260);
      for (let i = 1; i <= words.length; i++) { e.innerHTML = words.slice(0, i) + car; await wait(pace * (words[i - 1] === ' ' ? 1.4 : .75 + ((i * 37) % 50) / 100)); }
      await wait(320); e.innerHTML = words;
    }

    function draw() {
      jobs = []; t = 0; done = false;
      host.innerHTML = '<div class="lpm-s"><div class="lpm-side"><div class="lpm-top"><i>' + fig(26, 'drip') + '</i><i>' + ic('pc') + '</i><i><span class="c">&lt;/_</span></i></div><div class="lpm-in">' +
        '<div class="lpm-find"><i>' + ic('find', 15) + 'Search</i><i class="lpm-plus">' + ic('plus', 19) + '</i></div><div class="lpm-nav"><i>' + ic('clock') + 'Schedule</i><i>' + ic('plug') + 'Plugins</i><i>' + ic('shield') + 'Permissions</i></div>' +
        '<div class="lpm-list">' + row('bunny', 'Travel', '8:41', 'You’re all set for Thursday', phone() ? '' : 'cur') + row('robot', 'Money', 'Yest.', '42 receipts, added up') + row('octopus', 'Research', 'Tue', 'Your report is ready') + '</div>' +
        '<div class="lpm-me"><i>M</i>Maya' + ic('gear', 19, 1.6) + '</div></div></div>' +
        '<div class="lpm-chat"><div class="lpm-head">' + head('bunny', 'Travel', 'Ready') + '</div><div class="lpm-log"><div class="lpm-time">Today 8:41 AM</div><div class="lpm-u">Find flights to Austin Thursday, back Sunday</div>' + ai('Done. Nonstop, Thursday 8:10 AM, back Sunday 5:30 PM. The tickets are in your email.') + '</div>' +
        '<div class="lpm-box">' + ic('plus') + '<span>Message Travel</span>' + ic('mic') + '<i>' + ic('wave', 17, 2) + '</i></div><div class="lpm-where">' + ic('cloud', 15) + 'Cloud</div></div>' +
        '<div class="lpm-ptr">' + (phone() ? '<i></i>' : '<svg width="24" height="28" viewBox="0 0 22 26" style="margin:-2px 0 0 -3px"><path d="M3 2v18.5l4.8-4.4 3.1 7.2 3.7-1.6-3.1-7 6.5-.5z" fill="#151515" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>') + '</div></div>';
      st = host.firstChild; fit(); at(790, 470);
    }
    const veil = (html, small) => { const v = document.createElement('div'); v.className = 'lpm-veil'; v.innerHTML = '<div class="lpm-dlg' + (small ? ' sm' : '') + '">' + html + '</div>'; $('.lpm-ptr').before(v); v.offsetWidth; v.classList.add('on'); return v; };
    const shut = (v) => { v.classList.remove('on'); setTimeout(() => v.remove(), 220); };
    const dh = (w) => '<div class="lpm-dh">' + w + ic('x', 18) + '</div>';
    const add = (html) => { $('.lpm-log').insertAdjacentHTML('beforeend', html); return $('.lpm-log').lastElementChild; };
    /** The new Mate, in the list and in its chat. */
    function born(pop) {
      const list = $('.lpm-list'), cur = $('.lpm-m.cur'); if (cur) cur.classList.remove('cur');
      list.insertAdjacentHTML('afterbegin', row('cat', NAME, 'now', 'Hi Maya! I’m Inbox 👋', (phone() ? '' : 'cur ') + (pop ? 'new' : '')));
      $('.lpm-head').innerHTML = head('cat', NAME, 'Ready'); $('.lpm-box span').textContent = 'Message ' + NAME; $('.lpm-chat').classList.add('on');
      $('.lpm-log').innerHTML = '<div class="lpm-hi' + (pop ? ' lpm-pop' : '') + '">' + fig(phone() ? 40 : 70, 'cat') + '<p>' + NAME + '</p></div>';
    }
    const HI = ai('Hi Maya! I’m Inbox 👋 I’ll read your email every morning and tell you what matters.', 'lpm-pop'), WHEN = ai('What time do you want to hear from me?', 'lpm-pop');
    const PICKS = '<div class="lpm-picks lpm-pop"><i>7:00 AM</i><i>8:00 AM</i><i>9:00 AM</i></div>', YOU = '<div class="lpm-u lpm-pop">8:00 AM</div>';
    const NEWS = ai('Every morning at 8:00, then. Here’s today: 18 new emails, and <b>3 need you</b>:<ul><li><b>Nora</b> asks if Thursday at 2 still works</li><li><b>The landlord</b> needs the signed lease by Friday</li><li><b>Leo</b> sent the photos you wanted to pick from</li></ul>', 'lpm-pop'), DRAFT = ai('I wrote Nora a yes. It’s in your drafts 👍', 'lpm-pop');
    const said = (w, s) => { $('.lpm-m em').textContent = w; $('.lpm-head small').textContent = s; };

    async function story() {
      await wait(700);
      await to($('.lpm-plus'), 850); let v; await press(null, () => { v = veil(dh('New') + '<i class="lpm-kind">' + fig(34, 'drip') + '<span><b>New Mate</b><small>Its own name, job and memory</small></span></i><i class="lpm-kind">' + fig(34, 'robot') + '<span><b>New group</b><small>Put 2 to 6 Mates in one chat</small></span></i>', true); });
      await wait(420); const kind = v.querySelector('.lpm-kind'); await to(kind, 560, .42); await press(kind, () => { shut(v); });
      const all = window.gloopyCritters || [ONE];
      v = veil(dh('New Mate') + '<div class="lpm-big">' + fig(96, 'drip') + '</div><div class="lpm-cols">' + all.map((k) => '<i data-k="' + k + '"' + (k === 'drip' ? ' class="on"' : '') + '>' + fig(28, k) + '</i>').join('') + '</div><div class="lpm-l">Name</div><div class="lpm-f1"><span class="lpm-ph">Inbox</span></div><div class="lpm-l">Its job</div><div class="lpm-f2"><span class="lpm-ph">' + JOB + '</span></div><div class="lpm-go">Create</div>');
      const q = (s) => v.querySelector(s); await wait(650);
      { const e = q('[data-k="' + ONE + '"]'); await to(e, 760); await press(null, () => { q('.lpm-cols .on').classList.remove('on'); e.classList.add('on'); q('.lpm-big').innerHTML = fig(96, ONE); }); await wait(900); }
      for (const [s, w, pace] of [['.lpm-f1', NAME, 105], ['.lpm-f2', JOB, 48]]) { const e = q(s); await to(e, 520, .74, .66); await press(null, () => { const o = q('.lpm-f1.on'); if (o) o.classList.remove('on'); e.classList.add('on'); }); await type(e, w, pace); }
      await to(q('.lpm-go'), 600); await press(q('.lpm-go'), () => { shut(v); born(true); });
      await wait(520); add(HI); await wait(850); add(WHEN); await wait(380); const p = add(PICKS); await wait(900);
      const eight = p.children[1]; await to(eight, 760); await press(eight, () => { p.remove(); add(YOU); });
      await wait(380); const th = add('<div class="lpm-think">Thinking</div>'); said('Working…', 'Working'); if (!phone()) await to($('.lpm-chat'), 900, .86, .7); await wait(phone() ? 1500 : 700);
      th.remove(); add(NEWS); said('3 emails need you today', 'Working'); await wait(1500); add(DRAFT); said('3 emails need you today', 'Ready');
      await wait(5200);
    }
    function finish() { draw(); host.classList.add('still'); born(false); for (const h of [HI, WHEN, YOU, NEWS, DRAFT]) add(h); said('3 emails need you today', 'Ready'); $('.lpm-ptr').style.display = 'none'; done = true; begun = false; }
    async function begin() { const me = ++run; begun = true; host.classList.remove('still'); draw(); await story(); if (me !== run) return; done = true; begun = false; api.pause(); on.ended(); }
    const api = {
      play() { if (going) return; going = true; host.classList.remove('rest'); last = performance.now(); if (!begun) begin(); raf = requestAnimationFrame(tick); on.changed(); },
      pause() { if (!going) return; going = false; cancelAnimationFrame(raf); host.classList.add('rest'); on.changed(); },
      /** From the start (landing.js fades it out and in between two rounds). */
      again() { run++; begun = false; api.play(); },
      /** Its last picture, still: for someone who asked for less motion. */
      end() { run++; api.pause(); finish(); },
      /** Its first picture, waiting. */
      first() { run++; begun = false; host.classList.remove('still'); draw(); },
      playing: () => going, ended: () => done, drawn: () => !!st,
    };
    return api;
  };
})();
