// THE PAGE'S SIDE OF PEOPLE'S SKILLS IN THE MARKETPLACE (2026-12-30). One set of addresses for a Mate's skills and for Coder's: below, /mate-skills stands
// for /coder-skills too. All of it answers "not found", and the lists look as they did, until the Worker's setting SKILL_SUBMIT is "on"
// (submitOn in skill-market.mjs, which keeps everything; mate-skills.mjs and coder-skills-page.mjs hand their requests here).
//
// IN THE LIST, GET /mate-skills, beside what was there:
//   skills[]     one's own that was sent has `sent`: { id: "cs-…", state, reason, live, adds, sentAt, changed }
//                  state    "review" In review · "changes" Needs changes · "refused" Not approved · "market" In the Marketplace · "down" Taken down
//                  reason   what we wrote, for the last three but "market"
//                  live     an approved version is in the Marketplace (also while a newer one is in review)
//                  adds     how many people added it;   changed   the skill is not what was sent any more
//                a copy of somebody's has `from`, `by`, and `update: true` when a newer version was approved
//   market[]     ours and people's: { id, name, when, about?, by, category, adds, week, at, updatedAt, added, featured?, mine?, reviewed? }
//                `about`, `featured`, `mine` (made by this person) and `reviewed: true` only on people's
//   categories   [{ id, name }];   submit  { can, why, by }: whether this person can send one now, why not, and the maker's name used last
//   sent[]       the ones whose skill was deleted from the list and that are still in the Marketplace: { name, …the same as `sent` }
//
// ONE'S OWN SKILL, by its id in the list (or "sent/cs-…" when it isn't in the list any more, for the last two):
//   GET  /mate-skills/<id>/check       looked through before sending: { ok, found: [{ says, part, file?, name?, line, from, to }] }: passwords and personal
//                                      details; [] is "No passwords or personal details found". { error } when it can't be sent as it is (a script…)
//   POST /mate-skills/<id>/submit      { name, about, category, by, mine: true } → { ok, sent, already? }. Again after a change: the same address
//   POST /mate-skills/<id>/take-back   the version in review, or answered, is taken back; a live one stays → { ok, sent: null | {…} }
//   POST /mate-skills/<id>/unlist      out of the Marketplace, with a newer version that waits → { ok, sent: null }
//   GET  /mate-skills/<id>             with `sent` as in the list, and `about`, `by`, `category`, `name` as they were sent
//
// IN THE MARKETPLACE:
//   GET  /mate-skills/market/<id>            { skill } with its text and files;   GET …/files/<file>   a file
//   POST /mate-skills/market/<id>/add        a copy in one's own list → { ok, skill, already? }
//   POST /mate-skills/market/<id>/report     { why, details } → { ok, already? }: one for each person and skill
//   POST /mate-skills/<copy>/update          the newer version, in place of the copy. { over: true } when the person changed theirs → else 409 { edited: true }
//
// In a team only the sending is off (it says so). Errors are { error } in words to show, with `field` when it is one of the form's.
import { accountBlocked, BLOCKED_WORDS } from "./coder-account-scope.mjs";
import { bodyUpTo } from "./host-cloud.mjs";
import { fail, fileOut, readAdds, sendFile } from "./mate-skills.mjs";
import { typeOf } from "./mate-skill-read.mjs";
import { CATEGORIES, IN_TEAM, MARKET_ID, given, givenFile, lookFirst, ownCards, readItem, readLive, reportSkill, sendNo, sendSkill, submitOn, takeBack, unlist } from "./skill-market.mjs";

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const say = (r, more = {}) => { const { status = 400, ...rest } = r; return r.error ? json(rest, status) : json({ ok: true, ...more }); };
const none = () => json({ error: "not found" }, 404), method = () => json({ error: "method" }, 405);
const STATE = { review: "review", changes: "changes", refused: "refused", live: "market", down: "down" };

