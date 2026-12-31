// ONE ACCOUNT'S PLAN AND USE (2026-12-25): what it pays for, how much of it is used, and every AI call counted once.
//
// WHO PAYS AND WHO USES ARE TWO THINGS. A record belongs to the account that PAYS; every call on it says which PERSON it was for (`by`).
// For a personal plan they are the same. payerOf(), at the end, is the one place that says who pays for a person.
//
// Each account has one Durable Object (PlanAccount, below), the one place its numbers change. All of an account's calls, from
// its computer, its cloud machines, its phone and its schedules, reach this same object, one after the other, so many at once
// can't each see the same room. The object works on its record in memory and writes it before it answers.
//
// A call is `open`ed before it goes out, with a guess of its cost that holds its place, and `close`d with its real cost. A call
// never closed (the Worker stopped, the network went) is counted at its guess after a while (sweep), so nothing is free.
import { PLAN, PLANS, EVERY, MARGIN, monthOf, packOf, planBy, bookOf, DAY_MS } from "./plan-config.mjs";

/** A call not closed after this long is counted at its guess (an AI call is ended by its caller long before). */
export const LOST_MS = 75 * 60 * 1000;
const DAYS_KEPT = 62, TURNS_KEPT = 60, PAID = new Set(["active", "ending"]);
const STATUSES = new Set(["none", "active", "ending", "past_due", "refunded", "disputed", "ended"]);
const n = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : 0);
/** (A payment service can be late with its news of a new month: the plan goes on this long past the end it last told us.) */
export const LATE_NEWS_MS = 2 * DAY_MS;

export const fresh = () => ({ v: 1, free: false, customer: "", sub: null, loose: 0, month: null, packs: [], more: { on: false, cap: PLAN.packCents }, tries: [], open: {}, turns: {}, days: {}, people: {}, extras: {}, seq: 0, applied: 0, seen: [], mates: [], buyN: 0, backups: {}, mail: "", prices: {} });

/** Is a paid plan running now, and as what: "active", "ending" (cancelled, runs to its end), "past_due" in its days of grace; else "". */
export function running(s, now) {
  const p = s.sub;
  if (!p || !p.start) return "";
  if (PAID.has(p.status)) return now < p.end + (p.status === "ending" ? 0 : LATE_NEWS_MS) ? p.status : "";
  if (p.status === "past_due") return now < (p.since || p.start) + PLAN.graceDays * DAY_MS ? "past_due" : "";
  return "";
}

/** The same day `k` months later (the 31st: the last day of a shorter month). */
export function addMonths(t, k) {
  const d = new Date(t), y = d.getUTCFullYear(), m = d.getUTCMonth() + k, last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return t - Date.UTC(y, d.getUTCMonth(), d.getUTCDate()) + Date.UTC(y, m, Math.min(d.getUTCDate(), last));
}
/** The month `now` is in: what is paid for, or, paid by the year, one of its twelve, counted from the day it started. */
function monthAt(p, now) {
  const year = p.every === "year", over = now >= p.end && p.status === "active", start = over ? p.end : p.start, end = !over ? p.end : year ? addMonths(p.end, 12) : p.end + (p.end - p.start);
  if (!year) return [start, end];
  let k = 0; while (k < 11 && addMonths(start, k + 1) <= now) k++;
  return [addMonths(start, k), k === 11 ? end : Math.min(addMonths(start, k + 1), end)];
}
/**
 * WHOSE USE IT IS: a Mate's (its chats, voice, calls, meetings, and pictures and videos it makes) or Coder's. `side` when the caller says so,
 * else by what the call was (`who`).
 */
