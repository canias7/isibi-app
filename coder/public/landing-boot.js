// THE FIRST PAGE, DECIDED BEFORE FIRST PAINT (2026-12-25; landing.css, landing.js). Someone signed out, in a browser on the
// website, sees it at once. The desktop app, the phone app, an installed page and split view's pane never do; someone signed in
// never sees it flash by. `window.gfLanding.show('front' | 'signin' | '')` moves between it, the sign-in card and the app.
(function () {
  var d = document.documentElement, APP_TITLE = 'Go Farther · Coder', title = document.title, framed = true;
  try { framed = window.top !== window; } catch (e) { /* another site's frame */ }
  var web = !framed && !/GoFartherDesktop\/|GoFartherApp\//.test(navigator.userAgent) && !window.gofartherDesktop && !(window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  // A phone or a tablet (an iPad says it is a Mac, but Macs have no touch screen): no Mac and Windows downloads there.
  if (web && (/iPhone|iPad|iPod|Android/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1))) d.classList.add('gf-touch');
  // The parts still to come, each by its own switch: the Worker names those that are on in the page's own tag (src/coder-landing.mjs).
  var tag = document.querySelector('meta[name="gf-landing"]'), parts = ((tag && tag.content) || '').split(' ');
  var show = function (to) {
    d.classList.toggle('gf-front', web && to === 'front');
    d.classList.toggle('gf-signin-view', web && to === 'signin');
    document.title = web && to ? title : APP_TITLE;
    if (web && window.gfLandingMoved) window.gfLandingMoved(to);
  };
  window.gfLanding = { web: web, parts: parts, show: show };
  if (!web) { document.title = APP_TITLE; return; }
  d.classList.add('gf-web');
  parts.forEach(function (p) { if (p === 'teams' || p === 'plans') d.classList.add('lp-with-' + p); });
  // Signed in, half way through signing in, or with something to say on the card: app.js decides, and nothing shows until then.
  var wait = /gf_oauth/.test(location.hash);
  try { var s = JSON.parse(localStorage.getItem('gf_session_v1') || 'null'); if (s && s.access_token && s.proof) wait = true; } catch (e) { /* none kept */ }
  try { if (sessionStorage.getItem('gf_signin_again') || sessionStorage.getItem('gf_out_note')) wait = true; } catch (e) { /* private mode */ }
  if (wait) { document.title = APP_TITLE; return; }
  show('front');
  var f = document.createElement('link');
  f.rel = 'preload'; f.as = 'font'; f.type = 'font/woff2'; f.crossOrigin = 'anonymous'; f.href = '/landing/dm-sans.woff2?v=5.3.1';
  document.head.appendChild(f);
})();
