// GLOOPY'S VAULT, FOR WHAT TYPES IT IN (2026-12-24: taken out of coder-routes.mjs, and asked by two): Gloopy's cloud computer's
// service, with its running job's pass (coder-routes.mjs gloopyVaultAsk), and the desktop app itself for a chat with Gloopy on the
// person's own computer (handleDesktopVault). There the values go from here to the app's main process and from it into the box on the
// page: never to the chat's page, the chat's runner, or the AI.
import { purchaseAnswer, cardAllowed, notePayWith, readOffers } from "./gloopy-purchases.mjs";
import { walletAsk, walletCard, walletList } from "./gloopy-wallets.mjs";
import { findOffers, findersOn } from "./gloopy-search.mjs";
import { signedIn, desktopOk, DESKTOP_HEADER } from "./coder-local.mjs";
import { withoutPlan } from "./plan-lock.mjs";
import { readLogins, saveLogin, restoreLogin, settleLogin, lastGood, editLogin, loginList, loginFor, loginSite, readCards, editCard, cardLabel, cardFor, cardsForTurn, readContacts, saveContact, editContact, CONTACTS_MAX, LOGINS_MAX, contactList } from "./gloopy-vault.mjs";

export const DESKTOP_VAULT_PATH = "/api/coder/desktop/gloopy-vault";
const answer = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** One question to the Vault → { status, body }. `perms`: what the owner lets Gloopy do. `asked`: the owner said yes to it on a card just now. */
export async function vaultAnswer(env, bucket, uid, body, { perms, asked = false, fetchFn = fetch }) {
  const json = (b, status = 200) => ({ status, body: b }), no = () => json({ error: "not allowed" }, 403);
  // A PASSWORD GLOOPY'S COMPUTER MADE FOR A NEW ACCOUNT (owner, 2026-11-12: "do all 5"; Grok Bot's "Vault generates the
  // password and saves the login, and the Bot never sees it"): kept before it is typed in, so it is never lost; not while
  // the owner's settings say never to sign up.
  if (body.save === true) {
    // (`change`: the password of an account they have, by the row for that. The one before is given to fill in the page's box for
    // it, and is kept beside the new one (saveLogin), so nothing is lost when the change doesn't go through. 2026-12-25.)
    if (body.change === true) {
      if (perms.security === "deny" || (perms.login !== "allow" && !asked)) return no();
      const s = loginSite(body.site), u = String(body.username || "").trim(), had = s && (await readLogins(env, bucket, uid)).find((x) => loginSite(x.site) === s && x.username === u);
      if (!had) return json({ error: "no login is saved for that site and username" }, 404);
      const item = await saveLogin(env, bucket, uid, { site: s, username: u, password: body.password, made: true, unsure: body.unsure === true });
      return item ? json({ ok: true, id: item.id, current: lastGood(had) }) : json({ error: "that login could not be kept" }, 400);
    }
    if (perms.signup === "deny") return no();
    const item = await saveLogin(env, bucket, uid, { site: body.site, username: body.username, password: body.password, made: true, room: true });
    return item ? json({ ok: true, id: item.id }) : (await readLogins(env, bucket, uid)).length >= LOGINS_MAX ? json({ error: "the owner's Vault is full (" + LOGINS_MAX + " logins): they remove one there first" }, 409) : json({ error: "that login could not be kept" }, 400);
  }
  // (The password from before a change that never went through is the login's again. It must be named: only who has it can.)
  if (typeof body.restore === "string") return perms.login !== "deny" && (await restoreLogin(env, bucket, uid, body.restore, body.password)) ? json({ ok: true }) : no();
  if (typeof body.changed === "string") return (await settleLogin(env, bucket, uid, body.changed)) ? json({ ok: true }) : no();
  // A LOGIN'S NICKNAME OR HINTS, CHANGED BY GLOOPY WHEN THE OWNER ASKS (owner, 2026-11-12: "yes do 1 and 2"; Grok Bot's
  // "A Bot can change ... an entry's nickname and hints, when you ask. Passwords, usernames, websites ... change only in
  // Settings → Vault"): only those two, of the one login of that site (and username) it names; never a password back.
  if (body.edit && typeof body.edit === "object") {
    const e = body.edit;
    const list = await readLogins(env, bucket, uid), s0 = loginSite(e.site);
    const mine = s0 ? list.filter((x) => loginSite(x.site) === s0) : [];
    const want = typeof e.username === "string" ? e.username.trim() : "";
    const it = want ? mine.find((x) => x.username === want) : mine.length === 1 ? mine[0] : null;
    if (!it) return json({ error: !mine.length ? "the owner has no saved login for " + (s0 || "that site") : want ? "no saved login for " + s0 + " has that username" : "the owner saved " + mine.length + " logins for " + s0 + ": give the username of the one to change" }, 404);
    if (e.nickname === undefined && e.hint === undefined) return json({ error: "give a new nickname or hint" }, 400);
    const r = await editLogin(env, bucket, uid, it.id, { ...(e.nickname !== undefined ? { nickname: String(e.nickname) } : {}), ...(e.hint !== undefined ? { hint: String(e.hint) } : {}) });
    return r.error ? json({ error: r.error }, 400) : json({ ok: true, login: loginList([r.item])[0] });
  }
  // AN ORDER OR A BOOKING (2026-12-25; gloopy-purchases.mjs): written down, checked and looked after here; no answer holds a card.
  if (body.purchase && typeof body.purchase === "object") {
    const p = body.purchase;
    if (p.op === "find") return json(await findOffers(env, bucket, uid, p.search, { fetchFn }));
    if (p.op === "found") { const all = await readOffers(bucket, uid), ids = Array.isArray(p.ids) ? p.ids.slice(0, 20) : []; return json({ ok: true, options: all.filter((o) => ids.includes(o.id) && o.full).map((o) => ({ ...o.full, id: o.id })) }); }
    if (p.op === "wallet") return perms.buy === "deny" ? no() : json(await walletAsk(env, bucket, uid, String(p.wallet || ""), String(p.id || ""), { fetchFn }));
    return json(await purchaseAnswer(env, bucket, uid, p, { perms, fetchFn, zone: typeof p.zone === "string" ? p.zone : "" }));
  }
  // A SAVED CARD FOR THE CHECKOUT GLOOPY IS AT (owner, 2026-11-13: "yes if dots and bot have it do it pls"; Grok Bot's "A
  // card saved in Vault fills in at checkout without asking you each time", "Default payment method, which Grok Bot pays
  // with first"): the one Gloopy named, else the default card, else the only one; to this job's machine's service only
  // (never the AI), and never while the owner's settings say never to buy or pay.
  if (body.card && typeof body.card === "object") {
    if (perms.buy === "deny") return no();
    // (Only for an order written down here, ready, at this shop and within the owner's limits: whatever else asks for it gets nothing.)
    const order = String(body.card.order || ""), site = String(body.card.site || "");
    if (body.card.account) { const c = await walletCard(env, bucket, uid, String(body.card.account), order, site, { fetchFn }); if (c.error) return json({ error: c.error }, 409); await notePayWith(bucket, uid, order, c.label); return json(c); }
    const may = await cardAllowed(bucket, uid, order, site, { fetchFn });
    if (may.error) return json({ error: may.error }, 409);
    const it = cardFor(await readCards(env, bucket, uid), typeof body.card.id === "string" ? body.card.id : "");
    if (!it) return json({ error: "no saved card fits" }, 404);
    await notePayWith(bucket, uid, order, cardLabel(it));
    return json({ ok: true, id: it.id, label: cardLabel(it), number: it.number, month: it.month, year: it.year, cvc: it.cvc || "", name: it.name || "", postal: it.postal || "" });
  }
  // CONTACT INFO GLOOPY KEEPS OR CHANGES (owner, 2026-11-13; Grok Bot: "when you give a Bot a name, address, phone number,
  // or email, it saves it as contact info once the task is done and tells you what it saved"; "A Bot can change contact
  // info, and an entry's nickname and hints, when you ask"). A card's nickname or hints too; never its number or code.
  if (body.contact && typeof body.contact === "object") {
    const c = body.contact;
    if (typeof c.id === "string" && c.id) {
      const r = await editContact(env, bucket, uid, c.id, c.change && typeof c.change === "object" ? c.change : {});
      return r.error ? json({ error: r.error }, 400) : json({ ok: true, contact: r.item });
    }
    if ((await readContacts(env, bucket, uid)).length >= CONTACTS_MAX) return json({ error: "the owner's Vault holds " + CONTACTS_MAX + " contact entries: they remove one there first" }, 400);
    const r = await saveContact(env, bucket, uid, c.add && typeof c.add === "object" ? c.add : {});
    return r.error ? json({ error: r.error }, 400) : json({ ok: true, contact: r.item });
  }
  if (body.cardEdit && typeof body.cardEdit === "object" && typeof body.cardEdit.id === "string") {
    const e = body.cardEdit;
    if (e.nickname === undefined && e.hint === undefined) return json({ error: "give a new nickname or hint" }, 400);
    const r = await editCard(env, bucket, uid, e.id, { ...(e.nickname !== undefined ? { nickname: String(e.nickname) } : {}), ...(e.hint !== undefined ? { hint: String(e.hint) } : {}) });
    return r.error ? json({ error: r.error }, 400) : json({ ok: true, card: cardsForTurn([r.item])[0] });
  }
  // (Theirs to say first when their setting is Ask: the desktop app says that the owner did, on the chat's card.)
  if (perms.login === "deny" || (perms.login !== "allow" && !asked)) return no();
  const pick = typeof body.id === "string" && body.id ? { id: body.id } : typeof body.username === "string" && body.username ? { username: body.username } : {};
  const it = loginFor(await readLogins(env, bucket, uid), body.site, pick);
  return it ? json({ ok: true, username: it.username, password: it.password, ...(it.before ? { id: it.id, before: it.before, ...(it.unsure ? { unsure: true } : {}) } : {}) }) : json({ error: "no login is saved for that site" }, 404);
}

