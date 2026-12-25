// ENVIRONMENTS, LIKE CLAUDE CODE'S (owner, 2026-11-06: "make it like claude code",
// after checking code.claude.com/docs/en/cloud-environments).
//
// An environment belongs to the user, has a name, and is not tied to a repo. It
// holds the network setting, the network secrets (keys), the setup script and
// the variables, and they apply to every chat that uses it. "Default" is made
// for you. A chat picks its environment before its first message; after that it
// is fixed, and the Environment button edits that environment.
//
// Before this, every repo had its own settings. The first time a chat of such a
// repo needs them, they move (sealed as they were) into an environment named
// after the repo, which that repo's chats keep using: nothing set up is lost.
//
// (Used by: the page's routes, coder-envroutes.mjs, back with the cloud chats on 2026-12-24; a cloud chat's turn; the key
// card's route; and Gloopy's own keys, GLOOPY_ENV. Coder's own environment tools, deleted on 2026-12-05, are not back.)
//
//   coder/<uid>/environments.json         the list: { list: [{ id, name, at, archived?, repos?, used?, fromRepo?, description? }] }
//   coder/<uid>/environments/<id>.json    one environment's settings, sealed like the GitHub token

import { seal, unseal } from "./coder-github.mjs";
import { normNetwork, normSecret } from "../container/coder-secrets.mjs";
import { updateJson } from "./coder-store.mjs";

export const ENV_ID = /^[a-z0-9][a-z0-9-]{1,40}$/;
export const ENV_NAME_MAX = 64;
export const DEFAULT_ENV = "default";
/** A name someone may type, and how many an account may have (archived ones aside). */
export const ENV_NAME = /^[^\u0000-\u001f<>]{1,64}$/;
export const MAX_ENVS = 30;
/** The listed environment that already has this name, if any (never `except`, the one being renamed). */
export const nameHolder = (list, name, except = null) => { const n = String(name).trim().toLowerCase(); return list.find((e) => !e.archived && e !== except && e.name.trim().toLowerCase() === n) || null; };
export const nameTakenText = (holder) => "Another environment is already named “" + holder.name + "”: pick another name.";
const indexKey = (uid) => "coder/" + uid + "/environments.json";
export const envDataKey = (uid, id) => "coder/" + uid + "/environments/" + id + ".json";
/** Where a repo's settings were kept before environments (2026-11-05 to 2026-11-06). */
export const oldEnvKey = (uid, repo) => "coder/" + uid + "/env/" + String(repo).replace("/", "__") + ".json";

const empty = () => ({ script: "", vars: {}, secrets: [], network: normNetwork(null) });
const put = (bucket, key, text) => bucket.put(key, text, { httpMetadata: { contentType: "application/json" } });

/** The user's environments, Default first (made the first time it is needed). */
export async function listEnvs(bucket, uid) {
  let x = null;
  const o = await bucket.get(indexKey(uid));
  if (o) { try { x = JSON.parse(await o.text()); } catch { x = null; } }
  return listOf(x);
}
function listOf(x) {
  const list = (x && Array.isArray(x.list) ? x.list : []).filter((e) => e && ENV_ID.test(String(e.id)) && typeof e.name === "string");
  if (!list.some((e) => e.id === DEFAULT_ENV)) list.unshift({ id: DEFAULT_ENV, name: "Default", at: 0, repos: [] });
  return list;
}
/** The list written whole (for a first set-up; a change goes through changeEnvs). */
export const saveEnvList = (bucket, uid, list) => put(bucket, indexKey(uid), JSON.stringify({ list }));
/**
 * A CHANGE TO THE LIST (2026-12-25): made to the list as it is at that moment, and made again when another change got in first (two
 * windows, or a message being sent while one is renamed), so neither undoes the other. `fn(list)` changes it in place, or answers
 * false to leave it. Answers the list. It may run more than once.
 */
export async function changeEnvs(bucket, uid, fn) {
  let list = [];
  await updateJson(bucket, indexKey(uid), async (x) => { list = listOf(x); return (await fn(list)) === false ? undefined : { list }; }, { tries: 10 });
  return list;
}

/**
 * WHERE ITS SETUP SCRIPT STARTS (E7 of recheck 2, 2026-11-14): since then in the folder that holds the repository checkouts,
 * as Claude Code's ("The script normally starts in the directory that holds the repository checkouts, not inside one"). A
 * script saved before then was written to start inside the chat's repository (Coder's words then: "The script starts in this
 * chat's repository folder"), so it keeps starting there until it is changed: `scriptIn: "repo"` (a record saved before then
 * has no `scriptIn`). Every record saved since says where its script starts; the machine reads it (server.mjs).
 */
