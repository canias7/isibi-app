// GLOOPY HANDS CODING TO CODER (2026-12-24), on the page. Two parts:
// - makeHandedBubbles: in Gloopy's chat, a bubble for each Coder chat it started ("Coder is building: …", how it goes, Coder's own cards
//   for the person to answer, "Open in Coder") and, under its outcome, what was made (the page and its address, or a picture), for a cloud
//   Gloopy from Coder's server (src/gloopy-coder.mjs) and for a Local one from the second part;
// - makeGloopyCoder: on this computer, what the server does for the cloud: Gloopy's `coder` tool (container/gloopy-coder.mjs) asks here
//   through its running turn, and a Local Coder chat is started, written to and looked at as the person's own. A folder the person has not
//   trusted waits for Coder's own question: nothing here trusts one. What was handed over is kept on this computer.
(function () {
  const WORD = { waiting: 'Waiting', working: 'Working', needs: 'Needs you', done: 'Done', stopped: 'Stopped', deleted: 'Deleted' };
  const HEAD = { waiting: 'Coder starts soon: ', working: 'Coder is building: ', needs: 'Coder asks: ', done: 'Coder built: ', stopped: 'Coder stopped: ', deleted: 'Coder: ' };
  const OPEN = (s) => s === 'waiting' || s === 'working' || s === 'needs';
  const PAGE_LINK = /^https:\/\/[^/\s]+\/page\/[A-Za-z0-9]{22}$/, PIC = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;
  // (The answers its chat's bubble may send: a card's others, like "and allow Coder to edit its own settings", are given in Coder.)
  const CHOICES = ['yes', 'always', 'forever', 'auto', 'acceptEdits', 'no'];

  /** `S`: the Gloopy view's state; `call`: its way to the server; `redraw`; `askX`: what the ask card is lent (coder.js). */
  window.makeHandedBubbles = function ({ S, call, esc, redraw, askX }) {
    // `drafts`: what is picked and typed on a question, by its card; `sent`: an answer on its way or given; `errs`: why one was not taken.
    const seen = new Map(), drafts = new Map(), sent = new Map(), errs = new Map(), asked = new Set(); let timer = null, asking = false, missed = 0;
    const ids = () => [...new Set((S.events || []).filter((e) => e && e.type === 'coder' && e.chat).map((e) => e.chat))].slice(-20);
    const here = () => !!(S.project && S.project.here);
    async function look() {
      clearTimeout(timer); timer = null;
      const p = S.project, want = ids(); if (!p || !want.length || asking) return;
      asking = true; for (const id of want) asked.add(id);
      let got = null;
      try { got = p.here ? (window.gfHanded ? await window.gfHanded.states(want) : null) : await call('/gloopy/coder?chats=' + want.map(encodeURIComponent).join(',')).then((r) => (r.status === 200 && r.data ? r.data.chats : null)); } catch (e) { got = null; }
      asking = false;
      if (S.project !== p && !(S.project && S.project.id === p.id)) return look();
      let changed = false;
      const was = missed; missed = got ? 0 : missed + 1; if ((was > 1) !== (missed > 1)) changed = true;
      if (got) for (const id of want) {
        const x = got[id] || { state: 'deleted' }, before = seen.get(id);
        if (!before || JSON.stringify(before) !== JSON.stringify(x)) { seen.set(id, x); changed = true; }
        // (A card answered: its answer is forgotten once another one, or none, waits.)
        if (before && before.card && (!x.card || x.card.pid !== before.card.pid)) { sent.delete(before.card.pid); drafts.delete(before.card.pid); errs.delete(before.card.pid); }
      }
      if (changed) redraw();
      if (ids().some((id) => !asked.has(id))) return look(); // (one that came while this was on its way)
      plan();
    }
    // (Asked again while the page is looked at: often while one is open, now and then once all are done, as the person may go on in one
    // or delete it.)
    function plan() { const l = ids(); if (timer || !l.length) return; timer = setTimeout(() => { timer = null; if (document.visibilityState === 'hidden' || !S.root || S.root.hidden) return plan(); look(); }, l.some((id) => !seen.has(id) || OPEN(seen.get(id).state)) ? 4000 : 20000); }
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ids().length) look(); });

    // ── CODER'S CARD, ANSWERED HERE BY THE PERSON (2026-12-25): drawn as Coder's own page reads it, sent to Coder's own answer route. ──
    const draft = (pid, k) => { let d = drafts.get(pid); if (!d) drafts.set(pid, d = []); return d[k] || (d[k] = { picked: [], other: '' }); };
    const cardOf = (x) => { try { return x && x.card && window.CoderView && window.CoderView.cardFor ? window.CoderView.cardFor(x.card) : null; } catch (e) { return null; } };
    const say = (s) => String(s).replace(/&(amp|lt|gt|quot|#39);/g, (m, k) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': '\'' })[k]);
    // (Its buttons as on every gray card, ask-card.css: the white ones, then the black one last; in one row, or each on a row of its own. 2026-12-31.)
    const goHTML = (chat, main) => '<button type="button" class="gf-askc-' + (main ? 'yes' : 'no') + '" data-coder-open="' + esc(chat) + '">Open in Coder</button>';
    const row = (l) => '<div class="gf-askc gls-cb"><div class="gf-askc-b' + (l.length > 3 ? ' is-many' : '') + '">' + l.join('') + '</div></div>';
    function questionHTML(c, off, go) {
      return c.questions.map((q, k) => { const d = draft(c.pid, k);
        return '<fieldset class="gls-cq"' + off + '><legend>' + esc(q.text || q.header) + '</legend>' + q.options.map((o, n) => '<label><input type="' + (q.multi ? 'checkbox' : 'radio') + '" name="gcq-' + esc(c.pid) + '-' + k + '" data-gcq="' + k + '" value="' + n + '"' + (d.picked.includes(n) ? ' checked' : '') + '><span>' + esc(o) + '</span></label>').join('') +
          '<input type="text" class="gls-in" data-gco="' + k + '" maxlength="2000" autocomplete="off" placeholder="Something else" aria-label="' + esc('Your own answer: ' + (q.header || q.text)) + '" value="' + esc(d.other) + '"></fieldset>'; }).join('') +
        row([go, '<button type="button" class="gf-askc-no" data-gca="skip"' + off + '>Skip</button>', '<button type="button" class="gf-askc-yes" data-gca="answers"' + off + '>Answer</button>']);
    }
    // (A command stands whole in the box below: said once, not also cut short in the line above it.)
    const askOf = (c) => { const a = c.ask || c.title || c.what || '', m = /^Run ([^]+)$/.exec(a), one = (s) => String(s).replace(/…$/, '').replace(/\s+/g, ' ').trim(); return m && c.body && one(c.body).startsWith(one(m[1])) ? 'Coder wants to run a command' : a || 'Coder asks for your OK'; };
    function cardHTML(chat, c) {
      const off = sent.has(c.pid) ? ' disabled' : '', err = errs.get(c.pid);
      const top = '<div class="gls-cc" data-gc-chat="' + esc(chat) + '" data-gc-pid="' + esc(c.pid) + '">', end = (err ? '<p class="gls-err" role="alert">' + esc(err) + '</p>' : '') + '</div>', go = goHTML(chat);
      if (c.kind === 'question') return top + questionHTML(c, off, go) + end;
      // (THE ASK CARD, 2026-12-30: the same card as in Coder's own chat, in this bubble. ask-card.js.)
      const ev = (seen.get(chat) || {}).card, opts = (c.options || []).filter(([k]) => CHOICES.includes(k)), A = window.gfAskCard && askX ? window.gfAskCard.coder(ev, { ...askX(), picks: () => opts.map(([k, l]) => [k, say(l)]) }) : null;
      // (A step in Coder's browser is done in Coder's own chat: the black button goes there. 2027-01-01.)
      const step = ev && ev.tool === 'browser_handoff' ? '<button type="button" class="gf-askc-no" data-gca="no"' + off + '>Not now</button>' + goHTML(chat, true) : '';
      if (A) return top + window.gfAskCard.card(c.pid, A, askX(), { by: 'gca', sent: off, err: err || '', go, btns: step }) + '</div>';
      return top + '<p class="gls-ca">' + esc(c.kind === 'plan' ? 'Coder’s plan is ready. Go ahead?' : askOf(c)) + '</p>' + (c.body ? '<pre class="gls-cw" tabindex="0">' + esc(c.body) + '</pre>' : '') + (c.why ? '<p class="gls-cy">' + esc(c.why) + '</p>' : '') +
        (c.cut ? '<p class="gls-cy">Not all of it fits here: see the rest in Coder.</p>' : '') +
        row([go, ...opts.map(([k, label], n) => '<button type="button" class="gf-askc-' + (n ? 'no' : 'yes') + '" data-gca="' + esc(k) + '"' + off + '>' + esc(k === 'no' && c.kind !== 'plan' ? 'No' : say(label)) + '</button>').reverse()]) + end;
    }
    async function answer(chat, pid, choice, note) {
      const x = seen.get(chat), c = cardOf(x); if (!c || c.pid !== pid || sent.has(pid)) return;
      let answers = null;
      if (choice === 'answers') {
        answers = c.questions.map((q, k) => { const d = draft(pid, k); return { options: d.picked.slice(), other: d.other.trim() }; });
        if (!answers.some((a) => a.options.length || a.other)) { errs.set(pid, 'Pick an answer, or write your own.'); return redraw(); }
      }
      sent.set(pid, choice); errs.delete(pid); redraw();
      const a = { pid, choice, ...(answers ? { answers } : {}), ...(note ? { comment: note } : {}) };
      let r = null;
      try { r = here() ? await window.gfHanded.answer(chat, a) : await call('/projects/' + encodeURIComponent(chat) + '/answer', { method: 'POST', body: JSON.stringify(a) }).then((y) => (y.status === 200 ? { ok: true } : { error: (y.data && y.data.error) || '' })); } catch (e) { r = null; }
      if (!r || !r.ok) { sent.delete(pid); errs.set(pid, (r && r.error) || 'Your answer could not be sent. Try again.'); redraw(); }
      look();
    }
    const at = (el) => { const b = el && el.closest && el.closest('.gls-cc'); return b && S.root && S.root.contains(b) ? b : null; };
    document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-gca]'), c = at(b); if (c && e.detail < 2) answer(c.dataset.gcChat, c.dataset.gcPid, b.dataset.gca); });
    document.addEventListener('input', (e) => {
      const el = e.target, c = at(el); if (!c || !el.dataset) return;
      if (errs.delete(c.dataset.gcPid)) { const p = c.querySelector('.gls-err'); if (p) p.remove(); }
      if (el.dataset.gco !== undefined) { const d = draft(c.dataset.gcPid, Number(el.dataset.gco)); d.other = el.value; if (el.value && !c.querySelector('[data-gcq="' + el.dataset.gco + '"][type="checkbox"]')) { d.picked = []; for (const i of c.querySelectorAll('[data-gcq="' + el.dataset.gco + '"]')) i.checked = false; } }
      else if (el.dataset.gcq !== undefined) { const d = draft(c.dataset.gcPid, Number(el.dataset.gcq)), n = Number(el.value); if (el.type === 'radio') { d.picked = [n]; d.other = ''; const o = c.querySelector('[data-gco="' + el.dataset.gcq + '"]'); if (o) o.value = ''; } else d.picked = el.checked ? [...new Set([...d.picked, n])].sort() : d.picked.filter((y) => y !== n); }
    });

    // ── WHAT CAME OF IT: its page as it is now, its address, or the last picture Coder took. ──
    /** (`go`: "Open in Coder", in the last page's own row.) */
    function resultHTML(x, go = '') {
      const pages = (x.pages || []).filter((p) => PAGE_LINK.test(p.link));
      if (pages.length) return pages.map((p, n) => '<div class="gls-cr"><button type="button" class="gls-cp" data-page-win="' + esc(p.link) + '" data-page-title="' + esc(p.title) + '" aria-label="' + esc('Open ' + p.title) + '"><iframe' + (window.gfThumbs && window.gfThumbs.has(p.link + '?v=' + p.version) ? ' class="is-shown"' : '') + ' src="' + esc(p.link + '?v=' + p.version) + '" data-pthumb tabindex="-1" loading="lazy" referrerpolicy="no-referrer" title=""></iframe></button><b>' + esc(p.title) + '</b><a class="gls-cl" href="' + esc(p.link) + '" title="' + esc(p.link) + '" target="_blank" rel="noopener noreferrer">' + esc(p.link.replace(/^https:\/\//, '')) + '</a>' +
        '<small>' + (p.version > 1 ? 'Version ' + p.version + ' · ' : '') + (p.shared ? 'Shared' : 'Only you can open it. Share it from its page.') + '</small>' + row([...(go && n === pages.length - 1 ? [go] : []), '<button type="button" class="gf-askc-no" data-page-copy="' + esc(p.link) + '">Copy link</button>', '<button type="button" class="gf-askc-yes" data-page-win="' + esc(p.link) + '" data-page-title="' + esc(p.title) + '">Open</button>']) + '</div>').join('');
      return PIC.test(x.pic || '') ? '<img class="gls-cpic" src="' + x.pic + '" alt="' + esc('What Coder made: ' + (x.title || '')) + '">' + (go ? row([go]) : '') : go ? row([go]) : '';
    }
    const OUTCOME = /^Coder (finished|stopped on|could not start) “([\s\S]*)”$/;
    /** The chat an outcome's line is about: the last of that name handed over before it. */
    const chatOf = (i) => { const m = OUTCOME.exec(String(((S.events || [])[i] || {}).text || '')); if (!m) return ''; const l = (S.events || []).slice(0, i).filter((x) => x && x.type === 'coder' && [x.title, (seen.get(x.chat) || {}).title].includes(m[2])); return l.length ? l[l.length - 1].chat : ''; };
    const lastOutcome = (chat) => { const evs = S.events || []; for (let i = evs.length - 1; i >= 0; i--) if (evs[i] && OUTCOME.test(String(evs[i].text || '')) && chatOf(i) === chat) return i; return -1; };
    /** Under that line, once for each chat: the result as it is now. */
    function outcome(i) {
      const chat = chatOf(i), x = chat && lastOutcome(chat) === i ? seen.get(chat) : null, r = x && x.state !== 'deleted' ? resultHTML(x) : '';
      return r ? '<div class="cd-secret gls-coder gls-coder-r" role="group" aria-label="' + esc('What Coder made: ' + (x.title || '')) + '">' + r + '</div>' : '';
    }
    /** The bubble, once for each chat: at the last time Gloopy wrote to it. */
    function html(e, i) {
      if ((S.events || []).slice(i + 1).some((x) => x && x.type === 'coder' && x.chat === e.chat)) return '';
      const x = seen.get(e.chat); if (!x) queueMicrotask(() => { if (!asking && (!timer || !asked.has(e.chat))) look(); }); else plan(); // (a new one is asked about at once, not when the others are next: 2026-12-28)
      const st = x ? x.state : '', title = (x && x.title) || e.title || 'Coder chat', c = st === 'needs' ? cardOf(x) : null, off = missed > 1;
      return '<div class="cd-secret gls-coder" role="group" aria-label="' + esc('Coder: ' + title) + '"><b class="cd-secret-t">' + (HEAD[st] || 'Coder: ') + '<span>' + esc(title) + '</span></b><p class="gls-coder-st' + (st ? ' is-' + st : '') + (off ? ' is-off' : c ? ' is-card' : '') + '" role="status"><i aria-hidden="true"></i><span>' + (off ? 'Can’t see how it goes right now. Trying again…' : (WORD[st] || 'Looking…') + (st === 'working' && x.now ? '<em> · ' + esc(x.now) + '</em>' : '')) + '</span></p>' +
        (c ? cardHTML(e.chat, c) : (st === 'needs' ? '<p>' + (x.kind === 'trust' ? 'Coder asks if you trust the folder first.' : x.kind === 'secret' ? 'Coder asks for a key. You add it in Coder.' : 'Coder waits for your answer.') + '</p>' : '') +
        (st === 'done' && lastOutcome(e.chat) < i ? resultHTML(x, goHTML(e.chat)) : st === 'deleted' ? '' : row([goHTML(e.chat, st === 'needs')]))) + '</div>';
    }
    /** The words of the note on one of these cards, with its no. */
    const note = (pid, words) => { const x = [...seen].find(([, v]) => v && v.card && v.card.pid === pid); return x ? answer(x[0], pid, 'no', words) : null; };
    return { html, outcome, look, note };
  };
  /** Coder's page with that chat open (its question is in it). */
  function open(id) {
    const V = window.CoderView, there = V && V._state.root;
    // (Coder's page not shown yet: it opens the chat its address names, as from a notification.)
    if (!there && !/^wait-/.test(id)) { try { history.replaceState(history.state, '', location.pathname + '?chat=' + encodeURIComponent(id)); } catch (e) { /* the list opens */ } }
    if (window.gfOne && window.gfOne.to) window.gfOne.to('coder'); if (window.gfPick) window.gfPick('coder');
    if (/^wait-/.test(id)) { if (window.gfHanded) window.gfHanded.trust(id); } else if (there) V.split.open(id);
  }
  window.gfOpenCoderChat = open;
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-coder-open]'); if (b) open(b.dataset.coderOpen); });

  // ── ON THIS COMPUTER ──
  const KEY = 'coder.handed.v1' + (window.Auth && window.Auth.team && window.Auth.team() ? '.' + window.Auth.team() : ''), HANDED_MAX = 3, CHAIN_MAX = 5, KEEP = 60, TICK_MS = 3000, TELL_MAX_MS = 7 * 864e5; // (the two caps as in container/gloopy-coder.mjs)
  /** `X`: what this needs of coder.js's Coder view (coder.js, where it is made). */
  window.makeGloopyCoder = function (X) {
    const { S, LT, ENDING, call } = X;
    const read = () => { try { const d = JSON.parse(localStorage.getItem(KEY) || '{}'); return { items: Array.isArray(d.items) ? d.items : [], chain: d.chain && typeof d.chain === 'object' ? d.chain : {} }; } catch (e) { return { items: [], chain: {} }; } };
    const write = (d) => { try { localStorage.setItem(KEY, JSON.stringify({ items: d.items.slice(-KEEP), chain: d.chain })); } catch (e) { /* this computer can't keep it */ } };
    const patch = (id, set) => { const d = read(); d.items = d.items.map((x) => (x.chat === id ? { ...x, ...set } : x)); write(d); };
    const gloopy = (id) => (S.projects || []).find((p) => p && p.id === id && p.gloopy && !p.archived) || null;
    // (Only of the Gloopys there are here now: another account's, on the same computer, are never touched.)
    const mine = () => read().items.filter((x) => gloopy(x.gloopy));
    const find = (id) => mine().find((x) => x.chat === id || x.was === id) || null;
    // (The files that go with a task not taken yet: in this page only, never in the browser's store.)
    const files = new Map();
    const busy = (id) => LT.has(id) || ENDING.has(id) || !!(S.ltBusy && S.ltBusy.has(id));

    // (As container/gloopy-coder.mjs nowOf and resultOf read them.)
    const nowOf = (evs) => { for (let i = evs.length - 1; i >= 0; i--) { const e = evs[i]; if (!e || e.agent) continue; if (e.type === 'user' || e.type === 'chatmsg') return ''; if (e.type === 'bash') return String(e.desc || (e.verb ? e.verb + (e.command ? ' ' + String(e.command).split('\n')[0].split(/[\\/]/).pop() : '') : 'Running a command')).replace(/\s+/g, ' ').trim().slice(0, 60); } return ''; };
    function resultOf(evs) {
      const m = new Map(); for (const e of evs) if (e && e.type === 'page' && e.id) { m.delete(e.id); m.set(e.id, { id: String(e.id).slice(0, 60), title: String(e.title || '').slice(0, 120), version: Number(e.version) || 1, link: PAGE_LINK.test(String(e.pageLink || '')) ? e.pageLink : '', shared: e.public === true || e.shared === true }); }
      const pages = [...m.values()].slice(-3).reverse(), pic = pages.length ? '' : evs.flatMap((e) => (e && e.type === 'result' && Array.isArray(e.thumbs) ? e.thumbs : [])).filter((u) => typeof u === 'string' && u.length <= 60000 && PIC.test(u)).pop() || '';
      return { ...(pages.length ? { pages } : {}), ...(pic ? { pic } : {}) };
    }
    /** What a stopped one had already done in the person's apps, and what may have been (as container/gloopy-coder.mjs stoppedWords): else it is done twice. */
    function inApps(turn) {
      const went = [], maybe = [], cut = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; }, some = (l) => l.slice(0, 10).join('; ') + (l.length > 10 ? ' and ' + (l.length - 10) + ' more' : '') + '.';
      for (const b of turn) if (b && b.type === 'bash' && b.tool === 'connector' && b.verb === 'Used' && b.readOnly !== true) {
        const r = turn.find((e) => e && e.type === 'result' && e.id === b.id), word = cut(b.command, 120) + (b.input ? ' (' + cut(typeof b.input === 'string' ? b.input : JSON.stringify(b.input), 160) + ')' : '');
        if (!r || (r.code === -1 && r.ran !== false) || /^Still running after |^Running as MCP task |The tool may have run: check whether it did/.test(String(r.output || ''))) maybe.push(word); else if (!r.code) went.push(word);
      }
      const apart = [...new Set(turn.map((e) => (e && e.type === 'agent' && e.background === true && e.apps === true ? cut(e.description || e.name, 80) || 'a helper' : e && e.type === 'note' && e.wfView && e.wfView.apps === true ? cut(e.wfView.name, 80) || 'a workflow' : '')).filter(Boolean))];
      return [went.length ? 'Already done in the owner’s apps, and not undone: ' + some(went) : '', maybe.length ? 'Stopped while an app was at it, so it may have been done all the same (look in the app before doing it again): ' + some(maybe) : '', apart.length ? 'Did something in the owner’s apps too, or may have, in the background (look in the app before doing it again): ' + some(apart) : ''].filter(Boolean).join('\n');
    }
    /** How one of them is doing: { state, title, kind?, text?, card?, now?, pages?, pic? }. */
    async function stateOf(x) {
      if (x.folder && x.wait) return { state: 'needs', kind: 'trust', title: x.title };
      if (x.no) return { state: 'stopped', title: x.title, text: 'The owner did not trust the folder, so Coder did not start.' };
      if (!busy(x.chat)) await X.reattach(x.chat).catch(() => {});
      const waits = () => X.waiting(x.chat);
      const doing = (title) => { if (!waits()) { const now = nowOf(X.evs(x.chat)); return { state: 'working', title, ...(now ? { now } : {}) }; } const card = X.card(x.chat); return { state: 'needs', title, ...(card ? { card, kind: card.type } : {}) }; };
      if (busy(x.chat)) return doing(x.title);
      const r = (await X.gone(x.chat)) ? { status: 404 } : await call('/projects/' + encodeURIComponent(x.chat)).catch(() => null);
      if (r && r.status === 404) return { state: 'deleted', title: x.title };
      if (!r || r.status !== 200 || !r.data || !r.data.project) return { state: x.hold ? 'waiting' : 'working', title: x.title };
      const title = X.title(r.data.project) || x.title;
      if (busy(x.chat)) return doing(title);
      if (x.hold) return { state: 'waiting', title };
      const evs = r.data.events || []; let from = evs.length - 1;
      while (from > 0 && !(evs[from] && ['user', 'chatmsg'].includes(evs[from].type))) from--;
      const turn = evs.slice(from), last = (f) => [...turn].reverse().find((e) => e && !e.agent && f(e)), bad = last((e) => e.type === 'stopped' || e.type === 'error'), done = last((e) => e.type === 'done' && e.text);
      const over = bad || !done || r.data.project.turnOpen;
      const no = last((e) => e.type === 'permanswer' && e.choice === 'no' && !e.comment && !e.setting), asked = no && turn.find((e) => e && e.type === 'permission' && e.pid === no.pid); // (which step they declined, as container/gloopy-coder.mjs stoppedWords)
      return { state: over ? 'stopped' : 'done', title, text: [String((done && done.text) || (bad && bad.text) || '').slice(0, 6000), over ? inApps(turn) : '', over && no ? 'It stopped because the owner said no to this step: ' + (String((asked && (asked.what || (asked.lines || []).join(' ') || asked.path)) || '').replace(/\s+/g, ' ').trim().slice(0, 200) || 'the last one it asked about') + '.' : ''].filter(Boolean).join('\n'), ...resultOf(evs) };
    }
    async function states(ids) {
      const out = {};
      for (const id of ids) { const x = find(id); if (x) { const { text: _text, ...s } = await stateOf(x); out[id] = s; } }
      return out;
    }
    /** A Coder chat made in this folder, named, in Coder's list. → its id, or { error }. */
    async function make(folder, title) {
      const r = await X.create(folder); if (r.error) return r;
      X.named(r.project, title); return r.project.id;
    }
    const nameOf = (x) => { const g = gloopy(x.gloopy); return (g && g.gloopy.name) || 'Mate'; };
    /** What is held goes to its chat, when that is free and waits for nobody. */
    async function deliver(x) {
      if (busy(x.chat) || !x.hold) return false;
      const f = files.get(x.chat) || [], lost = (Number(x.hold.files) || 0) - f.length;
      // (The page was opened again before they went: said, so Coder asks for them rather than guess.)
      const o = { text: x.hold.text + (lost > 0 ? '\n\n(' + (lost === 1 ? 'A file' : lost + ' files') + ' meant to come with this could not be passed on. If you need ' + (lost === 1 ? 'it' : 'them') + ', say so at the end.)' : ''), fromGloopy: nameOf(x), ...(f.length ? { localFiles: f } : {}) };
      if (!(await X.turn(x.chat, o))) return false;
      files.delete(x.chat); patch(x.chat, { hold: null, sent: true }); return true;
    }

    /** Gloopy's tool, from its running turn (`gid`): the ask as container/gloopy-coder.mjs coderAsk checked it. */
    async function ask(gid, a) {
      if (!gloopy(gid)) return { error: 'only a Mate can ask this' };
      const own = mine().filter((x) => x.gloopy === gid), x = a.chat ? own.find((y) => y.chat === a.chat || y.was === a.chat) : null;
      if (a.chat && !x) return { error: 'you started no chat with that id' };
      if (a.op === 'state') { const chats = []; for (const y of x ? [x] : own.slice(-10)) { const s = await stateOf(y); chats.push({ chat: y.chat, title: s.title, state: s.state, ...(s.text ? { text: s.text } : {}) }); } return { ok: true, chats }; }
      if (a.op === 'stop') {
        patch(x.chat, { hold: null, open: false, wait: false, ...(x.wait ? { no: true } : {}) }); files.delete(x.chat);
        if (busy(x.chat) && !(await X.stop(x.chat))) { patch(x.chat, { open: true }); return { error: 'Coder could not be stopped just now: try again' }; }
        const s = x.wait || x.no ? null : await stateOf(x).catch(() => null);
        return { ok: true, chat: x.chat, title: x.title, state: 'stopped', ...(s && s.state === 'stopped' && s.text ? { text: s.text } : {}) };
      }
      if ((read().chain[gid] || 0) >= CHAIN_MAX) return { error: 'you have asked Coder ' + CHAIN_MAX + ' times since the owner last wrote: say where things stand and wait for them' };
      const s = x ? await stateOf(x) : null;
      if (s && s.state === 'deleted') return { error: 'the owner deleted that chat: start a new one if it is still wanted' };
      if (x && x.no) return { error: 'the owner did not trust that folder, so Coder never started there. Only they can change that: Open in Coder asks them again' };
      if (s && s.state === 'needs') return { error: 'Coder waits for the owner’s own answer in that chat, and only they can give it: its card is in this chat, ask them to answer it there' };
      if (!s || !OPEN(s.state)) { const on = []; for (const y of mine().filter((z) => z.open && z !== x)) if (OPEN((await stateOf(y)).state)) on.push(y.title); if (on.length >= HANDED_MAX) return { error: 'Coder has ' + HANDED_MAX + ' of these open already (' + on.map((t) => '“' + t + '”').join(', ') + '): wait until one is done, or tell the owner' }; }
      // (One app, one chat: a second start under the same name is a change to the first.)
      if (!x && !a.folder) { const same = own.filter((y) => String(y.title).toLowerCase() === a.title.toLowerCase()).pop(); if (same && (await stateOf(same)).state !== 'deleted') return { error: 'you already have a chat “' + same.title + '” (' + same.chat + '): a change to it goes there with op send. For something new, give it another title' }; }
      let it; const att = (Array.isArray(a.attach) ? a.attach : []).filter((f) => f && f.data).map((f) => ({ name: f.name, size: Math.floor(f.data.length * 0.75), data: f.data }));
      if (x) it = { ...x, title: s.title, at: Date.now(), open: true, hold: { text: x.hold ? x.hold.text + '\n\n' + a.message : a.message, at: Date.now(), files: ((x.hold && Number(x.hold.files)) || 0) + att.length } };
      else {
        const f = a.folder ? await X.folder(a.folder) : await X.scratch();
        if (!f) return { error: a.folder ? 'Coder knows no folder called ' + a.folder.slice(0, 80) + ' on this computer. The owner can add it in Coder: New chat, Open folder. Or leave folder out for a new one' : 'a new folder could not be made on this computer' };
        it = { gloopy: gid, title: a.title, at: Date.now(), open: true, hold: { text: a.task, at: Date.now(), files: att.length }, folder: f.path };
        if (f.trusted) { const id = await make(f.path, a.title); if (id.error) return id; it.chat = id; }
        else { it.wait = true; it.chat = it.was = 'wait-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
      }
      { const d = read(); d.items = [...d.items.filter((y) => y.chat !== it.chat), it]; d.chain[gid] = (d.chain[gid] || 0) + 1; write(d); }
      if (att.length) files.set(it.chat, [...(files.get(it.chat) || []), ...att]);
      const sent = it.wait ? false : await deliver(it);
      wake();
      return { ok: true, chat: it.chat, title: it.title, state: it.wait ? 'needs' : sent ? 'working' : 'waiting' };
    }
    /** The person wrote to that Gloopy, or a job they set ran: what it asked for counts from here. */
    function person(gid) { const d = read(); if (d.chain[gid]) { delete d.chain[gid]; write(d); } }

    // THE FOLDER'S QUESTION: Coder's own "Trust this folder?", answered by the person. Yes starts the chat. No ends it, and
    // Gloopy is told; "Open in Coder" asks again.
    let trusting = false;
    async function trust(id) {
      const x = find(id); if (!x) return;
      if (!x.wait && !x.no) return open(x.chat);
      if (trusting) return; trusting = true;
      try {
        const f = await X.folder(x.folder); if (!f) return;
        const yes = f.trusted || (await X.askTrust(f)); if (!find(id)) return;
        if (!yes) { if (x.wait) patch(id, { wait: false, no: true }); wake(); return; }
        const made = await make(f.path, x.title); if (made.error) return;
        moved(id, made); patch(id, { chat: made, wait: false, no: false, open: true }); const now = find(made); await deliver(now); open(made); wake();
      } finally { trusting = false; }
    }

    // EVERY FEW SECONDS WHILE SOMETHING IS OPEN: what is held is tried again, an outcome is told to the Gloopy that asked.
    let timer = null, going = false;
    async function tick() {
      timer = null; if (going) return; going = true;
      try {
        for (const x of mine().filter((y) => y.open)) {
          const s = await stateOf(x);
          if (s.state === 'waiting') { await deliver(x); continue; }
          // (Trusted meanwhile, on Coder's own page: it starts.)
          if (x.wait && Date.now() - x.at > TELL_MAX_MS) { patch(x.chat, { open: false }); continue; }
          if (x.wait) { const f = trusting ? null : await X.folder(x.folder); if (f && f.trusted) await begin(x, f); continue; }
          if (OPEN(s.state)) continue;
          if (s.state === 'deleted' || Date.now() - x.at > TELL_MAX_MS) { patch(x.chat, { open: false, hold: null }); continue; }
          if (busy(x.gloopy) || !X.free(x.gloopy)) continue;
          const shown = (s.state === 'done' ? 'Coder finished “' : 'Coder stopped on “') + s.title + '”';
          if (await X.turn(x.gloopy, { text: '(From Coder)', shown, nobody: true, byCoder: { chat: x.chat, title: s.title, state: s.state, text: s.text, ...(s.pages ? { pages: s.pages } : {}) } })) { patch(x.chat, { open: false }); X.told(x.gloopy); }
        }
      } catch (e) { /* next time */ } finally { going = false; }
      wake();
    }
    const moved = (from, to) => { if (files.has(from)) { files.set(to, files.get(from)); files.delete(from); } };
    async function begin(x, f) { const id = await make(f.path, x.title); if (!id.error) { moved(x.chat, id); patch(x.chat, { chat: id, wait: false }); await deliver(find(id)); } }
    /** The person's own answer to the card that waits in one of them, from its bubble. → { ok } or { error }. */
    async function answer(id, a) { const x = find(id); return x && !x.wait ? X.answer(x.chat, a) : { error: 'That question is not waiting any more.' }; }
    function wake() { if (!timer && mine().some((x) => x.open)) timer = setTimeout(tick, TICK_MS); }
    return { ask, states, answer, trust, person, wake, _tick: tick };
  };
})();