export const sideOf = (who, side = "") => (side === "mates" || side === "coder" ? side : who === "coder" ? "coder" : "mates");
/** The share of Mates in what the days since `start` say was used: for a month begun before the two were counted apart. (A picture made in Coder is in "media", so it counts as Mates' there.) */
function matesShare(s, start) {
  let mates = 0, all = 0;
  const from = new Date(start).toISOString().slice(0, 10);
  for (const [d, x] of Object.entries(s.days)) if (d >= from) for (const [k, v] of Object.entries(x)) { all += v; if (sideOf(k) === "mates") mates += v; }
  return all ? mates / all : 0;
}
/** The month of now: started again when its time is up, and for the smaller plan it goes to then (`next`), whether the news of that is here or not. (`turned`: a bigger one it went to with this month: all of the month is that plan's. `mates`: how much of `used` was the Mates'; the rest is Coder's.) */
export function roll(s, now, turned = false) {
  if (!running(s, now)) return;
  const p = s.sub, seat = p.plan === "team" ? s.seat : null, less = p.next && now >= p.end && planBy(p.next.plan) && planBy(p.plan) && planBy(p.next.plan).times < planBy(p.plan).times, to = less ? p.next.plan : p.plan, plan = seat ? "team" : planBy(to) ? to : PLANS[0].id, [start, end] = monthAt(p, now), was = s.month;
  if (!was || was.start !== start) {
    // (The month is a new one before the last was over: the plan went from the month to the year. The money for the days left was given
    // back, as the plan's whole price for those days: what is not there any more of the use they held comes along as used. A bigger plan or a
    // seat that came in the middle holds less than a whole month, so its share by the days gone by would say too little.)
    const early = was && was.sub === p.id && start > was.start && start < was.end - DAY_MS;
    const used = early ? Math.max(0, Math.round(((was.full || was.max) * (was.end - start)) / (was.end - was.start)) - (was.max - was.used)) : 0, full = seat ? seat.full : monthOf(plan);
    s.month = { start, end, used, mates: used ? Math.min(used, Math.round(used * (was.mates === undefined ? matesShare(s, was.start) : was.used ? was.mates / was.used : 0))) : 0, sub: p.id, plan, margin: MARGIN, full, max: full };
  }
  if (s.month.mates === undefined) s.month.mates = Math.round(s.month.used * matesShare(s, start));
  const m = s.month; m.end = end;
  // (Another plan in the middle of a month: it holds the difference for the days left, as the difference in price is for those days.)
  if (seat) m.full = seat.full;
  else if (m.plan !== plan) {
    const full = monthOf(plan, m.margin), left = turned ? 1 : Math.min(1, Math.max(0, (m.end - now) / (m.end - m.start)));
    // (That bigger plan's money given back: the month is what it was before it. `ups`: what it was before each one, this month.)
    const ups = m.ups || [], k = ups.findIndex((x) => x.plan === plan);
    if (p.back && full < m.full) { m.max = Math.min(m.max, k < 0 ? full : ups[k].max); m.ups = ups.slice(0, Math.max(0, k)); }
    else { if (full > m.full && !turned) m.ups = [...ups, { plan: m.plan, max: m.max }]; m.max = Math.max(0, m.max + Math.round((full - m.full) * left)); }
    m.full = full; m.plan = plan;
  }
  // (A part for each week was kept here once.)
  delete s.week;
}
/**
 * MORE FOR ONE MONTH, ONCE (a team's "Give more once"): `ticks` on top of what the month holds, for the whole record, or with `who` for one of its
 * people. `key` names the gift (the request it answers): the same key again adds nothing. `month`: the start of the month it is meant for; when
 * that is over, nothing is given. It ends with its month. → { ok, had } or { ok: false, why }
 */
export function give(s, { key, ticks, who = "", month } = {}, now) {
  roll(s, now);
  if (!key || !(n(ticks) > 0)) return { ok: false, why: "bad" };
  if (Object.hasOwn(s.extras, key)) return { ok: true, had: true };
  if (!running(s, now)) return { ok: false, why: "none" };
  if (month && month !== s.month.start) return { ok: false, why: "month" };
  for (const [k, x] of Object.entries(s.extras)) if (x.at < now - 100 * DAY_MS) delete s.extras[k];
  s.extras[key] = { who: String(who), month: s.month.start, ticks: n(ticks), at: now };
  return { ok: true, had: false };
}
/** What was given for this month: to the whole record, or to one of its people. */
export const extraOf = (s, who = "") => Object.values(s.extras).reduce((a, x) => a + (s.month && x.month === s.month.start && x.who === who ? x.ticks : 0), 0);

/** The most this month holds. (A renewal not paid yet holds little, whatever the plan.) */
function maxOf(s, now) {
  const m = s.month, grace = running(s, now) === "past_due" && (!s.sub.since || s.sub.since <= s.sub.start);
  return grace ? Math.min(m.max, PLAN.graceMost) : m.max + extraOf(s);
}
/** Is the payment for the month that has just begun still on its way? (`coming`: the payment service says so; past the end it last told of, it has said nothing yet.) */
const soon = (s, now) => { const p = s.sub, from = now >= p.end ? p.end : p.coming ? p.start : 0; return PAID.has(p.status) && from > 0 && now < from + PLAN.soonMs; };

const packsLeft = (s) => s.packs.reduce((a, p) => a + (p.gone ? 0 : p.left), 0);
const held = (s) => Object.values(s.open).reduce((a, o) => a + (o.quiet ? 0 : o.est), 0);

