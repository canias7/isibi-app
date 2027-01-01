// THE WORDS ON A MICROSOFT APP'S ASK CARD (2027-01-01): what its question says, and what stands in its darker box, in plain
// English. ask-card.js draws the card and asks here first; for an app not known here, and for a tool not known here, it goes on as before.
//   window.gfAskWords(logo, app, tool, args, say)   null, or { q, l, rows, bin, lost }
//     logo   the app's own logo ("outlook.svg"): another's server has none of these, whatever it calls itself
//     tool   the tool's name as people read it (src/ms365-*.mjs `title`), args what it is given, say how a plain value is written
//     q      the question ("" : ask-card.js makes it from the tool's name), l the grey lines under it
//     rows   what is sent: { h } the bold first line, { t, g } a plain line and something grey behind it, { k, v } "k: v"
//     bin    what it deletes can be taken back from a trash; lost: it can't
// THE RULE: everything that is sent is on the card. A value is left out of the box only where the question or a grey line says that very thing. A value
// that isn't one of those known here is shown as it came. Nothing here is HTML: ask-card.js escapes each text and marks characters nobody can see.
(function () {
  'use strict';
  const LOGOS = ['outlook.svg', 'excel.svg', 'onedrive.svg', 'onenote.svg', 'microsoft-to-do.svg'];
  const has = (v) => typeof v === 'string' && !!v.trim(), obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v), own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1), low = (t) => t.charAt(0).toLowerCase() + t.slice(1), label = (k) => cap(String(k).replace(/[_-]+/g, ' ').trim());
  /** A long list is cut before it gets here, and its last line says how many more there are (container/connector-input.mjs). */
  const MORE = /^… \(([\d,]+) more (?:is|are) sent and not shown here\)$/, more = (x) => (typeof x === 'string' && MORE.test(x) ? Number(MORE.exec(x)[1].replace(/,/g, '')) : 0);
  const count = (l) => (Array.isArray(l) ? l.reduce((n, x) => n + (more(x) || 1), 0) : 0), some = (l, w) => (count(l) > 1 ? count(l).toLocaleString('en-US') + ' ' + w + 's' : count(l) ? 'this ' + w : 'these ' + w + 's'); // (None to count: what it is given could not be read, so not "this".)

  // ── VALUES ──
  /** "2027-01-08T13:00" → "Fri, Jan 8, 1:00 PM", "2027-01-08" → "Fri, Jan 8"; the year only when it isn't this one. "" when it is no such moment. */
  function day(s) {
    const m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d)(?::00(?:\.0+)?)?)?$/.exec(s); if (!m) return '';
    const d = new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0))); if (d.toISOString().slice(0, 16) !== m[1] + '-' + m[2] + '-' + m[3] + 'T' + (m[4] || '00') + ':' + (m[5] || '00')) return '';
    return d.toLocaleString([], { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', ...(+m[1] === new Date().getFullYear() ? {} : { year: 'numeric' }), ...(m[4] ? { hour: 'numeric', minute: '2-digit' } : {}) });
  }
  const WHEN = ['start', 'end', 'from', 'to', 'until', 'due', 'due_by', 'reminder', 'after', 'before'];
  const zone = (z) => (/^[A-Za-z_]+(?:\/[\w+-]+)+$/.test(z) ? z.split('/').pop().replace(/_/g, ' ') : z), plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const ahead = (n) => (n === 0 ? 'When it starts' : (n % 1440 === 0 ? plural(n / 1440, 'day') : n % 60 === 0 ? plural(n / 60, 'hour') : plural(n, 'minute')) + ' before');
  /** Somebody else's file as the tools name it, "shared:Budget.xlsx|…|…": its name is looked at against the file before anything is done (src/ms365-files.mjs sharedAt). */
  const place = (p) => { const m = /^shared:([^|]+)\|[^|]+\|[^|]+$/i.exec(p); return m ? m[1] + ' (shared with you)' : p; };
  const SAID = {
    show_as: { free: 'Free', tentative: 'Maybe', busy: 'Busy', oof: 'Out of office', workingElsewhere: 'Working somewhere else' }, outside: { everybody: 'Everybody', contacts: 'Only your contacts', nobody: 'Nobody' },
    importance: { low: 'Low', normal: 'Normal', high: 'High' }, horizontal: { left: 'Left', center: 'Center', right: 'Right' }, vertical: { top: 'Top', center: 'Center', bottom: 'Bottom' },
    lines: { all: 'Around every cell', outline: 'Around the outside', top: 'On top', bottom: 'At the bottom', none: 'None' }, line_style: { thin: 'Thin', medium: 'Medium', thick: 'Thick', dashed: 'Dashed', dotted: 'Dotted', double: 'Double' },
    series_in: { columns: 'A column', rows: 'A row' },
  };
  function value(k, v, say, vals) {
    if (v === null || v === undefined || v === '') return '(none)';
    if (typeof v === 'number' && k === 'reminder_minutes' && Number.isInteger(v) && v >= 0) return ahead(v);
    if (typeof v !== 'string') return say(v);
    const s = (vals && vals[k]) || SAID[k]; if (s && own(s, v)) return s[v];
    return (WHEN.includes(k) && day(v)) || (k === 'time_zone' ? zone(v) : /^(?:path|folder)$/.test(k) ? place(v) : say(v));
  }

  // ── THE NAMES OF ITS FIELDS ── where the tool's own name for one isn't a person's.
  const NAMES = {
    start: 'Starts', end: 'Ends', time_zone: 'Time zone', has_attachments: 'With attachments', unread: 'Unread', due_by: 'Due by', after: 'Since', before: 'Before', query: 'Looking for', reminder: 'Reminder', reminder_minutes: 'Reminder', all_day: 'All day', show_as: 'Shown as', people: 'Invites', optional_people: 'Can come too',
    whole_series: 'Every time it repeats', new_title: 'New title', new_name: 'New name', add_people: 'Also invites', remove_people: 'No longer invited', comment: 'With the words', open_again: 'Open again', finished: 'Finished ones too', count: 'At most', from_character: 'From letter', on: 'Switched on', as_file: 'As a file',
    text_outside: 'People outside it get', outside: 'Outside your company, for', add: 'Put on', remove: 'Take off', inside: 'Inside', top: 'To the top level', reply_to: 'Answers the mail', forward_of: 'Passes on the mail', weekends: 'Weekends too', with: 'Together with', day_start: 'Not before', day_end: 'Not after', minutes: 'Minutes long',
    path: 'File', to_folder: 'To folder', save_as: 'Saved as', replace: 'In place of the one that is there', shared: 'Shared with you', as: 'As',
    range: 'Cells', match_case: 'Capitals count', whole_cell: 'Only whole cells', titles: 'The first row has the titles', position: 'Place among the sheets', hidden: 'Hidden', size: 'Text size', color: 'Text color', fill: 'Background', horizontal: 'Side to side', vertical: 'Up and down', wrap: 'Long text goes on below', number: 'Numbers shown as',
    lines: 'Lines', line_style: 'Kind of line', line_color: 'Line color', fit: 'As big as what is in them', place: 'At', series_in: 'Each line or color is', options: 'To choose from', options_from: 'To choose from, in', min: 'From', max: 'Up to', empty: 'May stay empty', message: 'Says when it is something else', split: 'Split',
  };
  const RULE = { from: 'from', sender_has: 'whose sender has', subject_has: 'whose subject has', words: 'with the words', to: 'to', with_attachments: 'with attachments', important: 'marked as important', only_to_me: 'only to you', not_to_me: 'not to you' };
  const THEN = { move_to: 'Then move it to', copy_to: 'Then copy it to', categories: 'Then put on it', mark_read: 'Then mark it as read', importance: 'Then mark its importance', delete: 'Then delete it', stop: 'Then skip the rules after it' };

  // ── THE TOOLS ── by their names. `%`: the app. `q(a)` gives the question ("" : as before); `l` its grey lines; `no` what the question or a line said already;
  //    `names` and `vals`: other names here; `last`: the long text that stands at the end without a name.
  const mail = (q, more2) => ({ q: (a) => q.replace('@', some(a.mails, 'mail')), ...more2 }), them = (a) => count(a.mails) > 1, both = (a, x, y) => (a[x] && a[y] ? 'both' : a[x] ? x : a[y] ? y : '');
  const SURE_FILE = /\.(?:pdf|docx?|docm|xlsx?|xlsm|pptx?|pptm|txt|md|csv|json|html?|xml|rtf|png|jpe?g|gif|webp|heic|svg|mp4|mov|mp3|wav|m4a|zip)$/i, file = (a) => (has(a.path) && SURE_FILE.test(place(a.path).replace(/ \(shared with you\)$/, '')) ? 'this file' : 'this'); // (A folder is never called a file.)
  const lines = (a) => both(a, 'rows', 'columns'), BOOK = { path: 'Workbook' }, x = (q, more2) => ({ q, ...more2, names: { ...BOOK, ...((more2 || {}).names || {}) } });
  const GIVES = (a) => ({ yes: 'yes', maybe: 'maybe', no: 'no' })[a.answer] || '';
  const TOOLS = {
    // Outlook
    'Get a mail attachment': { q: 'Get this attachment from %?' },
    'Write a draft': { q: (a) => (has(a.reply_to) ? 'Write a draft answer in %?' : has(a.forward_of) ? 'Write a draft that passes on a mail in %?' : 'Write this draft in %?'), l: () => ['Nothing is sent yet.'], last: 'body' },
    'Send a draft': { q: 'Send this draft in %?', last: 'body' }, 'Send mail': { q: 'Send this mail in %?', last: 'body' }, 'Reply to mail': { q: 'Send this reply in %?', last: 'body' }, 'Forward and send mail': { q: 'Forward this mail in %?', last: 'body' },
    'Move mail': mail('Move @ in %?', { names: { folder: 'To folder' } }),
    'Mark mail as read or unread': { q: (a) => (typeof a.read === 'boolean' ? 'Mark ' + some(a.mails, 'mail') + ' as ' + (a.read ? 'read' : 'unread') + ' in %?' : 'Mark ' + some(a.mails, 'mail') + ' in %?'), no: (a) => (typeof a.read === 'boolean' ? ['read'] : []) },
    'Delete mail': mail('Delete @ from %?', { l: (a) => [(them(a) ? 'They go' : 'It goes') + ' to Deleted Items.'], bin: true }),
    'See whether out of office is on': { q: 'Check your out of office in %?' },
    'Turn the out of office reply on or off': { q: (a) => (typeof a.on === 'boolean' ? 'Turn ' + (a.on ? 'on' : 'off') + ' your out of office reply in %?' : 'Change your out of office reply in %?'), no: (a) => (typeof a.on === 'boolean' ? ['on'] : []), 
      // (One text alone is taken only where nobody is in a company, a personal account (src/ms365-mail-more.mjs setAway), or when nobody outside it is answered.)
      names: (a) => (a.outside === 'nobody' || (has(a.text) && has(a.text_outside)) ? { text: 'People in your company get' } : { text: 'People who write get', text_outside: 'People who write get', outside: 'It answers' }) },
    'List the Inbox rules': { q: 'List your Inbox rules in %?' }, 'Make an Inbox rule': { q: 'Make this Inbox rule in %?' }, 'Change an Inbox rule': { q: 'Change this Inbox rule in %?' }, 'Delete an Inbox rule': { q: 'Delete this Inbox rule from %?', lost: true },
    'Flag mail or mark it as important': {
      q: (a) => { const m = some(a.mails, 'mail'), i = typeof a.important === 'boolean'; return a.flag === 'on' ? 'Flag ' + m + ' in %?' : a.flag === 'done' ? 'Mark ' + m + ' as followed up in %?' : a.flag === 'off' ? 'Take the flag off ' + m + ' in %?' : i && !a.flag ? 'Mark ' + m + ' as ' + (a.important ? '' : 'not ') + 'important in %?' : 'Change the flag of ' + m + ' in %?'; },
      no: (a) => (['on', 'done', 'off'].includes(a.flag) ? ['flag'] : !a.flag && typeof a.important === 'boolean' ? ['important'] : []),
    },
    'List color categories': { q: 'List your color categories in %?' },
    'Put color categories on mail, or take them off': { q: (a) => { const m = some(a.mails, 'mail'), on = count(a.add), off = count(a.remove); return on && off ? 'Change the categories of ' + m + ' in %?' : off ? 'Take categories off ' + m + ' in %?' : 'Put categories on ' + m + ' in %?'; } },
    'Make a mail folder': { q: 'Make this mail folder in %?' }, 'Rename or move a mail folder': { q: (a) => { const to = has(a.inside) || a.top === true; return (has(a.new_name) ? (to ? 'Rename and move' : 'Rename') : to ? 'Move' : 'Change') + ' this mail folder in %?'; } },
    'Delete a mail folder': { q: 'Delete this mail folder from %?', l: () => ['It goes to Deleted Items, with the mails in it.'], bin: true },
    'Delete a contact': { q: 'Delete this contact from %?', lost: true },
    // Outlook Calendar
    'Find free time': { q: 'Find free time in %?', names: { from: 'From', to: 'Until' } }, 'List calendar events': { q: 'List your events in %?', names: { from: 'From', to: 'Until' } }, 'List the calendars': { q: 'List your calendars in %?' },
    'Create an event': { q: 'Add this event to %?', last: 'body' }, 'Send an invite': { q: 'Send this invite in %?', last: 'body' },
    'Change an event and send updates': {
      q: 'Change this event in %?', last: 'body',
      // (What the tool does itself: a reminder is the account's own, and with other people alone only those hear of it. src/ms365-calendar.mjs change)
      l: (a) => { const k = Object.keys(a).filter((y) => !['id', 'title', 'time_zone', 'calendar', 'whole_series', 'reminder_minutes'].includes(y)); return !k.length ? [] : [k.every((y) => /^(?:add|remove)_people$/.test(y)) ? 'Those who are new or no longer invited get an update.' : 'Everyone invited gets an update.']; },
    },
    'Delete an event, or cancel it and send word': { q: 'Delete this event from %?', l: () => ['Everyone invited is told that it is canceled.'] },
    'Reply to an invite': { q: (a) => (GIVES(a) ? 'Say ' + GIVES(a) + ' to this invite in %?' : 'Answer this invite in %?'), l: () => ['Whoever organizes it gets the answer.'], no: (a) => (GIVES(a) ? ['answer'] : []) },
    // Excel
    'List the sheets of a workbook': x('List the sheets of this workbook in %?'), 'Read cells of a workbook': x('Read this workbook in %?'), 'Write cells of a workbook': x('Write these cells in %?', { names: { start: 'From cell' } }), 'Add rows to a workbook': x((a) => (count(a.rows) > 1 ? 'Add these rows in %?' : 'Add this row in %?')),
    'Find workbooks': { q: 'Look for workbooks in %?' }, 'Make a new workbook': x('Make this workbook in %?'), 'See what a sheet has': x('Look at what this sheet has in %?'), 'Find in a workbook': x('Search this workbook in %?', { names: { find: 'For' } }), 'Replace in a workbook': x('Replace this in %?', { names: { find: 'Replace', replace_with: 'With' } }),
    'Empty cells of a workbook': x('Empty these cells in %?', { names: { what: 'What goes' }, vals: { what: { contents: 'What is in them', looks: 'Their looks', both: 'What is in them and their looks' } } }),
    'Add a sheet': x('Add this sheet in %?'), 'Rename, move or hide a sheet': x((a) => { const k = ['new_name', 'position', 'hidden'].filter((y) => own(a, y) && a[y] !== null); return (k.length !== 1 ? 'Change' : k[0] === 'new_name' ? 'Rename' : k[0] === 'position' ? 'Move' : a.hidden === false ? 'Show' : 'Hide') + ' this sheet in %?'; }, { no: (a) => (typeof a.hidden === 'boolean' && !own(a, 'new_name') && !own(a, 'position') ? ['hidden'] : []) }),
    'Copy a sheet': x('Copy this sheet in %?', { names: { new_name: 'Name of the copy' } }), 'Delete a sheet': x('Delete this sheet in %?'),
    'Insert rows or columns': x((a) => ({ both: 'Insert empty rows and columns in %?', rows: 'Insert empty rows in %?', columns: 'Insert empty columns in %?' })[lines(a)] || 'Insert in this sheet in %?'), 'Delete rows or columns': x((a) => ({ both: 'Delete these rows and columns in %?', rows: 'Delete these rows in %?', columns: 'Delete these columns in %?' })[lines(a)] || 'Delete from this sheet in %?'),
    'Sort rows': x('Sort these rows in %?'), 'Filter rows': x((a) => (a.off === true ? 'Take the filter off in %?' : 'Filter these rows in %?'), { no: (a) => (a.off === true ? ['off'] : []) }), 'Change how cells look': x('Change how these cells look in %?', { names: { font: 'Font' } }),
    'Set widths and heights': x((a) => ({ both: 'Change the size of these rows and columns in %?', rows: 'Change the height of these rows in %?', columns: 'Change the width of these columns in %?' })[lines(a)] || 'Change sizes on this sheet in %?'), 'Merge or split cells': x((a) => (a.split === true ? 'Split these cells in %?' : 'Merge these cells in %?'), { no: (a) => (typeof a.split === 'boolean' ? ['split'] : []) }),
    'Freeze rows or columns': x((a) => ({ both: 'Keep the first rows and columns in sight in %?', rows: 'Keep the first rows in sight in %?', columns: 'Keep the first columns in sight in %?' })[lines(a)] || 'Let all rows and columns scroll again in %?', { names: { rows: 'Rows that stay', columns: 'Columns that stay' } }),
    'Make a table': x('Make a table of these cells in %?'),
    'Add a chart': x('Add this chart in %?', { vals: { kind: { column: 'Columns', bar: 'Bars', line: 'Lines', pie: 'Pie', area: 'Areas', scatter: 'Dots' } } }), 'Change a chart': x('Change this chart in %?', { names: { title: 'New title' }, plain: true }), 'Delete a chart': x('Delete this chart in %?', { l: () => ['The cells it shows stay.'] }),
    'Add a color rule': x('Add this color rule in %?'), 'Limit what cells take': x('Limit what goes in these cells in %?', { names: { kind: 'They take' }, vals: { kind: { list: 'One from a list', whole: 'Whole numbers', number: 'Numbers', day: 'Days', length: 'Text of a length' } } }),
    'Delete rules of cells': x((a) => (a.what === 'colours' ? 'Take the color rules off these cells in %?' : a.what === 'limits' ? 'Take the limits off these cells in %?' : 'Take the rules off these cells in %?'), { no: (a) => (['colours', 'limits'].includes(a.what) ? ['what'] : []) }),
    'Write a note on a cell': x('Write this note on a cell in %?', { last: 'text' }), 'Delete a note': x('Delete this note in %?'), 'Protect or unprotect a sheet': x((a) => (typeof a.on === 'boolean' ? (a.on ? 'Protect' : 'Unprotect') + ' this sheet in %?' : 'Change the protection of this sheet in %?'), { no: (a) => (typeof a.on === 'boolean' ? ['on'] : []) }),
    // OneDrive
    'Search OneDrive': { q: (a) => (a.shared === true ? 'Look for files shared with you in %?' : 'Search %?'), no: (a) => (a.shared === true ? ['shared'] : []) }, 'List a OneDrive folder': { q: (a) => (has(a.folder) ? 'Look in this folder in %?' : 'List your files in %?') },
    'Save a file in OneDrive': { q: 'Save this file in %?', last: 'text' }, 'Save a file from the computer in OneDrive': { q: 'Save a file from the computer in %?', names: { size: 'Size' } }, 'Make a PDF of an Office file': { q: 'Make a PDF of this file in %?' }, 'Make a OneDrive folder': { q: 'Make this folder in %?', names: { path: 'Folder' } },
    'Move or rename in OneDrive': { q: (a) => (has(a.to_folder) ? (has(a.new_name) ? 'Move and rename ' : 'Move ') : 'Rename ') + file(a) + ' in %?', names: { path: 'Now' } },
    'Delete from OneDrive': { q: (a) => 'Delete ' + file(a) + ' from %?', names: { path: 'Path' }, l: () => ['It goes to the recycle bin.'], bin: true },
    'Share a OneDrive file': {
      q: (a) => 'Share ' + file(a) + ' from %?', names: { path: 'Path', can: 'They can', who: 'Opens for' },
      l: (a) => (own(WHO, a.who) && own(CAN, a.can) ? [WHO[a.who] + ' can ' + CAN[a.can] + ' it.'] : []), no: (a) => (own(WHO, a.who) && own(CAN, a.can) ? ['who', 'can'] : []),
    },
    // OneNote
    'Make a OneNote page': { q: 'Make this page in %?', last: 'text' }, 'Add to a OneNote page': { q: 'Add this to a page in %?', last: 'text' },
    // Microsoft To Do
    'Finish To Do tasks': { q: (a) => 'Mark ' + some(a.tasks, 'task') + ' as done in %?' }, 'Delete a To Do task': { q: 'Delete this task from %?', lost: true }, 'Make a To Do list': { q: 'Make this list in %?' },
  };
  const WHO = { anyone: 'Anyone with the link', company: 'People in your company who have the link' }, CAN = { view: 'see', edit: 'change' };

  // ── WHAT SEVERAL FIELDS SAY TOGETHER ──
  const DAYS = (l) => l.map((d) => cap(String(d))).join(', '), EVERY = { day: 'day', week: 'week', month: 'month', year: 'year' };
  function repeats(r) {
    if (!obj(r) || !own(EVERY, r.every) || Object.keys(r).some((k) => !['every', 'interval', 'days', 'until', 'times'].includes(k))) return '';
    const n = Number(r.interval) || 1, u = has(r.until) ? day(r.until) || r.until : ''; return 'Every ' + (n > 1 ? n + ' ' + r.every + 's' : r.every) + (Array.isArray(r.days) && r.days.length ? ' on ' + DAYS(r.days) : '') + (u ? ', until ' + u : '') + (r.times ? ', ' + plural(Number(r.times), 'time') : '');
  }
  const only = (o, keys) => obj(o) && Object.keys(o).every((k) => keys.includes(k)), flatList = (l) => Array.isArray(l) && l.every((y) => y === null || typeof y !== 'object');
  /** What a filter keeps, one column: 'is “Paid” or “Open”', 'over 100, under 500'. */
  function keeps(w, say) {
    if (!only(w, ['column', 'is', 'contains', 'over', 'under', 'empty']) || !has(w.column) || (own(w, 'is') && !flatList(w.is))) return '';
    return [own(w, 'is') ? 'is ' + w.is.map((y) => (more(y) ? y : '“' + say(y) + '”')).join(' or ') : '', own(w, 'contains') ? 'has “' + say(w.contains) + '”' : '', own(w, 'over') ? 'over ' + say(w.over) : '', own(w, 'under') ? 'under ' + say(w.under) : '', own(w, 'empty') ? (w.empty ? 'is empty' : 'isn’t empty') : ''].filter(Boolean).join(', ');
  }
  /** Which cells a color rule colors. [words, the fields they say] */
  function colors(a, say) {
    const v = own(a, 'value') ? say(a.value) : '', two = own(a, 'value2'), n = Number(a.count) || 10; if (!['between'].includes(a.when) && two) return null;
    const t = { over: v && 'Over ' + v, under: v && 'Under ' + v, equal: v && 'Exactly ' + v, contains: v && 'With “' + v + '” in them', between: v && two && 'From ' + v + ' to ' + say(a.value2), top: 'The ' + n + ' highest', bottom: 'The ' + n + ' lowest', duplicates: 'What is there more than once', scale: 'All, from the lowest to the highest' }[a.when];
    if (!t) return null; const val = ['over', 'under', 'equal', 'contains', 'between'].includes(a.when); if ((!val && own(a, 'value')) || (!['top', 'bottom'].includes(a.when) && own(a, 'count'))) return null;
    return [t, ['when', 'value', 'value2', 'count']];
  }
  const bytes = (n) => (n < 1024 ? plural(n, 'byte') : n < 1048576 ? Math.round(n / 1024) + ' KB' : (n / 1048576).toFixed(1).replace(/\.0$/, '') + ' MB');

  // (Which sheet it is when none was named: in a workbook with several that decides what is changed. src/ms365-excel.mjs SHEET, src/ms365-excel-more.mjs)
  const ALL_SHEETS = ['Replace in a workbook'], FIRST_SHEET = ['Write cells of a workbook', 'Add rows to a workbook', 'Empty cells of a workbook', 'Insert rows or columns', 'Delete rows or columns', 'Sort rows', 'Filter rows', 'Change how cells look', 'Set widths and heights', 'Merge or split cells', 'Freeze rows or columns', 'Make a table', 'Add a chart', 'Change a chart', 'Delete a chart', 'Add a color rule', 'Limit what cells take', 'Delete rules of cells', 'Write a note on a cell', 'Delete a note', 'Protect or unprotect a sheet'];
  function rowsOf(a, tool, T, say) {
    const out = [], no = new Set(T.no ? T.no(a) : []), names = (typeof T.names === 'function' ? T.names(a) : T.names) || {}, name = (k) => (own(names, k) ? names[k] : own(NAMES, k) ? NAMES[k] : label(k)), val = (k, v) => value(k, v, say, T.vals), put = (k, v) => out.push({ k, v });
    const every = (l) => l.map((y) => (more(y) ? y : say(y))).join(', ') || '(none)';
    /** Anything not known here: each value with the way to it, none left out. */
    const walk = (k, v, way) => {
      if (Array.isArray(v) && flatList(v)) put(way, v.map((y) => (more(y) ? y : val(k, y))).join(', ') || '(none)');
      else if (Array.isArray(v)) v.forEach((y, i) => walk(k, y, v.length > 1 ? way + ' ' + (i + 1) : way));
      else if (obj(v)) { const e = Object.entries(v); if (!e.length) put(way, '(none)'); e.forEach(([j, y]) => walk(j, y, way + ', ' + low(name(j)))); }
      else put(way, val(k, v));
    };
    /** Several mails or tasks: one line each, by its name. One alone is the card's bold first line. */
    const things = (k, l, title) => {
      if (l.length === 1 && obj(l[0]) && has(l[0][title])) { out.push({ h: l[0][title] }); for (const [j, y] of Object.entries(l[0])) if (j !== title) walk(j, y, name(j)); return; }
      for (const y of l) {
        if (!obj(y)) { out.push({ t: say(y) }); continue; }
        const rest = Object.entries(y).filter(([j]) => j !== title).map(([j, z]) => (j === 'list' && has(z) ? 'in ' + z : low(name(j)) + ': ' + (obj(z) || Array.isArray(z) ? JSON.stringify(z) : val(j, z)))); out.push({ t: has(y[title]) ? y[title] : '(no ' + title + ')', g: rest.join(', ') });
      }
    };
    /** The files that go along: those by a name and a size in one line, a text written here with its words. */
    const files = (l) => {
      const plain = [], rest = [];
      for (const f of l) { if (has(f)) { plain.push(f); continue; } const n = obj(f) ? ['file', 'attachment', 'name'].filter((j) => has(f[j])) : []; if (n.length === 1 && Object.keys(f).every((j) => j === n[0] || (j === 'size' && has(f.size)))) plain.push(f[n[0]] + (has(f.size) ? ' (' + f.size + ')' : '')); else rest.push(f); }
      if (plain.length || !l.length) put('Attachments', plain.join(', ') || '(none)');
      for (const f of rest) { if (!obj(f)) { put('Attachment', say(f)); continue; } const n = ['file', 'attachment', 'name'].find((j) => has(f[j])); if (n) put('Attachment', f[n] + (has(f.size) ? ' (' + f.size + ')' : '')); for (const [j, y] of Object.entries(f)) if (j !== n && !(n && j === 'size' && has(y))) walk(j, y, { text: 'What is in it', mail_id: 'From the mail' }[j] || 'Attachment, ' + low(name(j))); }
    };
    const rule = (o, to, not) => { for (const [j, y] of Object.entries(o)) walk(j, y, j === 'every' && !not ? 'Every mail' : to === THEN ? (own(THEN, j) ? THEN[j] : 'Then ' + low(label(j))) : (not ? 'But not mail ' : 'Mail ') + (own(RULE, j) ? RULE[j] : low(label(j)))); };
    const cells = (l) => {
      const write = tool === 'Write cells of a workbook', from = write ? Number((/^\$?[A-Z]{1,3}\$?(\d+)$/i.exec(String(a.start || '').trim()) || [])[1]) || 0 : tool === 'Make a new workbook' ? 1 : 0;
      const cell = (c) => (c === null ? (write ? '(as it is)' : '(empty)') : c === '' ? '(empty)' : c === true ? 'TRUE' : c === false ? 'FALSE' : typeof c === 'object' ? JSON.stringify(c) : String(c));
      l.forEach((r, i) => (Array.isArray(r) ? put(from ? 'Row ' + (from + i) : l.length > 1 ? 'New row ' + (i + 1) : 'New row', r.map((c) => (more(c) ? c : cell(c))).join(' | ') || '(empty)') : out.push({ t: say(r) })));
    };
    const rulesay = tool === 'Add a color rule' ? colors(a, say) : null; if (rulesay) rulesay[1].forEach((k) => no.add(k));
    const sheet = has(a.sheet) ? '' : ALL_SHEETS.includes(tool) ? 'All of them' : FIRST_SHEET.includes(tool) ? 'The first one' : ''; if (sheet) no.add('sheet');
    let end = null;
    for (const [k, v] of Object.entries(a)) {
      if (no.has(k)) { if (k === 'when') put('Colors cells', rulesay[0]); continue; }
      if (k === T.last && has(v)) { end = v; continue; }
      if (/^(?:title|subject|name)$/.test(k) && !T.plain && has(v) && v.length <= 200 && !out.some((r) => r.h)) { out.unshift({ h: v }); continue; }
      if (k === 'mails' && Array.isArray(v)) things(k, v, 'subject'); else if (k === 'tasks' && Array.isArray(v)) things(k, v, 'title');
      else if (k === 'attachments' && Array.isArray(v)) files(v);
      else if (k === 'repeat' && repeats(v)) put('Repeats', repeats(v));
      else if (k === 'mails' && obj(v)) rule(v, RULE, false); else if (k === 'not' && obj(v)) rule(v, RULE, true); else if (k === 'then' && obj(v)) rule(v, THEN, false);
      else if (k === 'rows' && Array.isArray(v)) cells(v);
      else if (k === 'by' && Array.isArray(v) && v.length && v.every((y) => only(y, ['column', 'descending']) && has(y.column))) put('By', v.map((y) => 'column ' + y.column + (y.descending ? ', highest or Z first' : ', lowest or A first')).join('; then '));
      else if (k === 'where' && Array.isArray(v) && v.length && v.every((y) => keeps(y, say))) v.forEach((y) => put('Column ' + y.column, keeps(y, say)));
      else if (k === 'scale' && flatList(v)) put('Colors', every(v));
      else if (k === 'size' && typeof v === 'number' && tool === 'Save a file from the computer in OneDrive' && Number.isInteger(v) && v >= 0) put(name(k), bytes(v));
      else if (/^(?:rows|columns)$/.test(k) && v === 0) put(name(k), 'None');
      else walk(k, v, name(k));
      if (k === 'path' && sheet) put(name('sheet'), sheet);
    }
    if (end !== null) out.push({ t: end });
    return out;
  }

  // (A field given as null is one left out: the tool leaves that as it is (src/own-servers.mjs `given`), so the card must not say "(none)", which is what it says
  // of something that is taken away. In a row null is a cell, and stays.)
  const sent = (v) => (Array.isArray(v) ? v.map(sent) : obj(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null).map(([k, x]) => [k, sent(x)])) : v);
  window.gfAskWords = function (logo, app, tool, args, say) {
    if (!LOGOS.includes(logo)) return null; const T = own(TOOLS, tool) ? TOOLS[tool] : {}, a = obj(args) ? sent(args) : null;
    try {
      const q = (typeof T.q === 'function' ? T.q(a || {}) : T.q || '').replace('%', () => app);
      return { q, l: a && T.l ? T.l(a) : [], rows: a && Object.keys(a).length ? rowsOf(a, tool, T, say) : null, bin: !!T.bin, lost: !!T.lost, known: own(TOOLS, tool) };
    } catch (e) { return null; } // (Whatever it was given: the card then says it as any other app's.)
  };
  window.gfAskWords.tools = Object.keys(TOOLS); // (For the test that none of these names is a tool's old one.)
})();
