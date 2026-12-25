// THE TEAM MEMBERSHIP (2026-12-25): its prices, its size and the margin are beside the Personal plans' (plan-config.mjs, TEAM, MARGIN,
// YEAR_PAYS); here is what only a team needs.
//
// OFF UNTIL SWITCHED ON. The Worker variable CODER_TEAMS: "on", or anything else for off (no address answers, no screen shows it,
// the Plans page says "Coming soon"). Teams are SOLD only while plans are on too and the payment account's team prices are there;
// until then only the accounts plans never limit (freeEmail) can make one, to try it.
import { plansOn, pricesOf, priceFor, dollars, MARGIN, TEAM as PRICE } from "./plan-config.mjs";

export const TEAM = Object.freeze({
  /** A month of a team, in US cents before tax, with `included` people in it (1: its Owner); each person added; the most in one team, invites that wait among them. */
  cents: PRICE.cents, included: PRICE.people, personCents: PRICE.personCents, max: PRICE.maxPeople,
  /** Packs of more use, bought by the Owner for a person: the most a month the Owner may set, in cents. */
  packCapMax: 200000,
  /** An invite can be used for this long. */
  inviteMs: 7 * 24 * 60 * 60 * 1000,
  /** Invites sent from one team a day (each can be an email to a stranger). */
  invitesPerDay: 120,
  /** Teams one account may own, and be in. */
  ownMax: 3, inMax: 10,
});
/** The names of the team's prices in STRIPE_PRICES: the team with its Owner, and one more person; by the month, and by the year. */
export const TEAM_PRICES = Object.freeze(["team_month", "team_year", "person_month", "person_year"]);
export const teamsOn = (env) => !!(env && env.TEAM && env.CODER_BUCKET && String(env.CODER_TEAMS || "").trim().toLowerCase() === "on");
export const teamsSold = (env) => { if (!teamsOn(env) || !plansOn(env)) return false; const p = pricesOf(env); return TEAM_PRICES.every((k) => p[k]); };

/** The AI use a month's price holds. */
const holds = (cents) => Math.round(dollars(cents / 100) * (1 - MARGIN));
/** The parts of `seats` paid people for a whole month: the team's price for its Owner (split evenly, were more people in it), then each one more. */
export const partsOf = (seats) => Array.from({ length: seats }, (_, i) => (i < TEAM.included ? Math.floor(holds(TEAM.cents) / TEAM.included) : holds(TEAM.personCents)));
/** What a team of `people` pays, in cents: a month, or a year. */
export const teamCents = (people, every = "month") => priceFor(TEAM.cents + Math.max(0, people - TEAM.included) * TEAM.personCents, every);
