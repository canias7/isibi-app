// WHAT A TEAM SETS FOR EVERYBODY IN IT (2026-12-25): what Mate may do, connectors and skills. Kept in one record for each team
// (coder/teams/<team>.json), read by every place of the team. A person can be stricter for themselves, never looser: the choice
// that counts is the stricter of the two, worked out each time it is read, so a change here counts from the next step on.
import { getJson, updateJson } from "./coder-store.mjs";
import { cleanPermissions, PERMISSION_KEYS, TOOL_PERMISSIONS } from "../container/gloopy-permissions.mjs";
import { isPlace, teamOf } from "./team-place.mjs";

export const sharedKeyOf = (teamId) => "coder/teams/" + teamId + ".json";
/** Beside a place's own records while it is shut (its person left, or the team is gone): the pages it shared are not shown. */
export const shutKey = (place) => "coder/" + place + "/team-shut.json";
const KEYS = new Set([...PERMISSION_KEYS, ...TOOL_PERMISSIONS.map((p) => p.key)]);
const STRICT = { allow: 0, ask: 1, deny: 2 };
export const stricter = (a, b) => ((STRICT[b] || 0) > (STRICT[a] || 0) ? b : a);

export async function readShared(bucket, teamId) {
  const d = await getJson(bucket, sharedKeyOf(teamId), null);
  return { perms: (d && d.perms) || {}, connectors: (d && Array.isArray(d.connectors) && d.connectors) || [], skills: (d && Array.isArray(d.skills) && d.skills) || [] };
}
export const sharedFor = async (bucket, uid) => (isPlace(uid) ? readShared(bucket, teamOf(uid)) : null);
/** What Mate may do here: the person's own choices, each made as strict as the team's. */
export async function permsHere(bucket, uid, own) {
  const p = cleanPermissions(own);
  if (!isPlace(uid)) return p;
  const { perms } = await readShared(bucket, teamOf(uid));
  for (const [k, v] of Object.entries(perms)) if (KEYS.has(k)) p[k] = stricter(p[k], v);
  return p;
}
export const changeShared = async (bucket, teamId, fn) => (await updateJson(bucket, sharedKeyOf(teamId), (d) => fn({ perms: {}, connectors: [], skills: [], ...(d || {}) }), { fallback: {}, tries: 10 })).value;
/** One row of the team's Permissions: "allow" (everybody decides for themselves), "ask" or "deny" at least. */
export async function setSharedPerm(bucket, teamId, key, mode) {
  if (!KEYS.has(key) || !Object.hasOwn(STRICT, mode)) return null;
  return changeShared(bucket, teamId, (d) => { const perms = { ...d.perms }; if (mode === "allow") delete perms[key]; else perms[key] = mode; return { ...d, perms }; });
}
