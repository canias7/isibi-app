// MATE'S PHONE CALLS AND MEETINGS, COUNTED (2026-12-25) on the same plan as everything else. src/gloopy-lines.mjs says when one starts
// and what it came to; this keeps a guess of it while it goes and counts its real cost once, by its own id, when it is over.
// Everything here does nothing while plans are off.
import { dollars, plansMode, freeEmail, ABROAD_MINUTE } from "./plan-config.mjs";
import { stopWords } from "./plan-meter.mjs";
import { account } from "./plan-ledger.mjs";

const HOUR = 3_600_000, name = (id) => "line-" + id;
/** The guess kept while it goes: some minutes of a call, an hour of a meeting; nothing yet for a meeting booked for later. */
const GUESS = { call: dollars(0.3), meeting: dollars(0.65) };

/** May this one start? "" or why not, for Mate to tell. Asked before anything is dialled. `r`: its record; `seconds`: the longest it may take. */
export async function lineStart(env, r, seconds, now = Date.now()) {
  const mode = plansMode(env); if (mode === "off") return "";
  const wait = Math.max(0, (r.joinAt || 0) - now);
  try {
    const x = await account(env, r.uid, "open", { id: name(r.id), est: wait ? 0 : GUESS[r.kind], who: "lines", quiet: mode !== "on", free: freeEmail(env, r.email), lasts: wait + seconds * 1000 + 24 * HOUR }, now);
    return x.ok ? "" : stopWords(x.stop);
  } catch { return mode === "on" ? "the owner's plan could not be checked just now. Try again in a minute" : ""; }
}
/** A meeting booked before, about to be joined: "" or why it isn't now. */
export async function lineDue(env, r, now = Date.now()) {
  if (plansMode(env) !== "on") return "";
  const x = await account(env, r.uid, "may", { free: freeEmail(env, r.email) }, now).catch(() => ({ ok: true }));
  return x.ok ? "" : stopWords(x.stop);
}
/** What one that is over came to, in the billing unit. (A call abroad: its phone part isn't in the record's cost, so it is added here.) */
export const lineCost = (r) => dollars(Number(r.cost) || 0) + (r.more ? Math.ceil((Number(r.seconds) || 0) / 60) * ABROAD_MINUTE : 0);
/** It is over (or was never made): counted once, however often this is asked. Throws when it could not be written: it is asked again. */
export async function lineOver(env, r, now = Date.now()) { if (plansMode(env) === "off") return false; await account(env, r.uid, "close", { id: name(r.id), ticks: lineCost(r) }, now); return true; }
/** Its chat was deleted: what it came to so far, by the clock when it is still going. */
export async function lineDropped(env, r, now = Date.now()) {
  if (plansMode(env) === "off" || !r) return;
  const secs = r.cost === undefined && r.startedAt ? Math.max(0, (now - r.startedAt) / 1000) : 0;
  const x = !secs ? r : { ...r, seconds: secs, more: r.kind === "call" && r.country !== "US" && r.country !== "CA", cost: r.kind === "call" ? (secs / 60) * 0.1 : (secs / 3600) * 0.65 };
  await lineOver(env, x, now).catch(() => {});
}
