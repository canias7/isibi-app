// SIGN-IN CODES FROM EMAIL (2026-12-27; container/gloopy-codes.mjs): the row, what Always allow, Ask and Never do, the codes that are
// always the person's, which email counts, and what is hidden from the AI and what isn't. No network, no model, no real email.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { runCoder } from "../container/coder-agent.mjs";
import { GLOOPY_SYSTEM, GLOOPY_TOOLS } from "../container/gloopy-agent.mjs";
import * as P from "../container/gloopy-permissions.mjs";
import * as C from "../container/gloopy-codes.mjs";
import { makeGloopyBrowser } from "../container/gloopy-local.mjs";
import { mayVoice } from "../src/gloopy-voice.mjs";
import { handleCoder } from "../src/coder-routes.mjs";
import { withoutCodes } from "../src/gloopy-watches.mjs";
import { isPlace, teamOf } from "../src/team-place.mjs";
import { permsHere, setSharedPerm } from "../src/team-shared.mjs";
import { matePage } from "./fixtures/mate-page.mjs";

const NOW = Date.parse("2026-12-27T12:00:00Z"), CODE = "482913", SITE = "github.com";
const call = (name, args, id = "c1") => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const mail = (o = {}) => ({ id: "m1", threadId: "t1", from: "GitHub <noreply@github.com>", date: new Date(NOW - 30_000).toISOString(), subject: "Your sign-in code", body: "Here is your sign-in code:\n\n" + CODE + "\n\nIf you didn't ask for it, change your password.", ...o });
const MAIL = [{ name: "mcp__mail__search_emails", label: "Mail: Search emails", connector: "Mail", server: "c1", tool: "search_emails", readOnly: true, perm: "allow", description: "Search emails", parameters: { type: "object", properties: { query: { type: "string" }, limit: { type: "number" } }, required: ["query"] } },
  { name: "mcp__mail__read_email", label: "Mail: Read an email", connector: "Mail", server: "c1", tool: "read_email", readOnly: true, perm: "allow", description: "Read one", parameters: { type: "object", properties: { message_id: { type: "string" } }, required: ["message_id"] } }];
const SIGN = say("", [call("sign_in", { code_ref: "e4", submit_ref: "e5", reason: "to open the pull request" })]);
/** One job in the cloud's shape: the steps the model takes, a browser on `page`, and an inbox. */
async function job({ steps = [SIGN, say("Done.")], permissions = { t_codes: "allow" }, inbox = [mail()], page = {}, look = '{"real":"yes","service":"GitHub","why":"","use":"signin"}', connectors = MAIL, extra = {}, words = "Enter the code we emailed to a•••@example.com", fill = null } = {}) {
  const events = [], sent = [], asked = [], mails = [], filled = []; let i = 0, at = NOW;
  const url = page.url || "https://github.com/sessions/verified-device", host = new URL(url).host;
  const browser = { describe: async () => ({ url, title: page.title || "Device verification", host, frameHost: page.frame || host, element: { tag: "input", type: "text", name: page.name || "Code", card: "", secure: true, heading: page.heading || "" }, fields: [] }), act: async () => page.act || { text: "Did: Looked\nPage: x\nAddress: " + url + "\n\n- heading" }, words: async () => words,
    fillCode: async (x) => { filled.push(x); if (fill) return fill(x); return { ok: true, url: "https://github.com/", title: "GitHub" }; } };
  const mcp = async (name, args) => { mails.push([name, args]); const l = typeof inbox === "function" ? inbox(mails.length, name, args) : inbox; return typeof l === "string" ? { text: l } : { text: JSON.stringify({ emails: l }) }; };
  const out = await runCoder({ send: async (r) => { sent.push(JSON.stringify(r)); if (!(r.tools || []).length) { asked.push(JSON.stringify(r.messages)); return say(look); } return steps[Math.min(i++, steps.length - 1)]; }, exec: async () => ({ code: 0, output: "" }), emit: (e) => events.push(e), browser, mcp, now: () => (at += 1000), codeWaitMs: 20_000, codeEveryMs: 0 },
    { text: "Open my pull request on GitHub", system: GLOOPY_SYSTEM, tools: GLOOPY_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, permissions, connectors, ...extra });
  return { out, events, sent, asked, mails, filled, reply: (id = "c1") => String((out.messages.find((m) => m.role === "tool" && m.tool_call_id === id) || {}).content), card: events.find((e) => e.type === "signin"), ask: events.find((e) => e.type === "approval") };
}
/** Today's way: the private card, nothing read from email. */
const byHand = (r, why) => { assert.ok(r.card && r.card.code === true, why); assert.equal(r.filled.length, 0, why); assert.equal(r.ask, undefined, why); };

