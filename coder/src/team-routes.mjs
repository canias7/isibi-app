// THE TEAM'S ADDRESSES (2026-12-25): /api/coder/team and what is under it. All of it answers as the signed-in PERSON, whichever place
// the page is in; what they may do is the team's own record's to say (src/team-ledger.mjs), asked with every call. Every call about a
// team first goes through memberNow (src/team-place.mjs), the one check of who is in it.
//
//   GET  /team                        { on, teams: [the person's] }; ?paid=1: just back from paying, so Stripe is asked first
//   POST /team                        { every } a new team: { url } to pay on; its admin names it after paying ({ name, emails } may come with it). IT IS MADE BY BEING PAID FOR: until then it is
//                                     a draft nobody sees, and a payment stopped half-way leaves nothing (src/team-ledger.mjs, `draft`)
//                                     (from our own page: { every, seats: { standard, premium }, form: true } → { form } what Stripe's form there needs, or { url }: src/pay-form.mjs)
//   POST /team/recheckout             { session, every, seats } that page's seats, or its month or year, changed
//   GET  /team/<id>                   everything the team's pages show this person
//   GET  /team/<id>/usage             each person's use (the Owner; a Premium seat what it may read)
//   GET  /team/<id>/person?uid=       one person's chats: titles and times (the Owner; a Premium seat what it may read)
//   GET  /team/<id>/read?uid=&chat=   one chat's words, for the Owner, by the rules in src/team-chats.mjs
//   GET  /team/<id>/talks?uid=  …/talk?uid=&chat=  …/talkfile?uid=&file=   a teammate's Messages, read only (src/team-view.mjs)
//   GET, POST /team/<id>/logo         the team's picture (POST: its admin)
//   GET  /team/<id>/bills             the card and the bills so far (Owner)
//   GET  /team/<id>/export?at=        a member's own work in the team, chat by chat (also while the team is read only)
//   POST /team/<id>/seats             { seats: { standard, premium } } how many the team has from the next bill on: more are paid for first, fewer count from then
//   POST /team/<id>/<what>            see the switch below. What needs a seat that isn't there (seats, invite, resend, seat) is never bought unasked: { look: true }
//                                     says what it costs, without { pay: true } it is refused with that ("pay"), and { most, bill } is what was said yes to: at most this now, and this much each time from then on (cents); "yearly" has { bill }, the year's price
//   POST /team/invite                 { team, secret } what an invite is for      POST /team/join  { team, secret, agree: "admin" | "premium" }: what the page said others may see, agreed to
// THE PHONE APPS are shown no price and no way to pay, as with an account's own plan.
import { eraseAlerts } from "./alerts-db.mjs";
import { putAway, goesOn, restsHere } from "./team-back.mjs";
import { catalogFor } from "./own-connectors.mjs";
import { teamPaid } from "./plan-stripe.mjs";
import { freeEmail, plansOn, PLAN, PLANS, EVERY, TEAM as PRICE, money, yearSave, seatBy, priceFor } from "./plan-config.mjs";
import { TEAM, SOLD, KINDS, ONE, covers, picked, isPremium, seatsFor, seatWords, teamsOn, teamsSold, teamCents, seatCents } from "./team-config.mjs";
import { account } from "./plan-ledger.mjs";
import { can, team, cleanEmail, cleanTeamName } from "./team-ledger.mjs";
import { memberNow, newPlace, newTeamId, TEAM_ID, PlaceStop, stopAnswer } from "./team-place.mjs";
import { readShared, offHere, setSharedPerm, setPart, changeShared, shutKey, PARTS, oneServer } from "./team-shared.mjs";
import { cleanConnector, cleanTeamSkill, SHARED_MAX } from "./team-parts.mjs";
import { chatLine, readChat } from "./team-chats.mjs";
import { askMail, inviteMail, inviteUrl, seatMail, sendInvite } from "./team-mail.mjs";
import { closeSecurity, resetOf } from "./team-secure-routes.mjs";
import { billTo, closeTeam, costNow, daysLeft, paySeats, payYearly, pushSeats, reconcileTeam, settleSeats, shutPages, teamBills, teamCard, teamCheckout, teamRecheckout, teamPortal, teamRenew } from "./team-stripe.mjs";
import { isPhoneApp, SESSION } from "./plan-routes.mjs";
import { payForm } from "./pay-form.mjs";
import { planFor } from "./coder-account-delete.mjs";
import { behind, cancelLetGo, lettingGo } from "./connector-signout.mjs";
import { openSessions } from "./connector-sessions.mjs";
import { cancelGithub, forgetConnection, githubReady } from "./coder-github.mjs";
import { forgetSignIns, signInsHeld } from "./coder-mcp.mjs";
import { ERASE_PREFIX } from "./gloopy-cloud.mjs";
import { MFA_NEEDED } from "./coder-routes.mjs";
import { startProfile, photoOut, clearProfile } from "./team-profile.mjs";
import { FIRST_ROWS, TOOL_PERMISSIONS, onPage, LOCKED_ROWS, screenOffered } from "../container/gloopy-permissions.mjs";
import { loginKey } from "./coder-mentions.mjs";
import { getJson, putJson } from "./coder-store.mjs";
import { rememberPerson } from "./coder-artifact-share.mjs";
import { arrived, draftIs, listOf, mayGo, noted, otherTeam, ONE_BUSY, ONE_TEAM } from "./team-one.mjs";
import { logoOut, setLogo, dropLogo } from "./team-logo.mjs";
import { isSeatPass, openChats, talks, talk, talkFile } from "./team-view.mjs";
import { fileOut, refuse as refuseTalk } from "./messages-routes.mjs";
import { tellRoom, renewLines, messagesOn } from "./messages-config.mjs";

