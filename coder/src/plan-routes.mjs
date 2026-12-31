// THE PLAN'S ADDRESSES (2026-12-25): /api/coder/plan and what is under it. All of it answers "off" while plans are not on.
//   GET  /api/coder/plan            what the account has and has used (?fresh=1: the payment service is asked first)
//   POST /api/coder/plan/checkout   { kind: "plan", plan, every: "month" | "year", app } or { kind: "pack", app } → { url } a page to pay on
//                                   ({ kind: "plan", …, form: true }: from our own page → { form } what Stripe's form there needs, or { url } when payment is on Stripe's page: pay-form.mjs)
//   POST /api/coder/plan/recheckout { session, every } that page changed to the month or the year
//   POST /api/coder/plan/change     { plan, every, app } another plan → { url } (more: the difference is paid there, at once), or what the account has (less: from the end of what is paid)
//   POST /api/coder/plan/stay       that change taken back
//   POST /api/coder/plan/portal     → { url } invoices, receipts, card
//   GET  /api/coder/plan/billing    the card, the backup card and the invoices, for Settings > Billing (plan-billing.mjs)
//   POST /api/coder/plan/card       { app } → { url } Stripe's page to change the card
//   POST /api/coder/plan/backup     { app } → { url } Stripe's page to save a backup card; { remove: true } takes it off
//   POST /api/coder/plan/cancel     not renewed; it runs to the end of what is paid
//   POST /api/coder/plan/resume     renewed after all
//   POST /api/coder/plan/more       { on, cap } "Buy more": the switch, and the most a month in cents
//   POST /api/coder/plan/contact    { name, email, company, people, message } a Custom plan, sent the way feedback is
//   POST /api/coder/plan/webhook    the payment service's signed news (no sign-in)
// THE PHONE APPS are told the plan and its use only: no price, no page to pay on, nothing that points to one. The app stores'
// rules allow an account's plan from the web to work there, not selling it (README.md, "Memberships").
import { FONT, FONT_FACE } from "./page-font.mjs";
import { PLAN, PLANS, EVERY, TEAM, seatBy, teamStart, canSell, canSellTeams, GIVES, plansOn, freeEmail, money, planBy, priceOf, priceFor, yearSave, monthOf, packOf, moveOf } from "./plan-config.mjs";
import { account } from "./plan-ledger.mjs";
import { stopWords } from "./plan-meter.mjs";
import { payForm } from "./pay-form.mjs";
import { checkout, recheckout, change, stay, portal, renew, reconcile, webhook, mailMark, newMail } from "./plan-stripe.mjs";
import { billing, cardPage, backupPage, dropBackup } from "./plan-billing.mjs";
import { MFA_NEEDED } from "./coder-routes.mjs";
import { submitReport } from "./coder-plugins.mjs";
import { mailReport } from "./coder-feedback-mail.mjs";

export const PLAN_PATH = "/api/coder/plan";
export const PLAN_DONE_PATH = "/plan-done";
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const PAY_DOWN = "The payment page could not be reached. Nothing was charged. Try again in a minute.";
const WHY = {
  have: "This account already has a plan, or a payment being sorted out. Look in Settings, under Billing.",
  plan: "Packs are for an account with a running plan.",
  off: "Turn on Buy more first.",
  cap: "That would go over the monthly limit you set for packs. Nothing was bought.",
  price: "Plans can't be bought just now. Nothing was charged.",
  newer: "Another payment page was opened a moment ago. Pay there, or try again here.",
  none: "There is nothing to change here.",
  same: "That is the plan you have.",
  old: "This payment form can’t be used any more: it was open for a long time, or another one was opened. Nothing was charged on it.",
  ending: "Your plan is cancelled. Keep it first, then change it.",
  next: "Another change is waiting already. Take it back first.",
  back: "Your last move to a bigger plan was paid back. You can move up again when your plan renews.",
};
export const isPhoneApp = (request) => /GoFartherApp\//.test(String(request.headers.get("user-agent") || ""));

