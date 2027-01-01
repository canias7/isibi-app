// WHAT MATE WATCHES, LOOKED AT BY CODER'S WORKER (2026-12-25; container/gloopy-watch.mjs has the kinds, limits, words and compares).
// Each minute the ones due are looked at (Cloudflare's clock, alerts-clock.mjs; the host's tick may too): a web page read from its address, an app's list through the person's
// own connected app. No AI call: only when what matters changed does Mate get a message with the task, as a call to one of its web
// addresses does, and what is new goes with it as data, never instructions. GitHub's news comes by itself (Coder's signed webhook).
// One in the person's own words (`when`, 2026-12-27) is read against them once when what it watches changed: src/mate-judge.mjs.
//
// Kept in the alerts' database (alerts-db.mjs, 2026-12-27). An account's old files are taken in the first time it is asked for, and stay.
// Without that database, in files, as before: coder/<uid>/gloopy/watches.json { items }, a page's last words in coder/<uid>/gloopy/watch-<id>.json, when a person's next
// look is in coder/gloopy-watch/<uid>.json, who watches a repository in coder/gloopy-watch-gh/<owner__repo>.json, and the marks that
// let nothing start twice in coder/gloopy-once/. A watch of a Mate on the person's own computer (chat "local-…") is looked at only while
// the app is open: the page asks (`look`), and what is new waits in the item (`ready`) until that computer takes it.
import { getJson, putJson, updateJson, readJson } from "./coder-store.mjs";
import { alertsDb, NotIn, readAlerts, changeAlerts, moveIn, readPageLines, claimAlerts, finishLook, takeOne, giveBack, dropNews, alertsForRepo, stampMarks, marksAt } from "./alerts-db.mjs";
import { tellAlert, devicesOf } from "./alert-tell.mjs";
import { accountForTask, connectorsNow, callTool, permOf, asksAlways, badgeOf, offWords } from "./coder-mcp.mjs";
import { toolTitle, appTitle } from "../container/connector-input.mjs";
import { lookOwn, itsApp, canWatch, mayLook, splitWords, NOT_READ, NOT_SET_UP } from "./mate-judge.mjs";
import { okHost } from "../container/coder-secrets.mjs";
import { permsHere } from "./team-shared.mjs";
import { placeShut } from "./team-place.mjs";
import { GLOOPY_ID, GLOOPY_CHAT_ID } from "../container/gloopy-chats.mjs";
import { KINDS, WATCHES_PER_MATE, PAGES_MAX, WATCH_ID, byApp, checkWatch, watchWords, everyWords, pageAddress, pageLines, pageText, hasWords, lineWith, pageDiff, itemsOf, newItems, leftToCheck, findTool, argsFor, readList, listTools, jobOf, ALERTS_KEPT, READS_PER_DAY } from "../container/gloopy-watch.mjs";
import { taskText, inTheirWords } from "../container/gloopy-schedule.mjs";
import { readSchedules, changeSchedules, logRun, runsLeft, countRun, queueEvent, cardHolds, noteInChat, RUNS_PREFIX } from "./gloopy-schedules.mjs";
import { callData, eventText, howOf } from "./gloopy-webhooks.mjs";
import { keysUnder, some } from "./host-cloud.mjs";
import { seesRepo } from "./coder-ghcloud.mjs";
import { isOwnText, githubOffNow } from "./coder-github.mjs";
import { alertsClock } from "./alerts-clock.mjs";
import { alertEnded } from "./signin-ended.mjs";
import { codesMode, blankCodes, isMail } from "../container/gloopy-codes.mjs";

export const watchesKey = (uid) => ["coder", uid, "gloopy", "watches.json"].join("/");
const pageKey = (uid, id) => ["coder", uid, "gloopy", "watch-" + id + ".json"].join("/");
export const WATCH_DUE = "coder/gloopy-watch/", WATCH_GH = "coder/gloopy-watch-gh/", ONCE = "coder/gloopy-once/";
const dueKey = (uid) => WATCH_DUE + uid + ".json", ghKey = (repo) => WATCH_GH + String(repo).toLowerCase().replace("/", "__") + ".json";
const MIN = 60_000, DAY = 86_400_000;
/** A page read: at most this much, this long, and this many moves to another address. */
export const PAGE_BYTES = 2 * 1024 * 1024, PAGE_MS = 20_000, PAGE_HOPS = 5;
/** What waits for a computer that is off, at most; ended ones stay on the page this long; looks at once in one tick of a person. */
const READY_MAX = 5, ENDED_MS = 7 * DAY, LOOKS_AT_ONCE = 13, LEASE_MS = 2 * MIN;
const PERM = "t_watch";
export const isLocalChat = (c) => /^local-[a-z0-9-]{2,40}$/.test(String(c || ""));
const chatOf = (w) => (isLocalChat(w.chat) || GLOOPY_CHAT_ID.test(String(w.chat || "")) ? w.chat : GLOOPY_ID);

/** Once only: whether this is the first time. */
export async function firstTime(bucket, key, now = Date.now()) { return (await updateJson(bucket, ONCE + encodeURIComponent(key).slice(0, 300) + ".json", (x) => (x ? undefined : { at: now }))).wrote; }
/** What did not start after all may be sent again. */
export const againLater = (bucket, key) => bucket.delete(ONCE + encodeURIComponent(key).slice(0, 300) + ".json").catch(() => {});
export async function dropOldMarks(bucket, now = Date.now()) { for (const o of await keysUnder(bucket, ONCE)) { const at = o.uploaded ? new Date(o.uploaded).getTime() : Number(((await getJson(bucket, o.key, null).catch(() => null)) || {}).at) || 0; if (now - at > 3 * DAY) await bucket.delete(o.key).catch(() => {}); } }

const clean = (d, now) => (d && Array.isArray(d.items) ? d.items : []).filter((x) => x && WATCH_ID.test(String(x.id || "")) && KINDS[x.kind] && Array.isArray(x.on) && !(x.ended && now - Number(x.endedAt) > ENDED_MS));
const live = (w) => !w.ended, going = (w) => !w.ended && !w.paused;
/** What the clock and GitHub's news find one by. (One of a Mate on the person's own computer is that computer's to look at.) */
export const whereMates = (w) => ({ next: !going(w) || isLocalChat(w.chat) ? null : w.kind === "github" ? w.until : Math.min(w.next, w.until), repos: w.kind === "github" && live(w) ? [String(w.repo).toLowerCase()] : [] });

/** An account's old files, taken into the database once (alerts-db.mjs moveIn). The files stay where they are. */
export async function takeIn(env, uid, email = "", now = Date.now()) {
  const bucket = env.CODER_BUCKET, items = clean(await getJson(bucket, watchesKey(uid), null), now), pages = {}, reads = {};
  if (!email) email = String(((await getJson(bucket, dueKey(uid), null)) || {}).email || ((await getJson(bucket, "coder/" + uid + "/profile.json", null)) || {}).email || "");
  for (const w of items) {
    if (w.kind === "page") { const p = await getJson(bucket, pageKey(uid, w.id), null); if (p && Array.isArray(p.lines)) pages[w.id] = p.lines; }
    if (w.reads) { reads[w.id] = { day: Number(w.reads.day) || 0, n: Number(w.reads.n) || 0 }; delete w.reads; }
  }
  await moveIn(env, "mates", uid, email, { alerts: items, pages, reads }, whereMates, now);
}
/** A person's alerts, all their Mates'. */
export async function readWatches(env, uid, now = Date.now()) {
  if (!alertsDb(env)) return clean(await getJson(env.CODER_BUCKET, watchesKey(uid), null), now);
  let r = await readAlerts(env, "mates", uid); if (!r.there) { await takeIn(env, uid, "", now); r = await readAlerts(env, "mates", uid); }
  return clean({ items: r.list.map((x) => x.item) }, now);
}
const REPEATED = Symbol("repeated");
/**
 * Changed in one conditional write. `f(items)` changes them; false: nothing is written. `marks`: what may happen only once (REPEATED, nothing
 * written, when it did already); `more()`: { news, pages } that go in with it (asked for after `f`).
 */
