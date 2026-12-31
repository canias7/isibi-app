// THE TEAM MEMBERSHIP (2026-12-25): its switch, prices, kinds of seat and size are beside the Personal plans' (plan-config.mjs: TEAM,
// teamsOn, canSellTeams); here is what only a team needs.
//
// Teams are SOLD only while they are on, plans are on and the payment account has the team's prices; until then only the accounts
// plans never limit (freeEmail) can make one, to try it.
import { canSellTeams, plansOn, priceFor, seatBy, teamsOn, TEAM as PRICE, PLAN } from "./plan-config.mjs";

export { teamsOn };
export const TEAM = Object.freeze({
  /** The most people in one team, its Owner and the invites that wait among them. */
  max: PRICE.maxPeople,
  /** The Owner's seat: the one a team starts with. */
  ownerSeat: PRICE.owner,
  /** Packs of more use, bought by the Owner for a person: the most a month the Owner may set, in cents. */
  packCapMax: 200000,
  /** What the Owner can give a person once, in cents: so many packs. */
  give: Object.freeze([1000, 2000, 5000, 10000]),
  /** "Ask for more" tells the Owner once in this long. */
  askMs: 24 * 60 * 60 * 1000,
  /** An invite can be used for this long. */
  inviteMs: 21 * 24 * 60 * 60 * 1000,
  /** Invites sent from one team a day (each can be an email to a stranger). */
  invitesPerDay: 120,
  /** After a renewal that wasn't paid a team goes on this long, then it is read only until it is paid. */
  graceMs: PLAN.graceDays * 24 * 60 * 60 * 1000,
  /** A deleted team can be brought back for this long; then everything in it is erased. */
  undoMs: 14 * 24 * 60 * 60 * 1000,
  /** Teams one account may own, and be in. */
  ownMax: 3, inMax: 10,
});
export const teamsSold = (env) => teamsOn(env) && plansOn(env) && canSellTeams(env);

/** SEATS ARE COUNTED BY KIND, the admin's among them: { standard, premium, premium_plus }, the smallest first. `SOLD`: the kinds somebody can be given now; another one is only in older records. */
export const SOLD = Object.freeze(PRICE.seats.map((x) => x.id));
export const KINDS = Object.freeze([...SOLD, ...PRICE.old.map((x) => x.id)]);
/** Counts with every kind in them, each from `f(kind)`. */
export const counts = (f = () => 0) => Object.fromEntries(KINDS.map((k) => [k, f(k)]));
export const isPremium = (kind) => kind !== "standard" && KINDS.includes(kind);
export const sum = (c) => KINDS.reduce((a, k) => a + (c[k] || 0), 0);
/** "3 Standard, 2 Premium". */
export const seatWords = (c) => [[c.standard, seatBy("standard").name], [sum(c) - c.standard, seatBy("premium").name]].filter(([n]) => n).map(([n, x]) => n + " " + x).join(", ");
/** The seats of the smallest team: its admin's, and one Standard. */
export const ONE = Object.freeze(counts((k) => PRICE.start[k] || 0));
/** Seats for these people, and never fewer than the smallest team's. (What a team begins with; from then on its admin decides how many: `chosen` in team-ledger.mjs.) */
export const atLeast = (c) => (sum(c) > 1 ? c : { ...c, standard: c.standard + ONE.standard });
/** The seats somebody picked to buy, from what the browser sent: every kind counted, or null. (`ONE` at least of each, and `TEAM.max` people in all.) */
export function picked(x) {
  if (!x || typeof x !== "object" || Array.isArray(x) || Object.keys(x).some((k) => !SOLD.includes(k)) || SOLD.some((k) => !Number.isInteger(x[k]))) return null;
  const c = counts((k) => x[k] || 0);
  return SOLD.every((k) => c[k] >= ONE[k]) && sum(c) <= TEAM.max ? c : null;
}
export const covers = (have, need) => KINDS.every((k) => need[k] <= have[k]);
/** What a team with these seats pays, in cents before tax: a month, or a year. */
export const teamCents = (c, every = "month") => priceFor(KINDS.reduce((a, k) => a + (c[k] || 0) * seatBy(k).cents, 0), every);
/** The seats for so many people on seats of `kind` beside the admin's, and the smallest team's at least. */
export const seatsFor = (kind, n) => counts((k) => Math.max(ONE[k], (k === kind ? n : 0) + (k === TEAM.ownerSeat ? 1 : 0)));
export const seatCents = (kind, every = "month") => priceFor(seatBy(kind).cents, every);
