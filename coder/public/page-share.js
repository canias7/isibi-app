// A PAGE'S SHARE BOX (2026-11-30, group B): the people a page is shared with and their roles (viewer, commenter, editor),
// an invite by email or username, and the public link's switch. Opened by its owner from the page at gofarther.dev/page/<link>
// (page-view.js) and from the Pages list (coder.js). `api(path, opts)` calls /api/coder/<path> with the sign-in.
// It has the look of the app's small windows (mate-skills.css, as New skill); its own rows are in page-share.css.
(function () {
  var ROLES = [['viewer', 'Can view'], ['commenter', 'Can comment'], ['editor', 'Can edit']];
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function roleSelect(value) {
    var s = el('select', 'mks-sel gfs-role');
    ROLES.forEach(function (r) { var o = el('option', '', r[1]); o.value = r[0]; if (r[0] === value) o.selected = true; s.appendChild(o); });
    return s;
  }
  var X = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  function open(opts) {
    var link = opts.link, api = opts.api;
    var root = (opts.into || document.getElementById('gfApp') || document.body);
    var wrap = el('div', 'mks-veil is-new gfs-wrap'); wrap.id = 'gfsShare';
    var box = el('div', 'mks-box gfs-box'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Share');
    wrap.appendChild(box); root.appendChild(wrap);
    // (Above a phone's keyboard, and never taller than what is left of the screen.)
    var V = window.visualViewport, fit = function () { wrap.style.setProperty('--mks-kb', Math.max(0, Math.round(window.innerHeight - V.height - V.offsetTop)) + 'px'); wrap.style.setProperty('--mks-h', Math.round(V.height) + 'px'); };
    if (V) { V.addEventListener('resize', fit); V.addEventListener('scroll', fit); fit(); }
    function close() { wrap.remove(); document.removeEventListener('keydown', esc); if (V) { V.removeEventListener('resize', fit); V.removeEventListener('scroll', fit); } }
    function esc(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', esc);
    wrap.addEventListener('click', function (e) { if (e.target === wrap) close(); });
    var data = null, error = '', typed = '', typedRole = 'viewer';
    function paint() {
      var was = box.querySelector('.mks-form'), top = was ? was.scrollTop : 0; box.innerHTML = '';
      var head = el('div', 'mks-dh'); head.appendChild(el('h2', 'gfs-title', 'Share “' + ((data && data.title) || 'page') + '”'));
      var x = el('button', 'mks-r gfs-x'); x.type = 'button'; x.innerHTML = X; x.setAttribute('data-x', ''); x.setAttribute('aria-label', 'Close'); x.onclick = close; head.appendChild(x);
      box.appendChild(head); var body = el('div', 'mks-form'); box.appendChild(body);
      if (!data) {
        body.appendChild(el('p', error ? 'gfs-err' : 'gfs-none', error || 'Loading…'));
        if (error) { var ag = el('button', 'mks-b', 'Try again'); ag.type = 'button'; ag.id = 'gfsAgain'; ag.onclick = function () { error = ''; paint(); reload(); }; body.appendChild(ag); }
        return;
      }
      var form = el('form', 'gfs-invite');
      var whoBox = el('div', 'mks-fd'), who = el('input', 'gfs-who'); who.type = 'text'; who.placeholder = 'Email or username'; who.setAttribute('aria-label', 'Email or username'); who.autocomplete = 'off';
      var role = roleSelect(typedRole);
      // (An address that was refused stays to be put right.)
      who.value = typed; who.oninput = function () { typed = who.value; }; role.onchange = function () { typedRole = role.value; };
      var go = el('button', 'mks-b is-k gfs-go', 'Invite'); go.type = 'submit';
      whoBox.appendChild(who); form.appendChild(whoBox); form.appendChild(role); form.appendChild(go);
      form.onsubmit = function (e) { e.preventDefault(); if (who.value.trim()) change({ who: who.value.trim(), role: role.value }); };
      body.appendChild(form);
      if (error) body.appendChild(el('p', 'gfs-err', error));
      var list = el('div', 'gfs-people');
      var me = el('div', 'gfs-person');
      me.appendChild(el('span', 'gfs-av', 'Y')); var mn = el('span', 'gfs-main'); mn.appendChild(el('b', '', 'You')); mn.appendChild(el('span', '', 'Owner')); me.appendChild(mn);
      list.appendChild(me);
      (data.people || []).forEach(function (p) {
        var row = el('div', 'gfs-person');
        row.appendChild(el('span', 'gfs-av', String(p.name || '?').slice(0, 1).toUpperCase()));
        var m = el('span', 'gfs-main'); m.appendChild(el('b', '', p.name)); m.appendChild(el('span', '', p.email)); row.appendChild(m);
        var s = roleSelect(p.role); s.classList.add('is-s'); s.setAttribute('aria-label', 'Role for ' + p.name); s.onchange = function () { change({ who: p.email, role: s.value }); };
        row.appendChild(s);
        var rm = el('button', 'mks-b is-s gfs-rm', 'Remove'); rm.type = 'button'; rm.onclick = function () { change({ who: p.email, role: '' }); };
        row.appendChild(rm);
        list.appendChild(row);
      });
      body.appendChild(list);
      // (Invite links, 2026-12-07: a link that carries a role; whoever opens it signed in to Coder can accept it. Copy, and
      // Turn off to stop it working.)
      var inv = el('div', 'gfs-invites'); inv.id = 'gfsInvites';
      var mk = el('div', 'gfs-inv-make');
      var irole = roleSelect('viewer'); irole.setAttribute('aria-label', 'Role for the invite link');
      var ibtn = el('button', 'mks-b', 'Create invite link'); ibtn.type = 'button'; ibtn.id = 'gfsMakeInvite';
      ibtn.onclick = function () { change({ invite: irole.value }); };
      mk.appendChild(ibtn); mk.appendChild(irole); inv.appendChild(mk);
      (data.invites || []).forEach(function (v) {
        var row = el('div', 'gfs-inv');
        var ub = el('div', 'mks-fd'), u = el('input', 'gfs-inv-url'); u.type = 'text'; u.readOnly = true; u.value = v.url; u.setAttribute('aria-label', 'Invite link');
        ub.appendChild(u); row.appendChild(ub);
        row.appendChild(el('span', 'gfs-inv-role', (ROLES.filter(function (r) { return r[0] === v.role; })[0] || ['', ''])[1]));
        var c = el('button', 'mks-b is-s gfs-rm', 'Copy'); c.type = 'button';
        c.onclick = function () {
          var d = function (t) { c.textContent = t; setTimeout(function () { c.textContent = 'Copy'; }, 1600); };
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(v.url).then(function () { d('Copied'); }, function () { d('Could not copy'); }); else d('Could not copy');
        };
        var off = el('button', 'mks-b is-s gfs-rm', 'Turn off'); off.type = 'button'; off.onclick = function () { change({ revokeInvite: v.token }); };
        row.appendChild(c); row.appendChild(off);
        inv.appendChild(row);
      });
      body.appendChild(inv);
      var pub = el('label', 'gfs-pub');
      var cb = el('input', 'cd-switch'); cb.type = 'checkbox'; cb.setAttribute('role', 'switch'); cb.checked = !!data.public; cb.onchange = function () { change({ public: cb.checked }); };
      pub.appendChild(cb); pub.appendChild(el('span', '', data.public ? 'Anyone with the link can view' : 'Only the people above can open it'));
      body.appendChild(pub);
      // (Live sharing, 2026-12-01, for a page that calls connectors: off, each viewer's calls use their own connectors; on,
      // "the calls you share run through your account".)
      if (data.connectors) {
        var live = el('label', 'gfs-pub gfs-live');
        var lc = el('input', 'cd-switch'); lc.type = 'checkbox'; lc.setAttribute('role', 'switch'); lc.checked = !!data.liveShare; lc.onchange = function () { change({ liveShare: lc.checked }); };
        live.appendChild(lc); live.appendChild(el('span', '', data.liveShare ? 'Live sharing: connector calls run through your account' : 'Live sharing off: each viewer uses their own connectors'));
        body.appendChild(live);
      }
      // (The shared version, 2026-12-01: "Always share latest version", or "Sharing version N" from a picker.)
      if (data.versions && data.versions.length > 1 && !data.filesBeside) {
        var ver = el('div', 'gfs-ver');
        var al = el('label');
        var vc = el('input', 'cd-switch'); vc.type = 'checkbox'; vc.setAttribute('role', 'switch'); vc.checked = !data.shareVersion;
        vc.onchange = function () { change({ shareVersion: vc.checked ? 'latest' : (data.versions[1] || data.versions[0]).version }); };
        al.appendChild(vc); al.appendChild(el('span', '', 'Always share latest version'));
        ver.appendChild(al);
        if (data.shareVersion) {
          var pick = el('select', 'mks-sel gfs-role gfs-ver-pick'); pick.setAttribute('aria-label', 'Version to share');
          data.versions.forEach(function (v) { var o = el('option', '', 'Sharing version ' + v.version + (v.version === data.version ? ' (latest)' : '') + (v.label ? ' · ' + v.label : '')); o.value = String(v.version); if (v.version === data.shareVersion) o.selected = true; pick.appendChild(o); });
          pick.onchange = function () { change({ shareVersion: Number(pick.value) }); };
          ver.appendChild(pick);
        }
        body.appendChild(ver);
      }
      var foot = el('div', 'mks-end gfs-foot');
      var copy = el('button', 'mks-b', 'Copy link'); copy.type = 'button';
      copy.onclick = function () {
        var done = function (t) { copy.textContent = t; setTimeout(function () { copy.textContent = 'Copy link'; }, 1600); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(data.link).then(function () { done('Copied'); }, function () { done('Could not copy'); }); else done('Could not copy');
      };
      var fin = el('button', 'mks-b is-k gfs-go', 'Done'); fin.type = 'button'; fin.onclick = close;
      foot.appendChild(copy); foot.appendChild(fin); box.appendChild(foot); body.scrollTop = top; // (what was pressed stays where it was)
      if (opts.focus !== false) setTimeout(function () { if (who.isConnected) who.focus({ preventScroll: true }); }, 0);
    }
    function load(r, sent) {
      if (r && r.status === 200 && r.data && r.data.ok) { data = r.data; error = ''; if (sent && sent.who && sent.who === typed.trim()) { typed = ''; typedRole = 'viewer'; } if (opts.onChange) opts.onChange(data); }
      else error = (r && r.data && r.data.error) || 'That did not work. Try again.';
      paint();
    }
    function change(body) { api('page-share/' + link, { method: 'POST', body: JSON.stringify(body) }).then(function (r) { load(r, body); }, lost); }
    function lost() { error = 'Go Farther could not be reached. Check your connection.'; paint(); }
    paint();
    function reload() { if (wrap.isConnected) api('page-share/' + link).then(function (r) { load(r); }, lost); }
    reload();
    // (Live test 6, 2026-12-01: after a Restore the open box reads the page again, so its version picker shows the new one.)
    current = { link: link, reload: reload };
    return { close: close, reload: reload };
  }
  var current = null;
  /** Reads the open share box's page again (after a new version); `link` limits it to that page's box. */
  function refresh(link) { if (current && (!link || current.link === link)) current.reload(); }
  window.GFShare = { open: open, refresh: refresh };
})();
