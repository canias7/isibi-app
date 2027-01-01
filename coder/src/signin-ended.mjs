// "SIGN IN TO NOTION AGAIN" (2026-12-29): a connector's sign-in has ended, and a schedule or an alert needs it. The person hears of it before
// the run, not from a run that could not do its work: about half an hour before it (an alert: at its next look), one notification and a card
// in the chat it belongs to. No AI call anywhere here.
//
// WHAT A SCHEDULE NEEDS. A message about an app it doesn't use is worse than none, so only what is known counts:
//   - an alert, the connector it looks at;
//   - a task of Coder's with its own list of connectors, those;
//   - anything else, the connectors its own runs really used in the last USED_MS (noteUse, kept with the words the schedule had then: a
//     schedule whose words change starts over), and while it has none of those, one its name or its words name (`named`).
//   A prompt that repeats inside one Coder chat, and a task whose runs go into one chat, have no runs of their own to tell apart: by the words.
//
// WHETHER THE SIGN-IN REALLY ENDED. The connector says so already (`status: "auth"`), or its sign-in runs out before the run and the service
// refuses to renew it (coder-mcp.mjs signInHolds). A service that is down for a moment has refused nothing. A renewal is tried at most once in
// TRY_MS for each sign-in. A connector that is off (by the person or the team), removed, or was never signed in, says nothing.
//
// ONE MESSAGE FOR ONE ENDED SIGN-IN, whichever schedules need it: the one that runs first is named. Kept in one record for each account
// (coder/<uid>/signin-ended.json), changed only by conditional writes, so two ticks at once send one. "Not now" is for the rest of that day, by
// the person's own clock. The card is worked out again each time a page asks (endedCard): signed in anywhere, it is gone everywhere.
import { getJson, updateJson } from "./coder-store.mjs";
import { connectorsNow, catalogEntryOf, signInHolds, accountsOf, accountForCall, sideOfChat } from "./coder-mcp.mjs";
import { CATALOG } from "./coder-catalog.mjs";
import { OWN } from "./own-connectors.mjs";
import { DUE_PREFIX, readSchedules, chatOf } from "./gloopy-schedules.mjs";
import { CRON_DUE, TRIGGER_DUE, readCrons, readTriggers } from "./coder-schedules.mjs";
import { readWatches } from "./gloopy-watches.mjs";
import { readAlerts } from "./alerts-db.mjs";
import { itsApp } from "./mate-judge.mjs";
import { notifyOwner, keepNews } from "./coder-push.mjs";
import { placeShut } from "./team-place.mjs";
import { appTitle } from "../container/connector-input.mjs";
import { okZone, localParts, zoned } from "../container/gloopy-schedule.mjs";
import { GLOOPY_ID } from "../container/gloopy-chats.mjs";

const MIN = 60_000, DAY = 86_400_000;
/** How long before a run it is said, how often the clock looks, how long a use counts, and how often one renewal may be tried. */
export const AHEAD_MS = 30 * MIN, EVERY_MIN = 5, USED_MS = 45 * DAY, TRY_MS = 25 * MIN;
/** A run that was once is gone from the list when it starts: its card stays this long, for whoever comes a little late. */
const ONCE_STAYS_MS = 12 * 60 * MIN;
const USES_MAX = 200, TOGETHER = 10, START_FOR_MS = 25_000;
export const endedKey = (uid) => ["coder", uid, "signin-ended.json"].join("/");
const change = (bucket, uid, fn) => updateJson(bucket, endedKey(uid), (r) => { const d = r && typeof r === "object" ? r : {}; for (const k of ["uses", "tried", "asks"]) if (!d[k] || typeof d[k] !== "object") d[k] = {}; return fn(d) === false ? undefined : d; }, { tries: 10 });

