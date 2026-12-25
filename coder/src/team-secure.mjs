// A TEAM'S SECURITY (2026-12-25): what the team asks of its people besides being in it. Two-step sign-in for everyone, the company's
// own sign-in (SAML), its web domains, and the list of what happened. These are steps on the team's own record, run one at a time
// inside its Durable Object (src/team-ledger.mjs); nothing here reaches the network. The rules, checked by gate() on EVERY team call:
//
//   two-step for everyone   the person's account has a second step on, or they came in through the company (which asks for its own),
//                           unless the team wants both
//   company sign-in needed  this very session went through it in the last SSO_MS, except the way back in: the Owner and at most one
//                           more person, who must have a second step
//   a company session       opens this team and nothing else: never a Personal place, never another team (coder-auth.mjs, team-place.mjs)
//
// WHO IS WHO. A person has one record here and one place. `uid` is the account they joined with. `sso` is the company account pinned to
// them the first time they came in through the company: its account id and the company's own id for them (`sub`), so another person given
// the same address later is not them. `mail` is the email account of somebody who joined through the company. The accounts themselves
// are never joined: a Personal place belongs to the email account alone.
import { active, who, roll, sit, taken, kept, waiting, runs, over, ownerOf, no, nameOf, WORKS, teamState, cleanEmail } from "./team-ledger.mjs";
import { TEAM } from "./team-config.mjs";

export const HOUR_MS = 60 * 60 * 1000;
/** How long one company sign-in is good for; work that runs by itself goes on for WORK_MS after the last one. */
export const SSO_MS = 12 * HOUR_MS, WORK_MS = 7 * 24 * HOUR_MS;
/** A second step is taken off this long after it was asked, so its owner can say no first. */
export const RESET_MS = 24 * HOUR_MS;
export const DOMAINS_MAX = 10;
/** The seat of somebody who joins by themselves. */
export const JOIN_KIND = "standard";
const EVENTS_KEPT = 500, EVENTS_SHOWN = 200, PASSES_MAX = 20;

const fresh = () => ({ mfa: { on: false, also: false }, sso: { on: false, need: false, join: false, provider: "", kind: "", url: "", entity: "", host: "", ver: 0, tested: null, way: "", offAt: 0 }, domains: [], events: [], resets: {} });
const read = (s) => s.sec || fresh();
const write = (s) => (s.sec = s.sec || fresh());
const domainOf = (email) => String(email || "").split("@")[1] || "";
const okDomains = (c) => c.domains.filter((d) => d.ok).map((d) => d.name);
const isWay = (s, p) => p.role === "owner" || (!!read(s).sso.way && read(s).sso.way === p.uid);
const hasTwo = (p) => !!(p && p.two && (p.two.mail || p.two.sso));
/** Joined through the company, and no email account of theirs is known (`co`: the record is named by the company account). */
const companyOnly = (p) => !!p.co && !p.mail;
const accountOf = (p) => (p.co ? p.mail || "" : p.uid);

function note(s, k, now, { by = "", to = "", d = "" } = {}) {
  const c = write(s), last = c.events.findLast((e) => e.k === k && e.by === by && e.to === to && e.d === d);
  // (The same thing refused again and again is one line, with how often.)
  if (last && k.startsWith("no_") && now - last.at < HOUR_MS) { last.n = (last.n || 1) + 1; last.at = now; return; }
  c.events = [...c.events, { at: now, k, by, to, d: String(d).slice(0, 200) }].slice(-EVENTS_KEPT);
}

/** The one record any of a person's accounts names. */
export const aliasOf = (s, uid) => {
  if (typeof uid !== "string" || !uid || who(s, uid)) return uid;
  const p = active(s).find((x) => (x.sso && x.sso.uid === uid) || x.mail === uid);
  return p ? p.uid : uid;
};
/** Every step names people by their one record, whichever of their accounts asked. */
// (Not a company account on its way in, `sub`: which account came is the very thing asked then.)
export const canon = (s, a) => (a && s.id && !a.sub ? { ...a, ...(a.by ? { by: aliasOf(s, a.by) } : {}), ...(a.uid ? { uid: aliasOf(s, a.uid) } : {}) } : a || {});

