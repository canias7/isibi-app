// ONE TEAM (2026-12-25): who is in it, with what role, its invites, its paid seats and what its Owner may read. Each team has one
// Durable Object (Team, below), the only truth about it: two people accepting at once, a removal and a message sent at the same
// moment, or a bill's news and an invite reach it one after the other.
//
// A PERSON'S PLACE IN A TEAM IS AN ACCOUNT OF ITS OWN (src/team-place.mjs): `place`, an id no sign-in ever has. It is made once for
// a person and kept, so somebody who comes back finds their work there.
import { TEAM, KINDS, teamCents, seatCents } from "./team-config.mjs";
import { PLAN, seatBy, seatMonthOf } from "./plan-config.mjs";
import { LATE_NEWS_MS, addMonths } from "./plan-ledger.mjs";
import { SECURE_OPS, canon, gate, leave, handBar } from "./team-secure.mjs";

export const ROLES = Object.freeze(["owner", "admin", "member"]);
const LOG_KEPT = 500, LOG_SHOWN = 100, CHATS_KEPT = 30, OPENS_KEPT = 1000, OPENS_SHOWN = 200, INVITES_KEPT = 300;
const text = (v, max) => String(v || "").replace(/[\p{Cc}\p{Cf}]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, max);
export const cleanEmail = (v) => { const e = String(v || "").trim().toLowerCase(); return e.length <= 200 && /^[^\s@<>()[\]\\,;:"]+@[a-z0-9][a-z0-9.-]*\.[a-z]{2,63}$/.test(e) ? e : ""; };
export const cleanTeamName = (v) => text(v, 60);

export const freshTeam = () => ({ v: 1, id: "", name: "", at: 0, deleted: 0, free: false, people: {}, invites: [], wants: [], sent: { day: "", n: 0 }, opens: [], log: [], more: { on: false, cap: 10 * PLAN.packCents, each: 2 * PLAN.packCents }, asks: {}, bill: { customer: "", sub: null, packs: [], seq: 0, applied: 0, seen: [], buyN: 0, tries: [], up: null, lock: 0 }, paid: null, month: null, grantN: 0 });

const on = (p) => !!p && !p.removed;
export const active = (s) => Object.values(s.people).filter(on).sort((a, b) => a.joined - b.joined);
export const waiting = (s, now) => s.invites.filter((i) => !i.used && !i.cancelled && i.until > now);
const rank = (r) => 3 - ROLES.indexOf(r);

/** "free", "active", "ending", "past_due" (in its days of grace); or, read only: "new" (never paid), "unpaid", "stopped", "ended". */
export function teamState(s, now) {
  if (s.free) return "free";
  const p = s.bill.sub;
  if (!p) return "new";
  if (p.status === "disputed") return "stopped";
  if (p.status === "past_due") return now < p.start + TEAM.graceMs ? "past_due" : "unpaid";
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
export function taken(s, next = false) { const c = { standard: 0, premium: 0 }; for (const x of active(s)) c[(next && x.next) || x.kind] += 1; return c; }
/** Free seats kept for invites that may not add to the bill (an Admin's). */
export const kept = (s, now, kind, but = null) => waiting(s, now).filter((i) => !i.pay && i.kind === kind && i !== but).length;
/**
 * THE SEATS. `s.paid.n`: the seats paid for until the paid month or year ends, by kind (a seat somebody left is there for the next
 * person until then). `s.month`: this month's use: each person's part (`part`), and in `spare` what is left in the seats nobody
 * sits in. A new month starts with whole parts; a seat added in the middle of one holds the days left of it, and one made Premium
 * holds the difference for the days left, as the price does.
 */
export function roll(s, now) {
  const p = s.bill.sub;
  if (!p || s.free) return;
  const had = s.paid && s.paid.start === p.start ? s.paid.n : null, n = { ...p.paid }, m = useMonth(p, now), up = s.bill.up;
  s.paid = { start: p.start, end: p.end, n };
  // (A new paid month or year: who was to go to the other kind goes, if its seat is there.)
  if (!had) for (const x of active(s)) if (x.next && active(s).filter((y) => y.kind === x.next).length < n[x.next]) { x.kind = x.next; delete x.next; if (isRead(x)) down(x); }
  // (Somebody's seat made Premium: paid for just now.)
  let moved = null;
  if (had && up && n[up.to] === had[up.to] + 1 && n[up.from] === had[up.from] - 1) {
    const x = who(s, up.uid);
    if (x && x.kind === up.from) { x.kind = up.to; delete x.next; moved = x; note(s, now, up.by, "seat", x.uid, up.to); }
    s.bill.up = null;
  }
  if (!s.month || s.month.start !== m.start) {
    s.month = { ...m, spare: { standard: [], premium: [] } };
    const free = { ...n };
    for (const x of active(s)) { delete x.part; give(s, x, "whole", free[x.kind]-- > 0 ? seatMonthOf(x.kind) : 0); }
    for (const k of KINDS) for (let i = 0; i < free[k]; i++) s.month.spare[k].push(seatMonthOf(k));
    return;
  }
  s.month.end = m.end;
  if (!had) return;
  const share = Math.min(1, Math.max(0, (m.end - now) / (m.end - m.start)));
  if (moved) { give(s, moved, "add", Math.floor((seatMonthOf(up.to) - seatMonthOf(up.from)) * share)); return; }
  for (const k of KINDS) {
    for (let i = had[k]; i < n[k]; i++) s.month.spare[k].push(Math.floor(seatMonthOf(k) * share));
    if (n[k] < had[k]) s.month.spare[k] = s.month.spare[k].sort((a, b) => b - a).slice(0, n[k] - had[k]);
  }
}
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

/** THE LIST OF CHANGES, for the Owner and Admins: who did what to whom, when. */
const note = (s, now, by, what, to = "", detail = "") => { s.log = [...s.log, { at: now, by, what, ...(to ? { to } : {}), ...(detail ? { detail: String(detail).slice(0, 120) } : {}) }].slice(-LOG_KEPT); };
export const who = (s, uid) => (!s.deleted && Object.hasOwn(s.people, String(uid)) && on(s.people[uid]) ? s.people[uid] : null);
export const no = (why) => ({ ok: false, why });
/** May `by` do this to `to`? The Owner may to anyone else; an Admin only to Members. */
const over = (by, to) => !!by && !!to && by.uid !== to.uid && rank(by.role) > rank(to.role);
const runs = (by) => !!by && by.role !== "member";
export const ownerOf = (s) => Object.values(s.people).find((p) => p.role === "owner") || null;
const when = (v) => Math.max(0, Math.floor(Number(v) || 0));
/** What a teammate is shown of somebody. */
const card = (p) => ({ uid: p.uid, name: nameOf(p), role: p.role, does: p.does || "", pic: p.pic || 0, here: on(p) });
export const nameOf = (p) => (p ? p.name || p.email.split("@")[0] || "Someone who left" : "");
// WHO READS WHAT PEOPLE ASKED CODER AND MATE HERE. The Owner: everybody's. A Premium seat: that of people on Standard seats. Nobody
// else, whatever their role; and nobody the Owner's. Everybody but the Owner is told who, and says that they agree, before they write
// (`agreed`): each yes is kept with what it was a yes to (`yes[ver]`: which Owner, and whether Premium seats too), and a chat has the mark
// of the yes it was begun under. `ver` goes up, and they are asked again, when more people could read than they said yes to: down from a
// Premium seat, and another Owner. `std`: the first such number of their time on this Standard seat; what is older is not for Premium seats.
const reads = (p) => p.kind === "premium", isRead = (p) => p.kind === "standard";
const askAgain = (p) => { p.ver = (p.ver || 0) + 1; };
const down = (p) => { askAgain(p); p.std = p.ver; };
const yesOf = (p, ver) => (p.yes && Object.hasOwn(p.yes, String(ver)) ? p.yes[ver] : null);
const agreedNow = (p) => p.role === "owner" || !!yesOf(p, p.ver);
/** May `me` read `p`'s chats at all? */
const mayRead = (me, p) => me !== p && p.role !== "owner" && (me.role === "owner" || (reads(me) && isRead(p)));
/** …and one begun under this yes? */
const opensTo = (me, p, ver) => { const y = mayRead(me, p) && yesOf(p, ver); return !!y && (me.role === "owner" ? y.owner === me.uid : y.premium === true && ver >= (p.std || 1)); };
const openVers = (me, p) => Object.keys(p.yes || {}).map(Number).filter((v) => opensTo(me, p, v));
/** Who can read what `p` writes now, by name, the Owner first. */
const readers = (s, p) => active(s).filter((x) => mayRead(x, p)).sort((a, b) => rank(b.role) - rank(a.role)).map(nameOf);

/**
 * A NEW TEAM. Unless it is free it is a DRAFT until it is paid for: nobody is in it (`member`), it is in no list, and begun again it
 * is the same one with what was typed last. `invite`: who to invite the moment it starts (`began`).
 */
export function make(s, { id, uid, email, name, pic, team: called, place, free, invite: first = null }, now) {
  if (s.id && !(draft(s) && s.people[uid])) return no("have");
  const n = cleanTeamName(called);
  if (!n) return no("name");
  Object.assign(s, { id, name: n, at: now, free: free === true });
  s.first = first;
  s.people[uid] = { uid, email: cleanEmail(email), name: text(name, 60), pic: when(pic), role: "owner", kind: TEAM.ownerSeat, place: s.people[uid] ? s.people[uid].place : place, joined: now, removed: 0, chats: [] };
  return { ok: true };
}
const draft = (s) => !s.free && !s.bill.sub;
/** Who this is in the team, by their own account or by their place; asked before anything is done in the place. Null: not in it. */
export function member(s, { uid, place, how = null } = {}, now) {
  const p = !s.id || s.deleted || draft(s) ? null : uid ? who(s, uid) : active(s).find((x) => x.place === place);
  if (!p) return { ok: true, person: null };
  const state = teamState(s, now), agreed = agreedNow(p), stop = gate(s, p, how, now);
  return { ok: true, ...(stop ? { stop } : {}), person: { uid: p.uid, email: p.email, name: nameOf(p), pic: p.pic || 0, role: p.role, kind: p.kind, place: p.place, team: s.id, teamName: s.name, state, works: WORKS.has(state), agreed, askVer: agreed ? 0 : p.ver, readVer: p.role !== "owner" && agreed ? p.ver : 0, readers: readers(s, p), owner: nameOf(ownerOf(s)), people: active(s).length } };
}
/** Whether links and passes made for this place still work. (A former member's shared pages may be kept open by the team.) */
export function placeOpen(s, { place, shared } = {}) {
  if (!s.id || s.deleted || draft(s)) return { ok: true, open: false };
  const p = Object.values(s.people).find((x) => x.place === place);
  return { ok: true, open: !!p && (on(p) || (shared === true && p.pagesOpen === true)) };
}

/** `emails` invited at once, or none of them, each to a seat of `kind`. `hashes`: of each one's secret (the secret itself is never kept). */
export function invite(s, { by, emails, role, kind, hashes, ids }, now) {
  const me = who(s, by);
  if (!runs(me)) return no("role");
  if (role !== "member" && !(role === "admin" && me.role === "owner")) return no("role");
  if (!KINDS.includes(kind) || !seatBy(kind)) return no("kind");
  if (!WORKS.has(teamState(s, now))) return no("unpaid");
  roll(s, now);
  const list = [...new Set(emails)], there = new Set(active(s).map((p) => p.email)), inside = list.find((e) => there.has(e));
  if (!list.length || list.some((e) => cleanEmail(e) !== e)) return no("email");
  if (inside) return { ...no("inside"), email: inside };
  // (Somebody already invited gets a new link; the one before stops working.)
  const others = waiting(s, now).filter((i) => !list.includes(i.email));
  if (active(s).length + others.length + s.wants.filter((x) => !list.includes(x.email)).length + list.length > TEAM.max) return { ...no("full"), max: TEAM.max };
  // WHO MAY ADD TO THE BILL: the Owner alone; their invite is charged for when the person joins. An Admin fills seats that are paid for and
  // free; for more, the Owner is asked, and nothing is sent until their yes (`answer`).
  const pay = me.role === "owner";
  if (!pay && !s.free && taken(s)[kind] + others.filter((i) => !i.pay && i.kind === kind).length + list.length > s.paid.n[kind]) {
    s.wants = [...s.wants.filter((x) => !list.includes(x.email)), ...list.map((email, k) => ({ id: ids[k], email, kind, by: me.uid, at: now }))];
    const o = ownerOf(s);
    return { ok: true, asked: list, team: s.name, from: nameOf(me), owner: o.email, every: s.bill.sub.every };
  }
  const day = new Date(now).toISOString().slice(0, 10);
  if (s.sent.day !== day) s.sent = { day, n: 0 };
  if (s.sent.n + list.length > TEAM.invitesPerDay) return no("day");
  s.sent.n += list.length;
  s.invites = s.invites.filter((i) => i.used || !list.includes(i.email));
  s.wants = s.wants.filter((x) => !list.includes(x.email));
  list.forEach((e, k) => s.invites.push({ id: ids[k], hash: hashes[k], email: e, role, kind, pay, by: me.uid, at: now, until: now + TEAM.inviteMs }));
  s.invites = s.invites.slice(-INVITES_KEPT);
  for (const e of list) note(s, now, by, "invited", e, kind);
  return { ok: true, team: s.name, from: nameOf(me) };
}
/** Sent again: the same invite with a new link and its days from now; the link before stops working. */
export function again(s, { by, id, hash }, now) {
  const me = who(s, by), i = s.invites.find((x) => x.id === id && !x.used && !x.cancelled);
  if (!runs(me) || (i && i.role === "admin" && me.role !== "owner")) return no("role");
  if (!i) return no("gone");
  if (!WORKS.has(teamState(s, now))) return no("unpaid");
  if (i.until <= now && active(s).length + waiting(s, now).length >= TEAM.max) return { ...no("full"), max: TEAM.max };
  const day = new Date(now).toISOString().slice(0, 10);
  if (s.sent.day !== day) s.sent = { day, n: 0 };
  if (s.sent.n >= TEAM.invitesPerDay) return no("day");
  s.sent.n += 1;
  Object.assign(i, { hash, at: now, until: now + TEAM.inviteMs });
  return { ok: true, team: s.name, from: nameOf(me), email: i.email };
}
/** The Owner's answer to an Admin who wants to add somebody: yes makes it the Owner's own invite (`invite`), no takes it off. The Admin may take back their own. */
export function answer(s, { by, id, yes, hash }, now) {
  const me = who(s, by), w = s.wants.find((x) => x.id === id);
  if (!runs(me) || (me.role !== "owner" && (yes || (w && w.by !== by)))) return no("role");
  if (!w) return no("gone");
  if (yes) return { ...invite(s, { by, emails: [w.email], role: "member", kind: w.kind, hashes: [hash], ids: [w.id] }, now), email: w.email };
  s.wants = s.wants.filter((x) => x !== w);
  return { ok: true };
}
export function cancel(s, { by, id }, now) {
  const me = who(s, by), i = s.invites.find((x) => x.id === id && !x.used);
  if (!runs(me) || (i && i.role === "admin" && me.role !== "owner")) return no("role");
  if (i && !i.cancelled) { i.cancelled = now; note(s, now, by, "uninvited", i.email); }
  return { ok: true };
}
/** An invite looked at before it is accepted: only the person it was sent to is told what team it is. */
export function look(s, { hash, email }, now) {
  const i = hash && !s.deleted ? s.invites.find((x) => x.hash === hash) : null;
  if (!i || i.cancelled) return no("gone");
  if (i.used) return no("used");
  if (i.until <= now) return no("old");
  if (i.email !== cleanEmail(email)) return no("other");
  return { ok: true, team: { id: s.id, name: s.name, owner: nameOf(ownerOf(s)), from: nameOf(s.people[i.by]), role: i.role, kind: i.kind, readers: readers(s, { kind: i.kind, role: i.role }), people: active(s).length } };
}
export function accept(s, { hash, email, uid, name, pic, place }, now) {
  const i = hash ? s.invites.find((x) => x.hash === hash) : null, seen = look(s, { hash, email }, now);
  if (!seen.ok) { const p = who(s, uid); return i && i.used === uid && p ? { ok: true, already: true, place: p.place } : seen; }
  if (who(s, uid)) return no("inside");
  if (!WORKS.has(teamState(s, now))) return no("unpaid");
  roll(s, now);
  if (active(s).length >= TEAM.max) return { ...no("full"), max: TEAM.max };
  // (No free seat: one is paid for first, then this is asked again. An invite that may not add to the bill waits for a seat.)
  if (!s.free && taken(s)[i.kind] + (i.pay ? kept(s, now, i.kind, i) : 0) >= s.paid.n[i.kind]) return { ...no("seat"), ...(i.pay ? { need: { ...s.paid.n, [i.kind]: s.paid.n[i.kind] + 1 } } : {}) };
  const old = Object.hasOwn(s.people, uid) ? s.people[uid] : null;
  const p = { uid, email: i.email, name: text(name, 60) || (old && old.name) || "", pic: when(pic), ...(old && old.does ? { does: old.does } : {}), role: i.role, kind: i.kind, place: old ? old.place : place, joined: now, removed: 0, chats: (old && old.chats) || [], ...(old && old.ver ? { ver: old.ver, std: old.std, yes: old.yes } : {}) };
  asked(s, p, old);
  s.people[uid] = p;
  i.used = uid; i.usedAt = now;
  note(s, now, uid, "joined");
  sit(s, p);
  return { ok: true, place: p.place };
}
/** WHAT SOMEBODY WHO JUST CAME IN SAYS YES TO. Back again (`old`): their yes from before holds, if it was to the same people. */
export function asked(s, p, old) {
  const was = yesOf(p, p.ver);
  if (isRead(p) && !(old && isRead(old))) down(p); else if (!p.ver || !was || was.owner !== ownerOf(s).uid) askAgain(p);
}
/** Removed by the Owner or an Admin, or leaving by themselves. Their place shuts now; what they made stays with the team. */
export function remove(s, { by, uid, pages }, now) {
  const me = who(s, by), p = who(s, uid);
  if (!me) return no("role");
  if (!p) return no("gone");
  if (p.role === "owner") return no("owner");
  if (by !== uid && !over(me, p)) return no("role");
  Object.assign(p, { removed: now, role: "member", pagesOpen: by !== uid && pages === true });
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
const leftOf = (left) => Math.min(seatMonthOf("premium"), Math.max(0, Math.floor(Number(left) || 0)));
/**
 * ANOTHER KIND OF SEAT for somebody. More: at once, in a free Premium seat (`left`: what they had left goes back to the one they
 * leave), or "seat": it must be paid for first (what it takes is in `need`, and the move is made when it is paid: `roll`). Less:
 * from the end of what is paid. The Owner's seat is Premium, always.
 */
export function setKind(s, { by, uid, kind, left }, now) {
  const me = who(s, by), p = who(s, uid);
  if (!me || me.role !== "owner") return no("role");
  if (!p) return no("gone");
  if (p.role === "owner") return no("fixed");
  if (!KINDS.includes(kind) || !seatBy(kind)) return no("kind");
  if (!WORKS.has(teamState(s, now))) return no("unpaid");
  roll(s, now);
  if (p.kind === kind) { delete p.next; return { ok: true }; }
  if (s.free) { p.kind = kind; if (isRead(p)) down(p); note(s, now, by, "seat", uid, kind); return { ok: true }; }
  if (seatBy(kind).times < seatBy(p.kind).times) { p.next = kind; note(s, now, by, "seat later", uid, kind); return { ok: true, at: s.paid.end }; }
  const from = p.kind;
  if (taken(s)[kind] + kept(s, now, kind) < s.paid.n[kind]) {
    if (left === undefined) return no("left");
    s.month.spare[from].push(leftOf(left));
    p.kind = kind; delete p.next;
    sit(s, p);
    note(s, now, by, "seat", uid, kind);
    return { ok: true };
  }
  s.bill.up = { uid, by, from, to: kind };
  const next = taken(s, true); next[p.next || from] -= 1; next[kind] += 1;
  return { ...no("seat"), need: { ...s.paid.n, [from]: s.paid.n[from] - 1, [kind]: s.paid.n[kind] + 1 }, next };
}
export function setRole(s, { by, uid, role }, now) {
  const me = who(s, by), p = who(s, uid);
  if (!me || me.role !== "owner" || !p || p.role === "owner" || !["admin", "member"].includes(role)) return no("role");
  if (p.role !== role) note(s, now, by, "role", uid, role);
  p.role = role;
  return { ok: true };
}
/** Handed over, to an Admin: the old Owner is an Admin then. */
export function hand(s, { by, uid }, now) {
  const me = who(s, by), p = who(s, uid);
  if (!me || me.role !== "owner" || !p || p === me) return no("role");
  if (p.role !== "admin") return no("admin");
  const bar = handBar(s, p); if (bar) return bar;
  note(s, now, by, "handed over", uid);
  me.role = "admin"; p.role = "owner";
  // (The Owner's seat is Premium: a new Owner with a Standard one changes seats with the old. This month's use stays with each.)
  if (p.kind !== TEAM.ownerSeat) { me.kind = p.kind; p.kind = TEAM.ownerSeat; }
  // (Everybody is told who reads now, and asked again; what they wrote before is not for the new Owner.)
  for (const x of active(s)) if (x !== p) { if (x === me && isRead(x)) down(x); else askAgain(x); }
  delete p.next; delete me.next;
  return { ok: true };
}
export function setTeam(s, { by, name, more }, now) {
  const me = who(s, by);
  if (!me || me.role !== "owner") return no("role");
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
  if (!agreedNow(p)) p.yes = { ...p.yes, [ver]: { at: now, owner: ownerOf(s).uid, premium: isRead(p) } };
  return { ok: true };
}
/**
 * A CHAT ABOUT TO BE READ by the Owner or a Premium seat: allowed or not and, if it is, written down first, where the person whose chat
 * it is can see it. `chatVer`: the yes the chat was made under (put on the chat when it was made); a chat from before has none.
 */
export function openChat(s, { by, uid, chat, chatVer, title }, now) {
  const me = who(s, by), p = Object.hasOwn(s.people, String(uid)) ? s.people[uid] : null;
  if (!me) return no("reader");
  if (!p) return no("gone");
  if (!mayRead(me, p)) return no("reader");
  if (!(chatVer > 0) || !opensTo(me, p, chatVer)) return no("before");
  // (Read on in the same sitting, as it is written: one opening.)
  const last = s.opens.findLast((o) => o.chat === chat && o.uid === uid && o.by === me.uid);
  if (last && now - last.last < 10 * 60 * 1000) last.last = now;
  else s.opens = [...s.opens, { at: now, last: now, by: me.uid, uid, chat, title: text(title, 120) }].slice(-OPENS_KEPT);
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

/** The seats the bill should be for from the next month or year. */
export const want = (s) => taken(s, true);
export const teamPacks = (s, now) => {
  const from = s.month ? s.month.start : 0, packs = s.bill.packs.filter((p) => p.at >= from && !p.gone), open = s.bill.tries.filter((t) => t.kind === "pack" && t.until > now && !packs.some((p) => p.session && p.session === t.session));
  const each = {};
  for (const p of packs) each[p.uid] = (each[p.uid] || 0) + p.cents;
  for (const t of open) each[t.uid] = (each[t.uid] || 0) + PLAN.packCents;
  return { all: Object.values(each).reduce((a, b) => a + b, 0), each };
};

/**
 * What the team's pages show. Everybody sees who is in it, who can read chats and which of theirs were opened. A Premium seat also sees who
 * works on what; use, invites and the list of changes are the Owner's and the Admins', the bill the Owner's.
 */
export function view(s, { by }, now) {
  const me = who(s, by);
  if (!s.id || !me) return no("gone");
  roll(s, now);
  const state = teamState(s, now), boss = runs(me), sees = boss || reads(me), owner = me.role === "owner", spent = teamPacks(s, now), name = (uid) => nameOf(s.people[uid]) || "Someone who left", p = s.bill.sub, next = want(s);
  const inv = (i) => ({ id: i.id, email: i.email, role: i.role, kind: i.kind, at: i.at, until: i.until });
  return {
    ok: true, id: s.id, name: s.name, state, works: WORKS.has(state), me: { uid: me.uid, role: me.role, kind: me.kind, reads: reads(me), sees, agreed: agreedNow(me), ver: me.ver || 0 }, max: TEAM.max, readers: readers(s, me),
    people: active(s).map((x) => ({ uid: x.uid, name: nameOf(x), pic: x.pic || 0, does: x.does || "", email: x.email, role: x.role, kind: x.kind, joined: x.joined, ...(x.next && p ? { next: { kind: x.next, at: p.end } } : {}), ...(x.role === "owner" ? {} : { agreed: agreedNow(x) }), ...(sees ? { place: x.place, chats: x.chats, may: mayRead(me, x), open: openVers(me, x) } : {}), ...(boss ? { ask: s.asks[x.uid] || 0, packs: spent.each[x.uid] || 0 } : {}) })),
    // (Everybody sees when a chat of theirs was opened, and a reader what they opened; the Owner and Admins the whole list, without the other chats' names.)
    opens: s.opens.filter((o) => boss || o.uid === me.uid || o.by === me.uid).slice(-OPENS_SHOWN).reverse().map((o) => ({ at: o.at, by: name(o.by), who: name(o.uid), mine: o.uid === me.uid, ...(o.by === me.uid || o.uid === me.uid ? { title: o.title } : {}) })),
    ...(boss ? {
      wants: s.wants.map((x) => ({ id: x.id, email: x.email, kind: x.kind, at: x.at, by: name(x.by), mine: x.by === me.uid, cents: seatCents(x.kind, p && p.every) })),
      invites: waiting(s, now).map(inv), late: s.invites.filter((i) => !i.used && !i.cancelled && i.until <= now).map(inv),
      left: Object.values(s.people).filter((x) => x.removed).map((x) => ({ uid: x.uid, name: nameOf(x), pic: x.pic || 0, email: x.email, removed: x.removed, place: x.place, kind: x.kind, may: mayRead(me, x), open: openVers(me, x), pagesOpen: x.pagesOpen === true, chats: x.chats })),
      log: s.log.slice(-LOG_SHOWN).reverse().map((x) => ({ ...x, by: name(x.by), ...(x.to ? { to: Object.hasOwn(s.people, x.to) ? name(x.to) : x.to } : {}) })),
      count: active(s).length + waiting(s, now).length + s.wants.length, seats: taken(s), more: { ...s.more, spent: spent.all }, ...(s.paid ? { spare: Object.fromEntries(KINDS.map((k) => [k, Math.max(0, s.paid.n[k] - taken(s)[k] - kept(s, now, k))])) } : {}),
    } : {}),
    ...(owner ? { bill: { every: p && p.every === "year" ? "year" : "month", next, paid: s.paid ? s.paid.n : null, cents: teamCents(s.paid ? s.paid.n : next, p && p.every), nextCents: teamCents(next, p && p.every), customer: !!s.bill.customer, ...(p ? { start: p.start, end: p.end, status: p.status, graceUntil: p.start + TEAM.graceMs } : {}) } } : {}),
  };
}
/** What each place's own meter must hold (src/plan-ledger.mjs, "seat"): sent after every change, again and again without harm. */
export function seats(s, a, now) {
  roll(s, now);
  const p = s.bill.sub, gone = !!s.deleted;
  return { ok: true, free: s.free, seats: Object.values(s.people).filter((x) => !a.uid || x.uid === a.uid).map((x) => ({ uid: x.uid, place: x.place, on: on(x) && !gone, sub: p && on(x) && !gone ? { id: p.id, status: p.status, plan: "team", start: p.start, end: p.end, every: p.every } : null, full: seatMonthOf(x.kind), part: on(x) && !gone ? x.part || null : null, packs: s.bill.packs.filter((k) => k.uid === x.uid) })) };
}

const clean = (c) => ({ standard: Math.max(0, Math.min(TEAM.max, Math.floor(Number(c && c.standard) || 0))), premium: Math.max(1, Math.min(TEAM.max, Math.floor(Number(c && c.premium) || 0))) });
/** Stripe's truth for the team, as plan-ledger.mjs `apply` takes an account's: an earlier reading never replaces a later one. */
export function applyBill(s, { seq, customer, sub, packs = [] }, now) {
  const b = s.bill;
  if (!b.customer || customer !== b.customer) return no("customer");
  if (!(seq > b.applied)) return { ok: true, old: true };
  b.applied = seq;
  if (sub && sub.start > 0 && sub.end > sub.start) b.sub = { id: String(sub.id), status: String(sub.status), start: sub.start, end: sub.end, every: sub.every === "year" ? "year" : "month", seats: clean(sub.seats), paid: clean(sub.paid), items: { standard: String((sub.items && sub.items.standard) || ""), premium: String((sub.items && sub.items.premium) || "") } };
  else if (!sub && b.sub) b.sub = { ...b.sub, status: "ended" };
  b.packs = packs.filter((p) => Object.hasOwn(s.people, String(p.uid)));
  roll(s, now);
  return { ok: true };
}
/** A page to pay on about to be made: for the team, or a pack for a person. The same rules as an account's own (tryBuy). */
export function buy(s, { by, kind, every = "", uid = "", until }, now) {
  const me = who(s, by), b = s.bill, key = every || uid;
  if (!me || me.role !== "owner") return no("role");
  b.tries = b.tries.filter((t) => t.until > now);
  const state = teamState(s, now);
  if (kind === "team" && !["new", "ended"].includes(state)) return no("have");
  if (kind === "pack") {
    if (state !== "active" && state !== "ending") return no("plan");
    if (!who(s, uid)) return no("gone");
    if (!s.more.on) return no("off");
  }
  const seatsNow = want(s), size = JSON.stringify(seatsNow), same = b.tries.find((t) => t.kind === kind && t.key === key && t.seats === size && now - t.at < 15_000);
  if (same) return { ok: true, n: same.n, until: same.until, seats: seatsNow };
  b.tries = b.tries.filter((t) => !(t.kind === kind && (kind === "team" || t.uid === uid)));
  if (kind === "pack") { const x = teamPacks(s, now); if (x.all + PLAN.packCents > s.more.cap || (x.each[uid] || 0) + PLAN.packCents > s.more.each) return no("cap"); }
  b.buyN += 1;
  b.tries.push({ n: b.buyN, kind, key, uid, seats: size, at: now, until, session: "" });
  if (kind === "pack") delete s.asks[uid];
  return { ok: true, n: b.buyN, until, seats: seatsNow };
}
export function bought(s, { n: k, session }) { const b = s.bill, t = b.tries.find((x) => x.n === k); if (t) { if (session) t.session = session; else b.tries = b.tries.filter((x) => x !== t); } return { ok: true }; }

const OPS = {
  make, member, open: placeOpen, invite, answer, again, cancel, look, accept, remove, freed, kind: setKind, role: setRole, hand, set: setTeam, agree, chat: openChat, did, view, seats, apply: applyBill, buy, bought,
  ask: (s, { uid }, now) => { if (!who(s, uid)) return no("gone"); s.asks[uid] = now; return { ok: true }; },
  // THEIR OWN NAME, PICTURE AND WHAT THEY DO, as the team sees them (team-profile.mjs); an Admin can only take one away.
  profile: (s, a) => { const p = who(s, a.uid); if (!p) return no("gone"); p.name = text(a.name, 60); p.pic = when(a.pic); if (a.does !== undefined) p.does = text(a.does, 60); return { ok: true, does: p.does || "" }; },
  clear: (s, { by, uid, what }, now) => { const me = who(s, by), p = who(s, uid); if (!over(me, p)) return no("role"); if (what === "photo") p.pic = 0; else if (what === "name") { p.name = ""; p.does = ""; } else return no("gone"); note(s, now, by, what + " cleared", uid); return { ok: true, place: p.place }; },
  card: (s, { uid }) => { const p = !s.deleted && Object.hasOwn(s.people, String(uid)) ? s.people[uid] : null; return p ? { ok: true, place: p.place, card: card(p) } : no("gone"); },
  cards: (s) => ({ ok: true, cards: s.deleted ? [] : active(s).map(card) }),
  began: (s) => { const f = draft(s) ? null : s.first; if (f) s.first = null; return { ok: true, invite: f || null }; },
  note: (s, a, now) => { note(s, now, a.by, String(a.what), "", a.detail); return { ok: true }; },
  // Deleted: every place shuts at once. For a while the Owner can bring it back; then what is in them is erased (src/team-routes.mjs),
  // one place at a time.
  undo: (s, { by }, now) => { const p = Object.hasOwn(s.people, String(by)) ? s.people[by] : null; if (!s.deleted || !p || p.role !== "owner") return no("role"); if (now >= s.deleted + TEAM.undoMs) return no("gone"); s.deleted = 0; note(s, now, by, "brought back"); return { ok: true }; },
  over: (s, { by }) => { const p = Object.hasOwn(s.people, String(by)) ? s.people[by] : null; return { ok: true, id: s.id, name: s.name, owner: !!p && p.role === "owner", deleted: s.deleted, until: s.deleted ? s.deleted + TEAM.undoMs : 0, erased: !!s.deleted && Object.values(s.people).every((x) => x.erased) }; },
  drop: (s, { by }, now) => { const me = who(s, by); if (!me || me.role !== "owner") return no("role"); s.deleted = now; note(s, now, by, "deleted"); return { ok: true }; },
  rest: (s, a, now) => { return s.deleted && now >= s.deleted + TEAM.undoMs ? { ok: true, places: Object.values(s.people).filter((x) => !x.erased).map((x) => ({ uid: x.uid, place: x.place })) } : no("role"); },
  erased: (s, { place }) => { const p = Object.values(s.people).find((x) => x.place === place); if (p && s.deleted) p.erased = 1; return { ok: true }; },
  // (A person deleted their own account: the team keeps the work, not who they were.)
  forget: (s, { uid }) => { const p = Object.hasOwn(s.people, String(uid)) ? s.people[uid] : null; if (p && (p.removed || s.deleted)) Object.assign(p, { name: "Someone who left", email: "", pic: 0, does: "" }); return { ok: true }; },
  who: (s, a, now) => { roll(s, now); return { ok: true, id: s.id, name: s.name, customer: s.bill.customer, sub: s.bill.sub, state: teamState(s, now), deleted: s.deleted, want: want(s), paid: s.paid ? s.paid.n : null, owner: (ownerOf(s) || {}).uid || "" }; },
  customer: (s, a) => { if (!s.bill.customer) s.bill.customer = String(a.id || ""); return { ok: true, customer: s.bill.customer }; },
  seq: (s) => ({ ok: true, seq: (s.bill.seq += 1), customer: s.bill.customer }),
  // (One change of the paid seats at a time.)
  lock: (s, a, now) => { if (s.bill.lock && now - s.bill.lock < 60_000 && !a.off) return no("busy"); s.bill.lock = a.off ? 0 : now; return { ok: true }; },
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
      const r = await ns.get(ns.idFromName(String(id))).fetch("https://team/", { method: "POST", body });
      if (!r.ok) throw new Error("team: " + r.status);
      return await r.json();
    } catch (e) { if (i) throw e; }
  }
}