/**
 * MUST THIS ONE WAIT for another to end? What an answer costs is known when it is over: each one going out could be the longest there is (`most`).
 * Together they may come to what is left and PLAN.sideOver more; one alone always goes.
 */
function crowded(s, r, most, now) {
  const others = most ? mayCost(s, now) : 0;
  return others > 0 && others + most > r.left - r.over + PLAN.sideOver;
}
/** What everything going on now may come to, at its longest. */
const mayCost = (s, now) => Object.values(s.open).reduce((a, o) => a + (!o.quiet && now - o.at < (o.for || PLAN.answerMs) ? Math.max(o.est, o.most || 0) : 0), 0);

/** What is left, and what it is that ends: { left, over, which: "month" | "soon" | "none" | "ended" | "past_due" | "stopped", resetsAt }. */
export function room(s, now) {
  roll(s, now);
  const packs = packsLeft(s), on = running(s, now), stopped = s.sub && s.sub.status === "disputed";
  if (stopped) return { left: 0, over: 0, which: "stopped", resetsAt: 0, packs };
  if (on) {
    // (`resetsAt` is 0 when the month doesn't start again by itself: a cancelled plan's last one, or one not paid for yet, which holds less until it is: `due`.)
    const most = maxOf(s, now), m = most - s.month.used, due = on === "past_due" && most < s.month.max + extraOf(s);
    if (soon(s, now)) { const x = Math.min(m, Math.max(PLAN.graceMost, Math.round(s.month.max * PLAN.soonShare)) - s.month.used) + packs; if (x < m + packs) return { left: Math.max(0, x), over: Math.max(0, -x), which: "soon", resetsAt: 0, packs }; }
    return { left: Math.max(0, m) + packs, over: Math.max(0, -m), which: "month", resetsAt: due || (on === "ending" && s.month.end >= s.sub.end) ? 0 : s.month.end, ...(due ? { due } : {}), packs };
  }
  // (No plan: only packs already paid for are left. `loose` is what work under way when a plan ended has used since.)
  return { left: packs, over: s.loose || 0, which: !s.sub ? "none" : s.sub.status === "past_due" ? "past_due" : "ended", resetsAt: 0, packs };
}

/** `ticks` put on the month's count of the person they were for (`by`), and on the day's, by what they were for (kept for the account's page, and for "count"). */
export function spend(s, ticks, now, who = "coder", by = "") {
  const c = n(ticks);
  if (by) {
    const from = s.month ? s.month.start : 0, x = s.people[by];
    s.people[by] = { from, used: (x && x.from === from ? x.used : 0) + c };
    const ks = Object.keys(s.people); if (ks.length > 300) for (const k of ks) if (s.people[k].from !== from) delete s.people[k];
  }
  const day = new Date(now).toISOString().slice(0, 10), d = s.days[day] || (s.days[day] = {});
  d[who] = (d[who] || 0) + c;
  const keys = Object.keys(s.days).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - DAYS_KEPT))) delete s.days[k];
}
/** `ticks` taken: from what is included first, then the packs, oldest first; what no room is left for stays on the month. `side`: "mates" or "coder". */
function charge(s, ticks, now, side) {
  let c = n(ticks);
  roll(s, now);
  const on = !!running(s, now), add = (x) => { if (on) { s.month.used += x; if (side === "mates") s.month.mates += x; } else s.loose = (s.loose || 0) + x; };
  const left = on ? Math.max(0, maxOf(s, now) - s.month.used) : 0;
  const inc = Math.min(c, left);
  add(inc); c -= inc;
  for (const p of s.packs) { if (!c) break; if (p.gone) continue; const x = Math.min(p.left, c); p.left -= x; c -= x; }
  if (c) add(c);
}

/** Calls nobody closed: counted at their guess. */
export function sweep(s, now) {
  for (const [id, o] of Object.entries(s.open)) if (now - o.at > (o.for || LOST_MS)) { delete s.open[id]; spend(s, o.est, now, o.who, o.by); if (!o.quiet) charge(s, o.est, now, sideOf(o.who, o.side)); }
  for (const [k, t] of Object.entries(s.turns)) if (now - t.at > LOST_MS) delete s.turns[k];
  const ks = Object.keys(s.turns);
  if (ks.length > TURNS_KEPT) for (const k of ks.sort((a, b) => s.turns[a].at - s.turns[b].at).slice(0, ks.length - TURNS_KEPT)) delete s.turns[k];
}