/** What the page is told about one that was sent, or null when nothing is out there. */
export const sentOut = (c, adds, changed = false) => (c && STATE[c.state] ? { id: c.id, state: STATE[c.state], reason: c.reason || "", live: c.live, adds: (adds[c.id] || {}).adds || 0, sentAt: c.sentAt || c.liveAt || 0, changed } : null);
const personOut = (id, x, adds, mine, added) => ({ id, name: x.name, when: x.when, about: x.about, by: x.by, category: x.category, adds: (adds[id] || {}).adds || 0, week: (adds[id] || {}).week || 0, at: x.at, updatedAt: x.updatedAt, added, featured: x.featured === true, mine, reviewed: true });
const me = (user) => user.person || user.id;

/**
 * What the list says more, or null when it is off. `skills`: the person's rows; `has`: [{ id, from, hash }], the copies; `names`: { me }.
 * → { sent(id), update(id), market: [people's rows], more: { categories, submit, sent } }
 */
export async function listMore(env, bucket, user, side, { has, adds, own, who, now }) {
  if (!submitOn(env)) return null;
  const [cards, live, why] = await Promise.all([user.place ? [] : ownCards(bucket, user.id), readLive(bucket), sendNo(bucket, user)]);
  const mine = new Map(cards.filter((c) => c.for === side && c.source).map((c) => [c.source, c])), from = new Map(has.map((h) => [h.from, h])), copies = new Map(has.map((h) => [h.id, h])), last = cards.filter((c) => c.by).sort((a, b) => b.updatedAt - a.updatedAt)[0];
  const rows = Object.entries(live).filter(([, x]) => x.for === side).map(([id, x]) => personOut(id, x, adds, x.uid === me(user), from.has(id))).sort((a, b) => b.featured - a.featured || b.adds - a.adds || b.at - a.at);
  return {
    sent: (id) => { const c = mine.get(id); return c && own.has(id) ? sentOut(c, adds, !!(c.sentAt || c.liveAt) && own.get(id) > (c.sentAt || c.liveAt)) : null; }, update: (id) => { const h = copies.get(id), x = h && live[h.from]; return !!x && !!h.hash && x.hash !== h.hash; }, market: rows,
    more: { categories: CATEGORIES[side], submit: { can: !why, why, by: (last && last.by) || (who.me === "you" ? "" : who.me) }, sent: cards.filter((c) => c.for === side && !own.has(c.source) && c.live).map((c) => ({ name: c.name, ...sentOut(c, adds) })) },
  };
}
/** The same for one opened skill of one's own: its `sent`, with what was sent beside it. */
export async function openMore(env, bucket, user, side, own, now) {
  if (!submitOn(env) || user.place) return {}; const c = (await ownCards(bucket, user.id)).find((x) => x.for === side && x.source === own.source); if (!c) return {};
  const r = await readItem(bucket, user.id, c.id), v = r && (r.wait || r.live || r.down), s = v ? sentOut(c, await readAdds(bucket, now)) : null; if (!s) return {};
  const same = v.name === own.name && v.when === own.when && v.text === own.text && v.files.map((f) => f.name + f.size + f.sha256).join() === own.files.map((f) => f.name + f.size + f.sha256).join();
  return { sent: { ...s, changed: !same, name: v.name, about: v.about, by: v.by, category: v.category } };
}