async function change(env, uid, email, f, now = Date.now(), { marks = [], more = null } = {}) {
  const bucket = env.CODER_BUCKET;
  if (alertsDb(env)) {
    const go = () => changeAlerts(env, "mates", uid, email, async (items) => { items.splice(0, items.length, ...clean({ items: [...items] }, now)); const out = await f(items); return out === false ? false : { change: true, out, ...(more ? more() : {}) }; }, whereMates, { marks, now });
    const r = await go().catch(async (e) => { if (!(e instanceof NotIn)) throw e; await takeIn(env, uid, email, now); return go(); });
    return r.repeated ? REPEATED : r.out;
  }
  for (const k of marks) if (!(await firstTime(bucket, k, now))) return REPEATED;
  let out = null;
  await updateJson(bucket, watchesKey(uid), async (d) => { const items = clean(d, now); out = await f(items); return out === false ? undefined : { items }; }, { tries: 12 });
  if (out !== false && more) for (const [id, lines] of Object.entries(more().pages || {})) if (lines) await putJson(bucket, pageKey(uid, id), { lines }); else await bucket.delete(pageKey(uid, id)).catch(() => {});
  // (From the watches as they are kept now, and once more when somebody changed them meanwhile: an older list never has the last word.)
  for (let i = 0, was = await readJson(bucket, watchesKey(uid), null); i < 5; i++) {
    const next = clean(was.value, now).filter((w) => going(w) && !isLocalChat(w.chat)).reduce((m, w) => Math.min(m, w.kind === "github" ? w.until : Math.min(w.next, w.until)), Infinity);
    if (Number.isFinite(next)) await putJson(bucket, dueKey(uid), { uid, email: String(email || ""), next }); else await bucket.delete(dueKey(uid)).catch(() => {});
    const is = await readJson(bucket, watchesKey(uid), null); if (is.etag === was.etag) break; was = is;
  }
  return out;
}
/** Each paused, as by its own switch (somebody is back in a team they had left, team-back.mjs). */
export const pauseWatches = async (env, uid, email, now = Date.now()) => { if ((await readWatches(env, uid, now)).some(going)) await change(env, uid, email, (l) => { for (const w of l) if (going(w)) w.paused = true; }, now); };
const pageOf = async (env, uid, id) => (alertsDb(env) ? await readPageLines(env, id) : ((await getJson(env.CODER_BUCKET, pageKey(uid, id), null)) || {}).lines) || null;
/** The day's readings of one alert (READS_PER_DAY): counted in the database, or with the alert itself (`reads()`). */
export function readsOf(env, w, now) {
  if (alertsDb(env)) { let t = ""; return { take: async () => !!(t = await takeOne(env, w.id, "read", READS_PER_DAY, now)), back: () => giveBack(env, w.id, "read", t) }; }
  const day = Math.floor(now / DAY); let n = w.reads && w.reads.day === day ? Number(w.reads.n) || 0 : 0;
  return { take: async () => n < READS_PER_DAY && ++n > 0, back: async () => { n--; }, reads: () => ({ day, n }) };
}

