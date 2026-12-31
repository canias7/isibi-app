// CODER'S WORKER: gofarther.dev (the page and /api/coder/*) and its own storage. No cloud machines of its own since 2026-12-03
// (owner: "just dont use cloudfare for the vm … live the worker there"): chats run in the desktop app's Local mode.
import { DOWNLOADS } from "./src/coder-downloads.mjs";
import { handleDesktopDownload, isDesktopDownload } from "./src/coder-desktop-dl.mjs";
import { handleGitSource, isGitSource } from "./src/coder-git-source.mjs";
import { handleLegal, isLegalPath } from "./src/coder-legal.mjs";
import { serveMarketplace, MARKETPLACE_PATH } from "./src/gofarther-marketplace.mjs";
import { handleCoder } from "./src/coder-routes.mjs";
import { authUser } from "./src/coder-auth.mjs";
import { corsHeaders, PAGE_RUNTIME_PATH } from "./src/coder-cors.mjs";
import { servePage, servePageWrapper, pageNotThere, PAGE_LINK_PATH, PAGE_CONTENT_PATH, INVITE_PATH, serveInvite } from "./src/coder-page.mjs";
import { servePageContent } from "./src/coder-artifacts.mjs";
import { handleSignin } from "./src/coder-signin.mjs";
import { handleMfa } from "./src/coder-twofactor.mjs";
import { handleOAuth, isOAuthPath } from "./src/coder-oauth.mjs";
import { handleEgress, EGRESS_PATH } from "./src/coder-egress.mjs";
import { handleLive, LIVE_PATH, handleLivePic, LIVE_PIC_PATH } from "./src/coder-live.mjs";
import { handlePreview, previewLabel } from "./src/coder-apppreview.mjs";
import { hostAwayMinute } from "./src/host-away.mjs";
import { sweepSignInRecords } from "./src/signin-records.mjs";
import { sweepSessions } from "./src/connector-sessions.mjs";
import { endedTick, noteUse, EVERY_MIN } from "./src/signin-ended.mjs";
import { coderCloudOf } from "./src/coder-cloud.mjs";
import { handleGit, GIT_PATH } from "./src/coder-git.mjs";
import { handleModel, MODEL_PATH } from "./src/coder-model-gate.mjs";
import { handleLocalModel, handleLocalMcp, handleDesktopRegister, handleDesktopInstalls, DESKTOP_PATH, DESKTOP_INSTALLS_PATH, DESKTOP_HEADER } from "./src/coder-local.mjs";
import { coderAllowed, CLOUD_PAUSED, readPermissions } from "./src/coder-routes.mjs";
import { handleDesktopVault, DESKTOP_VAULT_PATH } from "./src/gloopy-desktop.mjs";
import { handleMcp, MCP_PATH } from "./src/coder-mcp.mjs";
import { handleEnvApi, handleLocalEnv, ENV_PATH, handleDesktopGitToken, DESKTOP_GIT_PATH } from "./src/coder-envapi.mjs";
import { installationToken, alertsOnGithub } from "./src/coder-mentions.mjs";
import { alertsClock } from "./src/alerts-clock.mjs";
import { gloopyCloudOf } from "./src/gloopy-cloud.mjs";
import { runReviewJobs } from "./src/coder-review.mjs";
import { handleWake, WAKE_PATH } from "./src/coder-watch.mjs";
import { controlKeySync } from "./src/coder-control.mjs";
import { StoreError, STORE_TROUBLE } from "./src/coder-store.mjs";
import { voiceLine, VOICE_LINE_PATH } from "./src/plan-voice.mjs";
import { plansOn, teamsOn } from "./src/plan-config.mjs";
import { handlePlan, PLAN_PATH, PLAN_DONE_PATH, donePage } from "./src/plan-routes.mjs";
import { PlaceStop, stopAnswer } from "./src/team-place.mjs";
import { isSeatPass, seatPassOk } from "./src/team-view.mjs";
import { handleTeam, noted, TEAM_PATH } from "./src/team-routes.mjs";
import { handleSso, isSsoPath, companyUser } from "./src/team-sso.mjs";
import { handleSecure, isSecurePath } from "./src/team-secure-routes.mjs";
import { handleMessages, MESSAGES_PATH } from "./src/messages-routes.mjs";
import { MessagesRoom } from "./src/messages-room.mjs";
import { tellRoom, renewLines, messagesOn } from "./src/messages-config.mjs";
import { handleRemote, REMOTE_PREFIX } from "./src/coder-remote.mjs";
import { bodyUpTo } from "./src/host-cloud.mjs";

