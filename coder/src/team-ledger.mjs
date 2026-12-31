// ONE TEAM (2026-12-25): who is in it, with what role, its invites, its paid seats and what its Owner may read. Each team has one
// Durable Object (Team, below), the only truth about it: two people accepting at once, a removal and a message sent at the same
// moment, or a bill's news and an invite reach it one after the other.
//
// A PERSON'S PLACE IN A TEAM IS AN ACCOUNT OF ITS OWN (src/team-place.mjs): `place`, an id no sign-in ever has. It is made once for
// a person and kept, so somebody who comes back finds their work there.
import { TEAM, KINDS, ONE, SOLD, atLeast, counts, covers, isPremium, seatWords, sum, teamCents } from "./team-config.mjs";
import { DAY_MS, PLAN, seatBy, seatMonthOf, bookOf } from "./plan-config.mjs";
import { LATE_NEWS_MS, addMonths } from "./plan-ledger.mjs";
import { SECURE_OPS, canon, gate, leave, handBar } from "./team-secure.mjs";

/**
 * WHO MAY DO WHAT, THE ONE PLACE THAT SAYS IT. Everybody in a team is one of three: the Owner (who bought it; one, on a Premium seat; people
 * read "Premium (Admin)" and "your team's admin"),
 * Premium, Standard. `run`: people, seats, shared things, settings, a name or picture taken away. `bill`: the plan and its money.
 * `secure`: how people sign in (team-secure.mjs). `see`: who works on what. (Who reads whose chats: `mayRead` below.) A helper with some of the Owner's powers would be a line here.
 */