/** Whether Mate on people's own computers is on: yes, unless GLOOPY_LOCAL says "off". */
export const hereOn = (env) => !!env && String(env.GLOOPY_LOCAL || "").trim().toLowerCase() !== "off";

/**
 * THE DESKTOP APP'S OWN QUESTION (its main process: no Origin, the person's sign-in and the app's credential, as for its GitHub
 * token). { site, id?, asked? } a saved login; { card: { id } }; { save, site, username, password } a new account's; and the changes
 * to a nickname, hints or contact info that Gloopy's vault tool makes.
 */
export async function handleDesktopVault(request, env, deps) {
  // (GLOOPY_LOCAL, the server's own switch: on with nothing set, "off" turns it off, and then there is no such address. 2026-12-25.)
  if (!hereOn(env)) return answer({ error: "not found" }, 404);
  if (request.method !== "POST") return answer({ error: "method" }, 405);
  const bucket = env && env.CODER_BUCKET;
  if (!bucket) return answer({ error: "storage is not available" }, 503);
  if (request.headers.get("origin") !== null) return answer({ error: "only the desktop app can do this" }, 403);
  const who = await signedIn(request, env, deps);
  if (who.res) return who.res;
  const uid = who.user.id;
  if (!(await desktopOk(env, bucket, uid, request.headers.get(DESKTOP_HEADER)))) return answer({ error: "only the desktop app can do this" }, 403);
  let body = null;
  try { const t = await request.text(); body = t.length > 20_000 ? null : JSON.parse(t); } catch { body = null; }
  if (!body || typeof body !== "object" || Array.isArray(body)) return answer({ error: "that could not be read" }, 400);
  const no = await withoutPlan(env, uid, who.user.email); if (no) return no; // (nothing is filled in for an account without a plan: plan-lock.mjs)
  const r = await vaultAnswer(env, bucket, uid, body, { perms: await deps.readPermissions(bucket, uid), asked: body.asked === true, ...(deps.fetchFn ? { fetchFn: deps.fetchFn } : {}) });
  return answer(r.body, r.status);
}

/** What a turn with Gloopy on the person's computer is given of their Gloopy settings (`own`: their permissions, rules and choices for
 *  sites): names and labels, never a password or a card's number. */
export async function gloopyLocalSetup(env, bucket, uid, own) {
  const [logins, cards, contacts] = await Promise.all([readLogins(env, bucket, uid), readCards(env, bucket, uid), readContacts(env, bucket, uid)]);
  const bare = (list) => list.map(({ at: _at, ...x }) => x);
  return { ...own, savedLogins: bare(loginList(logins)), savedCards: cardsForTurn(cards), accounts: (await walletList(env, bucket, uid)).filter((x) => x.connected), finders: findersOn(env), contacts: own.permissions && own.permissions.share === "deny" ? [] : bare(contactList(contacts)) };
}
