// WHAT A TEAM SETS FOR EVERYBODY IN IT (2026-12-25): what Mate may do, connectors and skills. Kept in one record for each team
// (coder/teams/<team>.json), read by every place of the team. A person can be stricter for themselves, never looser: the choice
// that counts is the stricter of the two, worked out each time it is read, so a change here counts from the next step on.
import { getJson, updateJson } from "./coder-store.mjs";
import { cleanPermissions, canSet, setFor, PERMISSION_KEYS, TOOL_PERMISSIONS } from "../container/gloopy-permissions.mjs";
import { isPlace, teamOf } from "./team-place.mjs";

export const sharedKeyOf = (teamId) => "coder/teams/" + teamId + ".json";
/** Beside a place's own records while it is shut (its person left, or the team is gone): the pages it shared are not shown. */
export const shutKey = (place) => "coder/" + place + "/team-shut.json";
const KEYS = new Set([...PERMISSION_KEYS, ...TOOL_PERMISSIONS.map((p) => p.key)]);
const STRICT = { allow: 0, ask: 1, deny: 2 };
export const stricter = (a, b) => ((STRICT[b] || 0) > (STRICT[a] || 0) ? b : a);

export async function readShared(bucket, teamId) {
  const d = await getJson(bucket, sharedKeyOf(teamId), null);
  return { perms: (d && d.perms) || {}, connectors: (d && Array.isArray(d.connectors) && d.connectors) || [], skills: (d && Array.isArray(d.skills) && d.skills) || [], off: { ...((d && d.off) || {}), connectors: (d && d.off && Array.isArray(d.off.connectors) && d.off.connectors) || [] } };
}
/**
 * WHAT THE TEAM CAN USE: everything, until the Owner switches a part off for everybody (themselves too). Kept as what is off:
 * `computer` (Mates' mouse and keyboard on their computer's screen), `voice` (voice mode, talking with a Mate, dictation), `messages`
 * (people writing to each other), `plugins` (plugins people install), `custom` (connectors by address that are not in the list or
 * shared by the team) and `connectors` (their addresses). Read each time something is used, so it counts from the next step on.
 */
export const PARTS = [
  { key: "computer", label: "Mates’ computer use", hint: "Mates move the mouse and type on their computer’s screen" },
  { key: "voice", label: "Voice", hint: "Voice mode, talking with a Mate, and dictation" },
  { key: "messages", label: "Messages", hint: "People in the team writing to each other" },
  { key: "plugins", label: "Plugins people install", hint: "From any marketplace. Skills you share go on working" },
  { key: "custom", label: "Connectors by address", hint: "Ones that aren’t in the list and you didn’t share" },
];
export const TEAM_OFF = "Turned off by your team’s admin.";
const NONE = Object.freeze({ connectors: [] });
export const offHere = async (bucket, uid) => (isPlace(uid) ? (await readShared(bucket, teamOf(uid))).off : NONE);
const sameAt = (a, b) => { const k = (x) => String(x || "").toLowerCase().replace(/\/+$/, ""); return k(a) === k(b); };
/** One server, however its address is written: what follows a ?, doubled slashes, coded letters and its older or newer way in (/mcp, /sse) are the same one. 2026-12-29. */
const oneServer = (u) => { try { const x = new URL(String(u)); let p = x.pathname; try { p = decodeURIComponent(p); } catch { /* as it is */ } return (x.hostname.replace(/\.$/, "") + ":" + x.port + p.replace(/\/{2,}/g, "/").replace(/\/+$/, "").replace(/\/(?:mcp|sse)$/i, "")).toLowerCase(); } catch { return String(u || "").toLowerCase(); } };
/** Whether a connector of this address is off here: by itself, or as one that is neither in the list (`listed`) nor the team's. */
export const connectorOff = (s, url, listed) => s.off.connectors.some((x) => oneServer(x) === oneServer(url)) || (s.off.custom === true && !listed && !s.connectors.some((c) => c.on !== false && sameAt(c.url, url)));
/** A place's connectors as they may be used: one the team has off reads as off, whatever its person chose. Nothing is saved. */
export async function connectorsHere(bucket, uid, list, listed) {
  if (!isPlace(uid) || !list.length) return list;
  const s = await readShared(bucket, teamOf(uid));
  return list.map((c) => (connectorOff(s, c.url, listed(c.url)) || (s.off.plugins === true && c.fromPlugin) ? { ...c, disabled: true, teamOff: true } : c));
}
/** A request for something the team has off: its answer, else null. */
export async function partStop(bucket, uid, method, parts) {
  if (!isPlace(uid)) return null;
  const key = parts[0] === "voice" || (parts[0] === "projects" && parts[2] === "voice") ? "voice" : parts[0] === "plugins" && method === "POST" && !["marketplaces", "favorite"].includes(parts[1]) && parts[2] !== "favorite" ? "plugins" : "";
  return key && (await offHere(bucket, uid))[key] === true ? Response.json({ error: TEAM_OFF, teamOff: key }, { status: 403, headers: { "cache-control": "no-store" } }) : null;
}
export async function setPart(bucket, teamId, { key, url, on }) {
  if (typeof on !== "boolean" || !(url ? /^https:\/\/\S{3,492}$/.test(String(url)) : PARTS.some((p) => p.key === key))) return null;
  return changeShared(bucket, teamId, (d) => { const off = { connectors: [], ...(d.off || {}) }; if (url) { off.connectors = off.connectors.filter((x) => oneServer(x) !== oneServer(url)); if (!on && off.connectors.length < 500) off.connectors.push(String(url)); } else if (on) delete off[key]; else off[key] = true; return { ...d, off }; });
}
export const sharedFor = async (bucket, uid) => (isPlace(uid) ? readShared(bucket, teamOf(uid)) : null);
/** The team's rows as they count: Send money goes by a Never on Buy or pay until the admin chooses for it (2026-12-27). */
export const teamPerms = (perms) => (perms && perms.buy === "deny" && !Object.hasOwn(perms, "transfer") ? { ...perms, transfer: "deny" } : perms || {});
/** What Mate may do here: the person's own choices, each made as strict as the team's. */
export async function permsHere(bucket, uid, own) {
  const p = cleanPermissions(own);
  if (!isPlace(uid)) return p;
  const { perms, off } = await readShared(bucket, teamOf(uid));
  if (off.computer === true) p.t_screen = "deny";
  for (const [k, v] of Object.entries(teamPerms(perms))) if (KEYS.has(k)) p[k] = stricter(p[k], v);
  return cleanPermissions(p);
}
export const changeShared = async (bucket, teamId, fn) => (await updateJson(bucket, sharedKeyOf(teamId), (d) => fn({ perms: {}, connectors: [], skills: [], ...(d || {}) }), { fallback: {}, tries: 10 })).value;
/** One row of the team's Permissions: "allow" (everybody decides for themselves), "ask" or "deny" at least. */
export async function setSharedPerm(bucket, teamId, key, mode) {
  // (A row that is the same for everybody now can only be put back: "allow" here is "everybody's".)
  if (!KEYS.has(key) || !Object.hasOwn(STRICT, mode) || (mode !== "allow" && (setFor(key) || !canSet(key, mode)))) return null;
  return changeShared(bucket, teamId, (d) => { const perms = { ...d.perms }; if (mode === "allow") delete perms[key]; else perms[key] = mode; return { ...d, perms }; });
}
