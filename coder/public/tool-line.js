// THE TOOL LINE (2026-12-30): one line for what the AI does, in Coder's chat and a Mate's, on phones and computers. While a step runs it names
// it ("Running echo hello"); once the steps in a row are done it counts them ("Ran 3 commands (1 failed), used 6 tools"). A tap lists every
// step: on a phone in a panel from the bottom, on a computer under the line. A step opens to two boxes, Input and Output.
// The words are pure functions (window.ToolWords); the page's own pieces come in from coder.js (makeToolLine's `X`).
(function () {
  const svg = (d) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const I = {
    cmd: svg('<path d="m5 7 5.500 5L5 17M12.500 18H19.500"/>'),
    tool: svg('<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>'),
    help: svg('<circle cx="9.300" cy="8.300" r="3.500"/><path d="M2.800 19.500c.5-3.600 3-5.400 6.500-5.400s6 1.800 6.500 5.400M15.500 5.100a3.500 3.500 0 0 1 0 6.400M17.800 14.600c1.900.7 3.100 2.300 3.400 4.900"/>'),
    copy: svg('<rect x="4" y="4" width="11" height="11" rx="2"/><path d="M18 9h0a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v0"/>'),
    ok: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'), warn: svg('<path d="M12 4l9 16H3zM12 10v4.5M12 17.3v.1"/>'), chev: svg('<path d="M9 5l7 7-7 7"/>'), x: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  };

  // ── WORDS ── a verb as it goes on ("Creating") and once done ("Created").
  const PAST = { run: 'ran', read: 'read', write: 'wrote', find: 'found', get: 'got', set: 'set', put: 'put', take: 'took', make: 'made', send: 'sent', build: 'built', choose: 'chose', begin: 'began', draw: 'drew', give: 'gave', hide: 'hid', pay: 'paid', say: 'said', sell: 'sold', show: 'showed', split: 'split', tell: 'told', undo: 'undid', do: 'did', go: 'went', bring: 'brought', buy: 'bought', leave: 'left', quote: 'quoted', reset: 'reset', sync: 'synced', lay: 'laid' };
  const TWICE = /^(?:run|set|put|get|begin|stop|plan|submit|cut|tag|ship|drop|log|swap|map|chat|pin|unpin|scan|skip|trim|zip|unzip|commit|refer|transfer|split|reset|grab|star|enrol|ban|clip|crop|snap|wrap|step|flag|plot|format)$/;
  const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
  const first = (v, f) => { const m = /^(\S+)(.*)$/s.exec(v); return m ? f(m[1]) + m[2] : v; };
  const ing = (v) => first(v, (w) => (TWICE.test(w) && w !== 'format' ? w + w.slice(-1) : /ie$/.test(w) ? w.slice(0, -2) + 'y' : /[^eo]e$/.test(w) ? w.slice(0, -1) : w) + 'ing');
  const past = (v) => first(v, (w) => PAST[w] || (/e$/.test(w) ? w + 'd' : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ied' : (TWICE.test(w) ? w + w.slice(-1) : w) + 'ed'));
  // What a tool's first word says, in everyday words; the ones that change nothing keep their past even when they failed ("Looked for a meeting").
  const SAME = { get: 'look at', fetch: 'look at', retrieve: 'look at', view: 'look at', show: 'look at', describe: 'look at', inspect: 'look at', list: 'look at', browse: 'look through', load: 'look at', query: 'search', lookup: 'look up', find: 'look for', locate: 'look for', execute: 'run', invoke: 'run', call: 'run', new: 'create', insert: 'add', remove: 'delete', modify: 'change', patch: 'change', edit: 'edit', email: 'send', trigger: 'start', launch: 'start', make: 'create', respond: 'reply' };
  const VERBS = new Set('use tag search read look check open create add write update change edit delete send reply draft post move copy run upload download share book schedule cancel archive label star mark export import generate publish deploy invite assign comment close merge save set start stop complete count analyze summarize convert duplicate rename restore connect sync test validate apply append submit approve suggest compare track render refund pay resolve enable disable subscribe unsubscribe play pause join leave forward transcribe translate review explain ask answer plan build log register request accept decline reject confirm rerun retry resume scan crawl scrape extract'.split(' '));
  const DOES = /^(?:Watch|Publish|Send|Use|Undo|Post|Upload|Pull|Look|Run)$/;
  const LOOKS = /^(?:search|read|look|check|count|compare|analyze|summarize|review|explain)\b/;
  const MANY = /^(?:content|contents|data|info|information|metadata|feedback|access|history|text|docs|web|mail|code|sql|help|news|weather|usage|progress|activity|availability|everything|anything|me|people|media|music|traffic|money|inventory|time|status|analytics|details)$/;
  const CAPS = /^(?:id|url|sql|api|pdf|csv|html|css|json|crm|faq|dns|ssl|seo|ai|ui|ip|sms|hr|pr|sku|vat|tv|gif|kpi|ceo|xml|svg|mcp|aws|s3)$/;
  const JOINS = /^(?:by|from|in|for|to|with|of|on|and|or|as|at|into|using|via|about|inside|across|between)$/;
  const NAMED = /^(?:an?|the|your|my|all|this|that|any|some|every|each|it|them|\d+)$/;
  /** A connector tool's own name or title as words: { base: ['search', 'email threads'] }, or { title } when it starts with no verb we know. */
  function toolWords(raw, app) {
    let w = String(raw || '').replace(/^mcp__(?:.*?__)?/, '').replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/[_\-./:]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
    const key = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ''), apps = String(app || '').split(/\s+/).map(key).filter(Boolean);
    while (w.length > 1 && (apps.includes(key(w[0])) || key(w[0]) === apps.join(''))) w = w.slice(1);
    if (w.length > 1 && key(w[0]) === 'api') w = w.slice(/^(?:get|post|put|patch|delete)$/i.test(w[1]) && w.length > 2 && VERBS.has(w[w.length - 1].toLowerCase()) ? 2 : 1);
    w = w.map((x) => (CAPS.test(x.toLowerCase()) ? x.toUpperCase() : /^[A-Z]{2,}$/.test(x) && w.length > 1 ? x : x.toLowerCase()));
    const v0 = (w[0] || '').toLowerCase(), v = SAME[v0] || (VERBS.has(v0) ? v0 : '');
    if (!v) return { title: cap(w.join(' ')).slice(0, 60) };
    let rest = w.slice(1); if (/^look (?:at|for|up)$/.test(v) && rest[0] === v.split(' ')[1]) rest = rest.slice(1); if (v === 'look' && rest[0] === 'up' && rest[1]) return { base: ['look up', art(rest.slice(1), 'look up')] };
    if (v === 'look' && !JOINS.test(rest[0] || '')) return { title: cap(w.join(' ')).slice(0, 60) };
    if (!rest.length) return v === 'search' && app ? { base: ['search', app] } : v === 'run' || !app ? { title: cap(w.join(' ')) } : LOOKS.test(v) ? { base: [v === 'read' ? 'read from' : v, app] } : { title: cap(w.join(' ')) };
    return { base: [v, art(rest, v).slice(0, 60)] };
  }
  function art(rest, v) {
    const at = rest.findIndex((x) => JOINS.test(x)), noun = (at < 0 ? rest : rest.slice(0, at)), last = (noun[noun.length - 1] || '').toLowerCase(), all = rest.join(' ');
    if (!noun.length || NAMED.test(noun[0].toLowerCase())) return all;
    const many = /[^s]s$/.test(last) || MANY.test(last) || /^\d/.test(last);
    if (/^(?:web|internet)$/.test(last) && noun.length === 1) return 'the ' + all;
    if (v === 'search') return many && noun.length === 1 && at < 0 && !MANY.test(last) ? 'your ' + all : all;
    return many ? all : ((/^[A-Z]{2,}$/.test(noun[0]) ? /^[AEFHILMNORSX]/ : /^(?:[aeio]|hour|u[^sn]|un[^i])/i).test(noun[0]) ? 'an ' : 'a ') + all;
  }

  // ── THE BUILT-IN TOOLS ── [verb, what it is done to].
  const TOOLS = { read: ['read', 'a file'], write: ['create', 'a file'], edit: ['edit', 'a file'], notebook_edit: ['edit', 'a notebook'], grep: ['search', 'files'], glob: ['search', 'files'], lsp: ['look up', 'code'], web_search: ['search', 'the web'], web_fetch: ['open', 'a web page'], clone: ['copy', 'a repository'], monitor: ['check', 'a background task'], stop_job: ['stop', 'a background task'], workflow: ['run', 'a workflow'], send_file: ['send', 'you a file'], skill: ['read', 'a skill'], setup: ['run', 'the setup script'] };
  const words = (b, how) => cap((how === 'ing' ? ing(b[0]) : how === 'past' ? past(b[0]) : b[0]) + (b[1] ? ' ' + b[1] : ''));
  /** Its words once it ended: one that failed never says it did what it did not ("Tried to create a file"). */
  const ended = (b, bad) => (bad && !LOOKS.test(b[0]) && b[0] !== 'run' ? 'Tried to ' + b[0] + (b[1] ? ' ' + b[1] : '') : words(b, 'past'));

  /** The line once the steps are done: "Ran 3 commands (1 failed), used Notion and Calendly, used 6 tools, ran 2 helpers". `l`: [{ kind, app, bad }]. */
  function summary(l) {
    const of = (k) => l.filter((x) => x.kind === k), n = (x, one) => x.length + ' ' + one + (x.length === 1 ? '' : 's'), bad = (x) => { const b = x.filter((y) => y.bad).length; return b ? ' (' + b + ' failed)' : ''; };
    const c = of('cmd'), a = of('app'), t = of('tool'), h = of('help'), names = [...new Set(a.map((x) => x.app))], parts = [];
    if (c.length) parts.push('ran ' + n(c, 'command') + bad(c));
    if (a.length) parts.push('used ' + (names.length > 2 ? names.slice(0, 2).join(', ') + ' and ' + (names.length - 2) + ' more' : names.join(' and ')) + bad(a));
    if (t.length) parts.push('used ' + n(t, 'tool') + bad(t));
    if (h.length) parts.push('ran ' + n(h, 'helper') + bad(h));
    return cap(parts.join(', '));
  }

  // ── WHAT CAME BACK, OR WAS GIVEN, AS JSON ── read also when its end was cut off (a long answer is kept in part).
  function json(t) {
    const s = String(t || '').trim(); if (!/^[[{]/.test(s)) return undefined;
    try { return JSON.parse(s); } catch (e) { /* cut short, or not JSON */ }
    let str = false, back = false, safe = -1, open = ''; const st = [];
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (str) { if (back) back = false; else if (c === '\\') back = true; else if (c === '"') str = false; continue; }
      if (c === '"') str = true; else if (c === '{' || c === '[') { st.push(c); safe = i + 1; open = st.join(''); } else if (c === '}' || c === ']') { st.pop(); safe = i + 1; open = st.join(''); if (!st.length) break; } else if (c === ',') { safe = i; open = st.join(''); }
    }
    if (safe < 1) return undefined;
    try { return JSON.parse(s.slice(0, safe) + [...open].reverse().map((c) => (c === '{' ? '}' : ']')).join('')); } catch (e) { return undefined; }
  }
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const KEYS = { query: 'Looking for', q: 'Looking for', search: 'Looking for', search_query: 'Looking for', searchquery: 'Looking for', to: 'To', cc: 'Cc', bcc: 'Bcc', url: 'Address', uri: 'Address' };
  const keyName = (k) => KEYS[String(k).toLowerCase()] || cap(String(k).replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[_\-.]+/g, ' ').trim().toLowerCase().split(' ').map((x) => (CAPS.test(x) ? x.toUpperCase() : x)).join(' '));
  const SETTING = /(?:^|_)(?:ids?|uuid|guid|cursor|token|limit|offset|page|page_size|per_page|page_number|max|maximum|max_results|min|format|include|includes|exclude|fields?|sort|sort_by|order|order_by|direction|filters?|sorts|options|settings|config|pagination|version|locale|lang|language|timezone|time_zone|tz|type|kind|mode|object|schema|hash|etag|signature|color|icon|cover|archived|url|link|href|uri|slug|ref|key|scope|scopes|dry_run|verbose|depth|response_format|created_time|updated_time|last_edited_time|created_at|updated_at|mime_type|status_code)$/i;
  const CODE = /^(?:[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}|[0-9a-f]{16,}|(?=[^\s]*\d)[A-Za-z0-9_\-+/=]{20,}|[a-z]{1,8}_[A-Za-z0-9]{8,})$/;
  const snake = (k) => String(k).replace(/([a-z\d])([A-Z])/g, '$1_$2').replace(/[\s-]+/g, '_').toLowerCase();
  const plainly = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
  /** An object's values worth reading: { rows: [[label, value]], hid } (`hid`: some were only settings, ids or codes). `links`: an address counts. */
  function values(o, links) {
    const rows = []; let hid = false;
    const add = (k, v) => { if (rows.length < 14) rows.push([keyName(k), v]); else hid = true; };
    const go = (k, v, deep) => {
      if (v == null || v === '') return; const sk = snake(k);
      if (typeof v === 'boolean' || (SETTING.test(sk) && !(links && /^(?:url|uri|link)$/.test(sk)))) { hid = true; return; }
      if (Array.isArray(v)) { const l = v.map((x) => (isObj(x) ? mainOf(x) : plainly(x))).filter((x) => x && !CODE.test(x)); if (l.length) add(k, l.slice(0, 12).join(l.some((x) => x.length > 30) ? '\n' : ', ')); if (l.length < v.length || l.length > 12 || v.some(isObj)) hid = true; return; }
      if (isObj(v)) { if (deep > 2) { hid = true; return; } for (const [k2, v2] of Object.entries(v)) go(/^(?:value|text|content|name|title|properties|data|date_time|datetime)$/i.test(snake(k2)) && !isObj(v2) ? k : k2, v2, deep + 1); return; }
      const t = plainly(v); if (!t || CODE.test(t)) { hid = true; return; } add(k, t);
    };
    for (const [k, v] of Object.entries(o)) go(k, v, 0);
    return { rows, hid };
  }
  const MAIN = ['title', 'name', 'subject', 'summary', 'display_name', 'displayName', 'full_name', 'label', 'text', 'content', 'snippet', 'description', 'message', 'email', 'url'];
  function mainOf(o) { for (const k of MAIN) { const v = o[k], t = plainly(v) || (Array.isArray(v) && v.length ? v.map((x) => (isObj(x) ? x.plain_text || (isObj(x.text) ? x.text.content : x.text) || '' : plainly(x))).join('') : isObj(v) ? plainly(v.content) || plainly(v.text) || plainly(v.name) : ''); if (t && typeof t === 'string' && !CODE.test(t)) return t.replace(/\s+/g, ' ').slice(0, 200); } const p = isObj(o.properties) ? mainOf(o.properties) || Object.values(o.properties).map((x) => (isObj(x) && Array.isArray(x.title) ? mainOf(x) : '')).find(Boolean) : ''; return p || ''; }
  /** An app's answer to read: { head, text } or { rows }, with `hid` when there is more behind "Show all". `noun`: what was asked for ("pages"). */
  function answer(t, noun, looked) {
    const s = String(t || ''), o = json(s); if (o === undefined) return { text: s, hid: false };
    let list = Array.isArray(o) ? o : null, name = '';
    if (!list && isObj(o)) { const look = (x, d) => { for (const [k, v] of Object.entries(x)) if (Array.isArray(v) && (!v.length || v.some(isObj))) { list = v; name = snake(k).replace(/_/g, ' '); return; } if (d < 2) for (const v of Object.values(x)) if (!list && isObj(v)) look(v, d + 1); }; if (!mainOf(o)) look(o, 0); }
    if (list && list.every((x) => typeof x === 'string' || typeof x === 'number')) return { text: list.join('\n') || 'Nothing found', hid: false };
    if (list) {
      if (!list.length) return { text: 'Nothing found', hid: true };
      const l = list.map((x) => (isObj(x) ? mainOf(x) : plainly(x))).filter(Boolean);
      if (l.length) { const many = !/^(?:results?|items?|data|values?|entries|records?|list|content|objects?|nodes|edges|hits|matches)$/.test(name) && /s$/.test(name) ? name : /[^s]s$/.test(noun || '') ? noun : 'results', n = list.length; return { head: (looked ? 'Found ' : '') + n + ' ' + (n === 1 ? many.replace(/ies$/, 'y').replace(/s$/, '') : many), text: l.join('\n'), hid: true }; }
      return { text: s, hid: false };
    }
    if (!isObj(o)) return { text: s, hid: false };
    const said = isObj(o.error) ? o.error.message : typeof o.error === 'string' ? o.error : typeof o.message === 'string' && Object.keys(o).length < 5 ? o.message : ''; if (said) return { text: String(said), hid: true };
    const v = values(o, true); return v.rows.length ? { rows: v.rows, hid: true } : { text: JSON.stringify(o, null, 2), hid: false, code: true };
  }
  const SIGNED_OUT = /\b(?:not signed in|sign(?:ed)?[ -]?in (?:again|has ended|needed|expired)|sign in again|unauthori[sz]ed|invalid[_ ](?:token|grant)|token (?:has |was |is )?(?:expired|revoked|invalid)|expired token|authentication (?:required|failed)|not authenticated|re-?authenticat|reauthori[sz]e|HTTP 401|status(?: code)?:? 401|\b401\b.{0,20}(?:error|unauth))/i;
  /** A helper's words without the marks of their formatting (its stars, hashes and backquotes), and without what is only for the AI. */
  const soft = (t) => String(t || '').replace(/\n+agentId: [\s\S]*$/, '').replace(/\*\*([^*\n]+)\*\*/g, '$1').replace(/^#{1,6}\s+/gm, '').replace(/(^|[^`])`([^`\n]+)`(?!`)/g, '$1$2').trim();
  /** A read file's lines as they are numbered here: "12 text". */
  const numbered = (t) => { const l = String(t).split('\n'); return l.filter((x) => /^\s*\d+(?:→|\t)/.test(x)).length * 2 > l.length ? l.map((x) => x.replace(/^\s*(\d+)(?:→|\t)/, '$1 ')).join('\n') : String(t); };
  const bareUrl = (u) => String(u || '').replace(/^https?:\/\/(?:www\.)?/i, '').replace(/\/$/, '');
  // (GitHub's own steps whose names are not a verb and its thing.)
  const GITHUB = { 'Push branch': ['push', 'a branch'], 'Pull from GitHub': ['pull', 'from GitHub'], 'Auto-fix': ['change', 'Auto-fix'], Review: ['review', 'a pull request'], 'Security review': ['check', 'the security'] };
  window.ToolWords = { GITHUB, ing, past, toolWords, words, ended, summary, json, values, answer, keyName, soft, numbered, bareUrl, TOOLS, SIGNED_OUT };

  /** `X`: what coder.js lends it. See `make` there. */
  window.makeToolLine = function (X) {
    const { S, esc } = X, phone = () => !!(window.gfPhoneUI && window.gfPhoneUI.on()), full = () => X.verbose(), inSheet = () => phone() && !full();
    let lines = new Map(), copies = new Map(), sheet = null, fresh = '', freshT = 0;
    const isOpen = (k) => X.open(k), noPre = (c) => String(c || '').replace(/^“[^”\n]*” · /, '');

    // ── ONE STEP ── what it is, in words: { kind, app, base | name + now, what, inn, out, code }.
    function look(it) {
      const { e, r } = it, bad = it.bad, tool = String(e.tool || ''), cmd = X.clean(noPre(e.command), tool), one = cmd.split('\n')[0].trim(), who = (/^“([^”\n]*)” · /.exec(String(e.command || '')) || [])[1] || '';
      const pre = who && e.id && /^h\d+-/.test(String(e.id)) ? who + ' · ' : '', raw = r ? X.plain(String(r.output == null ? '' : r.output)).replace(/\s+$/, '') : '', given = typeof e.input === 'string' ? json(e.input) : undefined, c = X.changeOf(r);
      const D = (o) => ({ kind: 'tool', bad, out: raw, outCode: false, ...o, what: pre + (o.what || '') });
      if (it.help) return { kind: 'help', bad, base: ['run', 'a helper'], what: it.help.name, inn: it.help.task, out: it.help.out, run: it.run };
      // (Not done yet: a Mate asked first, and what was asked is on its card.)
      const asked = r && !it.run ? /^Asked you first: ([\s\S]+)$/.exec(X.said(r)) : null; if (asked) return D({ name: 'Asked you first', what: asked[1].split('\n')[0], inn: asked[1], out: 'Waiting for your OK' });
      if (!tool || tool === 'bash') return D({ kind: 'cmd', base: ['run', 'a command'], nowIs: 'Running', what: one, inn: cmd, innCode: true, innSee: true, outCode: true });
      if (X.github(e)) { const g = X.github(e), t = GITHUB[g] ? { base: GITHUB[g] } : toolWords(g, 'GitHub'); return D({ kind: 'app', app: 'GitHub', ...(t.base ? { base: t.base } : { base: ['use', t.title] }), what: pre + 'GitHub', inn: one, given, out: soft(raw) }); }
      if (tool === 'connector' || tool === 'mcp') {
        const m = tool === 'mcp' ? null : /^([^:\n]{1,80}): ([\s\S]+)$/.exec(cmd), app = cap(m ? m[1].trim() : tool === 'mcp' && !/^all connectors$|,/.test(one) ? one : 'Connectors'), t = tool === 'mcp' ? { base: ['look at', 'its files'] } : toolWords(m ? m[2] : cmd, m ? m[1].trim() : ''), base = t.base || ['use', t.title || app];
        return D({ kind: 'app', app, base, given, appRaw: true, noun: (base[1] || '').replace(/^(?:your|an?|the) /, '').split(/ (?:by|from|in|for|to|with|of|on) /)[0], looked: /^(?:search|look for)$/.test(base[0]), what: pre + app });
      }
      if (tool === 'browser') { const w = X.browser(e, r), q = /^(.*?) “([\s\S]*)”$/.exec(w.past), url = w.url; return url ? D({ base: ['open', 'a web page'], what: bareUrl(url), inn: url, watch: url }) : q && !bad ? D({ name: q[1], now: w.now.replace(/ “[\s\S]*$/, ''), what: q[2], inn: q[2] }) : D({ name: bad && !/^(?:Did|Could)n’t /.test(w.past) && w.tried ? w.tried : w.past, now: w.now, inn: w.past }); }
      if (tool === 'workflow') { const w = X.workflow(e); return D({ base: TOOLS.workflow, what: w.name + (it.run && w.at ? ' · ' + w.at : ''), inn: w.name, out: w.out || raw }); }
      if (/^(?:write|edit|notebook_edit)$/.test(tool)) { const over = tool === 'write' && c && c.kind === 'update'; return D({ base: over ? ['write', 'a file'] : TOOLS[tool], what: file(one), inn: cmd, innCode: true, given: full() ? given : undefined, change: !bad && c ? c : null, outCode: true }); }
      if (tool === 'read') return D({ base: TOOLS.read, what: file(one.replace(/ \((?:@-mentioned|again, after the summary)\)$/, '')), inn: cmd, innCode: true, given: full() ? given : undefined, out: numbered(raw), outCode: true });
      if (tool === 'grep' || tool === 'glob' || tool === 'web_search') { const m = /^"((?:[^"\\]|\\.)*)"( in [\s\S]+)?$/.exec(cmd); let q = m ? m[1] : cmd; if (m) try { q = JSON.parse('"' + m[1] + '"'); } catch (x) { /* as it came */ } return D({ base: TOOLS[tool], what: q, inn: q + (m && m[2] ? m[2] : ''), innCode: tool !== 'web_search', given: full() ? given : undefined, outCode: tool !== 'web_search', ...(tool === 'web_search' ? { out: soft(raw) } : {}) }); }
      if (tool === 'web_fetch') return D({ base: TOOLS.web_fetch, what: bareUrl(one), inn: one, given: isObj(given) && (given.prompt || full()) ? given : undefined, links: true, out: soft(raw) });
      if (tool === 'monitor' || tool === 'stop_job' || tool === 'clone' || tool === 'lsp' || tool === 'send_file' || tool === 'skill') { const n = r && Number.isInteger(r.sentCount) ? r.sentCount : 0; return D({ base: n > 1 ? ['send', 'you ' + n + ' files'] : TOOLS[tool], what: one, inn: cmd, given, outCode: tool !== 'skill' && tool !== 'send_file' }); }
      // (Any other: its own verb, and what it was done to beside it when that is short.)
      const said = X.said(r), verb = X.verbNow(e, it, bad), v2 = verb.replace(/\ban agent\b/g, 'a helper').replace(/\bagents\b/g, 'helpers'), wide = one.length > 34 || /\s/.test(v2);
      if (!said && !/\s/.test(v2) && DOES.test(v2)) return D({ base: [v2.toLowerCase(), wide ? '' : one], what: wide ? one : '', inn: cmd || v2, given }); // (named by what it does: "Publish")
      return D({ name: said || (wide || !one ? v2 : v2 + ' ' + one), now: wide || !one ? X.nowVerb(v2) : X.nowVerb(v2) + ' ' + one, what: said ? '' : wide ? one : '', inn: r && typeof r.sent === 'string' && r.sent ? X.plain(r.sent) : cmd || said || v2, given: r && r.sent ? undefined : given });
    }
    const file = (p) => (/^(?:[A-Za-z]:)?[\\/]|^~\//.test(p) ? p.replace(/^.*[\\/](?=[^\\/])/, '') : p);
    const pastOf = (d) => (d.base ? ended(d.base, d.bad) : d.name), nowOf = (d) => (d.base ? words(d.base, 'ing') : d.now);
    /** A Mate's one step for several helpers is a row for each. */
    function spread(items) {
      return items.flatMap((it) => {
        const h = X.helpers(it.e, it.r); return h ? h.map((x, n) => ({ ...it, help: x, bad: !!x.bad, run: it.run && !x.out, rk: it.rk + '#' + n, i: it.i })) : [it];
      });
    }
    const icon = (d) => '<span class="tl-i' + (d.kind === 'app' ? ' is-app' : '') + '" aria-hidden="true">' + (d.kind === 'app' ? X.logo(d.app) : I[d.kind] || I.tool) + '</span>';
    const warn = '<span class="tl-w" role="img" aria-label="Failed">' + I.warn + '</span>', chev = '<span class="tl-ch" aria-hidden="true">' + I.chev + '</span>';

    // ── THE TWO BOXES ──
    const cutAt = 4, longest = 700;
    function box(id, b, bad) {
      const all = isOpen(id + ':all'), lab = b.lab, raw = b.raw, more = (t) => '<button type="button" class="tl-more" data-tl-all="' + esc(id + ':all') + '">' + t + '</button>';
      let h = '', copy = '', code = b.code === true;
      if (b.diff) {
        const rows = b.diff, show = all ? rows : rows.slice(0, cutAt); code = true; copy = rows.map(([k, , t]) => (b.made ? '' : k === 'add' ? '+ ' : k === 'del' ? '- ' : '  ') + t).join('\n');
        h = '<div class="tl-diff">' + show.map(([k, , t]) => '<div class="tl-dl is-' + k + '">' + (k === 'add' ? '+ ' : k === 'del' ? '- ' : '  ') + esc(t) + '</div>').join('') + '</div>' + (show.length < rows.length ? more((rows.length - show.length) + ' more line' + (rows.length - show.length === 1 ? '' : 's')) : '');
      } else if (raw && all) { code = true; copy = raw; h = esc(raw); }
      else if (b.rows) { copy = b.rows.map(([k, v]) => k + ': ' + v).join('\n'); h = b.rows.map(([k, v]) => '<div class="tl-kv"><small>' + esc(k) + '</small>' + esc(v.length > longest && !all ? v.slice(0, longest) + '…' : v) + '</div>').join('') + (raw ? more('Show all') : ''); }
      else if (b.text) {
        const l = b.text.split('\n'), few = all ? l : l.slice(0, cutAt), t = few.join('\n'), long = !all && !code && t.length > longest, left = l.length - few.length; copy = b.text;
        h = (b.head ? '<small class="tl-hd">' + esc(b.head) + '</small>' : '') + (b.see ? X.see(t) : esc(long ? t.slice(0, longest) + '…' : t)) + (left ? more(left + ' more line' + (left === 1 ? '' : 's')) : long || raw ? more('Show all') : '');
        if (b.head) copy = b.head + '\n' + copy;
      }
      if (b.pics) h += b.pics;
      const none = !h; if (copy) copies.set(id, copy);
      return '<div class="tl-lab"><span>' + lab + '</span>' + (copy ? '<button type="button" class="tl-cp" data-tl-copy="' + esc(id) + '" aria-label="Copy the ' + lab.toLowerCase() + '">' + I.copy + '</button>' : '') + '</div><div class="tl-box' + (none ? ' is-none' : code ? ' is-code' : '') + (bad ? ' is-bad' : '') + '"' + (code && !none ? ' translate="no"' : '') + '>' + (h || 'No ' + lab.toLowerCase()) + '</div>';
    }
    const pretty = (o, s) => { try { return X.plain(JSON.stringify(o, null, 2)); } catch (e) { return s; } };
    function inside(it, d) {
      const { e, r } = it, rk = it.rk; let a, o = null;
      if (isObj(d.given)) { const v = values(d.given, d.links === true || !d.appRaw); a = v.rows.length ? { rows: v.rows, raw: v.hid || full() ? pretty(d.given) : '' } : { text: pretty(d.given), code: true }; } // (only settings: shown as they are, there is nothing else)
      else a = typeof e.input === 'string' && e.input && d.appRaw ? { text: X.plain(e.input), code: true } : { text: d.appRaw ? '' : String(d.inn || '').trim(), code: d.innCode === true, see: d.innSee === true };
      if (r && !it.run) {
        const pics = it.help ? '' : X.pics(r);
        if (d.change) { const rows = d.change.big ? [] : X.diff(d.change); o = rows.length ? { diff: rows, made: d.change.kind === 'create' } : { text: d.change.big ? 'Too big to show here' : '' }; }
        else if (d.appRaw && SIGNED_OUT.test(d.out) && d.bad) o = { text: d.app + ' isn’t signed in.', raw: d.out };
        else if (d.appRaw) { const x = answer(d.out, d.noun, d.looked && !d.bad), j = x.hid ? json(d.out) : undefined; o = { head: x.head, text: x.text, rows: x.rows, code: x.code, raw: x.hid ? (j === undefined ? d.out : pretty(j, d.out)) : '' }; }
        else o = { text: /^\((?:no output|Bash completed with no output)\)$/i.test(d.out.trim()) ? '' : d.out, code: d.outCode === true };
        if (pics) o.pics = pics;
      }
      const why = d.bad ? (r && r.timedOut ? 'Failed (timed out)' : d.kind === 'cmd' && r && Number(r.code) > 0 ? 'Failed (exit code ' + Number(r.code) + ')' : 'Failed') : it.stopped ? 'Stopped' : '';
      return '<div class="tl-in' + (fresh === rk ? ' is-new' : '') + '"><div>' + (e.tool === 'agent' ? X.agentNote(e) : '') + box(rk + ':in', { ...a, lab: 'Input' }) + (o ? box(rk + ':out', { ...o, lab: 'Output' }, d.bad) : '') + (why ? '<div class="tl-why' + (d.bad ? '' : ' is-still') + '">' + (d.bad ? I.warn : '') + esc(why) + '</div>' : '') +
        (it.run && (it.move || it.from) ? '<div class="tl-foot">' + (it.from ? '<span class="tl-time">Running · <span data-tl-from="' + it.from + '">' + esc(X.time(it.from)) + '</span></span>' : '') + (it.move || '') + '</div>' : '') + (d.watch && X.watches() ? '<div class="tl-foot"><button type="button" class="tl-watch" data-tl-watch="' + esc(d.watch) + '" data-tip="Open the Browser pane on this page">Watch</button></div>' : '') + '</div></div>';
    }
    function row(it) {
      const d = look(it), rk = it.rk, open = isOpen(rk);
      return '<div class="tl-row' + (open ? ' is-open' : '') + (it.run ? ' is-run' : '') + (d.bad ? ' is-bad' : '') + '" data-tl-at="' + esc(rk) + '"><button type="button" class="tl-rh" data-tl-row="' + esc(rk) + '" aria-expanded="' + open + '">' + icon(d) +
        '<span class="tl-rt"><span class="tl-nm' + (it.run ? ' tl-now' : '') + '">' + esc(it.run ? nowOf(d) : pastOf(d)) + '</span>' + (d.what ? '<span class="tl-dt">' + (d.innSee ? X.see(d.what.slice(0, 200)) : esc(d.what.slice(0, 200))) + '</span>' : '') + '</span>' + (d.bad ? warn : '') + chev + '</button>' + (open ? inside(it, d) : '') + '</div>';
    }

    // ── THE LINE ── `items`: [{ e, i, r, bad, run, stopped, rk }]; `cur`: the one it names while it works, or null once all are done.
    // (Words only, so it starts where the bubble's words do: a step's icon is in the opened list. 2026-12-30.)
    function line(k, items, cur, move) {
      const all = spread(items), one = cur ? all.find((x) => x.e === cur.e && x.run) || all.find((x) => x.e === cur.e) || cur : null, done = all.filter((x) => !x.run), said = summary(done.map((x) => { const d = look(x); return { kind: d.kind, app: d.app, bad: x.bad }; })), d = one ? look(one) : null;
      if (cur) for (const x of all) if (x.e === cur.e) { x.from = Number(cur.from) || 0; if (move) x.move = move.replace(' hidden', ''); }
      const title = d && !said ? [d.nowIs || nowOf(d), d.what].filter(Boolean).join(' ') : said, open = inSheet() ? !!sheet && sheet.k === k : isOpen(k), bad = !d && all.some((x) => x.bad);
      lines.set(k, { title, rows: () => all.map((x) => [x.rk, row(x)]) });
      return '<div class="tl' + (d ? ' is-live' : '') + (open ? ' is-open' : '') + '"' + (d ? ' role="status"' : '') + '><button type="button" class="tl-line ' + (d ? 'tl-live' : 'tl-done') + '" data-tl="' + esc(k) + '" aria-expanded="' + open + '"' + (inSheet() ? ' aria-haspopup="dialog"' : '') + '>' +
        (d ? '<span class="tl-now">' + esc(d.nowIs || nowOf(d)) + '</span>' + (d.what ? ' <span class="tl-what">' + (d.innSee ? X.see(d.what.slice(0, 200)) : esc(d.what.slice(0, 200))) + '</span>' : '') : '<span class="tl-words">' + esc(said) + '</span>' + (bad ? warn : '')) + chev + items.map((x) => X.mark(x.e)).join('') + '</button>' + (move ? move : '') + '</div>' +
        (open && !inSheet() ? '<div class="tl-list" data-tl-list="' + esc(k) + '">' + all.map(row).join('') + '</div>' : '');
    }

    // ── THE PANEL ON A PHONE ── stays up to date as the chat is drawn again; it goes when its line does, or the window gets wide.
    function show(k) {
      const L = lines.get(k), P = window.gfPhoneUI; if (!L || !P || !P.panel) return;
      const p = P.panel('ph-sheet tl-sheet', L.title, '<span class="ph-grab tl-grab" aria-hidden="true"></span><div class="tl-top"><button type="button" class="tl-x" data-tl-x aria-label="Close">' + I.x + '</button><h2></h2></div><div class="tl-list"></div>');
      sheet = { k, p, had: new Map() }; p.box.parentNode.classList.add('is-tl'); p.box.addEventListener('click', press); fill();
      const b = X.root().querySelector('[data-tl="' + CSS.escape(k) + '"]'); if (b) b.setAttribute('aria-expanded', 'true');
    }
    function fill() {
      const L = sheet && lines.get(sheet.k), box = sheet && sheet.p.box; if (!L) return;
      box.setAttribute('aria-label', L.title); const h = box.querySelector('h2'); if (h.textContent !== L.title) h.textContent = L.title;
      const list = box.querySelector('.tl-list'), rows = L.rows(), at = document.activeElement, was = at && list.contains(at) ? ['data-tl-row', 'data-tl-all', 'data-tl-copy'].map((a) => at.getAttribute(a) && '[' + a + '="' + CSS.escape(at.getAttribute(a)) + '"]').find(Boolean) || '' : null;
      let prev = null; const now = new Map();
      for (const [rk, html] of rows) {
        const same = html.replace(/(data-tl-from="\d+">)[^<]*/, '$1'); /* (its seconds tick on their own) */ let el = sheet.had.get(rk); if (!el || el.same !== same) { const t = document.createElement('template'); t.innerHTML = html; const n = t.content.firstChild; if (el) el.n.replaceWith(n); el = { n, same }; }
        const want = prev ? prev.nextSibling : list.firstChild; if (want !== el.n) list.insertBefore(el.n, want); prev = el.n; now.set(rk, el);
      }
      for (const [rk, el] of sheet.had) if (!now.has(rk)) el.n.remove(); sheet.had = now;
      if (was !== null && !list.contains(document.activeElement)) { const b = (was && list.querySelector(was)) || (was && at.closest && list.querySelector('[data-tl-row="' + CSS.escape(String((/"(.*):(?:in|out):all"$/.exec(was) || [])[1] || '')) + '"]')) || box; b.focus({ preventScroll: true }); }
    }
    /** Shut in any way (its X, Escape, Back, a pull): the steps in it are closed for the next time. */
    function gone() { const k = sheet.k; sheet = null; for (const x of Object.keys(S.open)) if (x.startsWith(k + ':')) delete S.open[x]; const b = X.root() && X.root().querySelector('[data-tl="' + CSS.escape(k) + '"]'); if (b) { b.setAttribute('aria-expanded', 'false'); if (document.activeElement === document.body) b.focus({ preventScroll: true }); } }
    new MutationObserver(() => { if (sheet && !sheet.p.box.isConnected) gone(); }).observe(document.body || document.documentElement, { childList: true });

    // ── PRESSES ── one listener for the chat and the panel; what is drawn again keeps none of its own.
    async function press(ev) {
      const b = ev.target.closest && ev.target.closest('button'); if (!b) return; const D = b.dataset;
      if (D.tlX !== undefined) return sheet && sheet.p.close();
      if (D.tl) { if (inSheet()) return show(D.tl); X.toggle(D.tl); return again(); }
      if (D.tlRow) { const rk = D.tlRow, on = !isOpen(rk); if (!full()) { const k = sheet ? sheet.k : (b.closest('[data-tl-list]') || { dataset: {} }).dataset.tlList || rk; for (const x of Object.keys(S.open)) if (x.startsWith(k + ':')) delete S.open[x]; } S.open[rk] = on; fresh = on ? rk : ''; clearTimeout(freshT); freshT = setTimeout(() => { fresh = ''; }, 420); return again(); }
      if (D.tlAll) { S.open[D.tlAll] = true; return again(); }
      if (D.tlWatch) { if (sheet) sheet.p.close(); return X.watch(D.tlWatch); }
      if (D.tlCopy) { const t = copies.get(D.tlCopy); if (t == null) return; try { await navigator.clipboard.writeText(t); } catch (e) { return X.note('It could not be copied.'); } b.classList.add('is-ok'); b.innerHTML = I.ok; b.setAttribute('aria-label', 'Copied'); setTimeout(() => { if (!b.isConnected) return; b.classList.remove('is-ok'); b.innerHTML = I.copy; b.setAttribute('aria-label', 'Copy'); }, 1100); return; }
      if (sheet && D.bgMove !== undefined && sheet.p.box.contains(b)) { const r = X.root().querySelector('.tl [data-bg-move]'); if (r) { b.disabled = true; r.click(); } }
    }
    const again = () => { if (S.turnMin) S.turnMin.h = 0; X.draw(); };
    document.addEventListener('click', (ev) => { const r = X.root(); if (r && r.contains(ev.target) && ev.target.closest('.tl, .tl-list')) press(ev); });
    return { line, look, spread, icon, begin() { lines = new Map(); copies = new Map(); }, after() { if (!sheet) return; if (!lines.has(sheet.k) || !inSheet()) sheet.p.close(); else fill(); }, words: (it) => { const d = look(spread([it])[0]); return [d.nowIs || nowOf(d), d.what].filter(Boolean).join(' '); }, shown: () => (sheet ? sheet.k : '') };
  };
})();