/** The most a sign-in's request may hold: addresses, codes and tickets are a few KB. */
const AUTH_BODY_MAX = 64 * 1024;

/** Each account's plan and use, one object an account (2026-12-25, src/plan-ledger.mjs; the binding PLAN_ACCOUNT). */
export { PlanAccount } from "./src/plan-ledger.mjs";
/** Each team, one object a team (2026-12-25, src/team-ledger.mjs; the binding TEAM). */
export { Team } from "./src/team-ledger.mjs";
/** Each team's Messages, one object a team (2026-12-25, src/messages-room.mjs; the binding TEAM_ROOM): it asks Coder's own API as whoever typed @Coder or @Mate. */
export class TeamRoom extends MessagesRoom {
  constructor(state, env) { super(state, env, { coder: (req, who) => coderAs(req, env, state, who) }); }
}
const coderAs = (req, env, ctx, who) => { const m = machinesFor(env, ctx); return handleCoder(req, env, ctx, { authUser: async () => who, container: m.container, dropMachine: m.drop, cloudPaused: true }); };

/** The key that locked Coder's cloud machine's control panel (src/coder-control.mjs); kept for the code that still imports it. */
export { controlKeySync };

/**
 * NO CLOUD MACHINES (owner, 2026-12-03): the CoderContainer class and its container are gone (wrangler.jsonc, migration
 * "v2" deletes the class). Anything that would still reach for a machine gets the paused answer, and every route that
 * would start or continue a cloud chat or Gloopy says so first (src/coder-routes.mjs, CLOUD_PAUSED).
 */
export function machinesFor() {
  const paused = () => Response.json({ error: CLOUD_PAUSED, paused: true }, { status: 503 });
  return { kind: "none", paused: true, sign: (req) => req, container: () => ({ fetch: async () => paused() }), drop: async () => {} };
}

/**
 * WHAT THE EVERY-MINUTE TIMER DOES: NOTHING, WHILE THE CLOUD IS PAUSED (owner, 2026-12-05: stop, not delete). Its last job
 * was the server's code review (src/coder-review.mjs runReviewJobs: it called Grok with the server's key and posted to GitHub
 * as Coder's app). With `cloudPaused`, which `scheduled` below always says, the timer reads no stored record, calls no model
 * and calls GitHub for nothing; a review job left in coder/review/jobs/ stays as it is. OLD CLOUD SCHEDULED TASKS were stopped
 * the same day (src/coder-schedules.mjs runCoderCrons is not called): coder/<uid>/triggers.json, coder/<uid>/<chat>/crons.json,
 * coder/trigger-due/ and coder/cron-due/ stay as they are. To run reviews again: pass `cloudPaused: false` here (and in
 * the routes below). test/stop-review-1205.test.mjs and test/stop-cloud-tasks-1205.test.mjs hold this.
 *
 * THE TIMER ITSELF WAS AWAY FROM 2026-12-05 TO 2026-12-27. It is back for the alerts alone (`alertsMinute` below); this part of it
 * still does nothing. test/no-cron-1205.test.mjs holds this.
 */
