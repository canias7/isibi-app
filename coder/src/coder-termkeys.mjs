// UNTIL WHEN AN OPEN CLOUD TERMINAL MAY USE THE CHAT'S SAVED KEYS BETWEEN MESSAGES (2026-12-25, coder-cloudterm.mjs): { turn, until } in
// coder/<uid>/<chat>/term.json, made anew while a page shows the terminal. Read by coder-egress.mjs when no job of the chat's runs.
export const TERM_KEYS_MS = 40 * 60 * 1000;
export const termKey = (uid, id) => "coder/" + uid + "/" + id + "/term.json";
export async function termAlive(bucket, uid, id, turn, now = Date.now()) {
  try { const o = await bucket.get(termKey(uid, id)), d = o ? JSON.parse(await o.text()) : null; return !!d && String(d.turn) === String(turn) && Number(d.until) > now; } catch { return false; }
}
