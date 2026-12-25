// ONE ACCOUNT'S PLAN AND USE (2026-12-25): what it pays for, how much of it is used, and every AI call counted once.
//
// Each account has one Durable Object (PlanAccount, below), the one place its numbers change. All of an account's calls, from
// its computer, its cloud machines, its phone and its schedules, reach this same object, one after the other, so many at once
// can't each see the same room. The object works on its record in memory and writes it before it answers.
//
// A call is `open`ed before it goes out, with a guess of its cost that holds its place, and `close`d with its real cost. A call
// never closed (the Worker stopped, the network went) is counted at its guess after a while (sweep), so nothing is free.
import { PLAN, WEEK_MS, DAY_MS } from "./plan-config.mjs";

/** A call not closed after this long is counted at its guess (an AI call is ended by its caller long before). */
export const LOST_MS = 75 * 60 * 1000;
const DAYS_KEPT = 62, TURNS_KEPT = 60, PAID = new Set(["active", "ending"]);
const STATUSES = new Set(["none", "active", "ending", "past_due", "refunded", "disputed", "ended"]);
const n = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : 0);
/** (A payment service can be late with its news of a new month: the plan goes on this long past the end it last told us.) */
export const LATE_NEWS_MS = 2 * DAY_MS;

export const fresh = () => ({ v: 1, free: false, customer: "", sub: null, loose: 0, month: null, week: null, packs: [], more: { on: false, cap: PLAN.packCents }, tries: [], open: {}, turns: {}, days: {}, seq: 0, applied: 0, seen: [], mates: [], buyN: 0 });

/** Is a paid plan running now, and as what: "active", "ending" (cancelled, runs to its end), "past_due" in its days of grace; else "". */
export function running(s, now) {
  const p = s.sub;
  if (!p || !p.start) return "";
  if (PAID.has(p.status)) return now < p.end + (p.status === "ending" ? 0 : LATE_NEWS_MS) ? p.status : "";
  if (p.status === "past_due") return now < p.start + PLAN.graceDays * DAY_MS ? "past_due" : "";
  return "";
}

/** The month and the week of now: started again when their time is up. */
export function roll(s, now) {
  if (!running(s, now)) return;
  const p = s.sub, start = now >= p.end && p.status === "active" ? p.end : p.start, end = start === p.start ? p.end : p.end + (p.end - p.start);
  if (!s.month || s.month.start !== start) s.month = { start, end, used: 0 };
  s.month.end = end;
  const k = Math.max(0, Math.floor((now - start) / WEEK_MS)), ws = start + k * WEEK_MS;
  if (!s.week || s.week.start !== ws) s.week = { start: ws, end: ws + WEEK_MS, used: 0 };
  s.week.end = Math.min(ws + WEEK_MS, end);
}

const weekMax = () => Math.round(PLAN.month * PLAN.weekShare);
const packsLeft = (s) => s.packs.reduce((a, p) => a + (p.gone ? 0 : p.left), 0);
const held = (s) => Object.values(s.open).reduce((a, o) => a + (o.quiet ? 0 : o.est), 0);

/** What is left, and what ends first: { left, over, which: "month" | "week" | "none" | "ended" | "past_due" | "stopped", resetsAt }. */
export function room(s, now) {
  roll(s, now);
  const packs = packsLeft(s), on = running(s, now), stopped = s.sub && s.sub.status === "disputed";
  if (stopped) return { left: 0, over: 0, which: "stopped", resetsAt: 0, packs };
  if (on) {
    const m = PLAN.month - s.month.used, w = weekMax() - s.week.used;
    // (When both are used up the later of the two resets is the one that matters.)
    const which = m <= 0 ? "month" : "week";
    return { left: Math.max(0, Math.min(m, w)) + packs, over: Math.max(0, -Math.min(m, w)), which, resetsAt: which === "month" ? s.month.end : s.week.end, packs };
  }
  // (No plan: only packs already paid for are left. `loose` is what work under way when a plan ended has used since.)
  return { left: packs, over: s.loose || 0, which: !s.sub ? "none" : s.sub.status === "past_due" ? "past_due" : "ended", resetsAt: 0, packs };
}

/** `ticks` put on the day's count, by what they were for (kept for the account's page, and for "count"). */
export function spend(s, ticks, now, who = "coder") {
  const c = n(ticks);
  const day = new Date(now).toISOString().slice(0, 10), d = s.days[day] || (s.days[day] = {});
  d[who] = (d[who] || 0) + c;
  const keys = Object.keys(s.days).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - DAYS_KEPT))) delete s.days[k];
}
/** `ticks` taken: from what is included first, then the packs, oldest first; what no room is left for stays on the month and the week. */
function charge(s, ticks, now) {
  let c = n(ticks);
  roll(s, now);
  const on = !!running(s, now), add = (x) => { if (on) { s.month.used += x; s.week.used += x; } else s.loose = (s.loose || 0) + x; };
  const left = on ? Math.max(0, Math.min(PLAN.month - s.month.used, weekMax() - s.week.used)) : 0;
  const inc = Math.min(c, left);
  add(inc); c -= inc;
  for (const p of s.packs) { if (!c) break; if (p.gone) continue; const x = Math.min(p.left, c); p.left -= x; c -= x; }
  if (c) add(c);
}

