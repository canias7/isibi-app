// THE THEME BEFORE FIRST PAINT (owner, 2026-12-11: "get rid of Match system, have Light and Dark, Light as default").
// The dark sheet loads switched off; it is turned on here, before the page is drawn, only when this device chose Dark.
// An old "Match system" choice, or anything else, counts as Light. The computer's own dark setting is not followed.
(function () {
  var t = null;
  try { t = localStorage.getItem('gf_theme'); if (t !== null && t !== 'light' && t !== 'dark') { localStorage.removeItem('gf_theme'); t = null; } } catch (e) {}
  var link = document.getElementById('gfDarkCss');
  if (t === 'dark' && link) link.media = 'all';
  document.documentElement.dataset.theme = t === 'dark' ? 'dark' : 'light';
})();