async function viewOf(env, user, phone) {
  // IN A TEAM'S PLACE: what this person's seat holds and has used. The team's bill is its Owner's, on the team's own pages (team-routes.mjs).
  if (user.place) {
    const { view } = await account(env, user.id, "view"), t = user.place;
    const { state, month, split, parts, stopped, end, graceUntil } = view;
    return { late: false, out: { ok: true, on: true, notice: PLAN.noticeAt * 100, state, ...(month ? { month, split } : {}), ...(state === "ending" ? { end } : state === "past_due" ? { graceUntil } : {}), parts, stopped: stopped ? { ...stopped, more: false, words: stopWords(stopped) } : null, team: { id: t.team, name: t.teamName, role: t.role, owner: t.owner, kind: t.kind, seat: (seatBy(t.kind) || {}).name || "" } } };
  }
  const { view, late, mail } = await account(env, user.id, "view", { free: freeEmail(env, user.email), mail: await mailMark(user.email) });
  const v = { ...view, ...(view.stopped ? { stopped: { ...view.stopped, words: stopWords(view.stopped) } } : {}) };
  delete v.customer;
  // `plan`: which one the account has or had, by name.
  const mine = planBy(view.plan), of = (id, every) => ({ id, name: planBy(id).name, every, ...(phone ? {} : { price: money(priceOf(id, every)) }) });
  v.plan = mine ? of(mine.id, view.every) : null; delete v.every;
  if (view.next) v.next = { ...of(view.next.plan, view.next.every), at: view.next.at };
  const out = { ok: true, on: true, notice: PLAN.noticeAt * 100, ...v };
  if (phone) { delete out.more; delete out.packs; if (out.stopped) delete out.stopped.more; return { late, mail, out: { ...out, phone: true } }; }
  const now = mine && ["active", "ending", "past_due"].includes(view.state) ? { plan: mine.id, every: view.every } : null, both = (f) => Object.fromEntries(EVERY.map((e) => [e, f(e)]));
  return { late, mail, out: { ...out,
    plans: PLANS.map((p) => ({ id: p.id, name: p.name, head: p.head, about: p.about, ...(p.best ? { best: true } : {}), use: p.use || p.times + "x the usage of " + PLANS[0].name, price: both((e) => money(priceOf(p.id, e))), cents: both((e) => priceOf(p.id, e)), ...(now ? { move: both((e) => moveOf(now, { plan: p.id, every: e })) } : {}) })),
    gives: GIVES, save: yearSave(), ...(payForm(env) ? { form: true } : {}),
    team: { open: canSellTeams(env), price: both((e) => money(teamStart(e))), seats: TEAM.seats.map((x) => ({ id: x.id, name: x.name, price: both((e) => money(priceFor(x.cents, e))) })), kinds: kindsOf(both), most: TEAM.maxPeople, ...(now && canSellTeams(env) ? { note: teamNote(planBy(now.plan).name) } : {}), ...(canSellTeams(env) ? { gives: TEAM.gives, strong: TEAM.strong } : {}) },
    pack: { price: money(PLAN.packCents), share: Math.round((packOf() / monthOf(mine ? mine.id : PLANS[0].id)) * 100), cents: PLAN.packCents, max: PLAN.packCapMax }, bills: view.customer } };
}

