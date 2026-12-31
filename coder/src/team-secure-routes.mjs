// THE TEAM'S SECURITY PAGE, ON THE SERVER (2026-12-25; public/team-security.js draws it). Every call: the person signed in, the team's
// own record asked who they are in it and whether they may (team-secure.mjs), and only then anything done elsewhere.
//
//   GET  /api/coder/team/<id>/security                 everything on the page (the Owner; everything below too)
//   GET  …/security/mine                               what the team asks of me, and a second step of mine about to come off (anyone in it)
//   POST …/security/go          { h?, from, test }     the company's sign-in for the session I have, or a try → { url }
//   POST …/security/mfa         { on?, also? }
//   POST …/security/reset       { uid, stop? }         take off a second step in a day; stop it
//   POST …/security/domain      { name }               → the line to put in the domain's settings
//   POST …/security/domain/check { name }   …/domain/drop { name }
//   POST …/security/connect     { link } or { xml }    the company's side
//   POST …/security/sso         { on?, need?, join? }
//   POST …/security/disconnect  { sure: "DISCONNECT" }
//   POST …/security/unlink      { uid }                let somebody's new company account in
import { memberNow, PlaceStop, sidHash } from "./team-place.mjs";
import { teamsOn } from "./team-config.mjs";
import { can, team } from "./team-ledger.mjs";
import { sendInvite, mailReady } from "./team-mail.mjs";
import { admin, keepProvider, forgetProvider, ourSide, ssoReady, startFlow } from "./team-sso.mjs";
import { TXT_PREFIX, METADATA_MAX, cleanDomain, isPublicMail, domainProved, takeDomain, dropDomain, readMetadata, looksLikeMetadata } from "./team-domains.mjs";
import { takeCount } from "./coder-auth.mjs";
import { forgetDevices } from "./coder-push-out.mjs";
import { RESET_MS, JOIN_KIND } from "./team-secure.mjs";
import { money, priceFor, seatBy } from "./plan-config.mjs";
import { isPhoneApp } from "./plan-routes.mjs";

const PATH = /^\/api\/coder\/team\/([0-9a-f]{12})\/security(?:\/([a-z/]+))?$/;
export const isSecurePath = (p) => PATH.test(p);
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const token = () => [...crypto.getRandomValues(new Uint8Array(20))].map((b) => b.toString(16).padStart(2, "0")).join("");

const WORDS = {
  role: "Only your team’s admin can do that.",
  gone: "You are not in this team any more.",
  two: "Turn on two-step sign-in for yourself first.",
  none: "They don’t have two-step sign-in on.",
  mailless: "They sign in through your company only, so that is looked after on your company’s side.",
  many: "That is the most domains a team can have. Remove one first.",
  domain: "Prove your company’s web domain first.",
  lastdomain: "Company sign-in needs this domain. Turn company sign-in off first.",
  test: "Test it first. It has to work once before it can be turned on.",
  on: "Turn company sign-in off first, then connect the new one.",
  taken: "Another team has already proved this domain. If it is yours, ask that team’s admin to remove it, or write to us.",
  ssooff: "Company sign-in is switched off for this team.",
  old: "That changed in the meantime. Load the page again.",
};
const refused = (r) => { const w = WORDS[r.why]; return json({ error: typeof w === "function" ? w(r) : w || "That didn’t work. Try again.", why: r.why }, r.why === "role" ? 403 : r.why === "gone" ? 404 : 409); };
const META_WORDS = {
  link: "That link can’t be used. It has to start with https:// and open your company’s metadata.",
  private: "That link points inside a private network, so it can’t be reached from here. Upload the file instead.",
  down: "That link could not be opened. Check it, or upload the file instead.",
  big: "That file is too big to be a metadata file.",
  xml: "That is not a SAML metadata file. Copy the metadata link, or download the XML file, from your company’s side.",
};
const SB_WORDS = {
  saml_idp_already_exists: "This company sign-in is already connected to another team here. Make a new app for Go Farther on your company’s side and use its metadata.",
  saml_entity_id_mismatch: "This is a different company sign-in from the one that is on. Turn company sign-in off first, then connect the new one.",
  saml_metadata_fetch_failed: META_WORDS.down,
  saml_provider_disabled: "Company sign-in isn’t switched on at Go Farther yet.",
};
const NOT_READY = "Company sign-in isn’t switched on at Go Farther yet.";
const resetKey = (account) => "coder/" + account + "/two-reset.json";

/** Told about a second step that will come off: by email where one can be sent (and on every device of theirs, by the page). */
function resetMail(r) {
  const when = new Date(r.until).toISOString().slice(0, 16).replace("T", " ") + " UTC";
  return { subject: "Your two-step sign-in is about to be turned off", text: r.from + " from the team “" + r.team + "” asked to turn off two-step sign-in for your Go Farther account, because you can’t use it.\n\nIt comes off the first time you sign in after " + when + ".\n\nIf you didn’t ask for this, open Go Farther where you are signed in and press “Keep it on”, or sign in with your authenticator app’s code: either one stops it.\n" };
}

