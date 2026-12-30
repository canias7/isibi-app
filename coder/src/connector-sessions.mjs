// A CHAT'S SESSION WITH AN APP, KEPT BETWEEN ITS CALLS (2026-12-30). Every call of an account's connector began a session of its own, so an app that
// remembers a choice ("use the project Alpha") had forgotten it at the next step. Now a chat's calls share one, as they do for the connectors on a
// person's own computer (container/local-mcp.mjs), for KEEP_MS after the last.
//
//   connectors/sessions/<uid>/<connector>~<account>/<side>-<chat>.json   { at, box }
//
// WHOSE IT IS stands in its name (the person or their place in a team, the app's account, Coder or the Mates, the chat) and again in its box, with the
// app's address and which sign-in it was made with (markOf): a record that does not match all of it is not used. The box is sealed as the sign-ins are;
// the session's id is in no log, no page and no answer. The newest protocol (2026-07-28) has no sessions, and the older SSE one's is its connection:
// neither has a record.
//
// WHAT IT COSTS: one small read for a call; one write when a session begins, one when the chat's folders change, and one more for each TOUCH_MS it goes on being used (not one for each
// call: the time of the last use is known to within TOUCH_MS, so a session lasts 10 to 15 minutes after it). The Worker's timer looks every SWEEP_EVERY
// minutes for those whose time is over, ends them at the app and takes the records away.
import { seal, unseal } from "./coder-github.mjs";
import { steadyFetch } from "./coder-mcp-net.mjs";
import { sumOf } from "./connector-logo.mjs";
import { credsHeld } from "./coder-mcp.mjs";
import { isPrivateChat } from "../container/coder-private.mjs";

export const SESSIONS = "connectors/sessions/", KEEP_MS = 15 * 60_000, TOUCH_MS = 5 * 60_000;
/** How long the app has to answer that a session is over, how often the timer looks, and how many it ends at once. */
export const END_MS = 3000, SWEEP_EVERY = 10, SWEEP_MAX = 100;
const TYPE = { httpMetadata: { contentType: "application/json" } };
const tagOf = (o) => (o ? o.httpEtag || '"' + o.etag + '"' : "");
const folder = (uid, id, aid) => SESSIONS + uid + "/" + id + "~" + (aid || id) + "/";
export const sessionKey = (uid, c, side, chat) => folder(uid, c.id, c.aid) + (side === "mates" ? "mates" : "coder") + "-" + chat + ".json";
const NAME = /^connectors\/sessions\/([\w-]+)\/([\w-]+)~([\w-]+)\/(coder|mates)-([\w-]+)\.json$/;

/** Which sign-in a connector has now: a new one is another, one that was only renewed is the same. */
async function markOf(env, box) {
  if (!box) return "-";
  const s = await unseal(env, box);
  return s.key ? "k" + await sumOf(String(s.key)) : "o" + String((s.oauth && s.oauth.born) || "");
}

/** Tells the app that a session is over (MCP's DELETE). Never throws; an app may not take it. */
export async function endSession(url, token, s, { fetchFn = fetch } = {}) {
  try {
    const r = await steadyFetch(fetchFn, url, { method: "DELETE", headers: { ...(token ? { authorization: "Bearer " + token } : {}), "mcp-session-id": s.id, ...(s.version ? { "mcp-protocol-version": s.version } : {}) }, signal: AbortSignal.timeout(END_MS) });
    try { if (r.body) await r.body.cancel(); } catch { /* read */ }
  } catch { /* it ends by itself there */ }
}

/**
 * ONE CHAT'S SESSION WITH ONE ACCOUNT OF ONE APP, or null where none is kept (no chat, or a private one, of which nothing stays here).
 *   now()        the session the chat has, as this call knows it; `past`: one of the chat's whose time is over, to be ended.
 *   load(dead)   the session to go on with, { id, version }, or null; `dead`: the id of one the app no longer knows.
 *   claim(mine)  before a new session's first step: null when it is the chat's from now on; the one to use instead, when another call of the chat
 *                began one at the same moment; false when it could not be kept.
 *   foldersNew() whether the chat's folders (`roots`) are others than this session was told, which it is then to be told.
 *   touch()      its last use written, when the one written is older than TOUCH_MS.
 *   forget()     not used again: the app answered with trouble of its own on it.
 */