test("CD1 the row: right after saved logins, on Ask from the start (also while testing), and for older saved choices", () => {
  const keys = P.FIRST_ROWS.map((x) => x.key), row = P.FIRST_ROWS[keys.indexOf("t_codes")];
  assert.equal(keys.indexOf("t_codes"), keys.indexOf("login") + 1); assert.deepEqual([row.label, row.hint], ["Get sign-in codes from email", "Using a code a site emails you, to finish signing in"]);
  assert.equal(P.TESTING, true); assert.equal(P.defaultFor("t_codes"), "ask"); assert.equal(P.DEFAULTS.t_codes, "ask"); assert.equal(P.permissionOn("t_codes"), "", "in the cloud and on a computer");
  assert.equal(P.cleanPermissions({ login: "allow", buy: "deny" }).t_codes, "ask"); assert.equal(P.cleanPermissions({ t_codes: "sometimes" }).t_codes, "ask"); for (const m of P.MODES) assert.equal(P.cleanPermissions({ t_codes: m }).t_codes, m);
  assert.deepEqual([{}, { t_codes: "allow" }, { t_codes: "allow", login: "deny" }, { t_codes: "deny" }].map((x) => C.codesMode(P.cleanPermissions(x))), ["ask", "allow", "deny", "deny"]);
  for (const here of [false, true]) { assert.match(P.permissionLines({}, { here }), /Get sign-in codes from email[^\n]*: use sign_in with code_ref: the owner is asked/); assert.match(P.permissionLines({ login: "deny", t_codes: "allow" }, { here }), /Get sign-in codes from email[^\n]*: never/); }
});
test("CD2 Always allow: the site's newest email is found and its code typed in; the chat says so, and the AI is never given it", async () => {
  const r = await job();
  assert.deepEqual(r.filled, [{ site: SITE, codeRef: "e4", submitRef: "e5", code: CODE }]); assert.equal(r.card, undefined); assert.equal(r.ask, undefined);
  assert.equal(r.events.find((e) => e.type === "result").label, "Used the code github.com emailed you"); assert.match(r.reply(), /tell the owner you used the code/);
  assert.equal([...r.sent, JSON.stringify(r.out), JSON.stringify(r.events)].join("").includes(CODE), false); assert.match(r.mails[0][1].query, /github\.com/);
  // (The look at the page is asked what the code is for, and is given the page's words.)
  assert.match(r.asked[0], /Add \\?"use\\?" to the JSON/); assert.match(r.asked[0], /we emailed/);
});
test("CD3 an email whose words came cut is opened; the newest of two counts; a code is waited for, and never used twice", async () => {
  let r = await job({ inbox: (n, name) => [name.endsWith("read_email") ? mail() : { ...mail(), body: undefined, snippet: "Here is" }] }); assert.equal(r.filled[0].code, CODE); assert.deepEqual(r.mails[1], ["mcp__mail__read_email", { message_id: "m1" }]);
  r = await job({ inbox: [mail({ id: "a", date: new Date(NOW - 90_000).toISOString(), body: "Your sign-in code is 111222" }), mail()] }); assert.equal(r.filled[0].code, CODE);
  r = await job({ inbox: (n) => (n < 4 ? [] : [mail()]) }); assert.equal(r.filled[0].code, CODE); assert.ok(r.mails.length >= 4);
  r = await job({ steps: [SIGN, say("", [call("sign_in", { code_ref: "e4", reason: "again" }, "c2")]), say("ok")] }); assert.equal(r.filled.length, 1, "the page said no to it: the same one isn't tried again"); assert.ok(r.card); assert.match(r.card.reason, /No new code from github\.com was found/);
  r = await job({ fill: () => { throw new Error("moved"); } }); assert.ok(r.card, "it could not be typed in: the private card"); assert.equal(JSON.stringify(r.out).includes(CODE), false);
});
test("CD4 Ask: a card naming the site before any email is read; yes is for once, no is the private card", async () => {
  const permissions = {}, r = await job({ permissions });
  assert.equal(r.mails.length, 0); assert.equal(r.filled.length, 0); assert.equal(r.card, undefined); assert.deepEqual([r.ask.step, r.ask.site, r.ask.kind], ["Use the sign-in code github.com emailed you", SITE, "tool"]);
  const a = r.out.approvalRequest; assert.equal(a.tool.key, "t_codes"); assert.match(a.tool.grant, /^tool:t_codes:[0-9a-f]{32}$/); assert.equal(mayVoice({ ...r.ask, tool: a.tool }), false, "answered on the screen");
  const yes = await job({ permissions, extra: { granted: [a.tool.grant] } }); assert.equal(yes.filled[0].code, CODE); assert.equal(yes.ask, undefined);
  const twice = await job({ permissions, extra: { granted: [a.tool.grant] }, inbox: (n) => [mail({ body: "Your sign-in code is 55512" + n })], steps: [SIGN, say("", [call("sign_in", { code_ref: "e4", reason: "again" }, "c2")]), say("ok")] }); assert.equal(twice.filled.length, 1); assert.ok(twice.ask, "each time");
  const other = await job({ permissions, extra: { granted: [a.tool.grant] }, page: { url: "https://notion.so/login" } }); assert.ok(other.ask, "a yes for one site is not one for another"); assert.equal(other.mails.length, 0);
  const no = await job({ permissions, extra: { denied: [a.step] } }); byHand(no, "a no"); assert.equal(no.mails.length, 0);
});
test("CD5 Never, or saved logins on Never: no email is read and no code used", async () => {
  for (const permissions of [{ t_codes: "deny" }, { t_codes: "allow", login: "deny" }, { login: "deny" }]) { const r = await job({ permissions }); byHand(r, JSON.stringify(permissions)); assert.equal(r.mails.length, 0); }
  const off = await job({ extra: { sites: [{ host: SITE, mode: "deny" }] } }); assert.equal(off.mails.length, 0); assert.equal(off.filled.length, 0);
  const asks = await job({ extra: { sites: [{ host: SITE, mode: "ask" }] } }); assert.ok(asks.ask, "a site on Ask asks"); assert.equal(asks.mails.length, 0);
});
test("CD6 whatever the row says: banks and money, the email account's own sign-in and passwords or security are the person's", async () => {
  for (const page of [{ url: "https://www.chase.com/verify" }, { url: "https://secure.mybank.example/otp" }, { url: "https://www.paypal.com/signin" }, { url: "https://www.coinbase.com/signin" }, { url: "https://accounts.google.com/v3/signin" }, { url: "https://login.live.com/" }, { url: "https://mail.example.org/login" }, { url: "https://example.org/x", title: "Reset your password" }, { url: "https://example.org/account/reset-password" }, { url: "https://example.org/x", heading: "Recover your account" }, { url: "https://example.org/x", heading: "Set up two-step verification" }, { url: "https://my.bitwarden.com/#/2fa" }, { url: "http://example.org/login" }, { url: "https://example.org/x", frame: "auth.revolut.com" }]) {
    const r = await job({ page }); byHand(r, JSON.stringify(page)); assert.equal(r.mails.length, 0, JSON.stringify(page));
  }
  // What the address can't say, the look at the page does; no clear answer is a no.
  for (const look of ['{"real":"yes","use":"money"}', '{"real":"yes","use":"security"}', '{"real":"yes","use":"email"}', '{"real":"yes","use":"other"}', '{"real":"yes"}', '{"real":"unsure","use":"signin"}', '{"real":"no","use":"signin"}', "?"]) { const r = await job({ look }); byHand(r, look); assert.equal(r.mails.length, 0, look); }
  // And an email that says it is for a password is not used on a page that didn't.
  const r = await job({ inbox: [mail({ subject: "Password reset", body: "Use this code to reset your password: 482913" })] }); byHand(r, "a reset's code");
  const texted = await job({ words: "We texted a code to your phone number ending in 41" }); byHand(texted, "sent by text"); assert.equal(texted.mails.length, 0);
});
test("CD7 only that site's own email, of the last minutes: not another sender, not an old one, not one with no time", async () => {
  const at = (min) => new Date(NOW - min * 60_000).toISOString();
  for (const m of [{ from: "GitHub <noreply@github.com.evil.example>" }, { from: '"noreply@github.com" <x@evil.example>' }, { from: "github@gmail.com" }, { from: "x@notgithub.com" }, { date: at(11) }, { date: at(-10) }, { date: "2026-12-27" }, { date: undefined }, { body: "Your order 482913 has shipped", subject: "Order" }]) { const r = await job({ inbox: [mail(m)] }); byHand(r, JSON.stringify(m)); assert.match(r.card.reason, /No new code/); }
  let r = await job({ inbox: [mail({ from: "no-reply@mail.github.com", date: at(6) })] }); assert.equal(r.filled[0].code, CODE, "one of six minutes ago, after a wait for a newer one"); assert.ok(r.mails.length > 1);
  r = await job({ inbox: "Found 1 email\n\nID: 9\nFrom: GitHub <noreply@github.com>\nSubject: Sign in\nDate: Sun, 27 Dec 2026 11:59:40 +0000\n\nYour verification code is " + CODE + "." }); assert.equal(r.filled[0].code, CODE, "an answer in lines");
  const b64 = Buffer.from("Hello,\n\nyour one-time code is " + CODE + "\nIt signs you in to your account and works for the next ten minutes only.").toString("base64url");
  r = await job({ inbox: JSON.stringify({ messages: [{ id: "1", internalDate: String(NOW - 20_000), payload: { headers: [{ name: "From", value: "noreply@github.com" }, { name: "Subject", value: "Hi" }], parts: [{ body: { data: b64 } }] } }] }) }); assert.equal(r.filled[0].code, CODE, "an email service's own shape");
  assert.deepEqual([C.fromSite("a@mail.shop.co.uk", "www.shop.co.uk"), C.fromSite("a@other.co.uk", "shop.co.uk"), C.fromSite("a@b.github.io", "c.github.io")], [true, false, false]);
});
test("CD8 no email connector, or one Mate may not use by itself: all as before, with no card about email", async () => {
  const notes = [{ ...MAIL[0], name: "mcp__notes__search_notes", connector: "Notes", tool: "search_notes" }];
  for (const [k, connectors] of Object.entries({ none: [], notes, ask: MAIL.map((t) => ({ ...t, perm: "ask" })), writes: MAIL.map((t) => ({ ...t, readOnly: false })), failed: MAIL.map((t) => ({ ...t, failed: true })) })) for (const permissions of [{}, { t_codes: "allow" }]) { const r = await job({ connectors, permissions }); byHand(r, k); assert.equal(r.mails.length, 0, k); assert.doesNotMatch(r.asked[0], /Add \\?"use/, "the look is the one from before"); assert.equal(r.card.reason, "to open the pull request" + (k === "ask" ? " Mate didn’t look in your email for it: your email’s search is set to Ask in Permissions." : "")); }
});
test("CD9 on Ask and Never the codes in email Mate reads are hidden, in a connector's answer and in webmail; on Always allow only those that are always the person's", async () => {
  const read = say("", [call("mcp__mail__search_emails", { query: "github" })]), steps = [read, say("ok")];
  for (const t_codes of ["ask", "deny"]) { const r = await job({ steps, permissions: { t_codes } }); assert.equal(r.sent.join("").includes(CODE), false, t_codes); assert.match(r.reply(), /•••••[\s\S]*hid a sign-in code/); assert.match(r.reply(), /noreply@github\.com/); assert.equal(JSON.stringify(r.events).includes(CODE), false); }
  assert.ok((await job({ steps })).reply().includes(CODE)); assert.equal((await job({ steps, inbox: [mail({ from: "alerts@mybank.example", body: "Your online banking login code is " + CODE })] })).reply().includes(CODE), false);
  assert.ok((await job({ steps, permissions: {}, inbox: [mail({ subject: "Order", body: "Your order 482913 has shipped" })] })).reply().includes(CODE), "an order's number stays");
  const web = (url) => ({ act: { text: "Did: Looked\nPage: Inbox\nAddress: " + url + '\n\n- link "GitHub: Your verification code is 482913" [ref=e1]', shot: "PICTURE-OF-IT", thumb: "data:image/jpeg;base64,THUMB" } }), see = [say("", [call("browser", { action: "look" })]), say("ok")];
  let r = await job({ steps: see, permissions: {}, page: web("https://mail.google.com/mail/u/0/#inbox") }); assert.doesNotMatch(r.reply(), /482913/); assert.equal(r.sent.join("").includes("PICTURE-OF-IT"), false, "nor its picture"); assert.equal(JSON.stringify(r.events).includes(CODE), false);
  r = await job({ steps: see, permissions: {}, page: web("https://docs.example.org/codes") }); assert.match(r.reply(), /482913/, "a page that is no email stays as it is"); assert.ok(r.sent.join("").includes("PICTURE-OF-IT"));
});
test("CD10 what is taken for a sign-in code, and what isn't", () => {
  for (const t of ["Your GitHub verification code is 482913", "482913 is your GitHub verification code.", "Your code: 482 913\nUse it to sign in.", "Here is your sign-in code:\n\n 48291 \n\nIt expires in 10 minutes", "Your one-time password is A7K2PQ", "Your login code is ABC-DEF", "Enter this code to verify your email: 123-456", "OTP 774411", "Your Slack confirmation code to sign in: QX7-3MZ", "<p>Verification code</p><h1>5518</h1>", '{"body":"Your login code\\n\\n730114\\n\\nIf you didn\'t"}', "Your code is 4821 to log in", "4 8 2 9 1 3 is your login code", "Your security code is 2026"]) assert.equal(C.blankCodes(t).n, 1, t);
  for (const t of ["Your order 5531234 has shipped", "Order code: 5531234", "Tracking number 94001118", "Use promo code SAVE20 at checkout", "Your booking confirmation code is AB12CD for flight 4411", "Verification complete. Call 555-0134 or 415 555 0134", "Your login code was used. Call us on +1 415 555 0134", "Total $4,829.13 on 2026-12-27", "Your sign-in code was used. Visit us at 1600 Amphitheatre Parkway, CA 94043", "Invoice 20261227 for login service", "Use code 123456 at checkout to get 20% off", "Your verification is done. Order number: 448812", "Your pickup code is 4821 for order 3", "You signed in at 10:45 on 2026", "error code 40012 on login", "The security code review found 12345 users"]) assert.equal(C.blankCodes(t).text, t);
  const twice = C.blankCodes("Your sign-in code is 482913. Or open https://x.example/?c=482913 now"); assert.doesNotMatch(twice.text, /482913/);
  const j = C.blankCodes(JSON.stringify({ emails: [mail()] })).text; assert.equal(JSON.parse(j).emails[0].date, mail().date);
});
test("CD11 on the person's own computer the app is asked to type it (the whole turn there: gloopy-local-1224 GH12b; the typing: desktop/test/gloopy-pane-1225 GP6)", async () => {
  const say0 = [], B = makeGloopyBrowser(async (op, a) => { say0.push([op, a]); return op === "vault" ? { ok: true, title: "GitHub", url: "https://github.com/" } : op === "tabs" ? { tabs: [{ id: 1 }], sel: 1, max: 10 } : {}; });
  assert.equal((await B.fillCode({ site: SITE, codeRef: "e4", submitRef: "e5", code: CODE })).ok, true); assert.deepEqual(say0.find((x) => x[0] === "vault")[1], { site: SITE, codeRef: "e4", submitRef: "e5", code: CODE, what: "code" });
});
test("CD12 the card's answer, kept by the server: once is that grant, always sets the row, no sends them to the private card", async () => {
  const m = new Map(), etag = (v) => String(v.length), o = (k) => ({ etag: etag(m.get(k)), json: async () => JSON.parse(m.get(k)), text: async () => m.get(k) });
  const bucket = { get: async (k) => (m.has(k) ? o(k) : null), head: async (k) => (m.has(k) ? { etag: etag(m.get(k)) } : null), put: async (k, v) => { m.set(k, String(v)); return { etag: etag(String(v)) }; }, delete: async (k) => { for (const x of [k].flat()) m.delete(x); }, list: async ({ prefix = "" } = {}) => ({ objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }) };
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", XAI_API_KEY: "k", CODER_PUBLIC_URL: "https://coder.gofarther.dev", CODER_BUCKET: bucket, GLOOPY_ON: "on", GLOOPY_USERS: "everyone", CODER_CONTAINER: {} }, deps = { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => ({ id: "u1", email: "me@x.y" }), container: () => ({ fetch: async () => Response.json({ ok: true }) }) };
  const go = async (path, body) => (await handleCoder(new Request("https://coder.gofarther.dev/api/coder/" + path, { method: body ? "POST" : "GET", ...(body ? { body: JSON.stringify(body) } : {}), headers: { Authorization: "Bearer ok", "content-type": "application/json" } }), env, {}, deps)).json();
  await go("gloopy"); const Q = "projects/gloopy-main/", key = "coder/u1/gloopy-main/meta.json", grant = "tool:t_codes:" + "a".repeat(32), step = "Use the sign-in code github.com emailed you";
  const answer = async (decision) => { m.set(key, JSON.stringify({ ...JSON.parse(m.get(key)), status: "idle", waiting: "approval", denied: [], pending: { kind: "approval", id: "ap1", step, site: SITE, tool: { key: "t_codes", grant } } })); return (await go(Q + "approve", { id: "ap1", decision })).project; }, row = async () => (await go(Q + "permissions")).permissions.t_codes;
  assert.equal(await row(), "ask");
  let d = await answer("deny"); assert.match(d.note, /use sign_in with code_ref again now[\s\S]*private card/); assert.doesNotMatch(d.note, /another way/); assert.deepEqual(d.denied, [step]);
  d = await answer("once"); assert.equal(d.grant, grant); assert.equal(await row(), "ask"); await answer("always"); assert.equal(await row(), "allow");
  // Email a watch reads, and a webhook passes on, by the same row.
  m.set("coder/u1/gloopy/permissions.json", "{}"); assert.doesNotMatch(await withoutCodes(bucket, "u1", JSON.stringify(mail())), /482913/); m.set("coder/u1/gloopy/permissions.json", '{"t_codes":"allow"}'); assert.match(await withoutCodes(bucket, "u1", JSON.stringify(mail())), /482913/);
  // A team's least for the row holds over a member's own choice, on what Mate may do and on what it reads.
  const place = "0a1b2c3d-4e5f-8abc-9abc-0a1b2c3d4e5f"; assert.ok(isPlace(place)); assert.ok(await setSharedPerm(bucket, teamOf(place), "t_codes", "deny")); assert.equal((await permsHere(bucket, place, { t_codes: "allow" })).t_codes, "deny"); m.set("coder/" + place + "/gloopy/permissions.json", '{"t_codes":"allow"}'); assert.doesNotMatch(await withoutCodes(bucket, place, JSON.stringify(mail())), /482913/);
  await setSharedPerm(bucket, teamOf(place), "t_codes", "ask"); assert.deepEqual([(await permsHere(bucket, place, { t_codes: "allow" })).t_codes, (await permsHere(bucket, place, { t_codes: "deny" })).t_codes], ["ask", "deny"]);
});

const require = createRequire(import.meta.url), here = dirname(fileURLToPath(import.meta.url));
const pw = (() => { for (const p of [join(here, ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
test("CD13 the page: the row under saved logins, on Ask, and a press is kept; on a computer and on a phone", { skip: pw ? false : "no browser here" }, async () => {
  const b = await require(pw).chromium.launch(), shots = process.env.CODES_SHOTS || ""; if (shots) mkdirSync(shots, { recursive: true });
  try {
    for (const [name, o] of [["site-1280", { w: 1280, h: 900 }], ["phone", { w: 390, h: 844 }]]) {
      const x = await matePage(b, o), { p } = x; try {
      await p.setViewportSize({ width: o.w, height: o.h }); await p.evaluate(() => document.querySelector("#glsPerm").click()); await p.waitForSelector('[name="t_codes"]', { state: "attached" });
      const names = await p.$$eval(".gls-perm input[value=ask]", (l) => l.map((i) => i.name)); assert.equal(names[names.indexOf("login") + 1], "t_codes");
      assert.equal(await p.isChecked('[name="t_codes"][value="ask"]'), true); const row = p.locator("li", { has: p.locator('[name="t_codes"]') }); assert.equal(await row.isVisible(), true, "every row shows"); assert.match((await row.locator("b, small").allTextContents()).join(" "), /Get sign-in codes from email\s+Using a code a site emails you, to finish signing in/);
      await row.evaluate((e) => e.scrollIntoView({ block: "center" })); if (shots) { await p.waitForTimeout(500); await p.screenshot({ path: join(shots, name + ".png") }); }
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "it fits");
      await p.click('.gls-perm label:has([name="t_codes"][value="deny"])'); await p.waitForFunction(() => { const i = document.querySelector('[name="t_codes"][value="deny"]'); return i.checked && !i.closest("fieldset").disabled; }); assert.ok(x.r.pageAsks.some((q) => /^POST .*\/permissions/.test(q)));
      } finally { await x.end(); }
    }
  } finally { await b.close(); }
});
