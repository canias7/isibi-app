// CONNECTORS WITH AN APP OF GO FARTHER'S OWN AT THE SERVICE (2026-12-31, src/own-connectors.mjs, src/own-servers.mjs): nowhere while a key is missing, the
// sign-in with Microsoft for a work and a personal account, a company that has to approve first, renewing, several accounts, and two people never mixed up.
// Six of them under the name Microsoft 365 since 2027-01-01, each by itself (OW14 on).
// A made-up Microsoft (fixtures/graph-rig.mjs) behind the real routes: no network, no real account, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { M, UID, SITE, store, envOf, browser, list, stateOf } from "./fixtures/signin-rig.mjs";
import { microsoft, account, tenantOf, KEYS, addr } from "./fixtures/graph-rig.mjs";
import { OWN, catalogFor, ownOf, approveLink, approvalIn, approvalWords } from "../src/own-connectors.mjs";
import { ownServer } from "../src/own-servers.mjs";
import { MICROSOFT } from "../src/ms365.mjs";
import { CATALOG } from "../src/coder-catalog.mjs";
import { suggestConnectors } from "../src/coder-mcp.mjs";
import { unseal } from "../src/coder-github.mjs";
import { fitConnectors } from "../src/coder-connector-fit.mjs";
import { named } from "../src/signin-ended.mjs";
import { world } from "./team-fakes.mjs";
import { plainLook } from "../container/gloopy-check.mjs";

const UID2 = "22222222-2222-4222-9222-222222222222", q = (side) => (side === "mates" ? "?for=mates" : ""), SUITE = "Microsoft 365", SIX = ["Outlook", "Outlook Calendar", "Excel", "OneDrive", "OneNote", "Microsoft To Do"], urlOf = (n) => OWN.find((k) => k.name === n).url, NAME = "Outlook", MICROSOFT_URL = urlOf(NAME), HERE = /gofarther\.dev\/connectors\/(?:outlook|excel|one|microsoft)/, ME = () => account("ana@contoso.test", { name: "Ana" });
const rig = (w, { keys = KEYS, uid = UID, b = store() } = {}) => { const env = { ...envOf(b), ...keys }; return { b, w, env, uid, go: browser(b, w, { uid, env }) }; };
// (A new one, or the one there is, signed in to again.)
const begin = async (x, side = "coder", h = {}, name = NAME) => { const was = (await M.readConnectors(x.b, x.uid, side)).find((c) => c.name === name); return (await x.go("POST", "/connectors" + (was ? "/" + was.id : "") + q(side), was ? {} : { name, url: urlOf(name) }, h)).data; };
const signIn = async (x, side = "coder", name = NAME) => { const r = await x.go.back((await begin(x, side, {}, name)).signIn); assert.match(r.to, /connector=connected/); return (await list(x.b, side)).find((c) => c.name === name); };
const call = (x, id, tool, args = {}, { uid = UID, ...o } = {}) => M.callTool(x.env, x.b, uid, id, tool, args, { fetchFn: x.w.fetchFn, ...o });

M.SOON_WAITS.fill(1); // (no real waiting between the tries of a sign-in)

