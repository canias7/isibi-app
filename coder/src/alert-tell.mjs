// THE NOTIFICATION OF AN ALERT (2026-12-27), sent by the server, for the Mates' alerts and Coder's: one for each time it happened, whatever
// the job that follows does, and with the computer that runs the jobs off. When it goes out:
//   - nothing said about it: when the alert has done its job; one with nothing to do but tell the person, or whose job can't start now
//     (no computer for it), at once.
//   - with the person's own words (`notify`): only when what was found, or what the job did, is that (src/mate-judge.mjs).
//   - switched off (`notifyOn` false): never.
// A job that waits for the person's answer (a card, a question) is told by the chat itself, always (coder-push.mjs pushesFor).
//
// `al` is what goes with the job it starts, kept on its chat (meta.run.al of a Mate's, meta.alert of Coder's): { id: this one time's, name, on,
// words, told, what, asked, from }. `from`: the Coder alert it is of. `told`: its one notification has gone, or there is nothing more to tell.
import { updateJson } from "./coder-store.mjs";
import { notifyOwner, keepNews, readPush, deviceHomes, devicesAt } from "./coder-push.mjs";
import { alertsDb, onceOnly, addNews, dropNews } from "./alerts-db.mjs";
import { meetsWords } from "./mate-judge.mjs";

const ONCE = "coder/gloopy-once/", LINE = 140;
/** One short plain line of a longer text: never more of a private mail or page than that. */
export function oneShort(t, n = LINE) {
  const l = String(t == null ? "" : t).split("\n").map((x) => x.replace(/[\p{Cc}\p{Cf}]/gu, "").replace(/^\s*(?:#{1,6}|[-*>]|\d+\.)\s+/, "").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`~]{1,3}(\S(?:.*?\S)?)[*_`~]{1,3}/g, "$1").replace(/\s+/g, " ").trim()).find(Boolean) || "", c = [...l];
  return c.length > n ? c.slice(0, n - 1).join("").trim() + "…" : l;
}
export function cleanAl(x) {
  if (!x || typeof x !== "object" || !/^[a-z0-9]{4,40}$/.test(String(x.id || ""))) return null;
  return { id: x.id, name: oneShort(x.name, 80), on: x.on !== false, words: String(x.words || "").slice(0, 400), told: x.told === true, what: oneShort(x.what), asked: String(x.asked || "").slice(0, 4000), ...(/^[a-z0-9]{4,40}$/.test(String(x.from || "")) ? { from: x.from } : {}) };
}
/** Whether a chat's turn is an alert's job. (Of a Coder chat it started, the first turn; what the person writes there later is theirs.) */
export const alertTurn = (meta) => !!meta && !!(meta.kind === "gloopy" ? meta.run && meta.run.al : meta.alert && meta.alert.turn === meta.turn);
/** Whether this is the first time, wherever it is kept. */
export async function firstOf(env, key, now = Date.now()) {
  if (alertsDb(env)) try { return await onceOnly(env, key, now); } catch { /* the database is not there now: the file */ }
  return (await updateJson(env.CODER_BUCKET, ONCE + encodeURIComponent(key).slice(0, 300) + ".json", (x) => (x ? undefined : { at: now }))).wrote;
}
/** The one notification of one time: to the devices, and to the desktop app that is open. Whether it went now. */
export async function tellAlert(env, uid, { chat = "", id, title, body }, { fetchFn = fetch, now = Date.now() } = {}) {
  if (!(await firstOf(env, "tell " + id, now))) return false;
  const p = { kind: "decides", title: oneShort(title, 100) || "Alert", body: oneShort(body) };
  await notifyOwner(env, uid, { ...p, chat }, { fetchFn, now }).catch((e) => console.log("alert: not notified: " + String((e && e.message) || e).slice(0, 120)));
  await keepNews(env.CODER_BUCKET, uid, chat, [], [p], now);
  return true;
}
/** Whether any device has notifications on, and the person's two switches: for the page. */
export async function devicesOf(env, uid) { const b = env.CODER_BUCKET, p = await readPush(env, b, uid).catch(() => ({ decides: true, actions: true })), n = await deviceHomes(env, b, uid).then((h) => devicesAt(env, b, h.at)).catch(() => []); return { count: n.length, decides: p.decides, actions: p.actions }; }

/**
 * AN ALERT'S JOB IS OVER (`ok`: done, else it failed): its notification, unless it had one. Kept in the alerts' database first, so one cut
 * off half-way goes out a few minutes later (the clock's look, alerts-clock.mjs). `then`: told, when it went.
 */
export async function jobOver(env, { uid, email = "", side, chat, title, al, ok, text }, { fetchFn = fetch, now = Date.now(), ctx, then } = {}) {
  const a = cleanAl(al); if (!a || !a.on || a.told) return;
  const ev = { id: a.id + "e", kind: "over", alert: "", chat, title: oneShort(title, 100), al: a, ok: ok === true, text: String(text || "").slice(0, 8000) };
  if (alertsDb(env)) await addNews(env, { side, uid, email }, ev, now).catch(() => {});
  const work = overTold(env, { ...ev, side, uid, email }, { fetchFn, ctx, now }).then((went) => (went && then ? then() : null)).catch((e) => console.log("alert: " + String((e && e.message) || e).slice(0, 120)));
  if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(work); else await work;
}
export async function overTold(env, ev, { fetchFn = fetch, ctx, now = Date.now() } = {}) {
  const { al, ok, text } = ev; let went = false;
  if (!al.words || (await meetsWords(env, ev.uid, { side: ev.side, email: ev.email, fetchFn, ctx, now }, { notify: al.words, asked: al.asked || al.name, did: text, ok })))
    went = await tellAlert(env, ev.uid, { chat: ev.chat, id: al.id, title: ev.title, body: ok ? oneShort(text) || al.what || "It is done." : "It could not finish." + (oneShort(text) ? " " + oneShort(text, 110) : "") }, { fetchFn, now });
  if (alertsDb(env)) await dropNews(env, ev.id).catch(() => {});
  return went;
}