export async function everyMinute(env, ctx, { cloudPaused = false } = {}) {
  if (env.CODER_ON !== "on") return 0;
  // (CLOUD CHATS PAUSED, 2026-12-03: the @coder jobs, watched and background jobs, Gloopy's schedules, page wakes, scheduled
  // prompts and auto-fix all ran on a cloud machine, so they no longer run here.)
  if (cloudPaused === true) return 0;
  const work = [];
  const job = (p) => { work.push(p); ctx.waitUntil(p); };
  // CODE REVIEW (owner item 11, like Claude Code's): the reviews GitHub's news asked for, as Coder's app.
  job(runReviewJobs(env, { token: (i) => installationToken(env, i) }).catch((e) => console.log("coder review: " + String((e && e.message) || e).slice(0, 200))));
  // ALL OF IT AWAITED (live test, 2026-11-07): Cloudflare waits for what this returns, up to 15
  // minutes, and a GitHub job's start can take minutes (its machine first fetching Coder's image).
  await Promise.all(work);
  return work.length;
}

/**
 * THE ALERTS, ONCE A MINUTE (2026-12-27; src/alerts-clock.mjs): what is due is looked at, whether the computer that runs the cloud chats is on
 * or not. Nothing at all without the alerts' database or while cloud chats are off; with nothing due, one question to the database.
 */
export async function alertsMinute(env, ctx, { fetchFn = fetch, now = Date.now() } = {}) {
  if (!env || env.CODER_ON !== "on" || !env.ALERTS_DB || !env.CODER_BUCKET) return null;
  const mate = gloopyCloudOf(env, { fetchFn }), cloud = coderCloudOf(env, { fetchFn }), coder = (req, who) => coderAs(req, env, ctx, who);
  if (!mate && !cloud) return null;
  const open = (c) => (c ? (x) => c.allowed({ email: x.email }) : null);
  return alertsClock(env, { coder, fetchFn, ctx, mates: open(mate), coders: open(cloud), github: (event, p, delivery) => alertsOnGithub(env, { coder, fetchFn, mate, cloud, ctx }, event, p, delivery) }, now);
}

/**
 * A SIGN-IN THAT ENDED, SAID BEFORE THE SCHEDULE THAT NEEDS IT RUNS (2026-12-29; src/signin-ended.mjs): every EVERY_MIN minutes, whether the
 * computer that runs the cloud chats is on or not. Nothing at all while cloud chats are off. No AI call.
 */
export async function signInsMinute(env, { fetchFn = fetch, now = Date.now() } = {}) {
  if (!env || env.CODER_ON !== "on" || !env.CODER_BUCKET || new Date(now).getUTCMinutes() % EVERY_MIN) return null;
  const mate = gloopyCloudOf(env, { fetchFn }), cloud = coderCloudOf(env, { fetchFn }), open = (c) => (c ? (x) => c.allowed({ email: x.email }) : null);
  return mate || cloud ? endedTick(env, { mates: open(mate), coders: open(cloud), fetchFn }, now) : null;
}

export default {
  // THE ALERTS' TIMER (wrangler.jsonc, "crons"): theirs alone. The older every-minute work stays stopped (`cloudPaused`, above).
  async scheduled(event, env, ctx) {
    await everyMinute(env, ctx, { cloudPaused: true });
    await alertsMinute(env, ctx).catch((e) => console.log("alerts: " + String((e && e.message) || e).slice(0, 300)));
    // (And every five minutes the sign-ins that ended and that a schedule needs soon: src/signin-ended.mjs.)
    await signInsMinute(env, { now: Number(event && event.scheduledTime) || Date.now() }).catch((e) => console.log("sign-in ended: " + String((e && e.message) || e).slice(0, 300)));
    // (And an email to Coder's makers when the cloud's computer has gone quiet: src/host-away.mjs; nothing where that email isn't set up.)
    await hostAwayMinute(env).catch((e) => console.log("host away: " + String((e && e.message) || e).slice(0, 300)));
    // (And every ten minutes the chats' sessions with their apps whose time is over: src/connector-sessions.mjs.)
    await sweepSessions(env, Number(event && event.scheduledTime) || Date.now()).catch((e) => console.log("connector sessions: " + String((e && e.name) || "error")));
    // (And every ten minutes the sign-ins nobody came back for: src/signin-records.mjs.)
    await sweepSignInRecords(env, Number(event && event.scheduledTime) || Date.now()).catch((e) => console.log("sign-in records: " + String((e && e.name) || "error")));
  },
  async fetch(request, env, ctx) {
    // NOTHING LEAVES THIS WORKER AS CLOUDFLARE'S OWN ERROR PAGE (2026-12-22): an address with a broken "%", storage that fails
    // part way or a fault of ours is answered as every other refusal is, in words the page and the app can show and act on.
    try { return await answer(request, env, ctx); }
    catch (e) { return wentWrong(e, request, env); }
  },
};

