// CODER'S CONNECTORS (2026-12-27): the Connectors tab of Coder's Plugins page. The page is the Mates' too (mate-connectors.js); here is what only
// Coder's has: GitHub, always first; the connectors on this computer, in the desktop app; the switch that hides the secret keys from those; the
// window's Advanced part.
//
//   CoderConnectors.make(ctx)  → what a tab of the page gives back (coder-plugins.js hub). ctx.X.coderConnectors is what coder.js gives:
//     call, signIn, badge, title, urlKey, esc, icon;
//     gh: { mark(size), read() → { connected, off } or null, connect(), disconnect() }, both answering as call does;
//     desk: the desktop app's bridge or null; lm: the windows and words of this computer's connectors (coder.js mcp…).
(function () {
  'use strict';
  const D = document;
  const ABOUT = 'Work on your repositories and pull requests in cloud chats.', READS = /^github:(pr_read|review)$/;
  const SECRETS = 'Connectors on this computer start without the keys, tokens and passwords in your environment, with only what they need to run and the variables their own settings give them. For this computer only.';
  const PERM = { allow: 'Always allow', ask: 'Ask', block: 'Never' };

  function make(ctx) {
    const X = ctx.X.coderConnectors, { esc, lm, desk, gh } = X;
    return window.MateConnectors.make({ ...ctx, X, side: (A) => {
      const { V, alive, draw } = A;

      // ── GITHUB ── its sign-in, its on and off (/github/state), and its tools' choices (/tool-choices, ids "github:<tool>").
      let asking = null, last = null, same = '';
      const hub = { id: 'github', name: 'GitHub', url: 'github', about: ABOUT, tools: [], status: 'ok', disabled: false, bare: true, words: ['off', 'Loading…'], btn: ' ',
        mark: '<span class="cx-badge cx-ghmark">' + gh.mark(26) + '</span>', via: {
          // (Several at once: one after the other, each on the choices as they are then.)
          perm: async (tools) => { let r = null; for (const t of tools) { r = await X.call('/tool-choices', { limit: 30000, method: 'POST', body: JSON.stringify({ id: t.name, value: t.perm === 'block' ? 'deny' : t.perm }) }).catch(() => null); if (!r || r.status !== 200) return r; } return r && { status: 200, data: {} }; },
          state: async (off) => { const r = await X.call('/github/state', { limit: 30000, method: 'POST', body: JSON.stringify({ off }) }).catch(() => null); if (r && r.status === 200) gh.read(); return r; },
          drop: async () => { const r = await gh.disconnect(); if (r && r.status === 200) take({ connected: false }, null); return r; },
          sign: async () => { if (last) return gh.connect(); await readHub(); V.busy = ''; if (alive()) draw(); return { status: 200 }; },
        } };
      /** Its row and its page from what the server said: `g` /github's answer or null, `t` its tools with the choices, or null. */
      function take(g, t) {
        delete hub.words; delete hub.btn; last = g;
        const on = !!(g && g.connected); hub.bare = !on; hub.disabled = on && g.off === true; hub.error = '';
        hub.status = !g ? 'error' : !on ? 'auth' : hub.disabled ? 'disabled' : 'ok'; if (!g) hub.error = 'GitHub could not be checked. Try again.';
        if (!on) hub.tools = []; else if (t) hub.tools = t.github.map((r) => { const p = (t.choices || {})[r.id] || r.def; return { name: r.id, title: r.name, description: r.tip, readOnly: READS.test(r.id), perm: p === 'deny' ? 'block' : p }; });
      }
      const readHub = () => (asking = asking || (async () => {
        let n, g, t; do { n = V.saves; [g, t] = await Promise.all([gh.read().catch(() => null), X.call('/tool-choices', { limit: 30000 }).catch(() => null)]); } while (V.saves !== n && alive());
        asking = null; if (!alive()) return; const ok = t && t.status === 200 && t.data && Array.isArray(t.data.github);
        // (One that failed later leaves what shows.)
        if (!g && last) return; const now = JSON.stringify([g, ok && t.data, V.saves]); if (now === same && !hub.words) return; same = now; // (as it shows already: not drawn again)
        take(g, ok ? t.data : null); if (g && g.connected && !ok && !hub.tools.length && V.id === 'github') V.note = 'Its tools could not be loaded. Try again.'; draw();
      })());

      // ── THE CONNECTORS ON THIS COMPUTER ── read from the open chat's folder (or the latest chat's here), through its runner: container/local-mcp.mjs.
      const L = { p: desk ? lm.target() : null, servers: null, err: '', tries: 0 }, shut = {};
      const rows = () => (L.servers || []).filter((x) => x.scope !== 'account'), idOf = (x) => 'local:' + x.name, find = (id) => rows().find((x) => idOf(x) === id) || null,
        plain = (n) => String(n || '').replace(/^plugin:[^:]*:(?=.)/, ''); // (a plugin's, as its row says it: the notes and its sign-in said “plugin:pack:notes”, until 2026-12-31)
      const btn = (k, x, w, dark) => '<button type="button" class="cx-btn' + (dark ? ' cx-btn-dark' : '') + '" data-cx="l-' + k + '" data-id="' + esc(idOf(x)) + '">' + w + '</button>';
      function words(x) {
        const man = '<button type="button" class="cx-btn" data-cx="open" data-id="' + esc(idOf(x)) + '" aria-label="Manage ' + esc(plain(x.name)) + '">Manage</button>', at = x.status;
        if (at === 'connected' && x.toolsFailed) return [['warn', 'Tools didn’t load', 'Connected, but its tools didn’t load. ' + String(x.toolsFailed).slice(0, 600)], btn('reconnect', x, 'Reconnect')];
        if (at === 'connected') return [['ok', 'Connected'], man];
        if (at === 'needs authentication') return [['warn', 'Needs sign-in'], btn('signin', x, 'Sign in', true)];
        const off = { pending: 'Waiting for approval', disabled: 'Off', connecting: 'Connecting…', rejected: 'Not used', skipped: 'Skipped', 'not configured': 'Not set up' }[at];
        return off ? [['off', off], man] : [['warn', 'Not working', lm.whyTitle(x.why)], btn('reconnect', x, 'Reconnect')];
      }
      const item = (x) => { const [w, b] = words(x); return { id: idOf(x), name: x.scope === 'plugin' ? plain(x.name) : x.name, url: x.shown || '', type: x.scope === 'plugin' ? 'From GitHub' : 'Local', words: w, btn: b, disabled: x.status === 'disabled', status: 'local', tools: [], local: x }; };
      const took = (x) => { if (x && x.body && Array.isArray(x.body.servers)) { L.servers = x.body.servers; return true; } return false; };
      async function readLocal() {
        if (!desk) return; if (!L.p) L.p = lm.target();
        // (The page opened at its own address reads the chats and this computer a moment later: looked for again.)
        if (!L.p) { if (L.tries++ < 60) setTimeout(() => { if (alive()) readLocal(); }, 500); return; }
        const x = await lm.ask(L.p, 'GET'); if (!alive()) return;
        if (x && x.status === 200 && took(x)) L.err = ''; else if (!L.servers) L.err = (x && x.body && (x.body.why || x.body.error)) || 'The desktop app did not answer.';
        // (Opened while one is connecting, it said “Connecting…” until something was pressed. 2026-12-31.)
        draw(); if (L.servers && L.servers.some((y) => y.status === 'connecting')) settle();
      }
      async function act(body, said) {
        const x = await lm.ask(L.p, 'POST', body); took(x); if (!alive()) return null;
        if (!x || x.status !== 200) { V.note = (x && x.body && (x.body.why || x.body.error)) || 'The desktop app did not answer.'; return null; }
        if (x.body.signIn) {
          lm.openSignIn(x.body.signIn); V.note = 'Finish signing in to ' + plain(body.server) + ' in your browser, then come back here.'; poll(body.server);
          lm.signInBox(L.p, body.server, x.body.signIn, (servers, t) => { if (servers) L.servers = servers; if (alive()) { V.note = t; draw(); } }); return x;
        }
        if (said) V.note = said; return x;
      }
      // (After a sign-in opened in the browser, and after an add that is still connecting: the list read again every few seconds, for a few minutes.)
      const every = (first, then, most, done) => { let n = 0; const tick = async () => { if (!alive() || ++n > most) return; const x = await lm.ask(L.p, 'GET'); if (!alive()) return; if (took(x)) { const y = done(); draw(); if (y) return; } setTimeout(tick, then); }; setTimeout(tick, first); };
      const poll = (name) => every(4000, 5000, 60, () => { const s = L.servers.find((y) => y.name === name); if (s && s.signInFailed) { V.note = 'The sign-in did not finish. Try again.'; return true; } if (!s || s.status !== 'connected') return false; V.note = plain(name) + ' is signed in and connected.'; return true; });
      let settling = 0; // (one at a time: the latest)
      const settle = () => { const me = ++settling; every(1500, 3000, 40, () => me !== settling || !L.servers.some((y) => y.status === 'connecting')); };

      // (Its page, as it has been: every line and button a connector here has.)
      const tool = (t) => { const name = X.title({ name: t.tool }); return '<div class="cx-tool"><span class="cx-tname">' + esc(name) + (t.description ? '<span class="cx-info" tabindex="0" role="note" aria-label="' + esc(t.description) + '" data-tip="' + esc(t.description) + '">i</span>' : '') + '</span><span class="cx-perms" role="group" aria-label="' + esc(name) + '">' + Object.keys(PERM).map((p) => '<button type="button" class="' + (t.perm === p ? 'on' : '') + '" data-cx="l-tool" data-v="' + p + '" data-g="' + esc(t.tool) + '" data-tip="' + PERM[p] + '" aria-label="' + PERM[p] + '" aria-pressed="' + (t.perm === p) + '">' + X.icon[p] + '</button>').join('') + '</span></div>'; };
      function group(g, label, tools) {
        if (!tools.length) return ''; const all = Object.keys(PERM).find((p) => tools.every((t) => t.perm === p));
        return '<div class="cx-group"><div class="cx-ghead"><button type="button" class="cx-gtoggle" data-cx="l-shut" data-g="' + g + '" aria-expanded="' + !shut[g] + '"><span class="cx-chev' + (shut[g] ? ' shut' : '') + '">' + X.icon.down + '</span>' + label + '<span class="cx-count">' + tools.length + '</span></button>' +
          '<select class="cx-gsel" data-lgroup="' + g + '" aria-label="' + label + ': all at once">' + (all ? '' : '<option value="" selected>Custom</option>') + Object.keys(PERM).map((p) => '<option value="' + p + '"' + (all === p ? ' selected' : '') + '>' + PERM[p] + '</option>').join('') + '</select></div>' + (shut[g] ? '' : tools.map(tool).join('')) + '</div>';
      }
      function page(c) {
        const x = c.local; if (!x) return ''; const web = x.kind === 'web', st = lm.STATUS[x.status] || ['·', x.status], live = ['connected', 'failed', 'connecting', 'needs authentication'].includes(x.status), l = x.toolList || [];
        return '<div class="mcx-m mcx-local"><div class="mcx-hd"><div class="mcx-who">' + X.badge(c.name, '', true) + '<h1 dir="auto" tabindex="-1">' + esc(c.name) + '</h1></div><div class="cx-dacts">' +
          (x.status === 'needs authentication' || (web && !x.signedIn && x.status === 'failed') ? btn('signin', x, 'Sign in', true) : '') + (web && x.signedIn ? btn('signout', x, 'Clear sign-in') : '') + (live ? btn('reconnect', x, 'Reconnect') : '') +
          (x.status === 'pending' ? btn('reject', x, 'Don’t use') : '') + (x.status === 'pending' || x.status === 'rejected' ? btn('approve', x, 'Use', true) : '') +
          (x.status === 'disabled' ? btn('enable', x, 'Turn on') : live ? btn('disable', x, 'Turn off') : '') + (x.removable ? btn('remove', x, 'Remove') : '') + '</div></div>' + A.noteHTML() +
          '<p class="cx-url"><span class="cx-type">' + esc(lm.KIND[x.kind] || 'This computer') + '</span> · ' + esc(x.shown || '') + '</p>' +
          '<p class="cx-desc">Saved for: ' + esc(x.saved || '') + (x.signedIn ? ' · signed in' : '') + (x.ownClient ? ' · your own OAuth client' : '') + (x.scopes ? ' · scopes: ' + esc(x.scopes) : '') + (x.callbackPort ? ' · sign-in port ' + esc(String(x.callbackPort)) : '') + ' · ' + st[0] + ' ' + esc(st[1]) + (x.status === 'connected' && x.toolsFailed ? ' · ' + lm.TOOLS_FAILED : '') + '</p>' +
          (x.why && x.status !== 'connected' ? lm.whyHTML(x.why, 'cx-warnbox') : '') + (x.status === 'connected' && x.toolsFailed ? '<div class="cx-warnbox"><b>Connected, but its tools didn’t load.</b> ' + esc(x.toolsFailed) + '</div>' : '') +
          lm.skippedHTML(x, 'cx-warnbox') + (Array.isArray(x.warnings) ? x.warnings.map((w) => '<div class="cx-warnbox">' + esc(w) + '</div>').join('') : '') +
          (l.length ? '<div class="cx-ph cx-ph-row"><span>Tool permissions</span><select class="cx-gsel" data-lgroup="all" aria-label="Every tool of this connector at once"><option value="" selected>All tools…</option>' + Object.keys(PERM).map((p) => '<option value="' + p + '">All: ' + PERM[p] + '</option>').join('') + '</select></div>' + group('read', 'Read-only tools', l.filter((t) => t.readOnly)) + group('write', 'Write/delete tools', l.filter((t) => !t.readOnly))
            : '<p class="cx-desc">No tools yet: ' + (x.status === 'connected' ? (x.toolsFailed ? 'its list of tools could not be read. Use Reconnect to try again.' : 'this server offers none.') : 'connect it to see them.') + '</p>') + '</div>';
      }
      // (Every tool at once in one go, the ones past those shown here too.)
      async function perm(x, to, p) {
        const l = to.tool ? [to.tool] : to.group === 'all' ? ['*'] : (x.toolList || []).filter((t) => (to.group === 'read') === !!t.readOnly).map((t) => t.tool);
        for (const t of l) if (!(await act({ action: 'tool', server: x.name, tool: t, perm: p }))) break; if (alive()) draw();
      }
      const SAID = { signout: (n) => n + ' is signed out.', reconnect: (n) => 'Reconnected ' + n + '.', remove: (n) => n + ' was removed.', enable: (n) => n + ' is on.', disable: (n) => n + ' is off.', approve: (n) => 'Chats in this folder use ' + n + '.', reject: (n) => 'Chats in this folder don’t use ' + n + '.' };
      async function press(k, b) {
        if (k === 'local') { A.shutMenu(true); return lm.addForm(L.p, (servers, said) => { if (servers) L.servers = servers; if (!alive()) return; V.tab = 'yours'; V.note = said; draw(); settle(); }); }
        if (k === 'l-unhide') { b.disabled = true; const n = b.dataset.g; await act({ action: 'disable', server: n }, plain(n) + ' on this computer is off. Chats here use the web connector.'); if (alive()) draw(); return; }
        const x = find(b.dataset.id || V.id); if (!x) return;
        if (k === 'l-shut') { shut[b.dataset.g] = !shut[b.dataset.g]; return draw(); }
        if (k === 'l-tool') return perm(x, { tool: b.dataset.g }, b.dataset.v);
        const what = k.slice(2);
        if (what === 'remove' && !(await A.ui.ask('Remove ' + x.name + '?', 'It is taken out of ' + (x.scope === 'project' ? 'the folder’s .mcp.json, for everyone who uses the folder' : 'your MCP settings in ~/.coder.json') + ', and its sign-in and tool choices are deleted.', 'Remove', 'Cancel', true))) return;
        b.disabled = true; const r = await act({ action: what, server: x.name }, SAID[what] && SAID[what](plain(x.name))); if (!alive()) return;
        // (A Reconnect that didn't connect said “Reconnected” all the same. 2026-12-31.)
        const now = r && what === 'reconnect' && L.servers.find((y) => y.name === x.name); if (now && now.status !== 'connected') V.note = plain(x.name) + ': ' + String((lm.STATUS[now.status] || [])[1] || now.status).toLowerCase() + '.';
        if (r && what === 'remove' && V.id === idOf(x)) { const t = V.note; A.leave(); V.note = t; } draw();
      }

      // ONE CONNECTOR, TWO PLACES (2026-12-11): one on this computer that works, or is connecting, hides a web connector at the same address (one that doesn't leaves the chats the web one, local-mcp.mjs hideNow: until 2026-12-31 the page said Hidden all the same). The rule of container/mcp-endpoint.mjs urlKey.
      const over = (c) => (c.via || c.local ? null : rows().find((x) => x.kind === 'web' && (x.status === 'connected' || x.status === 'connecting') && X.urlKey(x.shown) && X.urlKey(x.shown) === X.urlKey(c.url)) || null);

      // ── HIDE MY SECRET KEYS FROM CONNECTORS ── this computer's own switch (desktop/connector-secrets.js), on unless it is turned off.
      let sec = null; if (desk && typeof desk.connectorSecrets === 'function') Promise.resolve(desk.connectorSecrets()).then((r) => { sec = r; if (alive()) draw(); }, () => {});
      async function hide(on) {
        try { sec = await desk.setConnectorSecrets({ hide: on }); V.note = (on ? 'Secret keys are hidden from connectors on this computer.' : 'Connectors on this computer get your whole environment again.') + ' A connector already running uses it the next time it starts.'; }
        catch (e) { V.note = String((e && e.message) || e).replace(/^Error invoking remote method '[^']*': (Error: )?/, '') || 'Not saved. Try again.'; }
        if (alive()) draw();
      }

      return {
        q: '', later: true, who: 'Coder', me: 'Coder', mine: 'Coder', lead: 'Connect Coder to a tool',
        items: () => [hub, ...rows().map(item)], page, read: () => { readHub(); readLocal(); },
        hidden: (c) => (over(c) ? ['off', 'Hidden', 'A connector on this computer points at the same address, so chats here use that one.'] : null),
        note: (c) => { const x = !c.disabled && over(c); return x ? '<div class="cx-note"><b>Hidden: using the one on this computer.</b> ' + esc(plain(x.name)) + ' on this computer points at the same address, so chats here use that one. To use this web connector instead, turn the one on this computer off. <button type="button" class="cx-btn" data-cx="l-unhide" data-g="' + esc(x.name) + '">Turn off the one on this computer</button></div>' : ''; },
        switches: () => (sec ? '<div class="mcx-sec"><label class="cx-alloff"><input type="checkbox" class="cd-switch" role="switch" data-cx-sec' + (sec.hide !== false ? ' checked' : '') + '><span><b>Hide my secret keys from connectors</b></span></label><span class="cx-info" tabindex="0" role="note" aria-label="' + esc(SECRETS) + '" data-tip="' + esc(SECRETS) + '">i</span></div>' + (sec.error ? '<div class="cx-note cpx-err">' + esc(sec.error) + '</div>' : '') : ''),
        foot: () => (!L.p || V.q.trim() ? '' : L.err ? '<div class="mcx-none">' + esc(L.err) + '</div>' : L.servers ? '' : '<div class="mcx-none">Reading this computer’s connectors…</div>'),
        local: () => (!desk ? 'Only in the desktop app' : L.p ? '' : 'Start a chat on this computer first'),
        press: (k, b) => { if (k !== 'local' && !/^l-/.test(k)) return false; press(k, b); return true; },
        picked: (t, c) => { if (t.hasAttribute('data-cx-sec')) { hide(t.checked); return true; } if (!t.dataset.lgroup || !c || !c.local) return false; if (t.value) perm(c.local, { group: t.dataset.lgroup }, t.value); return true; },
        // ADVANCED (closed at first): when to sign in, a client of one's own for apps that only let approved ones sign in, and what it may do (its scopes).
        more: () => '<details class="cx-adv2"><summary>Advanced: signing in, your own app, what it may do ' + lm.CHEV + '</summary>' +
          '<div class="cx-when"><label><input type="radio" name="mcxWhen" value="now" checked> Sign in now</label><label><input type="radio" name="mcxWhen" value="later"> Sign in when needed</label></div>' +
          '<p>Google, Microsoft, Slack, Zoom and some others only let approved apps sign in. Make an app of your own there, give it this address (its redirect URL), then paste its Client ID and secret.</p><code class="cx-cb">' + esc(V.cb || '') + '</code>' +
          '<div class="mks-fd"><input id="mcxCid" aria-label="Client ID" placeholder="Client ID" autocomplete="off" spellcheck="false"><input id="mcxCsec" type="password" aria-label="Client secret" placeholder="Client secret (if it has one)" autocomplete="off"></div>' +
          '<div class="mks-fd"><label for="mcxScopes">What it may do</label><input id="mcxScopes" placeholder="Left empty: all it asks for" autocomplete="off" spellcheck="false"></div><p class="cx-scopehelp">Its permissions (scopes), with a space between them, like <code>channels:read chat:write</code>. Only these are asked for when you sign in.</p></details>',
        body: (box) => { const v = (s) => box.querySelector(s).value, s = v('#mcxScopes').trim(); return { later: v('input[name=mcxWhen]:checked') === 'later', clientId: v('#mcxCid'), clientSecret: v('#mcxCsec'), ...(s ? { scopes: s } : {}) }; },
      };
    } });
  }
  window.CoderConnectors = { make };
})();
