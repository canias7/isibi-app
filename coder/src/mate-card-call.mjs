// A CONNECTOR'S CALL THE PERSON SAID YES TO ON ITS CARD, MADE BY THE MATE'S OWN COMPUTER (2026-12-30). This Worker made it itself, and it can't wait:
// it lives half a minute after the page has gone, so what the app asked in the middle of the call was cancelled before anyone saw it. Now the
// Mate's next turn makes that call first, with nobody asked again, and the app's question has its card (container/mate-asks.mjs). What was
// allowed is kept here, with the chat, and only that is ever sent: the arguments are read from this record, not from the computer; it is sent
// once; the tool's switches and Never are looked at again then, and money is written down before and after, as when the Worker made the call.
// One for each chat. A computer with an older copy of the agent never says it can (`own`): for it the Worker makes the call as before.
import { getJson, updateJson } from "./coder-store.mjs";
import { placePurchase, donePurchase } from "./gloopy-purchases.mjs";
import { permsHere } from "./team-shared.mjs";
import { moneyWent } from "../container/gloopy-money.mjs";

/** A yes is for now: past this it is not carried out any more, and the Mate asks again. */
export const CARD_CALL_MS = 30 * 60_000;
export const cardCallKey = (uid, id) => ["coder", uid, id, "card-call.json"].join("/");
const mine = (which) => ({ id: which.id, tool: which.tool, ...(which.many ? { many: true } : {}), ...(which.one ? { one: which.one } : {}) });
const same = (a, b) => JSON.stringify(mine(a)) === JSON.stringify(mine(b));

/** Kept when the card is answered. `purchase`: the money it was asked with, written down when the call goes. */
export async function keepCardCall(bucket, uid, id, { card, name, which, args, step = "", purchase = "" }) {
  await bucket.put(cardCallKey(uid, id), JSON.stringify({ card, name, which: mine(which), args, step, ...(purchase ? { purchase } : {}), at: Date.now(), turn: 0, sent: 0 }), { httpMetadata: { contentType: "application/json" } });
}
export async function dropCardCall(bucket, uid, id) { if (typeof bucket.delete === "function") await bucket.delete(cardCallKey(uid, id)).catch(() => {}); }
/** The one the next turn makes: { call } for its computer, { late } when the yes is too old, or {} (none, or sent already). */
export async function cardCallDue(bucket, uid, id, card, now = Date.now()) {
  const r = card ? await getJson(bucket, cardCallKey(uid, id), null).catch(() => null) : null;
  if (!r || r.card !== card || r.sent) return {};
  return now - Number(r.at) > CARD_CALL_MS ? { late: r } : { call: { id: r.card, name: r.name, args: r.args, server: r.which.id } };
}
/** Given to that turn, and to no other. */
export const cardCallFor = (bucket, uid, id, card, turn) => updateJson(bucket, cardCallKey(uid, id), (r) => (r && r.card === card && !r.sent ? { ...r, turn } : undefined));
/** One that was sent in that turn and whose answer was never written down: { step }, or null. */
export async function cardCallLost(bucket, uid, id, turn) { const r = await getJson(bucket, cardCallKey(uid, id), null).catch(() => null); return r && r.sent && !r.done && r.turn === turn ? { step: r.step } : null; }

const not = (why) => ({ no: { text: "not done: " + why + ". Nothing was sent. Tell the owner so.", isError: true } });
/**
 * THE CALL IS SENT NOW (src/coder-mcp.mjs, with its job's pass): → { args, money, over(r) } once, or { no } what the Mate is told in its place.
 * `over`: how it went, for the money and for a computer that stops before it could say.
 */
export async function takeCardCall(bucket, uid, id, turn, card, which, { fetchFn = fetch, now = Date.now() } = {}) {
  let rec = null, why = "";
  const { wrote } = await updateJson(bucket, cardCallKey(uid, id), (r) => {
    rec = null;
    if (!r || r.card !== card || String(r.turn) !== String(turn)) { why = "what the owner allowed is not waiting any more"; return undefined; }
    if (!same(r.which, which)) { why = "that connector changed since the owner allowed this"; return undefined; }
    if (r.sent) { why = "sent"; return undefined; }
    rec = r; return { ...r, sent: now };
  });
  if (!wrote || !rec) return why === "sent" ? { no: { text: "error: this was sent already and its answer never came, so it may have gone through. Look whether it was done; never send it again.", isError: true, lost: true } } : not(why || "it could not be written down that it was being sent");
  const money = rec.purchase ? await placePurchase(bucket, uid, rec.purchase, { perms: await permsHere(bucket, uid, await getJson(bucket, "coder/" + uid + "/gloopy/permissions.json", {})), fetchFn, now }) : null;
  if (money && money.error) return { no: { text: "not done: nothing was sent: " + String(money.error).slice(0, 400) + ". Tell the owner so; don't send it another way.", isError: true } };
  return { args: rec.args, money: money || false, over: async (r) => {
    await updateJson(bucket, cardCallKey(uid, id), (x) => (x && x.card === card ? { ...x, done: Date.now(), args: null } : undefined)).catch(() => {});
    if (!money || !r) return r;
    // (One whose answer doesn't say counts as gone, until it is looked up.)
    const own = /^error: that connector (?:tool )?(?:was removed|is not there any more)/.test(String(r.text || "")), went = own ? "no" : moneyWent(r);
    if (went) await donePurchase(bucket, uid, rec.purchase, { paid: went === "paid", looked: true });
    return went ? r : { ...r, text: String(r.text || "") + "\n(It isn't known whether this went through, so it counts as if it did. Never do it again: look in the app whether it was done, and tell the owner.)" };
  } };
}