// ── LOOKING ──
/** Whether an address is a sign-in page's (2026-12-30): a page that sends everybody there is not a page that changed, or that no longer says something. */
const asksIn = (u) => { try { const x = new URL(u); return /^(login|signin|auth|sso|accounts?)\./i.test(x.hostname) || /\/(log-?in|sign-?in|sso|authenticate|authorize)(\.\w+)?(\/|$)/i.test(x.pathname); } catch { return false; } };
/** A page's lines, or { trouble }. Only public https addresses, checked again at each move. */
export async function readPage(url, fetchFn) {
  let at = url;
  try {
    for (let i = 0; i <= PAGE_HOPS; i++) {
      const r = await fetchFn(at, { redirect: "manual", headers: { accept: "text/html,text/plain;q=0.9,*/*;q=0.5", "accept-language": "en", "user-agent": "Mozilla/5.0 (compatible; GoFartherMate/1.0; +https://gofarther.dev)" }, signal: AbortSignal.timeout(PAGE_MS) });
      if ([301, 302, 303, 307, 308].includes(r.status)) { at = pageAddress(new URL(String(r.headers.get("location") || ""), at).href, okHost); if (!at) return { trouble: "The page moved to an address that can't be watched." }; if (asksIn(at) && !asksIn(url)) return { trouble: "The page doesn't let Mate read it. It may need a sign-in." }; continue; }
      if (r.status === 401 || r.status === 403) return { trouble: "The page doesn't let Mate read it. It may need a sign-in." };
      if (r.status === 404 || r.status === 410) return { trouble: "There is no page at that address any more." };
      if (!r.ok) return { trouble: "The page didn't answer." };
      const type = String(r.headers.get("content-type") || "text/html");
      if (!/text\/|json|xml/i.test(type)) return { trouble: "That address is a file, not a page." };
      const parts = []; let n = 0;
      if (r.body) for (const rd = r.body.getReader(); ;) { const { done, value } = await rd.read(); if (done) break; n += value.length; parts.push(value); if (n > PAGE_BYTES) { await rd.cancel().catch(() => {}); break; } }
      const all = new Uint8Array(n); let k = 0; for (const p of parts) { all.set(p, k); k += p.length; }
      // (A very long page is cut at the same place each time, and without the line it is cut in: how much came at once differs from look to look, and its
      // end came and went as if the page had changed. 2026-12-31.)
      const lines = pageLines(pageText(all.subarray(0, PAGE_BYTES), type)); if (n > PAGE_BYTES) lines.pop();
      return lines.join("").length < 20 ? { trouble: "The page shows nothing to read without a browser." } : { lines };
    }
    return { trouble: "The page keeps moving to another address." };
  } catch { return { trouble: "The page could not be reached." }; }
}
/** The app a watch of a kind (mail, calendar) was set up with, as it is connected now, or null. (`app` alone: one from before 2026-12-29.) */
const firstApp = (w, cs) => (w.connector || w.tool || !(w.appId || w.app) ? null : cs.find((c) => c.id === w.appId) || cs.find((c) => String(c.name).toLowerCase() === String(w.app).toLowerCase()) || null);
/** Which connected app and tool answer for this watch: { c, t, args } or { error } in plain words. */
function appFor(w, connectors) {
  // (IT STAYS WITH THE APP IT WAS SET UP WITH, 2026-12-29: a Gmail alert never goes on in Outlook by itself. When that app can't be looked at, it says so.)
  if (!w.connector && !w.tool && (w.appId || w.app)) { const c = firstApp(w, connectors); if (!c) return { error: "Connect " + (w.app || KINDS[w.kind].app) + " in Plugins first." }; connectors = [c]; }
  const app = KINDS[w.kind].app || w.connector || "the app", f = (!w.tool && findTool(w, connectors.map((c) => ({ ...c, tools: (c.tools || []).filter((t) => mayLook(c, t)) })))) || findTool(w, connectors); // (one it may look at by itself before one it may not)
  if (!f) {
    const like = new RegExp(w.kind === "mail" ? "mail|outlook|zapier" : w.kind === "calendar" ? "calendar|zapier" : w.kind === "app" ? "$^" : w.kind, "i"), there = connectors.some((c) => !c.disabled && like.test(c.name + " " + c.url));
    // (There, but turned off, alone or with all the others: said as it is. 2026-12-26.)
    const off = !there && connectors.find((c) => c.disabled && (like.test(c.name + " " + c.url) || (w.connector ? c.id === w.connector || String(c.name).toLowerCase() === String(w.connector).toLowerCase() : w.tool && (c.tools || []).some((t) => t.name === w.tool))));
    if (off) return { error: offWords(off) };
    return { error: there ? "The connected app has no list that can be looked at by itself. Ask Mate in its chat to set this up." : "Connect " + app + " in Plugins first." };
  }
  if (!f.t) return { error: "That app has no tool named " + String(w.tool || "") + "." };
  if (!f.t.readOnly || asksAlways(f.c, f.t)) return { error: "Only a tool that just reads can be used to watch." };
  if (permOf(f.c, f.t, "mates") !== "allow") return { asks: true, error: f.c.name + ": “" + toolTitle(f.t) + "” is not set to Always allow on the Permissions page, so it can't be looked at by itself." };
  return f;
}
/** A connected app's list, read: { text } or { trouble } in plain words. */
// (`account`: one of its accounts, when the task names one; else every ticked one, as they are now, each in `parts`. One that can't be read is
// said, never left out without a word. 2026-12-27.)
export async function callApp(env, uid, c, t, args, { fetchFn, now, side = "mates", account = "" }) {
  const l = account ? [(c.every || []).find((a) => a.id === account) || { id: account, name: "" }] : c.accounts || [{ id: c.aid || c.id, name: "" }];
  const got = await Promise.all(l.map(async (a) => {
    const name = appTitle(c.name) + (a.name ? " · " + a.name : ""), r = await callTool(env, env.CODER_BUCKET, uid, c.id, t.name, args, { fetchFn, now, side, account: a.id }).catch(() => null);
    if (!r) return { trouble: name + " could not be reached." };
    if (r.isError && /^error: that account of the .* was disconnected/.test(r.text)) return { trouble: "The " + appTitle(c.name) + " account it looks at was disconnected. Name another one in it, or none to look in every ticked one." };
    if (r.isError && /^error: that account of the .* isn't ticked/.test(r.text)) return { trouble: name + " isn’t ticked in Plugins." };
    return r.isError ? { trouble: r.signIn ? "Connect " + name + " again in Plugins." : r.more ? name + " needs more access for this. Press Reconnect on its page in Plugins." : name + " didn't answer the way it should." } : { r, part: { id: a.id === c.id ? "" : a.id, name: a.name, text: r.text } };
  }));
  const bad = got.find((x) => x.trouble); if (bad) return bad;
  // (Email: each account's text without the sign-in codes.)
  if (side === "mates") for (const x of got) if (isMail({ connector: c.name, tool: t.name }, x.r.text)) { x.part.text = await withoutCodes(env.CODER_BUCKET, uid, x.r.text); x.r = { ...x.r, text: x.part.text }; }
  return { ...got[0].r, parts: got.map((x) => x.part) };
}
/** Email without the sign-in codes the person's choice keeps from Mate (container/gloopy-codes.mjs). */
export async function withoutCodes(bucket, uid, text) {
  return blankCodes(text, codesMode(await permsHere(bucket, uid, await getJson(bucket, "coder/" + uid + "/gloopy/permissions.json", null)))).text;
}
/** The connector a watch looks at, as it is now. */
const appNow = (w, cs) => (w.when || w.connector ? itsApp(w, cs) : appFor(w, cs).c);
/** One look: { news, keep, ...} or { trouble }. `first`: what is there now counts as seen. */
async function look(env, bucket, uid, w, { fetchFn, now, first = false, email = "", ctx }) {
  if (w.when) {
    const count = readsOf(env, w, now), done = (r) => (count.reads ? { ...r, reads: count.reads() } : r);
    const cs = w.kind === "app" ? await connectorsNow(bucket, uid, "mates") : [];
    const app = () => { const c = itsApp(w, cs); return !c ? { trouble: "Connect " + (w.app || w.connector) + " in Plugins first." } : c.noneOn ? { trouble: "No account of " + c.name + " is ticked in Plugins." } : c.disabled ? { trouble: offWords(c) } : c; };
    return done(await lookOwn(env, uid, w, { email, fetchFn, ctx, now, first, count, lines: () => pageOf(env, uid, w.id), read: (u) => readPage(u, fetchFn), app, call: (c, t, args) => callApp(env, uid, c, t, args, { fetchFn, now, account: w.account }) }));
  }
  if (w.kind === "page") {
    const p = await readPage(w.url, fetchFn); if (p.trouble) return p;
    if (w.on[0] !== "changed") { const has = hasWords(p.lines, w.text), was = first ? null : w.has === true; return { set: { has }, has, news: !first && was !== has && has === (w.on[0] === "appears") ? { n: 1, data: "address: " + w.url + "\nthe page " + (has ? "now says" : "no longer says") + ": " + w.text + "\n\n" + near(p.lines, w.text) } : null }; }
    const d = first ? { added: [], gone: [] } : pageDiff((await pageOf(env, uid, w.id)) || [], p.lines, w.text);
    const n = d.added.length + d.gone.length;
    return { page: p.lines, news: n ? { n, data: "address: " + w.url + (d.added.length ? "\n\nnew on the page:\n" + d.added.slice(0, 60).join("\n") : "") + (d.gone.length ? "\n\nno longer on the page:\n" + d.gone.slice(0, 60).join("\n") : "") } : null };
  }
  const f = appFor(w, await connectorsNow(bucket, uid, "mates")); if (f.error) return { trouble: f.error, asks: f.asks === true };
  const args = w.tool ? f.args : argsFor(w, f.c, f.t);
  const r = await readList({ ...w, seen: w.seen || {} }, f.t, args || {}, (a) => callApp(env, uid, f.c, f.t, a, { fetchFn, now, account: w.account }), itemsOf, first || !w.seen); if (r.trouble) return r;
  const at = r.at, items = at.items, got = newItems(leftToCheck(w, f.t, args), items, first ? null : at.seen, r.long);
  return { set: { looked: at.looked, long: items.length, seen: got.seen, app: f.c.name, ...(w.connector || w.tool ? {} : { appId: f.c.id }) }, news: got.news.length ? { n: got.news.length, data: "from: " + f.c.name + "\n\n" + (r.more ? "(" + got.news.length + " or more are new: the list goes on, and only these were read)\n\n" : "") + got.news.slice(0, 10).map((x) => x.text).join("\n\n") + (got.news.length > 10 ? "\n\nand " + (got.news.length - 10) + " more" : ""), ids: got.news.map((x) => x.id + " " + x.state) } : null };
}
const near = (lines, text) => { const i = Math.max(0, lineWith(lines, text)); return "the page's words around it:\n" + lines.slice(Math.max(0, i - 6), i + 7).join("\n"); };

// ── STARTING ITS JOB ──
/** What it brought, fenced as data (gloopy-webhooks.mjs callData). */
const fenced = (text) => callData(new Headers(), new TextEncoder().encode(text));
/**
 * Mate gets the task and what is new; busy, or past the runs of this hour, or no computer for it, it waits its turn (runDue says so in the chat
 * when it can't run at all). `ev`: { id, al }: the same news a second time starts nothing (its id is the run's). Answers "started", "queued",
 * "waiting" (there is no computer for it now), "paused" or "full".
 */
export async function startOnEvent(env, { uid, email, coder, w, data, now, ev = null }) {
  const bucket = env.CODER_BUCKET, sd = await readSchedules(bucket, uid), it = { id: w.id, name: w.name, event: { hook: w.id } }, id = ev ? "s" + ev.id.slice(0, 20) : "", al = ev ? ev.al : null;
  const kept = (why) => changeSchedules(bucket, uid, email, (d) => logRun(d, it, "skipped", why, now)), mark = RUNS_PREFIX + uid + "/" + id + "-" + now + ".json";
  if (id && (sd.items.some((x) => x.id === id) || ((await getJson(bucket, mark, null)) || {}).state === "started")) return "queued";
  if (sd.paused) { await kept("Mate was paused"); return "paused"; }
  let chat = chatOf(w), meta = await getJson(bucket, "coder/" + uid + "/" + chat + "/meta.json", null), off = false;
  if (!meta && chat !== GLOOPY_ID) { chat = GLOOPY_ID; meta = await getJson(bucket, "coder/" + uid + "/" + chat + "/meta.json", null); }
  if (runsLeft(sd, now) && !(meta && meta.status === "running") && !cardHolds(meta, now)) {
    const r = await coder(new Request("https://gofarther.dev/api/coder/projects/" + chat + "/message", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: eventText(w.name, jobText(w, al), data, now, false, howOf(w.id)), ...(id ? { mid: ("run-" + id + "-" + now).slice(0, 64) } : {}), scheduled: { id: w.id, name: w.name, when: watchWords(w), event: true, ...(al ? { alert: al } : {}) } }) }), { id: uid, email }).catch(() => null);
    if (r && r.status === 200) { if (id) await putJson(bucket, mark, { at: now, state: "started" }); await changeSchedules(bucket, uid, email, (d) => countRun(d, it, now)); return "started"; }
    if (r && r.status === 503) { const x = await r.json().catch(() => ({})); off = x.waiting === true && x.why !== "elsewhere"; }
  }
  const { out } = await changeSchedules(bucket, uid, email, (d) => queueEvent(d, { hook: w.id, name: w.name, task: jobText(w, al), data, at: now, chat, id, al: al && off && !al.words ? { ...al, told: true } : al }));
  if (out) return off ? "waiting" : "queued";
  await kept("too much was waiting for Mate already");
  await noteDropped(bucket, uid, chat, w.name, now);
  return "full";
}
/** The app tells the person itself: said to the Mate, so it doesn't as well. */
const jobText = (w, al) => jobOf(w) + (al ? "\n\n(The app sends the owner's notification about this by itself. Don't use notify for it.)" : "");
/** "Too much was waiting", in the chat: many one after the other are one line that counts. */
const noteDropped = (bucket, uid, chat, name, now) => updateJson(bucket, "coder/" + uid + "/" + chat + "/events.json", (ev) => {
  const l = Array.isArray(ev) ? ev : [], last = l.at(-1), n = last && last.type === "note" && Number(last.dropped) > 0 ? last.dropped + 1 : 1;
  return [...(n > 1 ? l.slice(0, -1) : l), { at: now, type: "note", dropped: n, text: n > 1 ? "Skipped " + n + " things that happened, “" + name + "” the last one: too much was waiting for Mate already." : "Skipped “" + name + "”: it happened, but too much was waiting for Mate already." }].slice(-4000);
});
/**
 * WHAT HAPPENED, onto the alert as it is kept, in the same write as what was seen: the times, the end of one that starts once, its Recents,
 * and what waits for the person's own computer. → the news to go on with (`after`), or null.
 */