const passOk = (p, sid, now) => !!sid && !!p.passes && Object.hasOwn(p.passes, sid) && p.passes[sid] > now;
/**
 * MAY THIS PERSON DO ANYTHING HERE NOW? "" (yes), or the word of what is missing (team-place.mjs PLACE_WORDS). `how`: what is known of
 * the session that asks: { uid, sid (hashed), two (a second step is on, and this session passed it), sso (null, or the provider the
 * session came from) }. Null: work that comes back by itself (a schedule), which goes by what its person did last.
 */
export function gate(s, p, how, now) {
  const c = read(s), S = c.sso, need = S.on && S.need;
  if (!how) {
    const lately = S.on && p.ssoAt > now - WORK_MS;
    if (need && !isWay(s, p) && !lately) return "sso";
    return c.mfa.on && !hasTwo(p) && !(lately && !c.mfa.also) ? "mfa" : "";
  }
  const kind = how.sso ? "sso" : "mail", was = p.two || {};
  if (was[kind] !== (how.two === true)) p.two = { ...was, [kind]: how.two === true };
  const pass = S.on && passOk(p, how.sid, now);
  if (how.sso) {
    if (!p.sso || p.sso.uid !== how.uid) return "gone";
    if (!S.on || how.sso !== S.provider) return "ssooff";
    if (!pass) return "sso";
  } else if (need && !pass) {
    if (!isWay(s, p)) return "sso";
    if (!how.two) return "mfa";
  }
  return c.mfa.on && !how.two && !(pass && !c.mfa.also) ? "mfa" : "";
}
/** Somebody went: their company sign-ins end now, and the same company person doesn't walk back in by themselves. */
export function leave(s, p) {
  if (p.sso) p.was = p.sso.sub;
  delete p.sso; delete p.mail; delete p.passes; delete p.ssoAt;
  if (s.sec) { delete s.sec.resets[p.uid]; if (s.sec.sso.way === p.uid) s.sec.sso.way = ""; }
}
/** The team may only be handed to somebody its own rules let in. */
export const handBar = (s, p) => { const c = read(s); return (c.mfa.on || (c.sso.on && c.sso.need)) && !hasTwo(p) ? { ...no("two"), name: nameOf(p) } : companyOnly(p) ? { ...no("mailless"), name: nameOf(p) } : null; };

// ── What the page shows ──
function view(s, { by }, now) {
  const me = who(s, by), c = read(s);
  if (!runs(me)) return no("role");
  const name = (uid) => (uid && s.people[uid] ? nameOf(s.people[uid]) : ""), oks = okDomains(c), { url: _u, provider, ...S } = c.sso;
  return {
    ok: true, id: s.id, name: s.name, me: { uid: me.uid, role: me.role, two: hasTwo(me) }, works: WORKS.has(teamState(s, now)),
    mfa: c.mfa, sso: { ...S, set: !!provider, tested: S.tested && S.tested.ver === S.ver ? { ...S.tested, by: name(S.tested.by) } : null, wayName: name(S.way) },
    domains: c.domains.map((d) => ({ name: d.name, token: d.token, ok: d.ok })),
    people: active(s).map((p) => ({ uid: p.uid, name: nameOf(p), email: p.email, role: p.role, two: hasTwo(p) ? true : p.two ? false : null, company: !!p.sso, last: p.ssoAt || 0, outside: !oks.includes(domainOf(p.email)), way: isWay(s, p), only: companyOnly(p), may: over(me, p), ...(c.resets[p.uid] ? { reset: { until: c.resets[p.uid].until, by: name(c.resets[p.uid].by) } } : {}) })),
    events: c.events.slice(-EVENTS_SHOWN).reverse().map((e) => ({ at: e.at, k: e.k, by: name(e.by), to: name(e.to), d: e.d, n: e.n || 1 })),
  };
}
/** What any member sees of it: what is asked of them, and whether their second step is about to be taken off. */
function mine(s, { uid }) {
  const p = who(s, uid), c = read(s), r = p && c.resets[p.uid];
  return p ? { ok: true, team: s.name, uid: p.uid, email: p.email, need: c.sso.on && c.sso.need && !isWay(s, p), on: c.sso.on, provider: c.sso.on ? c.sso.provider : "", mfa: c.mfa.on, ...(r ? { reset: { until: r.until, by: nameOf(s.people[r.by]) } } : {}) } : no("gone");
}

