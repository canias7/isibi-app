// THE APP'S PHONE PLUGIN AND THE SERVER'S SIDE OF IT, FOR THE PAGE'S TESTS AND PICTURES (2026-12-25): what coder/mobile's PhoneTools
// answers, each call noted in window.__native.calls (phone-shell.mjs, which goes first), and /gloopy/phone kept in memory.
/** `things`: what the phone allows now. `says`: what the person answers to the phone's own question. `intake`: what other apps gave. */
export const phonePlugin = ({ things = {}, acts = "same", says = "on", intake = [], fail = "" } = {}) => `(() => {
  const calls = window.__native.calls, on = [], has = { calendar: 'ask', contacts: 'ask', reminders: /Android/.test(navigator.userAgent) ? 'no' : 'ask', alarm: 'on', location: 'ask', photo: 'on', open: 'on', ...${JSON.stringify(things)} }, acts = ${JSON.stringify(acts)}; // (acts: what came later; null: an app that says nothing of it, "same": as the contacts are)
  let items = ${JSON.stringify(intake)};
  const say = (m, f) => async (o) => { calls.push(['PhoneTools.' + m, o]); return f(o || {}); };
  window.__phone = { has, says: ${JSON.stringify(says)}, fail: ${JSON.stringify(fail)}, results: {}, give: (l) => { items = l; on.forEach((f) => f({})); } };
  window.Capacitor.Plugins.PhoneTools = {
    addListener: (e, f) => { on.push(f); return Promise.resolve({ remove: () => {} }); },
    state: say('state', () => ({ name: /Android/.test(navigator.userAgent) ? 'Pixel 9' : 'iPhone', app: '1.2.0', things: { ...has }, ...(acts ? { acts: acts === 'same' ? Object.fromEntries(['add', 'change', 'delete'].map((k) => ['contacts.' + k, has.contacts])) : { ...acts } } : {}) })),
    allow: say('allow', (o) => { has[o.thing] = window.__phone.says; if (acts && acts !== 'same' && o.act) acts[o.act] = window.__phone.says; return { state: has[o.thing] }; }),
    openSettings: say('openSettings', () => ({})), mates: say('mates', () => ({})),
    act: say('act', (o) => { if (window.__phone.fail) throw Object.assign(new Error('x'), { code: window.__phone.fail }); return window.__phone.results[o.act] || { id: 'E1' }; }),
    intake: say('intake', () => { const l = items; items = []; return { items: l }; }),
  };
})();`;
/** The server's side: `asks`, `later` are given at each beat until taken; what the page posts is in `posts`. */
export function phoneServer(o = {}) {
  const s = { asks: [], later: [], mine: [], phones: [], busy: false, posts: [], taken: new Set(), status: 200, ...o };
  s.api = (key, b) => {
    const m = /^(\S+) \/api\/coder\/gloopy\/phone(?:\/(\S+))?$/.exec(key); if (!m) return undefined;
    if (s.status !== 200) return [s.status, { error: "Mate is not on yet.", paused: true }];
    if (m[1] === "GET") return { ok: true, phones: s.phones };
    if (m[1] === "DELETE") { s.phones = s.phones.filter((p) => p.id !== m[2]); return { ok: true }; }
    s.posts.push([m[2], b]);
    const all = [...s.asks, ...s.later], a = all.find((x) => x.id === b.ask);
    if (m[2] === "beat") return { ok: true, asks: s.asks.filter((x) => !s.taken.has(x.id)), later: s.later.filter((x) => !s.taken.has(x.id)), mine: s.mine, busy: s.busy };
    if (m[2] === "take") { if (!a || s.taken.has(a.id)) return [409, { error: "that request is over" }]; s.taken.add(a.id); if (a.act === "photo.ask") s.mine = [a]; return { ok: true, ask: a }; }
    if (m[2] === "decline") s.taken.add(b.ask);
    if (m[2] === "answer") s.mine = [];
    return { ok: true };
  };
  s.of = (k) => s.posts.filter((p) => p[0] === k).map((p) => p[1]);
  return s;
}
export const ask = (n, act, args, words) => ({ id: "ph" + String(n).padStart(20, "0"), act, args, words, chat: "gloopy-main", until: Date.now() + 60000 });