export async function handlePlan(request, env, ctx, deps, { fetchFn = fetch, now = Date.now() } = {}) {
  const url = new URL(request.url), what = url.pathname.slice(PLAN_PATH.length).replace(/^\//, ""), m = request.method;
  if (!env || env.CODER_ON !== "on") return json({ error: "not found" }, 404);
  // (News is taken also while plans are switched off for a while: what people pay for is still true.)
  if (what === "webhook") return env.PLAN_ACCOUNT ? webhook(request, env, { fetchFn, now }) : json({ error: "not found" }, 404);
  const user = await deps.authUser(request);
  if (user && user.down === true && typeof user.id !== "string") return json({ error: "Sign-in could not be checked. Try again in a minute." }, 503);
  if (user && user.mfa === true && typeof user.id !== "string") return json({ error: MFA_NEEDED, mfa: true }, 401);
  if (!user || typeof user.id !== "string") return json({ error: "Sign in again.", signin: true }, 401);
  if (!deps.coderAllowed(env, user)) return json({ error: "Coder is not open to this account yet." }, 403);
  if (!plansOn(env)) return what === "" && m === "GET" ? json({ ok: true, on: false }) : json({ error: "Plans are not switched on yet." }, 404);
  const uid = user.id, phone = isPhoneApp(request), origin = String(env.APP_ORIGIN || "https://gofarther.dev").replace(/\/+$/, "");
  const now_ = async (extra = {}) => json({ ...(await viewOf(env, user, phone)).out, ...extra });
  try {
    if (what === "") {
      if (m !== "GET") return json({ error: "method" }, 405);
      const v = await viewOf(env, user, phone);
      // (They sign in with another address now: the receipts go there from here on.)
      if (v.mail && canSell(env)) { const p = newMail(env, uid, user.email, { fetchFn }).catch((e) => console.log("plan mail: " + String(e.message).slice(0, 120))); if (ctx && ctx.waitUntil) ctx.waitUntil(p); else await p; }
      if (url.searchParams.get("fresh") === "1" || v.late) { try { await reconcile(env, uid, { fetchFn }); return await now_(); } catch (e) { console.log("plan: " + String(e.message).slice(0, 120)); } }
      return json(v.out);
    }
    if (what === "billing" && m === "GET") {
      if (user.place) return json({ error: "Your team’s admin looks after that, on the team’s own pages." }, 403);
      return phone ? json({ error: "That isn't available in this app." }, 403) : json({ ok: true, ...(await billing(env, uid, { fresh: url.searchParams.get("fresh") === "1", fetchFn })) });
    }
    if (m !== "POST") return json({ error: "method" }, 405);
    let b = {}; try { b = (await request.json()) || {}; } catch { b = {}; }
    if (user.place && what !== "contact") return json({ error: "Your team’s admin looks after that, on the team’s own pages." }, 403);
    if (what === "cancel" || what === "resume") { const r = await renew(env, uid, what === "resume", { fetchFn }); return r.why ? json({ error: WHY[r.why] }, 409) : await now_(); }
    if (phone) return json({ error: "That isn't available in this app." }, 403);
    if (what === "checkout") {
      if (b.kind !== "pack" && !picked(b)) return json({ error: "Pick a plan." }, 400);
      if (freeEmail(env, user.email)) return json({ error: "This account doesn't need a plan." }, 409);
      const r = await checkout(env, uid, { kind: b.kind === "pack" ? "pack" : "plan", plan: b.plan, every: b.every, email: user.email, app: b.app === true, form: b.form === true && b.kind !== "pack" && b.app !== true && !!payForm(env), origin }, { fetchFn, now });
      return r.form ? json({ ok: true, form: r.form }) : r.url ? json({ ok: true, url: r.url }) : json({ error: WHY[r.why] || PAY_DOWN, why: r.why }, 409);
    }
    if (what === "recheckout") {
      if (!SESSION.test(b.session) || !EVERY.includes(b.every)) return json({ error: "Pick a plan." }, 400);
      const r = await recheckout(env, uid, { session: b.session, every: b.every }, { fetchFn, now });
      return r.ok ? json({ ok: true }) : json({ error: WHY[r.why] || PAY_DOWN, why: r.why }, 409);
    }
    if (what === "change") {
      if (!picked(b)) return json({ error: "Pick a plan." }, 400);
      const r = await change(env, uid, { plan: b.plan, every: b.every, app: b.app === true, origin }, { fetchFn, now });
      return r.url ? json({ ok: true, url: r.url }) : r.why ? json({ error: WHY[r.why] || PAY_DOWN, why: r.why }, 409) : await now_();
    }
    if (what === "stay") { const r = await stay(env, uid, { fetchFn }); return r.why ? json({ error: WHY[r.why] }, 409) : await now_(); }
    if (what === "portal") { const r = await portal(env, uid, { origin }, { fetchFn }); return r.url ? json({ ok: true, url: r.url }) : json({ error: "There are no receipts yet." }, 409); }
    if (what === "card") { const r = await cardPage(env, uid, { origin, app: b.app === true }, { fetchFn }); return r.url ? json({ ok: true, url: r.url }) : json({ error: "There is no card yet." }, 409); }
    if (what === "backup") {
      if (b.remove === true) { const r = await dropBackup(env, uid, { fetchFn }); return r.ok ? json({ ok: true, ...(await billing(env, uid, { fetchFn })) }) : json({ error: WHY.none }, 409); }
      const r = await backupPage(env, uid, { origin, app: b.app === true }, { fetchFn, now }); return r.url ? json({ ok: true, url: r.url }) : json({ error: "A backup card can’t be added to this account." }, 409);
    }
    if (what === "more") {
      const r = await account(env, uid, "more", { ...(typeof b.on === "boolean" ? { on: b.on } : {}), ...(b.cap !== undefined ? { cap: b.cap } : {}) });
      return r.ok ? await now_() : json({ error: "Set a monthly limit from " + money(PLAN.packCents) + " to " + money(PLAN.packCapMax) + "." }, 400);
    }
    if (what === "contact") return await contact(request, env, ctx, user, b);
    return json({ error: "not found" }, 404);
  } catch (e) {
    console.log("plan " + what + ": " + String((e && e.message) || e).slice(0, 160));
    return json({ error: what === "" || what === "more" || what === "contact" ? "Your plan could not be reached. Try again in a minute." : PAY_DOWN, retry: true }, 503);
  }
}

/** Said before a team is paid for, to somebody with a personal plan. */
export const teamNote = (name) => (TEAM.endsPersonal ? "You have the " + name + " plan. It ends when you pay for a team, and what is left of it comes off your team's next bill. Your personal chats and files stay readable; to write there again you need a personal plan." : "You have the " + name + " plan. It goes on beside your team, and you pay for both.");
/** The kinds of seat as the card lists them, each with the personal plan it has the usage of. */
const kindsOf = (both) => TEAM.seats.map((x) => { const p = PLANS.find((y) => y.times === x.times); return { name: x.name, price: both((e) => money(priceFor(x.cents, e))), ...(p ? { use: "the usage of " + p.name } : {}) }; });
export const SESSION = /^cs_\w{1,250}$/;
const picked = (b) => !!planBy(b.plan) && EVERY.includes(b.every);
/** A Custom plan asked for: kept and emailed as a feedback report is, with area "Sales". */
async function contact(request, env, ctx, user, b) {
  const t = (v) => String(v || "").replace(/[\p{Cc}\p{Cf}]+/gu, " ").replace(/\s+/g, " ").trim();
  const name = t(b.name), company = t(b.company), people = t(b.people), email = t(b.email) || user.email, message = String(b.message || "").trim();
  // (Said, not cut: what was left off would never be seen.)
  for (const [what, v, most] of [["Your name", name, 100], ["The company", company, 120], ["How many people", people, 40], ["The email address", email, 200], ["What you need", message, 4000]]) if (v.length > most) return json({ error: what + " can be at most " + most.toLocaleString("en-US") + " characters. This is " + v.length.toLocaleString("en-US") + "." }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Give an email address we can answer." }, 400);
  if (!message) return json({ error: "Say in a few words what you need." }, 400);
  const r = await submitReport(env.CODER_BUCKET, user.id, { title: "Contact sales" + (company ? ": " + company : ""), area: "Sales", details: "Name: " + (name || "(not given)") + "\nAnswer to: " + email + "\nCompany: " + (company || "(not given)") + "\nPeople: " + (people || "(not given)") + "\n\n" + message }, { ua: request.headers.get("user-agent") || "" });
  if (!r.ok) return json({ error: r.error || "It could not be sent. Try again." }, r.status || 400);
  const p = mailReport(env, env.CODER_BUCKET, r.receipt).catch(() => {});
  if (ctx && ctx.waitUntil) ctx.waitUntil(p);
  return json({ ok: true, sent: true });
}

/** /plan-done: where a payment begun in the desktop app ends, in the computer's browser. Says nothing of the account. */
export function donePage() {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Go Farther</title>
<style>${FONT_FACE}:root{color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 ${FONT};background:light-dark(#fbfbfb,#1b1b1b);color:light-dark(#1e1e1e,#eeeeee);text-align:center}main{padding:24px}h1{font-size:26px;font-weight:600;margin:0 0 6px}p{margin:0;color:light-dark(#6a6a6a,#a3a3a3)}</style></head>
<body><main><h1>You can go back to the app</h1><p>Go Farther shows your plan as soon as the payment is in. You can close this page.</p></main></body></html>`, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; font-src 'self'; frame-ancestors 'none'", "x-content-type-options": "nosniff" } });
}