/** Calls nobody closed: counted at their guess. */
export function sweep(s, now) {
  for (const [id, o] of Object.entries(s.open)) if (now - o.at > (o.for || LOST_MS)) { delete s.open[id]; spend(s, o.est, now, o.who); if (!o.quiet) charge(s, o.est, now); }
  for (const [k, t] of Object.entries(s.turns)) if (now - t.at > LOST_MS) delete s.turns[k];
  const ks = Object.keys(s.turns);
  if (ks.length > TURNS_KEPT) for (const k of ks.sort((a, b) => s.turns[a].at - s.turns[b].at).slice(0, ks.length - TURNS_KEPT)) delete s.turns[k];
}

/** What a stopped person is told of: which limit, when it starts again, whether a pack or a plan would help. */
export function stopOf(s, now) {
  const r = room(s, now);
  return { which: r.which, resetsAt: r.resetsAt, more: !!running(s, now) };
}

/**
 * ONE CALL ABOUT TO GO OUT. `turn` names the piece of work it belongs to: work under way when a limit is reached may finish
 * (PLAN.finishMs, finishOver); new work may not start. `quiet`: counted only (plans not switched on).
 * `lasts`: how long it may take, when that is longer than an answer does (a meeting). → { ok: true } or { ok: false, stop }
 */
export function open(s, { id, est, turn = "", who = "coder", quiet = false, free, lasts = 0 } = {}, now) {
  sweep(s, now);
  if (typeof free === "boolean") s.free = free;
  if (s.open[id]) return { ok: true };
  const put = () => { s.open[id] = { at: now, est: n(est), who: who === "coder" && s.mates.includes(turn) ? "mate" : who, ...(quiet || s.free ? { quiet: true } : {}), ...(n(lasts) > LOST_MS ? { for: n(lasts) } : {}) }; return { ok: true }; };
  if (quiet || s.free) return put();
  const r = room(s, now), left = r.left - held(s);
  if (left > 0) { if (turn) s.turns[turn] = { at: now }; return put(); }
  const t = turn && s.turns[turn];
  if (r.which !== "stopped" && t && now - t.at < PLAN.finishMs && r.over - left < PLAN.finishOver) return put();
  return { ok: false, stop: stopOf(s, now) };
}
/** The call is over: its real cost (`ticks`), or its guess corrected by what came back. Once: a call already closed is not counted again. */
export function close(s, { id, ticks } = {}, now) {
  const o = s.open[id];
  if (!o) return { ok: true, again: true };
  delete s.open[id];
  const c = ticks === null || ticks === undefined ? o.est : n(ticks);
  spend(s, c, now, o.who);
  if (!o.quiet) charge(s, c, now);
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

const pct = (a, b) => Math.min(100, Math.max(0, a > 0 ? Math.max(1, Math.floor((a / b) * 100)) : 0));
/** What the person's own page is told: percentages and times, never the cost of AI. */
export function view(s, now) {
  sweep(s, now); roll(s, now);
  const on = running(s, now), p = s.sub, r = room(s, now);
  const state = s.free ? "free" : on === "past_due" ? "past_due" : on ? on : p ? (p.status === "disputed" || p.status === "refunded" ? p.status : p.status === "past_due" ? "unpaid" : "ended") : "none";
  const packed = s.packs.filter((x) => !x.gone);
  const parts = {};
  const from = on ? new Date(s.month.start).toISOString().slice(0, 10) : "";
  for (const [d, x] of Object.entries(s.days)) if (d >= from) for (const [k, v] of Object.entries(x)) parts[k] = (parts[k] || 0) + v;
  const all = Object.values(parts).reduce((a, b) => a + b, 0);
  return {
    state,
    ...(on ? { month: { used: pct(s.month.used, PLAN.month), resetsAt: s.month.end }, week: { used: pct(s.week.used, weekMax()), resetsAt: s.week.end } } : {}),
    ...(p ? { start: p.start, end: p.end, ...(p.status === "past_due" ? { graceUntil: p.start + PLAN.graceDays * DAY_MS } : {}) } : {}),
    packs: { left: packed.length ? pct(packsLeft(s), packed.reduce((a, x) => a + x.ticks, 0)) : 0, count: packed.filter((x) => x.left > 0).length },
    more: { on: s.more.on, cap: s.more.cap, spent: spentOnPacks(s, now) },
    parts: all ? Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, Math.round((v / all) * 100)])) : {},
    stopped: !s.free && r.left <= 0 ? stopOf(s, now) : null,
    customer: !!s.customer,
  };
}