// ── Two-step sign-in for everyone ── An Admin can turn it on; only the Owner turns it off. The Owner has it first.
function setMfa(s, { by, on, also }, now) {
  const me = who(s, by), c = read(s), owner = ownerOf(s);
  if (!runs(me) || (me.role !== "owner" && (on === false || also === false))) return no("role");
  if (on === true && !c.mfa.on) {
    if (!hasTwo(owner)) return no(me === owner ? "two" : "ownertwo");
    if (!hasTwo(me)) return no("two");
  }
  const w = write(s);
  if (typeof on === "boolean" && on !== w.mfa.on) { w.mfa.on = on; note(s, on ? "mfa_on" : "mfa_off", now, { by: me.uid }); }
  if (typeof also === "boolean" && also !== w.mfa.also) { w.mfa.also = also; note(s, also ? "also_on" : "also_off", now, { by: me.uid }); }
  return { ok: true };
}
/**
 * SOMEBODY LOST THEIR SECOND STEP. An Admin may ask for a Member's, the Owner for anyone's but their own. It protects that person's
 * Personal place too, so it comes off only after RESET_MS; they are told at once and can stop it, and so does using it.
 */
function reset(s, { by, uid }, now) {
  const me = who(s, by), p = who(s, uid);
  if (!runs(me) || !over(me, p)) return no("role");
  if (!hasTwo(me)) return no("two");
  if (companyOnly(p)) return no("mailless");
  if (!hasTwo(p)) return no("none");
  const c = write(s);
  if (!c.resets[p.uid]) { c.resets[p.uid] = { at: now, until: now + RESET_MS, by: me.uid }; note(s, "reset_ask", now, { by: me.uid, to: p.uid }); }
  return { ok: true, until: c.resets[p.uid].until, account: accountOf(p), email: p.email, name: nameOf(p), from: nameOf(me), team: s.name };
}
function resetStop(s, { by, uid }, now) {
  const me = who(s, by), p = who(s, uid);
  if (!me || !p || (me !== p && !(runs(me) && over(me, p)))) return no("role");
  if (read(s).resets[p.uid]) { delete s.sec.resets[p.uid]; note(s, "reset_stop", now, { by: me.uid, to: p.uid }); }
  return { ok: true, account: accountOf(p) };
}
const resetDue = (s, { uid }, now) => { const p = who(s, uid), r = p && read(s).resets[p.uid]; return { ok: true, due: !!r && r.until <= now, open: !!r }; };
function resetDone(s, { uid }, now) {
  const p = who(s, uid);
  if (p && s.sec && s.sec.resets[p.uid]) { delete s.sec.resets[p.uid]; p.two = { ...p.two, mail: false }; note(s, "reset_done", now, { to: p.uid }); }
  return { ok: true };
}

