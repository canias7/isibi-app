// THE PAGE'S PART OF A TRIAL RUN (2026-12-28): put first in the page by trial/server.mjs, and never part of the site. It asks the server
// for the next order, runs it in the page and sends its value back. The same way on every phone; the touches themselves are the phone's own.
(function () {
  'use strict';
  var post = function (to, x) { return fetch('/__trial/' + to, { method: 'POST', body: x, keepalive: true }).catch(function () {}); };
  addEventListener('error', function (e) { if (e.message) post('error', location.pathname + ': ' + e.message); });
  addEventListener('unhandledrejection', function (e) { post('error', location.pathname + ': ' + ((e.reason && e.reason.message) || e.reason)); });
  // (WHERE A TOUCH LANDS: told once at the start, so that the phone's own touches go where they are meant to; that one presses nothing.)
  var spot = null, eat = function (e) { if (!spot) return; if (e.type === 'touchstart' || e.type === 'pointerdown') { var t = e.touches ? e.touches[0] : e; spot.at = [t.clientX, t.clientY]; } e.preventDefault(); e.stopImmediatePropagation(); if (e.type === 'click') spot = null; };
  ['pointerdown', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click'].forEach(function (k) { addEventListener(k, eat, { capture: true, passive: false }); });
  window.__trial = { listen: function () { spot = window.__trial.last = { at: null }; return true; }, heard: function () { var a = window.__trial.last && window.__trial.last.at; if (a) setTimeout(function () { spot = null; }, 400); return a; } };
  window.__trialDo = function (n, f) {
    Promise.resolve().then(f).then(function (v) { return { n: n, value: v === undefined ? null : v }; }, function (e) { return { n: n, error: String((e && e.stack) || e).slice(0, 600) }; }).then(function (r) { post('said', JSON.stringify(r)); });
  };
  function next() {
    fetch('/__trial/next', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (o) {
      if (!o.n) return next();
      var s = document.createElement('script'); s.src = '/__trial/do-' + o.n + '.js'; s.onload = s.onerror = function () { s.remove(); next(); }; document.head.append(s);
    }, function () { setTimeout(next, 500); });
  }
  var start = function () { var s = document.createElement('script'); s.src = '/__trial/layout.js'; s.onload = function () { post('hello', '').then(next); }; document.head.append(s); };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start); else start();
})();