/** What a stopped person is told of: which limit, when it starts again, whether a pack or a plan would help. */
export function stopOf(s, now) {
  const r = room(s, now);
  return { which: r.which, resetsAt: r.resetsAt, ...(r.due ? { due: true } : {}), more: !!running(s, now) };
}

/**
 * ONE CALL ABOUT TO GO OUT. `turn` names the piece of work it belongs to: work under way when a limit is reached may finish
 * (PLAN.finishMs, finishOver); new work may not start. `quiet`: counted only (plans not switched on).
 * `lasts`: how long it may take, when that is longer than an answer does (a meeting). `by`: the person
 * it is for. `side`: whose use it is, when `who` doesn't tell (sideOf). `whole`: a dear one (a picture, a video, a call): it starts only when all of its guess is left, and waits too while what is being written may need that.
 * `most`: what it may cost at its longest (crowded, above). → { ok: true }, { ok: false, stop } or { ok: false, wait: true }: not used up, only too many at once
 */
export function open(s, { id, est, turn = "", who = "coder", quiet = false, free, lasts = 0, by = "", side = "", whole = false, most = 0 } = {}, now) {
  sweep(s, now);
  if (typeof free === "boolean") s.free = free;
  if (s.open[id]) return { ok: true };
  const put = () => { s.open[id] = { at: now, est: n(est), ...(n(most) ? { most: n(most) } : {}), who: who === "coder" && s.mates.includes(turn) ? "mate" : who, ...(by ? { by: String(by) } : {}), ...(side === "mates" || side === "coder" ? { side } : {}), ...(quiet || s.free ? { quiet: true } : {}), ...(n(lasts) > LOST_MS ? { for: n(lasts) } : {}) }; return { ok: true }; };
  if (quiet || s.free) return put();
  const r = room(s, now), left = r.left - held(s);
  if (whole && left > 0 && left >= n(est) && crowded(s, r, n(est), now)) return { ok: false, wait: true };
  if (whole) return left > 0 && left >= n(est) ? put() : { ok: false, stop: { ...stopOf(s, now), ...(left > 0 ? { short: true } : {}) } };
  if (left > 0) { if (crowded(s, r, n(most), now)) return { ok: false, wait: true }; if (turn) s.turns[turn] = { at: now }; return put(); }
  const t = turn && s.turns[turn];
  if (r.which !== "stopped" && t && now - t.at < PLAN.finishMs && r.over - left < PLAN.finishOver) return crowded(s, r, n(most), now) ? { ok: false, wait: true } : put();
  return { ok: false, stop: stopOf(s, now) };
}
/** The call is over: its real cost (`ticks`), or its guess corrected by what came back. Once: a call already closed is not counted again. */
export function close(s, { id, ticks } = {}, now) {
  const o = s.open[id];
  if (!o) return { ok: true, again: true };
  delete s.open[id];
  const c = ticks === null || ticks === undefined ? o.est : n(ticks);
  spend(s, c, now, o.who, o.by);
  if (!o.quiet) charge(s, c, now, sideOf(o.who, o.side));
  return { ok: true };
}
/** May new work start now? (Asked before a message is taken, so a refusal costs nothing and the message stays in the box.) */
export function may(s, { free, mate } = {}, now) {
  sweep(s, now);
  // (A Mate on the person's own computer: its chat, so its calls are listed as Mate's.)
  if (mate && !s.mates.includes(mate)) s.mates = [...s.mates, String(mate).slice(0, 60)].slice(-60);
  if (typeof free === "boolean") s.free = free;
  if (s.free || room(s, now).left - held(s) > 0) return { ok: true };
  return { ok: false, stop: stopOf(s, now) };
}

/** What was opened for later (a meeting) is about to begin: its real guess is held from now. Refused, as a dear one is, when that much isn't left. */
export function due(s, { id, est, free } = {}, now) {
  const o = s.open[id];
  if (!o) return may(s, { free }, now);
  sweep(s, now);
  if (typeof free === "boolean") s.free = free;
  const left = room(s, now).left - held(s);
  if (!s.free && !o.quiet && !(left > 0 && left >= n(est))) return { ok: false, stop: { ...stopOf(s, now), ...(left > 0 ? { short: true } : {}) } };
  o.est = n(est);
  return { ok: true };
}