// ── The company's web domains ── The claim that no other team has one is kept apart, by the domain's own name (below).
function domainAdd(s, { by, name, token }) {
  const me = who(s, by);
  if (!runs(me)) return no("role");
  const c = write(s), had = c.domains.find((d) => d.name === name);
  if (had) return { ok: true, domain: had };
  if (c.domains.length >= DOMAINS_MAX) return no("many");
  const d = { name, token, ok: 0 }; c.domains.push(d);
  return { ok: true, domain: d };
}
function domainOk(s, { by, name }, now) {
  const me = who(s, by), d = read(s).domains.find((x) => x.name === name);
  if (!runs(me) || !d) return no("role");
  if (!d.ok) { d.ok = now; note(s, "domain_ok", now, { by: me.uid, d: name }); }
  return { ok: true };
}
function domainDrop(s, { by, name }, now) {
  const me = who(s, by), c = read(s), d = c.domains.find((x) => x.name === name);
  if (!runs(me)) return no("role");
  if (!d) return { ok: true, had: false };
  if (c.sso.on && d.ok) { if (me.role !== "owner") return no("role"); if (okDomains(c).length < 2) return no("lastdomain"); }
  c.domains = c.domains.filter((x) => x !== d);
  if (d.ok) note(s, "domain_drop", now, { by: me.uid, d: name });
  return { ok: true, had: !!d.ok };
}
/** The domain's own object (named "domain:<name>"): the one team that has it. */
const claim = (s, { team, from }) => { if (s.id) return no("op"); if (!s.holder || s.holder === from || s.holder === team) s.holder = team; return { ok: s.holder === team, holder: s.holder }; };
const unclaim = (s, { team }) => { if (s.holder === team) s.holder = ""; return { ok: true }; };
const holder = (s) => ({ ok: true, holder: s.holder || "" });
/** Whether this team still has that domain (asked when another team proves it). */
const holds = (s, { name }) => ({ ok: true, holds: !!s.id && !s.deleted && okDomains(read(s)).includes(name) });

// ── The company's sign-in ── Admins set it up and try it while it is off. Turning it on, needing it, changing it while it is on,
// letting people join by themselves and taking it out are the Owner's: whoever runs the sign-in can come in as anyone in the company.
/** May `by` change the connection now, and what is there: { provider }. Asked before anything is made at the sign-in service. */
function ssoMay(s, { by }) {
  const me = who(s, by), c = read(s);
  if (!runs(me) || (c.sso.on && me.role !== "owner")) return no("role");
  if (!okDomains(c).length) return no("domain");
  return { ok: true, provider: c.sso.provider, on: c.sso.on };
}
function ssoSet(s, { by, provider, kind, url, entity, host }, now) {
  const may = ssoMay(s, { by });
  if (!may.ok) return may;
  const c = write(s), S = c.sso;
  // (On: only the same connection made new, such as a new certificate. Another one is a new set-up, tried again first.)
  if (S.on && provider !== S.provider) return no("on");
  if (provider !== S.provider) unpin(s);
  Object.assign(S, { provider, kind, url: String(url || "").slice(0, 2000), entity: String(entity || "").slice(0, 1024), host: String(host || "").slice(0, 253), ver: S.ver + 1, tested: null });
  note(s, "sso_set", now, { by: who(s, by).uid, d: S.host });
  return { ok: true };
}
/** (Company accounts stop existing with their connection; the people and their places stay, found again by their address.) */
const unpin = (s) => { for (const p of Object.values(s.people)) if (p.sso) { delete p.sso; delete p.passes; delete p.ssoAt; } };
/** Somebody starts the company's sign-in: signed out (by their address's domain), signed in (`uid`), or trying it out (`test`). */
function ssoDoor(s, { domain, uid, test }) {
  const c = read(s), S = c.sso, p = uid ? who(s, uid) : null;
  if (!s.id || s.deleted || !S.provider || (uid && !p)) return no("gone");
  if (test) return runs(p) && okDomains(c).length ? { ok: true, provider: S.provider, ver: S.ver } : no("role");
  if (!S.on || (domain && !okDomains(c).includes(domain))) return no("ssooff");
  return { ok: true, provider: S.provider, ver: S.ver, need: S.need };
}
function ssoTested(s, { uid, provider, ver, email }, now) {
  const p = who(s, uid), c = read(s), S = c.sso;
  if (!runs(p) || !S.provider || S.provider !== provider || S.ver !== ver) return no("old");
  if (!okDomains(c).includes(domainOf(email))) { note(s, "no_domain", now, { by: p.uid, d: domainOf(email) }); return no("domain"); }
  S.tested = { ver, at: now, by: p.uid, email };
  note(s, "sso_test", now, { by: p.uid });
  return { ok: true };
}
function ssoSwitch(s, { by, on, need, join, way }, now) {
  const me = who(s, by);
  if (!me || me.role !== "owner") return no("role");
  const c = read(s), S = c.sso, was = { ...S }, tested = !!S.tested && S.tested.ver === S.ver;
  const next = { on: typeof on === "boolean" ? on : S.on, need: typeof need === "boolean" ? need : S.need, join: typeof join === "boolean" ? join : S.join, way: typeof way === "string" ? way : S.way };
  if (!next.on) next.need = next.join = false;
  if (next.on && !was.on && !(S.provider && tested && okDomains(c).length)) return no("test");
  if (next.need && !was.need) { if (!tested) return no("test"); if (!hasTwo(me)) return no("two"); }
  if (next.way !== was.way && next.way) { const p = who(s, next.way); if (!p || p.role === "owner" || companyOnly(p)) return no("way"); if (!hasTwo(p)) return { ...no("waytwo"), name: nameOf(p) }; next.way = p.uid; }
  Object.assign(write(s).sso, next);
  if (was.on && !next.on) { s.sec.sso.offAt = now; for (const p of Object.values(s.people)) delete p.passes; }
  for (const k of ["on", "need", "join"]) if (next[k] !== was[k]) note(s, "sso_" + k + (next[k] ? "_1" : "_0"), now, { by: me.uid });
  if (next.way !== was.way) note(s, "sso_way", now, { by: me.uid, to: next.way });
  return { ok: true };
}
/** Taken out: whoever only ever came in through the company signs in with an email code from now on (ssoMail). */
function ssoDrop(s, { by }, now) {
  const me = who(s, by), S = read(s).sso;
  if (!me || (me.role !== "owner" && !(runs(me) && !S.on))) return no("role");
  if (!S.provider) return { ok: true, provider: "" };
  const provider = S.provider, offAt = S.on ? now : S.offAt;
  unpin(s);
  s.sec.sso = { ...fresh().sso, ver: S.ver, offAt };
  note(s, "sso_gone", now, { by: me.uid });
  return { ok: true, provider };
}

