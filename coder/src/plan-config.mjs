// THE MEMBERSHIPS' NUMBERS, ALL IN THIS ONE PLACE (2026-12-25): the plans, their prices, what is included, the
// limits and the packs. Change them here only; the page, the Worker, the Privacy and Terms pages and the tests all read them from here.
//
// OFF UNTIL SWITCHED ON. The Worker variable CODER_PLANS says which:
//   "off" (or nothing)  as if this did not exist: nothing is counted, nobody is limited, no screen shows it.
//   "count"             every AI call's cost is counted quietly for its account; still nobody is limited and no screen shows it.
//   "on"                plans: using the AI needs one; the limits, the screens and the payments. It also needs the payment account's keys
//                       (NEEDS below); while one of them is missing, "on" does what "count" does, so nobody is locked out of
//                       a product they can't buy.
import { emailsOf, EVERYONE } from "./coder-open.mjs";

/** Money inside the meter is whole "ticks", the unit the AI provider bills in: 10,000,000,000 to a dollar. */
export const TICKS = 10_000_000_000;
export const dollars = (n) => Math.round(n * TICKS);

export const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * WHAT WE ADD to what the AI costs us (0.5: a dollar of use is sold for $1.50; since 2026-12-30), and, worked out from it, WHAT WE KEEP of a price
 * as a share of it (a third): the rest is the AI use it holds, so a $20 plan holds $13.33 of use at cost. The same for plans, seats and packs. By the
 * year a person pays ten months for twelve, so there we add less (25% on a plan). Counts from each person's next month (plan-ledger.mjs) and for packs bought after it.
 */
export const MARKUP = 0.5;
export const MARGIN = MARKUP / (1 + MARKUP);
/** PAID BY THE YEAR: this many months' price for twelve months. (The page works out "Save 17%" from it.) The use is given month by month all the same. */
export const YEAR_PAYS = 10;
export const yearSave = () => Math.round((1 - YEAR_PAYS / 12) * 100);

/**
 * THE PERSONAL PLANS, smallest first. They have the same features; ONLY THE USE CHANGES: nothing else in the code may ask which plan
 * somebody has. `cents`: a month, before tax. `times`: the use, as so many times the first plan's. `id` never changes (it is in the
 * records); the names and the numbers may. The prices at the payment service must be the same (STRIPE_PRICES).
 */
export const PLANS = Object.freeze([
  { id: "pro", name: "Pro", cents: 2000, times: 1, head: "For everyday work", about: "Coder and your Mates together.", use: "Usage for everyday work" },
  { id: "max", name: "Max", cents: 10000, times: 5, head: "For heavy work", about: "When you use it most of the day.", best: true },
  { id: "ultra", name: "Ultra", cents: 20000, times: 10, head: "For all day, every day", about: "When you never want to stop." },
  { id: "ultramax", name: "Ultra Max", cents: 50000, times: 25, head: "For the biggest projects", about: "When you run many things at once." },
].map(Object.freeze));
/** What every plan gives, the same for all, in the order its card lists it ([the name in bold, the rest]). Only what is really there. */
export const GIVES = Object.freeze([["Coder", "builds and fixes your apps"], ["Mates", "do tasks for you"]]);
/**
 * THE TEAM PLAN. Its seats, the smallest first: Standard holds the use of Pro, Premium that of Max. `cents`: a month for one person; `times`:
 * the use, as so many times the first personal plan's. `owner`: the seat of whoever makes the team, its admin. `start`: the seats the smallest
 * team pays for: the admin's and one Standard. `maxPeople`: the admin included; more than that is Custom. `old`: kinds no longer sold; a
 * record that has one goes on as it is (its price's name stays in STRIPE_PRICES while a team pays it). Whether a team can be
 * made: teamsOn below (until then its card says "Coming soon" and shows only its prices).
 * `endsPersonal`: whoever pays for a team and has a personal plan has that ended then, and what is left of it credited (false: both go on,
 * paid apart).
 * `gives`: what its card lists then; `strong`: the one in bold.
 */
export const TEAM = Object.freeze({
  owner: "premium", start: Object.freeze({ standard: 1, premium: 1 }), maxPeople: 100, endsPersonal: false,
  seats: Object.freeze([{ id: "standard", name: "Standard", cents: 2500, times: 1 }, { id: "premium", name: "Premium", cents: 12500, times: 5 }].map(Object.freeze)),
  old: Object.freeze([{ id: "premium_plus", name: "Premium", cents: 20000, times: 10 }].map(Object.freeze)),
  strong: "Secure workspace with SAML SSO and MFA",
  gives: Object.freeze(["Everything in Personal for each person", "Secure workspace with SAML SSO and MFA", "See who is working and on what", "Invite and remove people", "Shared plugins, skills and permissions"]),
});
export const seatBy = (id) => [...TEAM.seats, ...TEAM.old].find((x) => x.id === id) || null;
/** What the smallest team pays, in cents before tax. */
export const teamStart = (every = "month") => priceFor(TEAM.seats.reduce((a, x) => a + (TEAM.start[x.id] || 0) * x.cents, 0), every);

