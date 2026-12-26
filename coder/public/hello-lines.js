// THE LINE ON AN EMPTY CHAT (2026-12-25): a different short one each time the empty screen opens, never the one before again. Half the
// time a greeting by the person's own clock, with their first name when the account has a real one; else one of the place's own lines.
//   window.gfHello.line('mate')   → { text(), next(), fit(el) }: the line now (the same until next()), another one, and, in `el`,
//                                   the greeting without the name when it does not fit on one line
// A place adds its lines to LINES and asks for its own; what was said last is kept in this browser, so opening the page again changes it too.
(function () {
  'use strict';
  const LINES = {
    mate: ['What’s on your mind?', 'What can I help with?', 'Where should we start?', 'What’s the plan today?', 'Ready when you are', 'Nice to see you', 'How can I help?'],
  };
  const hello = (d) => { const h = d.getHours(); return h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 18 ? 'Good afternoon' : 'Good evening'; };
  /** The first name of a real name; '' for an email address, a part of one, or a user name. */
  function first() {
    const P = window.gfProfile, A = window.Auth, get = (f) => { try { return String((f && f()) || '').trim(); } catch (e) { return ''; } };
    const name = get(P && P.realName) || get(A && A.name), mail = get(A && A.email), one = name.split(/\s+/)[0];
    if (!one || name === mail.split('@')[0] || !/^\p{L}[\p{L}\p{M}'’-]*$/u.test(one)) return '';
    return one[0].toUpperCase() + one.slice(1);
  }
  function line(kind) {
    const KEY = 'gf_hello_' + kind; let base = '', name = '';
    const last = () => { try { return localStorage.getItem(KEY) || base; } catch (e) { return base; } };
    function next() {
      const was = last(), hi = hello(new Date()), rest = LINES[kind].filter((x) => x !== was), greet = Math.random() < 0.5 && hi !== was;
      base = greet ? hi : rest[Math.floor(Math.random() * rest.length)]; name = greet ? first() : '';
      try { localStorage.setItem(KEY, base); } catch (e) { /* for this visit */ }
    }
    const text = () => { if (!base) next(); return base + (name ? ', ' + name : ''); };
    const fit = (el) => { if (name && !(document.fonts && document.fonts.status === 'loading') && el && el.clientWidth && el.scrollWidth > el.clientWidth) { name = ''; el.textContent = text(); } };
    return { text, next, fit };
  }
  window.gfHello = { LINES, line, hello, first };
})();