/** Another connection than the one there is, or the same made new. */
async function connect(env, id, by, b, { fetchFn, now }) {
  if (!ssoReady(env)) return json({ error: NOT_READY, notReady: true }, 503);
  const may = await team(env, id, "sso.may", { by }, now);
  if (!may.ok) return refused(may);
  const xml = typeof b.xml === "string" ? b.xml : "";
  let url = "";
  if (xml) { if (new TextEncoder().encode(xml).length > METADATA_MAX) return json({ error: META_WORDS.big }, 413); if (!looksLikeMetadata(xml)) return json({ error: META_WORDS.xml }, 400); }
  else { const m = await readMetadata(b.link, { fetchFn }); if (m.why) return json({ error: META_WORDS[m.why] }, m.why === "down" ? 502 : 400); url = m.url; }
  const body = url ? { metadata_url: url } : { metadata_xml: xml };
  // (The domains are never given to Supabase: this Worker alone sends people there, by the provider's id, and checks who comes back.)
  let r = may.provider ? await admin(env, "PUT", "sso/providers/" + may.provider, body, { fetchFn }) : null, made = false;
  if (r && !r.ok && !may.on && (r.status === 404 || r.code === "saml_entity_id_mismatch")) r = null;
  if (!r) { r = await admin(env, "POST", "sso/providers", { type: "saml", ...body }, { fetchFn }); made = true; }
  if (!r.ok) return json({ error: SB_WORDS[r.code] || (r.status === 404 || r.status === 403 || r.status === 401 ? NOT_READY : r.status >= 500 || r.status === 429 ? "Company sign-in could not be reached. Try again in a minute." : META_WORDS.xml) }, r.status >= 500 || r.status === 429 ? 502 : 409);
  const provider = String(r.d && r.d.id), entity = String((r.d && r.d.saml && r.d.saml.entity_id) || "");
  let host = ""; try { host = new URL(entity || url).hostname; } catch { host = entity.slice(0, 100); }
  if (made) await keepProvider(env, provider, id);
  const set = await team(env, id, "sso.set", { by, provider, kind: url ? "link" : "file", url, entity, host }, now);
  const old = made ? (set.ok ? may.provider : provider) : "";
  if (old) { await admin(env, "DELETE", "sso/providers/" + old, null, { fetchFn }).catch(() => null); await forgetProvider(env, old); }
  return set.ok ? null : refused(set);
}
/** The team is going: its company accounts stop, and its domains are free for whoever owns them. Called before the team is deleted. */
export async function closeSecurity(env, id, by, { fetchFn = fetch } = {}) {
  const v = await team(env, id, "sec.view", { by });
  if (!v.ok) return;
  const r = await team(env, id, "sso.drop", { by });
  if (r.provider && env.SUPABASE_SERVICE_KEY) { await admin(env, "DELETE", "sso/providers/" + r.provider, null, { fetchFn }); await forgetProvider(env, r.provider); }
  for (const d of v.domains) if (d.ok) await dropDomain(env, id, d.name);
}