test("OW1 while either key is missing none of the six is anywhere: Discover, suggestions, what fits a task, a team's list, by its address, and the approval link; with both all six are there, together, last in their group", async () => {
  for (const keys of [{}, { MICROSOFT_CLIENT_ID: "a" }, { MICROSOFT_CLIENT_SECRET: "b" }, { MICROSOFT_CLIENT_ID: " ", MICROSOFT_CLIENT_SECRET: "b" }]) {
    const x = rig(microsoft(ME()), { keys }); assert.equal(catalogFor(x.env), CATALOG, "the very same list");
    for (const s of ["coder", "mates"]) {
      const d = (await x.go("GET", "/connectors" + q(s))).data; assert.equal(d.catalog.length, CATALOG.length); assert.doesNotMatch(JSON.stringify(d), /Microsoft 365/); assert.doesNotMatch(JSON.stringify(d), HERE);
      for (const words of ["outlook", "microsoft 365", "onedrive", "excel"]) assert.doesNotMatch(JSON.stringify(suggestConnectors(words, [], catalogFor(x.env)).catalog), HERE);
      for (const name of SIX) { const add = await x.go("POST", "/connectors" + q(s), { name, url: urlOf(name) }); assert.equal(add.status, 400); assert.match(add.data.error, /could not be reached|Nothing answered at that address/); } assert.deepEqual(await list(x.b, s), []);
    }
    assert.equal((await x.go("GET", "/connectors/approve/microsoft-365")).to, null); assert.equal(approveLink(x.env, "microsoft-365", "x"), ""); assert.equal(x.w.log.length, 0);
    assert.doesNotMatch(JSON.stringify(fitConnectors({ request: "look in my outlook for the invoice and put it in onedrive", catalog: catalogFor(x.env) })), HERE);
  }
  const x = rig(microsoft(ME())), all = catalogFor(x.env), i = all.findIndex((k) => k.suite === SUITE); assert.equal(all.length, CATALOG.length + 6); assert.deepEqual(all.slice(i, i + 6).map((k) => k.name), SIX); assert.deepEqual(OWN.map((k) => k.name), SIX); assert.equal(all[i - 1].group, "Docs"); assert.notEqual(all[i + 6].group, "Docs"); assert.equal(new Set(SIX.map(urlOf)).size, 6);
  for (const k of all.slice(i, i + 6)) { assert.equal(k.group, "Docs"); assert.equal(k.suite, SUITE); assert.deepEqual(Object.keys(k).sort(), ["about", "company", "find", "group", "logo", "name", "suite", "url"], "nothing of how it signs in is given to the page"); assert.match(readFileSync(new URL("../public/logos/" + k.logo, import.meta.url), "utf8"), /^(?:<\?xml[^>]*>\s*)?<svg/); assert.ok(k.about.length <= 42, "one line: " + k.about); }
  const d = (await x.go("GET", "/connectors")).data; for (const n of SIX) assert.ok(d.catalog.some((k) => k.url === urlOf(n))); assert.doesNotMatch(JSON.stringify(d), /made-up-secret|00000000-aaaa/); assert.match(readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8"), /suggest: suggestConnectors\(q, list, catalogFor\(env\)\)/);
});

test("OW1b the right ones for a word and for a task: an app by its name, all six by their company's; Outlook isn't its calendar", () => {
  const all = catalogFor(KEYS), by = (words) => suggestConnectors(words, [], all).catalog.map((k) => k.name); for (const w of ["microsoft 365", "office 365", "microsoft", "office"]) assert.deepEqual(by(w).sort(), [...SIX].sort(), w);
  for (const [w, l] of [["excel", ["Excel"]], ["outlook", ["Outlook", "Outlook Calendar"]], ["outlook calendar", ["Outlook Calendar"]], ["onenote", ["OneNote"]], ["microsoft to do", ["Microsoft To Do"]], ["spreadsheet", ["Excel"]], ["linear issues", ["Linear"]]]) assert.deepEqual(by(w), l, w); assert.ok(by("word document").includes("OneDrive")); assert.ok(suggestConnectors("design", [], all).catalog.length <= 5);
  const fits = (request, catalog = all) => fitConnectors({ request, catalog }).map((k) => k.name); for (const [t, n] of [["look in my outlook for the invoice", "Outlook"], ["what is in my onedrive folder Taxes", "OneDrive"], ["add milk to my microsoft to do", "Microsoft To Do"], ["what is on my outlook calendar today", "Outlook Calendar"], ["find the plan in my onenote", "OneNote"], ["put these numbers in Excel", "Excel"]]) assert.deepEqual(fits(t), [n], t);
  assert.deepEqual(fits("connect microsoft 365"), ["Outlook", "Excel", "OneDrive"]); assert.deepEqual(fits("the excel file in this folder is broken"), [], "a file of the computer is no connector's"); for (const t of ["check my inbox", "what is on my calendar"]) assert.deepEqual(fits(t), fits(t, CATALOG), t);
  const at = (n) => ({ name: n, url: urlOf(n) }); assert.equal(named(at("Outlook"), "Check my Outlook every day"), true); assert.equal(named(at("Outlook"), "See my Outlook Calendar for tomorrow"), false); assert.equal(named(at("Outlook"), "See Outlook and my outlook calendar"), true); assert.equal(named(at("Outlook Calendar"), "See my outlook calendar"), true); assert.equal(named(at("OneNote"), "Send me one note a day"), false); assert.equal(named(at("OneDrive"), "Open the Microsoft Word file"), true);
});

test("OW2 a team's admin sees it in the list of what the team may use only with both keys", async (t) => {
  for (const keys of [{}, KEYS]) { const w = world({ mail: true, more: { APP_ORIGIN: SITE, CODER_PUBLIC_URL: SITE, ...keys } }); t.after(() => w.end()); const ana = w.as("ana"), tm = await w.team(ana), d = (await ana.get("/team/" + tm.id + "/shared")).d, said = JSON.stringify(d); assert.match(said, /Notion/, said.slice(0, 300)); assert.equal(/Microsoft 365/.test(said), keys === KEYS); assert.deepEqual(d.apps.filter((a) => a.suite).map((a) => [a.name, a.suite, a.on]), keys === KEYS ? SIX.map((n) => [n, SUITE, true]) : []); }
});

/** What each asks Microsoft for, beside offline_access and User.Read. */
const ASKS = { Outlook: "Contacts.ReadWrite Files.Read Mail.ReadWrite Mail.Send MailboxSettings.ReadWrite", "Outlook Calendar": "Calendars.ReadWrite Calendars.ReadWrite.Shared", Excel: "Files.ReadWrite Files.ReadWrite.All", OneDrive: "Files.ReadWrite.All", OneNote: "Notes.ReadWrite", "Microsoft To Do": "Tasks.ReadWrite" };
test("OW3 each one's sign-in asks Microsoft for what its own tools need and no more, for every kind of account, with a proof; our secret is in no address and in nothing that is kept", async () => {
  const me = ME(), x = rig(microsoft(me)), d = await begin(x), u = new URL(d.signIn), s = u.searchParams;
  assert.equal(u.origin + u.pathname, "https://login.microsoftonline.com/common/oauth2/v2.0/authorize"); assert.equal(s.get("response_type"), "code"); assert.equal(s.get("code_challenge_method"), "S256"); assert.ok(s.get("code_challenge")); assert.equal(s.get("prompt"), "select_account");
  assert.equal(s.get("client_id"), KEYS.MICROSOFT_CLIENT_ID); assert.equal(s.get("redirect_uri"), M.redirectUri(x.env)); assert.equal(s.get("resource"), null, "Microsoft's v2 takes no resource");
  for (const n of SIX) { const t = new URL((await begin(rig(microsoft(ME())), "coder", {}, n)).signIn).searchParams; assert.deepEqual(t.get("scope").split(" ").sort(), [...ASKS[n].split(" "), "User.Read", "offline_access"].sort(), n); assert.equal(t.get("client_id"), s.get("client_id"), "one app for all"); assert.equal(t.get("redirect_uri"), s.get("redirect_uri"), "and one return address"); }
  assert.match((await x.go.back(d.signIn)).to, /connector=connected/); const f = x.w.asked[0]; assert.equal(f.resource, undefined); assert.equal(f.client_secret, KEYS.MICROSOFT_CLIENT_SECRET); assert.ok(f.code_verifier);
  for (const [k, o] of x.b.m) { assert.doesNotMatch(o.v, /made-up-secret/, k); assert.doesNotMatch(o.v, /EwBopaque|eyJ0\.work|M\.R3_/, "sealed: " + k); }
  const box = (await x.b.get("connectors/" + UID + ".json") || { text: async () => "[]" }), sealed = JSON.parse(await box.text()); const c = [].concat(sealed.items || sealed)[0]; assert.ok(c.box, "there is a sealed sign-in"); const inside = await unseal(x.env, c.box); assert.equal(inside.oauth.client.own, NAME); assert.equal(inside.oauth.client.secret, undefined, "not even inside the seal"); assert.equal(inside.oauth.client.id, KEYS.MICROSOFT_CLIENT_ID);
  assert.ok(!x.w.log.some((l) => /gofarther\.dev/.test(l)), "its own address is never asked");
});

test("OW4 connected: a work and a personal account, in Coder and for Mates; each says whose it is, its tools are there, and each tool is marked as it is", async () => {
  for (const kind of ["work", "personal"]) for (const side of ["coder", "mates"]) {
    const me = account(kind === "work" ? "ana@contoso.test" : "ana@outlook.test", { kind }), x = rig(microsoft(me)), c = await signIn(x, side); assert.equal(c.as, me.upn); assert.equal(c.status, "ok"); assert.deepEqual(c.tools.map((t) => t.name).sort(), MICROSOFT.outlook.tools.map((t) => t.name).sort());
    const t = (n) => c.tools.find((y) => y.name === n); assert.equal(t("search_mail").readOnly, true); assert.equal(t("send_mail").readOnly, false);
    const out = (await x.go("GET", "/connectors" + q(side))).data.connectors.find((y) => y.name === NAME); assert.equal(out.logo, "outlook.svg"); assert.equal(out.as, me.upn);
    me.mails.push({ id: "m1", folder: "inbox", subject: "Hello", from: addr("bo@contoso.test"), toRecipients: [], receivedDateTime: "2026-12-28T10:05:00Z", isRead: false, body: { contentType: "Text", content: "hi" } });
    const r = await call(x, c.id, "search_mail", {}, { side }); assert.match(r.text, /“Hello”/);
  }
});

test("OW5 each company names itself by its own id, and that is taken; another server's name is not", async () => {
  const me = ME(), x = rig(microsoft(me)), back = async (iss) => { const h = (await begin(x)).signIn; return (await x.go("GET", "/connectors/callback?code=c" + stateOf(h) + "&state=" + stateOf(h) + "&iss=" + encodeURIComponent(iss))).to; };
  for (const bad of ["https://evil.test/v2.0", "https://login.microsoftonline.com/evil/v2.0", "https://login.microsoftonline.com/common/v2.0", tenantOf(me) + "/x", "https://login.microsoftonline.com.evil.test/11111111-2222-4333-8444-555555555555/v2.0"]) assert.match(await back(bad), /connector=failed/, bad); assert.equal(x.w.asked.length, 0, "no code was given to anybody");
  assert.match(await back(tenantOf(me)), /connector=connected/); const y = rig(microsoft(account("bo@outlook.test", { kind: "personal" }))); const h = (await begin(y)).signIn; assert.match((await y.go("GET", "/connectors/callback?code=c&state=" + stateOf(h) + "&iss=" + encodeURIComponent(tenantOf({ kind: "personal" })))).to, /connector=connected/);
});

test("OW6 a sign-in is renewed by itself and the new one is kept; one Microsoft ended asks for a new sign-in", async () => {
  const me = ME(), x = rig(microsoft(me)), c = await signIn(x); x.w.end(); const r = await call(x, c.id, "list_mail_folders"); assert.match(r.text, /Inbox/); const one = x.w.asked[1]; assert.equal(one.grant_type, "refresh_token"); assert.equal(one.refresh_token, "M.R3_1"); assert.equal(one.resource, undefined); assert.equal(one.scope, undefined, "what was given at the sign-in, and nothing that came to our list later: that would end it"); assert.equal(one.client_secret, "made-up-secret");
  x.w.end(); assert.match((await call(x, c.id, "list_mail_folders")).text, /Inbox/); assert.equal(x.w.asked[2].refresh_token, "M.R3_2", "the newest one"); x.w.end(); x.w.tokenError = { error: "invalid_grant", error_description: "AADSTS700082: The refresh token has expired due to inactivity." }; x.w.fresh.clear(); const no = await call(x, c.id, "list_mail_folders"); assert.ok(no.isError); assert.match(no.text, /[Ss]ign/); assert.equal((await list(x.b))[0].status, "auth");
  // Signed in again it goes on, as the same account.
  x.w.tokenError = null;
  const href = (await x.go("POST", "/connectors/" + c.id, {})).data.signIn; assert.match((await x.go.back(href)).to, /connected/); assert.match((await call(x, c.id, "list_mail_folders")).text, /Inbox/);
});

test("OW7 trouble with our own app signs nobody out: a secret that ran out, settings that are gone; it is said as passing, and works again afterwards", async () => {
  const me = ME(), x = rig(microsoft(me)), c = await signIn(x), status = async () => (await list(x.b))[0].status;
  for (const error of [{ error: "invalid_client", error_description: "AADSTS7000222: The provided client secret keys are expired.", status: 401 }, { error: "unauthorized_client", error_description: "AADSTS700016: not found" }, { error: "temporarily_unavailable", status: 503 }]) {
    x.w.end(); x.w.tokenError = error; const r = await call(x, c.id, "list_mail_folders"); assert.ok(r.isError); assert.doesNotMatch(r.text, /AADSTS|secret|client/, r.text); assert.equal(await status(), "ok", error.error); x.w.tokenError = null; assert.match((await call(x, c.id, "list_mail_folders")).text, /Inbox/);
  }
  const id = x.env.MICROSOFT_CLIENT_ID; x.env.MICROSOFT_CLIENT_ID = ""; x.w.end(); assert.ok((await call(x, c.id, "list_mail_folders")).isError); assert.equal(await status(), "ok"); x.env.MICROSOFT_CLIENT_ID = id; x.env.MICROSOFT_CLIENT_SECRET = x.w.keys.MICROSOFT_CLIENT_SECRET; assert.match((await call(x, c.id, "list_mail_folders")).text, /Inbox/);
  // A new secret works for the sign-ins there are, as it is never kept with them.
  x.w.keys = { ...KEYS, MICROSOFT_CLIENT_SECRET: "another-one" }; x.env.MICROSOFT_CLIENT_SECRET = "another-one"; x.w.end(); assert.match((await call(x, c.id, "list_mail_folders")).text, /Inbox/);
});

test("OW8 a company that has to approve Go Farther first: one plain sentence and the link for its administrator, on the website, in the apps and after the code; any other no is said as before", async () => {
  const no = (x, h, desc, error = "access_denied") => x.go("GET", "/connectors/callback?error=" + error + "&error_description=" + encodeURIComponent(desc) + "&state=" + stateOf(h)), LINK = SITE + "/api/coder/connectors/approve/microsoft-365";
  for (const side of ["coder", "mates"]) for (const n of ["65001", "90093", "90094", "90095"]) { const x = rig(microsoft(ME())), h = (await begin(x, side)).signIn; assert.equal((await no(x, h, "AADSTS" + n + ": made up")).to, "/?connector=approve-microsoft-365" + (side === "mates" ? "&for=mates" : "")); }
  let x = rig(microsoft(ME())); assert.equal((await no(x, (await begin(x)).signIn, "AADSTS65004: The user declined")).to, "/?connector=maybe-microsoft-365"); assert.equal((await no(x, (await begin(x)).signIn, "AADSTS50126: bad password")).to, "/?connector=failed&why=AADSTS50126"); assert.equal((await no(x, (await begin(x)).signIn, "")).to, "/?connector=failed");
  // Somebody else's browser learns nothing.
  let h = (await begin(x)).signIn; x.go.jar.clear(); assert.equal((await no(x, h, "AADSTS65001: x")).to, "/?connector=failed&why=AADSTS65001");
  // In the app, the browser it opened says it.
  h = (await begin(x, "coder", { "x-gf-app": "1" })).signIn; let r = await no(x, h, "AADSTS65001: x"); assert.match(r.page, /Your company has to approve Go Farther first\. One approval covers [^.]+\. Send this link to its administrator: /); assert.ok(r.page.includes(LINK)); assert.doesNotMatch(r.page, /AADSTS/);
  // Said only when the code is handed in.
  x.w.tokenError = { error: "invalid_grant", error_description: "AADSTS65001: The user or administrator has not consented to use the application." }; h = (await begin(x, "mates")).signIn; assert.match((await x.go.back(h)).to, /^\/\?connector=approve-microsoft-365.*for=mates/);
  h = (await begin(x, "coder", { "x-gf-app": "1" })).signIn; r = await x.go("POST", "/connectors/finish", { code: "k", state: stateOf(h) }); assert.equal(r.status, 400); assert.equal(r.data.why, "approve-microsoft-365");
  // Only ours says it, and only in its own words.
  assert.equal(approvalIn("Notion", "AADSTS65001"), ""); assert.equal(approvalIn(NAME, "AADSTS650011"), ""); assert.equal(approvalWords("approve-<b>", SITE), ""); assert.equal(approvalWords("approve-microsoft-365", SITE + "/"), "Your company has to approve Go Farther first. One approval covers Outlook, Outlook Calendar, Excel, OneDrive, OneNote and Microsoft To Do. Send this link to its administrator: " + LINK);
  for (const n of SIX) { const y = rig(microsoft(ME())), g = (await begin(y, "coder", {}, n)).signIn; assert.equal((await no(y, g, "AADSTS65001: x")).to, "/?connector=approve-microsoft-365", n + ": one link for all"); }
});

test("OW8b a sign-in that did not finish says why in a short code, of the service's or ours, and never the service's own sentence; the page shows it", async () => {
  const from = (answer, more = {}) => { const w = microsoft(ME()), real = w.fetchFn; return { ...w, fetchFn: async (u, o) => (/\/oauth2\/v2\.0\/token/.test(String(u)) ? answer() : real(u, o)), ...more }; }, J = (o, status = 400) => () => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
  const why = async (answer) => { const x = rig(from(answer)), r = await x.go.back((await begin(x)).signIn); assert.equal((await list(x.b))[0].status, "auth"); return r.to; };
  for (const [answer, code] of [
    [J({ error: "invalid_grant", error_description: "AADSTS70000: The provided value for the input parameter is not valid. Trace ID: 1" }), "AADSTS70000"],
    [J({ error: "invalid_client", error_description: "AADSTS7000215: Invalid client secret provided for ana@contoso.test" }, 401), "AADSTS7000215"],
    [J({ error: "invalid grant <b>", error_description: "no number, and a secret sentence" }), "invalid_grant_b"],
    [() => new Response("<h1>busy</h1>", { status: 503 }), "http503"], [() => { throw new TypeError("network"); }, "unreached"],
  ]) { const to = await why(answer); assert.equal(to, "/?connector=failed&why=" + code); assert.doesNotMatch(to, /contoso|sentence|Trace/); }
  const x = rig(microsoft(ME())), h = (await begin(x)).signIn; assert.equal((await x.go("GET", "/connectors/callback?code=c&iss=https%3A%2F%2Fevil.test%2Fv2.0&state=" + stateOf(h))).to, "/?connector=failed&why=issuer");
  const page = readFileSync(new URL("../public/mate-connectors.js", import.meta.url), "utf8"), m = /const unfinished = (\(code\) => .+);\n/.exec(page), said = new Function("FAILED", "return " + m[1])("The sign-in did not finish. Try again.");
  assert.deepEqual(["AADSTS70000", "", null, "<b>x</b>", "a b"].map(said), ["The sign-in did not finish. Try again. Code: AADSTS70000", ...Array(4).fill("The sign-in did not finish. Try again.")]);
});

test("OW9 the link for an administrator opens Microsoft's own page for it, signed in to us or not; coming back it says what was done", async () => {
  const x = rig(microsoft(ME())), r = await x.go("GET", "/connectors/approve/microsoft-365"), u = new URL(r.to); assert.equal(u.origin + u.pathname, "https://login.microsoftonline.com/organizations/v2.0/adminconsent"); assert.equal(u.searchParams.get("client_id"), KEYS.MICROSOFT_CLIENT_ID); assert.equal(u.searchParams.get("redirect_uri"), M.redirectUri(x.env)); assert.equal(u.searchParams.get("scope"), "https://graph.microsoft.com/.default");
  assert.match((await x.go("GET", "/connectors/callback?admin_consent=True&tenant=11111111-2222-4333-8444-555555555555&scope=x")).page, /<h1>Approved<\/h1>/); assert.match((await x.go("GET", "/connectors/callback?admin_consent=True&tenant=1&error=access_denied&error_description=%3Cb%3Ex")).page, /<h1>Not approved<\/h1>/);
  for (const n of ["nothing", "..%2f", "notion"]) assert.equal((await x.go("GET", "/connectors/approve/" + n)).to, null);
});

test("OW10 two people, and two accounts of one: each call goes with the sign-in it was meant for, and nobody reaches another's", async () => {
  const hi = (me, s) => { me.mails.push({ id: "m-" + s, folder: "inbox", subject: s, from: addr("x@contoso.test"), toRecipients: [], receivedDateTime: "2026-12-28T10:05:00Z", isRead: true, body: { contentType: "Text", content: s } }); return me; };
  const ana = hi(ME(), "For Ana"), bo = hi(account("bo@outlook.test", { kind: "personal" }), "For Bo"), ana2 = hi(account("ana@home.test", { kind: "personal" }), "Ana at home"), w = microsoft(ana, bo, ana2), x = rig(w), y = rig(w, { uid: UID2, b: x.b });
  const a = await signIn(x); w.who = bo; assert.match((await y.go.back((await begin(y)).signIn)).to, /connected/); const b = (await M.readConnectors(x.b, UID2, "coder"))[0];
  const both = await Promise.all([call(x, a.id, "search_mail"), call(y, b.id, "search_mail", {}, { uid: UID2 }), call(x, a.id, "search_mail"), call(y, b.id, "search_mail", {}, { uid: UID2 })]); assert.deepEqual(both.map((r) => /“(For \w+)”/.exec(r.text)[1]), ["For Ana", "For Bo", "For Ana", "For Bo"]);
  for (const r of [await call(x, b.id, "search_mail").catch((e) => ({ text: e.message })), await call(y, a.id, "search_mail", {}, { uid: UID2 }).catch((e) => ({ text: e.message }))]) assert.doesNotMatch(r.text, /For (Ana|Bo)/);
  // The same one twice is refused; another is a second account, and each call says which.
  w.who = ana; let h = (await x.go("POST", "/connectors/" + a.id + "/accounts", {})).data.signIn; assert.match((await x.go.back(h)).to, /connector=same/); w.who = ana2; h = (await x.go("POST", "/connectors/" + a.id + "/accounts", {})).data.signIn; assert.match((await x.go.back(h)).to, /connected/);
  const c = (await x.go("GET", "/connectors")).data.connectors.find((k) => k.name === NAME), accounts = c.accounts.map((k) => k.id); assert.deepEqual(c.accounts.map((k) => k.name), ["ana@contoso.test", "ana@home.test"]); for (const [n, s] of [[accounts[0], "For Ana"], [accounts[1], "Ana at home"]]) assert.match((await call(x, a.id, "search_mail", { account: n })).text, new RegExp("“" + s + "”"));
  assert.doesNotMatch((await call(x, a.id, "search_mail", {}).catch((e) => ({ text: e.message }))).text, /For Ana|Ana at home/, "with two and none said nothing is read");
});

test("OW11 the server inside answers only a request with a sign-in, and no route from outside leads to it", async () => {
  const w = microsoft(ME()), s = ownServer(MICROSOFT_URL), post = (body, h = {}) => s({ method: "POST", headers: h, body: JSON.stringify(body) }, { fetchFn: w.fetchFn }), t = w.give(w.people[0]).access, req = (method, params) => ({ jsonrpc: "2.0", id: 1, method, params });
  assert.equal((await post(req("tools/list"))).status, 401); assert.equal((await post(req("tools/list"), { authorization: "Bearer wrong" })).status, 401); assert.equal((await post(req("tools/call", { name: "list_mail_folders", arguments: {} }), { authorization: "Bearer wrong" })).status, 401); assert.equal((await s({ method: "GET" }, {})).status, 405);
  assert.equal((await post(req("tools/list"), { authorization: "Bearer " + t })).status, 200); assert.equal((await (await post(req("nothing"), { authorization: "Bearer " + t })).json()).error.code, -32601); assert.equal((await post({ jsonrpc: "2.0", method: "notifications/initialized" })).status, 202); assert.equal(ownServer("https://mcp.notion.com/mcp"), null); assert.equal(ownServer(""), null);
  const x = rig(w); for (const p of ["/connectors/outlook", "/../../connectors/outlook"]) { const r = await x.go("POST", p, req("tools/list")); assert.ok(r.status >= 400, p + " " + r.status); }
  assert.equal(ownOf(MICROSOFT_URL + "/"), OWN[0]); assert.equal(ownOf("http://gofarther.dev/connectors/outlook"), null); assert.equal(ownOf("https://gofarther.dev/connectors/outlook?x=1"), null); assert.equal(ownOf("https://gofarther.dev/connectors/microsoft-365"), null, "the one of before is nowhere");
});

test("OW12 disconnected: what was kept is gone, and Microsoft, which has no way to give a sign-in back, is asked nothing", async () => {
  const x = rig(microsoft(ME())), c = await signIn(x), n = x.w.log.length; assert.equal((await x.go("DELETE", "/connectors/" + c.id)).status, 200); await Promise.all(x.go.later); assert.deepEqual(await list(x.b), []); assert.equal(x.w.log.length, n); assert.ok(![...x.b.m].some(([k, o]) => !k.includes("/pending/") && /"box"/.test(o.v)));
});

test("OW13 Mates' permissions, for each of the six: every tool starts on Ask, one on Never is not offered, Always allow is kept to that tool; sending, answering, sharing and deleting are seen as those acts by their names, reading is none, and a card says which app it is", async () => {
  const x = rig(microsoft(ME())), cs = {}; for (const n of SIX) cs[n] = await signIn(x, "mates", n); const given = async (side) => M.toolsFor(await M.readConnectors(x.b, UID, side), [], [], { side, uid: UID }), { tools, left } = await given("mates"), count = Object.values(MICROSOFT).reduce((n, s) => n + s.tools.length, 0); assert.equal(tools.length, count); assert.equal(count, 90); assert.deepEqual(left, []); assert.ok(tools.every((t) => t.perm === "ask"), "all ask"); for (const c of Object.values(cs)) for (const t of c.tools) assert.equal(M.mateMode(c, t), "ask", t.name);
  for (const k of OWN) { const its = tools.filter((t) => t.label.startsWith(k.name + ": ")); assert.deepEqual(its.map((t) => t.tool).sort(), MICROSOFT[k.url.split("/").pop()].tools.map((t) => t.name).sort(), k.name); } for (const t of tools) { assert.match(t.label, /^(?:Outlook|Outlook Calendar|Excel|OneDrive|OneNote|Microsoft To Do): [A-Z]/); assert.ok(t.description.length < M.DESCRIPTION_MAX, t.tool + " is not cut: " + t.description.length); }
  const by = (n) => tools.find((t) => t.tool === n), kind = (n) => plainLook({ tool: { label: by(n).label, args: {} } }), dels = Object.values(MICROSOFT).flatMap((s) => s.tools.filter((t) => t.del).map((t) => t.name));
  for (const n of ["send_mail", "send_draft", "reply_to_mail", "forward_mail", "invite_people", "answer_invite", "change_event", "cancel_event", "set_out_of_office"]) assert.ok(kind(n).includes("send"), n + ": " + kind(n)); assert.deepEqual(kind("share_file"), ["post"]); for (const n of dels) assert.ok(kind(n).includes("delete"), n + ": " + kind(n)); assert.equal(dels.length, 13); for (const t of tools.filter((k) => k.readOnly)) assert.deepEqual(kind(t.tool), [], t.tool);
  for (const n of ["draft_mail", "create_event", "save_file", "make_pdf", "excel_write", "excel_create", "excel_format", "create_task", "create_page", "create_mail_folder", "flag_mail"]) assert.deepEqual(kind(n), [], n + " tells nobody anything");
  for (const k of OWN) { const s = MICROSOFT[k.url.split("/").pop()], said = (await (await ownServer(k.url)({ method: "POST", headers: { authorization: "Bearer " + x.w.give(x.w.people[0]).access }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }, { fetchFn: x.w.fetchFn })).json()).result.tools; assert.deepEqual(said.filter((t) => t.annotations.destructiveHint).map((t) => t.name), s.tools.filter((t) => t.del).map((t) => t.name)); assert.ok(said.every((t) => t.annotations.readOnlyHint !== !!("destructiveHint" in t.annotations))); }
  for (const [n, tool, perm] of [["Outlook", "send_mail", "block"], ["Outlook", "search_mail", "allow"], ["Excel", "excel_read", "allow"]]) assert.equal((await x.go("POST", "/connectors/" + cs[n].id + "/perms?for=mates", { tool, perm })).status, 200); const now = await given("mates"); assert.equal(now.tools.some((t) => t.tool === "send_mail"), false); assert.equal(now.tools.length, count - 1); assert.deepEqual(now.tools.filter((t) => t.perm === "allow").map((t) => t.tool).sort(), ["excel_read", "search_mail"]);
});

test("OW14 each by itself: one's sign-in does nothing for another, each can have its own account, and one disconnected leaves the others as they were", async () => {
  const work = ME(), home = account("ana@outlook.test", { name: "Ana", kind: "personal" }), x = rig(microsoft(work, home)); const mail = await signIn(x, "mates", "Outlook"); assert.deepEqual((await list(x.b, "mates")).map((c) => c.name), ["Outlook"], "only the one that was connected"); x.w.who = home; const drive = await signIn(x, "mates", "OneDrive"), excel = await signIn(x, "mates", "Excel"); assert.deepEqual([mail.as, drive.as, excel.as], ["ana@contoso.test", "ana@outlook.test", "ana@outlook.test"]);
  const side = { side: "mates" }; assert.match((await call(x, drive.id, "save_file", { path: "/a.txt", text: "x" }, side)).text, /Saved/); assert.ok(home.files.has("a.txt") && !work.files.has("a.txt")); assert.match((await call(x, excel.id, "excel_create", { path: "/b.xlsx" }, side)).text, /Made the workbook/);
  for (const [c, tool] of [[mail, "list_files"], [drive, "search_mail"], [excel, "save_file"]]) { const r = await call(x, c.id, tool, { path: "/a.txt", text: "x" }, side).catch((e) => ({ isError: true, text: e.message })); assert.ok(r.isError, c.name + " has no " + tool); }
  assert.equal((await x.go("DELETE", "/connectors/" + drive.id + "?for=mates")).status, 200); await Promise.all(x.go.later); assert.deepEqual((await list(x.b, "mates")).map((c) => [c.name, c.status]), [["Outlook", "ok"], ["Excel", "ok"]]); assert.match((await call(x, mail.id, "list_mail_folders", {}, side)).text, /Inbox/); x.w.end(); assert.match((await call(x, excel.id, "find_workbooks", {}, side)).text, /b\.xlsx/, "renewed by itself too");
  assert.match((await call(x, (await signIn(x, "mates", "OneDrive")).id, "read_file", { path: "/a.txt" }, side)).text, /x/, "and connected again");
});

test("OW15 a new secret that a part of Microsoft doesn't know yet, or a short trouble there: the sign-in is tried again by itself and goes through; one that stays is said, as no fault of the person's", async () => {
  const at = async (answers) => { const w = microsoft(ME()), real = w.fetchFn, seen = [], x = rig({ ...w, fetchFn: async (u, o) => { if (!/\/oauth2\/v2\.0\/token/.test(String(u))) return real(u, o); const a = answers[seen.length] || answers.last; seen.push(new URLSearchParams(o.body).get("code")); return a ? new Response(JSON.stringify(a), { status: a.status || 400, headers: { "content-type": "application/json" } }) : real(u, o); } }); const to = (await x.go.back((await begin(x)).signIn)).to; return { to, tries: seen.length, codes: new Set(seen).size, status: (await list(x.b))[0].status }; };
  const secret = { error: "invalid_client", error_description: "AADSTS7000215: Invalid client secret provided.", status: 401 }, app = { error: "unauthorized_client", error_description: "AADSTS700016: Application was not found in the directory." }, msa = { error: "invalid_grant", error_description: "AADSTS70012: A server error occurred while authenticating an MSA (consumer) user." }, spent = { error: "invalid_grant", error_description: "AADSTS54005: OAuth2 Authorization code was already redeemed." };
  for (const l of [[secret], [secret, app, secret], [msa], [{ error: "temporarily_unavailable" }], [{ status: 503 }]]) { const r = await at(l); assert.match(r.to, /connector=connected/, JSON.stringify(l)); assert.deepEqual([r.tries, r.codes, r.status], [l.length + 1, 1, "ok"]); }
  for (const [l, tries, code] of [[Object.assign([], { last: secret }), 4, "AADSTS7000215"], [[secret, spent], 2, "AADSTS7000215"], [Object.assign([], { last: { error: "invalid_client", error_description: "AADSTS7000222: The provided client secret keys are expired.", status: 401 } }), 1, "AADSTS7000222"], [[spent], 1, "AADSTS54005"]]) { const r = await at(l); assert.deepEqual([r.to, r.tries, r.status], ["/?connector=failed&why=" + code, tries, "auth"]); }
  assert.match((await at([secret, { error: "invalid_grant", error_description: "AADSTS65001: not consented" }])).to, /^\/\?connector=approve-microsoft-365/, "what the person can do about it comes first");
  const page = readFileSync(new URL("../public/mate-connectors.js", import.meta.url), "utf8"), said = new Function("FAILED", "return " + /const unfinished = (\(code\) => .+);\n/.exec(page)[1])("F");
  for (const c of ["AADSTS7000222", "nokey"]) assert.match(said(c), new RegExp("Nothing is wrong with your account\\. This one is ours to put right\\. Code: " + c + "$")); // (our key has run out, or isn't set: waiting doesn't help)
  for (const c of ["AADSTS7000215", "AADSTS700016", "http503", "unreached"]) assert.match(said(c), new RegExp("Nothing is wrong with your account\\. Try again in a few minutes\\. Code: " + c + "$")); for (const c of ["AADSTS70000", "ended", "http400", "AADSTS70001"]) assert.equal(said(c), "F Code: " + c);
});

test("OW16 one tool that Microsoft answers with a 401 though the sign-in is good: that tool says so, nobody is asked to sign in again, and the others go on; a sign-in that is over still is", async () => {
  const w = microsoft(account("ana@outlook.test", { kind: "personal" })), real = w.fetchFn; let shut = false; const x = rig({ ...w, end: w.end, fetchFn: async (u, o) => (/\/me\/mailboxSettings/.test(String(u)) || (shut && /graph\.microsoft\.com/.test(String(u))) ? new Response("{}", { status: 401 }) : real(u, o)) }), c = await signIn(x), status = async () => (await list(x.b))[0].status;
  const r = await call(x, c.id, "get_out_of_office"); assert.ok(r.isError); assert.match(r.text, /Outlook turned this down, although the sign-in works/); assert.equal(await status(), "ok"); assert.equal(w.asked.length, 1, "and nothing was renewed for it"); assert.ok(!(await call(x, c.id, "search_mail")).isError);
  shut = true; const no = await call(x, c.id, "search_mail"); assert.ok(no.isError); assert.match(no.text, /sign in again/); assert.equal(await status(), "auth");
  // Whether it is good can't be asked just now: that passes, and ends nothing.
  const at = ownServer(MICROSOFT_URL), busy = await at({ method: "POST", headers: { authorization: "Bearer t" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_out_of_office", arguments: {} } }) }, { fetchFn: async (u) => new Response("{}", { status: /mailboxSettings/.test(String(u)) ? 401 : 400 }) }); assert.equal(busy.status, 200); assert.equal((await busy.json()).result.isError, true);
});

test("OW17 a renewal Microsoft turns down for a trouble of its own signs nobody out, whatever word stands beside its number", async () => {
  const x = rig(microsoft(ME())), c = await signIn(x); for (const n of ["70012", "90033", "90055", "50033", "50196"]) { x.w.end(); x.w.tokenError = { error: "invalid_grant", error_description: "AADSTS" + n + ": made up" }; assert.ok((await call(x, c.id, "list_mail_folders")).isError); assert.equal((await list(x.b))[0].status, "ok", n); x.w.tokenError = null; assert.match((await call(x, c.id, "list_mail_folders")).text, /Inbox/); }
});

test("OW18 every end of a sign-in has its own code: an app that changed, a key that is missing, an answer that leads elsewhere; the apps hear it too", async () => {
  const why = async (change, h = {}, side = "coder") => { const x = rig(microsoft(ME())), d = await begin(x, side, h); change(x); return (await x.go.back(d.signIn)).to; };
  assert.equal(await why((x) => { x.env.MICROSOFT_CLIENT_SECRET = ""; }), "/?connector=failed&why=nokey"); assert.equal(await why((x) => { x.env.MICROSOFT_CLIENT_ID = "another"; }), "/?connector=failed&why=app");
  const w = microsoft(ME()), real = w.fetchFn, y = rig({ ...w, fetchFn: async (u, o) => (/v2\.0\/token/.test(String(u)) ? new Response(null, { status: 302, headers: { location: "https://elsewhere.test" } }) : real(u, o)) }); assert.equal((await y.go.back((await begin(y)).signIn)).to, "/?connector=failed&why=redirect");
  const x = rig(microsoft(ME())), h = (await begin(x, "mates", { "x-gf-app": "1" })).signIn, r = async (e) => (await x.go("GET", "/connectors/callback?error=" + e + "&state=" + stateOf(h))).to; assert.match(await r("server_error"), /^gofarther:\/\/back\?connector=failed&why=server_error&for=mates/); assert.match(await r("access_denied&error_description=made%20up"), /^gofarther:\/\/back\?connector=failed&for=mates/, "their own no isn't explained to them");
});