export async function chatSession(env, bucket, uid, c, { side = "coder", chat = "", roots = [], now = Date.now() } = {}) {
  if (!chat || isPrivateChat(chat) || !/^[\w-]{1,100}$/.test(chat)) return null;
  const key = sessionKey(uid, c, side, chat), mark = await markOf(env, c.box), folders = roots.length ? await sumOf(JSON.stringify(roots)) : "", began = Date.now(), clock = () => now + Date.now() - began;
  let tag = "", at = 0, cur = null, busy = Promise.resolve();
  const read = async () => {
    cur = null; at = 0;
    const o = await bucket.get(key); tag = tagOf(o);
    if (!o) return null;
    const rec = await o.text().then(JSON.parse).catch(() => null), s = rec && rec.box ? await unseal(env, rec.box).catch(() => null) : null;
    if (!s || s.key !== key || s.mark !== mark || s.url !== c.url || !s.id) return null;
    if (!(clock() - Number(rec.at) < KEEP_MS)) { me.past = { id: s.id, version: s.version }; return null; }
    at = Number(rec.at); return (cur = { id: s.id, version: s.version, folders: s.folders || "" });
  };
  // (Only over what was read: two at once can't both.)
  const write = async (v) => {
    const o = await bucket.put(key, JSON.stringify(v), { ...TYPE, onlyIf: new Headers(tag ? { "if-match": tag } : { "if-none-match": "*" }) });
    if (o === null) return false;
    tag = tagOf(o); return true;
  };
  const save = async (s) => { const t = clock(); if (!(await write({ at: t, box: await seal(env, { key, mark, url: c.url, id: s.id, version: s.version, folders: s.folders }) }))) return false; cur = s; at = t; return true; };
  const inTurn = (fn) => (busy = busy.then(fn).catch(() => {}));
  const me = {
    past: null, now: () => cur,
    async load(dead = "") { const s = await read(); if (!s || s.id === dead) { cur = null; return null; } me.touch(); return s; },
    async claim(mine) {
      for (let k = 0; k < 2; k++) {
        if (await save({ ...mine, folders })) return null;
        const s = await read();
        if (s) return s;
      }
      return false;
    },
    // (A call that knows no folders, a prompt's or a resource's, changes nothing of it.)
    foldersNew: () => { if (!cur || !folders || cur.folders === folders) return false; cur = { ...cur, folders }; at = 0; me.touch(); return true; },
    touch: () => inTurn(async () => { 
      if (!cur || clock() - at < TOUCH_MS) return;
      const mine = cur;
      // (Another call of the chat's may have written it: it is this one's still when it is the same session.)
      if (!(await save(mine))) { const s = await read(); if (!s || s.id !== mine.id) cur = null; else cur = { ...s, folders: mine.folders }; }
    }),
    forget: () => inTurn(async () => { if (cur) { cur = null; await write({ at: 0 }); } }),
  };
  return me;
}

