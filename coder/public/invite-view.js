// AN INVITE LINK'S PAGE (2026-12-07): gofarther.dev/invite/<token>. Asks Coder what the link invites to, with this browser's
// sign-in, and shows "Accept invite" for that page. Accepting is this click only; then the page opens, and it is on the
// person's Pages page, as when it is shared by name.
(function () {
  var token = (location.pathname.match(/^\/invite\/([A-Za-z0-9]{22})\/?$/) || [])[1] || '';
  var box = document.getElementById('ivBox');
  var ROLE = { viewer: 'view', commenter: 'comment on', editor: 'edit' };
  var headers = {};
  function el(t, c, text) { var e = document.createElement(t); if (c) e.className = c; if (text != null) e.textContent = text; return e; }
  function show(title, text, btns, isErr) {
    box.innerHTML = '';
    box.appendChild(el('h1', '', title));
    box.appendChild(el('p', isErr ? 'iv-err' : '', text));
    (btns || []).forEach(function (b) { box.appendChild(b); box.appendChild(document.createTextNode(' ')); });
  }
  function linkBtn(text, href, go) { var a = el('a', 'iv-btn' + (go ? ' iv-go' : ''), text); a.href = href; return a; }
  async function api(method) {
    var r = await fetch('/api/coder/invite/' + token, { method: method, headers: headers, cache: 'no-store' });
    return { status: r.status, data: await r.json().catch(function () { return {}; }) };
  }
  async function run() {
    if (!token) return show('Invite', 'This invite link is turned off or does not exist.', [], true);
    try {
      if (window.Auth && window.Auth.isSignedIn()) {
        var t = await window.Auth.accessToken();
        if (t) headers = { Authorization: 'Bearer ' + t, 'x-coder-proof': window.Auth.proof() };
      }
    } catch (e) { headers = {}; }
    if (!headers.Authorization) return show('You’ve been invited to a page', 'Sign in to Coder, then open this link again to accept.', [linkBtn('Sign in', '/', true)]);
    var r = await api('GET').catch(function () { return { status: 0, data: {} }; });
    if (r.status !== 200 || !r.data.ok) return show('Invite', r.data.error || 'Coder could not be reached.', [linkBtn('Go to Coder', '/')], true);
    var d = r.data;
    if (d.has) return show('“' + d.title + '”', 'You already have access to this page.', [linkBtn('Open page', d.link, true)]);
    var accept = el('button', 'iv-btn iv-go', 'Accept invite'); accept.type = 'button'; accept.id = 'ivAccept';
    accept.onclick = async function () {
      accept.disabled = true;
      var a = await api('POST').catch(function () { return { status: 0, data: {} }; });
      if (a.status !== 200 || !a.data.ok) { accept.disabled = false; return show('Invite', a.data.error || 'That did not work. Try again.', [accept], true); }
      show('You joined “' + a.data.title + '”', 'It is on your Pages page now.', [linkBtn('Open page', a.data.link, true), linkBtn('Pages', '/pages')]);
    };
    show('“' + d.title + '”', d.owner + ' invited you to ' + (ROLE[d.role] || 'view') + ' this page.', [accept]);
  }
  run();
})();