/** The addresses under /market for people's skills, and "report" for ours too. `ours`: one of ours by its id, or null. null: not one of these. */
export async function marketAddresses({ request, env, bucket, user, side, parts, now, ours = null, added = async () => new Set(), add }) {
  const id = parts[2] || "", what = parts[3] || "", m = request.method; if (!submitOn(env) || (!ours && !MARKET_ID.test(id)) || (ours && what !== "report")) return null;
  const g = ours ? null : await given(bucket, id, side); if (!ours && !g) return json({ error: "That skill isn’t in the Marketplace any more." }, 404);
  if (parts.length === 4 && what === "report") { if (m !== "POST") return method(); const b = await bodyOf(request); if (b.error) return say(b); const r = await reportSkill(bucket, user, ours || g, b.v, now); return say(r, r.already ? { already: true } : {}); }
  if (parts.length === 4 && what === "add") { if (m !== "POST") return method(); return add(g); }
  if (parts.length === 5 && what === "files") { if (m !== "GET") return method(); const f = g.files.find((x) => x.id === parts[4]), b = f ? await givenFile(bucket, g, f) : null; return b ? sendFile(f.name, typeOf(f.name), b) : json({ error: "That file isn’t there any more." }, 404); }
  if (parts.length !== 3) return none(); if (m !== "GET") return method();
  return json({ ok: true, skill: { ...personOut(id, g, await readAdds(bucket, now), g.uid === me(user), (await added()).has(id)), text: g.text, files: g.files.map(fileOut) } });
}
async function bodyOf(request) { const b = await bodyUpTo(request, 20_000); if (!b) return fail("That is too long.", 413); try { const v = JSON.parse(new TextDecoder().decode(b)); if (v && typeof v === "object" && !Array.isArray(v)) return { v }; } catch { /* said below */ } return fail("That could not be read. Try again."); }

const OWN = new Set(["check", "submit", "take-back", "unlist"]);
/**
 * One's own skill's addresses, and those of one that is only in the Marketplace now (/sent/cs-…). null: not one of these.
 * `own`: { source, name, when, text, files, theirs? } as it is in the list, or null; `bytes(f)`: a file's. `theirs`: somebody else made it.
 */
export async function ownAddresses({ request, env, bucket, user, side, parts, now, own, bytes, check }) {
  const lost = parts[1] === "sent", what = parts[lost ? 3 : 2] || ""; if (!submitOn(env) || parts.length !== (lost ? 4 : 3) || !OWN.has(what)) return null;
  if (request.method !== (what === "check" ? "GET" : "POST")) return method(); if (user.place) return json({ error: IN_TEAM }, 409);
  const uid = user.id, o = lost ? null : await own(), gone = () => json({ error: "That skill isn’t there any more." }, 404); if (!lost && !o) return gone();
  if (what === "take-back" || what === "unlist") {
    const c = lost ? { id: parts[2] } : (await ownCards(bucket, uid)).find((x) => x.for === side && x.source === o.source); if (!c || !MARKET_ID.test(c.id)) return gone();
    const r = await (what === "unlist" ? unlist : takeBack)(bucket, uid, c.id, now); if (!r) return gone(); return json({ ok: true, sent: r.live ? sentOut({ id: r.id, state: "live", live: true, liveAt: r.live.approvedAt }, await readAdds(bucket, now)) : r.down ? sentOut({ id: r.id, state: "down", reason: r.down.reason, live: false }, {}) : null });
  }
  if (lost) return none(); if (o.theirs) return json({ error: "Only a skill you made yourself can be sent. This one was made by somebody else." }, 409);
  // (Asked again here, whatever let the request in: a blocked account sends nothing.)
  if (await accountBlocked(env, uid)) return json({ error: BLOCKED_WORDS }, 403); const why = await sendNo(bucket, user); if (why) return json({ error: why }, 403);
  const b = what === "submit" ? await bodyOf(request) : { v: {} }; if (b.error) return say(b);
  const files = []; let all = 0; for (const f of o.files) { all += f.size; if (all > 30 * 1024 * 1024) return json({ error: "These files are too big together for the Marketplace.", field: "files" }, 413); const x = await bytes(f); if (!x) return json({ error: "“" + f.name + "” isn’t there any more. Take it off, or add it again.", field: "files" }, 409); files.push({ name: f.name, bytes: x }); }
  if (what === "check") { const r = await lookFirst(bucket, side, uid, o, files, { now, check }); return say(r, r.error ? {} : { found: r.found }); }
  const r = await sendSkill(bucket, side, uid, o, files, b.v, { now, check }); return say(r, r.error ? {} : { sent: sentOut({ id: r.item.id, state: "review", live: !!r.item.live, sentAt: r.item.wait.at }, await readAdds(bucket, now)), ...(r.already ? { already: true } : {}) });
}