function hit(x, n, now) {
  const main = n.main !== false, on = x.notifyOn !== false, words = on ? x.notify || "" : "", local = isLocalChat(x.chat), id = "n" + crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  // (Nothing to do but tell them, or a job on a computer this server hears nothing from: told now. Else when the job is done: alert-tell.mjs.)
  const only = !!x.when && !x.task, tell = on && (words ? n.notify === true : main && (only || local)), what = n.what || "";
  if (main) { x.found = now; x.times = (Number(x.times) || 0) + 1; if (!x.again) { x.ended = "found"; x.endedAt = now; } }
  x.alerts = [...(Array.isArray(x.alerts) ? x.alerts : []), { at: now, id, ...(what ? { what } : {}), ...(tell ? { told: true } : {}) }].slice(-ALERTS_KEPT);
  const al = { id, name: x.name, on, words, told: tell || (only && !!words), what, asked: x.instructions || x.task || x.when || "" }, data = fenced(n.data);
  if (main && local) x.ready = [...(x.ready || []), { id: "e" + id.slice(1, 11), at: now, data, al }].slice(-READY_MAX);
  return { id, kind: "alert", alert: x.id, at: now, data, al, main, tell: tell ? { body: (words && n.say) || what || watchWords(x) } : null, w: Object.fromEntries(["id", "name", "chat", "kind", "url", "repo", "when", "task", "instructions", "on", "text", "from", "subject", "app", "number", "by", "branch"].filter((k) => x[k] !== undefined).map((k) => [k, x[k]])) };
}
/** The news gone on with: its notification, a line in the chat when it starts nothing, or its job. Asked again after a cut-off, nothing happens twice. */
export async function after(env, { uid, email, coder, fetchFn }, ev, now = Date.now()) {
  const bucket = env.CODER_BUCKET, { w, al } = ev, local = isLocalChat(w.chat), chat = chatOf(w);
  const title = async () => (local ? w.name : ((await getJson(bucket, "coder/" + uid + "/" + chat + "/meta.json", null)) || {}).name || "Mate"), tell = async (body) => tellAlert(env, uid, { chat, id: al.id, title: await title(), body }, { fetchFn, now });
  if (ev.tell) await tell(ev.tell.body);
  if (!ev.main) { if (!local) await noteInChat(bucket, uid, "“" + w.name + "”: " + (ev.tell ? ev.tell.body : al.what), ev.at, chat).catch(() => {}); }
  else if (!local) {
    const r = await startOnEvent(env, { uid, email, coder, w, data: ev.data, now: ev.at, ev });
    if (al.on && !al.told && !al.words && (r === "waiting" || r === "full")) await tell(al.what || watchWords(w));
  }
  if (alertsDb(env)) await dropNews(env, ev.id).catch(() => {});
}
/** One look's result, onto the alert as it is kept. → its news, or null. */
function seen(x, r, now) {
  x.checked = now;
  if (r.trouble) { x.fails = failsNow(x) + 1; x.trouble = r.trouble; return null; }
  delete x.trouble; delete x.fails; Object.assign(x, r.set || {});
  return r.news ? hit(x, r.news, now) : null;
}
/** One that can't be looked at any more until the person does something (a tool set to Ask, its app to connect, turn on, tick or sign in to again), or
 * whose app or page has failed FAILS_SAID looks in a row: said once in its Mate's chat, not only on the Schedule page. */
const FAILS_SAID = 3, STOPPED = /^Connect |^No account of |is turned off|isn’t ticked|was disconnected|needs more access/, NOT_LET = /not set to Always allow|has no tool named|Only a tool that just reads/;
/** Failed looks in a row, of the app's or page's own: one that waited for the person starts them anew. */
const failsNow = (w) => (STOPPED.test(w.trouble || "") || NOT_LET.test(w.trouble || "") ? 0 : Number(w.fails) || 0);
// (A sign-in that ended has a card of its own there instead, and one notification: signin-ended.mjs.)
const sayAsks = async (env, uid, w, r, now, fetchFn) => { if (/^Connect .* again in Plugins/.test(r.trouble || "") && !isLocalChat(w.chat) && (await alertEnded(env, uid, "mates", w, { fetchFn, now, chat: chatOf(w) }))) return; if (r.trouble && !isLocalChat(w.chat) && (r.asks || STOPPED.test(r.trouble) ? w.trouble !== r.trouble : failsNow(w) + 1 === FAILS_SAID)) await noteInChat(env.CODER_BUCKET, uid, "“" + w.name + "” can’t be looked at now. " + r.trouble, now, chatOf(w)).catch(() => {}); };
const pageIn = (w, r) => (!r.trouble && r.page && (r.news || w.when) ? r.page : null);

