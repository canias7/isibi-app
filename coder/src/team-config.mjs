// THE TEAM MEMBERSHIP (2026-12-25): its switch, prices, kinds of seat and size are beside the Personal plans' (plan-config.mjs: TEAM,
// teamsOn, canSellTeams); here is what only a team needs.
//
// Teams are SOLD only while they are on, plans are on and the payment account has the team's prices; until then only the accounts
// plans never limit (freeEmail) can make one, to try it.
import { canSellTeams, plansOn, priceFor, seatBy, teamsOn, TEAM as PRICE } from "./plan-config.mjs";

export { teamsOn };
export const TEAM = Object.freeze({
  /** The most people in one team, its Owner and the invites that wait among them. */
  max: PRICE.maxPeople,
  /** The Owner's seat: the one a team starts with. */
  ownerSeat: "premium",
  /** Packs of more use, bought by the Owner for a person: the most a month the Owner may set, in cents. */
  packCapMax: 200000,
  /** An invite can be used for this long. */
  inviteMs: 21 * 24 * 60 * 60 * 1000,
  /** Invites sent from one team a day (each can be an email to a stranger). */
  invitesPerDay: 120,
  /** After a renewal that wasn't paid a team goes on this long, then it is read only until it is paid. */
  graceMs: PRICE.graceDays * 24 * 60 * 60 * 1000,
  /** A deleted team can be brought back for this long; then everything in it is erased. */
  undoMs: 14 * 24 * 60 * 60 * 1000,
  /** Teams one account may own, and be in. */
  ownMax: 3, inMax: 10,
});
export const teamsSold = (env) => teamsOn(env) && plansOn(env) && canSellTeams(env);

/** SEATS ARE COUNTED BY KIND, the Owner's among them: { standard, premium }. */
export const KINDS = Object.freeze(["standard", "premium"]);
export const seatsAll = (c) => c.standard + c.premium;
export const covers = (have, need) => KINDS.every((k) => need[k] <= have[k]);
/** What a team with these seats pays, in cents before tax: a month, or a year. */
export const teamCents = (c, every = "month") => priceFor(PRICE.cents + (Math.max(1, c.premium) - 1) * seatBy("premium").cents + c.standard * seatBy("standard").cents, every);
export const seatCents = (kind, every = "month") => priceFor(seatBy(kind).cents, every);