const legacyScript = (v) => (v.scriptIn === "repo" || (v.scriptIn === undefined && String(v.script || "").trim() !== "") ? { scriptIn: "repo" } : {});
/** One environment's settings, unsealed (empty if it has none yet). */
export async function readEnvData(env, bucket, uid, id) {
  const o = await bucket.get(envDataKey(uid, id));
  if (!o) return empty();
  let rec = null; try { rec = JSON.parse(await o.text()); } catch { /* damaged: said below */ }
  return openData(env, rec);
}
async function openData(env, rec) {
  try {
    const v = await unseal(env, rec.box);
    return { script: String(v.script || ""), vars: v.vars && typeof v.vars === "object" ? v.vars : {}, secrets: (Array.isArray(v.secrets) ? v.secrets : []).map(normSecret).filter(Boolean), network: normNetwork(v.network), ...legacyScript(v) };
  // (A record that can't be opened any more: never taken for one that allows the internet. The page says so: `unreadable`.)
  } catch { return { ...empty(), network: normNetwork({ mode: "none" }), unreadable: true }; }
}
/** (`e.scriptIn` "repo" only for a script saved before 2026-11-14 and not changed since: a changed or new one leaves it out.) */
export async function writeEnvData(env, bucket, uid, id, e) {
  await put(bucket, envDataKey(uid, id), JSON.stringify(await sealData(env, e)));
}
async function sealData(env, e) {
  const scriptIn = e.scriptIn === "repo" && String(e.script || "").trim() ? "repo" : "checkouts";
  return { at: Date.now(), box: await seal(env, { script: e.script, vars: e.vars, secrets: e.secrets, network: e.network, scriptIn }) };
}
/** One environment's settings, changed as they are at that moment (as changeEnvs): `fn(settings)` answers the new ones, or null to
 *  leave them. Two keys saved at the same moment are both kept. */
export async function changeEnvData(env, bucket, uid, id, fn) {
  await updateJson(bucket, envDataKey(uid, id), async (rec, found) => { const next = await fn(found ? await openData(env, rec) : empty()); return next ? sealData(env, next) : undefined; }, { tries: 10 });
}

/** A new id from the name, not used yet. */
export function envIdFor(name, list, rand = Math.random) {
  const base = String(name || "env").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24) || "env";
  for (;;) {
    const id = base + "-" + Math.floor(rand() * 36 ** 4).toString(36).padStart(4, "0");
    if (id !== DEFAULT_ENV && !list.some((e) => e.id === id)) return id;
  }
}
/** A name not used yet ("testing2", else "testing2 2", …): only for a name Coder picks itself (a repo's old settings moved). */
export function uniqueName(name, list) {
  const n = String(name || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, ENV_NAME_MAX) || "Environment";
  const taken = (c) => list.some((e) => !e.archived && e.name.toLowerCase() === c.toLowerCase());
  if (!taken(n)) return n;
  for (let k = 2; k < 1000; k++) { const c = n.slice(0, ENV_NAME_MAX - 4) + " " + k; if (!taken(c)) return c; }
  return n.slice(0, ENV_NAME_MAX - 10) + " " + Date.now().toString(36);
}
/** For a repo's new chat: the environment used (or made) most recently with it, after moving its old settings into one if needed; else Default. */
export async function envForRepo(bucket, uid, repo, list0) {
  const list = list0 || (await listEnvs(bucket, uid));
  if (!repo) return DEFAULT_ENV;
  let hit = list.find((e) => e.fromRepo === repo);
  if (!hit) {
    const old = await bucket.get(oldEnvKey(uid, repo));
    if (old) {
      const short = String(repo).split("/").pop(), text = await old.text();
      const now = await changeEnvs(bucket, uid, async (l) => {
        hit = l.find((e) => e.fromRepo === repo); if (hit) return false; // (moved a moment ago, by another request)
        const id = envIdFor(short, l);
        await put(bucket, envDataKey(uid, id), text); // still sealed; the old file stays where it was
        hit = { id, name: uniqueName(short, l), at: Date.now(), fromRepo: repo, repos: [repo] };
        l.push(hit);
      });
      list.splice(0, list.length, ...now);
    }
  }
  // The one used (or made) most recently with this repo.
  // Two at the same moment: the one made later (further down the list) wins, so the choice never depends on chance.
  const last = list.map((e, i) => [e, i]).filter(([e]) => !e.archived && Array.isArray(e.repos) && e.repos.includes(repo)).sort(([a, ia], [b, ib]) => (b.used || b.at || 0) - (a.used || a.at || 0) || ib - ia)[0];
  return last ? last[0].id : DEFAULT_ENV;
}

/** The environment a chat uses: the one it picked; older chats, their repo's. An archived one keeps working for the chats that use it. */
/**
 * GLOOPY'S OWN KEYS (owner, 2026-11-09: "4", Grok Bot's card for API keys): kept like an environment's, sealed, under
 * this id, which no environment can have (theirs always end in -xxxx); Gloopy's chat uses it, never the Default.
 */
export const GLOOPY_ENV = "gloopy";
export async function envIdOf(bucket, uid, meta) {
  if (meta && meta.kind === "gloopy") return GLOOPY_ENV;
  const list = await listEnvs(bucket, uid);
  if (meta && meta.envId && list.some((e) => e.id === meta.envId)) return meta.envId;
  return envForRepo(bucket, uid, meta && meta.repo, list);
}

/** A chat of this repo used this environment: it is offered first for the repo's next chat. */
export async function markUsed(bucket, uid, id, repo) {
  await changeEnvs(bucket, uid, (list) => {
    const e = list.find((x) => x.id === id);
    if (!e) return false;
    e.repos = [...new Set([...(Array.isArray(e.repos) ? e.repos : []), repo].filter(Boolean))].slice(-50);
    e.used = Date.now();
  });
}

/** What the page may see of the list (names, descriptions and the projects each was used with; nothing sealed). */
export const envListOut = (list) => list.filter((e) => !e.archived).map((e) => ({ id: e.id, name: e.name, isDefault: e.id === DEFAULT_ENV, ...(typeof e.description === "string" && e.description ? { description: e.description } : {}), ...(Array.isArray(e.repos) && e.repos.length ? { repos: e.repos, used: e.used || e.at || 0 } : {}) }));