export const EVERY = Object.freeze(["month", "year"]);
export const planBy = (id) => PLANS.find((p) => p.id === id) || null;
/** A price in cents for a month or a year. */
export const priceFor = (cents, every) => (every === "year" ? cents * YEAR_PAYS : cents);
export const priceOf = (id, every) => priceFor(planBy(id).cents, every);
/** The AI use one month of a plan (or of a team's seat) holds, and a pack: to the cent. */
const holds = (cents, margin) => dollars(Math.round(cents * (1 - margin)) / 100);
export const seatMonthOf = (id, margin = MARGIN) => holds(seatBy(id).times * PLANS[0].cents, margin);
export const monthOf = (id, margin = MARGIN) => holds((planBy(id) || PLANS[0]).times * PLANS[0].cents, margin);
export const packOf = (margin = MARGIN) => holds(PLAN.packCents, margin);
/** From one plan and way of paying to another: "same"; "now" (more use, or the same by the year: the difference is paid at once); "later" (less, or by the month again: from the end of what is paid). */
export function moveOf(from, to) {
  if (from.plan === to.plan && from.every === to.every) return "same";
  const up = planBy(to.plan).times - planBy(from.plan).times;
  return up >= 0 && !(from.every === "year" && to.every === "month") ? "now" : "later";
}

/** The limits and the packs: the same for every plan. */
export const PLAN = Object.freeze({
  /** A pack of more use: what it costs. Packs don't end. */
  packCents: 1000,
  /** The most a person may set as their monthly spending on packs. */
  packCapMax: 20000,
  /** The small notice shows from here. */
  noticeAt: 0.8,
  /** Days a plan goes on after a renewal that wasn't paid, and the most use it gives in them (whatever the plan: nobody has paid for it yet). */
  graceDays: 14,
  graceMost: dollars(5),
  /** A new month whose payment is still on its way (it is taken about an hour after the month starts) gives graceMost, or this share of it when that is more; for this long at most, so that news that is lost stops nobody. */
  soonShare: 0.1,
  soonMs: 6 * 60 * 60 * 1000,
  /** What was already working when a limit is reached may finish: for this long, and for at most this much more. */
  finishMs: 30 * 60 * 1000,
  finishOver: dollars(0.5),
  /** Answers being written side by side may together cost, at their longest, what is left and this much more; the next one waits for one of them to end. */
  sideOver: dollars(7),
  /** An answer is over by then: one nobody closed no longer keeps the others waiting. */
  answerMs: 30 * 60 * 1000,
});

/**
 * What the payment account gives (values are never in the code). STRIPE_PRICES holds the ids of its prices, by name, in one line:
 * pro_month=price_…, pro_year=price_…, max_month=…, max_year=…, ultra_month=…, ultra_year=…, ultramax_month=…, ultramax_year=…, pack=price_…
 */
export const NEEDS = Object.freeze(["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICES"]);
export const PRICE_NAMES = Object.freeze([...PLANS.flatMap((p) => EVERY.map((e) => p.id + "_" + e)), "pack"]);
/** The Team plan's, in the same line: team_standard_month, team_standard_year, team_premium_month, team_premium_year. Not needed until a team can be made. */
export const teamPriceNames = () => TEAM.seats.flatMap((x) => EVERY.map((e) => "team_" + x.id + "_" + e));
/** Teams are switched on (the Worker variable CODER_TEAMS: "on"; anything else is off: no address answers and no screen shows them). */
export const teamsOn = (env) => !!(env && env.TEAM && env.CODER_BUCKET && word(env, "CODER_TEAMS").toLowerCase() === "on");
export const canSellTeams = (env) => { const p = pricesOf(env); return teamsOn(env) && canSell(env) && teamPriceNames().every((n) => p[n]); };
export function pricesOf(env) {
  const out = {};
  for (const x of word(env, "STRIPE_PRICES").split(/[\s,]+/)) { const m = /^([a-z_]{1,40})=(price_\w{1,100})$/.exec(x); if (m) out[m[1]] = m[2]; }
  return out;
}

const word = (env, k) => String((env && env[k]) || "").trim();
/**
 * THE MAIN SITE'S TRIAL WITH STRIPE'S FAKE MONEY (2026-12-30; CODER_PLAN_TRIAL "on"): plans and teams work as they will, but only with a test key,
 * so no real money can move. What is bought then is kept under names of its own (`bookOf`), so with the trial over everybody starts with no plan, and
 * Stripe's test side, which test.gofarther.dev uses too, never gives one site the other's customer or page (`onceOf`: the marks that stop a repeat).
 */
