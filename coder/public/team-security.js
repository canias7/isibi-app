// A TEAM'S SECURITY ON THE PAGE (2026-12-25): the two rows under Settings > Security with their steps, what somebody sees when their team
// asks for something more before it opens, and the notice that a second step is about to come off. The server decides everything
// (src/team-secure-routes.mjs, team-sso.mjs); this draws what it said and asks it again.
//
//   gfSecurity.use(call, mount)   the page's own request function (path under /api/coder, options) -> { status, data }, and its page opener
//   gfSecurity.on() / show()      somebody who looks after a team: Settings has Security; it is opened
//   gfSecurity.draw(el, team)     the rows, into the team's Settings (Owner and Admins)
//   gfSecurity.stopped(data)      a call was refused with { place }: true when it is one of these, and shown
//   gfSecurity.notice(reset)      the person's own second step will come off: said on every device, with "Keep it on"
//   gfSecurity.words(w)           why a company's sign-in did not finish
(function () {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const D = window.gofartherDesktop, PHONE = /GoFartherApp\//.test(navigator.userAgent), FROM = D ? 'desktop' : PHONE ? 'phone' : 'web';
  const WORDS = {
    domain: 'Your company signed you in with an address outside the domains your team has proved. Ask your admin.',
    other: 'This company account is not the one your team knows you by. Ask your team’s admin to let the new one in.',
    removed: 'You are not in this team any more. Ask your team’s admin to invite you again.',
    invite: 'You are not in this team yet. Ask your team’s admin to invite you.',
    seat: 'Your team has no free place, and one could not be added. Ask your team’s owner.',
    full: 'Your team is full. Ask your team’s owner.',
    unpaid: 'Your team is read only until its owner pays, so nobody new can join just now.',
    ssooff: 'Company sign-in is switched off for this team. Use an email code instead.',
    gone: 'Company sign-in is switched off for this team. Use an email code instead.',
    refused: 'Your company’s sign-in did not let you in. Try again, or ask your admin.',
    failed: 'Sign-in didn’t finish. Try again.',
    test: 'The test didn’t finish. Check the values on your company’s side, then try again.',
    testdomain: 'It works, but the address it sent is outside the domains your team has proved. Check which email your company’s side sends.',
    testold: 'The set-up changed while you were testing. Test it again.',
  };
  const words = (w) => (Object.prototype.hasOwnProperty.call(WORDS, w) ? WORDS[w] : WORDS.failed);
  let ask = null, box = null, id = '', v = null, failed = '', dlg = null, note = null;
  const st = { at: '', step: 0, busy: '', err: '', ok: '', form: {}, side: 'okta', what: null };
  const when = (t) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const why = (r) => (r.data && typeof r.data.error === 'string' && r.data.error) || (r.status ? 'That didn’t work. Try again.' : 'Go Farther could not be reached. Check your connection.');
  async function call(what, body, team) { if (!ask) return { status: 0 }; try { return (await ask('/team/' + (team || id) + '/security' + (what ? '/' + what : ''), body ? { method: 'POST', body: JSON.stringify(body) } : undefined)) || { status: 0 }; } catch (e) { return { status: 0 }; } }
  const sw = (key, on, label, off) => '<button type="button" class="ts-sw" role="switch" aria-checked="' + !!on + '" aria-label="' + esc(label) + '" data-ts="' + key + '"' + (off || st.busy ? ' disabled' : '') + '></button>';
  const bt = (key, t, cls, off) => '<button type="button" class="ts-bt ' + (cls || '') + '" data-ts="' + key + '"' + (off || st.busy ? ' disabled' : '') + '>' + esc(st.busy === key ? 'One moment…' : t) + '</button>';
  const row = (a, b, c) => '<div class="ts-row"><div class="ts-g"><b>' + a + '</b><small>' + b + '</small></div>' + (c || '') + '</div>';
  const copy = (label, t) => '<div class="ts-lb">' + esc(label) + '<div class="ts-cp"><code class="ts-g">' + esc(t) + '</code><button type="button" class="ts-bt is-sm" data-copy="' + esc(t) + '">Copy</button></div></div>';
  const lines = (tag, xs) => '<' + tag + '>' + xs.map((x) => '<li>' + x + '</li>').join('') + '</' + tag + '>';
  const owner = () => !!v && v.me.role === 'owner';

  // ── The rows in the team's Settings ──
  async function load() { const r = await call(''); if (r.status === 200 && r.data && r.data.ok) { v = r.data; failed = ''; } else failed = why(r); paint(); }
  function paint() { if (box && box.isConnected) rows(); if (dlg && st.at) open(st.at); }
  const has = (p) => p.two === true || (v.sso.on && p.company && !v.mfa.also);
  function rows() {
    if (!v) { box.innerHTML = failed ? '<div class="ts-say" role="alert"><span>' + esc(failed) + '</span>' + bt('again', 'Try again', 'is-sm') + '</div>' : '<div class="ts-say" aria-busy="true">One moment…</div>'; return; }
    const S = v.sso, oks = v.domains.filter((d) => d.ok).map((d) => d.name), n = v.people.filter(has).length, N = v.people.length;
    box.innerHTML =
      row('Company sign-in (SAML SSO)', S.on ? 'On for ' + esc(oks.join(', ')) + (S.need ? '. Everyone uses it' : '') : !v.ready ? 'Not switched on at Go Farther yet' : S.set ? 'Set up, not on yet' : 'People sign in with Google, Microsoft or Okta', bt('sso', S.on ? 'Manage' : S.set || v.domains.length ? 'Go on' : 'Set up')) +
      row('Two-step sign-in for everyone (MFA)', '<button type="button" class="ts-ln" data-ts="who">' + n + ' of ' + N + (N === 1 ? ' person has it' : ' people have it') + '</button>', sw('mfa', v.mfa.on, 'Two-step sign-in for everyone', v.mfa.on && !owner())) +
      row('What happened', 'Changes here, and sign-ins that were refused', '<button type="button" class="ts-ln" data-ts="events">See list</button>') +
      (st.err && !dlg ? '<p class="ts-err" role="alert" style="padding-top:10px">' + esc(st.err) + '</p>' : '');
  }

  // ── Dialogs ──
  let back = null;
  function show(title, body, foot, o) {
    if (!dlg) {
      back = document.activeElement; dlg = document.createElement('div'); dlg.className = 'ts-scr';
      dlg.addEventListener('mousedown', (e) => { if (e.target === dlg && !st.stuck) close(); });
      dlg.addEventListener('click', click); dlg.addEventListener('input', typed); dlg.addEventListener('change', typed); dlg.addEventListener('keydown', keys);
      document.body.appendChild(dlg);
    }
    st.stuck = !!(o && o.stuck);
    const had = dlg.contains(document.activeElement) ? document.activeElement : null, sel = had && (had.name ? '[name="' + had.name + '"]' : had.dataset.ts ? '[data-ts="' + had.dataset.ts + '"]' : ''), top = (dlg.querySelector('.ts-bd') || {}).scrollTop || 0, same = dlg.dataset.t === title;
    dlg.dataset.t = title;
    dlg.innerHTML = '<div class="ts-dlg" role="dialog" aria-modal="true" aria-labelledby="tsT" tabindex="-1"><div class="ts-hd"><h2 id="tsT">' + esc(title) + '</h2>' + (st.stuck ? '' : '<button type="button" class="ts-x" data-ts="close" aria-label="Close"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>') + '</div><div class="ts-bd">' + body + '</div><div class="ts-ft">' + (st.err ? '<p class="ts-err" role="alert">' + esc(st.err) + '</p>' : st.ok ? '<p class="ts-ok" role="status">' + esc(st.ok) + '</p>' : '') + (foot || '') + '</div></div>';
    const to = (same && sel && dlg.querySelector(sel)) || (!same && dlg.querySelector('.ts-bd .ts-in')) || dlg.querySelector('.ts-dlg');
    if (same) dlg.querySelector('.ts-bd').scrollTop = top;
    to.focus({ preventScroll: true });
  }
  function close() { if (!dlg) return; dlg.remove(); dlg = null; st.at = ''; st.err = st.ok = ''; st.form = {}; st.what = null; if (back && back.isConnected) back.focus(); if (box && box.isConnected) rows(); }
  function keys(e) {
    if (e.key === 'Escape' && !st.stuck) { e.stopPropagation(); close(); return; }
    if (e.key === 'Enter' && e.target.classList.contains('ts-in') && e.target.tagName === 'INPUT') { const b = dlg.querySelector('.ts-bt.is-main:not(:disabled)'); if (b) { e.preventDefault(); b.click(); } }
    if (e.key === 'Tab') { const f = [...dlg.querySelectorAll('button:not(:disabled), input, select, a[href]')], a = document.activeElement; if (f.length && (e.shiftKey ? a === f[0] || !f.includes(a) : a === f[f.length - 1])) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } }
  }
  function typed(e) {
    const t = e.target; if (!t.name) return;
    if (t.type === 'file') { const f = t.files && t.files[0]; if (!f) return; if (f.size > 512 * 1024) { st.err = 'That file is too big to be a metadata file.'; open(st.at); return; } f.text().then((x) => { st.form.xml = x; st.form.file = f.name; st.form.link = ''; st.err = ''; open(st.at); }); return; }
    st.form[t.name] = t.value;
    if (t.tagName === 'SELECT' && e.type === 'change' && t.name === 'way') doIt('way', 'sso', { way: t.value });
    if (t.name === 'sure') { const b = dlg.querySelector('[data-ts="cut"]'); if (b) b.disabled = t.value.trim() !== 'DISCONNECT'; }
  }

  const SIDES = {
    okta: ['Okta', ['In Okta’s admin page open <b>Applications</b>, then <b>Create App Integration</b> and <b>SAML 2.0</b>.', 'Paste the answer address as <b>Single sign-on URL</b> and our name as <b>Audience URI (SP Entity ID)</b>.', 'Set <b>Name ID format</b> to <b>EmailAddress</b>, and add an attribute called <b>email</b> with the value <b>user.email</b>.', 'Finish, give your people the app under <b>Assignments</b>, and copy the <b>Metadata URL</b> from the <b>Sign On</b> tab.']],
    entra: ['Microsoft', ['In Microsoft Entra open <b>Enterprise applications</b>, then <b>New application</b> and <b>Create your own application</b>.', 'Open <b>Single sign-on</b>, pick <b>SAML</b>, and paste our name as <b>Identifier (Entity ID)</b> and the answer address as <b>Reply URL</b>.', 'Under <b>Attributes &amp; Claims</b> check there is an <b>email</b> claim with <b>user.mail</b>.', 'Give your people the app under <b>Users and groups</b>, and copy the <b>App Federation Metadata Url</b>.']],
    google: ['Google', ['In Google’s admin page open <b>Apps</b>, <b>Web and mobile apps</b>, then <b>Add app</b> and <b>Add custom SAML app</b>.', 'Press <b>Download metadata</b> and keep the file for the next step.', 'Paste the answer address as <b>ACS URL</b> and our name as <b>Entity ID</b>. Set <b>Name ID format</b> to <b>EMAIL</b>.', 'Add a mapping from <b>Primary email</b> to <b>email</b>, finish, and turn the app <b>ON for everyone</b> under <b>User access</b>.']],
    other: ['Another', ['Make a new SAML 2.0 app for Go Farther on your company’s side.', 'Give it our name and the answer address below.', 'It has to send each person’s email address, as an attribute called <b>email</b>.', 'Copy its metadata link, or download its metadata file.']],
  };
  const stepNow = () => (!v.domains.some((d) => d.ok) ? 0 : !v.sso.set ? 1 : !v.sso.tested ? 3 : 4);
  const outside = () => v.people.filter((p) => p.outside && !p.way);

  const VIEWS = {
    sso() {
      if (v.sso.on && !st.step) return manage();
      if (!v.ready) return show('Company sign-in', '<p>Company sign-in isn’t switched on at Go Farther yet. When it is, you set it up here: your web domain first, then your company’s side, then a test.</p>', bt('close', 'Close'));
      const n = st.step === 9 ? 0 : st.step || stepNow() || 0, F = st.form, bar = '<div class="ts-steps" role="img" aria-label="Step ' + (n + 1) + ' of 5">' + [0, 1, 2, 3, 4].map((i) => '<i class="' + (i <= n ? 'on' : '') + '"></i>').join('') + '</div>', bk = (k) => (v.sso.on ? bt('manage', 'Back') : bt('step' + k, 'Back'));
      if (n === 0) return domains(bar);
      if (n === 1) return show('Set it up on your company’s side', bar + '<div class="ts-tabs" role="group" aria-label="Your company signs in with">' + Object.keys(SIDES).map((k) => '<button type="button" class="ts-bt is-sm" aria-pressed="' + (k === st.side) + '" data-side="' + k + '">' + SIDES[k][0] + '</button>').join('') + '</div>' + lines('ol', SIDES[st.side][1]) + copy('Our name (Entity ID)', v.side.entity) + copy('Answer address (ACS URL)', v.side.acs), bt('step2', 'Next', 'is-main') + bk(9));
      if (n === 2) return show('Connect your company', bar + '<p class="ts-dm">Paste the metadata link from your company’s side. If it only gives you a file, use that.</p><label class="ts-lb">Metadata link<input class="ts-in" name="link" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://" value="' + esc(F.link || '') + '"' + (F.xml ? ' disabled' : '') + '></label><label class="ts-lb">Or its XML file<input class="ts-in" name="file" type="file" accept=".xml,text/xml,application/xml"></label>' + (F.file ? '<p class="ts-dm">' + esc(F.file) + ' <button type="button" class="ts-ln" data-ts="nofile">Remove</button></p>' : ''), bt('connect', 'Connect', 'is-main', false) + bk(1));
      if (n === 3) return show('Test it', bar + '<p>Connected to <b>' + esc(v.sso.host) + '</b>. Sign in there once to check that it works. Nothing changes for your team yet.</p>' + (st.wait ? '<p class="ts-dm" role="status">Finish in your browser, then come back here.</p>' : ''), bt('test', 'Test sign-in', 'is-main') + bk(2));
      return show('It works', bar + '<p>Signed in as <b>' + esc(v.sso.tested ? v.sso.tested.email : '') + '</b> through ' + esc(v.sso.host) + '.</p>' + (owner() ? '<p class="ts-dm">When it is on, people with an address at ' + esc(v.domains.filter((d) => d.ok).map((d) => d.name).join(', ')) + ' can sign in through your company. Whoever runs that sign-in can come in as anybody there, so look after it well.</p>' : '<p class="ts-dm">Only the team’s owner can turn it on.</p>'), (owner() ? bt('on', 'Turn on', 'is-main') : bt('close', 'Done', 'is-main')) + bk(3));
    },
    who() {
      const S = v.sso, also = S.on ? row('Ask people who come in through your company too', 'Off: your company’s own check is enough', sw('also', v.mfa.also, 'Ask people who come in through your company too', v.mfa.also && !owner())) : '';
      show('Who has two-step sign-in', '<div>' + v.people.map((p) => row(esc(p.name), esc(p.email) + (p.reset ? '<br>Comes off ' + esc(when(p.reset.until)) + ', asked by ' + esc(p.reset.by) : ''), '<span class="ts-tag' + (has(p) || p.two === null ? '' : ' is-no') + '">' + (p.two ? 'On' : has(p) ? 'Through the company' : p.two === null ? 'Not seen yet' : 'Not yet') + '</span>' + (p.may && p.reset ? '<button type="button" class="ts-bt is-sm" data-ts="unreset" data-uid="' + esc(p.uid) + '">Keep it on</button>' : p.may && p.two && !p.only ? '<button type="button" class="ts-bt is-sm" data-ts="reset" data-uid="' + esc(p.uid) + '">Lost it?</button>' : ''))).join('') + also + '</div><p class="ts-dm">' + (v.mfa.on ? 'Someone who doesn’t have it sets it up before the team opens for them. Their Personal place stays open.' : 'Turn it on for everyone, and someone who doesn’t have it sets it up before the team opens for them. Their Personal place stays open.') + '</p>', bt('close', 'Done', 'is-main'));
    },
    reset() {
      const p = v.people.find((x) => x.uid === st.what) || {};
      show('Turn off ' + (p.name || 'their') + '’s second step?', '<p>For someone who lost their phone. It also guards their Personal place, so:</p>' + lines('ul', ['It comes off in ' + v.resetHours + ' hours, the next time they sign in with a code from their email.', 'They are told now, and can stop it.', 'They are signed out everywhere, and set up a new one before the team opens again.']) + (v.sso.on ? '<p class="ts-dm">If they have their company’s sign-in, they can use that now and don’t need this.</p>' : ''), bt('resetgo', 'Turn it off in ' + v.resetHours + ' hours', 'is-main') + bt('who', 'Cancel'));
    },
    events() {
      show('What happened', v.events.length ? '<div>' + v.events.map((e) => row(esc(said(e)), esc(when(e.at)) + (e.n > 1 ? ' · ' + e.n + ' times' : ''))).join('') + '</div>' : '<p class="ts-dm">Nothing yet. Changes to these settings, sign-ins that were refused and resets are listed here.</p>', bt('close', 'Done', 'is-main'));
    },
    need() {
      const out = outside();
      show('Everyone uses company sign-in?', '<p>From now on the team opens only after your company’s sign-in, every 12 hours. Personal places are not touched.</p>' + (out.length ? '<p>These people have no address at your company, so <b>the team closes for them</b>:</p>' + lines('ul', out.slice(0, 12).map((p) => esc(p.name + ', ' + p.email)).concat(out.length > 12 ? ['and ' + (out.length - 12) + ' more'] : [])) : '') + '<p class="ts-dm">You can always get back in with an email code and your second step' + (v.sso.wayName ? ', and so can ' + esc(v.sso.wayName) : '') + '.</p>', bt('needgo', 'Turn on', 'is-main') + bt('manage', 'Cancel'));
    },
    join() {
      show('Let people join by themselves?', '<p>Anyone your company lets in with an address at ' + esc(v.domains.filter((d) => d.ok).map((d) => d.name).join(', ')) + ' joins as a Member the first time they sign in, without an invite.</p><p><b>' + (v.joinPrice ? 'Each new person can add ' + esc(v.joinPrice) + ' to your bill' : 'Each new person takes a seat') + '</b>, when there is no free Standard seat, up to 100 people in the team.</p><p class="ts-dm">Someone you removed doesn’t come back this way.</p>', bt('joingo', 'Turn on', 'is-main') + bt('manage', 'Cancel'));
    },
    cut() {
      show('Disconnect company sign-in?', lines('ul', ['Everyone who is in through the company is signed out now.', 'They sign in with a code sent to their email instead, and their work in the team is as they left it.', 'To use it again, you set it up from the start.']) + '<label class="ts-lb">Type DISCONNECT<input class="ts-in" name="sure" autocomplete="off" autocapitalize="characters" value="' + esc(st.form.sure || '') + '"></label>', bt('cut', 'Disconnect', 'is-main', (st.form.sure || '').trim() !== 'DISCONNECT') + bt('manage', 'Cancel'));
    },
  };
  function domains(bar) {
    const list = v.domains, oks = list.filter((d) => d.ok), wait = list.filter((d) => !d.ok);
    show('Prove your company’s web domain', (bar || '') + '<p class="ts-dm">So nobody else can sign people in with your company’s addresses.</p>' +
      oks.map((d) => row(esc(d.name), 'Proved', '<button type="button" class="ts-ln" data-ts="drop" data-name="' + esc(d.name) + '">Remove</button>')).join('') +
      wait.map((d) => '<div class="ts-lb" style="gap:12px"><b style="color:var(--ts-tx)">' + esc(d.name) + '</b><span>Where your domain is managed (its DNS settings), add a <b>TXT</b> record for <b>@</b> or the domain itself, with this value:</span><div class="ts-cp"><code class="ts-g">' + esc(v.txt + d.token) + '</code><button type="button" class="ts-bt is-sm" data-copy="' + esc(v.txt + d.token) + '">Copy</button></div><div>' + '<button type="button" class="ts-bt is-sm" data-ts="check" data-name="' + esc(d.name) + '"' + (st.busy ? ' disabled' : '') + '>' + (st.busy === 'check' ? 'Looking…' : 'Check now') + '</button> &nbsp;<button type="button" class="ts-ln" data-ts="drop" data-name="' + esc(d.name) + '">Remove</button></div></div>').join('') +
      (wait.length ? '' : '<label class="ts-lb">' + (oks.length ? 'Another domain' : 'Web domain') + '<input class="ts-in" name="domain" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sunnyshop.com" value="' + esc(st.form.domain || '') + '"></label>'),
      (wait.length ? '' : bt('add', 'Add', oks.length ? '' : 'is-main')) + (oks.length ? (v.sso.on ? bt('manage', 'Done', 'is-main') : bt('step1', 'Next', 'is-main')) : ''));
  }
  function manage() {
    const S = v.sso, me = owner(), ways = v.people.filter((p) => p.role !== 'owner' && !p.only);
    show('Company sign-in', '<div>' +
      row('On', 'People at ' + esc(v.domains.filter((d) => d.ok).map((d) => d.name).join(', ')) + ' can sign in through ' + esc(S.host), sw('off', true, 'Company sign-in', !me)) +
      row('Everyone uses it', 'The team opens only after company sign-in', sw('need', S.need, 'Everyone uses company sign-in', !me)) +
      row('New people join by themselves', S.join ? (v.joinPrice ? 'On. Each can add ' + esc(v.joinPrice) + ' to your bill' : 'On. Each takes a seat') : 'Off: only people you invite', sw('join', S.join, 'New people join by themselves', !me)) +
      row('Way back in', 'You, and one more person if you like, can use an email code and a second step', '<select class="ts-pick" name="way" aria-label="One more way back in" style="width:auto;max-width:170px"' + (me && !st.busy ? '' : ' disabled') + '><option value="">Only ' + (me ? 'me' : 'the owner') + '</option>' + ways.map((p) => '<option value="' + esc(p.uid) + '"' + (S.way === p.uid ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('') + '</select>') +
      row('Domains', esc(v.domains.map((d) => d.name + (d.ok ? '' : ' (not proved yet)')).join(', ')), bt('step9', 'Change', 'is-sm')) +
      row('Connection', esc(S.host) + (S.tested ? ', tested ' + esc(when(S.tested.at)) : ', changed since it was tested'), S.tested || !me ? bt('step2', 'Update', 'is-sm', !me) : bt('test', 'Test', 'is-sm')) +
      '</div>' + copy('A link for your company’s app page, that signs people in', v.start), (me ? '<button type="button" class="ts-ln is-bad" data-ts="cutask">Disconnect</button>' : '<span class="ts-dm">Only the team’s owner can change this.</span>') + '<span style="flex:1"></span>' + bt('close', 'Done', 'is-main'));
  }
  function open(at) { st.at = at; VIEWS[at](); }
  const go = (at, step) => { st.err = st.ok = ''; st.step = step || 0; if (at === 'sso' && step === 9) { st.step = 0; st.at = 'sso'; return st.on9 = true, domainsOpen(); } open(at); };
  function domainsOpen() { VIEWS.dom = () => domains(''); open('dom'); }

  const EV = {
    mfa_on: (e) => e.by + ' turned on two-step sign-in for everyone', mfa_off: (e) => e.by + ' turned off two-step sign-in for everyone', also_on: (e) => e.by + ' asked for it after company sign-in too', also_off: (e) => e.by + ' made company sign-in enough by itself',
    domain_ok: (e) => e.by + ' proved ' + e.d, domain_drop: (e) => e.by + ' removed ' + e.d, sso_set: (e) => e.by + ' connected ' + (e.d || 'a company sign-in'), sso_test: (e) => e.by + ' tested company sign-in',
    sso_on_1: (e) => e.by + ' turned on company sign-in', sso_on_0: (e) => e.by + ' turned off company sign-in', sso_need_1: (e) => e.by + ' made everyone use company sign-in', sso_need_0: (e) => e.by + ' made company sign-in a choice', sso_join_1: (e) => e.by + ' let people join by themselves', sso_join_0: (e) => e.by + ' went back to invited people only',
    sso_way: (e) => (e.to ? e.by + ' gave ' + e.to + ' a way back in' : e.by + ' took back the second way back in'), sso_gone: (e) => e.by + ' disconnected company sign-in', linked: (e) => e.to + ' signed in through the company for the first time', joined: (e) => e.to + ' joined through the company', mailed: (e) => e.to + ' signed in with an email code again', unlink: (e) => e.by + ' let a new company account in for ' + e.to,
    reset_ask: (e) => e.by + ' asked to turn off ' + e.to + '’s second step', reset_stop: (e) => e.to + '’s second step stays on' + (e.by && e.by !== e.to ? ' (' + e.by + ')' : ''), reset_done: (e) => e.to + '’s second step was turned off',
    no_domain: (e) => 'Refused: ' + (e.d || 'an address') + ' is outside your domains', no_other: (e) => 'Refused: ' + e.d + ' came with another company account than ' + (e.to || 'before'), no_removed: (e) => 'Refused: ' + e.d + ' was removed from the team', no_invite: (e) => 'Refused: ' + e.d + ' was not invited', no_seat: (e) => 'Refused: no free seat for ' + e.d, no_full: (e) => 'Refused: the team is full, for ' + e.d,
  };
  const said = (e) => (EV[e.k] ? EV[e.k]({ ...e, by: e.by || 'Somebody', to: e.to || '' }) : 'Something changed');

  /** One thing asked of the server; the answer is the whole page's news. `then`: where to go when it worked. */
  async function doIt(key, what, body, then) {
    if (st.busy) return; st.busy = key; st.err = st.ok = ''; if (dlg) paint(); else rows();
    const r = await call(what, body);
    st.busy = '';
    if (r.status === 200 && r.data && r.data.ok) { v = r.data; if (then) then(r.data); }
    else if (!(r.data && r.data.place)) st.err = why(r);
    paint();
  }
  /** To the company's sign-in: this page goes there and comes back; the apps open it beside them. */
  async function leave(team, test) {
    st.busy = 'test'; st.err = ''; if (st.at) paint();
    const r = await call('go', { from: FROM, test: !!test }, team);
    st.busy = '';
    const to = r.data && r.data.url;
    if (r.status !== 200 || !/^https:\/\//.test(to || '')) { st.err = why(r); return false; }
    try { sessionStorage.setItem('gf_ts_back', location.pathname); } catch (e) { /* back at the start */ }
    if (FROM === 'web') { location.assign(to); return true; }
    const B = PHONE && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Browser;
    if (B && B.open) B.open({ url: to }); else window.open(to, '_blank', 'noopener');
    st.wait = true; return true;
  }
  function click(e) {
    const c = e.target.closest('[data-copy]'), s = e.target.closest('[data-side]'), b = e.target.closest('[data-ts]');
    if (c) { navigator.clipboard.writeText(c.dataset.copy).then(() => { c.textContent = 'Copied'; setTimeout(() => { c.textContent = 'Copy'; }, 1500); }, () => { getSelection().selectAllChildren(c.previousElementSibling); }); return; }
    if (s) { st.side = s.dataset.side; open('sso'); return; }
    if (!b || b.disabled) return;
    const k = b.dataset.ts, F = st.form;
    if (STOP[k]) return void STOP[k]();
    const ACT = {
      again: () => { failed = ''; rows(); load(); }, close, sso: () => go('sso'), who: () => go('who'), events: () => go('events'), manage: () => go('sso'),
      mfa: () => { const on = !v.mfa.on; doIt('mfa', 'mfa', { on }, () => { if (on && v.people.some((p) => !has(p))) go('who'); }); },
      also: () => doIt('also', 'mfa', { also: !v.mfa.also }),
      reset: () => { st.what = b.dataset.uid; go('reset'); }, resetgo: () => doIt('resetgo', 'reset', { uid: st.what }, (d) => { go('who'); st.ok = d.told ? 'They were told by email too.' : 'Tell them yourself too: an email could not be sent.'; }), unreset: () => doIt('unreset', 'reset', { uid: b.dataset.uid, stop: true }),
      add: () => doIt('add', 'domain', { name: F.domain || '' }, () => { F.domain = ''; }), check: () => doIt('check', 'domain/check', { name: b.dataset.name }, () => { st.ok = b.dataset.name + ' is proved.'; }), drop: () => doIt('drop', 'domain/drop', { name: b.dataset.name }),
      step1: () => go('sso', 1), step2: () => go('sso', 2), step3: () => go('sso', 3), step9: () => (v.sso.on ? domainsOpen() : go('sso', 9)),
      nofile: () => { delete F.xml; delete F.file; open('sso'); },
      connect: () => doIt('connect', 'connect', F.xml ? { xml: F.xml } : { link: F.link || '' }, () => { st.form = {}; st.wait = false; st.step = v.sso.on ? 0 : 3; }),
      test: () => leave(id, true).then(() => paint()),
      on: () => doIt('on', 'sso', { on: true }, () => { st.step = 0; st.ok = 'Company sign-in is on.'; }), off: () => doIt('off', 'sso', { on: false }, () => { st.step = 0; }),
      need: () => (v.sso.need ? doIt('need', 'sso', { need: false }) : go('need')), needgo: () => doIt('needgo', 'sso', { need: true }, () => go('sso')),
      join: () => (v.sso.join ? doIt('join', 'sso', { join: false }) : go('join')), joingo: () => doIt('joingo', 'sso', { join: true }, () => go('sso')),
      cutask: () => go('cut'), cut: () => doIt('cut', 'disconnect', { sure: (F.sure || '').trim() }, () => { close(); }),
    };
    if (ACT[k]) ACT[k]();
  }
  VIEWS.dom = () => domains('');

  // ── What somebody sees when the team wants something more ──
  let stop = null, tf = null;
  const TF = () => (D && D.one && D.one.twoFactorEnroll ? { enroll: () => D.one.twoFactorEnroll(), enable: (f, c) => D.one.twoFactorEnable(f, c) } : (window.Auth && window.Auth.twoFactor) || null);
  function stopped(d) {
    if (!d || !['sso', 'ssooff', 'mfa', 'personal'].includes(d.place)) return false;
    if (stop && stop.place === d.place && dlg) return true;
    stop = { ...d }; st.err = stop.said || ''; drawStop(); return true;
  }
  const personal = () => (window.gfTeams && window.gfTeams.personal ? bt('s_me', 'Go to Personal') : '');
  function drawStop() {
    const n = stop.teamName || 'Your team';
    st.at = 'stop';
    if (stop.place === 'sso') return show(n + ' uses company sign-in', '<p>Sign in through your company to open the team. It lasts 12 hours.</p><p class="ts-dm">Your Personal place stays open.</p>' + (st.wait ? '<p class="ts-dm" role="status">Finish in your browser, then come back here.</p>' : ''), (st.wait ? bt('s_again', 'I’m done', 'is-main') : bt('s_sso', 'Continue to your company', 'is-main')) + (personal() || bt('s_out', 'Sign out')), { stuck: true });
    if (stop.place !== 'mfa') return show(stop.place === 'personal' ? 'This is for your Personal place' : 'Company sign-in is off', '<p>' + esc(stop.error) + '</p>', bt('s_out', 'Sign out', 'is-main') + (stop.place === 'personal' ? bt('close', 'Back to the team') : ''), { stuck: stop.place !== 'personal' });
    const t = TF();
    if (!t || !tf) return show(n + ' asks for two-step sign-in', '<p>When you sign in, you also enter a code from an app on your phone. Set it up once to open the team.</p><p class="ts-dm">You need an authenticator app, such as Google Authenticator, Microsoft Authenticator or 1Password. Your Personal place stays open.</p>', (t ? bt('s_tf', 'Set it up', 'is-main') : '<p class="ts-dm">Set it up under Settings, Profile.</p>') + (personal() || bt('s_out', 'Sign out')), { stuck: true });
    show('Scan this with your authenticator app', '<img class="ts-qr" alt="The code to scan" src="' + esc(tf.qr) + '">' + copy('Or type this key', tf.secret) + '<label class="ts-lb">The 6-digit code it shows<input class="ts-in" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" value="' + esc(st.form.code || '') + '"></label>', bt('s_code', 'Turn on', 'is-main') + bt('s_nottf', 'Back'), { stuck: true });
  }
  VIEWS.stop = drawStop;
  const STOP = {
    s_sso: () => leave(stop.team).then(() => { if (stop) drawStop(); }),
    s_again: async () => { st.busy = 's_again'; drawStop(); const r = await call('mine', null, stop.team); st.busy = ''; st.wait = false; if (r.status === 200) location.reload(); else { st.err = why(r); drawStop(); } },
    s_me: () => { stop = null; close(); window.gfTeams.personal(); },
    s_out: () => { if (window.gfSignOut) window.gfSignOut(); },
    s_nottf: () => { tf = null; st.err = ''; drawStop(); },
    s_tf: async () => { st.busy = 's_tf'; st.err = ''; drawStop(); const r = await Promise.resolve(TF().enroll()).catch(() => null); st.busy = ''; if (r && r.qr) { tf = r; st.form.code = ''; } else st.err = (r && r.error) || 'That didn’t work. Try again.'; drawStop(); },
    s_code: async () => { const code = String(st.form.code || '').replace(/\D/g, ''); if (code.length !== 6) { st.err = 'Enter the 6-digit code from your authenticator app.'; return drawStop(); } st.busy = 's_code'; st.err = ''; drawStop(); const r = await Promise.resolve(TF().enable(tf.factorId, code)).catch(() => null); st.busy = ''; if (r && r.ok) { location.reload(); return; } st.err = (r && r.error) || 'That didn’t work. Try again.'; st.form.code = ''; drawStop(); },
  };
  // (Back from the browser the app opened: asked again.)
  window.addEventListener('focus', () => { if (st.wait && !stop && v) { load().then(() => { if (v && v.sso.tested) { st.wait = false; if (st.at === 'sso' && st.step === 3) { st.step = 4; paint(); } } }); } });

  // ── A second step about to come off ──
  function notice(r) {
    if (note) { note.remove(); note = null; }
    if (!r || !r.until) return;
    note = document.createElement('div'); note.className = 'ts-note'; note.setAttribute('role', 'alert');
    note.innerHTML = '<p><b>' + esc(r.by) + '</b> from ' + esc(r.team) + ' asked to turn off your two-step sign-in. It comes off when you sign in after ' + esc(when(r.until)) + '. Didn’t ask for this?</p><button type="button" class="ts-bt is-main is-sm">Keep it on</button>';
    note.querySelector('button').addEventListener('click', async (e) => { e.target.disabled = true; const x = await call('reset', { stop: true }, r.id); if (x.status === 200) notice(null); else { e.target.disabled = false; note.querySelector('p').textContent = why(x); } });
    document.body.appendChild(note);
  }

  // BACK FROM THE COMPANY, at #gf_sso_test=… (the team's Settings) or #gf_sso=… (somebody already signed in; the sign-in card reads its own, app.js).
  let came = '';
  (function () {
    const h = new URLSearchParams(String(location.hash || '').slice(1)), test = h.get('gf_sso_test'), one = h.get('gf_sso');
    if (!test && !(one && window.Auth && window.Auth.isSignedIn())) return;
    let to = location.pathname; try { to = sessionStorage.getItem('gf_ts_back') || to; sessionStorage.removeItem('gf_ts_back'); } catch (e) { /* here */ }
    history.replaceState(null, '', /^\/[\w/-]*$/.test(to) && !to.startsWith('//') ? to : location.pathname);
    if (test) came = test; else if (one !== 'ok') st.back = one;
  })();

  // ── Settings > Security ── (The team's own Settings page draws the same rows with draw().)
  let mount = null, teams = [], listed = false;
  const boss = () => teams.filter((t) => t.role !== 'member');
  async function list() { if (!ask) return; const r = await Promise.resolve(ask('/team')).catch(() => null); if (r && r.status === 200 && r.data && Array.isArray(r.data.teams)) { teams = r.data.teams; notice(r.data.reset); } listed = !!r && r.status > 0; }
  window.addEventListener('gf:plan', () => { if (!listed && window.gfPlan && window.gfPlan.on()) { listed = true; list(); } });
  async function show() {
    const wrap = document.createElement('div'), el = document.createElement('div'), key = (e) => { if (e.key === 'Escape' && !dlg) shut(); }, shut = () => { document.removeEventListener('keydown', key); close(); box = null; wrap.remove(); };
    wrap.className = 'cd-sure ts-wrap'; el.className = 'cd-sure-box ts-page'; wrap.append(el);
    document.addEventListener('keydown', key); mount(wrap, 'security', shut);
    const top = document.createElement('div'), rowsEl = document.createElement('div'); el.append(top, rowsEl); rowsEl.innerHTML = '<div class="ts-say" aria-busy="true">One moment…</div>'; rowsEl.classList.add('ts');
    await list(); if (!wrap.isConnected) return;
    const mine = boss(), at = (/~([0-9a-f]{12})$/.exec((window.Auth && window.Auth.proof()) || '') || [])[1], now = mine.find((t) => t.id === at) || mine[0];
    if (!now) { rowsEl.innerHTML = '<div class="ts-say">' + (listed ? 'This is for the owner and admins of a team.' : 'Go Farther could not be reached. Check your connection.') + '</div>'; return; }
    if (mine.length > 1) { top.className = 'ts'; top.innerHTML = '<label class="ts-lb" style="max-width:320px">Team<select class="ts-pick">' + mine.map((t) => '<option value="' + esc(t.id) + '"' + (t === now ? ' selected' : '') + '>' + esc(t.name) + '</option>').join('') + '</select></label>'; top.querySelector('select').addEventListener('change', (e) => window.gfSecurity.draw(rowsEl, e.target.value)); }
    window.gfSecurity.draw(rowsEl, now.id);
  }

  window.gfSecurity = {
    use: (f, m) => { ask = f; mount = m; }, on: () => boss().length > 0, show,
    draw(el, team) {
      if (id !== team) { v = null; id = team; } box = el; el.classList.add('ts'); if (!el.dataset.ts1) { el.dataset.ts1 = '1'; el.addEventListener('click', click); }
      rows(); load().then(() => { if (!came || !v) return; const w = came; came = ''; st.err = st.ok = ''; st.step = v.sso.on ? 0 : w === 'ok' ? 4 : 3; open('sso'); if (w === 'ok') { if (v.sso.on) st.ok = 'It works.'; } else st.err = words(w); paint(); });
    },
    stopped: (d) => { const s = st.back; st.back = ''; return stopped(s && d ? { ...d, said: words(s) } : d); },
    notice, words,
  };
})();
