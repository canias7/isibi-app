// THE CONNECTORS OF THE PLUGINS PAGE (2026-12-26; mate-skills.js draws the page round it): the Mates', and Coder's since 2026-12-27. Each has its
// own list, on and off, and permissions: the Mates' calls say ?for=mates (src/coder-mcp.mjs SIDES). What is Coder's alone (GitHub, the connectors
// on this computer, the secret keys' switch, Advanced) is in coder-connectors.js.
//
//   MateConnectors.make({ X, ui, step, unstep, top, alive, note, side })  → { root, open(id), at(), back(), end(), say(note), word }
//     X: what coder.js gives: call, signIn(url), badge, title, urlKey. step/unstep: the page's history. top(): the bar is drawn again.
//     side(api): what another list than the Mates' does its own way, over MATES below.
//
// A sign-in begun here comes back here: at the page's own address with ?connector=… (taken off it below, before anything else reads it), or
// through the app's own link (coder.js signedBack).
(function () {
  'use strict';
  const D = document, W = window, DESK = W.gofartherDesktop || null;
  const FAILED = 'The sign-in did not finish. Try again.', UNREAD = 'Signed in, but its tools could not be read. Press Reconnect in a minute.';
  const NOACCESS = 'You’re signed in, but it says no to this account. Its plan or its administrator may not allow this.'; // (the same words: src/mate-connectors.mjs)
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const svg = (d, n) => '<svg width="' + n + '" height="' + n + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const FIND = svg('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>', 16), DOWN = svg('<path d="M6 9l6 6 6-6"/>', 14);
  const TRUST = 'Only use connectors from developers you trust. Go Farther doesn’t check which tools they offer or whether they change.';
  const phone = () => !!(W.gfPhoneUI && W.gfPhoneUI.on());
  /** A desktop app from before a sign-in could come back to it from the browser (before 0.1.102, 2026-12-30): what is said in place of opening one that
   *  could never finish. "" for any other. */
  const oldApp = () => (DESK && typeof DESK.connectorBack !== 'function' ? 'This version of the app can’t finish a sign-in. Update the app, or connect it at gofarther.dev in your browser: it then shows here too.' : '');

  // ── BACK FROM A SIGN-IN ── the address is the Mates' Connectors from the start, so that page opens.
  let come = null;
  try {
    const q = new URLSearchParams(location.search), how = q.get('connector');
    if (how && q.get('for') === 'mates') {
      come = { how, id: q.get('id') || '', aid: q.get('aid') || '', code: q.get('code') || '', state: q.get('state') || '', iss: q.get('iss') || '', no: q.get('why') || '' };
      history.replaceState(null, '', '/gloopy/plugins/connectors');
    }
  } catch (e) { /* the page opens as it is */ }

  /** The name of an account a sign-in came back with, by its id, from its connector in the list (`c`). */
  const accountOf = (c, aid) => (c && aid && (((c.accounts || []).find((a) => a.id === aid) || {}).name || c.as)) || '';
  /** A sign-in a company has to approve first, or that somebody said no to (src/own-connectors.mjs approvalIn): what is said, with the link for its administrator. */
  const TOGETHER = { 'microsoft-365': 'Outlook, Outlook Calendar, Excel, OneDrive, OneNote and Microsoft To Do' }; // (what one approval is for)
  const toApprove = (how) => { const m = /^(approve|maybe)-([a-z0-9-]+)$/.exec(how || ''), link = m && location.origin + '/api/coder/connectors/approve/' + m[2], all = m && Object.hasOwn(TOGETHER, m[2]) ? TOGETHER[m[2]] : ''; return !m ? '' : m[1] === 'approve' ? 'Your company has to approve Go Farther first. ' + (all ? 'One approval covers ' + all + '. ' : '') + 'Send this link to its administrator: ' + link : 'The sign-in was not finished. If your company has to approve Go Farther first, send this link to its administrator' + (all ? ' (one approval covers ' + all + ')' : '') + ': ' + link; };
  /** A sign-in that ended with another account than was meant, or needs a company's approval: what is said ("" for any other end). `x`: { how or why, account }. */
  /** Not finished, with the short code that says why (src/coder-mcp.mjs signInCode), so it can be told. 2027-01-01. */
  // (Trouble between the service and Go Farther itself isn't the person's, and passes: said so, as pressing again at once would do nothing. 2027-01-01.)
  // (Our own key there has run out, or isn't set: waiting doesn't help.)
  const unfinished = (code) => (/^(?:AADSTS(?:70002\d\d|700016|50033|50196|70012|90033|90055)|nokey|temporarily_unavailable|server_error|http5\d\d|http429|unreached)$/.test(String(code || '')) ? 'The sign-in did not finish: the service isn’t taking Go Farther’s sign-ins right now. Nothing is wrong with your account. ' + (/^(?:AADSTS7000222|nokey)$/.test(code) ? 'This one is ours to put right.' : 'Try again in a few minutes.') : FAILED) + (/^[\w.-]{1,40}$/.test(String(code || '')) ? ' Code: ' + code : '');
  /** Connected, by its name, in the same words for Mates and for Coder (Coder's said only "the connector is ready": not which, of several signed in to one after the other). */
  const signed = (name) => (name || 'The connector') + ' is connected.';
  const wrongOne = (x, name) => { const ap = toApprove(x.how) || toApprove(x.why); if (ap) return ap; const a = x.account ? ' (' + x.account + ')' : '', n = name || 'the service'; return x.how === 'noaccess' || x.noAccess ? (name ? name + ': ' : '') + NOACCESS : x.how === 'unread' || x.unread ? UNREAD : x.how === 'same' || x.why === 'same' ? 'You already have that account' + a + '. To add another one, sign out or switch account in ' + n + ' first.' : x.how === 'other' || x.why === 'other' ? 'You signed in with a different account, so nothing changed' + '. Sign in ' + (x.account ? 'as ' + x.account : 'with the one from before') + ', or open ' + (name || 'the connector') + ' and press “+ Add another account”.' : ''; };

  // WHAT THE TWO LISTS DO DIFFERENTLY. `items()`: rows that are not in the account's list (GitHub, a connector on this computer), before the others; each
  // looks like one of the list, and has `via` for its own calls: { perm(tools), state(off), drop(), sign() }, each answering as call does. `page(c)`:
  // its own opened page. `read()`: read with the list, drawn when it is there.
  const MATES = {
    q: '?for=mates', who: 'Your Mates', me: 'Mate', mine: 'your Mate', lead: 'Connect your Mates to a tool',
    items: () => [], page: () => '', read: () => {}, hidden: () => null, note: () => '', switches: () => '', foot: () => '', press: () => false, picked: () => false,
    local: null, more: () => '', body: () => ({}), end: () => {},
  };
  /** Every list of connectors is from A to Z by the name that is read (2026-12-30); Coder's own GitHub stays first. */
  const AZ = (a, b) => String(a).localeCompare(String(b), undefined, { sensitivity: 'base', numeric: true });
  const typeOf = (c) => c.type || (c.fromPlugin ? 'From GitHub' : c.custom ? 'Custom' : 'Web');

  function make({ X, ui, step, unstep, top, alive, note, side }) {
    // (No answer in time is a failure that is said, and the next press goes on. One that opens a tool's server, `slow`, may take longer.)
    const call = (path, body, method, slow) => X.call('/connectors' + path + S.q, { limit: slow ? 180000 : 30000, ...(body === undefined && !method ? {} : { method: method || 'POST', ...(body === undefined ? {} : { body: JSON.stringify(body) }) }) }).catch(() => null);
    const why = (r, or) => ui.why(r, or), say1 = (t) => { t = String(t); return t.charAt(0).toUpperCase() + t.slice(1); };
    // (One that came with a plugin is called plugin:<plugin>:<name> on the server; its own name is what is read here.)
    const nameOf = (c) => (c.fromPlugin && /^plugin:[^:]*:./.test(c.name) ? c.name.replace(/^plugin:[^:]*:/, '') : c.name);
    const V = { list: null, cat: [], allOff: false, tab: 'yours', q: '', id: '', note: note || '', err: '', busy: '', menu: false, group: '', shut: {}, form: null, saves: 0, last: 0, y: 0 };
    const root = D.createElement('div'); root.className = 'mcx'; if (side) root.dataset.coder = '';
    const S = { ...MATES, ...(side ? side({ V, X, ui, root, alive, draw: () => draw(), tell: (t) => tell(t), noteHTML: () => noteHTML(), shutMenu: (b) => shutMenu(b), again: () => read(), leave: () => leave(), save: (f, or) => save(f, null, '', or) }) : {}) };
    const $ = (s) => root.querySelector(s), own = (id) => (V.list || []).find((c) => c.id === id) || null, one = (id) => S.items().find((c) => c.id === id) || own(id), put = (c) => { V.raw = ''; V.list = V.list.map((y) => (y.id === c.id ? c : y)); };
    const permOf = (t) => (t.perm === 'block' ? 'deny' : t.perm);

    // ── THE LISTS ──
    // (One of its tools wants a permission this sign-in wasn't given: it stays connected, and Reconnect opens a sign-in that asks for it. 2026-12-29.)
    const MORE = 'One of its tools needs a permission you haven’t given it. Press Reconnect to give it.';
    // ("Turn off all connectors" is on, 2026-12-30: one of the account's that works says Off, as one turned off by itself does. What it needs from the person is
    // still said. One on this computer has words of its own: that switch leaves it on.)
    const stopped = (c) => V.allOff && !c.words && stateOf(c)[0] === 'ok', words = (c) => (stopped(c) ? ['off', 'Off'] : stateOf(c));
    const stateOf = (c) => c.words || (c.status !== 'disabled' && !c.teamOff && S.hidden(c)) || (c.teamOff ? ['off', 'Turned off by your team’s admin'] : c.noneOn && !c.disabled ? ['off', 'No account ticked'] : c.status === 'disabled' ? ['off', 'Off'] : c.status === 'ok' ? (c.changes ? ['warn', 'Tools changed'] : (c.accounts || []).some((a) => a.on && a.status === 'auth') ? ['warn', 'Needs sign-in'] : c.needsMore || (c.accounts || []).some((a) => a.on && a.needsMore) ? ['warn', 'Needs more access', MORE] : ['ok', 'Connected']) : c.status === 'auth' ? ['warn', 'Needs sign-in'] : ['warn', 'Not working']);
    const status = (c) => { const [k, t, tip] = words(c), say = tip || (c.status === 'error' && c.error ? say1(c.error) : ''); return '<span class="mcx-st is-' + k + '"' + (say ? ' data-tip="' + esc(say) + '"' : '') + '>' + t + '</span>'; };
    const btn = (c) => c.btn || (c.teamOff ? '' : /^(auth|error)$/.test(c.status) && !c.accounts ? '<button type="button" class="cx-btn' + (c.status === 'auth' ? ' cx-btn-dark' : '') + '" data-cx="sign" data-id="' + esc(c.id) + '"' + (V.busy ? ' disabled' : '') + '>' + (V.busy === c.id ? 'Opening…' : c.status === 'auth' ? 'Sign in' : 'Reconnect') + '</button>' : '<button type="button" class="cx-btn" data-cx="open" data-id="' + esc(c.id) + '" aria-label="Manage ' + esc(nameOf(c)) + '">Manage</button>');
    const badge = (n, logo, own) => X.badge(n, logo, own), badgeOf = (c) => c.mark || badge(nameOf(c), c.logo, c.custom);
    // (One of several under one name in Discover, as Microsoft 365's are, is found by that name here too. 2027-01-01.)
    const suiteOf = (c) => (c.url && (V.cat.find((k) => k.suite && X.urlKey(k.url) === X.urlKey(c.url)) || {}).suite) || '';
    const yours = () => { const q = V.q.trim().toLowerCase(); return [...S.items(), ...(V.list || [])].filter((c) => !q || (c.name + ' ' + c.url + ' ' + suiteOf(c)).toLowerCase().includes(q)).sort((a, b) => (b.id === 'github') - (a.id === 'github') || AZ(nameOf(a), nameOf(b))); };
    const yoursRow = (c) => '<div class="mcx-row' + (c.disabled || c.teamOff || stopped(c) ? ' is-off' : '') + '" data-row="' + esc(c.id) + '"><div class="mcx-n">' + badgeOf(c) + '<span dir="auto">' + esc(nameOf(c)) + (c.accounts ? ' <i>' + c.accounts.length + ' account' + (c.accounts.length > 1 ? 's' : '') + '</i>' : '') + '</span></div><div class="mcx-ty">' + typeOf(c) + '</div>' + status(c) + '<div class="mcx-b">' + btn(c) + '</div></div>';
    /** Discover: each connector once, A to Z. (Two of one company each go by their own name. Several apps under one name, as Microsoft 365 has, stand
     *  together where that name is, 2027-01-01, and are found by it too.) */
    function found() {
      if (!V.cat.done) {
        const n = {}; for (const k of V.cat) n[k.company || k.name] = (n[k.company || k.name] || 0) + 1;
        V.cat = V.cat.map((k) => { const co = k.company || k.name, name = n[co] > 1 ? k.name : co; return { ...k, title: name, hay: [name, k.name, k.group, k.part, k.about, k.suite, k.find].join(' ').toLowerCase() }; }).sort((a, b) => AZ(a.suite || a.title, b.suite || b.title) || AZ(a.title, b.title));
        V.cat.done = true;
      }
      const w = V.q.toLowerCase().split(/\s+/).filter(Boolean); return V.cat.filter((k) => w.every((x) => k.hay.includes(x)));
    }
    function foundRow(k, have) {
      const c = have.get(X.urlKey(k.url)), at = c ? (c.status === 'auth' && !c.teamOff ? btn(c) : status(c.status === 'ok' ? { ...c, changes: null } : c)) : k.teamOff ? '<span class="mcx-st is-off">Turned off by your team’s admin</span>'
        : '<button type="button" class="cx-btn cx-btn-dark" data-cx="connect" data-url="' + esc(k.url) + '" aria-label="Connect ' + esc(k.title) + '"' + (V.busy ? ' disabled' : '') + '>' + (V.busy === k.url ? 'Connecting…' : 'Connect') + '</button>';
      return '<div class="mcx-row' + (k.suite ? ' is-in' : '') + '"><div class="mcx-n">' + badge(k.title, k.logo) + '<span dir="auto">' + esc(k.title) + (k.about ? '<small>' + esc(k.about) + '</small>' : '') + '</span></div><div class="mcx-ty">Web</div><div class="mcx-b">' + at + '</div></div>';
    }
    function rowsHTML() {
      const none = (t) => '<div class="mcx-none">' + t + '</div>', yo = V.tab === 'yours';
      if (!V.list) return V.err ? none(esc(V.err) + '<br><button type="button" class="cx-btn" data-cx="again">Try again</button>') : '<div class="mcx-none phs" role="status">Loading…</div>';
      const l = yo ? yours() : found(), q = esc(V.q.trim());
      if (!l.length) return yo && S.foot() || none(yo ? (V.list.length || S.items().length ? 'No connector matches “' + q + '”.' : 'No connectors yet. Pick one in Discover, or press + Add.') : V.q.trim() ? 'No connector in Discover matches “' + q + '”. With + Add you can connect any tool by its address.' : 'Nothing here yet.');
      const have = new Map(V.list.map((c) => [X.urlKey(c.url), c]));
      return '<div class="mcx-row mcx-head"><div>Connector</div><div>Type</div>' + (yo ? '<div>Status</div>' : '') + '<div></div></div>' + l.map(yo ? yoursRow : (k, i) => (k.suite && (l[i - 1] || {}).suite !== k.suite ? '<h3 class="mcx-suite">' + esc(k.suite) + '</h3>' : '') + foundRow(k, have)).join('') + (yo ? S.foot() : '');
    }
    // (THE + ADD MENU, where there are two kinds to add: `local()` of the other list says why the second can't be, or ''. The Mates have the one kind, and on a phone
    // there is no menu: the window opens at once.)
    const kinds = () => !!S.local && !phone(), menuHTML = () => { const no = S.local(), item = (k, b, s, off) => '<button type="button" role="menuitem" class="cd-mdd-row" data-cx="' + k + '"' + (off ? ' disabled aria-disabled="true"' : '') + '><span><b>' + b + '</b><small>' + s + '</small></span></button>'; return '<div class="cd-mdd gf-menu cx-addmenu" role="menu" aria-label="Add a connector">' + item('custom', 'Custom connector', 'A tool on the internet that isn’t in Discover') + item('local', 'Local connector', no || 'A program or address on this computer', !!no) + '</div>'; };
    const noteHTML = () => '<div class="cx-note" role="status"' + (V.note ? '' : ' hidden') + '>' + esc(V.note) + '</div>';
    const listHTML = () => '<label class="cx-alloff"' + (V.list && (V.list.length || S.items().length) ? '' : ' hidden') + '><input type="checkbox" class="cd-switch" role="switch" data-cx-all' + (V.allOff ? ' checked' : '') + '><span><b>Turn off all connectors</b></span></label>' + S.switches() +
      '<div class="cx-bar"><div class="cx-seg" role="tablist" aria-label="Connectors">' + [['yours', 'Yours'], ['discover', 'Discover']].map(([k, n]) => '<button type="button" role="tab" data-cx-tab="' + k + '" aria-selected="' + (V.tab === k) + '"' + (V.tab === k ? ' class="on"' : ' tabindex="-1"') + '>' + n + '</button>').join('') + '</div>' +
      '<label class="cx-search">' + FIND + '<input type="search" aria-label="Search connectors" placeholder="Search" value="' + esc(V.q) + '" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" maxlength="200"></label>' +
      '<span class="cx-addwrap"><button type="button" class="cx-btn cx-add" data-cx="add"' + (!kinds() ? '' : ' aria-haspopup="menu" aria-expanded="' + V.menu + '"') + '>+ Add</button>' + (V.menu ? menuHTML() : '') + '</span></div>' + noteHTML() + '<div class="mcx-t' + (V.tab === 'yours' ? '' : ' is-found') + '">' + rowsHTML() + '</div>';
    const drawRows = () => { const t = $('.mcx-t'); if (t) t.innerHTML = rowsHTML(); else draw(); };

    // ── MANAGE ──
    const GROUPS = [['read', 'Read-only tools', (t) => t.readOnly], ['write', 'Write/delete tools', (t) => !t.readOnly]];
    const allOne = (l) => ['allow', 'ask', 'deny'].find((p) => l.every((t) => permOf(t) === p)) || '';
    const selHTML = (g, label, l) => W.gfPerm.all({ g, label, now: allOne(l), open: V.group === g });
    const toolHTML = (t, i) => '<li><span class="mcx-tn" dir="auto">' + esc(X.title(t)) + (t.description ? '<span class="cx-info" tabindex="0" role="note" aria-label="' + esc(t.description) + '" data-tip="' + esc(t.description) + '">i</span>' : '') + '</span>' + W.gfPerm.pick({ label: X.title(t), now: permOf(t), name: 'mcx' + i, attrs: 'data-cx-tool="' + esc(t.name) + '"' }) + '</li>';
    function groupHTML(c, [g, label, is]) {
      const l = c.tools.filter(is); if (!l.length) return ''; const shut = !!V.shut[g] && !phone();
      return '<section class="mcx-g gfp-card' + (shut ? ' is-shut' : '') + '" data-g="' + g + '"><div class="mcx-gh"><button type="button" class="mcx-gt" data-cx="fold" data-g="' + g + '" aria-expanded="' + !shut + '">' + DOWN + '<b>' + label + '</b><span class="mcx-c">' + l.length + '</span></button><h3>' + label + '</h3>' + selHTML(g, label, l) + '</div><ul>' + l.map((t) => toolHTML(t, c.tools.indexOf(t))).join('') + '</ul></section>';
    }
    // (By the names a person reads, as in the list below; one that is gone, by its own name in plain words. 2026-12-30: they were the app's code names.)
    const FEW = 5, said = (c, l) => { const few = l.length > FEW + 1 ? l.slice(0, FEW) : l; return few.map((n) => '<bdi>' + esc(X.title(c.tools.find((t) => t.name === n) || { name: n })) + '</bdi>').join(', ') + (l.length > few.length ? ' and ' + (l.length - few.length) + ' more' : ''); };
    // SEVERAL ACCOUNTS OF ONE CONNECTOR (2026-12-27): with one, only the button to add another; from two on they are listed, each with its own Disconnect.
    const addHTML = (c) => (c.more && (c.accounts || c.as || c.status !== 'auth') ? '<button type="button" class="cx-btn" data-cx="another"' + (V.busy ? ' disabled' : '') + '>' + (V.busy === c.id + '+' ? 'Opening…' : '+ Add another account') + '</button>' : '');
    // (THE TICK: this account is used. Without it, it stays connected and nothing uses it.)
    const tickHTML = (a) => '<label class="mcx-tick"><input type="checkbox" data-cx-use="' + esc(a.id) + '" aria-label="Use ' + esc(a.name) + '"' + (a.on ? ' checked' : '') + '></label>';
    const goes = (id) => (V.gone === id ? ' disabled>Disconnecting…' : '>Disconnect'); // (asked for, and the answer not here yet)
    const accountHTML = (c, a) => {
      const [k, t, tip] = a.status === 'ok' && a.needsMore ? ['warn', 'Needs more access', MORE] : a.status === 'ok' ? ['ok', 'Connected'] : a.status === 'auth' ? ['warn', 'Needs sign-in'] : ['warn', 'Not working', a.error];
      return '<li><span class="mcx-an" dir="auto">' + esc(a.name) + '</span>' + tickHTML(a) + '<span class="mcx-st is-' + k + '"' + (tip ? ' data-tip="' + esc(say1(tip)) + '"' : '') + '>' + t + '</span>' + (a.status === 'ok' && !a.needsMore ? '' : '<button type="button" class="cx-btn' + (a.status === 'auth' ? ' cx-btn-dark' : '') + '" data-cx="asign" data-id="' + esc(a.id) + '" aria-label="' + (a.status === 'auth' ? 'Sign in' : 'Reconnect') + ': ' + esc(a.name) + '"' + (V.busy ? ' disabled' : '') + '>' + (V.busy === a.id ? 'Opening…' : a.status === 'auth' ? 'Sign in' : 'Reconnect') + '</button>') +
        '<button type="button" class="cx-btn mcx-dis" data-cx="adrop" data-id="' + esc(a.id) + '" aria-label="Disconnect ' + esc(a.name) + '"' + goes(a.id) + '</button></li>';
    };
    const accountsHTML = (c) => (c.accounts ? '<div class="mcx-ah"><h2>Accounts</h2>' + addHTML(c) + '</div><ul class="mcx-as">' + c.accounts.map((a) => accountHTML(c, a)).join('') + '</ul>' + (c.noneOn ? '<p class="mcx-p mcx-nouse" role="status">No account is ticked, so ' + esc(nameOf(c)) + ' isn’t used. Tick one to use it.</p>' : '') : '');
    function manageHTML(c) {
      const off = !!(c.disabled || c.teamOff), ch = c.changes, dim = off ? ' inert' : '';
      return '<div class="mcx-m' + (off ? ' is-off' : '') + '"><div class="mcx-hd"><div class="mcx-who">' + badgeOf(c) + '<h1 dir="auto" tabindex="-1">' + esc(nameOf(c)) + '</h1></div>' +
        (c.bare ? '' : '<button type="button" class="mks-sw" role="switch" data-cx="flip" aria-checked="' + !off + '" aria-label="' + esc(nameOf(c)) + '"' + (c.teamOff ? ' disabled' : '') + '><span>' + (off ? 'Off' : 'On') + '</span></button>' + (c.accounts ? '' : '<button type="button" class="cx-btn mcx-dis" data-cx="disconnect"' + goes(c.id) + '</button>')) + '</div>' + noteHTML() + S.note(c) +
        '<div class="mcx-dim"' + dim + '>' + (c.about ? '<p class="mcx-p">' + esc(c.about) + '</p>' : '') + (!c.accounts && c.as ? '<p class="mcx-p mcx-as1">Account: <b dir="auto">' + esc(c.as) + '</b></p>' : '') + (!c.accounts && addHTML(c) ? '<div class="mcx-one">' + addHTML(c) + '</div>' : '') +
        (c.teamOff ? '<p class="mcx-p">Turned off by your team’s admin.</p>' : !off && c.status !== 'ok' && !c.accounts ? '<p class="mcx-p mcx-bad"><span class="mcx-st is-warn">' + (c.status === 'auth' ? 'Needs sign-in' : 'Not working' + (c.error ? ': ' + esc(c.error) : '')) + '</span>' + btn(c) + '</p>' : !off && c.needsMore ? '<p class="mcx-p mcx-bad"><span class="mcx-st is-warn">' + MORE + '</span><button type="button" class="cx-btn" data-cx="sign" data-id="' + esc(c.id) + '"' + (V.busy ? ' disabled' : '') + '>' + (V.busy === c.id ? 'Opening…' : 'Reconnect') + '</button></p>' : '') +
        (c.custom ? '<div class="cx-warnbox mcx-say"><b>' + (c.fromPlugin ? 'From GitHub' : 'Custom connector') + '.</b> It isn’t one of the connectors Go Farther checked. Only connect servers you trust: a bad server can hide instructions in its answers to make ' + S.me + ' do things you didn’t ask for, and its tools can change at any time.</div>' : '') +
        (ch ? '<div class="cx-warnbox mcx-say"><b>Its tools changed since you last looked.</b>' + [['New', ch.added], ['Changed', ch.changed], ['Removed', ch.removed]].map(([w, l]) => (l && l.length ? '<br>' + w + ': ' + said(c, l) : '')).join('') + '<button type="button" data-cx="seen">Mark as seen</button></div>' : '') +
        accountsHTML(c) + (c.tools.length ? '<h2>Tool permissions</h2>' + GROUPS.map((g) => groupHTML(c, g)).join('') : '<p class="mcx-p">No tools yet: ' + (c.status === 'ok' ? 'this connector offers none.' : c.status === 'auth' ? 'sign in to see them.' : 'reconnect it to see them.') + '</p>') +
        extra('Prompts', 'Type one as a message, with what it asks for after it.', c.prompts, (x) => [x.command, x.description]) + extra('Resources', 'Put one in a message and it is attached for ' + S.mine + '.', c.resources, (x) => [x.mention, x.name]) + '</div></div>';
    }
    const extra = (h, t, l, of) => ((l || []).length ? '<h2>' + h + '</h2><p class="mcx-p">' + t + '</p><ul class="cx-plist">' + l.map((x) => { const [a, b] = of(x); return '<li><code>' + esc(a) + '</code>' + (b ? ' <span>' + esc(b) + '</span>' : '') + '</li>'; }).join('') + '</ul>' : '');

    // (Drawn again, the keyboard stays where it was.)
    const AT = ['data-cx-use', 'data-cx', 'data-cx-tab', 'data-cx-all', 'data-id', 'data-url', 'data-g', 'data-v'];
    const mark = (e) => { if (!e || !root.contains(e)) return ''; if (e.matches('.cx-search input')) return '.cx-search input'; const t = e.closest('[data-cx-tool]'); return t ? '[data-cx-tool="' + CSS.escape(t.dataset.cxTool) + '"] input:checked' : AT.filter((a) => e.hasAttribute(a)).map((a) => '[' + a + '="' + CSS.escape(e.getAttribute(a)) + '"]').join(''); };
    // (And the tool being looked at stays where it is, when something comes or goes above it.)
    function still(f) {
      const p = root.closest('.cd-page'), y = p ? p.getBoundingClientRect().top : 0, li = p && p.scrollTop > 0 && V.id ? [...root.querySelectorAll('[data-cx-tool]')].find((e) => e.getBoundingClientRect().top >= y) : null, at = li && li.getBoundingClientRect().top; f();
      const n = li && V.id && root.querySelector('[data-cx-tool="' + CSS.escape(li.dataset.cxTool) + '"]'), d = n ? n.getBoundingClientRect().top - at : 0; if (Math.abs(d) >= 1) p.scrollTop += d;
    }
    const draw = () => still(drawn);
    function drawn() {
      if (!V.id) V.group = '';
      const f = mark(D.activeElement), i = D.activeElement && D.activeElement.selectionStart, c = V.id && V.list ? one(V.id) : null;
      if (V.id && V.list && !c) { V.id = ''; unstep(0); top(); }
      root.innerHTML = V.id ? (c ? S.page(c) || manageHTML(c) : '<div class="mcx-none' + (V.err ? '">' : ' phs is-one" role="status">') + (V.err ? esc(V.err) + '<br><button type="button" class="cx-btn" data-cx="again">Try again</button>' : 'Loading…') + '</div>') : listHTML();
      const n = f && $(f); if (n) { n.focus({ preventScroll: true }); if (n.type === 'search' && typeof i === 'number') try { n.setSelectionRange(i, i); } catch (e) { /* none */ } }
    }
    function tell(t) { V.note = t || ''; const n = $('.cx-note'); if (n) still(() => { n.textContent = V.note; n.hidden = !V.note; n.classList.remove('is-far'); }); else draw(); }
    /** What was not saved is said where the person is: scrolled down the tools, over them. */
    const near = () => { const n = $('.cx-note'), p = root.closest('.cd-page'), h = p && p.querySelector('.mks-top'); if (!n || !p || n.hidden) return; const y = p.getBoundingClientRect().top, t = Math.max(0, h ? h.getBoundingClientRect().bottom - y : 0); if (n.getBoundingClientRect().top < y + t) { n.style.top = t + 8 + 'px'; n.classList.add('is-far'); } };

    // ── READING ──
    let reading = null;
    const read = () => (S.read(), reading = reading || (async () => {
      let r, n; do { n = V.saves; r = await call(''); } while (V.saves !== n && r && r.status === 200 && alive()); // (something was saved meanwhile: that answer is an old one)
      reading = null; if (!alive()) return false; V.last = Date.now();
      if (!r || r.status !== 200 || !r.data || !Array.isArray(r.data.connectors)) { V.err = why(r, 'Your connectors could not be loaded.'); if (!V.list) draw(); return false; }
      // (The same as shows: nothing is drawn again under the person's hand. The opened one gone, taken off somewhere else: said.)
      const raw = JSON.stringify(r.data) + V.saves, was = V.id && own(V.id); if (V.list && raw === V.raw) return true; V.raw = raw;
      if (was && !r.data.connectors.some((c) => c.id === V.id)) V.note = nameOf(was) + ' is no longer connected.';
      V.err = ''; V.list = r.data.connectors; V.cb = r.data.callback || ''; V.allOff = r.data.allOff === true; V.cat = Array.isArray(r.data.catalog) ? r.data.catalog.slice() : []; draw(); logoSoon(); return true;
    })());
    // (A custom connector's logo is found a few seconds after it is added: looked for a few times, and put in its place.)
    let soon = false;
    const logoSoon = (n = 0) => {
      if (soon && !n) return; soon = n < 4 && (V.list || []).some((c) => c.logoSoon); if (!soon) return;
      setTimeout(async () => {
        const r = alive() ? await call('') : null; if (!r || !alive()) { soon = false; return; }
        for (const y of (r.status === 200 && r.data && r.data.connectors) || []) { const c = one(y.id); if (!c || !c.logoSoon) continue; c.logoSoon = y.logoSoon; if (!y.logo) continue; c.logo = y.logo; for (const b of root.querySelectorAll('[data-row="' + CSS.escape(c.id) + '"] .cx-badge' + (V.id === c.id ? ', .mcx-who .cx-badge' : ''))) b.outerHTML = badge(c.name, c.logo, c.custom); }
        logoSoon(n + 1);
      }, [2000, 3000, 5000, 8000][n]);
    };
    // CHECKED BY ITSELF when it is opened, the page as it is meanwhile. (Not one that is off, or that waits for its sign-in. `later`: a look, so no sign-in is begun when it turns out to need one. Without a plan nothing is asked of it.)
    const looking = new Set();
    async function look(id) {
      const c = own(id); if (!c || c.disabled || c.teamOff || c.status === 'auth' || looking.has(id) || (window.gfPlan && window.gfPlan.locked && window.gfPlan.locked())) return; looking.add(id);
      const n = V.saves, r = await call('/' + encodeURIComponent(id), { later: true }, '', true); looking.delete(id); if (!alive() || !V.list) return;
      if (r && r.status === 404) return read(); if (!r || r.status !== 200 || !r.data.connector) return;
      if (V.saves !== n) return read(); if (own(id) && JSON.stringify(one(id)) !== JSON.stringify(r.data.connector)) { put(r.data.connector); if (!V.id || V.id === id) draw(); }
    }

    // ── SAVING ── one after the other; the answer of the last one is what shows. One that failed: the page as the server has it, or as it was before (`undo`) when that can't be read either. (One with its own calls has no `id` here: as it was at once, then as it is read.)
    let line = Promise.resolve(), waiting = 0;
    const save = (path, body, id, or, undo) => { V.saves++; waiting++; const go = async () => { const r = await (typeof path === 'function' ? path() : call(path, body)); waiting--; V.saves++; if (!alive()) return r; const ok = r && r.status === 200; if (ok && !waiting && r.data.connector && one(id)) put(r.data.connector); if (!ok) { V.note = why(r, or || 'Not saved. Try again.'); if (undo && !id && !waiting) undo(); if (!(await read()) && undo && id && !waiting) undo(); draw(); near(); } return ok ? r : null; }; return (line = line.then(go, go)); };
    const groups = (c) => { for (const [g, label, is] of GROUPS) { const s = $('.mcx-sb[data-g="' + g + '"]'); if (s) { const f = s.parentNode.contains(D.activeElement); s.parentNode.outerHTML = selHTML(g, label, c.tools.filter(is)); if (f) $('.mcx-sb[data-g="' + g + '"]').focus({ preventScroll: true }); } } };
    const choose = (c, body) => { const p = body.perm, set = [], was = c.tools.map((t) => ({ ...t })), undo = () => { const x = one(c.id); if (x) x.tools = was; }; for (const t of c.tools) if (body.tool ? t.name === body.tool : (body.group === 'read') === !!t.readOnly) { t.perm = p === 'deny' ? 'block' : p; set.push(t); } V.group = ''; groups(c); if (V.note) tell(''); if (c.via) save(() => c.via.perm(set), null, '', '', undo); else save('/' + encodeURIComponent(c.id) + '/perms', { ...body, perm: p === 'deny' ? 'block' : p }, c.id, '', undo); };
    async function flip(c) { const off = !c.disabled, st = c.status; c.disabled = off; c.status = off ? 'disabled' : 'ok'; V.note = ''; draw(); if (await save(c.via ? () => c.via.state(off) : '/' + encodeURIComponent(c.id) + '/state', { disabled: off }, c.via ? '' : c.id, '', () => { const x = one(c.id); if (x) { x.disabled = !off; x.status = st; } })) { if (!waiting) draw(); if (!off) look(c.id); } }
    /** Off here, and maybe not at the service itself: another connector here may be on the same sign-in, so it isn't ended there by itself. */
    const stays = (r, name) => { const s = r.data && r.data.stays; if (!s) return ''; const own = s.other && s.other !== name; return ' ' + name + ' may still list Go Farther as signed in: ' + (own ? s.other : 'another ' + name + ' connection') + ' here may use the same sign-in. To end it there too, remove Go Farther in your ' + name + ' account’s settings, then sign in to ' + (own ? s.other : 'the other one') + ' again.'; };
    async function disconnect(c) {
      const name = nameOf(c); if (V.gone || !(await ui.ask('Disconnect ' + name + '?', S.who + ' won’t be able to use it anymore. Nothing in your ' + name + ' is deleted. You can connect it again later.', 'Disconnect')) || !alive()) return;
      V.gone = c.id; draw(); await line; V.saves++; const r = await (c.via ? c.via.drop() : call('/' + encodeURIComponent(c.id), undefined, 'DELETE')); V.saves++; V.gone = ''; if (!alive()) return;
      if (!r || (r.status !== 200 && r.status !== 404)) { V.note = why(r, name + ' could not be disconnected. Try again.'); return draw(); }
      V.list = V.list.filter((y) => y.id !== c.id); V.note = name + ' is disconnected.' + stays(r, name); if (V.id === c.id) leave(); draw();
    }
    const use = (c, a, on) => { const undo = () => { const x = one(c.id), y = x && (x.accounts || []).find((z) => z.id === a.id); if (y) y.on = !on; }; a.on = on; c.noneOn = !c.accounts.some((y) => y.on); V.note = ''; draw(); save('/' + encodeURIComponent(c.id) + '/accounts/' + encodeURIComponent(a.id) + '/use', { on }, c.id, '', undo).then(() => { if (alive() && !waiting) draw(); }); };
    /** One of its accounts disconnected; the others stay. */
    async function dropAccount(c, a) {
      if (V.gone || !(await ui.ask('Disconnect ' + a.name + '?', S.who + ' won’t be able to use this ' + nameOf(c) + ' account anymore. Nothing in it is deleted. You can add it again later.', 'Disconnect')) || !alive()) return;
      V.gone = a.id; draw(); await line; V.saves++; const r = await call('/' + encodeURIComponent(c.id) + '/accounts/' + encodeURIComponent(a.id), undefined, 'DELETE'); V.saves++; V.gone = ''; if (!alive()) return;
      if (!r || (r.status !== 200 && r.status !== 404)) { V.note = why(r, a.name + ' could not be disconnected. Try again.'); return draw(); }
      V.note = a.name + ' is disconnected.' + stays(r, nameOf(c)); await read();
    }
    /** To the sign-in of another account, or of one it has (`a`). Where the service can't be asked to let them choose, that is said first. */
    async function signAccount(c, a) {
      if (V.busy) return; V.busy = a ? a.id : c.id + '+'; V.note = ''; draw(); V.saves++;
      const r = await call('/' + encodeURIComponent(c.id) + '/accounts' + (a ? '/' + encodeURIComponent(a.id) : ''), {}, '', true); V.saves++; if (!alive()) return;
      if (!r || r.status !== 200 || !r.data.signIn) { V.busy = ''; V.note = why(r, 'Its sign-in couldn’t be opened. Try again in a minute.'); if (r && r.status === 404) await read(); return draw(); }
      if (r.data.tell && !(await ui.ask(a ? 'Sign in as ' + a.name : 'Add another ' + nameOf(c) + ' account', nameOf(c) + ' opens next. If it opens with ' + (a ? 'another account' : 'the account you already have') + ', sign out or switch account there first.', 'Continue'))) { V.busy = ''; if (alive()) draw(); return; }
      if (alive()) done(r);
    }
    const leave = () => { V.id = ''; unstep(0); top(); };

    // ── CONNECTING ──
    /** What the server answered: connected, or its sign-in opened (on the web in this window; an app's page stays, and hears when it is done). */
    function done(r, stay) {
      const c = r.data.connector; V.busy = '';
      if (c && V.list) V.list = own(c.id) ? V.list.map((y) => (y.id === c.id ? c : y)) : [...V.list, c];
      if (r.data.signIn && oldApp()) { V.note = oldApp(); return draw(); }
      if (r.data.signIn) { V.note = W.gfPhone || DESK ? 'Finish signing in in your browser, then come back here.' : 'Opening its sign-in…'; if (!stay) draw(); X.signIn(r.data.signIn); return; }
      if (V.id) { V.note = c.status === 'ok' ? '' : V.note; return draw(); }
      V.tab = 'yours'; V.q = ''; V.note = c.status === 'ok' ? nameOf(c) + ' is connected.' : S.later && c.status === 'auth' ? nameOf(c) + ' is added. Sign in when you need it.' : nameOf(c) + ': ' + (c.error || 'not working'); draw(); logoSoon();
    }
    async function connect(key, path, body, or, via) { if (V.busy) return; const at = mark(D.activeElement), again = () => { draw(); const b = at && $(at), n = D.activeElement; if (b && (!n || n === D.body || root.contains(n) && !n.matches('input'))) b.focus({ preventScroll: true }); }; V.busy = key; V.note = ''; draw(); V.saves++; const r = await (via ? via() : call(path, body, '', true)); V.saves++; if (via && r && r.status === 200) return; V.busy = ''; if (!alive()) return; if (!r || r.status !== 200) { V.note = why(r, or); if (!r || !r.status || r.status === 404) await read(); return again(); } done(r); }
    /** ADD CUSTOM CONNECTOR: a name, its address, Continue. What went wrong is said in the window, with what was typed kept. */
    function form() {
      if (V.form) return; let busy = false;
      const L = ui.layer('is-new mcx-add', 'Add custom connector', ui.head('Add custom connector') + '<form novalidate><div class="mks-form"><p>' + S.lead + ' that isn’t in the list, like your company’s own software or a server you’re building.</p>' +
        '<div class="mks-fd"><label for="mcxName">Name</label><input id="mcxName" placeholder="For example, Company calendar" maxlength="40" autocomplete="off" dir="auto"></div><div class="mks-fd"><label for="mcxUrl">Web address</label><input id="mcxUrl" placeholder="https://mcp.example.com/mcp" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" inputmode="url" maxlength="2000"></div>' + S.more() +
        '<p class="mcx-e" role="alert" hidden></p><p class="mcx-tr">' + TRUST + '</p></div><div class="mks-end"><button type="button" class="mks-b" data-no>Cancel</button><button type="submit" class="mks-b is-k">Continue</button></div></form>', { esc: () => shut(), gone: () => { V.form = null; } });
      const q = (s) => L.box.querySelector(s), go = q('[type=submit]'), err = q('.mcx-e'), url = q('#mcxUrl');
      const shut = () => { if (!V.form) return; L.close(); unstep(0); }, oops = (t) => { busy = false; go.disabled = false; go.textContent = 'Continue'; err.textContent = t; err.hidden = !t; if (t) { url.setAttribute('aria-invalid', 'true'); err.scrollIntoView({ block: 'nearest' }); } };
      V.form = { drop: () => L.close(true) }; step({ at: 'cxnew' });
      q('[data-no]').onclick = q('[data-x]').onclick = shut; L.box.addEventListener('input', () => { err.hidden = true; url.removeAttribute('aria-invalid'); });
      q('form').onsubmit = async (e) => {
        e.preventDefault(); if (busy) return; const u = url.value.trim(); if (!u) { oops('Type its web address.'); return url.focus(); }
        busy = true; err.hidden = true; go.disabled = true; go.textContent = 'Connecting…'; V.saves++; const mine = V.form, r = await call('', { name: q('#mcxName').value.trim(), url: u, ...S.body(L.box) }, '', true); V.saves++;
        if (!alive()) return; if (V.form !== mine) { if (r && r.status === 200) { V.saves++; read(); } return; } // (closed meanwhile: what was made is in the list)
        if (!r || r.status !== 200) { oops(why(r, 'It could not be connected. Try again.')); return; }
        if (r.data.signIn && !W.gfPhone && !DESK) { go.textContent = 'Opening its sign-in…'; return done(r, true); }
        shut(); done(r);
      };
      q('#mcxName').focus({ preventScroll: true });
    }

    // ── BACK FROM THE TOOL'S SIGN-IN ──
    const toList = () => { if (V.form) { V.form.drop(); unstep(0); } if (V.id) leave(); V.busy = ''; V.tab = 'yours'; V.q = ''; };
    /** `x`: { how: connected | finish | failed, id, code, state, iss } from the address, or what coder.js signedBack finished: { how, name }. */
    async function cameBack(x) {
      let name = x.name || '', ok = /^(?:connected|unread|noaccess)$/.test(x.how), id = x.id || '', t = unfinished(x.no), is = ' is connected.';
      toList();
      if (x.how === 'finish') { tell('Finishing the sign-in…'); const r = await W.SigninAgain.finish((path, init) => X.call(path + S.q, init), x); if (!alive()) return; ok = !!r && r.status === 200; if (ok) { id = r.data.id || ''; name = r.data.name || ''; if (r.data.again) is = ' was connected already.'; } else t = (r && r.data && wrongOne(r.data, r.data.name)) || (r && r.data && r.data.code ? unfinished(r.data.code) : why(r, FAILED)); }
      V.saves++; V.note = ''; await read(); if (!alive()) return; const c = id && one(id); tell(ok && (x.how === 'noaccess' || (c && c.status === 'error' && String(c.error || '').startsWith(NOACCESS))) ? wrongOne({ how: 'noaccess' }, (c && c.name) || name) : ok ? ((c && c.name) || name || 'The connector') + (x.how === 'unread' || (c && c.status === 'error') ? ' is signed in, but its tools could not be read. Press Reconnect in a minute.' : is) : wrongOne({ ...x, account: x.account || accountOf(c, x.aid) }, (c && c.name) || name) || t);
    }

    // ── PRESSES ──
    const shutMenu = (back) => { if (V.group) { V.group = ''; const c = one(V.id); if (c) { if (!back && D.activeElement && root.contains(D.activeElement)) D.activeElement.blur(); groups(c); } return; } if (!V.menu) return; V.menu = false; const m = $('.cx-addmenu'), a = $('[data-cx="add"]'); if (m) m.remove(); if (a) { a.setAttribute('aria-expanded', 'false'); if (back) a.focus({ preventScroll: true }); } };
    function open(id, known) { shutMenu(); V.group = ''; if (!V.id) V.y = (root.closest('.cd-page') || {}).scrollTop || 0; V.id = id; V.note = ''; if (!known) step({ at: 'cx', id }); top(); draw(); const p = root.closest('.cd-page'); if (p) p.scrollTop = 0; const h = $('.mcx-hd h1'); if (h) h.focus({ preventScroll: true }); if (V.list) look(id); }
    /** One step back: the menu, the window, the opened connector. True while there was one. (`known`: the history went back already.) */
    function back(known) {
      if (V.menu || V.group) { shutMenu(true); return true; } if (V.form) { V.form.drop(); if (!known) unstep(0); return true; } if (!V.id) return false;
      const was = V.id; V.id = ''; V.note = ''; if (!known) unstep(0); top(); draw(); const p = root.closest('.cd-page'); if (p) p.scrollTop = V.y; const b = $('[data-cx="open"][data-id="' + CSS.escape(was) + '"]'); if (b) b.focus({ preventScroll: true }); return true;
    }
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-cx], [data-cx-tab]'), c = V.id && V.list ? one(V.id) : null;
      if (!b) { const r = e.target.closest('.mcx-row[data-row]'); if (r && !e.target.closest('button')) { const x = one(r.dataset.row); if (x) open(x.id); } return; }
      if (b.dataset.cxTab) { if (b.dataset.cxTab !== V.tab) { V.tab = b.dataset.cxTab; V.note = ''; V.menu = false; draw(); $('[data-cx-tab="' + V.tab + '"]').focus({ preventScroll: true }); } return; }
      const k = b.dataset.cx, id = b.dataset.id;
      if (S.press(k, b, c)) return; if (k === 'open') open(id); else if (k === 'again') { V.err = ''; draw(); read(); } else if (k === 'custom') { shutMenu(true); form(); }
      else if (k === 'add') { if (!kinds()) return form(); if (V.menu) return shutMenu(true); V.menu = true; b.setAttribute('aria-expanded', 'true'); b.insertAdjacentHTML('afterend', menuHTML()); $('.cx-addmenu [role=menuitem]').focus({ preventScroll: true }); }
      else if (k === 'connect') { const x = V.cat.find((y) => y.url === b.dataset.url); if (x) connect(x.url, '', { name: x.name, url: x.url }, x.title + ' could not be connected. Try again.'); }
      else if (k === 'sign') { const x = one(id); if (x) connect(id, '/' + encodeURIComponent(id), {}, nameOf(x) + ' could not be connected. Try again.', x.via && x.via.sign); }
      else if (!c) return; else if (k === 'flip') flip(c); else if (k === 'disconnect') disconnect(c); else if (k === 'another') signAccount(c); else if (k === 'asign' || k === 'adrop') { const a = (c.accounts || []).find((y) => y.id === id); if (a) (k === 'asign' ? signAccount : dropAccount)(c, a); }
      else if (k === 'group') { const g = b.dataset.g, was = V.group; shutMenu(true); if (was !== g) { V.group = g; groups(c); W.gfPerm.menuUp($('.mcx-menu')); } }
      else if (k === 'pick') { const g = b.dataset.g, p = b.dataset.v; if (!p || b.getAttribute('aria-checked') === 'true') return shutMenu(true); choose(c, { group: g, perm: p }); for (const r of root.querySelectorAll('section[data-g="' + g + '"] input[value="' + p + '"]')) r.checked = true; }
      else if (k === 'fold') { const g = b.dataset.g, on = V.shut[g] = !V.shut[g]; b.setAttribute('aria-expanded', String(!on)); b.closest('.mcx-g').classList.toggle('is-shut', on); }
      else if (k === 'seen') { const ch = c.changes; delete c.changes; draw(); save('/' + encodeURIComponent(c.id) + '/state', { seen: true }, c.id, '', () => { const x = one(c.id); if (x) x.changes = ch; }); }
    });
    root.addEventListener('change', async (e) => {
      const t = e.target, c = V.id && V.list ? one(V.id) : null, f = t.closest('[data-cx-tool]'); if (S.picked(t, c)) return;
      if (t.hasAttribute('data-cx-all')) { const on = t.checked; V.allOff = on; drawRows(); const ok = await save('/settings', { allOff: on }, '', '', () => { V.allOff = !on; }); if (!alive() || waiting) return; if (ok) { if (V.allOff !== on) { V.allOff = on; draw(); } S.read(); tell(on ? 'All connectors are off.' : 'Connectors are back on.'); } else draw(); return; }
      if (c && t.hasAttribute('data-cx-use')) { const a = (c.accounts || []).find((y) => y.id === t.dataset.cxUse); if (a) use(c, a, t.checked); return; }
      if (c && f) choose(c, { tool: f.dataset.cxTool, perm: t.value });
    });
    root.addEventListener('input', (e) => { if (e.target.matches('.cx-search input')) { V.q = e.target.value; drawRows(); } });
    root.addEventListener('keydown', (e) => {
      const m = e.target.closest('.cx-addmenu, .mcx-menu');
      if (m) {
        W.gfPerm.menuKey(e, m, () => shutMenu(true));
        return;
      }
      if (e.target.matches('[data-cx-tab]') && /^Arrow(Left|Right)$/.test(e.key)) { e.preventDefault(); $('[data-cx-tab]:not(.on)').click(); }
      if (e.target.matches('.cx-search input') && e.key === 'Escape' && V.q) { e.preventDefault(); e.stopPropagation(); e.target.value = V.q = ''; drawRows(); }
    });
    // (Out of the menu; this window in front again, after a sign-in in the browser say, or a change made in another window; and the page
    // shown again by the browser's Back from a sign-in page.)
    const outside = (e) => { if ((V.menu || V.group) && !(e.target.closest && e.target.closest('.cx-addwrap, .mcx-sel'))) shutMenu(); };
    const online = () => { if (!root.isConnected) return; V.raw = ''; if (V.list) draw(); else { V.err = ''; draw(); } read(); };
    const again = () => { if (root.isConnected && V.list && !waiting && !V.busy && Date.now() - V.last > 5000) read(); }, shown = (e) => { if (e.persisted) { if (V.form) { V.form.drop(); unstep(0); } V.busy = V.note = ''; draw(); read(); } }, closed = () => { V.busy = ''; tell(''); read(); };
    D.addEventListener('pointerdown', outside, true); W.addEventListener('focus', again); W.addEventListener('pageshow', shown); W.addEventListener('gf:signin-closed', closed); W.addEventListener('online', online);
    const end = () => { D.removeEventListener('pointerdown', outside, true); W.removeEventListener('focus', again); W.removeEventListener('pageshow', shown); W.removeEventListener('gf:signin-closed', closed); W.removeEventListener('online', online); if (V.form) V.form.drop(); S.end(); if (now === me) now = null; if (nowCoder === me) nowCoder = null; };

    draw(); const x = side ? null : come; if (!side) come = null; if (x) cameBack(x); else read().then((ok) => { if (ok && V.id) look(V.id); });
    const me = { word: 'Your connectors', root, open, back, end, at: () => V.id, cameBack, say: (t) => { V.note = t; draw(); }, told: (t) => { toList(); V.note = t; draw(); read(); } }; if (side) nowCoder = me; else now = me; return me;
  }
  let now = null, nowCoder = null;
  window.MateConnectors = { make, wrongOne, unfinished, signed, accountOf, oldApp, /** A sign-in finished elsewhere (coder.js signedBack): told on the open page, else when it opens. */ back: (x) => { if (now) now.cameBack(x); else come = x; },
    /** What came of a sign-in, said on Coder's page as it is open; false when it isn't. */ told: (t) => { if (!nowCoder || !nowCoder.root.isConnected) return false; nowCoder.told(t); return true; } };
})();