// ── EVERY MINUTE ──
/** One person's due looks. `mine(w)`: which of them (the cloud's, or one computer's). */
async function lookAll(env, { uid, email }, { coder, fetchFn, now, mine, ctx }) {
  const bucket = env.CODER_BUCKET, out = { looked: 0, found: 0 };
  if (alertsDb(env)) {
    // (In the database: taken there one by one, the way the clock does it.)
    const due = (await readWatches(env, uid, now)).filter((w) => going(w) && mine(w) && (w.until <= now || (w.kind !== "github" && w.next <= now))).slice(0, LOOKS_AT_ONCE);
    await some(await claimAlerts(env, due.map((w) => w.id), now), async (c) => { const r = await lookAtMine(env, c, { coder, fetchFn, now, ctx }); out.looked += r.looked; out.found += r.found; });
    return out;
  }
  // PAUSED, OR NEVER on the Permissions page: nothing is looked at. What changed meanwhile is seen at the next look.
  const off = await isOff(env, uid);
  const over = [];
  // (Taken before looking: two ticks can't both look at the same one.)
  const due = (await change(env, uid, email, (l) => {
    const got = [];
    for (const w of l.filter((x) => going(x) && mine(x))) {
      if (w.until <= now) { w.ended = "time"; w.endedAt = now; over.push({ ...w }); continue; }
      if (w.kind === "github" || w.next > now || got.length >= LOOKS_AT_ONCE) continue;
      w.next = now + w.minutes * MIN; if (!off) got.push({ ...w });
    }
    return got.length || over.length || off ? got : false;
  }, now)) || [];
  for (const w of over) if (!isLocalChat(w.chat)) await noteInChat(bucket, uid, "Stopped watching “" + w.name + "”: its time is over.", now, chatOf(w)).catch(() => {});
  await some(due, async (w) => {
    out.looked++;
    const r = await look(env, bucket, uid, w, { fetchFn, now, email, ctx }).catch(() => ({ trouble: "It could not be looked at." }));
    // (What is seen, and that it happened, is kept before its job starts, so a start cut off half-way can't start it twice.)
    let ev = null, still = false;
    await change(env, uid, email, (l) => { ev = null; const x = l.find((y) => y.id === w.id); still = !!x && going(x) && x.rev === w.rev; if (x && r.reads) x.reads = r.reads; if (!still) return !!(x && r.reads); ev = seen(x, r, now); }, now, { more: () => ({ pages: still && pageIn(w, r) ? { [w.id]: r.page } : {} }) });
    if (still) await sayAsks(env, uid, w, r, now, fetchFn);
    if (ev) { out.found++; await after(env, { uid, email, coder, fetchFn }, ev, now); }
  });
  return out;
}
/** All its background work paused, or "Watch for changes" on Never. */
export const isOff = async (env, uid) => (await permsHere(env.CODER_BUCKET, uid, await getJson(env.CODER_BUCKET, "coder/" + uid + "/gloopy/permissions.json", null)))[PERM] === "deny" || (await readSchedules(env.CODER_BUCKET, uid)).paused === true;
/** One taken for a look (alerts-db.mjs claimAlerts): looked at, and what was seen kept only while it is still that alert. `off`: known already. */
export async function lookAtMine(env, c, { coder, fetchFn = fetch, now, ctx, off }) {
  const { uid, email, item: w } = c, bucket = env.CODER_BUCKET, x = structuredClone(w), out = { looked: 0, found: 0 };
  if (!going(w)) return (await finishLook(env, c, x, whereMates, { now })), out;
  if (w.until <= now) { x.ended = "time"; x.endedAt = now; if ((await finishLook(env, c, x, whereMates, { now })) && !isLocalChat(w.chat)) await noteInChat(bucket, uid, "Stopped watching “" + w.name + "”: its time is over.", now, chatOf(w)).catch(() => {}); return out; }
  x.next = now + (w.minutes || 60) * MIN;
  if (off === undefined ? await isOff(env, uid) : off) { await finishLook(env, c, x, whereMates, { now }); return out; }
  out.looked = 1;
  const r = await look(env, bucket, uid, w, { fetchFn, now, email, ctx }).catch(() => ({ trouble: "It could not be looked at." })), ev = seen(x, r, now);
  if (await finishLook(env, c, x, whereMates, { page: pageIn(w, r), news: ev, now })) { await sayAsks(env, uid, w, r, now, fetchFn); if (ev) { out.found = 1; await after(env, { uid, email, coder, fetchFn }, ev, now); } }
  return out;
}
/** From the host's tick: every person with a look due (`only(rec)`: accounts the cloud is open to). */
export async function watchTick(env, { coder, fetchFn = fetch, only, coders = null, ctx }, now = Date.now()) {
  if (alertsDb(env)) return alertsClock(env, { coder, fetchFn, mates: only, coders, ctx }, now);
  const bucket = env.CODER_BUCKET, out = { looked: 0, found: 0 };
  await some(await keysUnder(bucket, WATCH_DUE), async ({ key }) => {
    const rec = await getJson(bucket, key, null);
    if (!rec || typeof rec.uid !== "string") { await bucket.delete(key).catch(() => {}); return; }
    if (!(Number(rec.next) <= now) || !only(rec)) return;
    // (A team's place its person left: nothing is looked at for it any more.)
    // (A blocked account's stays, for when it is opened again.)
    const shut = await placeShut(env, rec.uid);
    if (shut) { if (shut !== "blocked") await bucket.delete(key).catch(() => {}); return; }
    const r = await lookAll(env, rec, { coder, fetchFn, now, ctx, mine: (w) => !isLocalChat(w.chat) }).catch((e) => { console.log("mate watch failed: " + String((e && e.message) || e).slice(0, 200)); return null; });
    if (r) { out.looked += r.looked; out.found += r.found; }
  });
  if (new Date(now).getUTCMinutes() === 11) await dropOldMarks(bucket, now).catch(() => {});
  return out;
}

