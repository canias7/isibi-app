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
  const PAST = { run: 'ran', read: 'read', write: 'wrote', find: 'found', get: 'got', set: 'set', put: 'put', take: 'took', make: 'made', send: 'sent', build: 'built', choose: 'chose', begin: 'began', draw: 'drew', give: 'gave', hide: 'hid', pay: 'paid', say: 'said', sell: 'sold', show: 'showed', split: 'split', tell: 'told', undo: 'undid', do: 'did', go: 'went', bring: 'brought', buy: 'bought', leave: 'left', quote: 'quoted', reset: 'reset', sync: 'synced', lay: 'laid', hang: 'hung' };
  const TWICE = /^(?:run|set|put|get|begin|stop|plan|submit|cut|tag|ship|drop|log|swap|map|chat|pin|unpin|scan|skip|trim|zip|unzip|commit|refer|transfer|split|reset|grab|star|enrol|drag|cancel|ban|clip|crop|snap|wrap|step|flag|plot|format)$/;
  const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
  const first = (v, f) => { const m = /^(\S+)(.*)$/s.exec(v); return m ? f(m[1]) + m[2] : v; };
  const each = (v, f) => v.split(/( (?:or|and) )/).map((x, i) => (i % 2 ? x : first(x, f))).join(''); // ("create or update")
  const ing = (v) => each(v, (w) => (TWICE.test(w) && w !== 'format' ? w + w.slice(-1) : /ie$/.test(w) ? w.slice(0, -2) + 'y' : /[^eo]e$/.test(w) ? w.slice(0, -1) : w) + 'ing');
  const past = (v) => each(v, (w) => PAST[w] || (/e$/.test(w) ? w + 'd' : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ied' : (TWICE.test(w) ? w + w.slice(-1) : w) + 'ed'));
  // What a tool's first word says, in everyday words; the ones that change nothing keep their past even when they failed ("Looked for a meeting").
  const SAME = { get: 'look at', fetch: 'look at', retrieve: 'look at', view: 'look at', show: 'look at', describe: 'look at', inspect: 'look at', list: 'look at', browse: 'look through', load: 'look at', query: 'search', lookup: 'look up', find: 'look for', locate: 'look for', execute: 'run', invoke: 'run', call: 'run', new: 'create', insert: 'add', upsert: 'save', uncomplete: 'reopen', modify: 'change', patch: 'change', edit: 'edit', email: 'send', trigger: 'start', launch: 'start', make: 'create', respond: 'reply' };
  const VERBS = new Set('use tag search read look check open create add write update change edit delete send reply draft post move copy run upload download share book schedule cancel archive label star mark export import generate publish deploy invite assign comment close merge save set start stop complete count analyze summarize convert duplicate rename restore connect sync test validate apply append submit approve suggest compare track render refund pay resolve enable disable subscribe unsubscribe play pause join leave forward transcribe translate review explain ask answer plan build log register request accept decline reject confirm rerun retry resume scan crawl scrape extract remove trash unlabel finalize fork reset rebase push switch skip follow unfollow reschedule manage enrich buy filter toggle estimate calculate classify restart scale revoke grant rotate print unlock transition resize perform commit prepare unarchive reopen'.split(' '));
  const LOOKS = /^(?:search|read|look|check|count|compare|analyze|summarize|review|explain)\b/;
  const MANY = /^(?:content|contents|data|info|information|metadata|feedback|access|history|text|docs|web|mail|code|sql|help|news|weather|usage|progress|activity|availability|everything|anything|me|people|media|music|traffic|money|inventory|time|status|analytics|details|children|playing)$/;
  const CAPS = /^(?:id|url|sql|api|pdf|csv|html|css|json|crm|faq|dns|ssl|seo|ai|ui|ip|sms|hr|pr|sku|vat|tv|gif|kpi|ceo|xml|svg|mcp|aws|s3|jql|apis|urls|ids)$/;
  const JOINS = /^(?:by|from|in|for|to|with|of|on|and|or|as|at|into|using|via|about|inside|across|between)$/;
  const NAMED = /^(?:an?|the|your|my|all|this|that|any|some|every|each|it|them|\d+)$/;
  // Names of products, written as they are ("a Jira issue"), and things there is one of ("Moved an item to a folder").
  const PROPER = new Map('GitHub GitLab Slack Notion Gmail Google Figma Jira Confluence Atlassian Vercel Zapier Stripe Shopify HubSpot Salesforce Airtable Asana Trello YouTube LinkedIn Instagram Facebook WhatsApp Telegram Discord Dropbox Excel Outlook Spotify Supabase TypeScript JavaScript Python GraphQL'.split(' ').map((x) => [x.toLowerCase(), x]));
  const THING = /^(?:email|message|thread|event|channel|comment|issue|task|page|folder|list|sheet|spreadsheet|table|row|queue|playlist|team|design|document|file|contact|customer|project|cart|board|card|record|note|ticket|user|group|campaign|calendar|meeting|template|workspace|guest|deal|company|order|product|review|conversation|chat|booking|recording|request|post|database|URL)$/;
  const plural = (x) => /[^s]s$/.test(x) && !/(?:canvas|us|is)$/.test(x);
  /** A connector tool's own name or title as words: { base: ['search', 'email threads'] }, or { title } when it starts with no verb we know. */
  function toolWords(raw, app) {
    let w = String(raw || '').replace(/^mcp__(?:.*?__)?/, ''), where = '', all = false; if (!/\s/.test(w)) w = w.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/([a-z])_s(?=_|$)/g, '$1s');
    w = w.replace(/[_\-./:]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
    const key = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ''), apps = String(app || '').split(/\s+/).map(key).filter(Boolean);
    while (w.length > 1 && (apps.includes(key(w[0])) || key(w[0]) === apps.join(''))) w = w.slice(1);
    if (w.length > 1 && key(w[0]) === 'api') w = w.slice(/^(?:get|post|put|patch|delete)$/i.test(w[1]) && w.length > 2 && VERBS.has(w[w.length - 1].toLowerCase()) ? 2 : 1);
    if (w.length > 2 && /^v\d+$/i.test(w[w.length - 1])) w = w.slice(0, -1);
    const own = String(app || '').split(/\s+/), known = (x) => { const y = x.toLowerCase(), k = apps.indexOf(key(x)); return k >= 0 && key(x) && /[A-Z]/.test(own.filter(key)[k] || '') && !THING.test(y) ? own.filter(key)[k] : PROPER.get(y) || ''; }, does = (x) => { const y = String(x || '').toLowerCase(); return SAME[y] || (VERBS.has(y) ? y : ''); };
    w = w.map((x) => (/^(?:api|url|id)s$/i.test(x) ? x.slice(0, -1).toUpperCase() + 's' : CAPS.test(x.toLowerCase()) ? x.toUpperCase() : /^[A-Z]{2,}$/.test(x) && w.length > 1 ? x : known(x) || (/\s/.test(raw) && /[a-z][A-Z]/.test(x) ? x : x.toLowerCase())));
    // (Another app's name first, or a plain thing: "gmail_find_email", "bookings.cancel", "conversations_add_message", "bulk_update_products".)
    if (!does(w[0])) {
      const at = w.findIndex((x) => does(x)), before = w.slice(0, Math.max(0, at)), named = before.length > 0 && before.length < 3 && PROPER.has(before[0].toLowerCase()) && at < w.length - 1;
      if (named) { where = ' in ' + before.map(cap).join(' '); w = w.slice(at); }
      else if (at === 1 && w.length > 2 && (/^(?:bulk|batch|quick)$/.test(w[0]) || plural(w[0]) || THING.test(w[0]))) w = w.slice(1);
      else if (w.length > 1 && /^(?:list|read|write|create|cancel|update|delete|remove|get|search|add|send|find)$/.test(w[w.length - 1]) && (plural(w[w.length - 2]) || THING.test(w[w.length - 2]) || w[0] === 'web')) { const n = w.slice(0, -1), l = n.length - 1, d = w[l + 1]; if (!/^(?:list|search|find)$/.test(d)) n[l] = n[l].replace(/ies$/, 'y').replace(/([^s])s$/, '$1'); w = [d, ...n]; }
    }
    const v0 = (w[0] || '').toLowerCase(), v1 = does(v0), two = v1 && /^(?:or|and)$/.test(w[1] || '') && does(w[2]) ? does(w[2]) : '', v = two ? v1 + ' ' + w[1] + ' ' + two : v1; all = v0 === 'list';
    if (!v) return { title: cap(short(w.join(' '))) };
    let rest = w.slice(two ? 3 : 1).flatMap((x, i, l) => (x === 'my' ? 'your' : /^(?:me|self)$/.test(x) && l.length === 1 ? ['your', 'profile'] : x === 'all' && l.length === 1 ? 'everything' : x)); if (/^look (?:at|for|up)$/.test(v) && rest[0] === v.split(' ')[1]) rest = rest.slice(1); if (v === 'look' && rest[0] === 'up' && rest[1]) return { base: ['look up', art(rest.slice(1), 'look up')] };
    if (v === 'look' && !JOINS.test(rest[0] || '')) return { title: cap(short(w.join(' '))) };
    if (!rest.length) return v === 'search' && app ? { base: ['search', app] } : v === 'run' || !app ? { title: cap(w.join(' ')) } : LOOKS.test(v) ? { base: [v === 'read' ? 'read from' : v, app] } : { title: cap(w.join(' ')) };
    if (rest.length === 1 && known(rest[0]) === rest[0]) return { base: [v, rest[0]] };
    return { base: [v, short(art(rest, v, all) + where)] };
  }
  const short = (t) => (t.length > 80 ? t.slice(0, 80).replace(/\s+\S*$/, '') + '…' : t);
  function art(rest, v, list) {
    // (One thing after a small word has its "a" as well: "Replied to a comment". Only what is surely a thing: not "to production".)
    { const j = rest.findIndex((x) => /^(?:to|on|for|from|with|into|in)$/.test(x)), n = rest.slice(j + 1); if (j >= 0 && n.length && n.length < 4 && THING.test(n[n.length - 1]) && !NAMED.test(n[0].toLowerCase()) && !n.some((x) => JOINS.test(x))) rest = [...rest.slice(0, j + 1), ...art(n, '').split(' ')]; }
    const at = rest.findIndex((x) => JOINS.test(x)), noun = (at < 0 ? rest : rest.slice(0, at)), last = (noun[noun.length - 1] || '').toLowerCase(), all = rest.join(' ');
    if (!noun.length || NAMED.test(noun[0].toLowerCase())) return all;
    const many = list || plural(last) || MANY.test(last) || /^\d/.test(last) || /^(?:URLs|IDs|APIs)$/i.test(last);
    if (/^(?:web|internet)$/.test(last) && noun.length === 1) return 'the ' + all;
    if (v === 'search' && !(noun.length === 1 && THING.test(noun[0]))) return many && noun.length === 1 && at < 0 && !MANY.test(last) ? 'your ' + all : all;
    return many ? all : ((/^[A-Z]{2,}$/.test(noun[0]) ? /^[AEFHILMNORSX]/ : /^(?:[aeio]|hour|u[^sn]|un(?!i))/i).test(noun[0]) ? 'an ' : 'a ') + all;
  }

  // ── THE BUILT-IN TOOLS ── [verb, what it is done to].
  const TOOLS = { read: ['read', 'a file'], write: ['create', 'a file'], edit: ['edit', 'a file'], notebook_edit: ['edit', 'a notebook'], grep: ['search', 'files'], glob: ['search', 'files'], lsp: ['look up', 'code'], web_search: ['search', 'the web'], web_fetch: ['open', 'a web page'], clone: ['copy', 'a repository'], monitor: ['check', 'a background task'], stop_job: ['stop', 'a background task'], workflow: ['run', 'a workflow'], send_file: ['send', 'you a file'], skill: ['read', 'a skill'], setup: ['run', 'the setup script'] };
  // A STEP'S OWN WORDS, as the machine sent them ("Created a scheduled task", "List pages", "Clicked on the page"), as [verb, the rest]: so it says what it
  // does while it runs ("Creating …"), what it did, and what it only tried. null: no verb we know. (Kept apart from an app's verbs: these are our own.)
  const OWN = { 'Upload to page': ['upload', 'a file to a page'], 'Page quickstart': ['read', 'the page guide'], Pages: ['look at', 'pages'], 'Page data': ['look at', 'page data'], 'Query page data': ['search', 'page data'], 'Page comments': ['look at', 'comments'], 'Reply to comment': ['reply', 'to a comment'], 'Stop watching page': ['stop', 'watching a page'], Publish: ['publish', 'a page'], Schedule: ['look at', 'the schedule'], 'Cloud scheduled task': ['use', 'a cloud schedule'], 'Split view': ['open', 'a chat in split view'], 'Opened in split view': ['open', 'a chat in split view'], 'Exit the worktree': ['leave', 'the worktree'], 'Exit and remove the worktree': ['remove', 'the worktree'], 'Watch for changes': ['set', 'a watch'], Results: ['show', 'results'], 'Ran setup': ['run', 'the setup script'], 'Will come back': ['set', 'a time to come back'], 'Create issue': ['create', 'an issue'], 'Asked to': ['ask', 'to do this'], Paying: ['start', 'paying'], Paid: ['note', 'that it was paid'], 'Not paid': ['note', 'that it was not paid'] };
  const OWN_VERBS = new Map([...VERBS, 'list', 'get', 'make', 'take', 'go', 'fetch', 'find', 'show', 'query', 'turn', 'pin', 'unpin', 'watch', 'hang', 'enter', 'exit', 'hand', 'fill', 'type', 'click', 'right-click', 'double-click', 'triple-click', 'hover', 'drag', 'press', 'choose', 'scroll', 'wait', 'message', 'hide', 'put', 'try', 'undo', 'pull', 'clone', 'fork', 'note'].flatMap((v) => [[v, v], [past(v), v]]));
  function own(t) {
    const s = String(t || '').trim(); if (OWN[s]) return OWN[s]; const m = /^(\S+)(?: ([\s\S]*))?$/.exec(s), v = m ? OWN_VERBS.get(m[1].toLowerCase()) : ''; if (!v) return null;
    const rest = m[2] || '', one = /^(?:page|comment)$/.test(rest); // ("Read page")
    return [v, one ? 'a ' + rest : rest];
  }
  const words = (b, how) => cap((how === 'ing' ? ing(b[0]) : how === 'past' ? past(b[0]) : b[0]) + (b[1] ? ' ' + b[1] : ''));
  /** Its words once it ended: one that failed never says it did what it did not ("Tried to create a file"). */
  const ended = (b, bad) => (bad && !LOOKS.test(b[0]) && !/^(?:run|try)$/.test(b[0]) && !(b[0] === 'ask' && /^(?:you|to)\b/.test(b[1] || '')) ? 'Tried to ' + b[0] + (b[1] ? ' ' + b[1] : '') : words(b, 'past'));

  /** What ends the output of a step that your Stop ended while it ran: it did not fail. */
  const STOPPED = /\n?\((?:stopped by the owner while it ran|stopped when the turn ended)\)$/;
  /** Why a step a Mate did not take was not taken, in a word: '' for one it did take. */
  const notTaken = (out) => {
    const m = /^not (?:done|run|sent|written): ([^\n]*)/i.exec(String(out || '')); if (!m) return '';
    return /^(?:you|the owner|the person) said no\b/i.test(m[1]) ? 'Declined' : /\bnever\b|\bcheck stopped\b|\bsettings (?:don.t|say)\b|\blimit\b|\bcan.t ask\b|\bPlan mode\b|\bonly looks things up\b/i.test(m[1]) ? 'Blocked' : 'Not done';
  };
  /** The line once the steps are done: "Ran 3 commands (1 failed), used Notion and Calendly, used 6 tools, ran 2 helpers". `l`: [{ kind, app, bad }]. */
  function summary(l) {
    const not = (w) => { const n = l.filter((x) => x.no === w).length; if (n) parts.push(n + ' ' + w.toLowerCase()); };
    const of = (k) => l.filter((x) => x.kind === k && !x.no), n = (x, one) => x.length + ' ' + one + (x.length === 1 ? '' : 's'), bad = (x) => { const b = x.filter((y) => y.bad).length; return b ? ' (' + b + ' failed)' : ''; };
    const c = of('cmd'), a = of('app'), t = of('tool'), h = of('help'), names = [...new Set(a.map((x) => x.app))], parts = [];
    if (c.length) parts.push('ran ' + n(c, 'command') + bad(c));
    if (a.length) parts.push('used ' + (names.length > 2 ? names.slice(0, 2).join(', ') + ' and ' + (names.length - 2) + ' more' : names.join(' and ')) + bad(a));
    if (t.length) parts.push('used ' + n(t, 'tool') + bad(t));
    if (h.length) parts.push('ran ' + n(h, 'helper') + bad(h));
    not('Blocked'); not('Declined'); not('Not done');
    if (l.some((x) => x.kind === 'asked')) parts.push('asked you first'); // (not done: it is on its card)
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
  const SQL = /^\s*(?:select\b[\s\S]*(?:\bfrom\b|\d)|(?:insert into|update \S+ set|delete from|create (?:table|index|view|policy|function)|alter table|drop (?:table|index|view)|with \S+ as|explain|truncate)\b)/i;
  /** A code name in everyday letters: "pdf-tools" is "PDF tools". */
  const plainName = (k) => cap(String(k).replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[_\-.]+/g, ' ').trim().toLowerCase().split(' ').map((x) => (CAPS.test(x) ? x.toUpperCase() : x)).join(' '));
  const keyName = (k) => KEYS[String(k).toLowerCase()] || plainName(k);
  const SETTING = /(?:^|_)(?:ids?|uuid|guid|cursor|token|limit|offset|page|page_size|per_page|page_number|max|maximum|max_results|min|format|include|includes|exclude|fields?|sort|sort_by|order|order_by|direction|filters?|sorts|options|settings|config|pagination|version|locale|lang|language|timezone|time_zone|tz|type|kind|mode|object|schema|hash|etag|signature|color|icon|cover|archived|url|link|href|uri|slug|ref|key|scope|scopes|dry_run|verbose|depth|response_format|created_time|updated_time|last_edited_time|created_at|updated_at|mime_type|status_code)$/i;
  const CODE = /^(?:[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}|[0-9a-f]{16,}|(?=[^\s]*\d)[A-Za-z0-9_\-+/=]{20,}|[a-z]{1,8}_[A-Za-z0-9]{8,})$/;
  const snake = (k) => String(k).replace(/([a-z\d])([A-Z])/g, '$1_$2').replace(/[\s-]+/g, '_').toLowerCase();
  const plainly = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
  /** An object's values worth reading: { rows: [[label, value]], hid } (`hid`: some were only settings, ids or codes). `links`: an address counts. */
  function values(o, links) {
    const rows = []; let hid = false;
    const add = (k, v) => { if (rows.length < 14) rows.push([keyName(k) === 'Looking for' && SQL.test(v) ? 'SQL' : keyName(k), v]); // (a database's `query` is not a search)
      else hid = true; };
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
  const whole = (s) => { try { return { o: JSON.parse(s) }; } catch (e) { return null; } };
  /** What a long answer's kept part ends with (container/coder-checks.mjs capStep). */
  const CUT = /(?:^|\n)… \[\d+ characters not shown\]\s*$/;
  /** Several things one after another, as many apps give a list: { o: them all }, or null. (Only the first was read. 2027-01-01) */
  function inRow(s) {
    const l = []; let from = -1, deep = 0, str = false, i = 0;
    for (; i < s.length; i++) {
      const c = s[i];
      if (str) { if (c === '\\') i++; else if (c === '"') str = false; continue; }
      if (c === '{' || c === '[') { if (!deep++) from = i; } else if (!deep) { if (/\S/.test(c)) break; } else if (c === '"') str = true;
      else if ((c === '}' || c === ']') && !--deep) { const x = whole(s.slice(from, i + 1)); if (!x) return null; l.push(x.o); }
    }
    return l.length > 1 && (deep || i >= s.length || CUT.test(s.slice(i))) ? { o: l } : null;
  }
  /** An app's answer to read: { head, text } or { rows }, with `hid` when there is more behind "Show all". `noun`: what was asked for ("pages"). */
  function answer(t, noun, looked) {
    const s = String(t || ''), all = whole(s), some = all || inRow(s), o = some ? some.o : json(s), cut = CUT.test(s); if (o === undefined) return { text: s, hid: false };
    let list = Array.isArray(o) ? o : null, name = '';
    if (!list && isObj(o)) { const look = (x, d) => { for (const [k, v] of Object.entries(x)) if (Array.isArray(v) && (!v.length || v.some(isObj))) { list = v; name = snake(k).replace(/_/g, ' '); return; } if (d < 2) for (const v of Object.values(x)) if (!list && isObj(v)) look(v, d + 1); }; if (!mainOf(o)) look(o, 0); }
    if (list && list.every((x) => typeof x === 'string' || typeof x === 'number')) return { text: list.join('\n') || 'Nothing found', hid: false };
    if (list) {
      if (!list.length) return { text: 'Nothing found', hid: true };
      const l = list.map((x) => (isObj(x) ? mainOf(x) : plainly(x))).filter(Boolean);
      if (l.length) { const many = !/^(?:results?|items?|data|values?|entries|records?|list|content|objects?|nodes|edges|hits|matches)$/.test(name) && /s$/.test(name) ? name : /[^s]s$/.test(noun || '') ? noun : 'results', n = cut ? l.length : list.length; return { head: (looked ? 'Found ' : '') + n + ' ' + (n === 1 ? many.replace(/ies$/, 'y').replace(/(ch|sh|ss|x)es$/, '$1').replace(/([^s])s$/, '$1') : many) + (cut ? ' and more' : ''), text: l.join('\n'), hid: true }; } // (A long answer is kept in part: 100 contacts were “Found 47 contacts”. 2027-01-01)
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
  window.ToolWords = { GITHUB, own, ing, past, toolWords, words, ended, notTaken, STOPPED, summary, json, values, answer, keyName, plainName, soft, numbered, bareUrl, TOOLS, SIGNED_OUT };

  /** `X`: what coder.js lends it. See `make` there. */
  window.makeToolLine = function (X) {
    const { S, esc } = X, phone = () => !!(window.gfPhoneUI && window.gfPhoneUI.on()), full = () => X.verbose(), inSheet = () => phone() && !full();
    let lines = new Map(), copies = new Map(), sheet = null, fresh = '', freshT = 0;
    const isOpen = (k) => X.open(k), noPre = (c) => String(c || '').replace(/^“[^”\n]*” · /, '');

    // ── ONE STEP ── what it is, in words: { kind, app, base | name + now, what, inn, out, code }.
    function look(it) {
      const { e, r } = it, bad = it.bad, tool = String(e.tool || ''), cmd = X.clean(noPre(e.command), tool), one = cmd.split('\n')[0].trim(), who = (/^“([^”\n]*)” · /.exec(String(e.command || '')) || [])[1] || '';
      const pre = who && e.id && /^h\d+-/.test(String(e.id)) ? who + ' · ' : '', raw = r ? X.plain(String(r.output == null ? '' : r.output)).replace(/\s+$/, '').replace(it.stopped ? STOPPED : /$^/, '') : '', given = typeof e.input === 'string' ? json(e.input) : undefined, c = X.changeOf(r);
      // (A Mate's step it never took: your settings or its own check stopped it, you said no, or it was left. Not a step that failed.)
      const no = bad ? notTaken(raw) : '';
      const D = (o) => ({ kind: 'tool', bad, no, cut: it.stopped === true || (!r && !it.run), out: no ? cap(raw.replace(/^not (?:done|run|sent|written): /i, '')) : raw, outCode: false, ...o, what: pre + (o.what || '') });
      if (it.help) return { kind: 'help', bad, base: ['run', 'a helper'], what: it.help.name, inn: it.help.task, out: it.help.out, run: it.run };
      // (Not done yet: a Mate asked first, and what was asked is on its card.)
      const asked = r && !it.run ? /^Asked you first: ([\s\S]+)$/.exec(X.said(r)) : null; if (asked) return D({ kind: 'asked', name: 'Asked you first', what: asked[1].split('\n')[0], inn: asked[1], out: X.asked(it) });
      if (!tool || tool === 'bash') return D({ kind: 'cmd', base: ['run', 'a command'], nowIs: 'Running', what: one, inn: cmd, innCode: true, innSee: true, outCode: true });
      if (X.github(e)) { const g = X.github(e), t = GITHUB[g] ? { base: GITHUB[g] } : toolWords(g, 'GitHub'); return D({ kind: 'app', app: 'GitHub', ...(t.base ? { base: t.base } : { base: ['use', t.title] }), what: pre + 'GitHub', inn: one, given, out: soft(raw) }); }
      if (tool === 'connector' || tool === 'mcp') {
        // ("Notion: Create page"; "Notion · ana@example.com: Create page", one of several accounts; "plugin:shop:stock: count"; for an app's files, "Notion · notion://plan".)
        const m = tool === 'mcp' ? /^(?!all connectors$)([^,\n]*?)(?: · ([\s\S]*))?$/.exec(one) : /^(plugin:[^:\s]+:[^:\s]+|[^:\n]{1,80}): ([\s\S]+)$/.exec(cmd), [name, who = ''] = m ? (tool === 'mcp' ? [m[1]] : m[1].replace(/^plugin:[^:]+:/, '').split(/ · (.*)/s)) : ['Connectors'], app = /^github$/i.test(name.trim()) ? 'GitHub' : cap(name.trim()) || 'Connectors';
        const t = tool === 'mcp' ? { base: ['look at', m ? (m[2] ? (/^Read/.test(e.verb || '') ? 'a file' : 'a folder') : 'its files') : 'your connectors’ files'] } : toolWords(m ? m[2] : cmd, m ? app : ''), base = t.base || ['use', t.title || app];
        return D({ inn: tool === 'mcp' ? one : '', kind: 'app', app, base, given, appRaw: true, noun: (base[1] || '').replace(/^(?:your|an?|the) /, '').split(/ (?:by|from|in|for|to|with|of|on) /)[0], looked: /^(?:search|look for)$/.test(base[0]), what: pre + app + (who ? ' · ' + who : '') });
      }
      if (tool === 'browser') { const w = X.browser(e, r), q = /^([^“”]*?) “([^“”]*)”$/.exec(w.past), url = w.url, b = own(q ? q[1] : w.past); return url ? D({ base: ['open', 'a web page'], what: bareUrl(url), inn: url, watch: url }) : b ? D({ base: b, what: q ? q[2] : '', inn: q ? q[2] : w.past }) : D({ name: w.past, now: w.now, inn: w.past }); }
      if (tool === 'workflow') { const w = X.workflow(e); return D({ base: TOOLS.workflow, what: w.name + (it.run && w.at ? ' · ' + w.at : ''), inn: w.name, out: w.out || raw }); }
      if (/^(?:write|edit|notebook_edit)$/.test(tool)) { const over = tool === 'write' && c && c.kind === 'update'; return D({ base: over ? ['write', 'a file'] : TOOLS[tool], what: file(one), inn: cmd, innCode: true, given: full() ? given : undefined, change: !bad && c ? c : null, outCode: true }); }
      if (tool === 'read') return D({ base: TOOLS.read, what: file(one.replace(/ \((?:@-mentioned|again, after the summary)\)$/, '')), inn: cmd, innCode: true, given: full() ? given : undefined, out: numbered(raw), outCode: true });
      if (tool === 'grep' || tool === 'glob' || tool === 'web_search') { const m = /^"((?:[^"\\]|\\.)*)"( in [\s\S]+)?$/.exec(cmd); let q = m ? m[1] : cmd; if (m) try { q = JSON.parse('"' + m[1] + '"'); } catch (x) { /* as it came */ } return D({ base: TOOLS[tool], what: q, inn: q + (m && m[2] ? m[2] : ''), innCode: tool !== 'web_search', given: full() ? given : undefined, outCode: tool !== 'web_search', ...(tool === 'web_search' ? { out: soft(raw) } : {}) }); }
      if (tool === 'web_fetch') return D({ base: TOOLS.web_fetch, what: bareUrl(one), inn: one, given: isObj(given) && (given.prompt || full()) ? given : undefined, links: true, out: soft(raw) });
      if (tool === 'monitor' || tool === 'stop_job' || tool === 'clone' || tool === 'lsp' || tool === 'send_file' || tool === 'skill') { const n = r && Number.isInteger(r.sentCount) ? r.sentCount : 0; return D({ base: n > 1 ? ['send', 'you ' + n + ' files'] : TOOLS[tool], what: one, inn: cmd, given, outCode: tool !== 'skill' && tool !== 'send_file' }); }
      // (Any other: its own verb, and what it was done to beside it when that is short.)
      const said = X.said(r), v0 = String(e.verb || '').replace(/\ban agent\b/g, 'a helper').replace(/\bagents\b/g, 'helpers'), un = !v0 || v0 === tool ? (/^(?:send_user_file|ask_user_question)$/.test(tool) ? { base: tool[0] === 's' ? ['send', 'you a file'] : ['ask', 'you a question'] } : toolWords(tool, '')) : null, b = un ? un.base || ['use', un.title] : own(v0), wide = one.length > 34 || !b || !!b[1];
      const o = { inn: r && typeof r.sent === 'string' && r.sent ? X.plain(r.sent) : cmd || said || v0, given: r && r.sent ? undefined : given };
      if (v0 === 'Asked to' && one && one.length <= 34 && !said) return D({ ...o, base: ['ask', 'to ' + one.charAt(0).toLowerCase() + one.slice(1)] });
      if (tool === 'artifact' && v0 === 'Publish') return D({ ...o, base: b, name: said, what: said ? '' : one.replace(/ · .*$/, '') });
      if (said) return D({ ...o, name: said, now: b ? words(b, 'ing') : v0 });
      return b ? D({ ...o, base: [b[0], b[1] || (wide ? '' : one)], what: wide && !(tool === 'worktree' && /^(?:keep|remove)$/.test(one)) ? one : '' }) : D({ ...o, name: v0, now: v0, what: one });
    }
    const file = (p) => (/^(?:[A-Za-z]:)?[\\/]|^~\//.test(p) ? p.replace(/^.*[\\/](?=[^\\/])/, '') : p);
    const pastOf = (d) => (d.no && d.base ? 'Didn’t ' + d.base.filter(Boolean).join(' ').replace(/^ask to /, '') : d.name || ended(d.base, d.bad || d.cut)), nowOf = (d) => (d.base ? words(d.base, 'ing') : d.now);
    /** A Mate's one step for several helpers is a row for each. */
    function spread(items) {
      return items.flatMap((it) => {
        if (it.bad && it.r && STOPPED.test(String(it.r.output || ''))) it = { ...it, bad: false, stopped: true };
        const h = X.helpers(it.e, it.r); return h ? h.map((x, n) => ({ ...it, help: x, bad: !!x.bad, run: it.run && !x.out, rk: it.rk + '#' + n, i: it.i })) : [it];
      });
    }
    // (A character that reorders what is read, or draws nothing, is shown by its code in every step, as a command's are: a file's name can't pass for another. The ones
    // emoji and other scripts need stay as they are. 2026-12-30.)
    const HID = /[\u200b\u202a-\u202e\u2060\u2066-\u2069\ufeff]|\udb40[\udc00-\udfff]/g, hidCode = (c) => '⟨U+' + c.codePointAt(0).toString(16).toUpperCase() + '⟩';
    const clear = (t) => esc(t).replace(HID, (c) => '<span class="cd-hid">' + hidCode(c) + '</span>');
    const icon = (d) => '<span class="tl-i' + (d.kind === 'app' ? ' is-app' : '') + '" aria-hidden="true">' + (d.kind === 'app' ? X.logo(d.app) : I[d.kind] || I.tool) + '</span>';
    const warn = (w) => '<span class="tl-w" role="img" aria-label="' + w + '">' + I.warn + '</span>', chev = '<span class="tl-ch" aria-hidden="true">' + I.chev + '</span>';

    // ── THE TWO BOXES ──
    const cutAt = 4, longest = 700;
    function box(id, b, bad) {
      const all = isOpen(id + ':all'), lab = b.lab, raw = b.raw, more = (t) => '<button type="button" class="tl-more" data-tl-all="' + esc(id + ':all') + '">' + t + '</button>';
      let h = '', copy = '', code = b.code === true;
      if (b.diff) {
        const rows = b.diff, show = all ? rows : rows.slice(0, cutAt); code = true; copy = rows.map(([k, , t]) => (b.made ? '' : k === 'add' ? '+ ' : k === 'del' ? '- ' : '  ') + t).join('\n');
        h = '<div class="tl-diff">' + show.map(([k, , t]) => '<div class="tl-dl is-' + k + '">' + (k === 'add' ? '+ ' : k === 'del' ? '- ' : '  ') + clear(t) + '</div>').join('') + '</div>' + (show.length < rows.length ? more((rows.length - show.length) + ' more line' + (rows.length - show.length === 1 ? '' : 's')) : '');
      } else if (raw && all) { code = true; copy = raw; h = clear(raw); }
      else if (b.rows) { copy = b.rows.map(([k, v]) => k + ': ' + v).join('\n'); h = b.rows.map(([k, v]) => '<div class="tl-kv"><small>' + clear(k) + '</small>' + clear(v.length > longest && !all ? v.slice(0, longest) + '…' : v) + '</div>').join('') + (raw ? more('Show all') : ''); }
      else if (b.text) {
        const l = b.text.split('\n'), few = all ? l : l.slice(0, cutAt), t = few.join('\n'), long = !all && !code && t.length > longest, left = l.length - few.length; copy = b.text;
        h = (b.head ? '<small class="tl-hd">' + clear(b.head) + '</small>' : '') + (b.see ? X.see(t) : clear(long ? t.slice(0, longest) + '…' : t)) + (left ? more(left + ' more line' + (left === 1 ? '' : 's')) : long || raw ? more('Show all') : '');
        if (b.head) copy = b.head + '\n' + copy;
      }
      if (b.pics) h += b.pics;
      const none = !h; if (copy) copies.set(id, copy);
      return '<div class="tl-lab"><span>' + lab + '</span>' + (copy ? '<button type="button" class="tl-cp" data-tl-copy="' + esc(id) + '" aria-label="Copy the ' + lab.toLowerCase() + '">' + I.copy + '</button>' : '') + '</div><div class="tl-box' + (none ? ' is-none' : code ? ' is-code' : '') + (bad ? ' is-bad' : '') + '"' + (code && !none ? ' translate="no"' : '') + '>' + (h || 'No ' + lab.toLowerCase()) + '</div>';
    }
    const pretty = (o, s) => { try { return X.plain(JSON.stringify(o, null, 2)); } catch (e) { return s; } };
    function inside(it, d) {
      const { e, r } = it, rk = it.rk; let a, o = null;
      if (isObj(d.given) && !Object.keys(d.given).length) a = { text: /^\{\s*\}$/.test(e.input) ? String(d.inn || '').trim() : X.plain(e.input), code: true }; // (nothing was given: "No input", not "{}")
      else if (isObj(d.given)) { const v = values(d.given, d.links === true || !d.appRaw); a = v.rows.length ? { rows: v.rows, raw: v.hid || full() ? pretty(d.given) : '' } : { text: pretty(d.given), code: true }; } // (only settings: shown as they are, there is nothing else)
      else a = typeof e.input === 'string' && e.input && d.appRaw ? { text: X.plain(e.input), code: true } : { text: String(d.inn || '').trim(), code: d.innCode === true, see: d.innSee === true };
      if (r && !it.run) {
        const pics = it.help ? '' : X.pics(r);
        if (d.change) { const rows = d.change.big ? [] : X.diff(d.change); o = rows.length ? { diff: rows, made: d.change.kind === 'create' } : { text: d.change.big ? 'Too big to show here' : '' }; }
        else if (d.appRaw && SIGNED_OUT.test(d.out) && d.bad) o = { text: d.app + ' isn’t signed in.', raw: d.out };
        else if (d.appRaw) { const x = answer(d.out, d.noun, d.looked && !d.bad), j = x.hid ? (inRow(d.out) || { o: json(d.out) }).o : undefined, end = CUT.exec(d.out); o = { head: x.head, text: x.text, rows: x.rows, code: x.code, raw: x.hid ? (j === undefined ? d.out : pretty(j, d.out) + (end ? '\n' + end[0].trim() : '')) : '' }; }
        else o = { text: /^\((?:no output|Bash completed with no output)\)$/i.test(d.out.trim()) ? '' : d.out, code: d.outCode === true };
        if (pics) o.pics = pics;
      }
      const why = d.no ? d.no : d.bad ? (r && r.timedOut ? 'Failed (timed out)' : d.kind === 'cmd' && r && Number(r.code) > 0 ? 'Failed (exit code ' + Number(r.code) + ')' : 'Failed') : it.stopped ? 'Stopped' : d.cut ? 'No result was recorded' : '';
      return '<div class="tl-in' + (fresh === rk ? ' is-new' : '') + '"><div>' + (e.tool === 'agent' ? X.agentNote(e) : '') + box(rk + ':in', { ...a, lab: 'Input' }) + (o ? box(rk + ':out', { ...o, lab: 'Output' }, d.bad) : '') + (why ? '<div class="tl-why' + (d.bad ? '' : ' is-still') + '">' + (d.bad ? I.warn : '') + esc(why) + '</div>' : '') +
        (it.run && (it.move || it.from) ? '<div class="tl-foot">' + (it.from ? '<span class="tl-time">Running · <span data-tl-from="' + it.from + '">' + esc(X.time(it.from)) + '</span></span>' : '') + (it.move || '') + '</div>' : '') + (d.watch && X.watches() ? '<div class="tl-foot"><button type="button" class="tl-watch" data-tl-watch="' + esc(d.watch) + '" data-tip="Open the Browser pane on this page">Watch</button></div>' : '') + '</div></div>';
    }
    function row(it) {
      const d = look(it), rk = it.rk, open = isOpen(rk);
      return '<div class="tl-row' + (open ? ' is-open' : '') + (it.run ? ' is-run' : '') + (d.bad ? ' is-bad' : '') + '" data-tl-at="' + esc(rk) + '"><button type="button" class="tl-rh" data-tl-row="' + esc(rk) + '" aria-expanded="' + open + '">' + icon(d) +
        '<span class="tl-rt"><span class="tl-nm' + (it.run ? ' tl-now' : '') + '">' + clear(it.run ? nowOf(d) : pastOf(d)) + '</span>' + (d.what ? '<span class="tl-dt">' + (d.innSee ? X.see(d.what.slice(0, 200)) : clear(d.what.slice(0, 200))) + '</span>' : '') + '</span>' + (d.bad ? warn(d.no || 'Failed') : '') + chev + '</button>' + (open ? inside(it, d) : '') + '</div>';
    }

    // ── THE LINE ── `items`: [{ e, i, r, bad, run, stopped, rk }]; `cur`: the one it names while it works, or null once all are done.
    // (Words only, so it starts where the bubble's words do: a step's icon is in the opened list. 2026-12-30.)
    function line(k, items, cur, move) {
      const all = spread(items), one = cur ? all.find((x) => x.e === cur.e && x.run) || all.find((x) => x.e === cur.e) || cur : null, done = all.filter((x) => !x.run), looks = done.map((x) => { const d = look(x); return { kind: d.kind, app: d.app, bad: x.bad, no: d.no }; }), said = summary(looks), d = one ? look(one) : null;
      if (cur) for (const x of all) if (x.e === cur.e) { x.from = Number(cur.from) || 0; if (move) x.move = move.replace(' hidden', ''); }
      const title = d && !said ? [d.nowIs || nowOf(d), d.what].filter(Boolean).join(' ') : said, open = inSheet() ? !!sheet && sheet.k === k : isOpen(k), bad = !d && all.some((x) => x.bad);
      lines.set(k, { title: title.replace(HID, hidCode), rows: () => all.map((x) => [x.rk, row(x)]) });
      return '<div class="tl' + (d ? ' is-live' : '') + (open ? ' is-open' : '') + '"' + (d ? ' role="status"' : '') + '><button type="button" class="tl-line ' + (d ? 'tl-live' : 'tl-done') + '" data-tl="' + esc(k) + '" aria-expanded="' + open + '"' + (inSheet() ? ' aria-haspopup="dialog"' : '') + '>' +
        (d ? '<span class="tl-now">' + clear(d.nowIs || nowOf(d)) + '</span>' + (d.what ? ' <span class="tl-what">' + (d.innSee ? X.see(d.what.slice(0, 200)) : clear(d.what.slice(0, 200))) + '</span>' : '') : '<span class="tl-words">' + clear(said) + '</span>' + (bad ? warn(looks.every((d) => !d.bad || d.no) ? 'Not all done' : 'Failed') : '')) + chev + items.map((x) => X.mark(x.e)).join('') + '</button>' + (move ? move : '') + '</div>' +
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
      if (D.tlCopy) { const t = copies.get(D.tlCopy); if (t == null) return; try { await navigator.clipboard.writeText(t); } catch (e) { return X.note('It could not be copied.'); } b.classList.add('is-ok'); b.innerHTML = I.ok; const was = b.getAttribute('aria-label'); b.setAttribute('aria-label', 'Copied'); setTimeout(() => { if (!b.isConnected) return; b.classList.remove('is-ok'); b.innerHTML = I.copy; b.setAttribute('aria-label', was); }, 1100); return; }
      if (sheet && D.bgMove !== undefined && sheet.p.box.contains(b)) { const r = X.root().querySelector('.tl [data-bg-move]'); if (r) { b.disabled = true; r.click(); } }
    }
    const again = () => { if (S.turnMin) S.turnMin.h = 0; X.draw(); };
    document.addEventListener('click', (ev) => { const r = X.root(); if (r && r.contains(ev.target) && ev.target.closest('.tl, .tl-list')) press(ev); });
    return { line, look, spread, icon, begin() { lines = new Map(); copies = new Map(); }, after() { if (!sheet) return; if (!lines.has(sheet.k) || !inSheet()) sheet.p.close(); else fill(); }, words: (it) => { const d = look(spread([it])[0]); return [d.nowIs || nowOf(d), d.what].filter(Boolean).join(' '); }, shown: () => (sheet ? sheet.k : ''),
      /** A step's name for a row outside the line, and what it was done to; `how`: 'ing', 'past', or '' for one not done ("Create an issue"), 'done' for how it ended. */
      named: (it, how) => { const d = look(it); return how === 'done' ? [pastOf(d), d.what] : d.base ? [how ? words(d.base, how) : cap(d.base.filter(Boolean).join(' ')), d.what] : [d.name || d.now, d.what]; } };
  };
})();