export async function handleSecure(request, env, { authUser, coderAllowed, fetchFn = fetch, now = Date.now() }) {
  const url = new URL(request.url), user = await authUser(request);
  if (!user || !user.id) return json(user && user.mfa ? { error: "Two-factor code needed.", mfa: true } : user && user.down ? { error: "Sign-in could not be checked. Try again in a minute." } : { error: "Sign in again.", signin: true }, user && user.down ? 503 : 401);
  if (!teamsOn(env)) return json({ error: "not found" }, 404);
  const company = user.how && user.how.sso;
  if (!company && coderAllowed && !coderAllowed(env, user)) return json({ error: "Coder is not open to this account yet." }, 403);
  const m = PATH.exec(url.pathname), id = m[1], what = m[2] || "", post = request.method === "POST";
  if (post ? !what || what === "mine" : request.method !== "GET" || (what && what !== "mine")) return json({ error: "method" }, 405);
  let b = {};
  if (post) {
    const raw = await request.text(); if (raw.length > METADATA_MAX * 2) return json({ error: META_WORDS.big }, 413);
    try { b = JSON.parse(raw) || {}; } catch { b = {}; }
    const from = request.headers.get("origin"); if (from && from !== url.origin) return json({ error: "Not from here." }, 403);
  }
  const by = user.id;
  // (What a person needs to get back in is not behind the thing they are missing. Only being in the team is asked for these three.)
  const mine = async () => { const r = await team(env, id, "sec.mine", { uid: by }, now); if (!r.ok) throw new PlaceStop("gone"); return r; };
  if (what === "mine") {
    const { provider, ...r } = await mine();
    // (`stop`: what still keeps this session out of the team, so "I'm done" can say it isn't done yet.)
    const stop = await memberNow(env, id, { uid: by }, { user, request }).then(() => "", (e) => { if (!(e instanceof PlaceStop)) throw e; return e.why; });
    return json({ ...r, two: !!(user.how && user.how.two), stop });
  }
  if (what === "go") {
    const test = b.test === true;
    if (!test) await mine(); else if (!can(await memberNow(env, id, { uid: by }, { user, request }), "secure")) return refused({ why: "role" });
    if (!ssoReady(env)) return json({ error: NOT_READY, notReady: true }, 503);
    const d = await team(env, id, "sso.door", { uid: by, test }, now);
    if (!d.ok) return refused(d);
    const sid = user.how && user.how.sid ? await sidHash(user.how.sid) : "";
    if (!sid) return json({ error: "Sign in again.", signin: true }, 401);
    const to = await startFlow(env, url.origin, { team: id, provider: d.provider, ver: d.ver, from: b.from, test, link: { uid: by, sid, email: user.email } }, { fetchFn, now });
    return to ? json({ ok: true, url: to }) : json({ error: test ? "Your company’s sign-in could not be reached. Check what you connected." : "Your company’s sign-in could not be reached. Try again in a minute." }, 502);
  }
  if (what === "reset" && b.stop === true && (!b.uid || b.uid === by)) { await mine(); const r = await team(env, id, "sec.resetStop", { by, uid: by }, now); if (r.ok && r.account) await env.CODER_BUCKET.delete(resetKey(r.account)); return r.ok ? json({ ok: true }) : refused(r); }

  // EVERYTHING ELSE: in the team now, signed in as the team asks (the one check every team call goes through).
  const me = await memberNow(env, id, { uid: by }, { user, request });
  // ONLY THE TEAM'S OWNER, whatever seat anybody has. (Each step on the team's record asks that again itself.)
  if (!can(me, "secure")) return refused({ why: "role" });
  // (What one more person adds to the bill, for the question before "join by themselves". The phone apps are shown no price.)
  const joinPrice = async () => { const { sub } = await team(env, id, "who", {}, now), k = seatBy(JOIN_KIND), y = !!sub && sub.every === "year"; return !sub || !k || isPhoneApp(request) ? "" : money(priceFor(k.cents, y ? "year" : "month")) + (y ? " a year" : " a month"); };
  const show = async (more = {}) => { const v = await team(env, id, "sec.view", { by }, now); return v.ok ? json({ ...v, joinPrice: await joinPrice(), ready: ssoReady(env), side: ssoReady(env) ? ourSide(env) : null, start: url.origin + "/?company=" + ((v.domains.find((d) => d.ok) || {}).name || ""), txt: TXT_PREFIX, resetHours: RESET_MS / 3600000, mail: mailReady(env), ...more }) : refused(v); };
  if (!post) return show();
  const does = async (op, args) => { const r = await team(env, id, op, { ...args, by }, now); return r.ok ? show() : refused(r); };
  if (what === "mfa") return does("sec.mfa", { on: b.on, also: b.also });
  if (what === "unlink") return does("sso.unlink", { uid: String(b.uid || "") });
  if (what === "sso") { if (b.on === true && !ssoReady(env)) return json({ error: NOT_READY, notReady: true }, 503); return does("sso.switch", { on: b.on, need: b.need, join: b.join }); }
  if (what === "reset") {
    const uid = String(b.uid || "");
    if (b.stop === true) { const r = await team(env, id, "sec.resetStop", { by, uid }, now); if (!r.ok) return refused(r); if (r.account) await env.CODER_BUCKET.delete(resetKey(r.account)); return show(); }
    if (!env.SUPABASE_SERVICE_KEY) return json({ error: "Taking off a second step isn’t switched on at Go Farther yet.", notReady: true }, 503);
    const r = await team(env, id, "sec.reset", { by, uid }, now);
    if (!r.ok) return refused(r);
    await env.CODER_BUCKET.put(resetKey(r.account), JSON.stringify({ team: id, until: r.until }), { httpMetadata: { contentType: "application/json" } });
    return show({ told: await sendInvite(env, r.email, resetMail(r)) });
  }
  if (what === "domain" || what === "domain/check" || what === "domain/drop") {
    const name = cleanDomain(b.name);
    if (!name) return json({ error: "Enter your company’s web domain, like sunnyshop.com." }, 400);
    if (isPublicMail(name)) return json({ error: "Anyone can have an address at " + name + ", so it can’t be a team’s. Use your company’s own domain." }, 400);
    if (what === "domain") return does("sec.domain", { name, token: token() });
    if (what === "domain/drop") { const r = await team(env, id, "sec.domainDrop", { by, name }, now); if (!r.ok) return refused(r); if (r.had) await dropDomain(env, id, name); return show(); }
    const v = await team(env, id, "sec.view", { by }, now), d = v.ok && v.domains.find((x) => x.name === name);
    if (!v.ok) return refused(v);
    if (!d) return refused({ why: "old" });
    if (d.ok) return show();
    const t = await takeCount(env, "domain-checks", id, 60, 60 * 60 * 1000, now);
    if (t.wait) return json({ error: "Too many checks. Try again in a while." }, 429);
    const proved = await domainProved(name, d.token, { fetchFn });
    if (proved === null) return json({ error: "The domain could not be looked up just now. Try again in a minute." }, 502);
    if (!proved) return json({ error: "We can’t see it yet. It can take from a few minutes to a day after you save it.", why: "notyet" }, 409);
    if (!(await takeDomain(env, id, name))) return refused({ why: "taken" });
    const ok = await team(env, id, "sec.domainOk", { by, name }, now);
    if (!ok.ok) { await dropDomain(env, id, name); return refused(ok); }
    return show();
  }
  if (what === "connect") { const no = await connect(env, id, by, b, { fetchFn, now }); return no || show(); }
  if (what === "disconnect") {
    if (b.sure !== "DISCONNECT") return json({ error: "Type DISCONNECT to go on." }, 400);
    const r = await team(env, id, "sso.drop", { by }, now);
    if (!r.ok) return refused(r);
    // (Off here first: nobody comes in through it from now on, whatever the other side answers.)
    if (r.provider) { const x = env.SUPABASE_SERVICE_KEY ? await admin(env, "DELETE", "sso/providers/" + r.provider, null, { fetchFn }).catch(() => null) : null; if (x && (x.ok || x.status === 404)) await forgetProvider(env, r.provider); }
    return show();
  }
  return json({ error: "not found" }, 404);
}

