// CONNECTORS WITH AN APP OF GO FARTHER'S OWN AT THE SERVICE (2026-12-31, src/own-connectors.mjs, src/own-servers.mjs): nowhere while a key is missing, the
// sign-in with Microsoft for a work and a personal account, a company that has to approve first, renewing, several accounts, and two people never mixed up.
// A made-up Microsoft (fixtures/graph-rig.mjs) behind the real routes: no network, no real account, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { M, UID, SITE, store, envOf, browser, list, stateOf } from "./fixtures/signin-rig.mjs";
import { microsoft, account, tenantOf, KEYS, addr } from "./fixtures/graph-rig.mjs";
import { OWN, MICROSOFT_URL, catalogFor, ownOf, approveLink, approvalIn, approvalWords } from "../src/own-connectors.mjs";
import { ownServer } from "../src/own-servers.mjs";
import { CATALOG } from "../src/coder-catalog.mjs";
import { suggestConnectors } from "../src/coder-mcp.mjs";
import { unseal } from "../src/coder-github.mjs";
import { fitConnectors } from "../src/coder-connector-fit.mjs";
import { world } from "./team-fakes.mjs";
import { plainLook } from "../container/gloopy-check.mjs";

const UID2 = "22222222-2222-4222-9222-222222222222", q = (side) => (side === "mates" ? "?for=mates" : ""), NAME = "Microsoft 365", ME = () => account("ana@contoso.test", { name: "Ana" });
const rig = (w, { keys = KEYS, uid = UID, b = store() } = {}) => { const env = { ...envOf(b), ...keys }; return { b, w, env, uid, go: browser(b, w, { uid, env }) }; };
// (A new one, or the one there is, signed in to again.)
const begin = async (x, side = "coder", h = {}) => { const was = (await M.readConnectors(x.b, x.uid, side)).find((c) => c.name === NAME); return (await x.go("POST", "/connectors" + (was ? "/" + was.id : "") + q(side), was ? {} : { name: NAME, url: MICROSOFT_URL }, h)).data; };
const signIn = async (x, side = "coder") => { const r = await x.go.back((await begin(x, side)).signIn); assert.match(r.to, /connector=connected/); return (await list(x.b, side)).find((c) => c.name === NAME); };
const call = (x, id, tool, args = {}, { uid = UID, ...o } = {}) => M.callTool(x.env, x.b, uid, id, tool, args, { fetchFn: x.w.fetchFn, ...o });