/** (A team somebody is in by coming in through their company is on their own list too.) */
const teamKept = (env, uid, id) => noted(env.CODER_BUCKET, uid, id);
/** The answer for an error no route caught: 400 for a broken address, 503 "try again" for storage, 500 for anything else. */
export function wentWrong(e, request, env) {
  const headers = { "content-type": "application/json", "cache-control": "no-store", ...(PAGE_RUNTIME_PATH.test(new URL(request.url).pathname) ? { "access-control-allow-origin": "*" } : corsHeaders(request, env)) };
  // (A team's place this person can't use now, or not any more: said as it is, never as a sign-out.)
  if (e instanceof PlaceStop) { const r = stopAnswer(e); for (const [k, v] of Object.entries(headers)) r.headers.set(k, v); return r; }
  if (e instanceof URIError) return new Response(JSON.stringify({ error: "That address is not one of Coder's." }), { status: 400, headers });
  const store = e instanceof StoreError || /^R2|\bR2\b|internal error|storage/i.test(String((e && e.message) || ""));
  console.log("coder: " + new URL(request.url).pathname.slice(0, 120) + " failed: " + String((e && e.stack) || e).slice(0, 600));
  return new Response(JSON.stringify(store ? { error: STORE_TROUBLE, retry: true } : { error: "Something went wrong on Coder's server. Try again in a minute." }), { status: store ? 503 : 500, headers });
}

