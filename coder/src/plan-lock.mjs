// AN ACCOUNT WITHOUT A PLAN (2026-12-31): it can look around, and nothing else. The page opens a card in place of doing something
// (public/plan-lock.js); this is the same rule on the server, asked once for every request a person's page or app makes.
//
// LOCKED: plans are on, and the account never had a plan, or its plan ended or was refunded. Everything it asks for that changes or
// starts something is refused with the same answer as at a limit (402, plan-meter.mjs stopBody), but for what is written down here:
// reading, its own settings, and taking things away or off. A new route is refused until it is put in this list.
// NOT LOCKED: any other state of a plan (each has its own words, and only new work is stopped), an account on the free list, and a
// team's place (the team's own rules: team-place.mjs).
//
// Never asked for a plain read, while plans are off, or for what the server does by itself: that work has no sign-in header, and
// what costs something in it is stopped by `gate`.
import { isPlace } from "./team-place.mjs";
import { plansMode } from "./plan-config.mjs";
import { askMay, stopResponse, downResponse } from "./plan-meter.mjs";

/** The two answers of a stop that mean "no plan": never one, or one that is over (a refunded one is over too). */
export const noPlan = (stop) => !!stop && (stop.which === "none" || stop.which === "ended");

/** What belongs to the account itself, whole: its settings, name and picture, notifications, reports to us, and leaving. */
const OWN = new Set(["account", "profile", "settings", "push", "feedback", "suggest-cards"]);
/** Parts of a chat that only end something, or note what was seen or already happened on the person's computer. */
const CHAT_OK = new Set(["stop", "seen", "signout", "local-save", "local-record"]);
/** Reads that begin a sign-in at another service. */
const BEGINS = (parts) => parts[0] === "github" && parts[1] === "start";

/** Said by a request that takes something away, turns it off or stops it: each word with the only values that mean that. */
const text = (v) => typeof v === "string" && v !== "", yes = (v) => v === true, no = (v) => v === false;
const AWAY = {
  remove: (v) => text(v) || yes(v), cancel: text, disconnect: text, pause: text, revokeInvite: text, stopChatReplies: text, // (each says which)
  paused: yes, pauseAll: yes, stopWake: yes, off: yes, disabled: yes, allOff: yes, clear: yes, drop: yes, seen: yes,
  on: no, enabled: no, public: no, liveShare: no, take: no,
  visibility: (v) => v === "private", role: (v) => v === "",
  action: (v) => v === "remove" || v === "pause", do: (v) => v === "end" || v === "forget" || v === "dismiss",
};
/** Said beside them: what it is about. */
const ABOUT = new Set(["id", "chat", "repo", "project", "trigger", "alert", "hook", "share", "kind", "for", "who", "tz"]);
/** Only takes something away: at least one such word, and not one word more than what it is about. */
export function takesAway(b) {
  if (!b || typeof b !== "object" || Array.isArray(b)) return false;
  const keys = Object.keys(b);
  // (A page's replies stopped. The same word with `on: false` starts them again.)
  if (text(b.pauseReplies)) return keys.every((k) => k === "pauseReplies" || k === "on") && b.on !== false;
  return keys.some((k) => Object.hasOwn(AWAY, k)) && keys.every((k) => (Object.hasOwn(AWAY, k) ? AWAY[k](b[k]) : ABOUT.has(k)));
}
const only = (b, ...keys) => !!b && typeof b === "object" && Object.keys(b).length > 0 && Object.keys(b).every((k) => keys.includes(k));
/** Pages: opened, their versions looked at, one's own link copied. (Asked for by POST.) */
const readsPage = (b) => only(b, "open") || only(b, "opened") || only(b, "versions") || only(b, "link") || only(b, "view", "version") || only(b, "source", "version");
/** What a page somebody made reads of its own data. */
const READS_OF_PAGE = new Set(["get", "list", "query", "version"]);
/** Something running in the background, stopped. */
const stopsRun = (b) => only(b, "id") || (only(b, "workflow", "stop", "stopAgent", "agent") && (b.stop === true || b.stopAgent === true));

/**
 * May this be asked without a plan? `parts`: the address after /api/coder/. `body()` → what was sent, read only when it decides.
 */
export async function freeWithoutPlan(method, parts, body) {
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return !BEGINS(parts);
  if (method === "DELETE" || OWN.has(parts[0])) return true;
  if (method !== "POST") return false;
  const [a, b, c] = parts, n = parts.length;
  if (a === "github" && b === "disconnect") return true;
  // (An invite to look at somebody's page, taken; "Not now" on a sign-in that ended.)
  if ((a === "invite" && n === 2) || (a === "connectors" && b === "ended" && n === 2)) return true;
  if (a === "projects" && n === 3 && CHAT_OK.has(c)) return true;
  // (A skill of one's own taken out of the Marketplace, or back before it is in it.)
  if ((a === "mate-skills" || a === "coder-skills") && (n === 3 || (n === 4 && b === "sent")) && ["take-back", "unlist"].includes(parts[n - 1])) return true;
  const sent = await body();
  if (takesAway(sent)) return true;
  if (a === "pages" || (a === "projects" && c === "pages")) return readsPage(sent);
  if (a === "page-cap") return !!sent && READS_OF_PAGE.has(sent.op);
  if (a === "projects" && c === "background") return stopsRun(sent);
  if (a === "projects" && c === "memfile") return !!sent && ["list", "read", "delete"].includes(sent.op);
  return false;
}

/** A request's words, small ones only (nothing that takes away is long), without using the request up. */
async function smallBody(request) {
  if (Number(request.headers.get("content-length")) > 20_000) return null;
  try { const t = await request.clone().text(); return t.length > 20_000 ? null : JSON.parse(t); } catch { return null; }
}

/** Is this account without a plan? null: no. Otherwise the answer to give: 402, or 503 when it can't be told (as `gate`). */
export async function withoutPlan(env, uid, email) {
  if (plansMode(env) !== "on" || !uid || isPlace(uid)) return null;
  const r = await askMay(env, uid, email);
  return r.down ? downResponse() : noPlan(r.stop) ? stopResponse(r.stop) : null;
}

/** Asked for every signed-in request before anything is done. null: go on. */
export async function planLock(env, user, request, parts) {
  if (plansMode(env) !== "on" || !user || isPlace(user.id) || request.headers.get("authorization") === null) return null;
  // (A file put on a page says so in the address; what is sent is the file.)
  const file = parts[0] === "page-cap" && new URL(request.url).searchParams.has("cap");
  if (await freeWithoutPlan(request.method, parts, () => (file ? null : smallBody(request)))) return null;
  return withoutPlan(env, user.id, user.email);
}