export const TEAM_PATH = "/api/coder/team";
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const hashOf = async (s) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("team-invite:" + s)));
const newSecret = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, "-").replace(/\//g, "_");
const SECRET = /^[\w-]{32}$/, UID = /^[\w-]{16,80}$/;
export { noted };
const NEW_NAME = "My team";
const oneTeam = (why) => json({ error: why === "busy" ? ONE_BUSY : ONE_TEAM, why: why === "busy" ? "busy" : "one" }, 409);
const WHY = {
  two: ["They need to turn on two-step sign-in first. Your team asks for it.", 409], mailless: ["They sign in through your company only. Your team’s admin needs an email sign-in too.", 409],
  role: ["You can’t do that in this team.", 403], gone: ["That is not there any more.", 404], name: ["Give the team a name.", 400], email: ["Check the email addresses.", 400], kind: ["Pick a kind of seat.", 400],
  unpaid: ["This team is read only until its admin pays.", 409], full: ["This team is full.", 409], day: ["Too many invites today. Try again tomorrow.", 429], seat: ["There is no empty seat of that kind. Your team’s admin can add one.", 409], taken: ["All seats are taken.", 409], used: ["Somebody has each of those seats, or an invite holds it. Remove a person or take back an invite first.", 409], owed: ["A payment for this team has to be sorted out first. See Billing.", 409],
  premium: ["Give them a Premium seat first, then hand the team over.", 409], owner: ["Hand the team over to somebody else first.", 409], fixed: ["The admin’s seat is always Premium.", 409], amount: ["Pick one of the amounts.", 400], cap: ["That is over a limit set for packs.", 400], have: ["This team is paid for already, or a payment is being sorted out.", 409], plan: ["Packs are for a team with a running plan.", 409],
  spent: ["Some seats end or change with the next bill, and their usage is used. Keep them as they are first, or pay yearly after that bill.", 409],
  off: ["That is switched off.", 409], price: ["Teams can’t be bought just now. Nothing was charged.", 409], none: ["There is nothing to change here.", 409], inside: ["They are in this team already.", 409], newer: ["Another payment page was opened a moment ago. Pay there, or try again here.", 409], card: ["The card was refused, so nothing was changed. Check the card under Billing.", 402], bank: ["Your bank wants to check that it’s you before it pays, so nothing was changed. Put in another card under Billing.", 402], busy: ["Another change is being made just now. Try again in a moment.", 409],
  seats: ["A team has at least " + SOLD.map((k) => ONE[k] + " " + seatBy(k).name).join(" and ") + " seat, and at most " + TEAM.max + " seats.", 400],
  old: ["That was asked anew. Read it again, then say that you agree.", 409], reader: ["You can’t read this person’s chats.", 403], before: ["This chat is from before they agreed, so it stays closed.", 403], local: ["This chat is on their own computer. Its words are never sent here.", 403],
};
const refuse = (why, more = {}) => json({ error: (WHY[why] || WHY.gone)[0], why, ...more }, (WHY[why] || WHY.gone)[1]);
const INVITE_SAYS = { gone: "This invite doesn’t work any more. Ask for a new one.", used: "This invite was used already.", old: "This invite has run out. Ask for a new one.", other: "This invite is for another email address. Sign in with the address it was sent to.", unpaid: "This team can’t take anybody just now. Ask its admin.", seat: "This team has no empty seat just now. Ask its admin for one: they have been told that you were here.", busy: "The team is busy just now. Try again in a moment.", full: "This team is full. Ask its admin.", inside: "You are in this team already." };
const BOUGHT = Symbol("bought"), NOW_MS = 3 * 60_000, WEEK_MS = 7 * 86_400_000;


/** The person's teams: which ids, from their own record; whether they are really in each, from the team. */
async function teamsOf(env, bucket, user, request) {
  const ids = (await listOf(bucket, user.id)).teams, out = [];
  for (const id of ids) { try { out.push(await memberNow(env, id, { uid: user.id }, { user, request })); } catch (e) { if (!(e instanceof PlaceStop)) throw e; if (e.person) out.push({ ...e.person, stop: e.why }); } }
  if (messagesOn(env)) await Promise.all(out.filter((p) => !p.stop).map(async (p) => { if ((await offHere(bucket, p.place)).messages === true) p.noMessages = true; }));
  return out;
}
/** Teams of theirs they deleted and can still bring back. */
async function deletedOf(env, bucket, uid, now) {
  const out = [];
  for (const id of (await listOf(bucket, uid)).teams) { const r = await team(env, id, "over", { by: uid }, now); if (r.owner && r.deleted && now < r.until) out.push({ id, name: r.name, until: r.until }); else if (r.owner && r.deleted && !r.erased) await eraseDue(env, now, { only: id }).catch(() => {}); }
  return out;
}

const shortOf = (p) => ({ id: p.team, name: p.teamName, role: p.role, place: p.place, me: p.name, pic: p.pic, uid: p.uid, state: p.state, works: p.works, agreed: p.agreed, ...(p.askVer ? { askVer: p.askVer } : {}), kind: p.kind, readable: p.readVer, readBy: p.role === "owner" ? "" : p.premiumSees && !isPremium(p.kind) ? "premium" : "owner", ...(p.setup ? { setup: true } : {}), ...(p.logo ? { logo: p.logo } : {}), readers: p.readers, owner: p.owner, people: p.people, ...(p.asks ? { asks: p.asks } : {}), ...(p.ask ? { ask: p.ask } : {}), ...(p.stop ? { stop: p.stop } : {}), ...(p.noMessages ? { noMessages: true } : {}) });
const originOf = (env) => String(env.APP_ORIGIN || "https://gofarther.dev").replace(/\/+$/, "");
const both = (f) => ({ month: money(f("month")), year: money(f("year")) });

export async function handleTeam(request, env, ctx, deps, { fetchFn = fetch, now = Date.now() } = {}) {
  const url = new URL(request.url), parts = url.pathname.slice(TEAM_PATH.length).split("/").filter(Boolean), m = request.method, bucket = env.CODER_BUCKET, o = { fetchFn };
  if (env.CODER_ON !== "on") return json({ error: "not found" }, 404);
  const user = await deps.authUser(request);
  if (user && user.down === true && typeof user.id !== "string") return json({ error: "Sign-in could not be checked. Try again in a minute." }, 503);
  if (user && user.mfa === true && typeof user.id !== "string") return json({ error: MFA_NEEDED, mfa: true }, 401);
  if (!user || typeof user.id !== "string") return json({ error: "Sign in again.", signin: true }, 401);
  if (!deps.coderAllowed(env, user)) return json({ error: "Coder is not open to this account yet." }, 403);
  if (!teamsOn(env)) return !parts.length && m === "GET" ? json({ ok: true, on: false, teams: [] }) : json({ error: "Teams are not switched on yet." }, 404);
  const phone = isPhoneApp(request), sold = teamsSold(env), free = freeEmail(env, user.email), mayMake = sold || free;
  let b = {}; if (m === "POST") { try { b = (await request.json()) || {}; } catch { b = {}; } }
  try {
    if (!parts.length) {
      if (m === "GET") { const made = await began(url.searchParams.get("paid") === "1"), deleted = await deletedOf(env, bucket, user.id, now), all = await teamsOf(env, bucket, user, request); return json({ ok: true, on: true, ...(deleted.length ? { deleted } : {}), ...(made ? { made } : {}), make: mayMake && !phone && !(user.how && user.how.sso) && !all.some((p) => p.stop !== "gone"), ...(await resetOf(env, user.id, now).then((r) => (r ? { reset: r } : {}))), ...(free ? { free: true } : {}), teams: all.map(shortOf), ...(phone ? {} : { prices: pricesOut() }) }); }
      if (m !== "POST") return json({ error: "method" }, 405);
      if (user.how && user.how.sso) return json({ error: "Sign in with a code sent to your email to make a team of your own." }, 403);
      if (phone || !mayMake) return json({ error: "A team can’t be made here just now." }, 403);
      if (b.name !== undefined && !cleanTeamName(b.name)) return refuse("name");
      const list = Array.isArray(b.emails) ? b.emails.map(cleanEmail) : [], seat = String(b.kind || "standard");
      if (list.length > 20) return json({ error: "Invite up to 20 people now. You can invite the others once the team is made.", why: "email" }, 400);
      if (list.includes(cleanEmail(user.email))) return json({ error: "Take your own email out of the invites. You are in the team already.", why: "email" }, 400);
      if (list.some((e) => !e)) return refuse("email");
      if (!SOLD.includes(seat)) return refuse("kind");
      if (b.seats !== undefined && !picked(b.seats)) return refuse("seats");
      // (Each invite holds a seat from the start, so the team is paid for with enough of them.)
      if (list.length && b.seats !== undefined && !covers(picked(b.seats), seatsFor(seat, new Set(list).size))) return refuse("seats");
      // (One draft for each person: stopped before paying and begun again, it is the same one.)
      const was = (await listOf(bucket, user.id)).draft, id = TEAM_ID.test(was) ? was : newTeamId();
      await rememberPerson(bucket, user);
      const no = await mayGo(env, bucket, { uid: user.id, email: user.email }, id, now);
      if (no) return oneTeam(no);
      try { return await create(id, list, seat); } finally { await arrived(bucket, { uid: user.id, email: user.email }, id); }
    }
    if (parts[0] === "recheckout" && parts.length === 1 && m === "POST") {
      const mine = (await listOf(bucket, user.id)).draft, seats = picked(b.seats);
      if (phone || !sold) return json({ error: "A team can’t be made here just now." }, 403);
      if (!seats || !EVERY.includes(b.every)) return refuse("seats");
      const r = !SESSION.test(b.session) || !TEAM_ID.test(mine) ? { why: "old" } : await teamRecheckout(env, mine, { by: user.id, session: b.session, every: b.every, picked: seats }, { fetchFn, now });
      return r.ok ? json({ ok: true }) : r.why === "old" ? json({ error: "This payment form can’t be used any more: it was open for a long time, or another one was opened. Nothing was charged on it.", why: "old" }, 409) : refuse(r.why);
    }
    if ((parts[0] === "invite" || parts[0] === "join") && parts.length === 1 && m === "POST") return await invited(parts[0] === "join");
    const id = parts[0], what = parts[1] || "";
    if (!TEAM_ID.test(id) || parts.length > 2) return json({ error: "not found" }, 404);
    // (A deleted team is no place for anybody any more, but its Owner may still bring it back.)
    if (what === "undo" && m === "POST") {
      if (await otherTeam(env, bucket, { uid: user.id, email: user.email }, id)) return oneTeam("one");
      const r = await team(env, id, "undo", { by: user.id }, now);
      if (!r.ok) return refuse(r.why);
      // (Whoever went into another team meanwhile stays there.)
      for (const p of (await team(env, id, "seats", {}, now)).seats) if (p.on && p.uid !== user.id && (await otherTeam(env, bucket, { uid: p.uid }, id))) { const x = await team(env, id, "remove", { by: user.id, uid: p.uid }, now); if (x.ok) await shutPlace(env, bucket, id, p.uid, x.place, false, now, { fetchFn, later: behind(ctx) }); }
      await bucket.delete(TEAM_ERASE + id + ".json");
      if (sold && r.renews) await teamRenew(env, id, true, o).catch(() => {});
      for (const p of (await team(env, id, "seats", {}, now)).seats) if (p.on || (await team(env, id, "open", { place: p.place, shared: true }, now)).open) { await bucket.delete(shutKey(p.place)); if (p.on) await goesOn(env, bucket, p.place, now); } // (and pages kept open for somebody who left)
      await pushSeats(env, id);
      return json({ ok: true, team: shortOf(await memberNow(env, id, { uid: user.id }, { user, request })) });
    }
    const me = await memberNow(env, id, { uid: user.id }, { user, request }), by = me.uid, boss = can(me, "run"), sees = can(me, "see"), owner = can(me, "bill");
    const seen = async (extra = {}) => json({ ...(await shown(id, by)), ...extra });
    if (m === "GET") {
      if (what === "") {
        let card = {};
        // (Paid until a day that is over, and no news of the next: asked for whoever of the team looks, as an account's own plan is (`late`). Else it would be said to have ended two days later.)
        const late = async () => { const { sub } = await team(env, id, "who", {}, now); return !!sub && ["active", "ending"].includes(sub.status) && now >= sub.end; };
        if (sold && ((owner && url.searchParams.get("fresh") === "1") || (await late()))) await reconcileTeam(env, id, o).catch((e) => console.log("team: " + String(e.message).slice(0, 120)));
        if (owner && sold) { try { if (url.searchParams.get("card") === "1") card = await teamCard(env, id, o); await settleSeats(env, id, o); if (!(user.how && user.how.sso)) await billTo(env, id, user.email, o); } catch (e) { console.log("team: " + String(e.message).slice(0, 120)); } }
        return await seen(card.owed ? { owed: card.owed, ...(card.url && !phone ? { owedUrl: card.url } : {}) } : {});
      }
      if (what === "usage") return boss ? json({ ok: true, ...(await usage(id, by)) }) : refuse("role");
      if (what === "shared") return json(await sharedOut(id, boss));
      if (what === "logo") return (await logoOut(bucket, id)) || json({ error: "No picture." }, 404);
      if (what === "photo") return (await photoOut(env, bucket, id, String(url.searchParams.get("uid") || ""))) || json({ error: "No picture." }, 404);
      if (what === "bills") return !owner ? refuse("role") : phone || !sold ? json({ ok: true, card: null, bills: [] }) : json({ ok: true, ...(await billsOut(id)) });
      // A TEAMMATE'S WORK, for the team's pages and for their seat opened read only (src/team-view.mjs) alike: one rule, asked of the team at
      // every look (`entry` in team-ledger.mjs), and written down there.
      if (what === "person" || what === "read") {
        const v = await team(env, id, "view", { by }, now), who = sees && v.people.find((p) => p.uid === url.searchParams.get("uid"));
        if (!who) return refuse(sees ? "gone" : what === "read" ? "reader" : "role");
        if (what === "read") {
          const r = await readChat(env, bucket, id, { by, uid: who.uid, place: who.place, id: String(url.searchParams.get("chat") || "") }, now);
          return r.why ? refuse(r.why) : json({ ok: true, person: { uid: who.uid, name: who.name, pic: who.pic || 0 }, ...r });
        }
        const s = await team(env, id, "seat", { by, uid: who.uid }, now);
        // (The team's page still says who somebody is whose work isn't for this reader; an opened seat is for looking at work alone.)
        if (!s.ok && (isSeatPass(request) || s.why !== "reader")) return refuse(s.why);
        return json({ ok: true, person: { uid: who.uid, name: who.name, email: who.email, does: who.does || "", pic: who.pic || 0, kind: who.kind, role: who.role || "" }, reads: s.ok, agreed: who.agreed !== false,
          chats: s.ok ? (await openChats(bucket, s.place, s.vers)).map((c) => ({ ...c, open: true })) : [], talks: s.ok && s.from > 0 && messagesOn(env) && (await offHere(bucket, me.place)).messages !== true });
      }
      if (what === "talks" || what === "talk" || what === "talkfile") {
        const of = String(url.searchParams.get("uid") || ""), r = what === "talks" ? await talks(env, bucket, id, by, of, now) : what === "talk" ? await talk(env, bucket, id, by, of, { chat: url.searchParams.get("chat") || "", before: Number(url.searchParams.get("before")) || 0 }, now) : await talkFile(env, bucket, id, by, of, url.searchParams.get("file") || "", now);
        return !r.ok ? (WHY[r.why] ? refuse(r.why) : refuseTalk(r)) : what === "talkfile" ? await fileOut({ request, env, id }, String(url.searchParams.get("file")), r) : json(r);
      }
      if (what === "export") return await exported(me.place, url.searchParams.get("at") || "");
      return json({ error: "not found" }, 404);
    }
    if (m !== "POST") return json({ error: "method" }, 405);
    const ask = async (op, args) => { const r = await team(env, id, op, { by, ...args }, now); return r.ok ? null : refuse(r.why, r.max ? { max: r.max } : {}); };
    const uid = typeof b.uid === "string" && UID.test(b.uid) ? b.uid : "";
    switch (what) {
      case "invite": return await invite();
      case "resend": {
        const secret = newSecret(), what = { id: String(b.id || ""), hash: await hashOf(secret) }, no = await paidFirst("again", what);
        if (no && no !== BOUGHT) return no;
        const r = await team(env, id, "again", { by, ...what }, now);
        return r.ok ? await seen({ sent: [await mailed(id, r, r.email, secret)] }) : refuse(r.why, r.max ? { max: r.max } : {});
      }
      case "uninvite": return (await ask("cancel", { id: String(b.id || "") })) || (await seen());
      case "remove": case "leave": {
        const them = what === "leave" ? by : uid, r = await team(env, id, "remove", { by, uid: them, pages: b.pages === true }, now);
        if (!r.ok) return refuse(r.why);
        await shutPlace(env, bucket, id, them, r.place, b.pages === true && them !== by, now, { fetchFn, later: behind(ctx) });
        if (sold) await settleSeats(env, id, o).catch((e) => console.log("team seats: " + String(e.message).slice(0, 120)));
        return what === "leave" ? json({ ok: true, left: true }) : await seen();
      }
      case "seat": return await seat();
      case "seats": {
        // (Nothing of it in the phone apps: fewer seats is about the bill too.)
        if (!owner) return refuse("role");
        if (phone) return json({ error: "That isn’t available in this app." }, 403);
        if (!sold) return refuse("price");
        const seats = b.seats && typeof b.seats === "object" ? Object.fromEntries(SOLD.map((k) => [k, b.seats[k]])) : null, no = await paidFirst("seats", { seats });
        if (no && no !== BOUGHT) return no;
        const r = await team(env, id, "seats_set", { by, seats, bought: no === BOUGHT }, now);
        if (!r.ok) return refuse(r.why);
        await pushSeats(env, id);
        await settleSeats(env, id, o).catch((e) => console.log("team seats: " + String(e.message).slice(0, 120)));
        return await seen();
      }
      case "hand": { const no = await ask("hand", { uid }); if (!no) { await pushSeats(env, id); if (sold) await settleSeats(env, id, o).then(() => billTo(env, id, "", o)).catch((e) => console.log("team seats: " + String(e.message).slice(0, 120))); } return no || (await seen()); }
      case "set": return (await ask("set", { ...(b.name !== undefined ? { name: b.name } : {}), ...(b.more ? { more: b.more } : {}), ...(typeof b.premiumSees === "boolean" ? { premiumSees: b.premiumSees } : {}) })) || (await seen());
      case "logo": { const r = await setLogo(env, bucket, id, by, b.pic, now); return r.ok ? await seen() : r.error ? json({ error: r.error }, 400) : refuse(r.why); }
      case "agree": return (await ask("agree", { uid: by, ver: b.ver })) || (await seen());
      case "clear": { const r = await clearProfile(env, bucket, id, { by, uid, what: String(b.what || "") }, now); return r.ok ? await seen() : refuse(r.why); }
      case "ask": {
        const r = await team(env, id, "ask", { uid: by }, now);
        if (!r.ok) return refuse(r.why);
        const mail = r.tell ? await sendInvite(env, r.owner, askMail({ team: r.team, name: r.name, url: originOf(env) + "/team/usage" })) : false;
        return json({ ok: true, ask: r.ask, sent: r.tell, mail });
      }
      case "wait": return (await ask("wait", { uid, until: Number(b.until) || 0 })) || (await seen());
      case "perm": {
        if (!boss) return refuse("role");
        if (!(await setSharedPerm(bucket, id, String(b.key || ""), String(b.mode || "")))) return json({ error: "That can’t be chosen." }, 400);
        await team(env, id, "note", { by, what: "permission", detail: String(b.key) + " " + String(b.mode) }, now);
        return json(await sharedOut(id, boss));
      }
      case "connector": case "skill": return await sharePart(what);
      case "part": {
        if (!boss) return refuse("role");
        const one = b.url ? catalogFor(env).find((k) => k.url === b.url) || { name: String(b.url).slice(0, 100) } : PARTS.find((k) => k.key === b.key) || {};
        if (!(await setPart(bucket, id, { key: String(b.key || ""), url: b.url, on: b.on }))) return json({ error: "That can’t be changed." }, 400);
        await team(env, id, "note", { by, what: b.on ? "part on" : "part off", detail: one.label || one.name }, now);
        // (Messages switched on or off: every open page asks again, and is told.)
        if (b.key === "messages") await renewLines(env, id);
        return json(await sharedOut(id, boss));
      }
      case "delete": {
        if (!owner) return refuse("role");
        if (cleanTeamName(b.confirm) !== me.teamName) return json({ error: "Type the team’s name to delete it." }, 400);
        // (Not renewed from now on; ended for good when the days to change one's mind are over, with everything in it.)
        const plan = (await team(env, id, "who", {}, now)).sub, renews = !!plan && plan.status !== "ending" && !plan.stops;
        try { await shutPages(env, id, o); await teamRenew(env, id, false, o); } catch { return json({ error: "The team’s plan could not be cancelled just now, so nothing was deleted. Try again in a minute." }, 502); }
        // (The company's sign-in ends and its domains are free again; brought back, the team sets them up anew.)
        await closeSecurity(env, id, by, o).catch((e) => console.log("team security: " + String(e.name)));
        const seats = (await team(env, id, "seats", {}, now)).seats, no = await ask("drop", { renews });
        if (no) return no;
        await putJson(bucket, TEAM_ERASE + id + ".json", { at: now + TEAM.undoMs });
        for (const p of seats) { await putJson(bucket, shutKey(p.place), { at: now }); if (p.on) await putAway(env, bucket, p.place, { keep: true }); }
        await pushSeats(env, id);
        return json({ ok: true, deleted: true, until: now + TEAM.undoMs });
      }
      case "checkout": case "portal": case "cancel": case "resume": case "yearly": return await billing(what);
      default: return json({ error: "not found" }, 404);
    }

    async function invite() {
      const emails = [...new Set((Array.isArray(b.emails) ? b.emails : [b.email]).map(cleanEmail))];
      if (!emails.length || emails.length > TEAM.max || emails.some((e) => !e)) return refuse("email");
      const secrets = emails.map(newSecret), what = { emails, kind: String(b.kind || "standard"), hashes: await Promise.all(secrets.map(hashOf)), ids: emails.map(() => crypto.randomUUID().slice(0, 13)) }, no = await paidFirst("invite", what);
      if (no && no !== BOUGHT) return no;
      const r = await team(env, id, "invite", { by, ...what }, now);
      if (!r.ok) return refuseSeat(r);
      if (sold) await settleSeats(env, id, o).catch((e) => console.log("team seats: " + String(e.message).slice(0, 120)));
      const sent = [];
      for (let i = 0; i < emails.length; i++) sent.push(await mailed(id, r, emails[i], secrets[i]));
      return await seen({ sent });
    }
    /** What more seats cost: `x`, what the team's record said of it ("seat"). `pay`: now, for the days left; `most`: that in cents, sent back with the yes to it; `next`: each bill then. */
    async function priced(x) {
      const w = await team(env, id, "who", {}, now), need = x.need || w.paid, c = costNow(w.sub, w.paid, need, now), e = w.sub.every;
      return { pay: c ? money(c) : "", most: c, buy: Object.fromEntries(KINDS.filter((k) => need[k] > w.paid[k]).map((k) => [k, need[k] - w.paid[k]])), next: money(teamCents(x.next, e)), bill: teamCents(x.next, e), was: money(teamCents(w.want, e)), every: e, until: w.sub.end };
    }
    function refuseSeat(r) { return refuse(r.why, { ...(r.max ? { max: r.max } : {}), ...(r.email ? { error: r.email + " is in this team already." } : {}), ...(r.kind ? { kind: r.kind } : {}) }); }
    /** While the last bill is owed nothing can be bought: said at once, with no price first. (With a yes, `paySeats` looks at Stripe: it may be paid by now.) */
    async function owing() { return b.pay !== true && (await team(env, id, "who", {}, now)).state === "past_due"; }
    async function more(x) { return json({ error: "This adds to the team’s bill.", why: "pay", ...(await priced(x)) }, 409); }
    /**
     * WHAT NEEDS SEATS (`op`: "invite", "again", "seats"), AND WHETHER THEY ARE THERE. Not enough: what they cost is said first, and nothing is done until
     * that is said yes to and paid. → null (they are there), BOUGHT, or the answer to give: a refusal, or what it would take when only that was asked (`look`).
     */
    async function paidFirst(op, what) {
      const dry = () => team(env, id, "dry", { op, by, ...what }, now), x = await dry(), W = !phone && sold && owner && x.next ? await team(env, id, "who", {}, now) : null, e = W && W.sub && W.sub.every;
      // (Another next bill than the one that was on the button: said again, whatever is paid now.)
      const other = e && b.bill !== undefined && Number(b.bill) !== teamCents(x.next, e);
      if (x.why === "seat") {
        if (phone) return refuse("taken");
        if (!sold || !owner) return refuse(sold ? "seat" : "price");
        if (await owing()) return refuse("owed");
        if (b.look === true) return json({ ok: true, ...(await priced(x)) });
        if (b.pay !== true || other) return await more(x);
        // (Asked again under the lock: said yes to twice, it is paid for once.)
        const paid = await paySeats(env, id, async () => { const y = await dry(); return y.why === "seat" ? y.need : y.ok ? null : { why: y.why }; }, { ...o, ...(b.most === undefined ? {} : { most: Number(b.most) || 0 }) });
        if (paid.why === "pay") return await more(await dry());
        if (paid.why) return refuse(paid.why === "unpaid" ? "owed" : paid.why);
        if (paid.bought && op !== "seats") await team(env, id, "note", { by, what: "seats", detail: seatWords(x.next) }, now);
        return paid.bought ? BOUGHT : null;
      }
      if (!x.ok) return refuseSeat(x);
      if (b.look !== true) return other ? await more(x) : null;
      return json({ ok: true, pay: "", ...(e ? { next: money(teamCents(x.next, e)), was: money(teamCents(W.want, e)), every: e, until: W.sub.end } : {}) });
    }
    /** Another kind of seat. More costs the difference now: said first, and paid before it is made. */
    async function seat() {
      const kind = String(b.kind || ""), v = await team(env, id, "view", { by }, now), who = owner && v.people.find((p) => p.uid === uid);
      if (!who) return refuse(owner ? "gone" : "role");
      const place = who.place, turn = async (left) => team(env, id, "kind", { by, uid, kind, ...(left === undefined ? {} : { left }) }, now);
      // WHAT IT WOULD COST is said first (`look`), and again when it adds to the bill and no yes came with it: nothing is changed by asking.
      const x = b.look === true || b.pay !== true ? await team(env, id, "dry", { op: "kind", by, uid, kind }, now) : null;
      if (x && x.why === "seat") {
        if (phone || !sold) return refuse(phone ? "taken" : "price");
        if (await owing()) return refuse("owed");
        return b.look === true ? json({ ok: true, ...(await priced(x)) }) : await more(x);
      }
      if (b.look === true && !x.ok) return refuse(x.why);
      // (Nothing to pay now, in a seat that is there already: what the next bill is with it is said all the same. `empty`: the kind of seat they leave, which stays.)
      if (b.look === true) { const w = !phone && sold ? await team(env, id, "who", {}, now) : null, n = w && w.sub && x.next; return json({ ok: true, pay: "", later: x.at || 0, ...(x.empty ? { empty: x.empty } : {}), ...(n ? { next: money(teamCents(n, w.sub.every)), was: money(teamCents(w.want, w.sub.every)), every: w.sub.every, until: w.sub.end } : {}) }); }
      const go = async () => {
        let x = await turn();
        if (x.why === "left") { const l = env.PLAN_ACCOUNT ? await account(env, place, "leave") : { left: 0 }; x = await turn(l.left); if (!x.ok) await pushSeats(env, id, uid); }
        return x;
      };
      let r = await go();
      if (r.why === "seat") {
        if (phone || !sold) return refuse(phone ? "taken" : "price");
        if (b.pay !== true) return refuse("busy");
        // (Asked again under the lock: said yes to twice, it is paid for once.)
        const paid = await paySeats(env, id, async () => { const x = await turn(); return x.why === "seat" ? x.need : null; }, { ...o, ...(b.most === undefined ? {} : { most: Number(b.most) || 0 }) });
        if (paid.why === "pay") return await more(await team(env, id, "dry", { op: "kind", by, uid, kind }, now));
        if (paid.why) return refuse(paid.why === "unpaid" ? "owed" : paid.why);
        r = await go();
      }
      if (!r.ok) return refuse(r.why);
      await pushSeats(env, id, uid);
      if (sold) await settleSeats(env, id, o).catch((e) => console.log("team seats: " + String(e.message).slice(0, 120)));
      return await seen();
    }
    async function sharePart(kind) {
      if (!boss) return refuse("role");
      const list = kind + "s", name = String(b.name || "").toLowerCase(), change = b.remove === true || typeof b.on === "boolean" && b.url === undefined && b.body === undefined;
      const one = change ? null : (kind === "connector" ? cleanConnector : cleanTeamSkill)(b);
      if (one && one.error) return json({ error: one.error }, 400);
      let full = false, there = null, taken = null;
      await changeShared(bucket, id, (d) => {
        if (b.remove === true) return { ...d, [list]: d[list].filter((x) => x.name.toLowerCase() !== name) };
        if (change) return { ...d, [list]: d[list].map((x) => (x.name.toLowerCase() === name ? { ...x, on: b.on } : x)) };
        const rest = d[list].filter((x) => x.name.toLowerCase() !== one.name.toLowerCase());
        // (One address is one row, however it is written: two would be switched and removed apart. 2026-12-30.)
        there = kind === "connector" ? rest.find((x) => oneServer(x.url) === oneServer(one.url)) || null : null; if (there) return d;
        // (A new one by the name of another app that is there is not put in its place: that one was gone for everybody, and nobody was told. 2026-12-31.)
        taken = kind === "connector" && b.add === true ? d[list].find((x) => x.name.toLowerCase() === one.name.toLowerCase() && oneServer(x.url) !== oneServer(one.url)) || null : null; if (taken) return d;
        full = rest.length >= SHARED_MAX;
        // (A skill with new words stays as it was switched.)
        const was = kind === "skill" && d[list].find((x) => x.name.toLowerCase() === one.name.toLowerCase());
        // (A new one by the name of one that is there is not put in its place: another admin's words were gone, and nobody was told. 2026-12-31.)
        if (was && b.add === true) { there = was; return d; }
        return full ? d : { ...d, [list]: [...rest, { ...one, on: !(was && was.on === false), by: me.name }] };
      });
      if (there && kind === "skill") return json({ error: "Your team already has a skill called " + there.name + ". Pick another name.", field: "name", exists: true }, 409);
      if (there) return json({ error: "Your team shares that address already, as “" + there.name + "”." + (there.on === false ? " It is switched off: switch it on instead." : ""), there: there.name }, 409);
      if (taken) return json({ error: "Your team already has a connector called “" + taken.name + "”. Give this one another name." }, 409);
      if (!full) await team(env, id, "note", { by, what: b.remove === true ? "unshared" : change ? (b.on ? "shared on" : "shared off") : "shared", detail: one ? one.name : String(b.name || "") }, now);
      return full ? json({ error: "A team shares at most " + SHARED_MAX + " of these." }, 409) : json(await sharedOut(id, boss));
    }
    async function billing(kind) {
      if (!owner) return refuse("role");
      if (kind === "cancel" || kind === "resume") { const r = await teamRenew(env, id, kind === "resume", o); return r.why ? refuse(r.why) : await seen(); }
      if (phone) return json({ error: "That isn’t available in this app." }, 403);
      if (!sold) return refuse("price");
      if (kind === "yearly") { const r = await payYearly(env, id, { ...o, ...(b.bill === undefined ? {} : { bill: Number(b.bill) || 0 }) }); return r.why === "pay" ? json({ error: "The price has changed.", why: "pay", bill: r.bill }, 409) : r.why ? refuse(r.why) : await seen(); }
      const origin = originOf(env);
      const r = kind === "portal" ? await teamPortal(env, id, { origin, app: b.app === true }, o) : await teamCheckout(env, id, { by, again: true, kind: b.kind === "pack" ? "pack" : "team", every: b.every === "year" ? "year" : "month", uid, cents: Number(b.cents) || 0, email: user.email, app: b.app === true, origin }, { fetchFn, now });
      return r.url ? json({ ok: true, url: r.url }) : r.why === "cap" ? json({ error: "That would go over the team’s limit for packs. Nothing was bought.", why: "cap" }, 409) : refuse(r.why);
    }
  } catch (e) {
    if (e instanceof PlaceStop) return stopAnswer(e);
    console.log("team " + (parts[1] || parts[0] || "") + ": " + String((e && e.message) || e).slice(0, 160));
    return json({ error: "Your team could not be reached. Try again in a minute.", retry: true }, 503);
  }

  /**
   * THE DRAFT, IF IT IS PAID FOR NOW: a team from here on. Its first invites go out, and what the page needs to go there comes back.
   * `look`: Stripe is asked (the person is just back from paying); otherwise its news has told the team already.
   */
  async function began(look) {
    const id = (await listOf(bucket, user.id)).draft;
    if (!TEAM_ID.test(id)) return null;
    if (look && sold) await reconcileTeam(env, id, o).catch((e) => console.log("team: " + String(e.message).slice(0, 120)));
    const { person } = await team(env, id, "member", { uid: user.id }, now);
    if (!person) return null;
    await noted(bucket, user.id, id);
    const first = (await team(env, id, "began")).invite, sent = [];
    if (first && first.emails.length) {
      const secrets = first.emails.map(newSecret), r = await team(env, id, "invite", { by: user.id, emails: first.emails, kind: first.kind, hashes: await Promise.all(secrets.map(hashOf)), ids: first.emails.map(() => crypto.randomUUID().slice(0, 13)) }, now);
      if (r.ok) for (let i = 0; i < secrets.length; i++) sent.push(await mailed(id, r, first.emails[i], secrets[i]));
    }
    await pushSeats(env, id);
    // (Their own plan, whose place the team takes: ended, and what is left of it comes off the team's next bill. Not done: tried again at
    // the next look, as the draft is only forgotten after it.)
    let done = true;
    if (sold && PRICE.endsPersonal) try { await teamPaid(env, user.id, { ...o, to: (await team(env, id, "who")).customer }); } catch (e) { done = false; console.log("team, own plan: " + String(e.message).slice(0, 120)); }
    if (done) await draftIs(bucket, user.id, "");
    return first ? { ...shortOf(person), sent } : null;
  }
  /** The draft written down (or begun again), and the page to pay for it on. */
  async function create(id, list, seat) {
    const place = (await team(env, id, "card", { uid: user.id }, now)).place || newPlace(id), r = await team(env, id, "make", { id, uid: user.id, email: user.email, ...(await startProfile(bucket, user.id, place, b.person)), team: b.name === undefined ? NEW_NAME : b.name, setup: b.name === undefined, place, free, invite: { emails: [...new Set(list)], kind: seat } }, now);
    if (r.why === "have") { await began(true); return json({ error: "Your last team was paid for just now. Look at your teams.", why: "made" }, 409); }
    if (!r.ok) return refuse(r.why);
    await draftIs(bucket, user.id, id);
    if (free) return json({ ok: true, made: await began(false) });
    const c = await teamCheckout(env, id, { by: user.id, kind: "team", every: b.every === "year" ? "year" : "month", email: user.email, app: b.app === true, picked: b.seats === undefined ? (list.length ? seatsFor(seat, new Set(list).size) : null) : picked(b.seats), form: b.form === true && b.app !== true && !!payForm(env), origin: originOf(env) }, { fetchFn, now });
    return c.form ? json({ ok: true, form: c.form }) : c.url ? json({ ok: true, url: c.url }) : refuse(c.why);
  }
  async function mailed(id, r, email, secret) {
    const link = inviteUrl(env, id, secret);
    return { email, link, emailed: await sendInvite(env, email, inviteMail({ team: r.team, from: r.from, url: link, days: Math.round(TEAM.inviteMs / 86400000) })) };
  }
  async function invited(join) {
    const id = String(b.team || ""), secret = String(b.secret || "");
    const no = (why, more = {}) => json({ error: INVITE_SAYS[why] || INVITE_SAYS.gone, why, ...more }, why === "other" ? 403 : why === "gone" ? 404 : 409);
    if (!TEAM_ID.test(id) || !SECRET.test(secret)) return no("gone");
    const hash = await hashOf(secret);
    if (!join) { const r = await team(env, id, "look", { hash, email: user.email }, now); if (!r.ok) return no(r.why); return (await otherTeam(env, bucket, { uid: user.id, email: user.email }, id)) ? oneTeam("one") : json({ ok: true, team: r.team, email: user.email }); }
    // (Is the invite good? Asked before their name and picture are copied to a place of their own.)
    const good = await team(env, id, "look", { hash, email: user.email }, now);
    if (!good.ok && good.why !== "used") return no(good.why);
    const person = { uid: user.id, email: user.email };
    await rememberPerson(bucket, user);
    const stop = await mayGo(env, bucket, person, id, now);
    if (stop) return oneTeam(stop);
    try { return await joined(id, hash, no); } finally { await arrived(bucket, person, id); }
  }
  async function joined(id, hash, no) {
    // (A team of their own begun and not paid for: given up, so that it can't be paid for as well.)
    if (await dropDraft(env, bucket, user, o)) return oneTeam("one");
    const had = (await team(env, id, "card", { uid: user.id }, now)).place, place = had || newPlace(id), as = await startProfile(bucket, user.id, place, b.name), take = () => team(env, id, "accept", { hash, email: user.email, uid: user.id, ...as, place, agree: b.agree === "premium" ? "premium" : b.agree === "admin" ? "admin" : "" }, now);
    await noted(bucket, user.id, id);
    // (Their seat is there: the invite holds it. One from before 2026-12-31 may hold none, and none be empty: they are told, and so is the admin. Nothing is ever bought by joining.)
    const r = await take();
    if (r.tell) await sendInvite(env, r.tell.to, seatMail({ ...r.tell, kind: seatBy(r.tell.kind).name, url: originOf(env) + "/team/people" }));
    if (!r.ok) return no(r.why);
    // (Back again: what ran by itself before is turned off, till they turn it on.)
    if (had && !r.already) await restsHere(env, bucket, r.place, user.email, now);
    await bucket.delete(shutKey(r.place));
    await pushSeats(env, id, user.id);
    if (sold) await settleSeats(env, id, o).catch((e) => console.log("team seats: " + String(e.message).slice(0, 120)));
    // (They are in. What the team still asks of their sign-in is said with it, and asked when they open the team.)
    const me = await memberNow(env, id, { uid: user.id }, { user, request }).catch((e) => { if (e instanceof PlaceStop && e.person) return { ...e.person, stop: e.why }; throw e; });
    return json({ ok: true, team: shortOf(me) });
  }
  function pricesOut() {
    const x = (k) => both((e) => seatCents(k, e));
    return { start: both((e) => teamCents(ONE, e)), startCents: teamCents(ONE), seats: PRICE.seats.map((s) => ({ id: s.id, name: s.name, cents: s.cents, price: x(s.id), premium: isPremium(s.id), times: Math.round((s.times / PRICE.seats[0].times) * 10) / 10, year: seatCents(s.id, "year"), least: ONE[s.id], use: s === PRICE.seats[0] ? PLANS[0].head : s.times / PRICE.seats[0].times + "x the usage of " + PRICE.seats[0].name + "." })), gives: PRICE.gives, strong: PRICE.strong, ...(payForm(env) && sold ? { form: true } : {}), more: Math.floor(seatBy("premium").times / seatBy("standard").times), yearPays: priceFor(1, "year"), save: yearSave(), max: TEAM.max };
  }
  async function shown(id, by) {
    const v = await team(env, id, "view", { by }, now), boss = !!v.log, owner = !!v.bill;
    // (`place` is how this server finds a person's work: no page needs anybody's but their own.)
    const row = async ({ place, chats, open, ...p }) => {
      if (!chats) return p;
      const last = chats[0] ? await chatLine(bucket, place, chats[0]) : null, here = last && !last.gone;
      // (A chat's name is for whoever may read it.)
      if (last && p.uid !== by && !open.includes(last.read)) { last.title = ""; delete last.repo; }
      if (last) delete last.read;
      return { ...p, last: here ? last : null, now: !!here && (last.running || now - last.at < NOW_MS), done: chats.filter((c) => now - c.at < WEEK_MS && now - c.at >= NOW_MS).length };
    };
    const out = { ...v, people: await Promise.all(v.people.map(row)), sold };
    if (boss) out.left = v.left.map(({ place, chats, ...p }) => ({ ...p, chats: chats.length }));
    if (owner && !phone) {
      const B = v.bill, e = B.every;
      // (`left`: how much of what is paid for is still to come, for what more seats cost now.)
      out.bill = { ...B, ...(B.start ? { left: daysLeft(B, now) } : {}), price: money(B.cents), nextPrice: money(B.nextCents), own: money(seatCents((v.people.find((p) => p.uid === by) || {}).kind || PRICE.owner, e)), yearly: money(teamCents(B.next, "year")), yearlyCents: teamCents(B.next, "year") };
      out.prices = { ...pricesOut(), pack: { cents: PLAN.packCents, max: TEAM.packCapMax, give: TEAM.give } };
    } else delete out.bill;
    if (phone) { out.phone = true; delete out.more; if (out.seats) delete out.seats.keep; for (const p of out.people) delete p.packs; if (out.log) out.log = out.log.map((x) => (x.what === "gave more" ? { ...x, detail: "" } : x)); }
    return out;
  }
  async function billsOut(id) { const r = await teamBills(env, id, o); return { ...(r.asks ? { asks: r.asks } : {}), card: r.card, bills: r.bills.map((x) => ({ ...x, price: money(x.cents) })) }; }
  async function usage(id, by) {
    const v = await team(env, id, "view", { by }, now), counted = plansOn(env) && v.state !== "free";
    const people = await Promise.all(v.people.map(async (p) => {
      const base = { uid: p.uid, name: p.name, kind: p.kind, role: p.role, ask: p.ask, ...(phone ? {} : { spent: p.packs }) };
      if (!counted) return { ...base, free: true };
      const r = await account(env, p.place, "view").catch(() => null), u = r && r.view;
      return { ...base, ...(!u ? { down: true } : { used: u.month ? u.month.used : 0, split: u.split || { mates: 0, coder: 0 }, resetsAt: u.month ? u.month.resetsAt : 0, stopped: u.stopped && u.stopped.which !== "soon" ? u.stopped.which : "" }) };
    }));
    return { free: !counted, people };
  }
  // (The rows a person's own page has; one that is not there any more, only while the team still has it on Ask or Never, so it can be put back.)
  async function sharedOut(id, boss) {
    const s = await readShared(bucket, id), own = (k) => onPage(k) && !LOCKED_ROWS.includes(k), shown = ({ key }) => own(key) || Boolean(s.perms[key]), row = ({ key, label, hint }) => ({ key, label, hint, mode: s.perms[key] || "allow", ...(own(key) ? {} : { back: true }) }), off = new Set(s.off.connectors.map(oneServer));
    // (`parts` and `apps`: what the team can use. Messages is listed once there are any: CODER_MESSAGES.)
    const parts = PARTS.filter((p) => (p.key !== "messages" || env.CODER_MESSAGES === "on") && (p.key !== "computer" || screenOffered(env))).map((p) => ({ ...p, on: s.off[p.key] !== true })), known = new Set(catalogFor(env).map((k) => oneServer(k.url)));
    const apps = [...s.connectors.filter((c) => !known.has(oneServer(c.url))).map((c) => ({ name: c.name, url: c.url, on: !off.has(oneServer(c.url)) })), ...catalogFor(env).map((k) => ({ name: k.name, url: k.url, on: !off.has(oneServer(k.url)), ...(k.suite ? { suite: k.suite, find: k.find } : {}) }))];
    return { ok: true, can: boss, parts, apps, perms: FIRST_ROWS.filter(shown).map(row), tools: TOOL_PERMISSIONS.filter((t) => !t.first && shown(t)).map(row), connectors: s.connectors.map(({ name, url, on, by }) => ({ name, url, on: on !== false, by: by || "" })), skills: s.skills.map((x) => ({ name: x.name, description: x.description, on: x.on !== false, by: x.by || "", ...(boss ? { body: x.body } : {}) })) };
  }
  /** One chat of the person's own work in the team, and the name of the next: the page puts them in one file. */
  async function exported(place, at) {
    const keys = [], prefix = "coder/" + place + "/"; let cursor;
    do { const page = await bucket.list({ prefix, cursor }); for (const x of page.objects || []) { const k = /^([a-z0-9][a-z0-9-]{2,40})\/meta\.json$/.exec(x.key.slice(prefix.length)); if (k) keys.push(k[1]); } cursor = page.truncated ? page.cursor : undefined; } while (cursor);
    keys.sort();
    // (Deleted since it was named: the one after it.)
    const i = at ? keys.findIndex((x) => x >= at) : 0, k = keys[i];
    if (!k) return json({ ok: true, chat: null, next: "", count: keys.length });
    const meta = (await getJson(bucket, prefix + k + "/meta.json", null)) || {}, ev = meta.where === "local" ? [] : await getJson(bucket, prefix + k + "/events.json", []);
    const words = (Array.isArray(ev) ? ev : []).filter((e) => e && typeof e.text === "string" && ["user", "text", "done"].includes(e.type) && e.quiet !== true).map((e) => ({ who: e.type === "user" ? "You" : /^gloopy/.test(k) ? "Mate" : "Coder", text: e.text }));
    return json({ ok: true, chat: { id: k, title: meta.title || meta.name || "", at: meta.at || 0, ...(meta.repo ? { repo: meta.repo } : {}), ...(meta.where === "local" ? { local: true } : {}), words }, next: keys[i + 1] || "", count: keys.length });
  }
}

/** Somebody went: the team has shut their place already. Here what would still start in it is put away, and their seat's use goes back. */
async function shutPlace(env, bucket, id, uid, place, pages, now, { fetchFn = fetch, later = null, all = false } = {}) {
  if (!pages) await putJson(bucket, shutKey(place), { at: now });
  if (env.PLAN_ACCOUNT) {
    const l = await account(env, place, "leave").catch(() => null);
    if (l) await team(env, id, "freed", { uid, left: l.left }, now);
    await pushSeats(env, id, uid);
  }
  await putAway(env, bucket, place);
  await signOutPlace(env, bucket, place, { fetchFn, later, all }).catch((e) => console.log("team sign-ins: " + String(e.message).slice(0, 120)));
}
/**
 * THEIR OWN SIGN-INS IN THAT TEAM GO WITH THEM (2026-12-29): each connector's and GitHub's, off this site and cancelled at the service, behind the
 * answer. A connector the team shares is an address everyone signs in to by themselves, so the others' go on. Back again, they sign in again.
 */
async function signOutPlace(env, bucket, place, { fetchFn = fetch, later = null, all = false } = {}) {
  await lettingGo(env, bucket, place, () => forgetSignIns(bucket, place), { fetchFn, later, all });
  const hub = await getJson(bucket, "coder/" + place + "/github.json", null);
  if (!hub) return;
  await forgetConnection(bucket, place);
  if (hub.login) { const k = loginKey(hub.login), l = await getJson(bucket, k, null); if (l && l.uid === place) await bucket.delete(k); }
  if (hub.box && githubReady(env)) { const out = cancelGithub(env, hub, fetchFn); if (later) later(out); }
}
/**
 * THE DELETED TEAMS WHOSE DAYS ARE OVER, erased: one place of each at a time, from the host's minute (src/coder-routes.mjs) and from
 * their Owner's own page, till nothing is left. Its plan ends first; a payment service that can't be told waits for the next time.
 */
export const TEAM_ERASE = "coder/team-erase/";
export async function eraseDue(env, now = Date.now(), { fetchFn = fetch, only = "" } = {}) {
  if (!teamsOn(env)) return 0;
  const bucket = env.CODER_BUCKET;
  let n = 0;
  for (const x of (await bucket.list({ prefix: TEAM_ERASE + only })).objects || []) {
    const id = x.key.slice(TEAM_ERASE.length, -5), rec = await getJson(bucket, x.key, null);
    if (!rec || !(rec.at <= now)) continue;
    const r = await team(env, id, "rest", {}, now);
    if (!r.ok) { await bucket.delete(x.key); continue; }
    try { await closeTeam(env, id, { fetchFn }); } catch (e) { console.log("team erase: " + String(e.message).slice(0, 120)); continue; }
    const one = r.places[0];
    if (one) { await erasePlace(env, bucket, one.place, now, { fetchFn }); await team(env, id, "erased", { place: one.place }, now); n++; }
    else { await dropLogo(bucket, id); await bucket.delete("coder/teams/" + id + ".json"); await bucket.delete(x.key); }
  }
  return n;
}
/** Everything kept for one place, as a deleted account's (coder-account-delete.mjs planFor), but never its person's own. */
export async function erasePlace(env, bucket, place, now = Date.now(), { fetchFn = fetch } = {}) {
  const p = await planFor(env, bucket, place, ""), signedIn = await signInsHeld(bucket, place).catch(() => new Map()), end = await openSessions(env, bucket, place, { fetchFn });
  for (const [k, v] of Object.entries(p.rewrite)) await putJson(bucket, k, v);
  const keys = p.remove.filter((k) => k !== shutKey(place));
  for (let i = 0; i < keys.length; i += 1000) await bucket.delete(keys.slice(i, i + 1000));
  await cancelLetGo(env, signedIn, new Map(), { fetchFn, first: end(true), uid: place }); // (its connectors' sign-ins, at their services too)
  await eraseAlerts(env, place);
  if (env.PLAN_ACCOUNT) await account(env, place, "wipe");
  if (env.GLOOPY_HOST_URL) await putJson(bucket, ERASE_PREFIX + place + ".json", { at: now });
}
/** The teams somebody is in, for the two below. */
async function memberOf(env, bucket, user, now) {
  const l = await listOf(bucket, user.id), ids = l.teams, mine = [];
  // (One paid for a moment ago is still written down as begun.)
  for (const id of new Set([...ids, ...(TEAM_ID.test(l.draft) ? [l.draft] : [])])) { const { person } = await team(env, id, "member", { uid: user.id }, now); if (person) mine.push(person); }
  return { ids, mine };
}
/** May this account be deleted? An Owner hands over first: null, or why not. Changes nothing. */
export async function mayLeaveAll(env, bucket, user, now = Date.now()) {
  if (!teamsOn(env)) return null;
  // (One paid for a moment ago, whose news is on its way, is a team too.)
  const { draft } = await listOf(bucket, user.id);
  if (TEAM_ID.test(draft) && teamsSold(env)) await reconcileTeam(env, draft).catch((e) => console.log("team: " + String(e.message).slice(0, 120)));
  const own = (await memberOf(env, bucket, user, now)).mine.find((p) => p.role === "owner");
  return own ? "You look after the team “" + own.teamName + "”. Hand it over or delete it first." : null;
}
/** A team begun and never paid for: its page to pay on is closed, or it could still be paid for with nobody left to have it. Throws when that can't be done.
 * True: it was paid for a moment ago (its news may be on its way), so it is a team, and stays. */
export async function dropDraft(env, bucket, user, o = {}) {
  const id = teamsOn(env) ? (await listOf(bucket, user.id)).draft : "";
  if (!TEAM_ID.test(id)) return false;
  if (teamsSold(env)) await reconcileTeam(env, id, o);
  if ((await team(env, id, "member", { uid: user.id })).person) return true;
  await closeTeam(env, id, o);
  await team(env, id, "forsake", { by: user.id });
  return false;
}
/** A person deletes their own account (coder-account-delete.mjs): they leave every team they are in. Null, or why not. */
export async function leaveAll(env, bucket, user, now = Date.now(), more = {}) {
  const no = await mayLeaveAll(env, bucket, user, now);
  if (no || !teamsOn(env)) return no;
  const { ids, mine } = await memberOf(env, bucket, user, now);
  for (const p of mine) { const r = await team(env, p.team, "remove", { by: user.id, uid: user.id }, now); if (r.ok) await shutPlace(env, bucket, p.team, user.id, r.place, false, now, { ...more, all: true }); }
  // (Their seats stay, empty; one that was to become another kind at the next bill doesn't.)
  if (teamsSold(env)) for (const p of mine) await settleSeats(env, p.team).catch((e) => console.log("team seats: " + String(e.message).slice(0, 120)));
  for (const id of ids) { await team(env, id, "forget", { uid: user.id }, now); await tellRoom(env, id); }
  return null;
}