/**
 * A SECOND STEP COMING OFF, at the person's own sign-in with an email code or a provider (coder-twofactor.mjs asks when their code is
 * needed). `used`: they just passed it, so they have it, and nothing comes off. True: it is off now, and every other session is over.
 */
export async function secondStepOff(env, account, bearer, { used = false, fetchFn = fetch, now = Date.now() } = {}) {
  if (!teamsOn(env)) return false;
  const o = await env.CODER_BUCKET.get(resetKey(account));
  if (!o) return false;
  let r = null; try { r = JSON.parse(await o.text()); } catch { r = null; }
  if (!r || used) { if (r) await team(env, r.team, "sec.resetStop", { by: account, uid: account }, now); await env.CODER_BUCKET.delete(resetKey(account)); return false; }
  const d = await team(env, r.team, "sec.resetDue", { uid: account }, now);
  if (!d.open) { await env.CODER_BUCKET.delete(resetKey(account)); return false; }
  if (!d.due || !env.SUPABASE_SERVICE_KEY) return false;
  const l = await admin(env, "GET", "users/" + encodeURIComponent(account) + "/factors", null, { fetchFn });
  const list = Array.isArray(l.d) ? l.d : l.d && Array.isArray(l.d.factors) ? l.d.factors : null;
  if (!l.ok || !list) return false;
  for (const f of list) { const x = await admin(env, "DELETE", "users/" + encodeURIComponent(account) + "/factors/" + encodeURIComponent(f.id), null, { fetchFn }); if (!x.ok && x.status !== 404) return false; }
  await fetchFn(env.SUPABASE_URL + "/auth/v1/logout?scope=others", { method: "POST", headers: { apikey: env.SUPABASE_ANON_KEY, authorization: "Bearer " + bearer }, signal: AbortSignal.timeout(10000) }).catch(() => null);
  // (No notifications on any device either, the lost one's among them, as after Sign out: 2026-12-31.)
  await forgetDevices(env, account).catch((e) => console.log("coder: devices after a second step came off: " + String((e && e.name) || e)));
  await team(env, r.team, "sec.resetDone", { uid: account }, now);
  await env.CODER_BUCKET.delete(resetKey(account));
  return true;
}
/** The person's own second step about to come off, for the page to say on every device of theirs: { until, by, team, id } or null. */
export async function resetOf(env, account, now = Date.now()) {
  const o = await env.CODER_BUCKET.get(resetKey(account));
  if (!o) return null;
  let r = null; try { r = JSON.parse(await o.text()); } catch { r = null; }
  const m = r ? await team(env, r.team, "sec.mine", { uid: account }, now) : null;
  return m && m.ok && m.reset ? { ...m.reset, team: m.team, id: r.team } : null;
}