const pct = (a, b) => Math.min(100, Math.max(0, a > 0 ? Math.max(1, Math.floor((a / b) * 100)) : 0));
/** The month's use as { mates, coder }: each one's percent of what the month holds, adding up to `total`, the percent shown for both. */
const splitOf = (m, total) => { const mates = m.used > 0 ? Math.min(total, Math.round((total * m.mates) / m.used)) : 0; return { mates, coder: total - mates }; };
/** What the person's own page is told: percentages and times, never the cost of AI. */
export function view(s, now) {
  sweep(s, now); roll(s, now);
  const on = running(s, now), p = s.sub, r = room(s, now), used = on ? pct(s.month.used, maxOf(s, now)) : 0;
  const state = s.free ? "free" : on === "past_due" ? "past_due" : on ? on : p ? (p.status === "disputed" || p.status === "refunded" ? p.status : p.status === "past_due" ? "unpaid" : "ended") : "none";
  // (Of the packs since there were none left: those used up before would make a new one look nearly used up.)
  const since = s.packs.findLastIndex((x) => x.anew), packed = s.packs.filter((x, i) => !x.gone && (i >= since || x.left > 0));
  const parts = {};
  const from = on ? new Date(s.month.start).toISOString().slice(0, 10) : "";
  for (const [d, x] of Object.entries(s.days)) if (d >= from) for (const [k, v] of Object.entries(x)) parts[k] = (parts[k] || 0) + v;
  const all = Object.values(parts).reduce((a, b) => a + b, 0);
  return {
    state,
    ...(on ? { month: { used, resetsAt: s.month.end }, split: splitOf(s.month, used) } : {}),
    ...(p ? { plan: p.plan, every: p.every, start: p.start, end: p.end, ...(p.next && on ? { next: p.next } : {}), ...(p.status === "past_due" ? { graceUntil: (p.since || p.start) + PLAN.graceDays * DAY_MS } : {}) } : {}),
    // (Free now, and a plan bought before that is still charged for: the page says so, or nobody would know to cancel it.)
    ...(p && p.plan !== "team" && s.free && ["active", "past_due", "disputed"].includes(p.status) && !p.stops && (p.status !== "active" || on) ? { pays: true } : {}),
    ...(p && p.status === "disputed" && p.stops ? { stops: true } : {}), ...(p && p.other ? { other: true } : {}),
    packs: { left: packed.length ? pct(packsLeft(s), packed.reduce((a, x) => a + x.ticks, 0)) : 0, count: packed.filter((x) => x.left > 0).length },
    more: { on: s.more.on, cap: s.more.cap, spent: spentOnPacks(s, now), ...(openPacks(s, now) ? { open: openPacks(s, now) } : {}) },
    parts: all ? Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, Math.round((v / all) * 100)])) : {},
    stopped: !s.free && r.left <= 0 ? stopOf(s, now) : null,
    customer: !!s.customer,
  };
}

/** Cents of a pack's checkout still open: nothing is paid on it yet. */
const openPacks = (s, now) => s.tries.filter((t) => t.kind === "pack" && t.until > now && !s.packs.some((p) => p.session && p.session === t.session)).length * PLAN.packCents;
/** Cents spent on packs in the plan's month now, and those of a checkout still open. */
export function spentOnPacks(s, now) {
  const from = s.month ? s.month.start : 0;
  const paid = s.packs.filter((p) => p.at >= from && !p.gone).reduce((a, p) => a + p.cents, 0);
  return paid + openPacks(s, now);
}
export function setMore(s, { on, cap } = {}) {
  const c = Number(cap);
  if (cap !== undefined && (!Number.isInteger(c) || c < PLAN.packCents || c > PLAN.packCapMax)) return { ok: false, why: "cap" };
  if (typeof on === "boolean") s.more.on = on;
  if (cap !== undefined) s.more.cap = c;
  return { ok: true };
}
/**
 * A CHECKOUT ABOUT TO BE MADE. Two taps get the same number, so the payment service gives both the same page (plan-stripe.mjs
 * closes any earlier one first). `kind`: "plan" or "pack"; `what`: which plan, and by the month or the year. `form`: on our own page, where
 * the month or year can still change (`retry`): each opening of it is a page of its own, so two tabs never pay on one that the other changes.
 */