/** Cents spent on packs in the plan's month now, and those of a checkout still open. */
export function spentOnPacks(s, now) {
  const from = s.month ? s.month.start : 0;
  const paid = s.packs.filter((p) => p.at >= from && !p.gone).reduce((a, p) => a + p.cents, 0);
  return paid + s.tries.filter((t) => t.kind === "pack" && t.until > now && !s.packs.some((p) => p.session && p.session === t.session)).length * PLAN.packCents;
}
export function setMore(s, { on, cap } = {}) {
  if (typeof on === "boolean") s.more.on = on;
  if (cap !== undefined) {
    const c = Number(cap);
    if (!Number.isInteger(c) || c < PLAN.packCents || c > PLAN.packCapMax) return { ok: false, why: "cap" };
    s.more.cap = c;
  }
  return { ok: true };
}
/**
 * A CHECKOUT ABOUT TO BE MADE. Two taps get the same number, so the payment service gives both the same page (plan-stripe.mjs
 * closes any earlier one first).
 */
export function tryBuy(s, { kind, until } = {}, now) {
  s.tries = s.tries.filter((t) => t.until > now);
  const on = running(s, now);
  if (kind === "individual" && (on || (s.sub && (s.sub.status === "disputed" || s.sub.status === "past_due")))) return { ok: false, why: "have" };
  if (kind === "pack") {
    if (!on || on === "past_due") return { ok: false, why: "plan" };
    if (!s.more.on) return { ok: false, why: "off" };
  }
  const same = s.tries.find((t) => t.kind === kind && now - t.at < 15_000);
  if (same) return { ok: true, n: same.n, until: same.until };
  s.tries = s.tries.filter((t) => t.kind !== kind);
  if (kind === "pack" && spentOnPacks(s, now) + PLAN.packCents > s.more.cap) return { ok: false, why: "cap" };
  s.buyN += 1;
  s.tries.push({ n: s.buyN, kind, at: now, until, session: "" });
  return { ok: true, n: s.buyN, until };
}
export function tried(s, { n: k, session } = {}) { const t = s.tries.find((x) => x.n === k); if (t) { if (session) t.session = session; else s.tries = s.tries.filter((x) => x !== t); } return { ok: true }; }

/**
 * THE PAYMENT SERVICE'S OWN TRUTH, whole, as read at `seq` (asked for before the reading started): a reading that began earlier
 * never takes the place of a later one, whatever order they arrive in. `sub`: null or { id, status, start, end };
 * `packs`: [{ id, session, cents, at, gone }].
 */
export function apply(s, { seq, customer, sub, packs = [] } = {}, now) {
  if (!s.customer || customer !== s.customer) return { ok: false, why: "customer" };
  if (!(seq > s.applied)) return { ok: true, old: true };
  s.applied = seq;
  if (sub && STATUSES.has(sub.status) && sub.start > 0 && sub.end > sub.start) s.sub = { id: String(sub.id), status: sub.status, start: sub.start, end: sub.end };
  else if (!sub && s.sub) s.sub = { ...s.sub, status: "ended" };
  const had = new Map(s.packs.map((p) => [p.id, p]));
  for (const p of packs) {
    const old = had.get(p.id);
    // (A pack given back or fought over holds nothing; one won back holds what it had left.)
    if (old) old.gone = !!p.gone;
    else s.packs.push({ id: String(p.id), session: String(p.session || ""), ticks: PLAN.pack, left: PLAN.pack, cents: n(p.cents), at: p.at, ...(p.gone ? { gone: true } : {}) });
  }
  s.packs.sort((a, b) => a.at - b.at);
  if (running(s, now)) s.loose = 0;
  roll(s, now);
  return { ok: true };
}

const OPS = {
  open: (s, a, now) => open(s, a, now),
  close: (s, a, now) => close(s, a, now),
  // (A call whose cost comes later under another name: a video being made. Moved only if that name is free.)
  rename: (s, a) => { const o = s.open[a.id]; if (o && a.to && !s.open[a.to]) { delete s.open[a.id]; s.open[a.to] = o; } return { ok: true }; },
  may: (s, a, now) => may(s, a, now),
  view: (s, a, now) => { if (a && typeof a.free === "boolean") s.free = a.free; return { ok: true, view: view(s, now), late: !!(s.sub && PAID.has(s.sub.status) && now >= s.sub.end) }; },
  more: (s, a) => setMore(s, a),
  buy: (s, a, now) => tryBuy(s, a, now),
  bought: (s, a) => tried(s, a),
  who: (s) => ({ ok: true, customer: s.customer, sub: s.sub }),
  customer: (s, a) => { if (!s.customer) s.customer = String(a.id || ""); return { ok: true, customer: s.customer }; },
  seq: (s) => ({ ok: true, seq: (s.seq += 1), customer: s.customer }),
  apply: (s, a, now) => apply(s, a, now),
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
      const r = await ns.get(ns.idFromName(String(uid))).fetch("https://plan/", { method: "POST", body });
      if (!r.ok) throw new Error("plan account: " + r.status);
      return await r.json();
    } catch (e) { if (i) throw e; }
  }
}