/**
 * SOMEBODY CAME IN THROUGH THE COMPANY. `uid`, `sub`, `email`: the company account, its own id for the person, and the address it gave,
 * all read from the sign-in service by the server. `sid`: the session that gets the pass. `link`: the { uid, email } already signed in
 * that asked for it, or null for a sign-in of its own.
 */
function ssoIn(s, { provider, uid, sub, email, sid, link, place, name }, now) {
  const c = read(s), S = c.sso, mail = cleanEmail(email);
  if (!s.id || s.deleted) return no("gone");
  if (!S.on || S.provider !== provider) return no("ssooff");
  const refuse = (why, to = "") => { note(s, "no_" + why, now, { to, d: mail || domainOf(email) }); return no(why); };
  // THE COMPANY SPEAKS ONLY FOR THE DOMAINS THIS TEAM PROVED.
  if (!mail || !sub || !uid || !okDomains(c).includes(domainOf(mail))) return refuse("domain");
  const people = active(s);
  let p = people.find((x) => x.sso && x.sso.uid === uid) || null;
  if (p ? p.sso.sub !== sub : people.some((x) => x.sso && x.sso.sub === sub)) return refuse("other", p ? p.uid : "");
  if (!p) { p = people.find((x) => x.email === mail) || null; if (p && p.sso) return refuse("other", p.uid); }
  if (link && link.uid !== uid) {
    // (Asked from an account already signed in: it must be the same person by address, and the one this team knows.)
    const mine = who(s, link.uid);
    if (cleanEmail(link.email) !== mail || (mine ? mine !== p : !p || !companyOnly(p))) return refuse("other", mine ? mine.uid : "");
    if (!mine) p.mail = link.uid;
  }
  if (p && !p.sso) { p.sso = { uid, sub, at: now }; note(s, "linked", now, { to: p.uid }); }
  if (!p) {
    const inv = s.invites.find((i) => i.email === mail && !i.used && !i.cancelled && i.until > now);
    const before = Object.values(s.people).filter((x) => x.removed && (x.was === sub || (x.email && x.email === mail)));
    if (!inv && before.length) return refuse("removed");
    if (!inv && !S.join) return refuse("invite");
    if (!WORKS.has(teamState(s, now))) return no("unpaid");
    roll(s, now);
    if (active(s).length + waiting(s, now).length + (inv ? 0 : 1) > TEAM.max) return refuse("full");
    // (Their seat, as when an invite is accepted: a free one, or one paid for first, which the Owner said yes to with the invite or
    // with "join by themselves". `need`: what to pay for.)
    const kind = inv ? inv.kind : JOIN_KIND, pay = inv ? inv.pay : true;
    if (!s.free && taken(s)[kind] + (pay ? kept(s, now, kind, inv) : 0) >= s.paid.n[kind]) return pay ? { ...no("seat"), need: { ...s.paid.n, [kind]: s.paid.n[kind] + 1 } } : refuse("seat");
    // (Asked back by an invite and the same person by the company's own id: their place is as they left it.)
    const old = before.find((x) => x.was === sub);
    // (Another person at the same company account before: their record and place stay apart, under a name of their own.)
    if (!old && Object.hasOwn(s.people, uid)) { const k = uid + "." + now; s.people[k] = { ...s.people[uid], uid: k }; }
    p = { uid: old ? old.uid : uid, ...(!old || old.co ? { co: true } : {}), email: mail, name: old ? old.name : String(name || "").replace(/[\p{Cc}\p{Cf}]+/gu, " ").trim().slice(0, 60), role: inv ? inv.role : "member", kind, place: old ? old.place : place, joined: now, removed: 0, chats: old ? old.chats : [], sso: { uid, sub, at: now } };
    s.people[p.uid] = p;
    if (inv) { inv.used = p.uid; inv.usedAt = now; }
    sit(s, p);
    note(s, "joined", now, { to: p.uid });
  }
  p.passes = Object.fromEntries([...Object.entries(p.passes || {}).filter(([, x]) => x > now), [sid, now + SSO_MS]].slice(-PASSES_MAX));
  p.ssoAt = now;
  return { ok: true, uid: p.uid, place: p.place, team: { id: s.id, name: s.name } };
}
/** A CODE SENT TO THEIR EMAIL, just now: somebody who only ever came in through the company, whose company sign-in is off again. */
function ssoMail(s, { account, email }, now) {
  const S = read(s).sso, mail = cleanEmail(email);
  if (!s.id || s.deleted || S.on || !mail || who(s, account)) return { ok: true };
  const p = active(s).find((x) => x.email === mail && companyOnly(x));
  if (!p) return { ok: true };
  p.mail = account; note(s, "mailed", now, { to: p.uid });
  return { ok: true, team: s.id };
}
/** The company gave somebody a new id or account: the Owner, or an Admin for a Member, lets the next one in be them. */
function ssoUnlink(s, { by, uid }, now) {
  const me = who(s, by), p = who(s, uid);
  if (!runs(me) || !p || (p !== me && !over(me, p)) || (p === me && me.role !== "owner")) return no("role");
  if (p.sso) { delete p.sso; delete p.passes; note(s, "unlink", now, { by: me.uid, to: p.uid }); }
  return { ok: true };
}

export const SECURE_OPS = {
  "sec.view": view, "sec.mine": mine, "sec.mfa": setMfa, "sec.reset": reset, "sec.resetStop": resetStop, "sec.resetDue": resetDue, "sec.resetDone": resetDone,
  "sec.domain": domainAdd, "sec.domainOk": domainOk, "sec.domainDrop": domainDrop, "sec.claim": claim, "sec.unclaim": unclaim, "sec.holder": holder, "sec.holds": holds,
  "sso.may": ssoMay, "sso.set": ssoSet, "sso.door": ssoDoor, "sso.tested": ssoTested, "sso.switch": ssoSwitch, "sso.drop": ssoDrop, "sso.in": ssoIn, "sso.mail": ssoMail, "sso.unlink": ssoUnlink,
};