async function answer(request, env, ctx) {
    const url = new URL(request.url);
    // A CLOUD CHAT'S APP, ON ITS OWN ADDRESS (2026-12-25, src/coder-apppreview.mjs): nothing else of this Worker answers there.
    if (previewLabel(env, url.hostname)) return handlePreview(request, env, { chatOf: (uid, id) => { const c = coderCloudOf(env); return c ? c.chat(uid, id) : null; } });
    // (A PAGE'S OWN CALLS, live test 2026-12-02: a page at /page/<link> runs in an origin-null sandbox and calls its database at
    // /api/coder/artifact-db/...; that route answers its own preflight and CORS (src/gloopy-pages.mjs dbAnswer). The rest of the
    // API keeps gofarther.dev's rules.)
    const ownCors = PAGE_RUNTIME_PATH.test(url.pathname);
    const cors = ownCors ? {} : corsHeaders(request, env);
    if (request.method === "OPTIONS" && !ownCors) return new Response(null, { status: 204, headers: cors });
    // (Signing in: read only as far as its limit, as nobody is signed in yet. It is a few addresses, codes and tickets.)
    if (url.pathname.startsWith("/api/auth/") && request.body) {
      const b = await bodyUpTo(request, AUTH_BODY_MAX);
      if (!b) return new Response(JSON.stringify({ error: "That is too large." }), { status: 413, headers: { ...cors, "content-type": "application/json", "cache-control": "no-store" } });
      request = new Request(request.url, { method: request.method, headers: request.headers, body: b });
    }
    let res;
    if (isSeatPass(request) && !seatPassOk(request, url)) {
      // A TEAMMATE'S SEAT IS OPEN IN THE PAGE THAT ASKS (2026-12-26, src/team-view.mjs): it can only look, and only at that.
      throw new PlaceStop("view");
    } else if (isOAuthPath(url.pathname)) {
      // SIGN IN WITH APPLE, GOOGLE OR GITHUB (2026-12-11): coder-oauth.mjs.
      res = await handleOAuth(request, env);
    } else if (isSsoPath(url.pathname)) {
      // SIGN IN THROUGH A COMPANY (2026-12-25): src/team-sso.mjs.
      res = await handleSso(request, env, { remember: teamKept });
    } else if (url.pathname.startsWith("/api/auth/mfa/")) {
      // TWO-FACTOR WITH AN AUTHENTICATOR APP (2026-12-19): src/coder-twofactor.mjs.
      res = await handleMfa(request, env);
    } else if (url.pathname.startsWith("/api/auth/")) {
      res = await handleSignin(request, env, { remember: teamKept });
    } else if (url.pathname === WAKE_PATH && env.CODER_ON === "on") {
      // A CHAT WOKEN AT ONCE (Bash docs pass 8): its machine says a background command ended or a monitor printed.
      const m = machinesFor(env, ctx);
      const coder = (req, who) => handleCoder(req, env, ctx, { authUser: async () => who, container: m.container, dropMachine: m.drop, cloudPaused: true });
      res = await handleWake(request, env, { coder });
    } else if (url.pathname === MCP_PATH) {
      // YOUR CONNECTORS' SIGN-INS STAY HERE (2026-11-10): the machine's connector tool calls, with its job's pass.
      // (A LOCAL CHAT'S, 2026-12-02: from the desktop app's runner, with the person's sign-in and the app's credential.)
      res = request.headers.get(DESKTOP_HEADER) !== null ? await handleLocalMcp(request, env, { authUser: (r) => authUser(r, env), coderAllowed, ctx }) : await handleMcp(request, env, { used: noteUse, ctx });
    } else if (url.pathname === ENV_PATH) {
      // WHAT A CHAT'S RUNNER ASKS CODER'S SERVER (src/coder-envapi.mjs): a cloud job's, with its job's pass.
      // (A LOCAL CHAT'S, 2026-12-04: from the desktop app's runner, with the person's sign-in and the app's credential: pages.)
      res = request.headers.get(DESKTOP_HEADER) !== null ? await handleLocalEnv(request, env, { authUser: (r) => authUser(r, env), coderAllowed, cloudPaused: true }) : await handleEnvApi(request, env);
    } else if (url.pathname.startsWith(REMOTE_PREFIX)) {
      // REMOTE CONTROL (2026-12-10, src/coder-remote.mjs): the desktop app publishes connected chats and pulls the phone's commands.
      res = await handleRemote(request, env, { authUser: (r) => authUser(r, env), coderAllowed });
    } else if (url.pathname === DESKTOP_INSTALLS_PATH) {
      // THE ACCOUNT'S DESKTOP SIGN-INS (2026-12-18): listed, and one ended (the app's own sign-out ends its own).
      res = await handleDesktopInstalls(request, env, { authUser: (r) => authUser(r, env), coderAllowed });
    } else if (url.pathname === DESKTOP_VAULT_PATH) {
      // A SAVED LOGIN OR CARD FOR GLOOPY ON THE PERSON'S COMPUTER (2026-12-24): the desktop app's main process only, as above.
      res = await handleDesktopVault(request, env, { authUser: (r) => authUser(r, env), coderAllowed, readPermissions });
    } else if (url.pathname === VOICE_LINE_PATH) {
      // VOICE MODE'S TALK, COUNTED (2026-12-25, src/plan-voice.mjs): a WebSocket, with the pass the app was given.
      res = await voiceLine(request, env, ctx);
      if (res.status === 101) return res;
    } else if (url.pathname === PLAN_PATH || url.pathname.startsWith(PLAN_PATH + "/")) {
      // THE PLAN (2026-12-25, src/plan-routes.mjs): what the account has and used, buying, and the payment service's news.
      res = await handlePlan(request, env, ctx, { authUser: (r) => authUser(r, env), coderAllowed });
    } else if (url.pathname === EGRESS_PATH) {
      // KEYS ADDED HERE, never on the machine (2026-11-06, like Claude Code): a job's pass, not a user.
      res = await handleEgress(request, env);
    } else if (url.pathname.startsWith(GIT_PATH)) {
      // YOUR GITHUB LOGIN STAYS HERE (2026-11-07, like Claude Code): the machine's git, with its job's pass.
      res = await handleGit(request, env);
    } else if (url.pathname === MODEL_PATH) {
      // YOUR GROK KEY STAYS HERE (2026-11-07, like Claude Code): the machine's AI calls, with its job's pass.
      // (A LOCAL CHAT, 2026-11-30: from the desktop app's runner, with the person's sign-in and the app's credential.)
      res = request.headers.get(DESKTOP_HEADER) !== null ? await handleLocalModel(request, env, { authUser: (r) => authUser(r, env), coderAllowed }, { ctx }) : await handleModel(request, env, { ctx });
    } else if (url.pathname === DESKTOP_GIT_PATH) {
      // (Asked by desktop apps from before 2026-12-24: there is no token for the computer's git any more.)
      res = handleDesktopGitToken(request);
    } else if (url.pathname === DESKTOP_PATH) {
      // THE DESKTOP APP'S OWN CREDENTIAL (2026-11-30): only its main process can ask (no Origin), never a page.
      res = await handleDesktopRegister(request, env, { authUser: (r) => authUser(r, env), coderAllowed });
    } else if (url.pathname === LIVE_PATH) {
      // THE CHAT SAVED AS IT GOES (2026-11-06, like Claude Code): a job's own pass, not a user.
      res = await handleLive(request, env, { waitUntil: (p) => ctx.waitUntil(p) });
    } else if (url.pathname === LIVE_PIC_PATH) {
      // A CODER CHAT'S PICTURES, KEPT APART FROM ITS SAVED CHAT (2026-11-14, the Worker's memory): the job's own pass too.
      res = await handleLivePic(request, env);
    } else if (isSecurePath(url.pathname)) {
      // A TEAM'S SECURITY (2026-12-25, src/team-secure-routes.mjs): two-step sign-in for everyone and the company's own sign-in.
      res = await handleSecure(request, env, { authUser: (r) => authUser(r, env, { own: true }), coderAllowed });
      // (How people must sign in may have changed: the team's Messages let everybody in anew.)
      const at = request.method === "POST" && res.ok && /^\/([0-9a-f]{12})\/security\/(mfa|sso|unlink|connect|disconnect)$/.exec(url.pathname.slice(TEAM_PATH.length));
      if (at) await renewLines(env, at[1]);
    } else if (url.pathname === TEAM_PATH || url.pathname.startsWith(TEAM_PATH + "/")) {
      // TEAMS (2026-12-25, src/team-routes.mjs): as the person themselves, whichever place the page is in.
      res = await handleTeam(request, env, ctx, { authUser: async (r) => { const u = await authUser(r, env, { own: true }); return u && u.how && u.how.sso ? companyUser(env, u, url.pathname) : u; }, coderAllowed });
      // (Its Messages hear at once of whoever joined, left or changed.)
      const changed = request.method === "POST" && res.ok && (/^\/([0-9a-f]{12})\//.exec(url.pathname.slice(TEAM_PATH.length)) || (url.pathname === TEAM_PATH + "/join" && [0, (await res.clone().json().catch(() => ({}))).team?.id]));
      if (changed && changed[1]) await tellRoom(env, changed[1]);
    } else if (url.pathname === MESSAGES_PATH || url.pathname.startsWith(MESSAGES_PATH + "/")) {
      // A TEAM'S MESSAGES (2026-12-25, src/messages-routes.mjs): behind their own switch, CODER_MESSAGES.
      res = await handleMessages(request, env, ctx, { authUser: async (r) => { const u = await authUser(r, env, { own: true }); return u && u.how && u.how.sso ? companyUser(env, u, url.pathname) : u; }, coderAllowed, coder: (req, who) => coderAs(req, env, ctx, who) });
      if (res.status === 101) return res;
    } else if (url.pathname.startsWith("/api/coder/")) {
      const m = machinesFor(env, ctx);
      res = await handleCoder(request, env, ctx, { authUser: (r) => authUser(r, env), container: m.container, dropMachine: m.drop, cloudPaused: true });
      // A WEBSOCKET'S ANSWER (the desktop app's link, 2026-11-11) goes back as it is: a copy would lose its socket.
      if (res && res.status === 101) return res;
    } else if (url.pathname === MARKETPLACE_PATH && (request.method === "GET" || request.method === "HEAD")) {
      // CODER'S OWN PLUGIN MARKETPLACE (owner, 2026-12-09): the Plugins page's default marketplace.
      res = serveMarketplace(request);
    } else if (url.pathname === PLAN_DONE_PATH && plansOn(env)) {
      // AFTER PAYING FROM THE DESKTOP APP (2026-12-25): a small page in the computer's browser that says to go back to the app.
      res = donePage();
    } else if (/^\/(privacy|terms|docs|download)\/$/.test(url.pathname) && (request.method === "GET" || request.method === "HEAD")) {
      // (Written with a slash at the end: the page itself, not the first page. 2026-12-26.)
      res = new Response(null, { status: 301, headers: { location: url.pathname.slice(0, -1) + url.search } });
    } else if (isLegalPath(url.pathname)) {
      // THE PRIVACY POLICY AND TERMS (2026-12-13, src/coder-legal.mjs): public, for Google's sign-in consent screen.
      res = handleLegal(request, url.pathname, { plans: plansOn(env), teams: teamsOn(env), messages: messagesOn(env) });
    } else if (isGitSource(url.pathname)) {
      // THE SOURCE OF THE GIT THE WINDOWS APP CARRIES (owner, 2026-12-14, src/coder-git-source.mjs): the list and the written
      // offer at /download/git-source, each file a redirect to our own release; GPLv2 needs it from us once Coder is sold.
      res = handleGitSource(request);
    } else if (isDesktopDownload(url.pathname)) {
      // THE DESKTOP APP FROM OUR OWN ADDRESS (owner, 2026-12-10, src/coder-desktop-dl.mjs): /download, the latest-redirects
      // and the installers streamed from storage, so GitHub never shows in the link or the download bar.
      res = await handleDesktopDownload(request, env);
    } else if (DOWNLOADS[url.pathname]) {
      // THE DESKTOP APP'S DOWNLOADS (owner, 2026-12-01): a short address that sends people to the newest public installer.
      res = new Response(null, { status: 302, headers: { location: DOWNLOADS[url.pathname], "cache-control": "no-store" } });
    } else if (url.pathname === "/health") {
      res = Response.json({ ok: true, service: "coder", on: env.CODER_ON === "on" });
    } else if (url.pathname.startsWith("/page/") && (request.method === "GET" || request.method === "HEAD")) {
      // A PAGE'S OWN LINK (owner, 2026-11-30): the wrapper at /page/<link>, the page itself (sandboxed) at /page/<link>/content.
      const content = PAGE_CONTENT_PATH.exec(url.pathname);
      if (content && env.CODER_ON === "on" && env.CODER_BUCKET) res = await servePageContent(env, env.CODER_BUCKET, content[1], url);
      else if (!content && PAGE_LINK_PATH.test(url.pathname)) res = servePageWrapper();
      else res = pageNotThere();
    } else if (INVITE_PATH.test(url.pathname) && (request.method === "GET" || request.method === "HEAD")) {
      // AN INVITE LINK (2026-12-07): the Accept invite page; nothing is accepted until the signed-in person clicks.
      res = serveInvite();
    } else if (env.ASSETS && (request.method === "GET" || request.method === "HEAD")) {
      // THE APP ITSELF (2026-11-05: gofarther.dev is now only Coder): the page,
      // its scripts and styles, from public/. Any other path gets the page.
      res = await servePage(request, env);
    } else res = Response.json({ error: "not found" }, { status: 404 });
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
    return out;
}