// ── GITHUB'S NEWS ──
/** What a signed delivery is about: [{ on, number, by, branch, key }], key: the same thing told twice has the same one. */
export function githubNews(event, p) {
  const a = String((p && p.action) || ""), pr = p && p.pull_request, by = String((p && p.sender && p.sender.login) || ""), out = [];
  const add = (on, number, branch, key) => out.push({ on, number: Number(number) || 0, by, branch: String(branch || ""), key: on + " " + key });
  if (event === "pull_request" && pr) {
    const say = (on, key) => add(on, pr.number, pr.head && pr.head.ref, pr.number + " " + key);
    if (a === "opened" || a === "reopened") say("pr_opened", a + " " + (pr.updated_at || ""));
    if (a === "synchronize") say("pr_updated", (pr.head && pr.head.sha) || pr.updated_at);
    if (a === "closed") say(pr.merged ? "pr_merged" : "pr_closed", pr.closed_at || pr.updated_at);
    if (a === "review_requested") say("review", "asked " + (pr.updated_at || ""));
  }
  if (event === "pull_request_review" && a === "submitted" && pr && p.review) add("review", pr.number, pr.head && pr.head.ref, "r" + p.review.id);
  if (event === "pull_request_review_comment" && a === "created" && pr && p.comment) add("comment", pr.number, pr.head && pr.head.ref, "rc" + p.comment.id);
  if (event === "issue_comment" && a === "created" && p.issue && p.comment) add("comment", p.issue.number, "", "c" + p.comment.id);
  if (event === "issues" && a === "opened" && p.issue) add("issue", p.issue.number, "", "i" + p.issue.number);
  const run = p && (p.check_run || p.check_suite || p.workflow_run);
  if (["check_run", "check_suite", "workflow_run"].includes(event) && a === "completed" && run) {
    const s = run.check_suite || {}, sha = run.head_sha, branch = run.head_branch || s.head_branch, n = ((run.pull_requests || [])[0] || {}).number;
    if (["failure", "timed_out"].includes(run.conclusion)) add("ci_failed", n, branch, sha);
    // (One check that passed is not all of them: the suite's own word.)
    if ((event === "check_suite" && run.conclusion === "success") || (event === "check_run" && s.status === "completed" && s.conclusion === "success")) add("ci_passed", n, branch, sha);
  }
  return out;
}
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
/** What Mate is given of it: a few plain facts and the words people wrote, cut short. */
function githubData(event, p) {
  const i = p.pull_request || p.issue || {}, run = p.check_run || p.check_suite || p.workflow_run, words = (p.comment && p.comment.body) || (p.review && p.review.body) || (p.issue && !p.comment && p.issue.body) || (["opened", "reopened"].includes(p.action) && i.body) || "";
  return ["repository: " + p.repository.full_name, "event: " + event + "." + String(p.action || ""), i.number ? "number: " + i.number : "", i.title ? "title: " + String(i.title).slice(0, 300) : "", p.review && p.review.state ? "review: " + p.review.state : "", run ? "check: " + String(run.name || (run.app && run.app.name) || "checks").slice(0, 200) + " " + run.conclusion + "\nbranch: " + String(run.head_branch || (run.check_suite && run.check_suite.head_branch) || "") : "", p.sender ? "by: " + p.sender.login : "", "link: " + String((p.comment && p.comment.html_url) || (p.review && p.review.html_url) || i.html_url || (run && run.html_url) || ""), words ? "\n" + String(words).slice(0, 4000) : ""].filter(Boolean).join("\n");
}
// ── NEVER BY ITSELF ── (What its own job wrote there through a connected app came back as news and started it again, and again. Coder's alerts leave
// their own out too: coder-alerts.mjs. 2027-01-01.)
const OWN_MS = 60 * MIN, ownKey = async (id, text) => "own " + id + " " + [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text).replace(/\s+/g, " ").trim())))].slice(0, 10).map((b) => b.toString(16).padStart(2, "0")).join("");
/** Before an app is called in an alert's job: a mark for each text it is given. */
export async function markOwn(env, meta, args, now = Date.now()) {
  const id = meta && meta.run && meta.run.al ? String(meta.run.id || "") : "", said = Object.entries(args && typeof args === "object" ? args : {}).filter(([k, v]) => /body|title|text|comment|message|content|summary/i.test(k) && typeof v === "string" && v.trim()).slice(0, 10);
  if (WATCH_ID.test(id) && said.length && alertsDb(env)) await stampMarks(env, await Promise.all(said.map(([, v]) => ownKey(id, v))), now).catch(() => {});
}
async function itsOwn(env, id, event, p, now) {
  const said = p.comment ? p.comment.body : p.review ? p.review.body : event === "issues" ? p.issue && p.issue.title : event === "pull_request" && p.action === "opened" ? p.pull_request && p.pull_request.title : "";
  if (!String(said || "").trim() || !alertsDb(env)) return false;
  const k = await ownKey(id, said); return now - ((await marksAt(env, [k])).get(k) ?? -Infinity) < OWN_MS;
}
/** A delivery GitHub signed (src/coder-mentions.mjs checked it): each watch of that repository it fits starts its job, once. */
export async function githubForMate(env, { coder, fetchFn = fetch, allowed, delivery = "" }, event, p, now = Date.now()) {
  const bucket = env.CODER_BUCKET, repo = String((p && p.repository && p.repository.full_name) || ""), news = bucket && repo ? githubNews(event, p) : [], out = [];
  if (!news.length || isOwnText((p.comment && p.comment.body) || (p.review && p.review.body) || "")) return out;
  // (Whoever watches it: from the database; and from the old list, for accounts not taken in yet.)
  const db = !!alertsDb(env), found = db ? await alertsForRepo(env, "mates", repo) : { list: [], moved: false }, idx = db && found.moved ? null : await getJson(bucket, ghKey(repo), null), keep = [], who = new Map(found.list.map((a) => [a.uid, a.email]));
  for (const x of (Array.isArray(idx) ? idx : []).slice(0, 200)) if (!who.has(x.uid)) who.set(x.uid, x.email);
  for (const [uid, email] of who) {
    const rec = { uid, email };
    const shut = await placeShut(env, uid);
    if (shut) { if (shut === "blocked") keep.push(rec); continue; }
    const l = (await readWatches(env, uid, now)).filter((w) => w.kind === "github" && live(w) && same(w.repo, repo));
    if (l.length) keep.push(rec); else continue;
    if ((await permsHere(bucket, uid, await getJson(bucket, "coder/" + uid + "/gloopy/permissions.json", null)))[PERM] === "deny") continue;
    const paused = (await readSchedules(bucket, uid)).paused === true;
    let sees = null;
    for (const w of l) {
      const n = news.find((x) => w.on.includes(x.on) && (!w.number || w.number === x.number) && (!w.by || same(w.by, x.by)) && (!w.branch || same(w.branch, x.branch)) && (!w.text || githubData(event, p).toLowerCase().includes(w.text.toLowerCase())));
      // (All background work paused: one that starts once keeps waiting, and is not used up on news nobody gets.)
      if (!n || w.paused || (paused && !w.again) || w.until <= now || !(isLocalChat(w.chat) || allowed(email))) continue;
      // (Whoever may no longer see the repository hears nothing of it.)
      if (sees === null) sees = await seesRepo(env, bucket, uid, repo, fetchFn);
      if (!sees || (await itsOwn(env, w.id, event, p, now))) continue;
      if (paused) { await changeSchedules(bucket, uid, email, (d) => logRun(d, { id: w.id, name: w.name, event: { hook: w.id } }, "skipped", "Mate was paused", now)); out.push("paused"); continue; }
      let ev = null;
      // (The same thing told twice, or the same delivery sent again: once. One that starts once: whichever news came first has ended it.)
      const did = await change(env, uid, email, (d) => { ev = null; const x = d.find((y) => y.id === w.id); if (!x || !going(x)) return false; ev = hit(x, { data: githubData(event, p), what: githubSaid(n, p) }, now); return true; }, now, { marks: [w.id + " " + n.key, ...(delivery ? [w.id + " " + delivery] : [])], more: () => ({ news: ev ? [ev] : [] }) });
      if (did !== true || !ev) continue;
      await after(env, { uid, email, coder, fetchFn }, ev, now); out.push(isLocalChat(w.chat) ? "ready" : "told");
    }
  }
  if (!db && Array.isArray(idx) && idx.length <= 200 && keep.length !== idx.length) { if (keep.length) await putJson(bucket, ghKey(repo), keep); else await bucket.delete(ghKey(repo)).catch(() => {}); }
  return out;
}
/** What a delivery said, in a few words, for the notification and the Recents. */
function githubSaid(n, p) {
  const at = p.repository.full_name + (n.number ? " #" + n.number : "");
  return ({ pr_opened: "Pull request opened", pr_updated: "Pull request updated", pr_merged: "Pull request merged", pr_closed: "Pull request closed", review: p.action === "review_requested" ? "Review asked for" : "New review", comment: "New comment", issue: "Issue opened", ci_failed: "Checks failed", ci_passed: "Checks passed" }[n.on] || "News") + " in " + at;
}

// ── SET, CHANGED, STOPPED ──
/** A watch as the page and Mate are shown it. */
/**
 * WHY A CONNECTOR'S ONE CAN'T BE LOOKED AT NOW, as the connector is at this moment (`cs`), or "": a permission given or a sign-in made shows at
 * once, as in Coder's alerts, not at the next look, which may be a day off. 2026-12-29. What only a look can tell (`trouble`) stays till then.
 */