const CAN = { owner: ["run", "bill", "see", "secure"], premium: ["see"], standard: [] };
export const kindOf = (p) => (p.role === "owner" ? "owner" : isPremium(p.kind) ? "premium" : "standard");
export const can = (p, what) => !!p && CAN[kindOf(p)].includes(what);
const LOG_KEPT = 500, LOG_SHOWN = 100, CHATS_KEPT = 30, OPENS_KEPT = 1000, OPENS_SHOWN = 200, INVITES_KEPT = 300;
const text = (v, max) => String(v || "").replace(/[\p{Cc}\p{Cf}]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, max);
export const cleanEmail = (v) => { const e = String(v || "").trim().toLowerCase(); return e.length <= 254 && /^[^\s@<>()[\]\\,;:"]+@[a-z0-9][a-z0-9.-]*\.[a-z]{2,63}$/.test(e) ? e : ""; };
export const cleanTeamName = (v) => (typeof v === "string" ? text(v, 60) : "");

export const freshTeam = () => ({ v: 1, id: "", name: "", at: 0, deleted: 0, free: false, people: {}, invites: [], sent: { day: "", n: 0 }, opens: [], log: [], more: { on: false, cap: 20 * PLAN.packCents, each: 10 * PLAN.packCents }, premiumSees: false, asks: {}, bill: { customer: "", sub: null, packs: [], seq: 0, applied: 0, seen: [], buyN: 0, tries: [], up: null, lock: 0 }, paid: null, chosen: null, month: null, grantN: 0 });

const on = (p) => !!p && !p.removed;
export const active = (s) => Object.values(s.people).filter(on).sort((a, b) => a.joined - b.joined);
export const waiting = (s, now) => s.invites.filter((i) => !i.used && !i.cancelled && i.until > now);

/** "free", "active", "ending", "past_due" (in its days of grace); or, read only: "new" (never paid), "unpaid", "stopped", "ended". */
export function teamState(s, now) {
  if (s.free) return "free";
  const p = s.bill.sub;
  if (!p) return "new";
  if (p.status === "disputed") return "stopped";
  if (p.status === "past_due") return now < (p.since || p.start) + TEAM.graceMs ? "past_due" : "unpaid";
  if (p.status === "active" || p.status === "ending") return now < p.end + (p.status === "ending" ? 0 : LATE_NEWS_MS) ? p.status : "ended";
  return "ended";
}
export const WORKS = new Set(["free", "active", "ending", "past_due"]);

/** The month of use now, inside what is paid: { start, end }. Paid by the year: one of its twelve, as an account's own (plan-ledger.mjs). */
function useMonth(p, now) {
  if (p.every !== "year") return { start: p.start, end: p.end };
  let k = 0;
  while (k < 11 && addMonths(p.start, k + 1) <= now) k++;
  return { start: addMonths(p.start, k), end: k === 11 ? p.end : Math.min(p.end, addMonths(p.start, k + 1)) };
}
/** The seats people sit in, by kind. `next`: as they will be when what is paid for now is over. */
export function taken(s, next = false) { const c = counts(); for (const x of active(s)) c[(next && x.next) || x.kind] += 1; return c; }
/** …with those that invites hold (`seat`): each its own from the moment it is sent until it is used, taken back or run out. (One from before 2026-12-31 may hold none.) */
export function filled(s, now, next = false) { const c = taken(s, next); for (const i of waiting(s, now)) if (i.seat) c[i.kind] += 1; return c; }
/** What the people who go to the other kind of seat at the next bill add to each kind, or take from it. */
const moves = (s) => { const a = taken(s), b = taken(s, true); return counts((k) => b[k] - a[k]); };
/**
 * THE SEATS. `s.chosen`: how many the admin decided the team has, by kind; each bill is for that many, whether somebody sits in them or not, and an
 * empty one stays until the admin takes it off (owner, 2026-12-31). It is never more than what is paid for (more seats are paid for first), and fewer
 * once the admin took some off: those are there until the paid time ends. `s.paid.n`: the seats paid for until then. `s.month`: this month's use: each person's part (`part`), and in `spare` what is left in the seats nobody
 * sits in. A new month starts with whole parts; a seat added in the middle of one holds the days left of it, and one made Premium
 * holds the difference for the days left, as the price does.
 */
export function roll(s, now) {
  const p = s.bill.sub;
  if (!p || s.free) return;
  const had = s.paid && s.paid.start === p.start ? s.paid.n : null, n = { ...p.paid }, m = useMonth(p, now), up = s.bill.up, next = s.chosen && want(s);
  s.paid = { start: p.start, end: p.end, n };
  // (A new paid month or year: who was to go to the other kind goes, if its seat is there.)
  // (Again after each one: the seat one of them leaves may be the one another waits for.)
  if (!had) for (let x; (x = active(s).find((y) => y.next && active(s).filter((z) => z.kind === y.next).length < n[y.next]));) { x.kind = x.next; delete x.next; if (isRead(x)) down(s, x); }
  // (Somebody's seat made Premium: paid for just now.)
  let moved = null;
  if (had && up && n[up.to] === had[up.to] + 1 && n[up.from] === had[up.from] - 1) {
    const x = who(s, up.uid);
    if (x && x.kind === up.from) { x.kind = up.to; delete x.next; moved = x; if (s.chosen) s.chosen[up.from] -= 1; told(s, x, "seat", now); note(s, now, up.by, "seat", x.uid, up.to); }
    s.bill.up = null;
  }
  choose(s, had, n, next, now);
  if (!s.month || s.month.start !== m.start) {
    // (A year begun before the month was over: the days left of it came off the price, so what was used of an empty seat past the days gone by comes along, as a person's own does: `roll` in plan-ledger.mjs.)
    const was = s.month, early = was && was.sub === p.id && m.start > was.start && m.start < was.end - DAY_MS, to = early ? (was.end - m.start) / (was.end - was.start) : 0;
    // (`from`: since when what was given to somebody counts for this month. `kept`: whose. A pack for a month that the year cut short is theirs in the first of the year, if they are here then.)
    s.month = { ...m, sub: p.id, ...(early ? { from: was.start, kept: active(s).map((x) => x.uid) } : {}), spare: counts(() => []) };
    const free = counts((k) => n[k] || 0), left = counts((k) => (early ? [...was.spare[k]].sort((a, b) => b - a) : []));
    for (const x of active(s)) { delete x.part; give(s, x, "whole", free[x.kind]-- > 0 ? seatMonthOf(x.kind) : 0); }
    for (const k of KINDS) for (let i = 0, full = seatMonthOf(k); i < free[k]; i++) s.month.spare[k].push(Math.max(0, full - (i < left[k].length ? Math.max(0, Math.floor(full * to) - left[k][i]) : 0)));
    return;
  }
  s.month.end = m.end;
  if (!had) return;
  const share = Math.min(1, Math.max(0, (m.end - now) / (m.end - m.start)));
  if (moved) { give(s, moved, "add", Math.floor((seatMonthOf(up.to) - seatMonthOf(up.from)) * share)); return; }
  for (const k of KINDS) {
    for (let i = had[k] || 0; i < (n[k] || 0); i++) s.month.spare[k].push(Math.floor(seatMonthOf(k) * share));
    if (n[k] < had[k]) s.month.spare[k] = s.month.spare[k].sort((a, b) => b - a).slice(0, n[k] - had[k]);
  }
}
/**
 * THE CHOSEN SEATS AFTER A BILL. A new paid time (`next`: what it was to be for): those, but none that wasn't paid for. In the middle of one: a kind that was
 * bought is as many as are paid for now. A team from before 2026-12-31 begins with the seats it has paid for, its waiting invites in the empty ones.
 */
function choose(s, had, n, next, now) {
  if (!s.chosen) {
    s.chosen = teamState(s, now) === "ended" ? atLeast(taken(s)) : { ...n };
    for (const i of waiting(s, now)) { asSold(i); if (filled(s, now)[i.kind] < n[i.kind]) i.seat = true; }
  } else { const on = moves(s); s.chosen = counts((k) => (!had ? Math.min(next[k] - on[k], n[k]) : n[k] > had[k] ? n[k] : n[k] < had[k] ? Math.min(s.chosen[k], n[k]) : s.chosen[k])); }
  fit(s, now);
}
/** (An invite from before to a kind of seat no longer sold.) */
const asSold = (i) => { if (!SOLD.includes(i.kind)) i.kind = isPremium(i.kind) ? "premium" : "standard"; };
/** Never fewer than the people and the invites that hold one. (A kind no longer sold: just those who sit in it.) */
export function fit(s, now) { if (!s.chosen) return; const f = filled(s, now); s.chosen = counts((k) => (SOLD.includes(k) ? Math.max(s.chosen[k], f[k]) : f[k])); }
/**
 * USE GIVEN TO A PERSON, in this month's list for them (their place's meter takes each once, in order: plan-ledger.mjs "seat").
 * `how`: "whole" is the month's; "on" comes on top of what they had used before (a seat taken in the middle); "add" is so much more.
 */
function give(s, x, how, ticks) {
  s.grantN += 1;
  if (!x.part || x.part.start !== s.month.start) x.part = { start: s.month.start, list: [] };
  x.part.list.push({ id: s.grantN, how, ticks });
}
/** The fullest free seat of their kind. */
export function sit(s, x) { if (!s.free && s.month) give(s, x, "on", s.month.spare[x.kind].sort((a, b) => b - a).shift() || 0); }

/** THE LIST OF CHANGES, for the Owner: who did what to whom, when. */
const note = (s, now, by, what, to = "", detail = "") => { s.log = [...s.log, { at: now, by, what, ...(to ? { to } : {}), ...(detail ? { detail: String(detail).slice(0, 120) } : {}) }].slice(-LOG_KEPT); };
export const who = (s, uid) => (!s.deleted && Object.hasOwn(s.people, String(uid)) && on(s.people[uid]) ? s.people[uid] : null);
export const no = (why) => ({ ok: false, why });
export const ownerOf = (s) => Object.values(s.people).find((p) => p.role === "owner") || null;
const when = (v) => Math.max(0, Math.floor(Number(v) || 0));
/** What a teammate is shown of somebody. */
const asking = (s, p, now) => { const a = s.asks[p.uid]; return !!a && !a.answer && now - a.at < 40 * 24 * 60 * 60 * 1000; };
/** What came of somebody's "Ask for more": "seat", "more" or "wait". */
const told = (s, p, answer, now) => { const a = s.asks[p.uid]; if (a && !a.answer) Object.assign(a, { answer, answered: now }); };
const card = (p) => ({ uid: p.uid, name: nameOf(p), role: p.role, kind: p.kind, does: p.does || "", pic: p.pic || 0, here: on(p) });
export const nameOf = (p) => (p ? p.name || p.email.split("@")[0] || "Someone who left" : "");
// WHO READS WHAT PEOPLE DO HERE: what they ask Coder and Mate, and their Messages. The Owner: everybody's. A Premium seat: that of people
// on Standard seats, only while the Owner has that switched on (`premiumSees`, off at first). Nobody else, whatever their role; and nobody
// the Owner's. Everybody but the Owner is told, and says that they agree, before they write
// (`agreed`): each yes is kept with what it was a yes to (`yes[ver]`: which Owner, whether Premium seats too, and `talk`: Messages), and a
// chat has the mark of the yes it was begun under. `ver` goes up, and they are asked again, when more people could read than they said yes
// to: another Owner, Premium seats now too. `std`: the first such number of their time on this Standard seat; what is older is not for Premium seats.
const reads = (p) => isPremium(p.kind), isRead = (p) => p.kind === "standard";
const askAgain = (p) => { p.ver = (p.ver || 0) + 1; };
const down = (s, p) => { const y = yesOf(p, p.ver); if (s.premiumSees || (y && y.premium)) { askAgain(p); p.std = p.ver; } };
const yesOf = (p, ver) => (p.yes && Object.hasOwn(p.yes, String(ver)) ? p.yes[ver] : null);
const agreedNow = (p) => p.role === "owner" || !!yesOf(p, p.ver);
/** May `me` open `p`'s seat at all? (Not somebody's who has gone.) */
const mayRead = (s, me, p) => on(p) && me !== p && p.role !== "owner" && (me.role === "owner" || (s.premiumSees === true && reads(me) && isRead(p)));
/** …and what was begun under this yes? */
const opensTo = (s, me, p, ver) => { const y = mayRead(s, me, p) && yesOf(p, ver); return !!y && (me.role === "owner" ? y.owner === me.uid : y.premium === true && ver >= (p.std || 1)); };
const openVers = (s, me, p) => Object.keys(p.yes || {}).map(Number).filter((v) => opensTo(s, me, p, v));
/** Since when `p`'s Messages are open to `me`: their first yes that was to that, and to this reader. 0: not at all. */
const talkFrom = (s, me, p) => openVers(s, me, p).filter((v) => p.yes[v].talk === true).reduce((a, v) => (a ? Math.min(a, p.yes[v].at) : p.yes[v].at), 0);
const sayYes = (s, p, now) => { p.yes = { ...p.yes, [p.ver]: { at: now, owner: ownerOf(s).uid, premium: s.premiumSees === true && isRead(p), talk: true } }; };
/** Who can read what `p` writes now, by name, the Owner first. */
const readers = (s, p) => active(s).filter((x) => mayRead(s, x, p)).sort((a, b) => (b.role === "owner") - (a.role === "owner")).map(nameOf);

/**
 * A NEW TEAM. Unless it is free it is a DRAFT until it is paid for: nobody is in it (`member`), it is in no list, and begun again it
 * is the same one with what was typed last. `invite`: who to invite the moment it starts (`began`).
 */
export function make(s, { id, uid, email, name, pic, team: called, place, free, setup = false, invite: first = null }, now) {
  if (s.id && !(draft(s) && s.people[uid])) return no("have");
  const n = cleanTeamName(called);
  if (!n) return no("name");
  Object.assign(s, { id, name: n, at: now, free: free === true });
  s.first = first;
  // (Paid for before it had a name: its admin gives it one, and a logo, on the page after.)
  s.setup = setup === true;
  s.people[uid] = { uid, email: cleanEmail(email), name: text(name, 60), pic: when(pic), role: "owner", kind: TEAM.ownerSeat, place: s.people[uid] ? s.people[uid].place : place, joined: now, removed: 0, chats: [] };
  return { ok: true };
}
const draft = (s) => !s.free && !s.bill.sub;
/** Who this is in the team, by their own account or by their place; asked before anything is done in the place. Null: not in it. */
export function member(s, { uid, place, how = null } = {}, now) {
  const p = !s.id || s.deleted || draft(s) ? null : uid ? who(s, uid) : active(s).find((x) => x.place === place);
  if (!p) return { ok: true, person: null };
  const state = teamState(s, now), agreed = agreedNow(p), stop = gate(s, p, how, now);
  return { ok: true, ...(stop ? { stop } : {}), person: { uid: p.uid, email: p.email, name: nameOf(p), pic: p.pic || 0, role: p.role, kind: p.kind, place: p.place, team: s.id, teamName: s.name, ...(s.logo ? { logo: s.logo } : {}), ...(s.setup && p.role === "owner" ? { setup: true } : {}), state, works: WORKS.has(state), agreed, askVer: agreed ? 0 : p.ver, readVer: p.role !== "owner" && agreed ? p.ver : 0, readers: readers(s, p), premiumSees: s.premiumSees === true, owner: nameOf(ownerOf(s)), people: active(s).length, ...(can(p, "run") ? { asks: active(s).filter((x) => asking(s, x, now)).length } : s.asks[p.uid] ? { ask: s.asks[p.uid] } : {}) } };
}
/** Whether links and passes made for this place still work. (A former member's shared pages may be kept open by the team.) */
export function placeOpen(s, { place, shared } = {}) {
  if (!s.id || s.deleted || draft(s)) return { ok: true, open: false };
  const p = Object.values(s.people).find((x) => x.place === place);
  return { ok: true, open: !!p && (on(p) || (shared === true && p.pagesOpen === true)) };
}

/** `emails` invited at once, or none of them, each to a seat of `kind`. `hashes`: of each one's secret (the secret itself is never kept). */
export function invite(s, { by, emails, kind, hashes, ids }, now) {
  const me = who(s, by);
  if (!can(me, "run")) return no("role");
  if (!SOLD.includes(kind)) return no("kind");
  if (!WORKS.has(teamState(s, now))) return no("unpaid");
  roll(s, now);
  const list = [...new Set(emails)], there = new Set(active(s).map((p) => p.email)), inside = list.find((e) => there.has(e));
  if (!list.length || list.some((e) => cleanEmail(e) !== e)) return no("email");
  if (inside) return { ...no("inside"), email: inside };
  // (Somebody already invited gets a new link; the one before stops working.)
  const others = waiting(s, now).filter((i) => !list.includes(i.email));
  if (active(s).length + others.length + list.length > TEAM.max) return { ...no("full"), max: TEAM.max };
  const day = new Date(now).toISOString().slice(0, 10);
  if (s.sent.day !== day) s.sent = { day, n: 0 };
  if (s.sent.n + list.length > TEAM.invitesPerDay) return no("day");
  // (Each holds a seat from now on: an empty one, or one paid for first. Nothing is sent before.)
  const held = others.filter((i) => i.seat && i.kind === kind).length, short = s.free ? null : lacks(s, kind, taken(s)[kind] + held + list.length);
  if (short) return short;
  s.sent.n += list.length;
  s.invites = s.invites.filter((i) => i.used || !list.includes(i.email));
  list.forEach((e, k) => s.invites.push({ id: ids[k], hash: hashes[k], email: e, kind, by: me.uid, at: now, until: now + TEAM.inviteMs, ...(s.free ? {} : { seat: true }) }));
  fit(s, now);
  // (The oldest go, and never one that still waits: its link would stop working without a word.)
  const live = new Set(waiting(s, now)), dead = s.invites.filter((i) => !live.has(i)), drop = new Set(dead.slice(0, Math.max(0, s.invites.length - INVITES_KEPT)));
  s.invites = s.invites.filter((i) => !drop.has(i));
  for (const e of list) note(s, now, by, "invited", e, kind);
  return { ok: true, team: s.name, from: nameOf(me) };
}
/** `n` seats of `kind` needed: null when they are there. Else "seat": what has to be paid for first (`need`: the seats paid for then; `next`: those of the bill after). */
export function lacks(s, kind, n) {
  const c = s.chosen, more = { ...c, [kind]: Math.max(c[kind], n) }, need = { ...s.paid.n, [kind]: Math.max(s.paid.n[kind], n) };
  if (sum(more) > TEAM.max || sum(need) > TEAM.max) return { ...no("full"), max: TEAM.max };
  if (n <= s.paid.n[kind]) return null;
  const on = moves(s);
  return { ...no("seat"), need, next: counts((k) => more[k] + on[k]) };
}
/** Sent again: the same invite with a new link and its days from now; the link before stops working. (One that had run out holds a seat again.) */
export function again(s, { by, id, hash }, now) {
  const me = who(s, by), i = s.invites.find((x) => x.id === id && !x.used && !x.cancelled);
  if (!can(me, "run")) return no("role");
  if (!i) return no("gone");
  if (!WORKS.has(teamState(s, now))) return no("unpaid");
  roll(s, now);
  if (i.until <= now && active(s).length + waiting(s, now).length >= TEAM.max) return { ...no("full"), max: TEAM.max };
  const day = new Date(now).toISOString().slice(0, 10);
  if (s.sent.day !== day) s.sent = { day, n: 0 };
  if (s.sent.n >= TEAM.invitesPerDay) return no("day");
  asSold(i);
  const short = s.free || (i.seat && i.until > now) ? null : lacks(s, i.kind, filled(s, now)[i.kind] + 1);
  if (short) return short;
  s.sent.n += 1;
  Object.assign(i, { hash, at: now, until: now + TEAM.inviteMs, ...(s.free ? {} : { seat: true }) });
  delete i.came;
  fit(s, now);
  return { ok: true, team: s.name, from: nameOf(me), email: i.email };
}
export function cancel(s, { by, id }, now) {
  const me = who(s, by), i = s.invites.find((x) => x.id === id && !x.used);
  if (!can(me, "run")) return no("role");
  if (i && !i.cancelled) { i.cancelled = now; note(s, now, by, "uninvited", i.email); }
  return { ok: true };
}
/** An invite looked at before it is accepted: only the person it was sent to is told what team it is. */
export function look(s, { hash, email }, now) {
  const i = hash && !s.deleted ? s.invites.find((x) => x.hash === hash) : null;
  if (!i || i.cancelled) return no("gone");
  if (!i.used) asSold(i);
  if (i.used) return no("used");
  if (i.until <= now) return no("old");
  if (i.email !== cleanEmail(email)) return no("other");
  return { ok: true, team: { id: s.id, name: s.name, logo: s.logo || 0, owner: nameOf(ownerOf(s)), from: nameOf(s.people[i.by]), kind: i.kind, premiumSees: s.premiumSees === true && isRead(i), readers: readers(s, { kind: i.kind, role: "member" }), people: active(s).length } };
}
/**
 * JOINED. `agree`: what the person was told on the page whose Join they pressed: "admin" (the admin can view their work and messages) or
 * "premium" (Premium seats too). That is their yes, if it is still all there is to say yes to; without it they are asked before they write.
 */
export function accept(s, { hash, email, uid, name, pic, place, agree: yes = "" }, now) {
  const i = hash ? s.invites.find((x) => x.hash === hash) : null, seen = look(s, { hash, email }, now);
  if (!seen.ok) { const p = who(s, uid); return i && i.used === uid && p ? { ok: true, already: true, place: p.place } : seen; }
  if (who(s, uid)) return no("inside");
  if (!WORKS.has(teamState(s, now))) return no("unpaid");
  roll(s, now);
  if (active(s).length >= TEAM.max) return { ...no("full"), max: TEAM.max };
  // THEIR SEAT IS THE ONE THE INVITE HOLDS: nobody's joining costs anything. An invite from before 2026-12-31 may hold none, and takes an empty one; none there: the
  // admin is told (`tell`, once a day), and buys one or not.
  if (!s.free && (i.seat ? taken(s) : filled(s, now))[i.kind] >= s.paid.n[i.kind]) { const tell = !(now - i.came < TEAM.askMs); if (tell) { i.came = now; note(s, now, "", "no seat", i.email, i.kind); } return { ...no("seat"), ...(tell ? { tell: { to: (ownerOf(s) || {}).email, team: s.name, email: i.email, kind: i.kind } } : {}) }; }
  const old = Object.hasOwn(s.people, uid) ? s.people[uid] : null;
  const p = { uid, email: i.email, name: text(name, 60) || (old && old.name) || "", pic: when(pic), ...(old && old.does ? { does: old.does } : {}), role: "member", kind: i.kind, place: old ? old.place : place, joined: now, removed: 0, chats: (old && old.chats) || [], ...(old && old.ver ? { ver: old.ver, std: old.std, yes: old.yes } : {}) };
  asked(s, p, old);
  if ((yes === "admin" && !(s.premiumSees && isRead(p))) || yes === "premium") sayYes(s, p, now);
  s.people[uid] = p;
  i.used = uid; i.usedAt = now;
  note(s, now, uid, "joined");
  sit(s, p); fit(s, now);
  return { ok: true, place: p.place };
}
/** WHAT SOMEBODY WHO JUST CAME IN SAYS YES TO. Back again (`old`): their yes from before holds, if it was to the same people. */
export function asked(s, p, old) {
  const was = yesOf(p, p.ver);
  if (!p.ver || !was || was.owner !== ownerOf(s).uid || !was.talk || (isRead(p) && !(old && isRead(old)) && (s.premiumSees || was.premium)) || (isRead(p) && s.premiumSees && !was.premium)) askAgain(p);
  if (isRead(p) && !(old && isRead(old))) p.std = p.ver;
}
/** Removed by the Owner, or leaving by themselves. Their place shuts now; what they made stays with the team. */
export function remove(s, { by, uid, pages }, now) {
  const me = who(s, by), p = who(s, uid);
  if (!me) return no("role");
  if (!p) return no("gone");
  if (by !== uid && !can(me, "run")) return no("role");
  if (p.role === "owner") return no("owner");
  Object.assign(p, { removed: now, pagesOpen: by !== uid && pages === true });
  for (const i of s.invites) if (i.email === p.email && !i.used) i.cancelled = now;
  leave(s, p);
  delete s.asks[uid]; delete p.next;
  note(s, now, by, by === uid ? "left" : "removed", by === uid ? "" : uid);
  return { ok: true, place: p.place };
}
/** What a person who went had not used this month, back in their seat for whoever comes next. */
export function freed(s, { uid, left }) {
  const p = s.people[uid];
  if (!p || !p.removed || !p.part || !s.month || p.part.start !== s.month.start) return { ok: true };
  s.month.spare[p.kind].push(leftOf(left));
  delete p.part;
  return { ok: true };
}
const leftOf = (left) => Math.min(seatMonthOf(KINDS.at(-1)), Math.max(0, Math.floor(Number(left) || 0)));
/**
 * ANOTHER KIND OF SEAT for somebody. An empty one of that kind there: they take it now, nothing is paid, and the one they leave stays, empty (`left`: what
 * they had left goes back to it). None: THEIR SEAT ITSELF CHANGES, so the team has as many as before. To more: "seat", the difference is paid for first (what it
 * takes is in `need`, and the move is made when it is paid: `roll`; nothing to pay if one that is to go at the next bill is there). To less: from the end of
 * what is paid. The Owner's seat is a Premium one, always.
 */
export function setKind(s, { by, uid, kind, left }, now) {
  const me = who(s, by), p = who(s, uid);
  if (!can(me, "bill")) return no("role");
  if (!p) return no("gone");
  if (!SOLD.includes(kind) && kind !== p.kind) return no("kind");
  if (p.role === "owner" && !isPremium(kind)) return no("fixed");
  if (!WORKS.has(teamState(s, now))) return no("unpaid");
  roll(s, now);
  if (p.kind === kind) { delete p.next; return { ok: true }; }
  if (s.free) { p.kind = kind; if (isRead(p)) down(s, p); told(s, p, "seat", now); note(s, now, by, "seat", uid, kind); return { ok: true }; }
  const from = p.kind, less = seatBy(kind).times < seatBy(from).times, n = filled(s, now)[kind], stays = n < Math.min(s.chosen[kind], s.paid.n[kind]);
  if (less && !stays) { p.next = kind; note(s, now, by, "seat later", uid, kind); return { ok: true, at: s.paid.end }; }
  if (n < s.paid.n[kind]) {
    if (left === undefined) return no("left");
    s.month.spare[from].push(leftOf(left));
    p.kind = kind; delete p.next;
    sit(s, p);
    if (!stays) s.chosen[from] -= 1;
    fit(s, now);
    if (isRead(p)) down(s, p);
    if (!less) told(s, p, "seat", now);
    note(s, now, by, "seat", uid, kind);
    return { ok: true, ...(stays ? { empty: from } : {}) };
  }
  s.bill.up = { uid, by, from, to: kind };
  const on = moves(s);
  return { ...no("seat"), need: { ...s.paid.n, [from]: s.paid.n[from] - 1, [kind]: s.paid.n[kind] + 1 }, next: counts((k) => s.chosen[k] + on[k] + (k === kind) - (k === from)) };
}
/** The fewest seats the team can have from the next bill on: the people's and the invites', and the smallest team's. (Its one Standard may have been made Premium.) */
const least = (s, now) => { const f = filled(s, now, true), c = want(s); return counts((k) => Math.max(f[k], Math.min(ONE[k], c[k]))); };
/**
 * HOW MANY SEATS THE TEAM HAS, decided by its admin (`seats`: { standard, premium } of the next bill). More than are paid for: "seat", those are paid for first
 * (`need`), and then this is asked again. Fewer: from the next bill on; until then they can be put back for nothing. Only empty ones go ("used": `kind` has
 * people or invites in it). A team that has ended pays for them when it is paid for again.
 */
export function setSeats(s, { by, seats, bought = false }, now) {
  const me = who(s, by);
  if (!can(me, "bill")) return no("role");
  if (s.free || !s.bill.sub) return no("none");
  if (!seats || typeof seats !== "object" || Object.keys(seats).some((k) => !SOLD.includes(k)) || SOLD.some((k) => !Number.isInteger(seats[k]) || seats[k] < 0)) return no("seats");
  roll(s, now);
  const was = want(s), low = least(s, now), n = counts((k) => (SOLD.includes(k) ? seats[k] : was[k])), on = moves(s), c = counts((k) => n[k] - on[k]), state = teamState(s, now), short = SOLD.find((k) => n[k] < low[k]);
  if (short) return filled(s, now, true)[short] > n[short] ? { ...no("used"), kind: short } : no("seats");
  const need = state === "ended" ? s.paid.n : counts((k) => Math.max(s.paid.n[k], c[k]));
  if (sum(n) < sum(ONE) || sum(n) > TEAM.max || sum(need) > TEAM.max) return no("seats");
  if (state !== "ended" && !covers(s.paid.n, c)) return state === "active" || state === "ending" ? { ...no("seat"), need, next: n } : no("owed");
  s.chosen = c;
  if (bought || KINDS.some((k) => n[k] !== was[k])) note(s, now, by, bought || sum(n) > sum(was) || state === "ended" ? "seats" : "seats later", "", seatWords(n));
  return { ok: true, at: state !== "ended" && !covers(c, s.paid.n) ? s.paid.end : 0 };
}
/** Handed over, to somebody on a Premium seat (each keeps their seat, so the bill stays as it is): the old Owner is Premium then. */
export function hand(s, { by, uid }, now) {
  const me = who(s, by), p = who(s, uid);
  if (!can(me, "bill") || !p || p === me) return no("role");
  if (!isPremium(p.kind)) return no("premium");
  const bar = handBar(s, p); if (bar) return bar;
  note(s, now, by, "handed over", uid);
  me.role = "member"; p.role = "owner";
  // (Everybody is told who reads now, and asked again; what they wrote before is not for the new Owner.)
  for (const x of active(s)) if (x !== p) askAgain(x);
  delete p.next; delete me.next; delete s.asks[p.uid];
  return { ok: true };
}
export function setTeam(s, { by, name, more, premiumSees }, now) {
  const me = who(s, by);
  if (!can(me, "run")) return no("role");
  const n = name === undefined ? s.name : cleanTeamName(name);
  if (!n) return no("name");
  if (more && typeof more === "object") {
    const cents = (v, was) => (v === undefined ? was : Number.isInteger(v) && v >= PLAN.packCents && v <= TEAM.packCapMax ? v : null);
    const cap = cents(more.cap, s.more.cap), each = cents(more.each, s.more.each);
    if (cap === null || each === null) return no("cap");
    const on = typeof more.on === "boolean" ? more.on : s.more.on;
    if (on !== s.more.on) note(s, now, by, on ? "packs on" : "packs off");
    s.more = { on, cap, each };
  }
  // (Premium seats may open Standard ones: everybody on one is asked first, and only what comes after their yes is open.)
  if (typeof premiumSees === "boolean" && premiumSees !== (s.premiumSees === true)) {
    s.premiumSees = premiumSees;
    if (premiumSees) for (const x of active(s)) { const y = yesOf(x, x.ver); if (x.role !== "owner" && isRead(x) && !(y && y.premium)) askAgain(x); }
    note(s, now, by, premiumSees ? "premium sees on" : "premium sees off");
  }
  if (name !== undefined) delete s.setup;
  if (n !== s.name) note(s, now, by, "renamed", "", n);
  s.name = n;
  return { ok: true };
}
/** "I agree". */
export function agree(s, { uid, ver }, now) {
  const p = who(s, uid);
  if (!p) return no("gone");
  // (A yes to an older question, or to none, is no yes.)
  if (p.role === "owner" || ver !== p.ver) return no("old");
  if (!agreedNow(p)) sayYes(s, p, now);
  return { ok: true };
}
const SITTING_MS = 10 * 60 * 1000;
/** Written down in the list of changes and, for what has a name (`chat`), where its person sees it (`opens`): once for a sitting, however long it is read on. */
function opened(s, me, p, chat, title, now) {
  const last = s.opens.findLast((o) => o.chat === chat && o.uid === p.uid && o.by === me.uid);
  if (last && now - last.last < SITTING_MS) last.last = now;
  else if (chat) s.opens = [...s.opens, { at: now, last: now, by: me.uid, uid: p.uid, chat, title: text(title, 120) }].slice(-OPENS_KEPT);
  const before = s.log.findLast((x) => x.what === "opened" && x.by === me.uid && x.to === p.uid);
  if (before && now - (before.last || before.at) < SITTING_MS) before.last = now;
  else { note(s, now, me.uid, "opened", p.uid); s.log.at(-1).last = now; }
}
/** THE ONE WAY IN to a teammate's work, whatever of it is asked for and from whichever page: both of them in the team now, and `mayRead`. → { me, p } or the refusal. */
function entry(s, by, uid) {
  const me = who(s, by), p = who(s, uid);
  return !me ? no("reader") : !p ? no("gone") : mayRead(s, me, p) ? { ok: true, me, p } : no("reader");
}
/**
 * SOMEBODY'S SEAT ABOUT TO BE OPENED, read only, by whoever may (`mayRead`): asked for every look at it, so somebody who has gone, on either side,
 * ends it there and then. Written down before anything is shown. → { place, vers: the yeses whose chats are open, from: since when Messages
 * are (0: not), hide: whose private chats with this person aren't for this reader }
 */
export function openSeat(s, { by, uid, talk = false }, now) {
  const e = entry(s, by, uid);
  if (!e.ok) return e;
  const { me, p } = e, from = talkFrom(s, me, p);
  if (talk && !from) return no("before");
  opened(s, me, p, talk ? "#" : "", "Messages", now);
  return { ok: true, place: p.place, vers: openVers(s, me, p), from, hide: me.role === "owner" ? [] : Object.values(s.people).filter((x) => x !== me && x !== p && !mayRead(s, me, x)).map((x) => x.uid) };
}
/**
 * A CHAT ABOUT TO BE READ by the Owner or a Premium seat: allowed or not and, if it is, written down first, where the person whose chat
 * it is can see it. `chatVer`: the yes the chat was made under (put on the chat when it was made); a chat from before has none.
 */
export function openChat(s, { by, uid, chat, chatVer, title }, now) {
  const e = entry(s, by, uid);
  if (!e.ok) return e;
  const { me, p } = e;
  if (!(chatVer > 0) || !opensTo(s, me, p, chatVer)) return no("before");
  opened(s, me, p, chat, title, now);
  return { ok: true, place: p.place };
}
/** Work done in a place: which chat, when. (Never its words.) */
export function did(s, { place, chat, kind, where }, now) {
  const p = active(s).find((x) => x.place === place);
  if (!p || !chat) return { ok: true };
  const c = p.chats.find((x) => x.id === chat) || { id: String(chat).slice(0, 60), first: now };
  Object.assign(c, { kind: kind === "mate" ? "mate" : "coder", where: where === "local" ? "local" : "cloud", at: now });
  p.chats = [c, ...p.chats.filter((x) => x !== c)].slice(0, CHATS_KEPT);
  return { ok: true };
}

/** THE SEATS OF THE NEXT BILL: those the admin decided on, with who goes to another kind then. (Never paid for yet: the smallest team's.) */
export const want = (s) => { if (!s.chosen) return atLeast(taken(s, true)); const t = taken(s), on = moves(s); return counts((k) => Math.max(s.chosen[k], t[k]) + on[k]); };
/**
 * Is the use of a seat that ends with this month used already, past the days gone by? Then its days left are not to come off another price. (Somebody
 * who goes to a smaller seat at the next bill counts too: theirs is one that ends.) A cent or so is nothing.
 */
export function spent(s, now) {
  const m = s.month, n = want(s), t = taken(s); if (!m || s.free) return false;
  if (KINDS.some((k) => isPremium(k) && moves(s)[k] < 0)) return true;
  const rest = Math.min(1, Math.max(0, (m.end - now) / (m.end - m.start)));
  return KINDS.reduce((a, k) => a + [...m.spare[k]].sort((x, y) => y - x).slice(Math.max(0, n[k] - t[k])).reduce((b, l) => b + Math.max(0, Math.floor(seatMonthOf(k) * rest) - l), 0), 0) > seatMonthOf("standard") / 100;
}
const given = (s, k) => !!s.month && (k.at >= s.month.start || (k.at >= (s.month.from || s.month.start) && s.month.kept.includes(k.uid)));
export const teamPacks = (s, now) => {
  const packs = s.bill.packs.filter((p) => (s.month ? given(s, p) : true) && !p.gone), open = s.bill.tries.filter((t) => t.kind === "pack" && t.until > now && !s.bill.packs.some((p) => p.session && p.session === t.session));
  const each = {};
  for (const p of packs) each[p.uid] = (each[p.uid] || 0) + p.cents;
  for (const t of open) each[t.uid] = (each[t.uid] || 0) + t.cents;
  return { all: Object.values(each).reduce((a, b) => a + b, 0), each };
};

/**
 * What the team's pages show. Everybody sees who is in it, who can read chats and which of theirs were opened. A Premium seat also sees who
 * works on what; the rest is the Owner's.
 */
export function view(s, { by }, now) {
  const me = who(s, by);
  if (!s.id || !me) return no("gone");
  roll(s, now);
  const state = teamState(s, now), boss = can(me, "run"), sees = can(me, "see"), owner = can(me, "bill"), spent = teamPacks(s, now), name = (uid) => nameOf(s.people[uid]) || "Someone who left", p = s.bill.sub, next = want(s), full = filled(s, now), have = s.paid && WORKS.has(state) ? s.paid.n : next;
  // (`seat`: it holds one. `came`: somebody with an invite from before that holds none was here, and found no seat.)
  const inv = (i) => ({ id: i.id, email: i.email, kind: i.kind, at: i.at, until: i.until, ...(i.seat || s.free ? {} : { seatless: true }), ...(i.came ? { came: i.came } : {}) });
  return {
    ok: true, id: s.id, name: s.name, logo: s.logo || 0, state, works: WORKS.has(state), me: { uid: me.uid, role: me.role, kind: me.kind, sees, agreed: agreedNow(me), ver: me.ver || 0, ...(s.asks[me.uid] ? { ask: s.asks[me.uid] } : {}) }, max: TEAM.max, readers: readers(s, me), premiumSees: s.premiumSees === true,
    people: active(s).map((x) => ({ uid: x.uid, name: nameOf(x), pic: x.pic || 0, does: x.does || "", email: x.email, role: x.role, kind: x.kind, joined: x.joined, ...(x.next && p ? { next: { kind: x.next, at: p.end } } : {}), ...(x.role === "owner" ? {} : { agreed: agreedNow(x) }), ...(sees ? { place: x.place, chats: x.chats, may: mayRead(s, me, x), open: openVers(s, me, x) } : {}), ...(boss ? { ask: asking(s, x, now) ? s.asks[x.uid].at : 0, packs: spent.each[x.uid] || 0 } : {}) })),
    // (Everybody sees when a chat of theirs was opened, and a reader what they opened; the Owner the whole list, without the other chats' names.)
    opens: s.opens.filter((o) => boss || o.uid === me.uid || o.by === me.uid).slice(-OPENS_SHOWN).reverse().map((o) => ({ at: o.at, by: name(o.by), who: name(o.uid), mine: o.uid === me.uid, ...(o.by === me.uid || o.uid === me.uid ? { title: o.title } : {}) })),
    ...(boss ? {
      invites: waiting(s, now).map(inv), late: s.invites.filter((i) => !i.used && !i.cancelled && i.until <= now).map(inv),
      left: Object.values(s.people).filter((x) => x.removed).map((x) => ({ uid: x.uid, name: nameOf(x), pic: x.pic || 0, email: x.email, removed: x.removed, place: x.place, kind: x.kind, pagesOpen: x.pagesOpen === true, chats: x.chats })),
      log: s.log.slice(-LOG_SHOWN).reverse().map((x) => ({ ...x, by: name(x.by), ...(x.to ? { to: Object.hasOwn(s.people, x.to) ? name(x.to) : x.to } : {}) })),
      count: active(s).length + waiting(s, now).length, more: { ...s.more, spent: spent.all },
      // (`have`: the seats there are now; `spare`: the empty ones; `next`: those of the next bill; `least`: how few those can be. Numbers of seats, no money.)
      // (`at`: from when they are fewer; `keep`: what to ask for to have as many as now after all.)
      ...(p && !s.free ? { seats: { have, spare: counts((k) => Math.max(0, have[k] - full[k])), next, least: least(s, now), ...(WORKS.has(state) && sum(next) < sum(have) ? { at: p.end, keep: ((on) => counts((k) => have[k] + on[k]))(moves(s)) } : {}) } } : {}),
    } : {}),
    ...(owner ? { bill: { every: p && p.every === "year" ? "year" : "month", next, paid: s.paid ? s.paid.n : null, cents: teamCents(s.paid ? s.paid.n : next, p && p.every), nextCents: teamCents(next, p && p.every), customer: !!s.bill.customer, ...(p ? { start: p.start, end: p.end, status: p.status, ...(p.stops ? { stops: true } : {}), graceUntil: (p.since || p.start) + TEAM.graceMs } : {}) } } : {}),
  };
}
/** What each place's own meter must hold (src/plan-ledger.mjs, "seat"): sent after every change, again and again without harm. */
export function seats(s, a, now) {
  roll(s, now);
  const p = s.bill.sub, gone = !!s.deleted;
  return { ok: true, free: s.free, seats: Object.values(s.people).filter((x) => !a.uid || x.uid === a.uid).map((x) => ({ uid: x.uid, place: x.place, on: on(x) && !gone, sub: p && on(x) && !gone ? { id: p.id, status: p.status, plan: "team", ...(p.since ? { since: p.since } : {}), ...(p.coming ? { coming: true } : {}), start: p.start, end: p.end, every: p.every } : null, full: seatMonthOf(x.kind), part: on(x) && !gone ? x.part || null : null, gifts: s.month ? s.bill.packs.filter((k) => k.uid === x.uid && given(s, k)).map((k) => ({ id: k.id, cents: k.cents, month: s.month.start, gone: !!k.gone })) : [] })) };
}

const clean = (c) => counts((k) => Math.max(0, Math.min(TEAM.max, Math.floor(Number(c && c[k]) || 0))));
/** Stripe's truth for the team, as plan-ledger.mjs `apply` takes an account's: an earlier reading never replaces a later one. */
export function applyBill(s, { seq, customer, sub, packs = [], prices }, now) {
  const b = s.bill;
  if (!b.customer || customer !== b.customer) return no("customer");
  if (!(seq > b.applied)) return { ok: true, old: true };
  b.applied = seq;
  if (prices && Object.keys(prices).length) b.prices = prices;
  // (Since when it is not paid: into the next month unpaid, it is still that day. As an account's own.)
  const was = b.sub, since = was && was.status === "past_due" ? was.since || was.start : sub && sub.start;
  if (sub && sub.start > 0 && sub.end > sub.start) b.sub = { id: String(sub.id), status: String(sub.status), ...(sub.stops ? { stops: true } : {}), ...(sub.status === "past_due" ? { since } : {}), ...(sub.coming ? { coming: true } : {}), start: sub.start, end: sub.end, every: sub.every === "year" ? "year" : "month", seats: clean(sub.seats), paid: clean(sub.paid), items: Object.fromEntries(KINDS.map((k) => [k, String((sub.items && sub.items[k]) || "")])) };
  else if (!sub && b.sub) b.sub = { ...b.sub, status: "ended" };
  const had = new Set(b.packs.map((p) => p.id));
  b.packs = packs.filter((p) => Object.hasOwn(s.people, String(p.uid)));
  for (const p of b.packs) if (!had.has(p.id) && !p.gone && who(s, p.uid)) { told(s, s.people[p.uid], "more", now); note(s, now, (ownerOf(s) || {}).uid, "gave more", p.uid, "$" + p.cents / 100); }
  roll(s, now);
  return { ok: true };
}
/**
 * A page to pay on about to be made: for the team, or a pack for a person. The same rules as an account's own (tryBuy; `form` too, and `n`: that
 * page looked at again). `picked`: the seats somebody chose to buy, more than those needed now; never fewer.
 */
export function buy(s, { by, kind, every = "", uid = "", cents = 0, back = "", form = false, n: again = 0, picked = null, until }, now) {
  const me = who(s, by), b = s.bill, key = (every || uid + ":" + cents) + (back ? ":" + back : "");
  if (!can(me, "bill")) return no("role");
  b.tries = b.tries.filter((t) => t.until > now);
  const state = teamState(s, now);
  if (kind === "team" && !["new", "ended"].includes(state)) return no("have");
  if (kind === "pack") {
    if (state !== "active" && state !== "ending") return no("plan");
    if (!who(s, uid)) return no("gone");
    if (!s.more.on) return no("off");
    if (!TEAM.give.includes(cents)) return no("amount");
  }
  const seatsNow = picked || want(s), size = JSON.stringify(seatsNow);
  if (!covers(seatsNow, want(s))) return no("seats");
  const same = b.tries.find((t) => (again ? t.n === again : !form && !t.form && t.kind === kind && t.key === key && t.seats === size && now - t.at < 15_000));
  if (same) return { ok: true, n: same.n, until: same.until, seats: seatsNow };
  b.tries = b.tries.filter((t) => !(t.kind === kind && (kind === "team" || t.uid === uid)));
  if (kind === "pack") { const x = teamPacks(s, now); if (x.all + cents > s.more.cap || (x.each[uid] || 0) + cents > s.more.each) return no("cap"); }
  b.buyN += 1;
  b.tries.push({ n: b.buyN, kind, key, uid, cents, seats: size, ...(form ? { form: true } : {}), at: now, until, session: "" });
  return { ok: true, n: b.buyN, until, seats: seatsNow };
}
/** The team's page open now on our own address, by its session: may it be for these seats? `done`: it is now (the payment service has them), so the try says so. */
export function retry(s, { by, session, every, picked, done = false }, now) {
  if (!can(who(s, by), "bill")) return no("role");
  if (!["new", "ended"].includes(teamState(s, now))) return no("have");
  const t = s.bill.tries.find((x) => x.form && x.kind === "team" && session && x.session === session && x.until > now);
  if (!t) return no("old");
  if (!covers(picked, want(s))) return no("seats");
  if (done) { t.key = every; t.seats = JSON.stringify(picked); }
  return { ok: true };
}
export function bought(s, { n: k, session }) { const b = s.bill, t = b.tries.find((x) => x.n === k); if (t) { if (session) t.session = session; else b.tries = b.tries.filter((x) => x !== t); } return { ok: true }; }

const OPS = {
  make, member, open: placeOpen, invite, again, cancel, look, accept, remove, freed, kind: setKind,
  seats_set: setSeats,
  // WHAT ONE OF THESE WOULD TAKE, with nothing changed. (`next`: the seats of the bill after it.)
  dry: (s, { op, ...a }, now) => { const x = structuredClone(s), f = { invite, again, kind: setKind, seats: setSeats }[op], r = f ? f(x, { ...a, left: 0 }, now) : no("op"); return r.ok ? { ...r, next: want(x) } : r; }, hand, set: setTeam, agree, chat: openChat, seat: openSeat, did, view, seats, apply: applyBill, buy, bought, retry,
  // "ASK FOR MORE": the Owner is told once a day at most (`tell`), and the person sees what came of it.
  ask: (s, { uid }, now) => { const p = who(s, uid), o = ownerOf(s); if (!p || p === o) return no("gone"); const a = s.asks[uid], tell = !a || now - a.at >= TEAM.askMs || (!!a.answer && a.answer !== "wait"); if (tell) s.asks[uid] = { at: now }; return { ok: true, tell, ask: s.asks[uid], owner: o.email, name: nameOf(p), team: s.name }; },
  wait: (s, { by, uid, until }, now) => { const p = who(s, uid); if (!can(who(s, by), "run")) return no("role"); if (!p || !asking(s, p, now)) return no("gone"); told(s, p, "wait", now); s.asks[uid].until = until > now && until < 8.64e15 ? when(until) : 0; return { ok: true }; },
  // THEIR OWN NAME, PICTURE AND WHAT THEY DO, as the team sees them (team-profile.mjs); the Owner can only take one away.
  profile: (s, a) => { const p = who(s, a.uid); if (!p) return no("gone"); p.name = text(a.name, 60); p.pic = when(a.pic); if (a.does !== undefined) p.does = text(a.does, 60); return { ok: true, does: p.does || "" }; },
  clear: (s, { by, uid, what }, now) => { const me = who(s, by), p = who(s, uid); if (!can(me, "run") || !p || p === me) return no("role"); if (what === "photo") p.pic = 0; else if (what === "name") { p.name = ""; p.does = ""; } else return no("gone"); note(s, now, by, what + " cleared", uid); return { ok: true, place: p.place }; },
  card: (s, { uid }) => { const p = !s.deleted && Object.hasOwn(s.people, String(uid)) ? s.people[uid] : null; return p ? { ok: true, place: p.place, card: card(p) } : no("gone"); },
  cards: (s) => ({ ok: true, cards: s.deleted ? [] : active(s).map(card) }),
  // (Is this person, by any account of theirs or by their address, in this team? Asked before they go into another: src/team-one.mjs.)
  has: (s, { uid = "", email = "" }) => ({ ok: true, has: !!s.id && !s.deleted && !draft(s) && active(s).some((p) => p.uid === uid || p.mail === uid || (p.sso && p.sso.uid === uid) || (!!email && p.email === cleanEmail(email))), name: s.name }),
  // (`at`: since when there is one, 0: none. -1 only asks whether `by` may.)
  logo: (s, { by, at }, now) => { if (!can(who(s, by), "run")) return no("role"); if (at >= 0) { s.logo = when(at); note(s, now, by, at ? "logo" : "logo gone"); } return { ok: true, logo: s.logo || 0 }; },
  began: (s) => { const f = draft(s) ? null : s.first; if (f) s.first = null; return { ok: true, invite: f || null }; },
  note: (s, a, now) => { note(s, now, a.by, String(a.what), "", a.detail); return { ok: true }; },
  // Deleted: every place shuts at once. For a while the Owner can bring it back; then what is in them is erased (src/team-routes.mjs),
  // one place at a time.
  undo: (s, { by }, now) => { const p = Object.hasOwn(s.people, String(by)) ? s.people[by] : null; if (!s.deleted || !p || p.role !== "owner") return no("role"); if (now >= s.deleted + TEAM.undoMs) return no("gone"); const renews = s.renews === true; s.deleted = 0; delete s.renews; note(s, now, by, "brought back"); return { ok: true, renews }; },
  over: (s, { by }) => { const p = Object.hasOwn(s.people, String(by)) ? s.people[by] : null; return { ok: true, id: s.id, name: s.name, owner: !!p && p.role === "owner", deleted: s.deleted, until: s.deleted ? s.deleted + TEAM.undoMs : 0, erased: !!s.deleted && Object.values(s.people).every((x) => x.erased) }; },
  // (`renews`: whether the plan was to go on when it was deleted. Brought back, one that was cancelled before stays cancelled.)
  drop: (s, { by, renews }, now) => { const me = who(s, by); if (!me || me.role !== "owner") return no("role"); s.deleted = now; s.renews = renews === true; note(s, now, by, "deleted"); return { ok: true }; },
  rest: (s, a, now) => { return s.deleted && now >= s.deleted + TEAM.undoMs ? { ok: true, places: Object.values(s.people).filter((x) => !x.erased).map((x) => ({ uid: x.uid, place: x.place })) } : no("role"); },
  erased: (s, { place }) => { const p = Object.values(s.people).find((x) => x.place === place); if (p && s.deleted) {
    Object.assign(p, { erased: 1, chats: [] });
    // (The last one: who they were goes too. What stays says only that there was a team, and that it is gone.)
    if (Object.values(s.people).every((x) => x.erased)) { for (const x of Object.values(s.people)) Object.assign(x, { name: "", email: "", pic: 0, does: "", yes: {} }); Object.assign(s, { name: "", invites: [], opens: [], log: [], asks: {}, first: null }); s.bill.mail = ""; }
  } return { ok: true }; },
  // (A team never paid for, whose person deletes their account: nothing of it stays.)
  forsake: (s, { by }) => { if (!s.id || s.deleted || !draft(s) || !Object.hasOwn(s.people, String(by))) return no("have"); const { bill } = s; Object.assign(s, freshTeam(), { bill: { ...bill, mail: "" }, first: null }); return { ok: true }; },
  // (A person deleted their own account: the team keeps the work, not who they were.)
  forget: (s, { uid }) => { const p = Object.hasOwn(s.people, String(uid)) ? s.people[uid] : null; if (p && (p.removed || s.deleted)) { const was = p.email; Object.assign(p, { name: "Someone who left", email: "", pic: 0, does: "" }); if (was) { s.invites = s.invites.filter((i) => i.email !== was); for (const x of s.log) if (x.to === was) x.to = p.uid; } } return { ok: true }; },
  who: (s, a, now) => { roll(s, now); return { ok: true, id: s.id, name: s.name, customer: s.bill.customer, mail: s.bill.mail || "", sub: s.bill.sub, state: teamState(s, now), deleted: s.deleted, want: want(s), paid: s.paid ? s.paid.n : null, spent: spent(s, now), owner: (ownerOf(s) || {}).uid || "", ownerMail: (ownerOf(s) || {}).email || "" }; },
  customer: (s, a) => { if (!s.bill.customer || (a.was && a.was === s.bill.customer)) Object.assign(s.bill, { customer: String(a.id || ""), mail: String(a.mail || "") }); return { ok: true, customer: s.bill.customer }; },
  // (A mark of the address the payment service was last told; not the address.)
  mail: (s, a) => { if (s.bill.customer && a.customer === s.bill.customer) s.bill.mail = String(a.mark || ""); return { ok: true }; },
  seq: (s) => ({ ok: true, seq: (s.bill.seq += 1), customer: s.bill.customer, prices: s.bill.prices || {} }),
  // (One change of the paid seats at a time.)
  lock: (s, a, now) => { if (s.bill.lock && now - s.bill.lock < 60_000 && !a.off) return no("busy"); s.bill.lock = a.off ? 0 : now; return { ok: true }; },
  // (For the team's Messages, src/messages-room.mjs: who is and was in it. `gone`: their account is deleted.)
  roster: (s) => ({ ok: true, id: s.id, name: s.name, deleted: s.deleted, until: s.deleted ? s.deleted + TEAM.undoMs : 0, people: Object.values(s.people).map((p) => ({ uid: p.uid, name: nameOf(p), role: p.role, place: p.place, pic: Number(p.pic) || 0, does: String(p.does || ""), on: on(p) && !s.deleted && !draft(s), gone: !p.email })) }),
  seen: (s, a) => { const b = s.bill, had = b.seen.includes(a.id); if (!had && a.keep) b.seen = [...b.seen, a.id].slice(-100); return { ok: true, had }; },
};

/** The Durable Object: { op, args } in, the answer out, one at a time. */
export class Team {
  constructor(state) { this.state = state; this.s = null; this.ready = null; }
  async load() {
    if (this.s) return;
    this.ready = this.ready || this.state.storage.get("s").then((x) => { this.s = this.s || (x ? { ...freshTeam(), ...x } : freshTeam()); }, (e) => { this.ready = null; throw e; });
    await this.ready;
  }
  async fetch(request) {
    const { op, args = {}, now = Date.now() } = await request.json();
    const f = Object.hasOwn(OPS, op) ? OPS[op] : Object.hasOwn(SECURE_OPS, op) ? SECURE_OPS[op] : null;
    if (!f) return Response.json(no("op"), { status: 400 });
    await this.load();
    const was = JSON.stringify(this.s), out = f(this.s, canon(this.s, args), now);
    if (JSON.stringify(this.s) === was) return Response.json(out);
    try { await this.state.storage.put("s", this.s); }
    catch (e) { this.s = null; this.ready = null; throw e; }
    return Response.json(out);
  }
}
/** Ask a team. Throws when it can't be reached (tried twice). */
export async function team(env, id, op, args = {}, now = Date.now()) {
  const ns = env.TEAM, body = JSON.stringify({ op, args, now });
  for (let i = 0; ; i++) {
    try {
      const r = await ns.get(ns.idFromName(bookOf(env, id))).fetch("https://team/", { method: "POST", body });
      if (!r.ok) throw new Error("team: " + r.status);
      return await r.json();
    } catch (e) { if (i) throw e; }
  }
}