/** The records under a prefix that hold a session, each with what ending it needs: [{ key, tag, url, token, id, version, side, cid, aid }]. `before`: only those last used before then. */
async function heldUnder(env, bucket, uid, prefix, keys = null, before = Infinity) {
  const names = keys || [];
  if (!keys) for (let cursor, n = 0; n < 4; n++) { const page = await bucket.list({ prefix, ...(cursor ? { cursor } : {}) }); names.push(...(page.objects || []).map((o) => o.key)); if (!page.truncated || !(cursor = page.cursor)) break; }
  if (!names.length) return [];
  const creds = await credsHeld(bucket, uid), out = [];
  await Promise.all(names.map(async (key) => {
    const m = NAME.exec(key); if (!m) return;
    const one = { key, side: m[4], cid: m[2], aid: m[3] };
    try {
      const o = await bucket.get(key), rec = o && JSON.parse(await o.text()); one.tag = tagOf(o);
      if (rec && Number(rec.at) >= before) return;
      out.push(one);
      const s = rec && rec.box ? await unseal(env, rec.box) : null, a = creds.get(m[4] + "/" + m[2] + "/" + m[3]);
      if (!s || s.key !== key) return;
      Object.assign(one, { url: s.url, id: s.id, version: s.version, mark: s.mark });
      // (Ended with the sign-in it was made with only. One that has run out is not renewed for this.)
      if (a && a.url === s.url && await markOf(env, a.box) === s.mark) { one.live = true; const b = a.box ? await unseal(env, a.box) : {}; one.token = b.key ? String(b.key) : (b.oauth && b.oauth.access) || ""; }
    } catch { if (!out.includes(one)) out.push(one); /* taken away all the same */ }
  }));
  return out;
}
/** What `heldUnder` gave: each ended at its app, those that can be, and its record taken away unless it was written again meanwhile. */
async function endAll(bucket, held, { fetchFn = fetch } = {}) {
  await Promise.all(held.filter((h) => h.live && h.id).map((h) => endSession(h.url, h.token, h, { fetchFn })));
  const go = [];
  await Promise.all(held.map(async (h) => { try { const o = await bucket.head(h.key); if (!o || !o.etag || !h.tag || tagOf(o) === h.tag) go.push(h.key); } catch { /* the timer's next look */ } }));
  if (go.length) await bucket.delete(go);
  return go.length;
}

/**
 * WHAT A PERSON'S CONNECTORS HAVE OPEN, read before something that takes sign-ins away (a disconnect, a new sign-in, leaving a team, an account
 * deleted). → `end(all)`, for after it: the ones whose sign-in is there no more, or all of them, ended and taken away. Never throws.
 */
export async function openSessions(env, bucket, uid, { fetchFn = fetch, id = "", aid = "" } = {}) {
  const held = await heldUnder(env, bucket, uid, id ? folder(uid, id, aid) : SESSIONS + uid + "/").catch(() => []);
  return async (all = false) => {
    if (!held.length) return 0;
    try {
      const creds = all ? null : await credsHeld(bucket, uid), gone = [];
      for (const h of held) { const a = creds && creds.get(h.side + "/" + h.cid + "/" + h.aid); if (!a || a.url !== h.url || await markOf(env, a.box).catch(() => "") !== h.mark) gone.push(h); }
      return gone.length ? await endAll(bucket, gone, { fetchFn }) : 0;
    } catch { return 0; }
  };
}

/** THE TIMER'S LOOK (worker.js `scheduled`): the sessions whose time is over, ended at their apps. One list of names every SWEEP_EVERY minutes. */
export async function sweepSessions(env, now = Date.now(), { fetchFn = fetch } = {}) {
  if (!env || env.CODER_ON !== "on" || !env.CODER_BUCKET || !env.CODER_TOKEN_KEY || Math.floor(now / 60_000) % SWEEP_EVERY) return 0;
  const bucket = env.CODER_BUCKET, mine = new Map();
  let n = 0;
  for (let cursor, k = 0; k < 10 && n < SWEEP_MAX; k++) {
    const page = await bucket.list({ prefix: SESSIONS, ...(cursor ? { cursor } : {}) });
    for (const o of page.objects || []) {
      const m = NAME.exec(o.key);
      if (m && n < SWEEP_MAX && o.uploaded && now - new Date(o.uploaded).getTime() > KEEP_MS + 60_000) { mine.set(m[1], [...(mine.get(m[1]) || []), o.key]); n++; }
    }
    if (!page.truncated || !(cursor = page.cursor)) break;
  }
  let gone = 0;
  // (Ten people's at a time: an app that does not answer holds up only the others beside it.)
  for (const all = [...mine]; all.length; ) gone += (await Promise.all(all.splice(0, 10).map(([uid, keys]) => heldUnder(env, bucket, uid, "", keys, now - KEEP_MS).then((held) => endAll(bucket, held, { fetchFn })).catch(() => 0)))).reduce((a, b) => a + b, 0);
  return gone;
}
