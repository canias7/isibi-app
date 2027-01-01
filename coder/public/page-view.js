// A PAGE'S OWN LINK, THE WRAPPER'S SIDE (owner, 2026-11-30): gofarther.dev/page/<link> shows one page full screen, in its own
// tab. This asks Coder what the link shows (with this browser's sign-in when it has one, so a private page opens for its
// owner and the people it is shared with), then loads the page into a sandboxed frame with no same-origin rights: the page's
// own scripts never run as gofarther.dev, so they cannot read the sign-in kept here.
//
// GROUP B (2026-11-30): the Share box (owner), the Comments side panel (threads on the page or one element, replies, resolve,
// Send to Coder), and the page's live capabilities: the page's bridge (src/coder-artifact-caps.mjs) posts each call here;
// only messages from this frame are answered, only for capabilities the page declares; a device is used only after the
// viewer says yes here, and a connector tool only after the owner allows it once.
(function () {
  var SANDBOX = 'allow-scripts allow-forms allow-popups allow-modals allow-downloads';
  var NOT_THERE = 'This page is private or does not exist.';
  var link = (location.pathname.match(/^\/page\/([A-Za-z0-9]{22})\/?$/) || [])[1] || '';
  var main = document.getElementById('pvMain');
  var titleEl = document.getElementById('pvTitle');
  // Inside the app (a Pages card's preview or the Open in chat window, owner 2026-12-01): no second bar; the window has its own.
  // In its own tab the full bar stays (Comments, Share, Copy link).
  var framed = false; try { framed = window.self !== window.top; } catch (e) { framed = true; }
  if (framed) { var bar = document.querySelector('.pv-bar'); if (bar) bar.style.display = 'none'; }
  var tag = document.getElementById('pvTag');
  var byEl = document.getElementById('pvBy');
  var copy = document.getElementById('pvCopy');
  var shareBtn = document.getElementById('pvShare');
  var commentsBtn = document.getElementById('pvComments');
  var side = document.getElementById('pvSide');
  var liveOff = null, info = {}, frame = null, shownContent = "", headers = {}, threads = [], anchor = null, deviceOk = {}, sideError = '';
  // (What the person is writing in the Comments panel, kept however often it is drawn again: draft, and one reply.)
  var picking = false, draft = '', reply = null, shown = {}, saving = 0, saves = 0, goneBusy = null, asking = Promise.resolve();
  function el(t, c, text) { var e = document.createElement(t); if (c) e.className = c; if (text != null) e.textContent = text; return e; }
  // (`again`: the page may be fine and only could not be reached now, so there is a Try again. No page, no bar for it either:
  // a page deleted or made private while it was open.)
  function none(text, again) {
    main.innerHTML = ''; frame = null;
    var p = el('p', 'pv-none', text || NOT_THERE); p.id = 'pvNone';
    if (again) { var b = el('button', 'pv-copy pv-again', 'Try again'); b.type = 'button'; b.id = 'pvAgain'; b.onclick = function () { b.disabled = true; signIn().then(load); }; p.appendChild(el('br')); p.appendChild(b); }
    main.appendChild(p);
    [copy, commentsBtn, shareBtn, tag, byEl].forEach(function (x) { if (x) x.hidden = true; });
    side.hidden = true; titleEl.textContent = 'Page'; document.title = 'Page · Go Farther';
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
  async function signIn() {
    var h = {}; // (Kept apart until it is ready: another call made meanwhile went out signed out.)
    try {
      if (window.Auth && window.Auth.isSignedIn()) {
        var token = await window.Auth.accessToken();
        if (token) h = { Authorization: 'Bearer ' + token, 'x-coder-proof': window.Auth.proof() };
      }
    } catch (e) { h = {}; }
    headers = h;
  }
  // (Coder's server, with this viewer's sign-in: -> { status, data }.)
  // (The sign-in is asked for each time, 2026-12-22: a token lasts an hour, so on a page left open every comment failed after that.)
  async function api(path, opts) {
    opts = opts || {};
    await signIn();
    var h = Object.assign({}, headers, opts.raw ? { 'content-type': opts.type || 'application/octet-stream' } : opts.body ? { 'content-type': 'application/json' } : {});
    var r = await fetch('/api/coder/' + path, { method: opts.method || 'GET', headers: h, body: opts.body, cache: 'no-store' });
    return { status: r.status, data: await r.json().catch(function () { return {}; }), res: r };
  }
  // (The windows' own styles are dark by this mark, the page's by the device itself.)
  var dark = window.matchMedia('(prefers-color-scheme: dark)'), mark = function () { document.documentElement.dataset.theme = dark.matches ? 'dark' : 'light'; }; mark(); dark.addEventListener('change', mark);
  // ── ASK FIRST (a device, a connector tool) ──
  // (One question at a time, 2026-12-22: a page that asked for two devices at once put one box on top of the other.)
  function askViewer(text, yes, no, off) {
    var turn = asking.then(function () { return off && off() ? false : askNow(text, yes, no); });
    asking = turn.catch(function () {});
    return turn;
  }
  function askNow(text, yes, no) {
    return new Promise(function (ok) {
      // (The app's "Are you sure" window, mate-skills.css. 2026-12-31.)
      var w = el('div', 'mks-veil is-ask pv-ask'); w.id = 'pvAsk';
      var b = el('div', 'mks-box'); b.setAttribute('role', 'dialog'); b.setAttribute('aria-modal', 'true'); b.setAttribute('aria-label', text);
      b.appendChild(el('p', '', text));
      var row = el('div', 'mks-end');
      var n = el('button', 'mks-b', no || 'Don’t allow'); n.type = 'button';
      var y = el('button', 'mks-b is-k', yes || 'Allow'); y.type = 'button';
      n.onclick = function () { w.remove(); ok(false); };
      y.onclick = function () { w.remove(); ok(true); };
      row.appendChild(n); row.appendChild(y); b.appendChild(row); w.appendChild(b); document.body.appendChild(w);
      y.focus();
    });
  }
  var DEVICE_WORDS = { camera: 'your camera', microphone: 'your microphone', location: 'your location', screen: 'your screen', motion: 'your device’s motion sensors' };
  var mcpDenied = false, mcpAsking = {}, mcpNo = {};
  // CONNECTOR ANSWERS CACHED IN THIS BROWSER (2026-12-02; artifacts.md: "Responses are cached in the viewer's browser, so a
  // reopened page renders from the cached responses immediately, then updates with fresh results"). Filed per page and per
  // viewer (info.viewer.key, a one-way name from the server), never in an address; signed-out viewers make no calls, so
  // nothing is kept for them. Storage can be missing or refuse (private window, blocked site data): every read and write is
  // tried and the page works the same without it.
  var MCP_CACHE_MAX = 200 * 1024;
  function mcpQ(args) { return JSON.stringify([String(args.server || ''), String(args.tool || ''), args.input || {}]); }
  function mcpKey(args) {
    var v = info.viewer && info.viewer.signedIn && info.viewer.key;
    if (!v || !/^[a-f0-9]{8,64}$/.test(v)) return '';
    var s = mcpQ(args), h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return 'gfMcp:' + link + ':' + v + ':' + h.toString(36) + ':' + s.length;
  }
  function mcpCached(k, args) {
    if (!k) return undefined;
    try { var raw = localStorage.getItem(k); if (!raw) return undefined; var c = JSON.parse(raw); if (c && c.q === mcpQ(args)) return c.v; } catch (e) {}
    return undefined;
  }
  function mcpKeep(k, args, v) {
    if (!k) return;
    try { var raw = JSON.stringify({ q: mcpQ(args), v: v, at: Date.now() }); if (raw.length <= MCP_CACHE_MAX) localStorage.setItem(k, raw); } catch (e) {}
  }
  var mcpEach = {}; // the tools that always ask
  // (A connector call with a cached answer: that answer goes back at once, and the fresh one follows as an update.)
  async function capCallCached(cap, op, args, onFresh) {
    if (cap !== 'mcp' || op !== 'call' || !args || typeof args !== 'object') return capCall(cap, op, args);
    // (One that always asks: its answer is of that one call, so it is not kept for the next.)
    var k = mcpKey(args), tool = JSON.stringify([args.server, args.tool]), old = mcpEach[tool] ? undefined : mcpCached(k, args);
    var fresh = capCall(cap, op, args).then(function (v) { if (!mcpEach[tool]) mcpKeep(k, args, v); return v; });
    if (old === undefined) return fresh;
    fresh.then(function (v) { onFresh(v); }, function () {});
    return old;
  }
  // ── THE PAGE'S CALLS ──
  async function capCall(cap, op, args) {
    if ((info.caps || []).indexOf(cap) < 0) throw { code: 'not_granted', message: 'This page does not use ' + cap };
    // (The page's own code may list and call; the yes is only the person's, below.)
    if (cap === 'mcp' && op !== 'list' && op !== 'call') throw { code: 'bad_op', message: 'mcp: listTools or callTool' };
    if (cap === 'user') return { signedIn: !!(info.viewer && info.viewer.signedIn), name: (info.viewer && info.viewer.name) || 'Guest', initial: (info.viewer && info.viewer.initial) || '?', role: info.role || '' };
    if (cap === 'device') {
      var kind = args && args.kind;
      if ((info.deviceKinds || []).indexOf(kind) < 0) throw { code: 'not_granted', message: 'This page does not use ' + kind };
      if (deviceOk[kind] === undefined) deviceOk[kind] = askViewer('“' + (info.title || 'This page') + '” wants to use ' + (DEVICE_WORDS[kind] || kind) + '.');
      return { granted: await deviceOk[kind] };
    }
    if (cap === 'assets' && op === 'upload') {
      var blob = args && args.blob;
      if (!(blob instanceof Blob)) throw { code: 'bad_input', message: 'upload takes a file or Blob' };
      var u = await api('page-cap/' + link + '?cap=assets&op=upload&name=' + encodeURIComponent(String(args.name || 'file').slice(0, 120)), { method: 'POST', raw: true, type: blob.type || 'application/octet-stream', body: blob });
      if (u.status !== 200 || !u.data.ok) throw { code: u.data.code || 'error', message: u.data.error || 'The file could not be added.' };
      return u.data.value;
    }
    if (cap === 'artifact' && op === 'publish') args = Object.assign({}, args, { base: info.version });
    var own = cap === 'artifact', r;
    if (own) saving++;
    try { r = await api('page-cap/' + link, { method: 'POST', body: JSON.stringify({ cap: cap, op: op, args: args || {} }) }); if (own && op !== 'version' && r.status === 200 && r.data.ok && r.data.value && r.data.value.version) info.version = r.data.value.version; }
    catch (e) { throw { code: 'offline', message: (info && info.mate ? 'The page' : 'Coder') + ' could not be reached. Check your connection.' }; }
    finally { if (own) { saving--; saves++; } }
    // (Viewers' connectors, 2026-12-01: each viewer is asked before the page's first connector call; "a denial lasts for the
    // rest of that page load. Reloading the page brings the permission ask back.")
    if (cap === 'mcp' && r.data && r.data.code === 'needs_approval') {
      // (`each`: a tool that always asks, 2026-12-29. Every call is its own question; a no is for that tool, until the page is reloaded.)
      var each = r.data.each === true, tool = JSON.stringify([args.server, args.tool]);
      if (each) { mcpEach[tool] = true; try { localStorage.removeItem(mcpKey(args)); } catch (e) {} }
      if (each ? mcpNo[tool] : mcpDenied) throw { code: 'not_granted', message: 'Not allowed' };
      var ask = r.data.error || ('Allow this page to call ' + args.server + ' · ' + args.tool + '?');
      if (!each && !mcpAsking[ask]) mcpAsking[ask] = askViewer(ask);
      var yes = await (each ? askViewer(ask, '', '', function () { return mcpNo[tool]; }) : mcpAsking[ask]); if (!each) delete mcpAsking[ask];
      if (!yes) { if (each) mcpNo[tool] = true; else mcpDenied = true; throw { code: 'not_granted', message: 'Not allowed' }; }
      var ap = await api('page-cap/' + link, { method: 'POST', body: JSON.stringify({ cap: 'mcp', op: 'approve', args: args }) });
      if (ap.status !== 200) throw { code: ap.data.code || 'error', message: ap.data.error || 'Could not allow it.' };
      r = await api('page-cap/' + link, { method: 'POST', body: JSON.stringify({ cap: cap, op: op, args: args || {} }) });
    }
    if (r.status !== 200 || !r.data.ok) throw { code: r.data.code || 'error', message: r.data.error || 'That did not work.', value: r.data.value };
    if (cap === 'assets' && op === 'get') {
      var f = await fetch('/api/coder/page-cap/' + link + '/asset/' + encodeURIComponent(args.id), { headers: headers, cache: 'no-store' });
      if (!f.ok) throw { code: 'not_found', message: 'That file is not there any more.' };
      return Object.assign({}, r.data.value, { blob: await f.blob() });
    }
    if (cap === 'artifact' && op === 'publish') { info.version = r.data.value.version; setTimeout(load, 50); }
    // (A Design page's autosave saves its data and keeps the page open: no reload.)
    if (cap === 'artifact' && op === 'publishData') info.version = r.data.value.version;
    return r.data.value;
  }
  // THE DOWNLOADS CAPABILITY HERE TOO (live test 2026-12-02: the page said "Ready to save: Home.png" and nothing came, here
  // and in the Pages window, which shows this page): a page that declares downloads hands a file up (window.claude.download);
  // a Save button shows for it, and the viewer's click saves it ("The viewer saves it through a download control on
  // the page"). Same rules as the chat's page view (coder.js offerSave): 16 MiB at most, a data: address.
  function offerSave(d) {
    if ((info.caps || []).indexOf('downloads') < 0 || !d || !(d.data instanceof Blob) || d.data.size > 16 * 1024 * 1024) return;
    var name = String(d.name || 'download').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 120) || 'download';
    var b = document.getElementById('pvSave');
    if (!b) { b = el('button', 'pv-copy pv-go pv-save'); b.type = 'button'; b.id = 'pvSave'; b.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:50'; document.body.appendChild(b); }
    b.textContent = 'Save ' + name;
    var href = '', fr = new FileReader();
    fr.onload = function () { href = String(fr.result || '').replace(/^data:[^;,]*/, 'data:' + String(d.type || 'application/octet-stream').replace(/[^\w.+\/-]/g, '').slice(0, 100)); };
    fr.readAsDataURL(d.data);
    b.onclick = function () { if (!href) return; var a = document.createElement('a'); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove(); };
  }
  window.addEventListener('message', function (e) {
    if (!frame || e.source !== frame.contentWindow) return;
    var d = e.data || {};
    if (d.claudeDownload) return offerSave(d.claudeDownload);
    if (d.gfBridge === 'hello') return frame.contentWindow.postMessage({ gfBridge: 'ready', caps: info.caps || [], version: info.version || 1 }, '*');
    // (Only after "Pick an element" was pressed, 2026-12-22: a page could open the Comments panel by itself, over and over.)
    if (d.gfBusy !== undefined) { if (goneBusy) goneBusy(d.gfBusy === true); return; }
    if (d.gfShown) { if (shown.id) { shown.how = String(d.gfShown); paintSide(); } return; }
    if (d.gfPicked) { if (!picking) return; picking = false; anchor = { selector: String(d.gfPicked.selector || '').slice(0, 300), text: String(d.gfPicked.text || '').slice(0, 200) }; openSide(true); return; }
    if (d.gfCap && typeof d.gfCap.id === 'number') {
      var id = d.gfCap.id, w = frame.contentWindow;
      capCallCached(String(d.gfCap.cap || ''), String(d.gfCap.op || ''), d.gfCap.args, function (v) { w.postMessage({ gfCapFresh: { id: id, value: v } }, '*'); }).then(function (v) { w.postMessage({ gfCapReply: { id: id, ok: true, value: v } }, '*'); },
        function (x) { w.postMessage({ gfCapReply: { id: id, ok: false, code: (x && x.code) || 'error', message: (x && x.message) || String(x), value: x && x.value } }, '*'); });
    }
  });
  // ── COMMENTS ──
  var ago = function (ms) { var s = Math.max(0, Math.round((Date.now() - ms) / 1000)); return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + ' min ago' : s < 86400 ? Math.floor(s / 3600) + ' h ago' : new Date(ms).toLocaleDateString(); };
  function oneComment(c) {
    var d = el('div', 'pv-c' + (c.by && c.by.coder ? ' is-coder' : ''));
    d.appendChild(el('b', '', (c.by && c.by.name) || 'Someone')); d.appendChild(el('span', 'pv-at', ago(c.at)));
    d.appendChild(el('p', '', c.text));
    return d;
  }
  async function act(body) {
    var r;
    try { r = await api('page-comments/' + link, { method: 'POST', body: JSON.stringify(body) }); }
    catch (e) { r = { status: 0, data: { error: (info && info.mate ? 'The page' : 'Coder') + ' could not be reached. Check your connection; what you wrote is still here.' } }; }
    if (r.status === 200 && body.op === 'add' && draft === body.text) { draft = ''; anchor = null; }
    if (r.status === 200 && body.op === 'reply' && reply && reply.text === body.text) reply = null;
    sideError = r.status === 200 ? '' : (r.data.error || 'That did not work.');
    if (r.status === 200 && r.data.threads) threads = r.data.threads;
    paintSide();
    return r.status === 200;
  }
  function paintSide() {
    var at = document.activeElement, was = at && at.classList.contains('pv-ta') && side.contains(at) ? { id: at.id, a: at.selectionStart, b: at.selectionEnd } : null;
    var top = document.getElementById('pvThreads'); top = top ? top.scrollTop : 0;
    side.innerHTML = '';
    var h = el('div', 'pv-side-h'); h.appendChild(el('b', '', 'Comments'));
    var x = el('button', 'pv-copy pv-sm', 'Close'); x.type = 'button'; x.onclick = function () { side.hidden = true; }; h.appendChild(x);
    side.appendChild(h);
    var list = el('div', 'pv-list'); list.id = 'pvThreads';
    if (!info.role) list.appendChild(el('p', 'pv-anchor', 'Sign in with an account this page is shared with to see and add comments.'));
    else if (!threads.length) list.appendChild(el('p', 'pv-anchor', 'No comments yet.'));
    var canWrite = info.role === 'owner' || info.role === 'editor' || info.role === 'commenter';
    threads.forEach(function (t) {
      var b = el('div', 'pv-th' + (t.resolved ? ' is-done' : '')); b.dataset.thread = t.id;
      if (t.anchor) { var q = el('div', 'pv-q', '“' + (t.anchor.text || t.anchor.selector) + '”'); q.title = 'Show it on the page'; q.onclick = function () { shown = { id: t.id }; if (frame) frame.contentWindow.postMessage({ gfShow: t.anchor.selector || '', gfText: t.anchor.text || '' }, '*'); }; b.appendChild(q);
        if (shown.id === t.id && (shown.how === 'gone' || shown.how === 'changed')) b.appendChild(el('div', 'pv-anchor', shown.how === 'gone' ? 'This part is no longer on the page.' : 'This part of the page has changed since the comment.')); }
      b.appendChild(oneComment(t));
      (t.replies || []).forEach(function (r) { b.appendChild(oneComment(r)); });
      if (canWrite) {
        var acts = el('div', 'pv-acts');
        var rp = el('button', 'pv-copy pv-sm', 'Reply'); rp.type = 'button';
        var rs = el('button', 'pv-copy pv-sm', t.resolved ? 'Reopen' : 'Resolve'); rs.type = 'button';
        // (Owner and editors only: src/coder-artifact-comments.mjs.)
        var sd = el('button', 'pv-copy pv-sm', (t.sent ? 'Sent to ' : 'Send to ') + (info.mate || 'Coder')); sd.type = 'button'; sd.dataset.send = t.id;
        rs.onclick = function () { act({ op: t.resolved ? 'reopen' : 'resolve', thread: t.id }); };
        sd.onclick = function () { sd.disabled = true; sd.textContent = 'Sending…'; act({ op: 'send', thread: t.id }); };
        rp.onclick = function () {
          if (b.querySelector('.pv-ta')) return;
          reply = { thread: t.id, text: '' }; paintSide();
          var box = document.getElementById('pvReplyText'); if (box) box.focus();
        };
        acts.appendChild(rp); acts.appendChild(rs); if (info.role === 'owner' || info.role === 'editor') acts.appendChild(sd); b.appendChild(acts);
        if (reply && reply.thread === t.id) {
          var ta = el('textarea', 'pv-ta'); ta.id = 'pvReplyText'; ta.placeholder = 'Reply'; ta.setAttribute('aria-label', 'Reply'); ta.value = reply.text;
          ta.oninput = function () { reply = { thread: t.id, text: ta.value }; };
          var go = el('button', 'pv-copy pv-sm pv-go', 'Reply'); go.type = 'button';
          go.onclick = function () { if (ta.value.trim() && !go.disabled) { go.disabled = true; act({ op: 'reply', thread: t.id, text: ta.value }); } };
          b.appendChild(ta);
          if (sideError) b.appendChild(el('p', 'pv-err', sideError));
          b.appendChild(go);
        }
      }
      list.appendChild(b);
    });
    side.appendChild(list);
    if (canWrite) {
      var n = el('div', 'pv-new');
      if (sideError && !reply) n.appendChild(el('p', 'pv-err', sideError));
      var an = el('div', 'pv-anchor', anchor ? 'On: “' + (anchor.text || anchor.selector) + '”' : 'On the whole page');
      var ta = el('textarea', 'pv-ta'); ta.id = 'pvNewText'; ta.placeholder = 'Add a comment'; ta.setAttribute('aria-label', 'Add a comment'); ta.value = draft; ta.oninput = function () { draft = ta.value; };
      var row = el('div', 'pv-row');
      var pick = el('button', 'pv-copy pv-sm', anchor ? 'Whole page' : picking ? 'Click something on the page…' : 'Pick an element'); pick.type = 'button'; pick.id = 'pvPick';
      pick.onclick = function () { if (anchor) anchor = null; else if (frame) { picking = !picking; frame.contentWindow.postMessage({ gfPick: picking }, '*'); } paintSide(); };
      var post = el('button', 'pv-copy pv-sm pv-go', 'Comment'); post.type = 'button'; post.id = 'pvPost';
      post.onclick = function () { if (ta.value.trim() && !post.disabled) { post.disabled = true; act({ op: 'add', text: ta.value, anchor: anchor }); } };
      row.appendChild(pick); row.appendChild(post);
      n.appendChild(an); n.appendChild(ta); n.appendChild(row); side.appendChild(n);
    } else if (sideError) side.appendChild(el('p', 'pv-err', sideError));
    list.scrollTop = top;
    if (was && was.id) { var ba = document.getElementById(was.id); if (ba) { ba.focus(); try { ba.setSelectionRange(was.a, was.b); } catch (e) {} } }
  }
  async function openSide(focus) {
    side.hidden = false; paintSide();
    if (info.role) {
      try { var r = await api('page-comments/' + link); if (r.status === 200) { threads = r.data.threads || []; sideError = ''; } else sideError = r.data.error || 'The comments could not be read. Try again.'; }
      catch (e) { sideError = 'The comments could not be read. Check your connection.'; }
      paintSide();
    }
    if (focus) { var t = document.getElementById('pvNewText'); if (t) t.focus(); }
  }
  // ── THE PAGE ──
  async function load() {
    var r, d = {};
    try { r = await fetch('/api/coder/page-link/' + link, { headers: headers, cache: 'no-store' }); d = await r.json().catch(function () { return {}; }); }
    catch (e) { return none('The page could not be reached. Check your connection.', true); }
    // (Only the server's own "no such page" says so, 2026-12-22: any server failure read "private or does not exist".)
    if (!r.ok && r.status !== 404) return none(d.error || 'The page cannot be opened right now. Try again in a minute.', true);
    if (!r.ok || !d.content) return none();
    show(d);
  }
  function anchorOf() { return /^#[\w.-]{1,80}$/.test(location.hash) ? location.hash : ''; }
  function show(d) {
    info = d;
    var version = versionShown(d);
    paintBar(d);
    main.innerHTML = '';
    frame = el('iframe', 'pv-frame'); frame.id = 'pvFrame';
    frame.setAttribute('sandbox', previewSandbox(version));
    frame.setAttribute('referrerpolicy', 'no-referrer');
    if (d.device && d.device.length) frame.setAttribute('allow', d.device.map(function (f) { return f + ' *'; }).join('; '));
    frame.title = d.title || 'Page';
    // (A view's link, 2026-12-01; the docs: "Each link is the artifact's link with an anchor on the end, such as #overview":
    // the anchor goes on to the page, which routes the view on it.)
    if (liveOff) { liveOff(); liveOff = null; }
    // (A Mate's live page, its owner looking: mate-live.js, on top of all the rest.)
    var inWin = framed && window.name === 'gfPageWin'; // (opened in the chat's window; a small picture of a page never asks)
    if (d.livePage && window.mateLive && (!framed || inWin)) {
      var top = document.querySelector('.pv-bar'); if (inWin) { top = el('div', 'ml-top'); main.appendChild(top); }
      var f0 = frame, at = d.content + anchorOf(), ask = function (b) { return api('projects/gloopy-main/pages', { method: 'POST', body: JSON.stringify(b) }); };
      ask({ open: d.livePage }).then(function (r) { if (frame !== f0) return; if (r.data && r.data.live) liveOff = window.mateLive({ frame: f0, bar: top, id: d.livePage, live: r.data.live, call: ask }); f0.src = at; }, function () { f0.src = at; });
      shownContent = d.content; main.appendChild(frame); return;
    }
    shownContent = d.content;
    frame.src = d.content + anchorOf();
    main.appendChild(frame);
  }
  /** The bar's words and buttons, as the page and this viewer's access are now. */
  function paintBar(d) {
    document.title = (d.title || 'Page') + ' · Go Farther';
    titleEl.textContent = d.title || 'Page';
    tag.textContent = d.public ? 'Public' : d.role && d.role !== 'owner' ? 'Shared with you' : d.shared ? 'Shared' : 'Private';
    tag.title = d.public ? 'Anyone with the link can open it' : d.role && d.role !== 'owner' ? 'Shared with you as ' + d.role : 'Only you and the people you share it with can open it';
    tag.hidden = false;
    // (Who published it, or the label for a viewer who isn't signed in: src/coder-artifacts.mjs pageLinkInfo.)
    if (byEl) { byEl.textContent = d.publisher ? 'By ' + d.publisher : d.unverified || ''; byEl.hidden = !byEl.textContent; }
    copy.hidden = false;
    commentsBtn.hidden = !d.role;
    shareBtn.hidden = d.role !== 'owner';
  }
  // A PREVIEW THAT NEVER FINISHED (2026-12-22). In a phone's app every page shares one thread with the app, so a page whose
  // script loops froze the Pages list, and again each time the app was opened. A small preview (the Pages list, a chat's card)
  // notes that it started and clears the note once it has drawn; one that never cleared it is shown without its scripts until
  // the page changes or opens well on its own.
  var small = framed && !live();
  function live() { try { return !framed || window.frameElement.classList.contains('cd-pwin-frame'); } catch (e) { return !framed; } }
  function previewSandbox(version) {
    var k = 'gfPagePreview:' + link, v = String(version);
    try {
      if (small && localStorage.getItem(k) === v) return SANDBOX.replace('allow-scripts ', '');
      if (small) { localStorage.setItem(k, v); window.addEventListener('pagehide', function () { try { localStorage.removeItem(k); } catch (e) {} }); }
      frame.addEventListener('load', function () { setTimeout(function () { try { localStorage.removeItem(k); } catch (e) {} }, 2500); });
    } catch (e) {}
    return SANDBOX;
  }
  // EVERY OPEN COPY FOLLOWS THE PAGE (2026-12-22; artifacts.md: "Everyone with the page open sees each update live"): while it is
  // looked at, the page is asked for every 8 seconds and when its tab is come back to. A new version is shown in place (not
  // while the person is typing on it), access taken away or a deleted page closes it, and an open Comments panel shows what
  // others wrote. A failed ask changes nothing. Small previews do none of this.
  var LIVE_MS = 8000, looking = false;
  function versionShown(d) { return d.sharedVersion && d.role !== 'owner' && d.role !== 'editor' ? d.sharedVersion : d.version; }
  function typingOnPage() {
    return new Promise(function (ok) {
      if (!frame) return ok(false);
      var t = setTimeout(function () { goneBusy = null; ok(false); }, 1500);
      goneBusy = function (v) { clearTimeout(t); goneBusy = null; ok(v); };
      frame.contentWindow.postMessage({ gfBusy: 1 }, '*');
    });
  }
  async function look() {
    if (looking || !frame || document.hidden || saving) return;
    looking = true;
    try {
      var signedIn = !!headers.Authorization, before = saves, r = await api('page-link/' + link), d = r.data;
      if (!frame || saving || saves !== before || signedIn !== !!headers.Authorization) return;
      if (r.status === 404) return none();
      if (r.status !== 200 || !d.content) return;
      if (versionShown(d) !== versionShown(info)) { if (!(await typingOnPage()) && frame && !saving && saves === before) show(d); }
      else if (d.role !== info.role || !!d.public !== !!info.public || d.title !== info.title) { d.version = info.version; info = d; paintBar(d); if (!side.hidden) paintSide(); }
      if (!side.hidden && info.role) { var c = await api('page-comments/' + link); if (c.status === 200 && JSON.stringify(c.data.threads || []) !== JSON.stringify(threads)) { threads = c.data.threads || []; paintSide(); } }
    } catch (e) { /* the next look */ } finally { looking = false; }
  }
  // (A changed #anchor in an open page tab switches its view too, live test 2026-12-02: the frame gets the new anchor.)
  window.addEventListener('hashchange', function () {
    if (!frame || !shownContent || !/^#[\w.-]{1,80}$/.test(location.hash)) return;
    frame.src = shownContent + location.hash;
  });
  async function run() {
    if (!link) return none();
    await signIn();
    copy.addEventListener('click', function () {
      copyText(info.link || location.href).then(function () { copy.textContent = 'Copied'; }, function () { copy.textContent = 'Could not copy'; });
      setTimeout(function () { copy.textContent = 'Copy link'; }, 1800);
    });
    shareBtn.addEventListener('click', function () { window.GFShare.open({ link: link, api: api, into: document.body, onChange: function (s) { if (!!s.public !== !!info.public) { info.public = s.public; } if (s.link) info.link = s.link; info.shared = Array.isArray(s.people) ? s.people.length > 0 : info.shared; tag.textContent = info.public ? 'Public' : info.role && info.role !== 'owner' ? 'Shared with you' : info.shared ? 'Shared' : 'Private'; } }); });
    commentsBtn.addEventListener('click', function () { if (side.hidden) openSide(false); else side.hidden = true; });
    await load();
    if (!live()) return;
    setInterval(look, LIVE_MS);
    document.addEventListener('visibilitychange', look); window.addEventListener('focus', look);
  }
  run();
})();
