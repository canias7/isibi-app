// ONE TEAM FOR EACH PERSON (2026-12-26). Somebody in a team can't make or join another one: they leave it first, or use another email
// address. Their Personal place is apart from this: a person can have both, each paid for by itself.
//
// `coder/<account>/teams.json` is the person's own list: { teams: [ids], draft: the one begun and not paid for yet, going: { id, at } }.
// `going` is a claim: one join or one new team at a time for one person, so two asked for in the same moment can't both be let in.
import { getJson, updateJson } from "./coder-store.mjs";
import { personKey } from "./coder-artifact-share.mjs";
import { cleanEmail, team } from "./team-ledger.mjs";
import { cleanDomain, teamOfDomain } from "./team-domains.mjs";

const TEAM_ID = /^[0-9a-f]{12}$/, GOING_MS = 2 * 60_000;
export const ONE_TEAM = "You’re already in a team. Leave it first, or use another email address.";
export const ONE_BUSY = "You are joining a team already. Try again in a minute.";
export const listKey = (uid) => "coder/" + uid + "/teams.json";
export const listOf = async (bucket, uid) => { const d = await getJson(bucket, listKey(uid), null); return { teams: (d && Array.isArray(d.teams) && d.teams) || [], draft: (d && d.draft) || "" }; };
const change = (bucket, uid, f) => updateJson(bucket, listKey(uid), (d) => f({ teams: [], ...d }), { fallback: {}, tries: 10 });
export const noted = (bucket, uid, id) => change(bucket, uid, (d) => (d.teams.includes(id) ? undefined : { ...d, teams: [...d.teams, id].slice(-50) }));
export const draftIs = (bucket, uid, id) => change(bucket, uid, (d) => ({ ...d, draft: id }));

/** The account an address signs in with, or "". (A company's own sign-in has another account for the same person.) */
const accountOf = async (bucket, email) => { const p = email ? await getJson(bucket, await personKey(email), null) : null; return p && typeof p.uid === "string" ? p.uid : ""; };
/**
 * THE OTHER TEAM this person is in now, but for `id`: its name, or "". Asked of every team they may be in: those on their lists (this account's, and
 * that of the same address), and the one their address's company has, which knows them by it.
 */
export async function otherTeam(env, bucket, { uid, email = "" }, id = "") {
  const mail = cleanEmail(email), same = await accountOf(bucket, mail), ids = new Set();
  for (const u of new Set([uid, same].filter(Boolean))) { const l = await listOf(bucket, u); for (const x of [...l.teams, l.draft]) ids.add(x); }
  const domain = mail ? cleanDomain(mail.split("@")[1]) : "", company = domain ? await teamOfDomain(env, domain) : "";
  if (company) ids.add(company);
  for (const x of ids) if (TEAM_ID.test(x) && x !== id) for (const u of new Set([uid, same].filter(Boolean))) { const r = await team(env, x, "has", { uid: u, email: mail }); if (r.has) return r.name || "a team"; }
  return "";
}
/** Going into the team `id`: nobody else's join for this person is on its way, and they are in no other team. → "" (then call `arrived` when it is over), "one" or "busy". */
export async function mayGo(env, bucket, who, id, now = Date.now()) {
  const uid = (await accountOf(bucket, cleanEmail(who.email))) || who.uid;
  let mine = false;
  await change(bucket, uid, (d) => { mine = !(d.going && d.going.id !== id && now - d.going.at < GOING_MS); return mine ? { ...d, going: { id, at: now } } : undefined; });
  if (!mine) return "busy";
  if (await otherTeam(env, bucket, who, id)) { await arrived(bucket, who, id); return "one"; }
  return "";
}
export async function arrived(bucket, who, id) {
  const uid = (await accountOf(bucket, cleanEmail(who.email))) || who.uid;
  await change(bucket, uid, (d) => { if (!d.going || d.going.id !== id) return undefined; const { going: _done, ...rest } = d; return rest; }).catch(() => {});
}