function troubleNow(w, cs, hub = "") {
  if (w.kind === "github" && !w.ended && hub) return hub;
  if (!cs || ["page", "github"].includes(w.kind) || w.ended) return w.trouble || "";
  const c = appNow(w, cs), state = STOPPED.test(w.trouble || "") || NOT_LET.test(w.trouble || "");
  const why = !c ? (w.when || w.connector ? "Connect " + (w.app || w.connector) + " in Plugins first." : appFor(w, cs).error || "") : c.noneOn ? "No account of " + c.name + " is ticked in Plugins." : c.disabled ? offWords(c) : c.status === "auth" ? "Connect " + c.name + " again in Plugins."
    : w.when ? (listTools(w, c, mayLook).length ? "" : "Mate can’t look at " + c.name + " by itself. Its lists are not set to Always allow on the Permissions page.") : appFor(w, cs).error || "";
  // (One of its accounts, or the wider permission a tool wants: as they are now too.)
  const one = c && w.account ? (c.every || []).find((a) => a.id === w.account) : null, still = c && (c.needScope || (one ? one.status === "auth" || !one.on : (c.every || []).some((a) => a.on && a.status === "auth")) || (w.account && c.every && !one));
  return why || (state && !still ? "" : w.trouble || "");
}
/** Why GitHub's news reaches no alert now, or "": signed out or turned off since, one on a repository said nothing at all, and heard nothing. 2027-01-01. */
const hubWhy = async (bucket, uid) => { if (await githubOffNow(bucket, uid)) return "GitHub is turned off in Plugins."; const g = await getJson(bucket, "coder/" + uid + "/github.json", null); return g && g.login ? "" : "Connect GitHub in Plugins first."; };
/** (`cs`: the Mates' connectors as they are now, where they are at hand; `hub`: hubWhy.) */
export const shownWatch = (w0, cs = null, hub = "") => { const w = { ...w0, trouble: troubleNow(w0, cs, hub) || undefined }; return ({ ...Object.fromEntries(["id", "name", "task", "kind", "url", "text", "from", "subject", "repo", "number", "by", "branch", "connector", "tool", "minutes", "on", "again", "until", "ended", "trouble", "when", "title", "app", "notify"].filter((k) => w[k] !== undefined).map((k) => [k, w[k]])), chat: chatOf(w), words: watchWords(w), every: everyWords(w.minutes), checked: Number(w.checked) || 0, found: Number(w.found) || 0, times: Number(w.times) || 0, ...(w.paused ? { paused: true } : {}), ...(w.rest ? { rest: w.rest } : {}), instructions: w.instructions || saidOf(w), notifyOn: w.notifyOn !== false, notify: w.notify || "" }); };
/** One from before "What to do", as those words: when it starts, and what to do then. */
const saidOf = (w) => [watchWords(w).replace(/[.\s]*$/, "."), w.task || ""].filter(Boolean).join(" ");
/** And for the page: the times it alerted, newest last. */
const onPage = (w, cs, hub) => ({ ...shownWatch(w, cs, hub), at: Number(w.at) || 0, alerts: (Array.isArray(w.alerts) ? w.alerts : []).map(({ at, what, told }) => ({ at, ...(what ? { what } : {}), ...(told ? { told: true } : {}) })) });
/** The Mates' connectors for the page's form. One that works but has no list on Allow is there too, with why it can't be picked (as Coder's alerts show theirs). */
const listsOf = (cs, uid) => cs.filter((c) => !c.disabled && (c.status || "ok") === "ok").map((c) => ({ id: c.id, name: c.name, ...badgeOf(uid, c), ...(canWatch(c) ? {} : canWatch(c, (k, t) => !!t.readOnly && !asksAlways(k, t)) ? { why: "Set one of its reading tools to Always allow in Permissions first." } : { none: true }) })).filter((c) => !c.none);
/** Which of the older kinds are ready to use, for the page's form: { mail: { ok, name } | { ok: false, why } … }. */
async function appsReady(bucket, uid, cs, hub) {
  const out = {};
  for (const k of ["mail", "calendar", "linear", "sentry", "pagerduty"]) { const f = appFor({ kind: k, on: ["new"] }, cs); out[k] = f.error ? { ok: false, why: f.error } : { ok: true, name: f.c.name }; }
  const g = await getJson(bucket, "coder/" + uid + "/github.json", null); out.github = hub ? { ok: false, why: hub } : { ok: true, name: String(g.login) };
  return out;
}
/** Why one more doesn't fit, or "". */
function roomFor(l, w) {
  const others = l.filter((x) => live(x) && x.id !== w.id);
  if (others.filter((x) => chatOf(x) === chatOf(w)).length >= WATCHES_PER_MATE) return "One Mate watches at most " + WATCHES_PER_MATE + " things. Stop one first.";
  return w.kind === "page" && others.filter((x) => x.kind === "page").length >= PAGES_MAX ? "At most " + PAGES_MAX + " pages are watched. Stop one first." : "";
}
/** What to do and when, in the person's own words, at most. */
export const INSTRUCTIONS_MAX = 4000;
/**
 * Asked by Mate's tool (its job's pass, or the desktop app) and by the Schedule page: { action: add | edit | pause | resume | remove |
 * list, … }, for the Mate of `chat`. `page`: the owner asks, for any of their Mates. Answers { ok, watch } or { error }.
 */
