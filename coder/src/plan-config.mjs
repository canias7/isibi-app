// THE MEMBERSHIPS' NUMBERS, ALL IN THIS ONE PLACE (2026-12-25): the price, what is included, the limits and the
// packs. Change them here only; the page, the Worker, the Privacy and Terms pages and the tests all read them from here.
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
export const WEEK_MS = 7 * DAY_MS;

export const PLAN = Object.freeze({
  id: "individual",
  name: "Individual",
  /** What a person pays a month, in US cents, before tax. The payment service's price must be the same (STRIPE_PRICE_INDIVIDUAL). */
  cents: 2000,
  /** What the AI may cost us in a month of the plan. People are only ever shown percentages of it. */
  month: dollars(10),
  /** The softer weekly part: at most this much of the month's in any one week, so a month is never gone in a day. */
  weekShare: 0.4,
  /** A pack of more use: what it costs, and the AI cost it holds (half a month's). Packs don't end. */
  packCents: 1000,
  pack: dollars(5),
  /** The most a person may set as their monthly spending on packs. */
  packCapMax: 20000,
  /** The small notice shows from here. */
  noticeAt: 0.8,
  /** Days a plan goes on after a payment that failed, counted from the day it was due. */
  graceDays: 7,
  /** What was already working when a limit is reached may finish: for this long, and for at most this much more. */
  finishMs: 30 * 60 * 1000,
  finishOver: dollars(0.5),
});

/** The names of the keys and ids the payment account gives (values are never in the code). */
export const NEEDS = Object.freeze(["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_INDIVIDUAL", "STRIPE_PRICE_PACK"]);

const word = (env, k) => String((env && env[k]) || "").trim();
/** "off", "count" or "on" (see above). */
export function plansMode(env) {
  const w = word(env, "CODER_PLANS").toLowerCase();
  if ((w !== "on" && w !== "count") || !env.PLAN_ACCOUNT) return "off";
  return w === "on" && NEEDS.every((k) => word(env, k)) ? "on" : "count";
}
export const plansOn = (env) => plansMode(env) === "on";

/**
 * WHO IS NEVER LIMITED: the emails written out in CODER_USERS (the word `everyone` there opens Coder to any account, it does
 * not make it free) and those in CODER_FREE_USERS. Their use is still counted.
 */
export function freeEmail(env, email) {
  const e = String(email || "").trim().toLowerCase();
  if (!e || e === EVERYONE) return false;
  return emailsOf(env && env.CODER_USERS).includes(e) || emailsOf(env && env.CODER_FREE_USERS).includes(e);
}

export const money = (cents) => "$" + (cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100));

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
export const SEARCH_TICKS = dollars(0.005);
export const VOICE_MINUTE = dollars(0.08), VOICE_TEXT = dollars(0.004);
export const SPOKEN_CHAR = TICKS * 15 / 1_000_000;
/** Dictation: the Worker's own speech reader, about $0.00051 a minute of sound. */
export const DICTATION_SECOND = Math.ceil(dollars(0.00051) / 60);
export const PICTURE = dollars(0.04), VIDEO_SECOND = dollars(0.08);
/** Mate's phone calls: the phone part of a call outside the US and Canada, a minute. An upper guess for a mobile; the other prices are in src/gloopy-lines.mjs. */
export const ABROAD_MINUTE = dollars(0.15);

/** What a call costs from its tokens. An unknown model is counted at the highest price listed. */
export function tokensCost(model, { input = 0, cached = 0, output = 0, searches = 0 } = {}) {
  const m = String(model || ""), k = Object.keys(PRICES).sort((a, b) => b.length - a.length).find((x) => m === x || m.startsWith(x + "-"));
  const [near, far] = PRICES[k] || PRICES["grok-4.7"];
  const p = input >= LONG_FROM ? far : near, c = Math.min(Math.max(0, cached), input);
  return Math.round(((input - c) * p[0] + c * p[1] + output * p[2]) * PER_TOKEN) + searches * SEARCH_TICKS;
}
