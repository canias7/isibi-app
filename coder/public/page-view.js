// A PAGE'S OWN LINK, THE WRAPPER'S SIDE (owner, 2026-11-30): gofarther.dev/page/<link> shows one page full screen, in its own
// tab. This asks Coder what the link shows (with this browser's sign-in when it has one, so a private page opens for its
// owner), then loads the page into a sandboxed frame with no same-origin rights: the page's own scripts never run as
// gofarther.dev, so they cannot read the sign-in kept here.
(function () {
  var SANDBOX = 'allow-scripts allow-forms allow-popups allow-modals allow-downloads';
  var NOT_THERE = 'This page is private or does not exist.';
  var link = (location.pathname.match(/^\/page\/([A-Za-z0-9]{22})\/?$/) || [])[1] || '';
  var main = document.getElementById('pvMain');
  var titleEl = document.getElementById('pvTitle');
  var tag = document.getElementById('pvTag');
  var copy = document.getElementById('pvCopy');
  function none(text) {
    main.innerHTML = '';
    var p = document.createElement('p');
    p.className = 'pv-none'; p.id = 'pvNone';
    p.textContent = text || NOT_THERE;
    main.appendChild(p);
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return new Promise(function (ok, no) {
      var t = document.createElement('textarea');
      t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.appendChild(t); t.select();
      try { document.execCommand('copy') ? ok() : no(new Error('copy')); } catch (e) { no(e); }
      t.remove();
    });
  }
  async function run() {
    if (!link) return none();
    var headers = {};
    try {
      if (window.Auth && window.Auth.isSignedIn()) {
        var token = await window.Auth.accessToken();
        if (token) headers = { Authorization: 'Bearer ' + token, 'x-coder-proof': window.Auth.proof() };
      }
    } catch (e) { headers = {}; }
    var r, d = {};
    try { r = await fetch('/api/coder/page-link/' + link, { headers: headers, cache: 'no-store' }); d = await r.json().catch(function () { return {}; }); }
    catch (e) { return none('The page could not be reached. Check your connection.'); }
    if (!r.ok || !d.content) return none(r.status === 503 ? (d.error || 'The page cannot be opened right now.') : NOT_THERE);
    document.title = (d.title || 'Page') + ' · Go Farther';
    titleEl.textContent = d.title || 'Page';
    tag.textContent = d.public ? 'Public' : 'Private';
    tag.title = d.public ? 'Anyone with the link can open it' : 'Only you can open it';
    tag.hidden = false;
    var url = d.link || location.href;
    copy.hidden = false;
    copy.addEventListener('click', function () {
      copyText(url).then(function () { copy.textContent = 'Copied'; }, function () { copy.textContent = 'Could not copy'; });
      setTimeout(function () { copy.textContent = 'Copy link'; }, 1800);
    });
    main.innerHTML = '';
    var f = document.createElement('iframe');
    f.className = 'pv-frame'; f.id = 'pvFrame';
    f.setAttribute('sandbox', SANDBOX);
    f.setAttribute('referrerpolicy', 'no-referrer');
    f.title = d.title || 'Page';
    f.src = d.content;
    main.appendChild(f);
  }
  run();
})();