export function tryBuy(s, { kind, what = "", form = false, until } = {}, now) {
  s.tries = s.tries.filter((t) => t.until > now);
  const on = running(s, now);
  if (kind === "plan" && (on || (s.sub && (s.sub.status === "disputed" || s.sub.status === "past_due")))) return { ok: false, why: "have" };
  if (kind === "pack") {
    if (!on || on === "past_due") return { ok: false, why: "plan" };
    if (!s.more.on) return { ok: false, why: "off" };
  }
  const same = !form && s.tries.find((t) => t.kind === kind && !t.form && (t.what || "") === what && now - t.at < 15_000);
  if (same) return { ok: true, n: same.n, until: same.until };
  s.tries = s.tries.filter((t) => t.kind !== kind);
  if (kind === "pack" && spentOnPacks(s, now) + PLAN.packCents > s.more.cap) return { ok: false, why: "cap" };
  s.buyN += 1;
  s.tries.push({ n: s.buyN, kind, what, ...(form ? { form: true } : {}), at: now, until, session: "" });
  return { ok: true, n: s.buyN, until };
}
/** The page open now on our own address, by its session: { ok, plan }, else why not. `every`: what it was changed to (once the payment service has it). */
export function retry(s, { session, every } = {}, now) {
  if (running(s, now) || (s.sub && ["disputed", "past_due"].includes(s.sub.status))) return { ok: false, why: "have" };
  const t = s.tries.find((x) => x.form && x.kind === "plan" && session && x.session === session && x.until > now);
  if (!t) return { ok: false, why: "old" };
  const plan = t.what.split("-")[0];
  if (every) t.what = plan + "-" + every;
  return { ok: true, plan };
}
export function tried(s, { n: k, session } = {}) { const t = s.tries.find((x) => x.n === k); if (t) { if (session) t.session = session; else s.tries = s.tries.filter((x) => x !== t); } return { ok: true }; }

/**
 * THE PAYMENT SERVICE'S OWN TRUTH, whole, as read at `seq` (asked for before the reading started): a reading that began earlier
 * never takes the place of a later one, whatever order they arrive in. `sub`: null or { id, status, plan, every, start, end, next };
 * `packs`: [{ id, session, cents, at, gone }]. `prices`: what the prices it pays are called ({ id: "pro_month" }), kept: an older one is known by it.
 */
export function apply(s, { seq, customer, sub, packs = [], prices } = {}, now) {
  if (!s.customer || customer !== s.customer) return { ok: false, why: "customer" };
  if (!(seq > s.applied)) return { ok: true, old: true };
  s.applied = seq;
  if (prices) s.prices = Object.fromEntries([...Object.entries(s.prices).filter(([k]) => !Object.hasOwn(prices, k)), ...Object.entries(prices)].slice(-20));
  let turned = false;
  if (sub && STATUSES.has(sub.status) && sub.start > 0 && sub.end > sub.start) {
    const was = s.sub && s.sub.id === String(sub.id) ? s.sub : null, late = sub.status === "past_due";
    // (A bigger plan counts only once it is paid.)
    const plan = !planBy(sub.plan) ? (was && was.plan) || PLANS[0].id : late && was && planBy(was.plan) && planBy(sub.plan).times > planBy(was.plan).times ? was.plan : sub.plan;
    // (The plan it was to go to with this month, heard of only now, or paid for only now: the month is that plan's from its first second.)
    turned = !!was && (was.turned === sub.start || (!!was.next && was.next.plan === sub.plan && sub.start >= was.end));
    const next = sub.next && planBy(sub.next.plan) && EVERY.includes(sub.next.every) ? { plan: sub.next.plan, every: sub.next.every, at: n(sub.next.at) || sub.end } : null;
    // (Since when it is not paid: its renewal (`coming`: that bill is still open, however late it is heard of), or a payment in the middle that failed. Into the next month unpaid, it is still that day.)
    const since = !late ? 0 : was && was.status === "past_due" ? was.since || was.start : sub.coming || now - sub.start < 3 * DAY_MS || !was || was.start !== sub.start ? sub.start : now;
    s.sub = { id: String(sub.id), status: sub.status, plan, every: sub.every === "year" ? "year" : "month", start: sub.start, end: sub.end, ...(next ? { next } : {}), ...(late ? { since } : {}), ...(sub.stops ? { stops: true } : {}), ...(sub.back ? { back: true } : {}), ...(sub.coming ? { coming: true } : {}), ...(sub.other ? { other: true } : {}), ...(turned && plan !== sub.plan ? { turned: sub.start } : {}) };
  }
  else if (!sub && s.sub) s.sub = { ...s.sub, status: "ended" };
  takePacks(s, packs);
  if (running(s, now)) s.loose = 0;
  roll(s, now, turned);
  return { ok: true };
}
function takePacks(s, packs) {
  const had = new Map(s.packs.map((p) => [p.id, p])), none = !packsLeft(s);
  for (const p of packs) {
    const old = had.get(p.id);
    // (A pack given back or fought over holds nothing; one won back holds what it had left.)
    if (old) old.gone = !!p.gone;
    else s.packs.push({ id: String(p.id), session: String(p.session || ""), ticks: packOf(), left: packOf(), cents: n(p.cents), at: p.at, ...(p.gone ? { gone: true } : {}) });
  }
  s.packs.sort((a, b) => a.at - b.at);
  const first = none && s.packs.find((p) => !had.has(p.id)); if (first) first.anew = true;
}
/**
 * A SEAT IN A TEAM (2026-12-25, src/team-ledger.mjs): a person's place in a team has its own record here, and the team says what is in
 * it: whether it is paid (`sub`), a month's whole use (`full`), what this month gave (`part`: each thing in its list counts once), and
 * what the Owner gave this person once (`gifts`: [{ id, cents, month, gone }], give() above). Sent again and again, it ends in the same place.
 */
