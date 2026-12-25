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

/** SEATS ARE COUNTED BY KIND, the Owner's among them: { standard, premium, premium_plus }, the smallest first. */
export const KINDS = Object.freeze(PRICE.seats.map((x) => x.id));
/** Counts with every kind in them, each from `f(kind)`. */
export const counts = (f = () => 0) => Object.fromEntries(KINDS.map((k) => [k, f(k)]));
export const isPremium = (kind) => kind !== "standard" && KINDS.includes(kind);
/** The seats of a team with nobody but its Owner. */
export const ONE = Object.freeze(counts((k) => (k === PRICE.owner ? 1 : 0)));
export const covers = (have, need) => KINDS.every((k) => need[k] <= have[k]);
/** What a team with these seats pays, in cents before tax: a month, or a year. */
export const teamCents = (c, every = "month") => priceFor(KINDS.reduce((a, k) => a + (c[k] || 0) * seatBy(k).cents, 0), every);
export const seatCents = (kind, every = "month") => priceFor(seatBy(kind).cents, every);