export async function watchAsk(env, bucket, { uid, email, chat, page = false }, body, { fetchFn = fetch, now = Date.now(), coder = async () => null, ctx } = {}) {
  const b = body && typeof body === "object" ? { ...body } : {}, no = (error) => ({ ok: false, error });
  if (!page) for (const k of ["task", "when"]) if (typeof b[k] === "string") b[k] = inTheirWords(b[k]);
  const all = await readWatches(env, uid, now), about = (w) => page || chatOf(w) === chat;
  if (!b.action || b.action === "list") { const cs = await connectorsNow(bucket, uid, "mates").catch(() => null), hub = await hubWhy(bucket, uid); return { ok: true, watches: all.filter(about).map((w) => (page ? onPage : shownWatch)(w, cs, hub)), ...(page ? { apps: await appsReady(bucket, uid, cs || [], hub), connectors: listsOf(cs || [], uid), devices: await devicesOf(env, uid) } : {}) }; }
  const was = b.action === "add" ? null : all.find((w) => w.id === String(b.id || "") && about(w));
  if (b.action !== "add" && !was) return no("Nothing here has that id.");
  if (b.action === "remove") {
    await change(env, uid, email, (l) => { const i = l.findIndex((w) => w.id === was.id); if (i < 0) return false; l.splice(i, 1); }, now);
    if (!alertsDb(env)) await bucket.delete(pageKey(uid, was.id)).catch(() => {}); return { ok: true, watch: shownWatch(was) };
  }
  if (b.action === "pause" && was.ended) return no("“" + was.name + "” has ended already. resume starts it again, remove takes it off the list.");
  if (b.action === "resume" && going(was)) return { ok: true, watch: shownWatch(was) };
  if (b.action === "pause") { await change(env, uid, email, (l) => { const w = l.find((x) => x.id === was.id); if (!w || w.ended) return false; w.paused = true; }, now); return { ok: true, watch: shownWatch({ ...was, paused: true }) }; }
  if ((await permsHere(bucket, uid, await getJson(bucket, "coder/" + uid + "/gloopy/permissions.json", null)))[PERM] === "deny") return no("“Watch for changes” is set to Never on the Permissions page.");
  if (!["add", "edit", "resume"].includes(b.action)) return no("action is add, list, edit, pause, resume or remove");
  let w;
  // WHAT TO DO, IN THEIR WORDS (2026-12-27): read once into what to wait for and what to do then. Not read again when they are the same.
  if (b.instructions !== undefined && b.instructions !== null && b.action !== "resume") {
    const words = taskText(b.instructions), n = words.length;
    if (!words) return no("Say what to do, and when.");
    if (n > INSTRUCTIONS_MAX) return no("“What to do” is " + n.toLocaleString("en-US") + " characters, over the " + INSTRUCTIONS_MAX.toLocaleString("en-US") + " it can have.");
    if (was && words === (was.instructions || saidOf(was))) delete b.instructions;
    // (One of the kinds that need no reading keeps what starts it: only what to do then changes.)
    else if (was && !was.when && !["page", "app"].includes(was.kind)) { b.task = words; delete b.instructions; }
    else {
      // (Everything else is checked first: nothing is read for one that can't be kept.)
      let probe; try { probe = checkWatch({ ...(was || {}), ...b, days: undefined, until: undefined, instructions: undefined, when: "x", task: "x" }, { now, okHost, was: was && was.when ? was : null }); } catch (e) { return no(String((e && e.message) || e)); }
      if (!was && roomFor(all, { ...probe, id: "", chat })) return no(roomFor(all, { ...probe, id: "", chat }));
      const s = await splitWords(env, uid, { side: "mates", email, fetchFn, ctx, now }, { words, where: probe.kind === "page" ? "the web page " + probe.url : "their connected app " + probe.connector });
      if (s.error) return no(s.error); if (s.question) return { ...no(s.question), question: true };
      Object.assign(b, { instructions: words, when: s.when, task: s.does ? words.slice(0, 2000) : "", ...(b.again === undefined && s.once ? { again: false } : {}) });
    }
  }
  try { w = b.action === "resume" ? { ...was, until: was.until > now ? was.until : now + 30 * DAY } : checkWatch(b, { now, okHost, was }); } catch (e) { return no(String((e && e.message) || e)); }
  if (was) w = { ...w, id: was.id, chat: page && b.chat ? b.chat : was.chat, at: was.at, times: was.times, found: was.found, ...Object.fromEntries(["alerts", "reads", "metNotify"].filter((k) => was[k]).map((k) => [k, was[k]])) };
  else w = { ...w, id: "w" + crypto.randomUUID().replace(/-/g, "").slice(0, 10), chat, at: now };
  // ONLY ITS WORDS, ITS TASK OR HOW OFTEN CHANGED (2026-12-26): it goes on from its last look. Looked at afresh, what came since would count as seen.
  const ABOUT = ["url", "text", "on", "from", "subject", "repo", "number", "by", "branch", "connector", "tool", "args", "when"], goesOn = b.action === "edit" && going(was) && ABOUT.every((k) => JSON.stringify(w[k]) === JSON.stringify(was[k]));
  const off = b.action === "edit" && was.paused === true && !was.ended; // (Changed while it is off: it stays off.)
  for (const k of ["paused", "ended", "endedAt", "trouble", "fails", "ready"]) delete w[k];
  // (In the person's own words, and only started again: it goes on from what was last read, so what is still so isn't told twice.)
  const again = !!w.when && b.action === "resume" && !was.untold; let news = null; const pages = {}; delete w.untold;
  // (Going on after a pause: what is there now counts as seen, as when it was made.)
  w.at = now; w.rev = now; w.next = now + (w.minutes || 0) * MIN; if (off) w.paused = true;
  const full = (l) => roomFor(l, w);
  if (full(all)) return no(full(all));
  // WHICH ACCOUNT, OF AN APP WITH SEVERAL (2026-12-27): said by its id with `args`, or by name in its words, and kept with it; else every ticked one.
  // (Changed in what it looks for: still the app it was set up with, while that one is connected.)
  if (was && b.action === "edit" && w.kind === was.kind && !w.connector && !w.tool && firstApp(was, await connectorsNow(bucket, uid, "mates"))) { w.app = was.app; if (was.appId) w.appId = was.appId; }
  if (goesOn || b.action === "resume") { for (const k of ["account", "accountName", "looked"]) if (was[k]) w[k] = was[k]; }
  else if (byApp(w.kind)) {
    const c = appNow(w, await connectorsNow(bucket, uid, "mates"));
    if (c) {
      const same = was && was.connector === w.connector ? was : null, said = w.args && (w.args.account || w.args.connector_account);
      const a = accountForTask(c, [b.instructions, w.when, w.task].filter(Boolean).join("\n"), said || (same && b.instructions === undefined && b.when === undefined ? same.account : "") || "", same && { account: same.account, name: same.accountName });
      if (a.question) return { ...no(a.question), question: true };
      delete w.account; delete w.accountName; if (a.account) { w.account = a.account; w.accountName = a.name; if (!w.connector) w.connector = c.id; }
    }
  }
  if (goesOn) { /* nothing to look at: below, onto how it is now */ }
  else if (w.kind === "github") {
    if (!(await seesRepo(env, bucket, uid, w.repo, fetchFn))) return no("Coder can't see " + w.repo + " with your GitHub. Connect GitHub in Plugins, and give Coder's app that repository.");
    if (!alertsDb(env)) await updateJson(bucket, ghKey(w.repo), (d) => [...(Array.isArray(d) ? d : []).filter((x) => x.uid !== uid), { uid, email: String(email || "") }].slice(-200));
  } else {
    // THE FIRST LOOK, NOW: it shows that it works, and what is there counts as seen.
    const r = await look(env, bucket, uid, w, { fetchFn, now, first: !again, email, ctx }).catch(() => ({ trouble: "It could not be looked at." }));
    if (r.reads) w.reads = r.reads;
    // (Read already today, though it can't be used: that counts, so a change that fails again and again can't read without end.)
    if (r.trouble) { if (was && r.reads) await change(env, uid, email, (l) => { const x = l.find((y) => y.id === was.id); if (!x) return false; x.reads = r.reads; }, now); return no(r.trouble === NOT_READ ? NOT_SET_UP : r.trouble); }
    if (w.when && was && !again && !r.page && r.set.rest) pages[w.id] = null;
    news = r.news;
    // (So already, but it is off: told when it is turned on, if it is so then.)
    if (news && w.when && w.paused) w.untold = true;
    if (w.kind === "page" && w.on[0] === "appears" && r.has) return no("The page says “" + w.text + "” already.");
    if (w.kind === "page" && w.on[0] === "gone" && !r.has) return no("The page doesn't say “" + w.text + "” now.");
    Object.assign(w, r.set || {}, { checked: now }); if (r.page) pages[w.id] = r.page;
  }
  // (In the person's own words, and so already: they are told at once.)
  const told = () => !!news && !!w.when && !w.paused;
  // (Turned off, or on, while the new words were being read: that stays. 2026-12-31.)
  const offNow = (x, o) => { if (b.action !== "edit" || (o.paused === true) === (was.paused === true)) return; if (o.paused) x.paused = true; else delete x.paused; if (news && x.when && x.paused) x.untold = true; else delete x.untold; };
  // (The limits once more in the write itself: two set at the same moment can't both be the last one.)
  let bad = "", ev = null;
  await change(env, uid, email, (l) => { ev = null; const i = l.findIndex((x) => x.id === w.id); bad = full(l) || (was && i < 0 ? "Nothing here has that id." : ""); if (bad) return false; if (goesOn) { const { name, task, minutes, again, until, chat, notify, notifyOn, instructions } = w; l[i] = { ...l[i], name, task, again, until, chat, notify, notifyOn, instructions, ...(minutes ? { minutes, next: Math.min(l[i].next, now + minutes * MIN) } : {}) }; if (notify !== was.notify) l[i].metNotify = false; w = l[i]; } else { w = structuredClone(w); if (i >= 0) { offNow(w, l[i]); l[i] = w; } else l.push(w); if (told()) ev = hit(w, news, now); } }, now, { more: () => ({ pages, news: ev ? [ev] : [] }) });
  if (bad) return no(bad);
  if (ev) await after(env, { uid, email, coder, fetchFn }, ev, now);
  return { ok: true, watch: shownWatch(w), ...(ev ? { alerted: true } : {}) };
}
/** A Mate deleted: what it watched goes with it. */
export async function dropWatches(env, uid, email, chat) {
  let gone = [];
  if (!(await readWatches(env, uid)).some((w) => chatOf(w) === chat)) return;
  await change(env, uid, email, (l) => { gone = l.filter((w) => chatOf(w) === chat); for (const w of gone) l.splice(l.indexOf(w), 1); return gone.length ? true : false; });
  if (!alertsDb(env)) for (const w of gone) await env.CODER_BUCKET.delete(pageKey(uid, w.id)).catch(() => {});
}
/** The same for a Mate on the person's computer, whose job this server hears nothing more of: what it may still tell itself. */
const localText = (w, al) => jobOf(w) + (!al ? "" : !al.on ? "\n\n(The owner wants no notification about this: don't use notify.)" : al.told ? "\n\n(The app sent the owner's notification about this already. Don't use notify for it.)" : "\n\n(The owner wants a notification only for this: “" + al.words + "”. Use notify once if that is what happened, and not otherwise.)");
/**
 * FOR THE MATES ON ONE COMPUTER, while its app is open (the page asks each minute): `chats`: the ones it has. Their due looks are done,
 * and what is new is handed out once: { events: [{ id, watch, chat, name, text }] }. `took`: the ones whose job began.
 */
export async function watchHere(env, bucket, { uid, email }, { chats = [], took = [] }, { fetchFn = fetch, now = Date.now(), ctx } = {}) {
  const ids = new Set((Array.isArray(chats) ? chats : []).filter(isLocalChat).slice(0, 100)), done = new Set((Array.isArray(took) ? took : []).map(String).slice(0, 100)), mine = (w) => ids.has(w.chat), events = [];
  if (!ids.size) return { ok: true, events, any: false };
  if (done.size) await change(env, uid, email, (l) => { let n = 0; for (const w of l.filter(mine)) if (w.ready) { const k = w.ready.filter((e) => !done.has(e.id)); n += w.ready.length - k.length; if (k.length) w.ready = k; else delete w.ready; } return n ? n : false; }, now);
  if ((await readWatches(env, uid, now)).some((w) => mine(w) && going(w) && (w.until <= now || (w.kind !== "github" && w.next <= now)))) await lookAll(env, { uid, email }, { fetchFn, now, mine, ctx });
  if ((await readWatches(env, uid, now)).some((w) => mine(w) && (w.ready || []).some((e) => !(e.out > now - LEASE_MS)))) await change(env, uid, email, (l) => { events.length = 0; for (const w of l.filter(mine)) for (const e of w.ready || []) if (!(e.out > now - LEASE_MS)) { e.out = now; events.push({ id: e.id, watch: w.id, chat: w.chat, name: w.name, text: eventText(w.name, localText(w, e.al), e.data, e.at, now - e.at > 5 * MIN, howOf(w.id)) }); } }, now);
  return { ok: true, events, any: (await readWatches(env, uid, now)).some((w) => mine(w) && (live(w) || w.ready)) };
}
