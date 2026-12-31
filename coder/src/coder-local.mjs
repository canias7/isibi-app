// LOCAL CHATS ON THE WORKER (2026-11-30, local mode phase 2; docs/local-mode-plan.md).
//
// 1. THE DESKTOP CREDENTIAL (owner rule, 2026-11-30: "local mode must ONLY work from the desktop app"). The desktop app's
//    main process asks for one when the person is signed in (POST /api/coder/desktop/register, with their sign-in token and
//    the Worker's proof, and its own install id). It is refused for any request a web page could send: a browser always puts
//    an Origin header on a POST made by a page, and this route refuses every request that has one. The credential is an HMAC
//    of the account and the install, made with CODER_TOKEN_KEY, and its install is recorded for the account, so the owner can
//    end one. The main process keeps it in memory only and never gives it to the page; the runner gets it on its IPC channel.
// 2. THE LOCAL MODEL ROUTE (/api/coder/model with X-Coder-Desktop): signed in, in CODER_USERS, the desktop credential, a chat
//    of this account marked where: "local", Coder's own models only, a daily number of calls, then the Grok key is added here
//    and only xAI's answer goes back.
// 3. A LOCAL CHAT'S RECORD: made marked where: "local", with the computer's id and name and the folder; its steps saved by the
//    page after each turn (local-save), the same events and messages files as a cloud chat's.
import { bodyUpTo } from "./host-cloud.mjs";
import { localWork } from "./team-chats.mjs";
import { CODER_ENDPOINT, CODER_MODELS, coderModel } from "../container/coder-model.mjs";
import { cacheKeyFor, MODEL_BODY_MAX, modelCallBody } from "./coder-model-gate.mjs";
import { goalAfter } from "../container/coder-goal.mjs";
import { chatKind } from "../container/chat-kind.mjs";
import { hiddenByLocal } from "../container/mcp-endpoint.mjs";
import { jobConnectors, mcpCallFor, readConnectors, refreshChanged, refreshTools, readConnectorSettings, toolsFor, jobToolsKey, sideOfChat, mateMeta } from "./coder-mcp.mjs";
import { isPrivateChat, privateMeta } from "../container/coder-private.mjs";
import { skillsForMate, skillFile, countUses } from "./mate-skills.mjs";
import { coderSkillFile } from "./coder-skills-page.mjs";
import { ownerSkills, ownerPluginParts, readPlugins, pluginId } from "./coder-plugins.mjs";
import { getJson, putJson, updateJson, StoreError, STORE_TROUBLE } from "./coder-store.mjs";
import { metered } from "./plan-meter.mjs";
import { withoutPlan } from "./plan-lock.mjs";
import { emailsOf } from "./coder-open.mjs";

/**
 * The chat's record with the connectors of the account plugins this computer turned off (`off`: their short names) added to
 * its connectorsOff, for this one list. Nothing is saved.
 */
export async function withSyncedOff(bucket, uid, meta, off) {
  const names = Array.isArray(off) ? off.filter((n) => typeof n === "string").map((n) => n.toLowerCase().replace(/@synced$/, "")).slice(0, 100) : [];
  // (A Mate's connectors are its own: Coder's plugins, and this computer's switches for them, have no say in them. 2026-12-26.)
  if ((!names.length && off !== "all") || sideOfChat(meta) === "mates") return meta;
  const ids = new Set((await readPlugins(bucket, uid).catch(() => [])).filter((p) => off === "all" || names.includes(String(p.name).toLowerCase())).map(pluginId));
  const conns = await readConnectors(bucket, uid).catch(() => []);
  const more = conns.filter((c) => c && typeof c.fromPlugin === "string" && ids.has(c.fromPlugin)).map((c) => c.id);
  return more.length ? { ...meta, connectorsOff: [...(Array.isArray(meta.connectorsOff) ? meta.connectorsOff : []), ...more] } : meta;
}