export function seat(s, { sub, full, part, gifts = [], free } = {}, now) {
  s.free = free === true;
  s.seat = { id: 0, ...(s.seat || {}), full: n(full) };
  if (!sub) { if (s.sub) s.sub = { ...s.sub, status: "ended" }; return { ok: true }; }
  if (!STATUSES.has(sub.status) || !(sub.start > 0) || !(sub.end > sub.start)) return { ok: false, why: "sub" };
  s.sub = { id: String(sub.id), status: sub.status, plan: "team", every: sub.every === "year" ? "year" : "month", start: sub.start, end: sub.end, ...(sub.status === "past_due" ? { since: sub.since > 0 ? Math.min(sub.since, sub.start) : sub.start } : {}), ...(sub.coming ? { coming: true } : {}) };
  if (running(s, now)) s.loose = 0;
  roll(s, now);
  for (const g of gifts) { const ticks = (packOf() * n(g.cents)) / PLAN.packCents; if (s.extras[g.id]) Object.assign(s.extras[g.id], { ticks: g.gone ? 0 : n(ticks), ...(s.month && g.month === s.month.start ? { month: g.month } : {}) }); else if (!g.gone) give(s, { key: g.id, ticks, month: g.month }, now); } // (one won back holds what it did)
  if (part && s.month && s.month.start === part.start) for (const g of part.list) {
    if (!(g.id > s.seat.id)) continue;
    // ("on": what is left in the seat they take comes on top of what they used. What they used of a pack is the pack's: it stays used.)
    s.month.max = g.how === "whole" ? n(g.ticks) : g.how === "on" ? s.month.used - Math.min(extraOf(s), Math.max(0, s.month.used - s.month.max)) + n(g.ticks) : s.month.max + n(g.ticks);
    s.seat.id = g.id;
  }
  return { ok: true };
}
/** The seat given up: what was left of this month's use, which goes to whoever sits there next (without what their work still going on may cost). */
export function leave(s, a, now) {
  sweep(s, now);
  // (Stopped, or not paid for in time: nobody uses it now, and it is all there for the next person once the team goes on.)
  const p = s.sub, still = !!p && (p.status === "disputed" || p.status === "past_due");
  if (still) s.sub = { ...p, status: "active" };
  roll(s, now);
  if (still) s.sub = p;
  const left = s.month && (still || running(s, now)) ? Math.max(0, s.month.max - s.month.used - mayCost(s, now)) : 0;
  if (s.month) s.month.max -= left;
  return { ok: true, left };
}

/**
 * ONE TRY WITH THE BACKUP CARD FOR EACH INVOICE (plan-billing.mjs), written down before it is made: { invoice, pm } takes it, and answers with the
 * card it was taken for (the same again while its answer isn't known); { invoice, state } says how it ended: "paid" or "no". For good.
 */
export function backup(s, { invoice, pm = "", state = "" } = {}, now) {
  const x = s.backups[invoice];
  if (state) { if (x && x.state === "try") x.state = state === "paid" ? "paid" : "no"; return { ok: !!x }; }
  if (x) return { ok: x.state === "try", pm: x.pm };
  if (!invoice || !pm) return { ok: false };
  s.backups[invoice] = { at: now, pm: String(pm), state: "try" };
  for (const k of Object.keys(s.backups).slice(0, -24)) delete s.backups[k];
  return { ok: true, pm: String(pm) };
}

