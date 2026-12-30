// PERSONAL AND THE TEAM, KEPT APART (2026-12-25). Everything Go Farther keeps is kept under an account's id: chats, Mates, files,
// memory, connectors, the Vault, schedules, settings, cloud computers, desktop sign-ins, the use meter. So a person's place in a
// team is AN ACCOUNT ID OF ITS OWN, and nothing of one place can turn up in the other: there is no list, key or machine they share.
//
//   a sign-in's id     Supabase's, a UUID version 4
//   a place's id       a UUID version 8: 48 bits of the team's id, then 74 random ones. Never a sign-in's, and says which team
//
// WHICH PLACE A CALL IS FOR is in the sign-in proof the page, the desktop app and the runner send with every call: `<proof>` is
// Personal, `<proof>~<team id>` is that team. It proves nothing by itself: after the sign-in is checked, the team is asked
// whether this person is in it now. If not, the call is refused (never answered from Personal instead).
//
// WHAT COMES BACK WITHOUT A SIGN-IN (a schedule, a webhook, a machine's pass, a link) carries the place's id, and asks the team too:
// placeStop in handleCoder, placeShut wherever a pass or a signed address is made or checked.
import { team } from "./team-ledger.mjs";
import { teamsOn, freeEmail } from "./plan-config.mjs";
import { accountBlocked, BLOCKED_WORDS } from "./coder-account-scope.mjs";

export const PLACE = /^([0-9a-f]{8})-([0-9a-f]{4})-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const TEAM_ID = /^[0-9a-f]{12}$/;
export const isPlace = (uid) => typeof uid === "string" && PLACE.test(uid);
export const teamOf = (uid) => { const m = PLACE.exec(String(uid || "")); return m ? m[1] + m[2] : ""; };
const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, "0")).join("");
/** Is this account never limited? (Not said of a place: its team decides that, whatever its person's email.) */
export const freeHere = (env, uid, email) => (isPlace(uid) ? undefined : freeEmail(env, email));
export const newTeamId = () => hex(6);
export function newPlace(teamId) {
  const r = hex(10);
  return teamId.slice(0, 8) + "-" + teamId.slice(8) + "-8" + r.slice(0, 3) + "-" + "89ab"[parseInt(r[3], 16) & 3] + r.slice(4, 7) + "-" + r.slice(7, 19);
}
/** `<proof>~<team id>` taken apart: { proof, team }. */
export function splitPlace(v) {
  const s = typeof v === "string" ? v : "", i = s.indexOf("~");
  return i < 0 ? { proof: s, team: "" } : { proof: s.slice(0, i), team: s.slice(i + 1) };
}

export const PLACE_WORDS = Object.freeze({
  gone: "You are not in this team any more. Your Personal place is as you left it.",
  off: "Teams are switched off just now. Your Personal place is as you left it.",
  agree: "Your team’s admin can view your work and messages in this team. Say that you agree before you write here.",
  unpaid: "This team is read only until its admin pays. Everything is still here, and you can save a copy of your work.",
  owner: "Your team’s admin looks after that.",
  view: "You are looking at a teammate’s place. Nothing can be changed there.",
  sso: "This team is opened with your company’s sign-in. Sign in there to go on.",
  ssooff: "Your company’s sign-in is switched off for this team. Sign in with a code sent to your email instead.",
  mfa: "This team asks everyone for two-step sign-in. Set it up to open the team. Your Personal place stays open.",
  blocked: BLOCKED_WORDS,
  personal: "You came in through your company, which opens your team only. For your Personal place, sign in with a code sent to your email.",
});
/** Why a call for a team's place is refused. Thrown where the caller expects a person, and answered in one place (worker.js wentWrong). */
export class PlaceStop extends Error {
  constructor(why, person = null) { super("place " + why); this.name = "PlaceStop"; this.why = Object.hasOwn(PLACE_WORDS, why) ? why : "gone"; this.person = person; }
}
/** (Not 401: this is no sign-out.) */
export const stopAnswer = (e) => new Response(JSON.stringify({ error: PLACE_WORDS[e.why], place: e.why, ...(e.why === "blocked" ? { blocked: true } : {}), ...(e.person ? { team: e.person.team, teamName: e.person.teamName, owner: e.person.owner, ...(e.why === "agree" ? { ver: e.person.askVer, readers: e.person.readers } : {}) } : {}) }), { status: 403, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** What a team may know of the session that asks (coder-auth.mjs puts it on the user, team-secure.mjs gate() reads it). Unknown: nothing passed. */
export async function sessionFacts(user) {
  const h = (user && user.how) || {};
  return { uid: String((user && user.id) || ""), sid: h.sid ? await sidHash(h.sid) : "", two: h.two === true, sso: typeof h.sso === "string" && h.sso ? h.sso : null };
}
/** (Only a hash of a session's id is kept in a team.) */
export const sidHash = async (sid) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("team-session:" + sid)))].map((b) => b.toString(16).padStart(2, "0")).join("");

/**
 * IS THIS PERSON IN THIS TEAM NOW? THE ONE CHECK every team call goes through: a page's or the app's call in the team's place
 * (enterPlace), the team's own pages (team-routes.mjs), and work that comes back by itself (placeStop). `who`: { uid } or { place }.
 * `how`: { user, request } where a person is asking just now, null for a schedule or a webhook. What a team asks of its people
 * besides being in it (how they signed in) is checked here too: throw a PlaceStop with a word of PLACE_WORDS.
 */
