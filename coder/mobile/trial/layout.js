// WHAT DOES NOT SIT RIGHT ON THE SCREEN (2026-12-28): window.__trialLayout() looks at what shows now and lists it, for a trial run of the phone
// app (walk.mjs) and its test. Each: { kind, what, more }. Kinds: "sideways" (the page scrolls sideways), "outside" (sticks out of the screen),
// "cut" (text cut off with no dots), "dots" (text shortened with dots), "small" (a button under 44 by 44, counting the room around it that
// presses it too), "bar" (under the status bar or the home bar), "overlap" (two controls on each other), "pale" (contrast under 4.5; 3 for
// large letters). `insets`: the bars' heights when the page can't know them.
(function () {
  'use strict';
  var D = document, MIN = 44;
  var CTRL = 'button, a[href], input:not([type=hidden]), textarea, select, summary, [role=button], [role=menuitem], [role=tab], [role=switch], [role=option], [data-gl], [data-chat]';
  var name = function (e) {
    var c = e.className && e.className.baseVal === undefined ? String(e.className).trim().split(/\s+/).slice(0, 2).join('.') : '', t = (e.getAttribute('aria-label') || e.innerText || e.getAttribute('placeholder') || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    return e.tagName.toLowerCase() + (e.id ? '#' + e.id : c ? '.' + c : '') + (t ? ' "' + t + '"' : '');
  };
  var rgb = function (s) { var m = /rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[,/ ]+([\d.]+)(%?))?/.exec(s); if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : m[5] ? m[4] / 100 : +m[4]]; m = /color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: ?\/ ?([\d.]+))?/.exec(s); return m ? [m[1] * 255, m[2] * 255, m[3] * 255, m[4] === undefined ? 1 : +m[4]] : null; };
  var over = function (a, b) { return [0, 1, 2].map(function (i) { return a[i] * a[3] + b[i] * (1 - a[3]); }).concat(1); };
  var lum = function (c) { var f = function (v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  /** What is behind the letters: the plain colours up to the first full one; null over a picture. */
  var behind = function (e) { var l = [], n = e, c; for (; n && n.nodeType === 1; n = n.parentElement) { var s = getComputedStyle(n); if (s.backgroundImage !== 'none') return null; c = rgb(s.backgroundColor); if (c && c[3] > 0) { l.push(c); if (c[3] === 1) break; } } var b = [255, 255, 255, 1]; while (l.length) b = over(l.pop(), b); return b; };
  var inset = function (side) { var p = D.createElement('div'); p.style.cssText = 'position:fixed;visibility:hidden;height:env(safe-area-inset-' + side + ',0px)'; D.body.append(p); var h = p.getBoundingClientRect().height; p.remove(); return h; };
  window.__trialInsets = function () { return { top: inset('top'), bottom: inset('bottom') }; };
  window.__trialLayout = function (insets) {
    var W = D.documentElement.clientWidth, H = window.visualViewport ? visualViewport.height : innerHeight, I = insets || window.__trialInsets(), out = [], seen = {}, keys = H < screen.height * 0.75 && innerWidth < innerHeight * 2;
    var put = function (kind, what, more) { var k = kind + what; if (!seen[k]) { seen[k] = 1; out.push({ kind: kind, what: what, more: more || '' }); } };
    var at = function (x, y) { return x < 0 || y < 0 || x >= innerWidth || y >= innerHeight ? null : D.elementFromPoint(x, y); };
    var mine = function (e, t) { return !!t && (e === t || e.contains(t) || (t.tagName === 'LABEL' && t.control === e) || !!(t.closest('label') && t.closest('label').control === e)); };
    var shown = function (e) { return e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true, opacityProperty: true, visibilityProperty: true }); };
    var visible = function (r) { return r.width > 1 && r.height > 1 && r.bottom > 0 && r.right > 0 && r.top < H && r.left < W; };
    // (Something inside a box that scrolls sideways, or that hides it, is not outside the page.)
    var held = function (e) { for (var p = e.parentElement; p && p !== D.body; p = p.parentElement) { var o = getComputedStyle(p).overflowX; if (o !== 'visible' && p.getBoundingClientRect().right <= W + 1 && p.getBoundingClientRect().left >= -1) return true; } return false; };
    if (D.documentElement.scrollWidth > W + 1 || D.body.scrollWidth > W + 1) put('sideways', 'the page', Math.max(D.documentElement.scrollWidth, D.body.scrollWidth) + ' wide on ' + W);
    var all = [].slice.call(D.body.querySelectorAll('*')).filter(function (e) { return !(e.closest('svg') && e.tagName.toLowerCase() !== 'svg') && !e.closest('[inert]') && shown(e); });
    all.forEach(function (e) {
      var r = e.getBoundingClientRect(); if (!visible(r)) return;
      if ((r.right > W + 1 || r.left < -1) && !held(e)) put('outside', name(e), Math.round(r.left) + ' to ' + Math.round(r.right) + ' of ' + W);
      var words = [].some.call(e.childNodes, function (n) { return n.nodeType === 3 && n.data.trim(); }); if (!words) return;
      var g = D.createRange(); g.selectNodeContents(e); var t = [].filter.call(g.getClientRects(), function (q) { return q.width > 1 && q.height > 1; })[0]; if (!t) return;
      var x = Math.min(Math.max(t.left + Math.min(t.width / 2, 20), 1), W - 2), y = t.top + t.height / 2, top = at(x, y); if (!top || !(e === top || e.contains(top) || top.contains(e))) return;
      var s = getComputedStyle(e), wide = e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0, tall = e.scrollHeight > e.clientHeight + 3 && e.clientHeight > 0;
      if ((wide && /hidden|clip/.test(s.overflowX)) || (tall && /hidden|clip/.test(s.overflowY))) put(s.textOverflow === 'ellipsis' || s.webkitLineClamp !== 'none' ? 'dots' : 'cut', name(e), e.innerText.replace(/\s+/g, ' ').slice(0, 60));
      // (Words scrolled under a bar that is painted over them are not seen there: only what the bar's own place shows.)
      var bare = e === top || e.contains(top);
      if (bare && I.top && t.top < I.top - 3 && t.bottom > 4) put('bar', name(e), 'under the status bar');
      if (bare && I.bottom && !keys && t.bottom > innerHeight - I.bottom + 6 && t.top < innerHeight - 4) put('bar', name(e), 'under the home bar');
      if (e.closest('[disabled], [aria-disabled=true]') || /^(INPUT|TEXTAREA|OPTION)$/.test(e.tagName)) return;
      var fg = rgb(s.color), bg = behind(e); if (!fg || !bg) return; var o = 1; for (var p = e; p && p.nodeType === 1; p = p.parentElement) o *= +getComputedStyle(p).opacity; fg[3] *= o; var a = lum(over(fg, bg)), b = lum(bg), k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), size = parseFloat(s.fontSize), big = size >= 24 || (size >= 18.6 && +s.fontWeight >= 700);
      if (k < (big ? 3 : 4.5) - 0.01) put('pale', name(e), k.toFixed(2) + ' to 1, ' + s.color + ' on rgb(' + bg.slice(0, 3).map(Math.round).join(', ') + ')');
    });
    var list = all.filter(function (e) { return e.matches(CTRL) && !e.disabled; }).map(function (e) { var r = e.getBoundingClientRect(); return { e: e, r: r, x: r.left + r.width / 2, y: r.top + r.height / 2 }; }).filter(function (c) { return visible(c.r) && c.y > 0 && c.y < H && mine(c.e, at(c.x, c.y)); });
    list.forEach(function (c) {
      var e = c.e, r = c.r; if (e.matches('a') && getComputedStyle(e).display === 'inline') return; // (a link in a sentence)
      // (What presses it: its box, or a row or label around it that does the same.)
      var d = MIN / 2 - 1, hit = function (dx, dy) { var x = c.x + dx, y = c.y + dy; return x < 0 || y < 0 || x >= W || y >= H ? true : mine(e, at(x, y)); }, w = r.width >= MIN - 0.5 || (hit(-d, 0) && hit(d, 0)), h = r.height >= MIN - 0.5 || (hit(0, -d) && hit(0, d));
      if (!w || !h) put('small', name(e), Math.round(r.width) + ' by ' + Math.round(r.height));
      if (I.top && c.y < I.top) put('bar', name(e), 'under the status bar'); if (I.bottom && !keys && c.y > innerHeight - I.bottom) put('bar', name(e), 'under the home bar');
    });
    // (Two on different layers are not on each other by mistake: a menu over a page, a list that scrolls under the tabs.)
    var layer = function (e) { for (var p = e; p && p !== D.body; p = p.parentElement) { var s = getComputedStyle(p); if (s.position === 'fixed' || /auto|scroll/.test(s.overflowY) || (s.position === 'absolute' && s.zIndex !== 'auto')) return p; } return D.body; };
    for (var i = 0; i < list.length; i++) for (var j = i + 1; j < list.length; j++) {
      var a = list[i], b = list[j]; if (a.e.contains(b.e) || b.e.contains(a.e) || (a.e.closest('label') && a.e.closest('label') === b.e.closest('label')) || layer(a.e) !== layer(b.e)) continue;
      var x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      // (A button placed on a row on purpose, wholly inside it, is not one: only edges that cross.)
      if (x > 4 && y > 4 && !(x >= Math.min(a.r.width, b.r.width) - 1 && y >= Math.min(a.r.height, b.r.height) - 1)) put('overlap', name(a.e) + ' and ' + name(b.e), Math.round(x) + ' by ' + Math.round(y));
    }
    return out;
  };
  /** Whether a thing can be seen and pressed now: '' or what is wrong. */
  window.__trialClear = function (sel) {
    var e = [].slice.call(D.querySelectorAll(sel)).filter(function (x) { return x.checkVisibility({ checkVisibilityCSS: true }); })[0]; if (!e) return sel + ' is not there';
    var r = e.getBoundingClientRect(), v = window.visualViewport, H = v ? v.offsetTop + v.height : innerHeight, I = window.__trialInsets();
    if (r.top < I.top - 1) return sel + ' is under the status bar'; if (r.bottom > H + 1) return sel + ' is behind the keyboard or below the screen (' + Math.round(r.bottom) + ' of ' + Math.round(H) + ')';
    var t = D.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return t && (e === t || e.contains(t)) ? '' : sel + ' is covered by ' + (t ? name(t) : 'nothing');
  };
})();