const enc = new TextEncoder();
const b64url = (buf) => { const b = new Uint8Array(buf); let s = ""; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const same = (a, b) => { a = String(a); b = String(b); if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const err = (message, status) => json({ error: { message } }, status);
// (getJson, putJson, updateJson: coder-store.mjs since 2026-12-13. This file's own getJson answered "empty" for any failed read,
// and the saves below then wrote over what was stored. A failed read now fails the request: storageDown.)
/** A storage failure as an answer (503, plain words); anything else is thrown on. */
const storageDown = (e) => { if (e instanceof StoreError) return err(STORE_TROUBLE, 503); throw e; };

export const DESKTOP_PATH = "/api/coder/desktop/register";
export const DESKTOP_HEADER = "x-coder-desktop";
export const INSTALL_ID = /^[a-f0-9]{32}$/;
export const LOCAL_CALLS_DAY = 1500;
const DAY_USED = "You have used today's local AI calls. Try again tomorrow.";
export const MAX_INSTALLS = 10;
const installsKey = (uid) => "coder/" + uid + "/desktop-installs.json";
const callsKey = (uid, day) => "coder/" + uid + "/local-calls/" + day + ".json";

/** The credential for one install of the desktop app on one account: `<install>.<mac>`. Only the Worker can make it. */
export async function desktopCredential(env, uid, install) {
  const raw = String((env && env.CODER_TOKEN_KEY) || "");
  if (raw.length < 32 || !INSTALL_ID.test(String(install))) return "";
  const k = await crypto.subtle.importKey("raw", enc.encode("coder-desktop-v1|" + raw), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return install + "." + b64url(await crypto.subtle.sign("HMAC", k, enc.encode("desktop:" + uid + ":" + install)));
}
/** Whether a credential is this account's, for an install still on its list. */
export async function desktopOk(env, bucket, uid, cred) {
  const m = /^([a-f0-9]{32})\.[\w-]{20,100}$/.exec(String(cred || ""));
  if (!m) return false;
  const want = await desktopCredential(env, uid, m[1]);
  if (!want || !same(want, cred)) return false;
  const list = await getJson(bucket, installsKey(uid), []);
  return Array.isArray(list) && list.some((x) => x && x.id === m[1]);
}

/** Who is asking, by the usual checks: `{ user }` or `{ res }` (the refusal). */
export async function signedIn(request, env, deps) {
  const user = await deps.authUser(request, env);
  if (user && user.down === true) return { res: err("Sign-in could not be checked. Try again in a minute.", 503) };
  // (Two-factor on and this session hasn't been through its code: the desktop credential, Remote Control, the voice, git and
  //  pages all refuse until it has. 2026-12-19, coder-twofactor.mjs.)
  if (user && user.mfa === true) return { res: new Response(JSON.stringify({ error: "Two-factor code needed.", mfa: true }), { status: 401, headers: { "content-type": "application/json", "cache-control": "no-store" } }) };
  if (!user || typeof user.id !== "string") return { res: err("sign in first", 401) };
  if (!deps.coderAllowed(env, user)) return { res: err("Coder is not open to this account yet.", 403) };
  return { user };
}

/** POST /api/coder/desktop/register from the desktop app's main process: `{ credential }`. Never for a web page. */
export async function handleDesktopRegister(request, env, deps) {
  if (request.method !== "POST") return err("method", 405);
  // A PAGE CAN'T ASK (any site, gofarther.dev's own included): browsers add Origin to every POST a page makes, and a page
  // can't remove it. The app's main process sends none, and says it is the app.
  if (request.headers.get("origin") !== null) return err("only the desktop app can ask for this", 403);
  if (request.headers.get("x-coder-desktop-app") !== "1") return err("only the desktop app can ask for this", 403);
  const bucket = env && env.CODER_BUCKET;
  if (!bucket) return err("storage is not available", 503);
  const who = await signedIn(request, env, deps);
  if (who.res) return who.res;
  let body = {}; try { body = (await request.json()) || {}; } catch { body = {}; }
  const install = String(body.install || "");
  if (!INSTALL_ID.test(install)) return err("bad install", 400);
  const credential = await desktopCredential(env, who.user.id, install);
  if (!credential) return err("Coder's server is not set up for the desktop app", 503);
  const computer = String(body.computer || "").slice(0, 80);
  // (The list as it is now, with this install first: a failed read refuses the sign-in, so the other computers' installs are
  // never dropped; two computers signing in at once both stay. 2026-12-13.)
  try { await updateJson(bucket, installsKey(who.user.id), (list) => [{ id: install, computer, at: Date.now() }, ...(Array.isArray(list) ? list : []).filter((x) => x && x.id !== install)].slice(0, MAX_INSTALLS), { fallback: [] }); }
  catch (e) { return storageDown(e); }
  return json({ ok: true, credential });
}

/**
 * THE ACCOUNT'S DESKTOP SIGN-INS (2026-12-18): /api/coder/desktop/installs, signed in and in CODER_USERS, like every route.
 *   GET                       { installs: [{ id, computer, at }] }  the computers whose app holds a credential, newest first
 *   POST { remove: <id> }     { ok, installs }  that install's credential stops working at once (desktopOk reads this list);
 *                             the app on that computer is asked to sign in again on its next call. The app's own sign-out
 *                             sends its own id here, so a signed-out computer keeps no working credential.
 * The list keeps MAX_INSTALLS: a computer signing in past that ends the one signed in longest ago, so the list is where the
 * person sees which computers are signed in and ends the ones they no longer use.
 */
export const DESKTOP_INSTALLS_PATH = "/api/coder/desktop/installs";
export async function handleDesktopInstalls(request, env, deps) {
  const bucket = env && env.CODER_BUCKET;
  if (!bucket) return err("storage is not available", 503);
  const who = await signedIn(request, env, deps);
  if (who.res) return who.res;
  const key = installsKey(who.user.id);
  const shown = (list) => (Array.isArray(list) ? list : []).filter((x) => x && INSTALL_ID.test(String(x.id))).map((x) => ({ id: x.id, computer: String(x.computer || "").slice(0, 80), at: Number(x.at) || 0 }));
  if (request.method === "GET") {
    try { return json({ ok: true, installs: shown(await getJson(bucket, key, [])) }); } catch (e) { return storageDown(e); }
  }
  if (request.method !== "POST") return err("method", 405);
  let body = {}; try { body = (await request.json()) || {}; } catch { body = {}; }
  const id = String((body && body.remove) || "");
  if (!INSTALL_ID.test(id)) return err("bad install", 400);
  try {
    const r = await updateJson(bucket, key, (list) => { const was = Array.isArray(list) ? list : []; return was.some((x) => x && x.id === id) ? was.filter((x) => !(x && x.id === id)) : undefined; }, { fallback: [] });
    return json({ ok: true, removed: r.wrote, installs: shown(r.value) });
  } catch (e) { return storageDown(e); }
}

/** The day's count of a person's local AI calls; false once it is used up. An account in CODER_NO_DAY_LIMIT is counted and never stopped. */
async function takeCall(env, bucket, uid, now, email = "") {
  const day = new Date(now).toISOString().slice(0, 10);
  const mail = String(email || "").trim().toLowerCase(), free = !!mail && emailsOf(env && env.CODER_NO_DAY_LIMIT).includes(mail);
  const cap = free ? Infinity : Number(env && env.CODER_LOCAL_CALLS_DAY) > 0 ? Number(env.CODER_LOCAL_CALLS_DAY) : LOCAL_CALLS_DAY;
  // (2026-12-13: counted with a conditional write, so calls made at the same moment by helpers and other chats are each
  // counted; a count that cannot be read throws (the call is refused, never counted from zero again).)
  const key = callsKey(uid, day), count = (c) => Number(c && c.n) || 0;
  let ok = true;
  const step = (c) => { ok = count(c) < cap; return ok ? { ...(c && typeof c === "object" && !Array.isArray(c) ? c : {}), n: count(c) + 1 } : undefined; };
  try { await updateJson(bucket, key, step, { fallback: { n: 0 }, tries: 8 }); }
  catch (e) {
    if (!(e instanceof StoreError) || e.code !== "busy") throw e;
    // So many calls at once that the count kept moving: count this one without the check rather than refuse it.
    const c = await getJson(bucket, key, { n: 0 });
    if (count(c) >= cap) return false;
    await putJson(bucket, key, { ...(c && typeof c === "object" && !Array.isArray(c) ? c : {}), n: count(c) + 1 });
    return true;
  }
  return ok;
}

/** `POST /api/coder/model` from a local chat's runner (X-Coder-Desktop): one AI call, with the server's key added here. */
export async function handleLocalModel(request, env, deps, { fetchFn = fetch, now = Date.now(), ctx } = {}) {
  if (request.method !== "POST") return err("method", 405);
  const bucket = env && env.CODER_BUCKET;
  if (!bucket) return err("storage is not available", 503);
  const key = String((env && env.XAI_API_KEY) || "");
  if (!key) return err("no AI key on Coder's server", 503);
  // (A page's fetch always has an Origin: the runner, a child of the desktop app, sends none.)
  if (request.headers.get("origin") !== null) return err("local chats run only in the desktop app", 403);
  const who = await signedIn(request, env, deps);
  if (who.res) return who.res;
  const uid = who.user.id;
  // (A storage read that fails is "try again" (503, which the runner's model calls retry), never "not the desktop app".)
  const chat = String(request.headers.get("x-coder-local-chat") || "");
  try {
    if (!(await desktopOk(env, bucket, uid, request.headers.get(DESKTOP_HEADER)))) return err("local chats run only in the desktop app", 403);
    if (!/^[a-z0-9][a-z0-9-]{2,40}$/.test(chat)) return err("not a local chat", 403);
    // (A PRIVATE CHAT, 2026-12-19, has no record here: the desktop app's credential is all it shows. coder-private.mjs.)
    if (!isPrivateChat(chat)) {
      const meta = await getJson(bucket, "coder/" + uid + "/" + chat + "/meta.json", null);
      if (!meta || meta.where !== "local") return err("not a local chat", 403);
    }
  } catch (e) { return storageDown(e); }
  if (Number(request.headers.get("content-length")) > MODEL_BODY_MAX) return err("that AI call is too large", 413);
  // (THE CALL AS ITS BYTES, 2026-12-18, as Coder's machine's route has done since 2026-11-14 (coder-model-gate.mjs
  //  modelCallBody): never made a string nor parsed whole, and only the fields the runner sends go on to xAI. Checked before
  //  the day's count, so a call that is refused is not counted.)
  const body = await bodyUpTo(request, MODEL_BODY_MAX);
  if (!body) return err("that AI call is too large", 413);
  const models = new Set([...CODER_MODELS.map((m) => m.id), coderModel(env)]);
  const made = modelCallBody(body, { models, cacheKey: await cacheKeyFor(uid + "/" + chat) });
  if (made.error) return err(made.error, made.status);
  // (In a team's place: whether work may go on there, and that this chat is being worked on; never its words. src/team-chats.mjs.)
  const no = await localWork(env, who.user, chat, now);
  if (no) return err(no.error, 403);
  let left;
  try { left = await takeCall(env, bucket, uid, now, who.user.email); } catch (e) { return storageDown(e); }
  // (Trying again can't help before tomorrow: marked so, else the runner took it for a busy moment and the turn seemed to hang. 2026-12-24.)
  if (!left) { const no = err(DAY_USED, 429); no.headers.set("x-should-retry", "false"); return no; }
  let r;
  const send = metered(env, uid, { fetchFn, turn: chat, who: /^gloopy/.test(chat) ? "mate" : "coder", email: who.user.email, ctx, searches: made.searches });
  try { r = await send(CODER_ENDPOINT, { method: "POST", body: made.bytes, headers: { authorization: "Bearer " + key, "content-type": "application/json" } }); }
  catch { return err("xAI could not be reached", 502); }
  const pass = {};
  for (const k of ["retry-after", "x-should-retry"]) { const v = r.headers.get(k); if (v) pass[k] = v; }
  return new Response(r.body, { status: r.status, headers: { "content-type": r.headers.get("content-type") || "application/json", "cache-control": "no-store", ...pass } });
}

/**
 * A LOCAL CHAT'S CONNECTORS (2026-12-02; Claude Code's desktop docs: "In local and SSH sessions, the desktop app delivers each
 * user's connected claude.ai connectors to Claude Code directly"): the account's connectors from Coder's Settings, for the
 * runner on the person's computer, which sends the desktop app's credential as for its AI calls (/api/coder/mcp with
 * X-Coder-Desktop). `{ list: true }`: the chat's connector tools (jobConnectors, kept under the local turn "local"); anything
 * else is one call, an answer to a connector's question or an mcp_tool hook's call (mcpCallFor). The sign-ins stay here.
 */
export const LOCAL_MCP_TURN = "local";
/** What the desktop app only reads here: a chat's lists of connectors, plugins and skills, and a skill's files. */
const localReads = (b) => !!b && (["list", "plugins", "skills", "mateSkills"].some((k) => b[k] === true) || !!b.coderSkillFile || !!b.mateSkillFile || typeof b.mateSkillUsed === "string");
export async function handleLocalMcp(request, env, deps, { fetchFn = fetch, now = Date.now() } = {}) {
  if (request.method !== "POST") return err("method", 405);
  let bucket = env && env.CODER_BUCKET;
  if (!bucket) return err("storage is not available", 503);
  if (request.headers.get("origin") !== null) return err("local chats run only in the desktop app", 403);
  const who = await signedIn(request, env, deps);
  if (who.res) return who.res;
  const uid = who.user.id;
  const chat = String(request.headers.get("x-coder-local-chat") || "");
  let meta = null;
  try {
    if (!(await desktopOk(env, bucket, uid, request.headers.get(DESKTOP_HEADER)))) return err("local chats run only in the desktop app", 403);
    if (!/^[a-z0-9][a-z0-9-]{2,40}$/.test(chat)) return err("not a local chat", 403);
    meta = isPrivateChat(chat) ? privateMeta(chat) : await getJson(bucket, "coder/" + uid + "/" + chat + "/meta.json", null);
  } catch (e) { return storageDown(e); }
  if (!meta || meta.where !== "local") return err("not a local chat", 403);
  meta = mateMeta(meta, request);
  let body = null;
  try { body = JSON.parse((await request.text()).slice(0, 2_000_000)); } catch { body = null; }
  // (WITHOUT A PLAN, 2026-12-31: its lists can be read; no connector is used. plan-lock.mjs.)
  if (!localReads(body)) { const no = await withoutPlan(env, uid, who.user.email); if (no) return no; }
  // A PRIVATE CHAT'S CONNECTORS (2026-12-19): the account's connectors work in it, but nothing of the chat is kept here. Its
  // map of tool names is worked out again for each call from the account's connectors (privateView), never saved; a question
  // a connector asks is cancelled, as for a call that can't ask (its answer would have to be kept here to reach the call).
  if (isPrivateChat(chat)) {
    if (body && body.answer) return err(PRIVATE_NO_ASK, 400);
    bucket = privateView(bucket, uid, chat, sideOfChat(meta));
    if (body && typeof body === "object") body = { ...body, ask: false };
  }
  // (A connector whose server sent list_changed is read again first, 2026-12-09: refreshChanged.)
  // (`syncedOff`, 2026-12-09: the account plugins this computer turned off (syncAccountPlugins, "<name>@synced": false); their
  // connectors are left out of this chat's list, as the rest of those plugins is.)
  if (body && body.list === true) {
    await refreshChanged(env, bucket, uid, { fetchFn, now, side: sideOfChat(meta) }).catch(() => 0);
    // (Lists older than an hour are read again behind the answer, for the next message, as for a cloud chat: one on the computer never saw an
    // app's new tools. 2026-12-29.)
    if (deps.ctx && typeof deps.ctx.waitUntil === "function") deps.ctx.waitUntil(refreshTools(env, bucket, uid, { fetchFn, now, side: sideOfChat(meta) }).catch(() => {}));
    // (ONE CONNECTOR, TWO PLACES, 2026-12-11: `hideUrls`, this computer's web servers that are on; a web connector at the same
    // URL is left out of this chat and named in connectorsHidden, as Claude Code hides a claude.ai connector a local server
    // duplicates.)
    const hid = Array.isArray(body.hideUrls) ? hiddenByLocal(await readConnectors(bucket, uid, sideOfChat(meta)).catch(() => []), body.hideUrls.slice(0, 100)) : [];
    const m = await withSyncedOff(bucket, uid, meta, body.syncedOff);
    const m2 = hid.length ? { ...m, connectorsOff: [...(Array.isArray(m.connectorsOff) ? m.connectorsOff : []), ...hid.map((c) => c.id)] } : m;
    const out = await jobConnectors(bucket, uid, chat, LOCAL_MCP_TURN, m2, false, { tell: true });
    // (No answer is not "none": the chat keeps the list it has. 2026-12-29.)
    if (out.connectorsDown) return err(STORE_TROUBLE, 503);
    return json(hid.length ? { ...out, connectorsHidden: hid.map((c) => ({ name: String(c.name || ""), url: String(c.url || "") })) } : out);
  }
  // (THE ACCOUNT PLUGINS' HOOKS, AGENTS AND FILES, 2026-12-09: as a cloud turn got them (ownerPluginParts), so a local chat
  // loads the account's plugins whole, as Claude Code loads synced plugins. No model call.)
  if (body && body.plugins === true) { try { return json({ ok: true, ...(await ownerPluginParts(bucket, uid, env)) }); } catch { return err(STORE_TROUBLE, 503); } }
  // (When storage fails, both answer 503, so the chat keeps the ones it last had: an empty answer took every plugin and skill
  // out of the chat. 2026-12-22.)
  // (THE ACCOUNT'S SKILLS, 2026-12-06: saved "Yours" skills and the account plugins' skills, as the cloud route sent them with
  // each turn (ownerSkills). No model call. Live check: a skill added from Discover was "Unknown command" in a local chat.)
  // (`commands: false` is how a Mate on this computer asks in an app from before 2026-12-26: it gets the Mates' own skills, by the shape it knows.)
  if (body && body.skills === true) { try { return json({ ok: true, skills: body.commands === false ? await skillsForMate(bucket, uid, { user: who.user, old: true }) : await ownerSkills(bucket, uid, {}) }); } catch { return err(STORE_TROUBLE, 503); } }
  // THE MATES' OWN SKILLS (mate-skills.mjs, 2026-12-26): the ones that are on, one of their files, and that one was used. (Not counted from a
  // private chat, which leaves nothing on the server.)
  if (body && body.mateSkills === true) { try { return json({ ok: true, mateSkills: await skillsForMate(bucket, uid, { user: who.user }) }); } catch { return err(STORE_TROUBLE, 503); } }
  if (body && body.coderSkillFile) return coderSkillFile(bucket, uid, body.coderSkillFile);
  if (body && body.mateSkillFile) return skillFile(bucket, uid, body.mateSkillFile);
  if (body && typeof body.mateSkillUsed === "string") { if (!isPrivateChat(chat)) try { await countUses(bucket, uid, { [body.mateSkillUsed]: 1 }, now); } catch { return err(STORE_TROUBLE, 503); } return json({ ok: true }); }
  return mcpCallFor(env, bucket, uid, chat, LOCAL_MCP_TURN, meta, body, { fetchFn, now, signal: request.signal, ctx: deps.ctx });
}

/** What a connector's question in a private chat is answered with. */
export const PRIVATE_NO_ASK = "A connector's question can't be answered in a private chat.";
/**
 * THE BUCKET AS A PRIVATE CHAT'S CONNECTOR CALLS SEE IT (2026-12-19): everything of the account as it is (its connectors and
 * their sign-ins); the chat's own files are not there and are never written: a write under `coder/<uid>/<chat>/` is dropped,
 * and its tool map (jobToolsKey) is the one jobConnectors would have kept, made now from the account's connectors.
 */
export function privateView(bucket, uid, chat, side = "coder") {
  const mine = "coder/" + uid + "/" + chat + "/", mapKey = jobToolsKey(uid, chat);
  const asObject = (value) => { const text = JSON.stringify(value); return { text: async () => text, json: async () => JSON.parse(text), etag: "", httpEtag: "" }; };
  return new Proxy(bucket, {
    get(target, prop) {
      if (prop === "get") return async (key, ...rest) => {
        if (key === mapKey) {
          const all = await readConnectors(target, uid, side).catch(() => []);
          const allOff = (await readConnectorSettings(target, uid, side).catch(() => ({ allOff: true }))).allOff === true; // (can't be read: none, never all)
          return asObject({ turn: LOCAL_MCP_TURN, map: toolsFor(all, [], [], { allOff }).map });
        }
        if (String(key).startsWith(mine)) return null;
        return target.get(key, ...rest);
      };
      if (prop === "put" || prop === "delete") return async (key, ...rest) => (String(key).startsWith(mine) ? null : target[prop](key, ...rest));
      const v = target[prop];
      return typeof v === "function" ? v.bind(target) : v;
    },
  });
}

/** A new local chat's record, from the page's `{ computer, computerId, folder }`; null when they are not usable. */
export function localChatMeta(id, body, now = Date.now()) {
  const folder = typeof body.folder === "string" ? body.folder.slice(0, 1000) : "";
  const computer = typeof body.computer === "string" ? body.computer.slice(0, 80) : "";
  const computerId = typeof body.computerId === "string" && INSTALL_ID.test(body.computerId) ? body.computerId : "";
  if (!folder || !computer || !computerId) return null;
  const name = folder.split(/[\\/]/).filter(Boolean).pop() || folder;
  // Manual first: the commands touch the person's real files (the plan's Permissions).
  // (kind: a GitHub chat or a folder chat, never both: chat-kind.mjs, owner 2026-12-10.)
  // (envId: the saved environment the chat was started from, shown in its top bar; its folders and variable names stay on the computer. 2026-12-11.)
  const envId = typeof body.env === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(body.env) ? body.env : "";
  return { id, name, repo: "", title: "", base: "", branch: "", turn: 0, saved: 0, status: "idle", pr: null, at: now, noRepo: true, where: "local", computer, computerId, folder, mode: "default", kind: chatKind(body.kind, folder), ...(envId ? { envId } : {}) };
}

/** Which cloud actions a local chat refuses: all but LOCAL_ALLOWED (nothing may start or steer Coder's machine for it). */
// (An allow list, 2026-11-30: a local chat answers only these here; anything else would reach for a Coder machine it has not.)
// (And /autocompact, 2026-12-04: the chat's own auto-compact window is kept on its record and sent with each local turn.)
export const LOCAL_ALLOWED = new Set(["", "local-save", "local-setup", "share", "archive", "title", "rename", "btw", "goal", "autocompact"]);
export const LOCAL_REFUSED = { has: (a) => !LOCAL_ALLOWED.has(String(a || "")) };
export const livesOn = (meta) => "This chat lives on " + (meta.computer || "another computer") + ". Open it in the desktop app there to continue.";

/** POST /projects/<id>/local-save `{ events, messages, title }`: the page saves a local turn's steps, as cloud chats keep theirs. */
// (2026-12-13, the audit's "chat history wipe": the stored steps are read with coder-store's getJson, which throws when the
// read fails, and written back with updateJson (only if the file is still as it was read). A save whose read fails throws
// and the route answers 503: the page sends the same steps again. Before, a failed read counted as "no steps yet" and the
// file was written over with only the new ones.)
// (`again: true`: the page is sending a save again because it never saw the first one answered. The steps at the front of
// the batch that the stored list already ends with are not added twice: all of them when the first copy did arrive, the
// first part when a later save carries an unanswered one in front of its own.)
function notYetStored(was, add) {
  const a = add.map((e) => JSON.stringify(e)), w = was.slice(-a.length).map((e) => JSON.stringify(e));
  for (let n = Math.min(a.length, w.length); n > 0; n--) {
    let same = true;
    for (let i = 0; i < n && same; i++) same = w[w.length - n + i] === a[i];
    if (same) return add.slice(n);
  }
  return add;
}
/** The conversation as it is kept: the last MESSAGES_KEPT parts, from a message of the person's on. (2026-12-22: a longer one was cut at
 *  the 2,000th part wherever that fell, so it could begin with the result of a call that was no longer there, which the model's
 *  service refuses: the chat could not go on.) */
export const MESSAGES_KEPT = 6000;
export function keptMessages(list) {
  const all = list.filter((m) => m && typeof m === "object");
  if (all.length <= MESSAGES_KEPT) return all;
  const last = all.slice(-MESSAGES_KEPT), at = last.findIndex((m) => m.role === "user");
  return at > 0 ? last.slice(at) : last;
}
/** The chat's steps with new ones added: past `max`, the oldest go, and the chat says so at its top (2026-12-22; it said nothing). */
export function keptSteps(old, more, max) {
  const all = [...old, ...more];
  if (all.length <= max) return all;
  const kept = all.filter((e) => !(e && e.trimmed === true)).slice(-(max - 1));
  return [{ at: Number(kept[0] && kept[0].at) || 0, type: "note", trimmed: true, text: "This chat is very long: only its last " + max.toLocaleString("en-US") + " steps are kept here. The earlier ones are no longer shown." }, ...kept];
}
export async function saveLocalTurn(bucket, uid, meta, body, { maxEvents = 4000, now = Date.now() } = {}) {
  const k = (f) => "coder/" + uid + "/" + meta.id + "/" + f;
  // (`replace`: the chat's whole list of steps, after /rewind's Restore chat, 2026-12-02; otherwise the turn's, added at the end.)
  const replace = body.replace === true;
  const again = body.again === true;
  const append = (add) => updateJson(bucket, k("events.json"), (was) => { const old = Array.isArray(was) ? was : [], more = again ? notYetStored(old, add) : add; return more.length ? keptSteps(old, more, maxEvents) : undefined; }, { fallback: [] });
  // STEPS SAVED AS THE TURN GOES (2026-12-04, `partial: true`): the page sends a running turn's new steps every few seconds,
  // so leaving, reloading or closing the app mid-turn keeps what was done so far. Only the steps are added (and the title of
  // a chat that has none): the conversation, the turn count and the rest wait for the turn's end.
  // (`note: true` was voice mode's "Voice chat" item, sent when the bubble closed. The owner, 2026-12-17: "keep the transcript
  // but that doesn't go into the actual chat". Such a save, from an app not yet updated, now writes nothing and changes nothing.)
  if (body.note === true && !replace) return meta;
  // (`after: true`, 2026-12-19: a step that came after the turn's end was saved, the security review's note (Settings,
  // "Security review after each turn"): only added to the steps; the chat's record and conversation stay as they are.)
  if (body.after === true && !replace) {
    const add = Array.isArray(body.events) ? body.events.filter((e) => e && typeof e === "object" && typeof e.type === "string").slice(0, 20) : [];
    if (add.length) await append(add);
    return meta;
  }
  if (body.partial === true && !replace) {
    const add = Array.isArray(body.events) ? body.events.filter((e) => e && typeof e === "object" && typeof e.type === "string").slice(-maxEvents) : [];
    if (add.length) await append(add);
    return localTurnMeta(meta, body, now);
  }
  const events = Array.isArray(body.events) ? body.events.filter((e) => e && typeof e === "object" && typeof e.type === "string").slice(-maxEvents) : [];
  if (replace) await putJson(bucket, k("events.json"), events.slice(-maxEvents));
  else await append(events);
  if (Array.isArray(body.messages)) await putJson(bucket, k("messages.json"), keptMessages(body.messages));
  return localTurnMeta(meta, body, now);
}

/**
 * The chat's record after a local save, from the record AS IT IS NOW (`meta`) and the save's body. Only the fields a save
 * owns are changed (the first title, the turn's name, context, goal, turn mark, folder, turn count, status, time), so the
 * route can apply it to a freshly read record and keep a rename, a mode, an archive or a goal set while the save ran.
 * Nothing is read or written here.
 */
export function localTurnMeta(meta, body, now = Date.now()) {
  // (`note: true`, the old voice chat item: the chat's record stays as it is. 2026-12-17.)
  if (body.note === true && body.replace !== true) return meta;
  // (`after: true`, a step added after the turn's end: the record stays as it is too. 2026-12-19.)
  if (body.after === true && body.replace !== true) return meta;
  if (body.partial === true && body.replace !== true) {
    const t = typeof body.title === "string" && body.title.trim() && !meta.title ? [...body.title.trim()].slice(0, 80).join("") : meta.title;
    // (A TURN WITH STEPS SAVED AND NO END YET, `turnOpen`, 2026-12-13: set by the steps saved as the turn goes, dropped by the
    // turn's last save. A chat opened with it still set, and no turn running on its computer, was cut off: the page says so.)
    return { ...meta, title: t, convoEnded: undefined, turnOpen: Number(meta.turnOpen) > 0 ? meta.turnOpen : now, at: now };
  }
  // (A save sent again whose first copy did reach the record, by its `saveId`: the record stays as it is.)
  const saveId = typeof body.saveId === "string" && /^[\w-]{6,64}$/.test(body.saveId) ? body.saveId : "";
  if (body.again === true && saveId && meta.lastSave === saveId) return meta;
  const title = typeof body.title === "string" && body.title.trim() && !meta.title ? [...body.title.trim()].slice(0, 80).join("") : meta.title;
  // THE NAME THE TURN GAVE THE CHAT (2026-12-03 e: a local chat's plan named it, the note said so, but the header kept the
  // first message): as a cloud turn's are taken (coder-routes.mjs, hookTitle and planTitle): a hook's or /rename's name is
  // the chat's own; a plan's, only while the chat has no name of its own.
  const clean = (t, n) => (typeof t === "string" && t.trim() ? t.trim().replace(/\s+/g, " ").slice(0, n) : "");
  const hookTitle = clean(body.sessionTitle, 200), planTitle = hookTitle || meta.titleCustom === true ? "" : clean(body.planTitle, 80);
  const named = hookTitle ? { title: hookTitle, titleCustom: true } : planTitle ? { title: planTitle } : {};
  // WHAT FILLS THE CONVERSATION as of Coder's last answer, for /context (2026-12-02), as a cloud turn's end keeps it; a /clear
  // or a Restore chat empties it (`context: null`) until the next answer.
  const ctx = body.context === null ? { context: null } : body.context && typeof body.context === "object" && !Array.isArray(body.context) && JSON.stringify(body.context).length < 200_000 ? { context: body.context } : {};
  // /goal IN A LOCAL CHAT (2026-12-03): the turn's goal check updates the chat's goal as a cloud job's end does (goalAfter);
  // a /clear clears it, as a cloud chat's /clear does.
  const goal = body.cleared === true ? { goal: null } : body.goal && typeof body.goal === "object" ? goalAfter(meta.goal, body.goal, now) : {};
  // (WHICH TURN OF THE RUNNER THIS SAVED, its start time: a page that opens the chat later knows a finished turn the runner
  // still holds was already saved, and takes up one that was not. 2026-12-04.)
  const turnAt = Number.isFinite(Number(body.turnAt)) && Number(body.turnAt) > 0 ? { localTurnAt: Math.round(Number(body.turnAt)) } : {};
  // WHERE THE TURN'S COMMANDS LEFT OFF (2026-12-08, the owner: "match Claude Code"), kept as a cloud turn's `cwd` is and sent
  // with the next local turn: a chat inside a worktree comes back to it, isolated, after a reload or a resume. `null` clears it.
  const cwdNow = body.cwd === null ? { cwd: undefined } : typeof body.cwd === "string" && /^(\/|[A-Za-z]:[\\/])/.test(body.cwd) && body.cwd.length <= 1000 ? { cwd: body.cwd } : {};
  const out = { ...meta, title, ...named, ...ctx, ...goal, ...turnAt, ...cwdNow, ...(saveId ? { lastSave: saveId } : {}), turn: (Number(meta.turn) || 0) + 1, status: "idle", at: now };
  // (Coder has no end_conversation since 2026-12-08: an old chat's convoEnded mark is dropped, and never locks it.)
  delete out.convoEnded;
  delete out.turnOpen;
  return out;
}