export async function memberNow(env, teamId, who, how = null) {
  if (!teamsOn(env)) throw new PlaceStop("off");
  if (!TEAM_ID.test(String(teamId || ""))) throw new PlaceStop("gone");
  const { person, stop } = await team(env, teamId, "member", { ...who, how: how ? await sessionFacts(how.user) : null });
  if (!person || person.team !== teamId || teamOf(person.place) !== teamId) throw new PlaceStop("gone");
  // (A blocked person's place is as blocked as they are, whichever account of theirs they come with. 2026-12-29.)
  if (await anyBlocked(env, [person.uid, person.place], how && how.user)) throw new PlaceStop("blocked");
  if (stop) throw new PlaceStop(stop, person);
  return person;
}

// (authUser asks whether the account is blocked, then handleCoder asks of everything that comes in, a schedule's and a webhook's too: the same
// person of the same call is not read twice.)
const CLEAR_MS = 5000, clearAt = new WeakMap();
export const seenClear = (user, now = Date.now()) => { clearAt.set(user, now); return user; };
const isClear = (user, uid) => !!user && user.id === uid && Date.now() - (clearAt.get(user) || 0) < CLEAR_MS;
/** Is any of these accounts blocked? */
async function anyBlocked(env, uids, user = null) {
  const ask = uids.filter((u) => !isClear(user, u));
  return (await Promise.all(ask.map((u) => accountBlocked(env, u)))).some(Boolean);
}

/** The signed-in person in one of their teams' places: the user everything below works with. Throws PlaceStop when they are not in it. */
export async function enterPlace(env, user, teamId, request = null) {
  const person = await memberNow(env, teamId, { uid: user.id }, { user, request });
  return { id: person.place, email: user.how && user.how.sso ? person.email : user.email, person: user.id, place: person };
}

/** Ending a sign-in of their own there: a connector's, one of its accounts', GitHub's. It is theirs, whether the team is paid for or they agreed to anything. 2026-12-30. */
const OWN_OUT = (method, parts) => (method === "DELETE" && parts[0] === "connectors" && !!parts[1] && (parts.length === 2 || (parts.length === 4 && parts[2] === "accounts"))) || (method === "POST" && parts[0] === "github" && parts[1] === "disconnect" && parts.length === 2);
/** What may still be done in a place where nothing new may be written: stopping what runs, and taking a copy. */
const STILL = (parts) => parts[0] === "projects" && parts.length === 3 && (parts[2] === "stop" || parts[2] === "seen");
/**
 * ASKED FOR EVERY CALL, whoever makes it: a person, a schedule, a webhook, GitHub, the host. Null: go on. Otherwise the
 * PlaceStop to answer with. Also puts the team's word on `user` when only the id was known.
 */
export async function placeStop(env, user, method, parts) {
  if (!user) return null;
  // (Their own Personal place: only whether they are blocked.)
  if (!isPlace(user.id)) return (await anyBlocked(env, [user.id], user)) ? new PlaceStop("blocked") : null;
  // (Asked again though authUser may just have: a schedule's call is made long after its person was looked at.)
  let person;
  try { person = await memberNow(env, teamOf(user.id), { place: user.id }); } catch (e) { if (e instanceof PlaceStop) return e; throw e; }
  user.place = person; user.person = person.uid;
  if (method === "GET" || method === "HEAD") return parts[2] === "local-setup" ? mayWrite(person) : null;
  // (Their own name and picture can be put there before they agree to who reads their chats.)
  return STILL(parts) || OWN_OUT(method, parts) || (parts[0] === "profile" && person.works) ? null : mayWrite(person);
}
/** May new work be written here? Null, or why not. */
export const mayWrite = (person) => (!person.works ? new PlaceStop("unpaid", person) : !person.agreed ? new PlaceStop("agree", person) : null);
/**
 * Whether what was signed for this account earlier is worth nothing now: "blocked" for a blocked one (nothing kept for it may be cleared away: it
 * can be opened again), true for a place that is shut, else false. One small read more than before.
 */
export async function placeShut(env, uid, { shared = false } = {}) {
  if (await accountBlocked(env, uid)) return "blocked";
  if (!isPlace(uid)) return false;
  if (!teamsOn(env)) return true;
  return !(await team(env, teamOf(uid), "open", { place: uid, shared })).open;
}
/** Where a page goes for this account's own list: "&at=<account>", and in a team's place whose it is ("&by=<person>"). "" without teams, or when nobody has that place now. */
export async function pageAt(env, uid) {
  if (!uid || !teamsOn(env)) return "";
  if (!isPlace(uid)) return "&at=" + encodeURIComponent(uid);
  const { person } = await team(env, teamOf(uid), "member", { place: uid }).catch(() => ({}));
  return person ? "&at=" + uid + "&by=" + encodeURIComponent(person.uid) : "";
}
/** The same for a "<uid>/<chat>" name. */
export const chatShut = (env, chat) => placeShut(env, String(chat || "").split("/")[0]);