export const planTrial = (env) => word(env, "CODER_PLAN_TRIAL").toLowerCase() === "on";
export const bookOf = (env, id) => (planTrial(env) ? "trial:" : "") + String(id);
export const onceOf = (env, once) => (planTrial(env) ? "trial-" : "") + once;
/** Everything the payment account must give is there. (In the trial a real key is as good as none.) */
export const canSell = (env) => { const p = pricesOf(env); return NEEDS.every((k) => word(env, k)) && PRICE_NAMES.every((n) => p[n]) && (!planTrial(env) || /^(?:sk|rk)_test_/.test(word(env, "STRIPE_SECRET_KEY"))); };
/** "off", "count" or "on" (see above). */
export function plansMode(env) {
  const w = word(env, "CODER_PLANS").toLowerCase();
  if ((w !== "on" && w !== "count") || !env.PLAN_ACCOUNT) return "off";
  return w === "on" && canSell(env) ? "on" : "count";
}
export const plansOn = (env) => plansMode(env) === "on";

/**
 * WHO IS NEVER LIMITED: the emails written out in CODER_USERS (the word `everyone` there opens Coder to any account, it does
 * not make it free) and those in CODER_FREE_USERS. Their use is still counted. With CODER_PLANS_ALL "on" only CODER_FREE_USERS counts: every
 * account needs a plan, those written out in CODER_USERS too (2026-12-30).
 */
export function freeEmail(env, email) {
  const e = String(email || "").trim().toLowerCase();
  if (!e || e === EVERYONE) return false;
  return (word(env, "CODER_PLANS_ALL").toLowerCase() !== "on" && emailsOf(env && env.CODER_USERS).includes(e)) || emailsOf(env && env.CODER_FREE_USERS).includes(e);
}

export const money = (cents) => "$" + (cents / 100).toLocaleString("en-US", cents % 100 ? { minimumFractionDigits: 2 } : {});

/**
 * THE AI'S PRICES, used only for a call that ended before its own cost came (cut off half way): dollars for a million tokens
 * [input, cached input, output], and [the same] for a call whose input is 200,000 tokens or more, which costs more for all
 * of it. Every finished call is counted at the cost it reports itself. docs.x.ai/developers/models and /pricing, 2026-12-25.
 */
export const PRICES = Object.freeze({
  "grok-4.7": [[2, 0.5, 6], [4, 1, 12]],
  "grok-4.6": [[2, 0.5, 6], [4, 1, 12]],
  "grok-4.5": [[2, 0.3, 6], [4, 0.6, 12]],
  "grok-4.3": [[1.25, 0.2, 2.5], [2.5, 0.4, 5]],
  "grok-4.20": [[1.25, 0.2, 2.5], [2.5, 0.4, 5]],
});
export const LONG_FROM = 200_000;
/** What one token costs in ticks is the price for a million times this. */
const PER_TOKEN = TICKS / 1_000_000;
/** The most tokens one answer is written in, when nothing smaller is asked for. */
export const ANSWER_MOST = 128_000;
/** What the AI charges for a request it refuses because of what it asks for. */
export const REFUSED_FEE = dollars(0.05);
export const SEARCH_TICKS = dollars(0.005);
/** A search of X in a talk, which doesn't say how many posts it brought (each costs as much as a search of the web): counted as this many. */
export const X_SEARCH = SEARCH_TICKS * 10;
export const VOICE_MINUTE = dollars(0.08), VOICE_TEXT = dollars(0.004);
export const SPOKEN_CHAR = TICKS * 15 / 1_000_000;
/** Dictation: the Worker's own speech reader, about $0.00051 a minute of sound. */
export const DICTATION_SECOND = Math.ceil(dollars(0.00051) / 60);
export const PICTURE = dollars(0.04), VIDEO_SECOND = dollars(0.08), VIDEO_LITE_SECOND = dollars(0.02);
/** Mate's phone calls: the phone part of a call outside the US and Canada, a minute. An upper guess for a mobile; the other prices are in src/gloopy-lines.mjs. */
export const ABROAD_MINUTE = dollars(0.15);
/** One flight search of a Mate's: the search service's fee for a search that ends in no booking with it (Mates book with nobody through it). */
export const FLIGHT_SEARCH = dollars(0.005);

/** What a call costs from its tokens. An unknown model is counted at the highest price listed. */
export function tokensCost(model, { input = 0, cached = 0, output = 0, searches = 0 } = {}) {
  const m = String(model || ""), k = Object.keys(PRICES).sort((a, b) => b.length - a.length).find((x) => m === x || m.startsWith(x + "-"));
  const [near, far] = PRICES[k] || PRICES["grok-4.7"];
  const p = input >= LONG_FROM ? far : near, c = Math.min(Math.max(0, cached), input);
  return Math.round(((input - c) * p[0] + c * p[1] + output * p[2]) * PER_TOKEN) + searches * SEARCH_TICKS;
}