test("OW1 while either key is missing it is nowhere: Discover, suggestions, what fits a task, a team's list, by its address, and the approval link; with both it is there, last in its group", async () => {
  for (const keys of [{}, { MICROSOFT_CLIENT_ID: "a" }, { MICROSOFT_CLIENT_SECRET: "b" }, { MICROSOFT_CLIENT_ID: " ", MICROSOFT_CLIENT_SECRET: "b" }]) {
    const x = rig(microsoft(ME()), { keys }); assert.equal(catalogFor(x.env), CATALOG, "the very same list");
    for (const s of ["coder", "mates"]) {
      const d = (await x.go("GET", "/connectors" + q(s))).data; assert.equal(d.catalog.length, CATALOG.length); assert.doesNotMatch(JSON.stringify(d), /Microsoft 365|microsoft-365/);
      for (const words of ["outlook", "microsoft 365", "onedrive"]) assert.doesNotMatch(JSON.stringify(suggestConnectors(words, [], catalogFor(x.env)).catalog), /microsoft-365/);
      const add = await x.go("POST", "/connectors" + q(s), { name: NAME, url: MICROSOFT_URL }); assert.equal(add.status, 400); assert.match(add.data.error, /could not be reached|Nothing answered at that address/); assert.deepEqual(await list(x.b, s), []);
    }
    assert.equal((await x.go("GET", "/connectors/approve/microsoft-365")).to, null); assert.equal(approveLink(x.env, "microsoft-365", "x"), ""); assert.equal(x.w.log.length, 0);
    assert.doesNotMatch(JSON.stringify(fitConnectors({ request: "look in my outlook for the invoice and put it in onedrive", catalog: catalogFor(x.env) })), /microsoft-365/);
  }
  const x = rig(microsoft(ME())), all = catalogFor(x.env), i = all.findIndex((k) => k.name === NAME); assert.equal(all.length, CATALOG.length + 1); assert.equal(all[i].group, "Docs"); assert.equal(all[i - 1].group, "Docs"); assert.notEqual(all[i + 1].group, "Docs");
  assert.deepEqual(Object.keys(all[i]).sort(), ["about", "company", "group", "logo", "name", "url"], "nothing of how it signs in is given to the page"); assert.ok(readFileSync(new URL("../public/logos/" + all[i].logo, import.meta.url), "utf8").startsWith("<svg"));
  const d = (await x.go("GET", "/connectors")).data; assert.ok(d.catalog.some((k) => k.url === MICROSOFT_URL)); assert.doesNotMatch(JSON.stringify(d), /made-up-secret|00000000-aaaa/);
  assert.ok(suggestConnectors("microsoft 365", [], all).catalog.some((k) => k.url === MICROSOFT_URL)); assert.match(readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8"), /suggest: suggestConnectors\(q, list, catalogFor\(env\)\)/);
  for (const t of ["look in my outlook for the invoice", "what is in my onedrive folder Taxes", "add milk to my microsoft to do"]) assert.match(JSON.stringify(fitConnectors({ request: t, catalog: all })), /microsoft-365/, t);
});

test("OW2 a team's admin sees it in the list of what the team may use only with both keys", async (t) => {
  for (const keys of [{}, KEYS]) { const w = world({ mail: true, more: { APP_ORIGIN: SITE, CODER_PUBLIC_URL: SITE, ...keys } }); t.after(() => w.end()); const ana = w.as("ana"), tm = await w.team(ana), d = (await ana.get("/team/" + tm.id + "/shared")).d, said = JSON.stringify(d); assert.match(said, /Notion/, said.slice(0, 300)); assert.equal(/Microsoft 365/.test(said), keys === KEYS); }
});

test("OW3 the sign-in asks Microsoft for what the tools need and no more, for every kind of account, with a proof; our secret is in no address and in nothing that is kept", async () => {
  const me = ME(), x = rig(microsoft(me)), d = await begin(x), u = new URL(d.signIn), s = u.searchParams;
  assert.equal(u.origin + u.pathname, "https://login.microsoftonline.com/common/oauth2/v2.0/authorize"); assert.equal(s.get("response_type"), "code"); assert.equal(s.get("code_challenge_method"), "S256"); assert.ok(s.get("code_challenge")); assert.equal(s.get("prompt"), "select_account");
  assert.equal(s.get("client_id"), KEYS.MICROSOFT_CLIENT_ID); assert.equal(s.get("redirect_uri"), M.redirectUri(x.env)); assert.equal(s.get("resource"), null, "Microsoft's v2 takes no resource");
  assert.deepEqual(s.get("scope").split(" ").sort(), ["Calendars.ReadWrite", "Contacts.ReadWrite", "Files.ReadWrite", "Mail.ReadWrite", "Mail.Send", "Notes.ReadWrite", "Tasks.ReadWrite", "User.Read", "offline_access"]);
  assert.match((await x.go.back(d.signIn)).to, /connector=connected/); const f = x.w.asked[0]; assert.equal(f.resource, undefined); assert.equal(f.client_secret, KEYS.MICROSOFT_CLIENT_SECRET); assert.ok(f.code_verifier);
  for (const [k, o] of x.b.m) { assert.doesNotMatch(o.v, /made-up-secret/, k); assert.doesNotMatch(o.v, /EwBopaque|eyJ0\.work|M\.R3_/, "sealed: " + k); }
  const box = (await x.b.get("connectors/" + UID + ".json") || { text: async () => "[]" }), sealed = JSON.parse(await box.text()); const c = [].concat(sealed.items || sealed)[0]; assert.ok(c.box, "there is a sealed sign-in"); const inside = await unseal(x.env, c.box); assert.equal(inside.oauth.client.own, NAME); assert.equal(inside.oauth.client.secret, undefined, "not even inside the seal"); assert.equal(inside.oauth.client.id, KEYS.MICROSOFT_CLIENT_ID);
  assert.ok(!x.w.log.some((l) => /gofarther\.dev/.test(l)), "its own address is never asked");
});

test("OW4 connected: a work and a personal account, in Coder and for Mates; each says whose it is, its tools are there, and each tool is marked as it is", async () => {
  for (const kind of ["work", "personal"]) for (const side of ["coder", "mates"]) {
    const me = account(kind === "work" ? "ana@contoso.test" : "ana@outlook.test", { kind }), x = rig(microsoft(me)), c = await signIn(x, side); assert.equal(c.as, me.upn); assert.equal(c.status, "ok"); assert.ok(c.tools.length > 40);
    const t = (n) => c.tools.find((y) => y.name === n); assert.equal(t("search_mail").readOnly, true); assert.equal(t("send_mail").readOnly, false);
    const out = (await x.go("GET", "/connectors" + q(side))).data.connectors.find((y) => y.name === NAME); assert.equal(out.logo, "microsoft.svg"); assert.equal(out.as, me.upn);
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
  const me = ME(), x = rig(microsoft(me)), c = await signIn(x); x.w.end(); const r = await call(x, c.id, "list_mail_folders"); assert.match(r.text, /Inbox/); const one = x.w.asked[1]; assert.equal(one.grant_type, "refresh_token"); assert.equal(one.refresh_token, "M.R3_1"); assert.equal(one.resource, undefined); assert.equal(one.client_secret, "made-up-secret");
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
  let x = rig(microsoft(ME())); assert.equal((await no(x, (await begin(x)).signIn, "AADSTS65004: The user declined")).to, "/?connector=maybe-microsoft-365"); assert.equal((await no(x, (await begin(x)).signIn, "AADSTS50126: bad password")).to, "/?connector=failed"); assert.equal((await no(x, (await begin(x)).signIn, "")).to, "/?connector=failed");
  // Somebody else's browser learns nothing.
  let h = (await begin(x)).signIn; x.go.jar.clear(); assert.equal((await no(x, h, "AADSTS65001: x")).to, "/?connector=failed");
  // In the app, the browser it opened says it.
  h = (await begin(x, "coder", { "x-gf-app": "1" })).signIn; let r = await no(x, h, "AADSTS65001: x"); assert.match(r.page, /Your company has to approve Go Farther first\. Send this link to its administrator: /); assert.ok(r.page.includes(LINK)); assert.doesNotMatch(r.page, /AADSTS/);
  // Said only when the code is handed in.
  x.w.tokenError = { error: "invalid_grant", error_description: "AADSTS65001: The user or administrator has not consented to use the application." }; h = (await begin(x, "mates")).signIn; assert.match((await x.go.back(h)).to, /^\/\?connector=approve-microsoft-365.*for=mates/);
  h = (await begin(x, "coder", { "x-gf-app": "1" })).signIn; r = await x.go("POST", "/connectors/finish", { code: "k", state: stateOf(h) }); assert.equal(r.status, 400); assert.equal(r.data.why, "approve-microsoft-365");
  // Only ours says it, and only in its own words.
  assert.equal(approvalIn("Notion", "AADSTS65001"), ""); assert.equal(approvalIn(NAME, "AADSTS650011"), ""); assert.equal(approvalWords("approve-<b>", SITE), ""); assert.equal(approvalWords("approve-microsoft-365", SITE + "/"), "Your company has to approve Go Farther first. Send this link to its administrator: " + LINK);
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
  const x = rig(w); for (const p of ["/connectors/microsoft-365", "/../../connectors/microsoft-365"]) { const r = await x.go("POST", p, req("tools/list")); assert.ok(r.status >= 400, p + " " + r.status); }
  assert.equal(ownOf(MICROSOFT_URL + "/"), OWN[0]); assert.equal(ownOf("http://gofarther.dev/connectors/microsoft-365"), null); assert.equal(ownOf("https://gofarther.dev/connectors/microsoft-365?x=1"), null);
});

test("OW12 disconnected: what was kept is gone, and Microsoft, which has no way to give a sign-in back, is asked nothing", async () => {
  const x = rig(microsoft(ME())), c = await signIn(x), n = x.w.log.length; assert.equal((await x.go("DELETE", "/connectors/" + c.id)).status, 200); await Promise.all(x.go.later); assert.deepEqual(await list(x.b), []); assert.equal(x.w.log.length, n); assert.ok(![...x.b.m].some(([k, o]) => !k.includes("/pending/") && /"box"/.test(o.v)));
});

test("OW13 Mates' permissions: every tool starts on Ask, one on Never is not offered, Always allow is kept to that tool; sending, answering, sharing and deleting are seen as those acts by their names, and reading is none", async () => {
  const x = rig(microsoft(ME())), c = await signIn(x, "mates"), given = async (side) => M.toolsFor(await M.readConnectors(x.b, UID, side), [], [], { side, uid: UID }), { tools, left } = await given("mates"); assert.equal(tools.length, 45); assert.deepEqual(left, []); assert.ok(tools.every((t) => t.perm === "ask"), "all ask"); for (const t of c.tools) assert.equal(M.mateMode(c, t), "ask", t.name);
  for (const t of tools) { assert.match(t.label, /^Microsoft 365: [A-Z]/); assert.ok(t.description.length < M.DESCRIPTION_MAX, t.tool + " is not cut: " + t.description.length); }
  const by = (n) => tools.find((t) => t.tool === n), kind = (n) => plainLook({ tool: { label: by(n).label, args: {} } });
  for (const n of ["send_mail", "send_draft", "reply_to_mail", "forward_mail", "invite_people", "answer_invite", "change_event", "cancel_event"]) assert.ok(kind(n).includes("send"), n + ": " + kind(n)); assert.deepEqual(kind("share_file"), ["post"]); for (const n of ["delete_mail", "delete_file", "cancel_event"]) assert.ok(kind(n).includes("delete"), n); for (const t of tools.filter((k) => k.readOnly)) assert.deepEqual(kind(t.tool), [], t.tool); for (const n of ["draft_mail", "create_event", "save_file", "excel_write", "create_task", "create_page"]) assert.deepEqual(kind(n), [], n + " tells nobody anything");
  const said = (await (await ownServer(MICROSOFT_URL)({ method: "POST", headers: { authorization: "Bearer " + x.w.give(x.w.people[0]).access }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }, { fetchFn: x.w.fetchFn })).json()).result.tools; assert.deepEqual(said.filter((t) => t.annotations.destructiveHint).map((t) => t.name).sort(), ["cancel_event", "delete_file", "delete_mail"]); assert.ok(said.every((t) => t.annotations.readOnlyHint !== !!("destructiveHint" in t.annotations)));
  for (const [tool, perm] of [["send_mail", "block"], ["search_mail", "allow"]]) assert.equal((await x.go("POST", "/connectors/" + c.id + "/perms?for=mates", { tool, perm })).status, 200); const now = await given("mates"); assert.equal(now.tools.some((t) => t.tool === "send_mail"), false); assert.deepEqual(now.tools.filter((t) => t.perm === "allow").map((t) => t.tool), ["search_mail"]);
});