const OPS = {
  give: (s, a, now) => give(s, a, now),
  open: (s, a, now) => open(s, a, now),
  close: (s, a, now) => close(s, a, now),
  // (A call whose cost comes later under another name: a video being made. Moved only if that name is free.)
  rename: (s, a) => { const o = s.open[a.id]; if (o && a.to && !s.open[a.to]) { delete s.open[a.id]; s.open[a.to] = o; } return { ok: true }; },
  may: (s, a, now) => may(s, a, now),
  due: (s, a, now) => due(s, a, now),
  // (`mail`: the mark of the address they sign in with now; `mail` in the answer: the payment service was told another one. plan-stripe.mjs `newMail`)
  view: (s, a, now) => { if (a && typeof a.free === "boolean") s.free = a.free; return { ok: true, view: view(s, now), mail: !!(s.customer && a && a.mail && a.mail !== s.mail), late: !!(s.sub && PAID.has(s.sub.status) && now >= s.sub.end) }; },
  more: (s, a) => setMore(s, a),
  buy: (s, a, now) => tryBuy(s, a, now),
  bought: (s, a) => tried(s, a),
  retry: (s, a, now) => retry(s, a, now),
  who: (s) => ({ ok: true, customer: s.customer, mail: s.mail, sub: s.sub, backups: s.backups }),
  mail: (s, a) => { if (s.customer && a.customer === s.customer) s.mail = String(a.mark || ""); return { ok: true }; },
  backup: (s, a, now) => backup(s, a, now),
  customer: (s, a) => { if (!s.customer || (a.was && a.was === s.customer)) { s.customer = String(a.id || ""); s.mail = String(a.mail || ""); } return { ok: true, customer: s.customer }; },
  seq: (s) => ({ ok: true, seq: (s.seq += 1), customer: s.customer, prices: s.prices }),
  apply: (s, a, now) => apply(s, a, now),
  seat: (s, a, now) => seat(s, a, now),
  leave: (s, a, now) => leave(s, a, now),
  seen: (s, a) => { const had = s.seen.includes(a.id); if (!had && a.keep) s.seen = [...s.seen, a.id].slice(-100); return { ok: true, had }; },
};

/** The Durable Object: { op, args } in, the answer out. (One class, one record; nothing else can write it.) */
export class PlanAccount {
  constructor(state) {
    this.state = state;
    this.s = null;
    this.ready = null;
  }
  async load() {
    if (this.s) return;
    this.ready = this.ready || this.state.storage.get("s").then((x) => { this.s = this.s || (x ? { ...fresh(), ...x } : fresh()); }, (e) => { this.ready = null; throw e; });
    await this.ready;
  }
  async fetch(request) {
    const { op, args = {}, now = Date.now() } = await request.json();
    if (op === "wipe") { await this.state.storage.deleteAll(); this.s = fresh(); return Response.json({ ok: true }); }
    const f = Object.hasOwn(OPS, op) ? OPS[op] : null;
    if (!f) return Response.json({ ok: false, why: "op" }, { status: 400 });
    await this.load();
    // (No wait between reading and changing: calls that come together are taken one at a time.)
    const was = JSON.stringify(this.s), out = f(this.s, args, now);
    // (Only looked at: nothing to write.)
    if (JSON.stringify(this.s) === was) return Response.json(out);
    try { await this.state.storage.put("s", this.s); }
    catch (e) { this.s = null; this.ready = null; throw e; }
    return Response.json(out);
  }
}

/** Ask an account's object. Throws when it can't be reached (tried twice: every op may be sent again). */
export async function account(env, uid, op, args = {}, now = Date.now()) {
  const ns = env.PLAN_ACCOUNT, body = JSON.stringify({ op, args, now });
  for (let i = 0; ; i++) {
    try {
      const r = await ns.get(ns.idFromName(bookOf(env, uid))).fetch("https://plan/", { method: "POST", body });
      if (!r.ok) throw new Error("plan account: " + r.status);
      return await r.json();
    } catch (e) { if (i) throw e; }
  }
}

/**
 * WHO PAYS FOR WHAT A PERSON USES: the account whose record their calls are counted on. A personal plan: their own. (A team's people
 * would be answered with their team's here; everything that counts use goes through usage() below, everything about paying through account().)
 */
export async function payerOf(env, person) { return String(person); }
/** One of the counting ops (open, close, rename, may) for a person, on the record of whoever pays for them. */
export async function usage(env, person, op, args = {}, now = Date.now()) { return account(env, await payerOf(env, person), op, { ...args, by: String(person) }, now); }
/** give() for a person, on the record of whoever pays for them. */
export async function giveOnce(env, person, { key, ticks, month } = {}, now = Date.now()) { const payer = await payerOf(env, person); return account(env, payer, "give", { key, ticks, month, who: payer === String(person) ? "" : String(person) }, now); }