// ── THE WORDS ──
const cut = (s, n) => { const t = String(s || "").replace(/\s+/g, " ").trim(), c = [...t]; if (c.length <= n) return t; const l = c.slice(0, n - 1).join(""), at = l.lastIndexOf(" "); return (at > n / 2 ? l.slice(0, at) : l).replace(/[\s,.;:–-]+$/, "") + "…"; };
const clock = (ms, tz) => new Intl.DateTimeFormat("en-US", { timeZone: okZone(tz) ? tz : "UTC", hour: "numeric", minute: "2-digit" }).format(new Date(ms)).replace(/\s+/g, " ");
/** Names that begin with something to do read badly after "Your": they are said in quotes. */
const DOING = /^(?:ask|book|build|check|clean|compare|create|do|draft|email|find|fix|get|give|go|keep|list|look|make|message|post|prepare|read|remind|reply|review|run|say|search|see|send|show|start|summari[sz]e|sync|tell|update|watch|write)$/i;
/** "8:00 AM summary": a schedule in the line, by its time and its name. (The app's own name at the front is not said twice.) */
export function whatWords(name, app, at, tz) {
  const time = clock(at, tz); let n = String(name || "").replace(/[“”"]/g, "").replace(/\s+/g, " ").replace(/[\s.!?…]+$/, "").trim();
  if (!n) return "Your " + time + " task needs it.";
  if (app && n.toLowerCase().startsWith(app.toLowerCase() + " ") && n.length > app.length + 2) n = n.slice(app.length + 1).trim();
  const w = n.split(" "), said = /\d\s*(?:[ap]\.?m\b|:\d\d)/i.test(n);
  if (w.length > 5 || DOING.test(w[0]) || /[,:;/()]/.test(n.replace(/\d:\d\d/g, ""))) return "Your " + time + " schedule “" + cut(n, 48) + "” needs it.";
  // (A plain word loses its capital inside the line; a name, a day or an abbreviation keeps it.)
  if (/^[A-Z][a-z]+$/.test(w[0]) && !w.slice(1).some((x) => /^[A-Z]/.test(x)) && !/^(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)days?$/.test(w[0]) && !CATALOG.some((k) => k.name.split(" ")[0] === w[0])) n = n[0].toLowerCase() + n.slice(1);
  return "Your " + (said ? "" : time + " ") + cut(n, 48) + (/[^siu]s$/i.test(n) && !/\bnews$/i.test(n) ? " need it." : " needs it.");
}
const outWords = (app, account) => app + " signed you out" + (account ? " of " + cut(account, 60).replace(/\.$/, "") : "") + ". ";

// ── WHICH CONNECTORS THE WORDS NAME ──
/** Apps whose name is an everyday word: it counts written as the name is, and not as the first word of a sentence ("Make a list"). */
const EVERYDAY = new Set(["bubble", "circleback", "clay", "close", "craft", "devin", "expo", "folk", "glide", "guru", "hex", "jam", "linear", "make", "mem", "mercury", "neon", "outreach", "plaid", "port", "ramp", "replicate", "resend", "retool", "shortcut", "socket", "steel", "stripe", "synapse", "tally", "wave", "wise"]);
const rx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Whether `text` names the connector. Its name as a whole; one that its person gave, or that is an everyday word, is taken more strictly. */
export function named(c, text) {
  // (Outlook isn't named by "Outlook Calendar", which is another one under the same name. 2027-01-01.)
  const known = catalogEntryOf(c.url), t = (known && known.suite ? OWN.filter((k) => k.suite === known.suite && k.name.length > known.name.length && k.name.includes(known.name)) : []).reduce((s, k) => s.replace(new RegExp(rx(k.name), "gi"), "…"), String(text || ""));
  const parts = (n) => String(n || "").replace(/\s*\([^)]*\)/g, "").split(/ and /).map((x) => x.trim()).filter((x) => [...x].length >= 3), its = [...parts(known && known.name), ...((known && known.also) || [])]; // (`also`: own-connectors.mjs)
  return [...new Set([...its, ...parts(c.name)])].some((n) => {
    const strict = !/\s/.test(n) && (!its.includes(n) || EVERYDAY.has(n.toLowerCase())), re = new RegExp("(^|[^\\p{L}\\p{N}_])" + rx(n) + "(?![\\p{L}\\p{N}_])", strict ? "gu" : "giu");
    if (!strict) return re.test(t);
    for (const m of t.matchAll(re)) { const before = t.slice(0, m.index + m[1].length).trimEnd(); if (before && !/[.!?:;\n“"‘(]$/.test(before)) return true; }
    return false;
  });
}

// ── WHAT ITS RUNS USED ──
/** A schedule's words, as a short mark: what was used counts for those words alone. */
export const wordsMark = (s) => { let h = 5381; for (const ch of String(s || "")) h = (Math.imul(h, 33) ^ ch.codePointAt(0)) >>> 0; return h.toString(36); };
const noted = new Map(); // (so a run that calls one connector fifty times reads and writes once)
/**
 * A JOB'S CALL TO A CONNECTOR WENT WELL (worker.js, for coder-mcp.mjs mcpCallFor; and a Mate's card): when the job is a schedule's own run, the schedule is
 * known to use that connector, and which account of it. Never thrown, and never in the way of the call.
 */
export async function noteUse(env, bucket, uid, chat, meta, which, args, one, now = Date.now()) {
  try {
    const side = sideOfChat(meta), run = side === "mates" ? meta.run && !meta.run.al && /^s[a-z0-9]{4,20}$/.test(String(meta.run.id || "")) ? meta.run.id : "" : meta && meta.where !== "local" && Number(meta.turn) <= 1 ? "chat " + chat : "";
    if (!run) return false;
    const seen = [uid, run, which.id, one, Math.floor(now / (60 * MIN))].join("\n");
    if (noted.has(seen)) return false;
    if (noted.size > 500) noted.clear();
    noted.set(seen, 1);
    let kind = "schedule", it;
    if (side === "mates") it = (await readSchedules(bucket, uid)).items.find((x) => x.id === run && !x.event);
    else { kind = "task"; it = (await readTriggers(bucket, uid)).items.find((x) => !x.chat && x.runs.some((r) => r.chat === chat)); }
    if (!it) return false;
    const c = (await connectorsNow(bucket, uid, side)).find((x) => x.id === which.id); if (!c || c.auth !== "oauth") return false;
    const whose = accountForCall(c, (c.tools || []).find((t) => t.name === which.tool) || {}, args && typeof args === "object" && !Array.isArray(args) ? args : {}, { one }); if (whose.error) return false;
    const key = kind + ":" + it.id, w = wordsMark(it.task || it.prompt), what = c.id + " " + (whose.c.aid || c.id);
    return (await change(bucket, uid, (d) => {
      const u = d.uses[key] && d.uses[key].w === w ? d.uses[key] : { w, on: {} };
      if (now - (Number(u.on[what]) || 0) < DAY / 2) return false;
      u.on[what] = now; d.uses[key] = u;
      for (const [k, x] of Object.entries(d.uses)) { for (const [n, at] of Object.entries(x.on || {})) if (now - at > USED_MS) delete x.on[n]; if (!Object.keys(x.on || {}).length) delete d.uses[k]; }
      const l = Object.entries(d.uses); if (l.length > USES_MAX) { const last = (x) => Math.max(...Object.values(x[1].on)); d.uses = Object.fromEntries(l.sort((a, b) => last(b) - last(a)).slice(0, USES_MAX)); }
      return true;
    })).wrote;
  } catch (e) { console.log("sign-in ended: use not noted: " + String((e && e.message) || e).slice(0, 120)); return false; }
}

/** What one schedule needs: [{ c, aid }], `aid` "" for whichever of its accounts are ticked. `x`: { key, words, name, only?, off? }. */
export function needsOf(x, cs, uses, now) {
  const on = (cs || []).filter((c) => !c.disabled && !(x.off || []).includes(c.id));
  if (Array.isArray(x.only)) { const want = new Set(x.only.map((n) => String(n).toLowerCase())); return on.filter((c) => want.has(String(c.name).toLowerCase()) || want.has(String(c.id).toLowerCase())).map((c) => ({ c, aid: "" })); }
  const u = uses && uses[x.key], used = u && u.w === wordsMark(x.words) ? Object.entries(u.on || {}).filter(([, at]) => now - at < USED_MS).map(([k]) => k.split(" ")) : [];
  if (used.length) return used.map(([id, aid]) => ({ c: on.find((c) => c.id === id), aid })).filter((n) => n.c);
  return on.filter((c) => named(c, (x.name || "") + "\n" + (x.words || ""))).map((c) => ({ c, aid: "" }));
}
/** The account of a need whose sign-in has ended, else null. With several ticked and none said: only when every one has, as one that works does the job. */
export function endedOf(c, aid = "", { every = false } = {}) {
  if (!c || c.disabled || c.auth === "none") return null;
  const l = accountsOf(c).filter((a) => !aid || a.aid === aid), out = l.filter((a) => a.auth === "oauth" && a.box && a.status === "auth" && !a.needScope);
  return out.length && (every || out.length === l.length) ? out[0] : null;
}
const boxMark = (a) => wordsMark((a.box && a.box.ct) || JSON.stringify(a.box || ""));

// ── SAYING IT, ONCE ──
const dayOf = (ms, tz) => { const p = localParts(ms, okZone(tz) ? tz : "UTC"); return p.y + "-" + p.m + "-" + p.d; };
/** The end of the day it is now, on the clock in `tz`. */
export const dayEnds = (now, tz) => { const z = okZone(tz) ? tz : "UTC", p = localParts(now, z), t = new Date(Date.UTC(p.y, p.m - 1, p.d + 1)); return zoned(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate(), 0, 0, z); };
/**
 * `a`: the account whose sign-in ended; `need`: { side, kind, id, name, chat, at, tz, once? }. The card is kept and the notification goes out,
 * unless one is there already, or was put away today. True when this call was the one.
 */
async function raise(env, uid, c, a, need, { fetchFn, now }) {
  const bucket = env.CODER_BUCKET, key = c.id + " " + a.aid, box = boxMark(a), app = appTitle(c.name), tz = okZone(need.tz) ? need.tz : "";
  const line = outWords(app, a.account) + (need.kind === "watch" || need.kind === "alert" ? "Your alert “" + cut(String(need.name || "").replace(/[“”"]/g, ""), 48) + "” needs it." : whatWords(need.name, app, need.at, need.tz));
  const was = ((await getJson(bucket, endedKey(uid), null)) || {}).asks || {}, open = was[key] && was[key].box === box && !was[key].no ? was[key] : null;
  if (open && (await stands(env, uid, open.need, now))) return false;
  let tell = false;
  const r = await change(bucket, uid, (d) => {
    const x = d.asks[key], same = x && x.box === box; tell = false;
    // (Changed since it was looked at: another tick was first.)
    if (same && !x.no && (!open || x.id !== open.id)) return false;
    if (same && x.no && now < x.no) return false;
    // (The one it named is gone, and another needs it now: the card says that one. Not a second notification the same day.)
    tell = !same || dayOf(x.told, tz) !== dayOf(now, tz);
    d.asks[key] = { id: "e" + crypto.randomUUID().replace(/-/g, "").slice(0, 16), box, cid: c.id, aid: a.aid, side: need.side, need: { kind: need.kind, id: need.id, chat: need.chat || "", at: need.at || 0, ...(need.once ? { once: true } : {}), ...(need.aid ? { aid: need.aid } : {}) }, title: "Sign in to " + app + " again", line, app, ...(a.account ? { account: a.account } : {}), tz, at: now, told: tell ? now : x.told };
    return true;
  });
  if (!r.wrote || !tell) return r.wrote;
  const say = { kind: "actions", title: "Sign in to " + app + " again", body: line }, chat = need.chat || "";
  await notifyOwner(env, uid, { ...say, chat }, { fetchFn, now }).catch((e) => console.log("sign-in ended: not notified: " + String((e && e.message) || e).slice(0, 120)));
  if (chat) await keepNews(bucket, uid, chat, [], [say], now);
  return true;
}

// ── WHERE A NEED LIVES, AND WHETHER IT IS STILL THERE ──
const chatThere = async (bucket, uid, chat) => !!chat && !!(await getJson(bucket, ["coder", uid, chat, "meta.json"].join("/"), null));
/** The chat of the newest run that is still there. */
async function lastChat(bucket, uid, runs) { for (const r of [...(runs || [])].reverse()) if (r && r.chat && (await chatThere(bucket, uid, r.chat))) return r.chat; return ""; }
/** The need as it is now: { chat, run } (its chat now, "" when it has none; `run`: its name and its next time, when it has one), or null when it is over: paused, deleted, or run. */
async function stands(env, uid, n, now) {
  const bucket = env.CODER_BUCKET, late = n.once === true && now >= n.at && now < n.at + ONCE_STAYS_MS, run = (x) => (x && Number.isFinite(x.next) ? { run: { name: x.name || "", at: x.next, tz: x.tz } } : {});
  if (n.kind === "schedule") {
    const d = await readSchedules(bucket, uid), it = d.items.find((x) => x.id === n.id), chat = it ? chatOf(it) : n.chat;
    if (d.paused || (it ? it.paused : !late)) return null;
    return { chat: chat === GLOOPY_ID || (await chatThere(bucket, uid, chat)) ? chat : GLOOPY_ID, ...run(it) };
  }
  if (n.kind === "watch") { const w = (await readWatches(env, uid, now)).find((x) => x.id === n.id); return w && !w.paused && !w.ended ? { chat: n.chat } : null; }
  if (n.kind === "alert") { const it = ((await readAlerts(env, "coder", uid)).list || []).map((x) => x.item).find((x) => x.id === n.id); return it && !it.off ? { chat: await lastChat(bucket, uid, it.runs) } : null; }
  if (n.kind === "task") { const it = (await readTriggers(bucket, uid)).items.find((x) => x.id === n.id); return it && (it.enabled || late) ? { chat: it.chat || (await lastChat(bucket, uid, it.runs)), ...run(it) } : null; }
  if (n.kind === "cron") { const m = await getJson(bucket, ["coder", uid, n.chat, "meta.json"].join("/"), null); const it = m && !m.archived ? (await readCrons(bucket, uid, n.chat)).items.find((x) => x.id === n.id) : null; return m && !m.archived && (it || late) ? { chat: n.chat, ...run(it) } : null; }
  return null;
}

/** THE CARD A CHAT SHOWS NOW, or null: { id, title, line, side, connector, account, app, name } (`name`: that account's, with several). Worked out again each time. */
export async function endedCard(env, uid, chat, now = Date.now()) {
  const bucket = env.CODER_BUCKET, d = await getJson(bucket, endedKey(uid), null), l = Object.entries((d && d.asks) || {}).filter(([, a]) => a && !a.no && a.need).sort((a, b) => a[1].at - b[1].at);
  if (!l.length) return null;
  const lists = {}, over = []; let out = null;
  for (const [key, a] of l) {
    const c = (lists[a.side] ||= await connectorsNow(bucket, uid, a.side)).find((x) => x.id === a.cid), e = c && endedOf(c, a.aid, { every: true });
    // (Signed in again, here or on another device; or the connector was turned off, or is gone.)
    if (!e || boxMark(e) !== a.box) { over.push([key, a.id]); continue; }
    if (out) continue;
    const at = await stands(env, uid, a.need, now);
    // (Its schedule moved or renamed since: said as it is now. 2026-12-31.)
    const line = at && at.run ? outWords(a.app, a.account) + whatWords(at.run.name, a.app, at.run.at, at.run.tz) : a.line;
    if (at && at.chat === chat) out = { id: a.id, title: a.title, line, side: a.side, connector: a.cid, account: a.aid, app: a.app || "", name: a.account || "" };
  }
  if (over.length) await change(bucket, uid, (x) => { let n = 0; for (const [k, id] of over) if (x.asks[k] && x.asks[k].id === id) { delete x.asks[k]; n++; } return n > 0; }).catch(() => {});
  return out;
}
/** "Not now": nothing more about it today, by the clock of the person who pressed it. */
export async function notNow(env, uid, id, tz = "", now = Date.now()) {
  let there = false;
  await change(env.CODER_BUCKET, uid, (d) => { const a = Object.values(d.asks).find((x) => x && x.id === id); there = !!a; if (!a || a.no) return false; a.no = dayEnds(now, okZone(tz) ? tz : a.tz); return true; });
  return there;
}

// ── AN ALERT LOOKED, AND ITS CONNECTOR'S SIGN-IN HAD ENDED ──
/** `w`: the alert; `side` whose. True when its card is up (made now or before) or was put away today: the chat needs no other word about it. */
export async function alertEnded(env, uid, side, w, { fetchFn = fetch, now = Date.now(), chat } = {}) {
  try {
    const bucket = env.CODER_BUCKET, cs = await connectorsNow(bucket, uid, side), c = itsApp(w, cs), a = c && endedOf(c, w.account || "", { every: true });
    if (!a) return false;
    await raise(env, uid, c, a, { side, kind: side === "mates" ? "watch" : "alert", id: w.id, name: w.name, chat: chat === undefined ? await lastChat(bucket, uid, w.runs) : chat, tz: "" }, { fetchFn, now });
    return true;
  } catch (e) { console.log("sign-in ended: " + String((e && e.message) || e).slice(0, 160)); return false; }
}

// ── THE CLOCK ──
async function under(bucket, prefix) { const out = []; let cursor; do { const p = await bucket.list({ prefix, cursor }); out.push(...(p.objects || []).map((o) => o.key)); cursor = p.truncated ? p.cursor : undefined; } while (cursor); return out; }
const each = async (l, n, f) => { const todo = [...l]; await Promise.all(Array.from({ length: Math.min(n, todo.length) }, async () => { while (todo.length) await f(todo.shift()).catch((e) => console.log("sign-in ended: " + String((e && e.message) || e).slice(0, 160))); })); };
/** One person's schedules that run within AHEAD_MS, the first one first. `parts`: which of their lists have one ("mates", "task", or a chat's id). */
async function soon(bucket, uid, parts, now) {
  const out = [], due = (t) => Number.isFinite(t) && t > now && t <= now + AHEAD_MS;
  for (const p of parts) {
    if (p === "mates") {
      const d = await readSchedules(bucket, uid);
      if (!d.paused) for (const x of d.items) if (!x.event && !x.paused && due(x.next)) out.push({ key: "schedule:" + x.id, name: x.name, words: x.task, need: { side: "mates", kind: "schedule", id: x.id, name: x.name, chat: chatOf(x), at: x.next, tz: x.tz, once: Number.isFinite(x.once) } });
    } else if (p === "task") {
      for (const x of (await readTriggers(bucket, uid)).items) if (x.enabled && due(x.next)) out.push({ key: "task:" + x.id, name: x.name, words: x.prompt, ...(Array.isArray(x.connectors) ? { only: x.connectors } : {}), need: { side: "coder", kind: "task", id: x.id, name: x.name, runs: x.runs, chat: x.chat || "", at: x.next, tz: x.tz, once: Number.isFinite(x.once) } });
    } else {
      const m = await getJson(bucket, ["coder", uid, p, "meta.json"].join("/"), null); if (!m || m.archived) continue;
      for (const x of (await readCrons(bucket, uid, p)).items) if (due(x.fire ?? x.next)) out.push({ key: "cron:" + x.id, name: "", words: x.prompt, off: m.connectorsOff || [], need: { side: "coder", kind: "cron", id: x.id, name: "", chat: p, at: x.next, tz: x.tz, once: x.recurring === false } });
    }
  }
  return out.sort((a, b) => a.need.at - b.need.at);
}
/** Everybody with a run coming: { looked, said }. `mates(rec)`, `coders(rec)`: whether that side's cloud is open to an account. */
export async function endedTick(env, { mates = null, coders = null, fetchFn = fetch } = {}, now = Date.now()) {
  const bucket = env.CODER_BUCKET, out = { looked: 0, said: 0 }, people = new Map(), began = Date.now();
  for (const [prefix, open] of [[DUE_PREFIX, mates], [TRIGGER_DUE, coders], [CRON_DUE, coders]]) {
    if (!open) continue;
    await each(await under(bucket, prefix), TOGETHER, async (k) => {
      const r = await getJson(bucket, k, null);
      if (!r || typeof r.uid !== "string" || !r.uid || !(Number(r.next) <= now + AHEAD_MS) || !open(r)) return;
      if (!people.has(r.uid)) people.set(r.uid, new Set());
      people.get(r.uid).add(prefix === DUE_PREFIX ? "mates" : prefix === TRIGGER_DUE ? "task" : String(r.chat || ""));
    });
  }
  await each([...people], 5, async ([uid, parts]) => {
    if (Date.now() - began > START_FOR_MS || (await placeShut(env, uid))) return;
    const l = await soon(bucket, uid, parts, now); if (!l.length) return;
    out.looked++;
    const lists = {}, uses = ((await getJson(bucket, endedKey(uid), null)) || {}).uses || {}, done = new Set();
    for (const x of l) {
      const cs = (lists[x.need.side] ||= await connectorsNow(bucket, uid, x.need.side));
      for (const { c, aid } of needsOf(x, cs, uses, now)) {
        let a = endedOf(c, aid);
        if (!a) {
          // (Not said to have ended: one that runs out before the run is renewed now, quietly.)
          for (const one of accountsOf(c).filter((y) => (!aid || y.aid === aid) && y.status !== "auth")) {
            const k = c.id + " " + one.aid, go = async () => (await change(bucket, uid, (d) => { for (const [n, t] of Object.entries(d.tried)) if (now - t > DAY) delete d.tried[n]; if (now - (Number(d.tried[k]) || 0) < TRY_MS) return false; d.tried[k] = now; return true; })).wrote;
            if ((await signInHolds(env, bucket, uid, one, { until: x.need.at, go, fetchFn, now })) === "ended") { delete lists[x.need.side]; lists[x.need.side] = await connectorsNow(bucket, uid, x.need.side); }
          }
          const c2 = lists[x.need.side].find((y) => y.id === c.id); a = c2 && endedOf(c2, aid);
        }
        if (!a || done.has(c.id + " " + a.aid)) continue;
        done.add(c.id + " " + a.aid);
        const need = { ...x.need, aid }; if (need.kind === "schedule" && need.chat !== GLOOPY_ID && !(await chatThere(bucket, uid, need.chat))) need.chat = GLOOPY_ID;
        if (need.kind === "task" && !need.chat) need.chat = await lastChat(bucket, uid, need.runs);
        if (await raise(env, uid, c, a, need, { fetchFn, now })) out.said++;
      }
    }
  });
  return out;
}
