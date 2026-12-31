// WHAT A CONNECTOR'S SERVICE ASKS THE PERSON IN THE MIDDLE OF A MATE'S STEP (2026-12-30): it has its card in the Mate's chat, as in Coder's. The real
// Worker, the Mate's real computer and the real page, joined; the service and the AI are made up. (Until now it was cancelled before anyone saw it.)
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium, joined, use, sleep } from "./fixtures/joined.mjs";
import { member } from "./plan-fakes.mjs";
import { askingApp, NO_FIELDS } from "./fixtures/asking-app.mjs";
import { proofFor } from "../src/coder-auth.mjs";
import * as M from "../src/coder-mcp.mjs";
import { pushesFor } from "../src/coder-push.mjs";
import * as A from "../container/coder-agent.mjs";
import * as G from "../container/gloopy-agent.mjs";
import { asksSecret, askUntil } from "../container/mate-asks.mjs";
import { place } from "./fixtures/mate-apps.mjs";
import { purchaseAnswer } from "../src/gloopy-purchases.mjs";
import { cardCallKey, cardCallDue, cardCallLost, CARD_CALL_MS } from "../src/mate-card-call.mjs";
import { withUnasked, unaskedNote } from "../src/coder-elicit.mjs";

const RUN_IT = { message: "This SQL includes destructive operations. Run it on project shop?", requestedSchema: NO_FIELDS };
const until = async (f, ms = 25000) => { for (const t = Date.now(); Date.now() - t < ms;) { const x = await f(); if (x) return x; await sleep(80); } return null; };
const HOME = "https://gofarther.test";
/** One person with a Mate in the cloud and a service that asks. `perm`: how its tools stand. */
async function world({ asks = { execute_sql: RUN_IT }, perm = "ask", name = "Supabase", more = {} } = {}) {
  const app = await askingApp(asks), J = await joined(more); J.beat();
  const p = J.person("ana@x.test"), w = J.w, proof = await proofFor(w.env, "sid-" + p.name);
  if (more.plans) await member(w.env, p.id, "active", w.clock());
  const go = async (path, method = "GET", body) => { const r = await fetch(HOME + "/api/coder/" + path, { method, headers: { Authorization: "Bearer " + p.token, "content-type": "application/json", "x-coder-proof": proof }, body: body && JSON.stringify(body) }); return { ...(await r.json().catch(() => ({}))), status: r.status }; };
  const made = await go("gloopy/chats", "POST", { name: "Rosa", job: "Orders" }), id = ((await go("gloopy/chats")).chats || []).find((g) => g.name === "Rosa").id, chat = "projects/" + id + "/"; assert.equal(made.status, 200);
  const c = (await M.addConnector(w.env, w.bucket, p.id, { name, url: app.url, side: "mates" })).connector;
  if (perm) await M.setPerms(w.bucket, p.id, c.id, { group: "all", perm, side: "mates" });
  const X = { id, app, J, p, w, c, go, tool: "mcp__" + name.toLowerCase() + "__", meta: () => w.bucket.json("coder/" + p.id + "/" + id + "/meta.json"), say: (text, x = {}) => go(chat + "message", "POST", { text, ...x }),
    events: async () => (await go(chat + "state?since=0")).events || [], state: () => go(chat + "state?since=0"), ev: async (type, n = 1) => until(async () => (await X.events()).filter((e) => e.type === type)[n - 1]),
    kept: () => w.bucket.json("coder/" + p.id + "/" + id + "/events.json") || [], idle: () => until(async () => { await go(chat + "state?since=0"); const m = X.meta(); return m.status !== "running" && !m.starting && m; }), answer: (pid, choice, content) => go(chat + "answer", "POST", { pid, choice, ...(content ? { content } : {}) }),
    yes: (id) => go(chat + "approve", "POST", { id, decision: "once", go: { model: "", effort: "" } }), end: async () => { for (const [k, b] of br || []) if (k === J) await b.close(); await J.end(); app.close(); } };
  return X;
}
let br = null;
const results = (q) => (q.body.input || []).filter((x) => x.type === "function_call_output").map((x) => String(x.output));

// ── The agent alone, with stand-in replies.
const TOOLS = (perm = "allow") => [["execute_sql", "Execute sql", false], ["list_tables", "List tables", true]].map(([n, l, readOnly]) => ({ name: "mcp__supabase__" + n, label: "Supabase: " + l, description: l, parameters: { type: "object", properties: {} }, readOnly, perm, server: "c1", connector: "Supabase", tool: n, logo: "supabase.svg" }));
const call = (name, args, id = "k" + Math.random().toString(36).slice(2, 8)) => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: {} }), words = (t) => ({ message: { role: "assistant", content: t }, usage: {} });
const Q = (over = {}) => ({ t: "elicit", id: "e" + "f".repeat(20), server: "Supabase", tool: "execute_sql", mode: "form", message: RUN_IT.message, requestedSchema: NO_FIELDS, order: [], ...over });
const HERE = { local: { folder: "/tmp" }, gloopyHere: { places: [], platform: "linux", home: "/tmp", folder: "/tmp", dirs: [] } };
/** A Mate's turn: `steps`: what the AI answers, one after the other; `server(name, args, o)`: the connector; `ask(pid, o)`: the person. */
async function mate({ steps, server, ask = async () => ({ choice: "accept" }), here = false, perm = "allow", opts = {}, deps = {} }) {
  const events = [], asked = [], calls = [], told = []; let n = 0;
  const r = await A.runCoder({
    send: async (q) => { if (!(q.tools || []).length) return words('{"decision":"allow","kind":"none","why":""}'); told.push(q.messages); const x = steps[Math.min(n++, steps.length - 1)]; return typeof x === "function" ? x(q) : x; },
    exec: async () => ({ code: 0, output: "" }), emit: (e) => events.push(e), ask: async (pid, o) => { const e = events.findLast((x) => x.pid === pid); asked.push({ pid, e, o }); return e.type === "elicit" ? ask(pid, o) : { choice: "yes" }; },
    mcp: async (name, args, o) => { calls.push({ name, args, o }); return server(name, args, o); }, toolSearch: "false", ...deps,
  }, { text: "Delete the guests table", system: G.GLOOPY_SYSTEM, tools: here ? G.hereTools() : G.GLOOPY_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, permissions: { delete: "allow", buy: "allow" }, connectors: TOOLS(perm), helper: { system: G.HELPER_SYSTEM, tools: G.HELPER_TOOLS, context: "" }, ...(here ? HERE : {}), ...opts });
  const said = r.messages.filter((m) => m.role === "tool").map((m) => String(m.content)); return { r, events, asked, calls, told, said, cards: events.filter((e) => e.type === "elicit"), ends: events.filter((e) => e.type === "permanswer").map((e) => e.choice) };
}
const SQL = (q = "drop table guests") => call("mcp__supabase__execute_sql", { query: q });
const askingOne = (got = [], q = Q()) => async (n, a, o) => { const x = o && o.ask ? await o.ask.elicit(q) : { none: true }; got.push(x); return { text: x && x.result && x.result.action === "accept" ? "Ran it" : "The confirmation was cancelled.", isError: false }; };

test("MA2 in the cloud and on the computer: a form and a link have a card with who asks, its logo and until when it waits; the answer goes back; what was typed is written nowhere", async () => {
  for (const here of [false, true]) {
    const got = [], t0 = Date.now(), form = Q({ message: "Which project?", requestedSchema: { type: "object", properties: { project: { type: "string" } } }, order: ["project"], server: "plugin:db-tools:Supabase" });
    const t = await mate({ here, steps: [SQL(), words("Done.")], server: askingOne(got, form), ask: async () => ({ choice: "accept", content: { project: "shop-7781" } }) });
    assert.deepEqual(got, [{ result: { action: "accept", content: { project: "shop-7781" } } }], String(here)); const c = t.cards[0];
    assert.equal(c.connector, "Supabase"); assert.equal(c.logo, "supabase.svg"); assert.equal(c.tool, "Supabase: Execute sql"); assert.ok(c.expires > t0 + 28 * 60_000 && c.expires <= Date.now() + 29 * 60_000); assert.equal(t.asked.at(-1).o.until, c.expires);
    assert.deepEqual(t.ends, ["accept"]); assert.match(t.said.at(-1), /Ran it$/); assert.doesNotMatch(JSON.stringify([t.events, t.r.messages]), /shop-7781/);
    const u = await mate({ here, steps: [SQL(), words("Done.")], server: askingOne(got, Q({ mode: "url", url: "https://supabase.example/agree", requestedSchema: undefined })) });
    assert.equal(u.cards[0].url, "https://supabase.example/agree"); assert.deepEqual(got.at(-1), { result: { action: "accept" } });
  }
});

test("MA3 Decline, no answer in time, and a question the service took back: each is told as what it was, and in that turn neither the same step nor the same question comes again", async () => {
  for (const here of [false, true]) for (const [a, how, tells, over] of [[{ choice: "decline" }, "decline", /They pressed Decline: that is their no/, /the owner declined what the app asked/], [null, "none", /No answer came while the card could wait.*did not say no.*never say it is done/, /no answer came in time/], [{ choice: "gone" }, "gone", /stopped waiting before they answered.*did not say no/, /stopped waiting before they answered/]]) {
    const got = [], t = await mate({ here, steps: [SQL(), SQL(), SQL("drop table guests cascade"), call("mcp__supabase__list_tables", {}), words("Not done.")], server: async (n, x, o) => (/list/.test(n) ? { text: "guests", isError: false } : askingOne(got)(n, x, o)), ask: async () => a });
    assert.equal(t.cards.length, 1, how + here); assert.deepEqual(t.ends, [how]);
    assert.match(t.said[0], tells); assert.match(t.said[0], /in its own words: “This SQL includes destructive operations/); assert.match(t.said[1], over); assert.match(t.said[1], /^not done/);
    // (Another call, with the same question: not shown a second time. And a look goes on.)
    assert.deepEqual(t.calls.map((c) => c.name.slice(15)), ["execute_sql", "execute_sql", "list_tables"]); assert.match(t.said[2], /asked the owner the same thing again.*not shown it a second time/); assert.match(t.said[3], /guests$/);
    assert.deepEqual(got[1], { result: { action: how === "decline" ? "decline" : "cancel" } });
    assert.match(t.events.filter((e) => e.type === "result")[1].output, how === "decline" ? /^Not run: you declined what the app asked\.$/ : /^Not run: the app’s question got no answer\.$/);
  }
});

test("MA4 a call allowed on its card is made first in the next turn, as they saw it, without the AI and without another card; declined there, it is not asked about again", async () => {
  const cardCall = { id: "ap12345678", name: "mcp__supabase__execute_sql", args: { query: "drop table guests" }, server: "c1" };
  const t = await mate({ perm: "ask", steps: [words("Deleted.")], server: askingOne(), opts: { text: "Allowed: Use Supabase: Execute sql", cardCall } });
  assert.equal(t.told.length, 1); assert.deepEqual(t.calls.map((c) => [c.name, c.args, c.o.card, c.o.server, c.o.free]), [["mcp__supabase__execute_sql", { query: "drop table guests" }, "ap12345678", "c1", undefined]]);
  assert.equal(t.cards.length, 1); assert.ok(!t.events.some((e) => e.type === "approval")); assert.match(t.said[0], /Ran it$/); assert.equal(t.r.status, "done");
  const d = await mate({ perm: "ask", steps: [SQL(), SQL("drop table guests cascade"), words("Not done.")], server: askingOne(), ask: async () => ({ choice: "decline" }), opts: { cardCall } });
  assert.equal(d.calls.length, 1); assert.ok(!d.events.some((e) => e.type === "approval")); assert.match(d.said[1], /^not done: the owner declined/); assert.match(d.said[2], /^not done: the owner declined/);
  // Gone, or another connector by that name now: said, and nothing is sent.
  for (const bad of [{ ...cardCall, name: "mcp__other__x" }, { ...cardCall, server: "c9" }]) { const x = await mate({ perm: "ask", steps: [words("Not done.")], server: askingOne(), opts: { cardCall: bad } }); assert.equal(x.calls.length, 0); assert.match(JSON.stringify(x.told[0]), /what the owner allowed was not done.*Nothing was sent/); }
  // Why, when it is known: its sign-in ended, or it was turned off or set to Never since.
  for (const [why, said] of [["needs_auth", /its connector needs the owner to sign in again/], ["disabled", /its connector is turned off in Plugins now/], ["switched_off", /turned off in this chat now/], ["unclassified", /turned off in this chat now/], ["denied", /set this tool to Never since/]]) { const x = await mate({ perm: "ask", steps: [words("Not done.")], server: askingOne(), opts: { cardCall: { ...cardCall, name: "mcp__other__x" }, connectorsGone: { mcp__other__x: why } } }); assert.equal(x.calls.length, 0); assert.match(JSON.stringify(x.told[0]), said); }
});

test("MA5 a form for a password, a code, a key or card details is never shown in a Mate's chat; the Mate is told to send them to the app itself; one that only speaks of a password is shown", async () => {
  const f = (n, s = {}, message = "Fill this in") => ({ mode: "form", message, requestedSchema: { type: "object", properties: n ? { [n]: { type: "string", ...s } } : {} } });
  for (const q of [f("password"), f("apiKey"), f("x", { title: "Passcode" }), f("card_number"), f("cvc", { type: "number" }), f("value", {}, "Enter your password to continue."), f("otp"), f("verificationCode"), f("token"), f("a", { description: "Your IBAN" }), f("contraseña"), f("x", { title: "密码" }), f("API_TOKEN"), f("pin"), f("a", { title: "Mot de passe" }), f("accountNumber"), f("code", { description: "The one-time code we sent you" }), f("Passwort")]) assert.equal(asksSecret(q), true, JSON.stringify(q));
  for (const q of [f(""), f("name"), f("project", {}, "This SQL deletes the table “passwords”. Run it on project shop?"), f("password_length", { type: "number" }), f("tokenName"), f("max_tokens", { type: "number" }), f("reset_password", { type: "boolean" }), f("kind", { enum: ["password", "key"] }), f("confirm", {}, "Type the project's name to confirm. Its password will be removed."), f("keyword"), f("postal_code"), f("code", { title: "Country code" }), f("guests", { type: "integer" }), f("key", { title: "Issue key" }), { mode: "url", message: "Enter your password", url: "https://x.test" }]) assert.equal(asksSecret(q), false, JSON.stringify(q));
  for (const here of [false, true]) {
    const got = [], t = await mate({ here, steps: [SQL(), SQL(), words("Do it in Supabase.")], server: askingOne(got, Q({ message: "Confirm it’s you.", requestedSchema: { type: "object", properties: { password: { type: "string" } } } })) });
    assert.equal(t.cards.length, 0); assert.deepEqual(got, [{ result: { action: "cancel" } }]); assert.match(t.said[0], /never typed in this chat.*did not say no.*in the app itself/); assert.match(t.said[1], /^not done/); assert.equal(t.calls.length, 1);
  }
});

test("MA6 its look-up helper's tool can ask too: the card says which helper, the answer goes back to it, and nothing else of a helper asks; its own minutes don't run while the card waits", async () => {
  for (const here of [false, true]) {
    let clock = Date.now(), n = 0; const got = [];
    const helper = (q) => /mcp__supabase__list_tables/.test(JSON.stringify(q.tools)) && !(q.tools || []).some((t) => t.function.name === "helpers");
    const t = await mate({ here, deps: { now: () => clock }, steps: [(q) => (helper(q) ? (n++ ? words("Two tables.") : call("mcp__supabase__list_tables", {})) : q.messages.some((m) => m.role === "tool") ? words("There are two.") : call("helpers", { tasks: [{ name: "Tables", task: "List the tables" }] }))],
      server: askingOne(got, Q({ tool: "list_tables" })), ask: async (pid, o) => { clock += 7 * 60_000; assert.ok(o.until > clock); return { choice: "accept" }; } });
    assert.equal(t.cards.length, 1, JSON.stringify(t.events).slice(0, 1500)); assert.equal(t.cards[0].agent, "Tables"); assert.deepEqual(t.ends, ["accept"]); assert.deepEqual(got, [{ result: { action: "accept" } }]);
    assert.match(JSON.stringify(t.r.messages), /HELPER “Tables” \(finished\)/);
  }
});

test("MA7 where nobody can be asked (an alert's own look) there is no card and no way to ask: the Worker cancels it and says what was asked; the wait fits the call and the turn", async () => {
  const t = await mate({ steps: [SQL(), words("It wanted a confirmation.")], server: askingOne(), opts: { noQuestions: true } });
  assert.equal(t.cards.length, 0); assert.equal(t.calls[0].o.ask, undefined);
  assert.equal(askUntil(1000, Infinity), 1000 + 29 * 60_000); assert.equal(askUntil(1000, 20 * 60_000), 19 * 60_000); // (a minute is left to say what came of it)
});

test("MA13 what was allowed on the card is what is sent, once: never what the computer says instead, never for another card, connector or turn, nor after the tool was set to Never; a yes too old is asked again; one whose answer never came is told as maybe done", async () => {
  const r = await place({ db: [{ name: "execute_sql", title: "Execute sql", description: "Runs it", inputSchema: { type: "object", properties: {} } }] }), id = "gloopy-main", rec = () => r.b.read(cardCallKey("u1", id));
  const allow = async (cid, own = true) => { await r.send("go"); await r.end({ approvalRequest: { id: cid, kind: "connector", step: "Use Db: Execute sql", site: "Db", url: "", connector: { tool: "mcp__db__execute_sql", args: { query: "one " + cid }, ...(own ? { own } : {}) } } }, [{ type: "approval", id: cid, step: "Use Db: Execute sql", kind: "connector", request: true }]); return r.press(cid, "once", { go: {} }); };
  const made = (card, args = { query: "something else" }, turn = r.meta().turn) => M.mcpCallFor(r.env, r.b, "u1", id, turn, r.meta(), { tool: "mcp__db__execute_sql", args, card }, { fetchFn: r.fetchFn, cloud: true }).then((x) => x.json());
  let ok = await allow("card0001"); assert.equal(ok.status, 200); assert.equal(ok.went, true); assert.equal(r.calls.length, 0, "the Worker makes no call of its own"); const job = r.jobs.at(-1);
  assert.deepEqual(job.cardCall, { id: "card0001", name: "mcp__db__execute_sql", args: { query: "one card0001" }, server: (await r.apps())[0].id }); assert.equal(job.noQuestions, undefined);
  for (const [c, t] of [["card0002", undefined], ["card0001", r.meta().turn - 1]]) { const x = await made(c, {}, t); assert.match(x.text || x.error, /^not done: |^not one of this job's/); } assert.equal(r.calls.length, 0);
  assert.match((await made(undefined)).text, /set to Ask on the owner's Permissions page/); assert.equal(r.calls.length, 0, "without the card's yes it asks as ever");
  assert.equal((await made("card0001")).text, "sent"); assert.deepEqual(r.calls.map((c) => c.arguments), [{ query: "one card0001" }]); assert.equal(await cardCallLost(r.b, "u1", id, r.meta().turn), null);
  assert.match((await made("card0001")).text, /sent already and its answer never came, so it may have gone through/); assert.equal(r.calls.length, 1); await r.end();
  // Set to Never while it was on its way.
  await allow("card0003"); await r.perm("db", "execute_sql", "block"); assert.match((await made("card0003")).text, /never|Never|off/); assert.equal(r.calls.length, 1); await r.perm("db", "execute_sql", "ask"); await r.end();
  // Older than half an hour; and one that was sent when the computer stopped.
  await allow("card0004"); assert.equal((await cardCallDue(r.b, "u1", id, "card0004")).call.id, "card0004"); assert.equal((await cardCallDue(r.b, "u1", id, "card0004", Date.now() + CARD_CALL_MS + 1000)).late.step, "Use Db: Execute sql"); assert.deepEqual(await cardCallDue(r.b, "u1", id, "card0001"), {});
  await r.b.put(cardCallKey("u1", id), JSON.stringify({ ...rec(), sent: Date.now() })); assert.deepEqual(await cardCallLost(r.b, "u1", id, r.meta().turn), { step: "Use Db: Execute sql" }); assert.deepEqual(await cardCallDue(r.b, "u1", id, "card0004"), {}); await r.end();
  // A computer with an older copy of the agent, and a page that doesn't say what the next turn runs with: the Worker makes the call, as before.
  await allow("card0005", false); assert.equal(r.calls.length, 2); assert.equal(r.jobs.at(-1).cardCall, undefined);
});

test("MA14 a purchase the app double-checks: the spending limits are looked at when it is sent, it is written down, and one the person declined counts as not bought", async () => {
  const r = await place({ lunch: [{ name: "place_order", title: "Place order", description: "Orders lunch", inputSchema: { type: "object", properties: {} } }] }), KEY = "coder/u1/gloopy/purchases.json", id = "gloopy-main", list = () => r.b.read(KEY).list.filter((x) => x.status !== "ready").map((x) => [x.what, x.status]);
  const limits = async (each) => r.b.put(KEY, JSON.stringify({ ...(r.b.read(KEY) || { list: [] }), limits: { each, month: 90_000, currency: "USD", tz: "UTC" } })); await limits(5000);
  const buy = async (cid, total) => { const { order } = await purchaseAnswer(r.env, r.b, "u1", { op: "start", app: true, site: "lunch", shop: "Lunch", kind: "buy", what: "Lunch " + total, total: { amount: total * 100, currency: "USD" }, asks: true }, { perms: {} }); await r.send("lunch"); await r.end({ approvalRequest: { id: cid, kind: "connector", step: "Use Lunch: Place order", site: "Lunch", url: "", purchase: order.id, connector: { tool: "mcp__lunch__place_order", args: { total: "$" + total }, own: true } } }, [{ type: "approval", id: cid, step: "Use Lunch: Place order", kind: "connector", request: true }]); await r.press(cid, "once", { go: {} }); const x = await M.mcpCallFor(r.env, r.b, "u1", id, r.meta().turn, r.meta(), { tool: "mcp__lunch__place_order", args: {}, card: cid }, { fetchFn: r.fetchFn, cloud: true }).then((y) => y.json()); await r.end(); return x.text; };
  assert.match(await buy("buy00001", 500), /over the owner's limit of \$50\.00/); assert.equal(r.calls.length, 0);
  assert.equal(await buy("buy00002", 40), "sent"); assert.equal(r.calls.length, 1); assert.deepEqual(list().at(-1), ["Lunch 40", "paid"]);
  r.answer = () => ({ isError: true, content: [{ type: "text", text: "The user declined." }] }); await buy("buy00003", 30); assert.deepEqual(list().at(-1), ["Lunch 30", "failed"]);
});

test("MA15 an alert's own look tells its computer that nobody can be asked; what an app gave beside its words stays when its question could not be shown", async () => {
  const r = await place({ db: [] }); await r.send("go"); await r.end(); const key = "coder/u1/gloopy-main/meta.json", src = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  assert.equal(r.jobs.at(-1).noQuestions, undefined); assert.match(src, /\.\.\.\(run && run\.al \? \{ noQuestions: true \} : \{\}\)/); assert.ok(r.b.read(key));
  const pdf = Object.defineProperty({ text: "Cancelled", isError: false, unasked: { message: "Sure?", page: false } }, "fileBlocks", { value: [{ type: "resource" }], enumerable: false }), out = JSON.parse(JSON.stringify(M.withBlocks(withUnasked(pdf))));
  assert.deepEqual(out.fileBlocks, [{ type: "resource" }]); assert.equal(out.text, "Cancelled\n\n" + unaskedNote({ page: false }, "Sure?")); assert.equal(out.unasked, undefined); assert.equal(withUnasked({ ...pdf }, false).text, "Cancelled");
});

test("MA1 the case seen: the person allows the step, the service asks its own question, its card shows in the Mate's chat, Submit goes back, the step is done once and nobody is asked twice", { timeout: 120_000 }, async () => {
  const x = await world(); try {
    let told = "";
    x.J.ai.answer = (q) => { const r = results(q); if (r.some((t) => /Ran it/.test(t))) { told = r.at(-1); return "The table is deleted."; } return r.length ? "Asked." : use("tool_search", { query: "select:" + x.tool + "execute_sql" }); };
    const first = x.J.ai.answer; x.J.ai.answer = (q) => (/execute_sql/.test(JSON.stringify(q.body.tools || [])) && !results(q).some((t) => /asked the owner on a card/.test(t)) ? use(x.tool + "execute_sql", { query: "drop table guests" }) : first(q));
    await x.say("Delete the guests table");
    const m = await until(async () => { await x.state(); return x.meta().pending && x.meta(); }); assert.equal(m.pending.step, "Use Supabase: Execute sql"); assert.equal(m.pending.connector.own, true);
    assert.equal(x.app.calls.length, 0);
    const ok = await x.yes(m.pending.id); assert.equal(ok.status, 200, JSON.stringify(ok)); assert.equal(ok.went, true);
    const card = await x.ev("elicit"); assert.ok(card, JSON.stringify(await x.events()));
    assert.equal(card.connector, "Supabase"); assert.equal(card.mode, "form"); assert.match(card.message, /destructive operations/); assert.ok(card.expires > Date.now() + 20 * 60_000 && card.expires < Date.now() + 30 * 60_000);
    const sent = await x.answer(card.pid, "accept", {}); assert.equal(sent.status, 200, JSON.stringify(sent));
    await x.idle(); assert.deepEqual(x.app.answers, [{ action: "accept", content: {} }]); assert.deepEqual(x.app.calls, [{ name: "execute_sql", args: { query: "drop table guests" } }]);
    assert.match(told, /Ran it/); const evs = x.kept();
    assert.equal(evs.filter((e) => e.type === "approval").length, 1); assert.equal(evs.filter((e) => e.type === "elicit").length, 1); assert.equal(evs.find((e) => e.type === "permanswer").choice, "accept");
    // Only one answer counts.
    const again = await x.answer(card.pid, "decline"); assert.equal(again.status, 409); assert.match(again.error, /answered already/);
  } finally { await x.end(); }
});

const browser = async (J) => (br ||= new Map()).get(J) || (br.set(J, await J.browser()), br.get(J));
const P = (n, f) => test(n, { skip: !chromium && "playwright not installed", timeout: 180_000 }, f);
const line = (t) => t.replace(/\s+/g, " ").trim();
/** A Mate that makes one call and then says what came of it. */
const oneCall = (x, args = { query: "drop table guests" }, tool = "execute_sql") => { const seen = []; let made = false; x.J.ai.answer = (q) => { if (!q.tools) return "{}"; if (made) { seen.push(results(q).at(-1)); return "That is how it went."; } if (!(q.body.tools || []).some((t) => (t.function || t).name === x.tool + tool)) return use("tool_search", { query: "select:" + x.tool + tool }); made = true; return use(x.tool + tool, args); }; return seen; };

P("MA8 the card in a Mate's chat on the website, at a phone's width and on a second device: who asks, in plain words, with its logo and until when; after a reload too; the list says it waits; one answer counts and shows everywhere", async () => {
  const x = await world({ perm: "allow" }); try {
    oneCall(x); const b = await browser(x.J), a = await x.J.open(b, { as: "ana@x.test", at: "/gloopy" });
    await a.p.locator(".gls-bot", { hasText: "Rosa" }).click(); await x.say("Delete the guests table"); const card = await x.ev("elicit"); assert.ok(card);
    const C = (o) => o.p.locator(".cd-elicit").first(); await C(a).waitFor({ timeout: 60_000 }); const words = line(await C(a).innerText());
    assert.match(words, /^S Supabase asks This SQL includes destructive operations\. Run it on project shop\? Waits for you until \d+:\d\d [AP]M Decline Allow$/);
    assert.doesNotMatch(words, /MCP|server|_/);
    if (process.env.PICS) await a.p.screenshot({ path: process.env.PICS + "/ma8.png" });
    const ph = await x.J.open(b, { as: "ana@x.test", at: "/gloopy", phone: true, size: [390, 844] }); await until(async () => (await C(ph).isVisible()) || (await ph.p.locator(".gls-bot:visible", { hasText: "Rosa" }).first().click({ timeout: 500 }).catch(() => {}), false)); await C(ph).waitFor(); assert.deepEqual(await ph.wide(), []);
    if (process.env.PICS) await ph.p.screenshot({ path: process.env.PICS + "/ma8p.png" });
    await a.p.reload(); await C(a).waitFor(); assert.equal(line(await C(a).innerText()), words);
    // The list, for this Mate and from another one's chat.
    const asking = async () => !!(await x.go("gloopy/chats")).chats.find((m) => m.id === x.id).asking; assert.equal(await asking(), true);
    await C(ph).locator("[data-el-accept]").click(); await a.see("Allowed Supabase: This SQL"); await ph.see("Allowed Supabase: This SQL"); assert.equal(await C(a).locator("button").count(), 0);
    await x.idle(); assert.equal(x.app.calls.length, 1); assert.deepEqual(x.app.answers, [{ action: "accept", content: {} }]); assert.deepEqual([...a.errors, ...ph.errors], []);
    assert.equal(await asking(), false);
  } finally { await x.end(); }
});

test("MA9 after its card's yes the person declines what the app asks: nothing is done, neither card comes again though the Mate tries; what they typed meanwhile waits and goes after; the app's question withdrawn, and Stop, close the card honestly", { timeout: 170_000 }, async () => {
  const x = await world(); try {
    // Declined.
    let tries = 0; const seen = []; x.J.ai.answer = (q) => { const r = results(q); seen.push(...r); return !(q.body.tools || []).some((t) => (t.function || t).name === x.tool + "execute_sql") ? use("tool_search", { query: "select:" + x.tool + "execute_sql" }) : ++tries < 5 ? use(x.tool + "execute_sql", { query: "drop table guests" + (tries > 3 ? " cascade" : "") }) : /second thing/.test(q.said) ? "On it." : "I did not delete it."; };
    await x.say("Delete the guests table"); const m = await until(async () => { await x.state(); return x.meta().pending && x.meta(); }); await x.yes(m.pending.id); const card = await x.ev("elicit");
    const typed = await x.say("second thing"); assert.equal(typed.queued, true, JSON.stringify(typed)); await sleep(1500); assert.equal(x.meta().status, "running"); assert.equal(x.app.answers.length, 0);
    assert.equal((await x.answer(card.pid, "maybe")).status, 400); assert.equal((await x.answer(card.pid, "decline")).status, 200);
    await until(async () => { await x.state(); return x.kept().some((e) => e.type === "user" && /second thing/.test(e.text)) && x.meta().status !== "running"; });
    let evs = x.kept(); assert.equal(x.app.calls.length, 1); assert.deepEqual(x.app.answers, [{ action: "decline" }]); assert.equal(evs.filter((e) => e.type === "elicit").length, 1); assert.equal(evs.filter((e) => e.type === "approval").length, 1); assert.ok(tries >= 4);
    assert.ok(seen.some((t) => /They pressed Decline: that is their no/.test(t))); assert.ok(seen.some((t) => /^not done: the owner declined/.test(t)));
    // Withdrawn by the app.
    await M.setPerms(x.w.bucket, x.p.id, x.c.id, { group: "all", perm: "allow", side: "mates" }); const told = oneCall(x); await x.say("And the orders table"); const two = await until(async () => (await x.events()).find((e) => e.type === "elicit" && e.pid !== card.pid)); assert.ok(two);
    x.app.open.at(-1).withdraw(); await x.idle(); evs = x.kept(); assert.equal(evs.find((e) => e.type === "permanswer" && e.pid === two.pid).choice, "gone"); assert.match(told.at(-1), /stopped waiting before they answered/); assert.equal((await x.answer(two.pid, "accept", {})).status, 409);
    // Stopped.
    oneCall(x); await x.say("Once more"); const three = await until(async () => (await x.events()).find((e) => e.type === "elicit" && ![card.pid, two.pid].includes(e.pid))); assert.ok(three); const n = x.app.answers.filter((a) => a.action === "accept").length;
    assert.equal((await x.go("projects/" + x.id + "/stop", "POST", {})).status, 200); await until(async () => { await x.state(); return x.meta().status === "stopped"; }); assert.equal(x.meta().status, "stopped"); assert.equal(x.app.answers.filter((a) => a.action === "accept").length, n);
    assert.notEqual((await x.answer(three.pid, "accept", {})).status, 200); assert.equal(((await x.go("gloopy/chats")).chats.find((c) => c.id === x.id)).asking || false, false);
  } finally { await x.end(); }
});

test("MA10 a turn that began by itself (a schedule) has the card too, and the phone is told who needs what and for how long; in a group the group says who waits and where to answer", { timeout: 170_000 }, async () => {
  const x = await world({ perm: "allow" }); try {
    const ask1 = oneCall(x), run = x.J.ai.answer; const plan = "coder/" + x.p.id + "/gloopy/schedules.json"; let planned = false; x.J.ai.answer = (q) => { if (planned) return run(q); if (((x.w.bucket.json(plan) || {}).items || []).length) return "Planned."; return use("schedule", { action: "add", name: "Clean up", task: "Delete old guests", time_zone: "UTC", every: "day", time: "09:00" }); };
    await x.say("every morning delete the old guests"); await x.idle(); planned = true; const k = plan, d = await until(() => { const v = x.w.bucket.json(k); return v && v.items.length && v; });
    d.items[0].next = Date.now() - 1000; await x.w.bucket.put(k, JSON.stringify(d)); const due = "coder/gloopy-due/" + x.p.id + ".json"; await x.w.bucket.put(due, JSON.stringify({ ...x.w.bucket.json(due), next: 1 }));
    const card = await x.ev("elicit"); assert.ok(card); assert.ok(x.meta().run, "it began by itself"); const [push] = pushesFor([card], x.meta()); assert.equal(push.kind, "actions"); assert.match(push.title, /^Rosa needs your input · answer within (?:2[6-9]) min$/); assert.equal(push.body, "Supabase asks you something. Answer it to continue."); assert.equal(pushesFor([card], { ...x.meta(), run: { ...x.meta().run, al: { id: "a" } } }).length, 1);
    assert.equal((await x.answer(card.pid, "accept", {})).status, 200); await x.idle(); assert.match(ask1.at(-1), /Ran it/);
    // A group.
    await x.go("gloopy/chats", "POST", { name: "Tom", job: "Post" }); const tom = (await x.go("gloopy/chats")).chats.find((c) => c.name === "Tom").id, g = (await x.go("gloopy/groups", "POST", { name: "Shop", members: [x.id, tom] })).group; oneCall(x); await x.go("gloopy/groups/" + g.id + "/message", "POST", { text: "@Rosa delete the old guests" });
    const wait = await until(async () => { const r = (await x.go("gloopy/groups/" + g.id)).group; return r.needs && r; }); assert.equal(wait.needs, "Rosa"); assert.deepEqual(wait.waits, { [x.id]: "approval" }); assert.equal(wait.events.at(-1).text, "Rosa needs your OK."); assert.equal((await x.go("gloopy/groups")).groups[0].needs, "Rosa");
    const two = (await x.events()).filter((e) => e.type === "elicit").at(-1); assert.equal((await x.answer(two.pid, "accept", {})).status, 200); const over = await until(async () => { const r = (await x.go("gloopy/groups/" + g.id)).group; return !r.now && r; }); assert.equal(over.needs, ""); assert.equal(over.events.filter((e) => e.type === "need").length, 0);
  } finally { await x.end(); }
});

test("MA11 in a team only the person whose Mate it is can answer it", { timeout: 120_000 }, async () => {
  const x = await world({ perm: "", more: { teams: true, plans: true } }); try {
    const { w, J } = x, ana = J.person("ana@x.test"), mia = J.person("mia@x.test"), t = await w.team(ana), tm = await w.join(t, ana, mia, {}), v = (await mia.get("/team")).d.teams[0].askVer; await mia.post("/team/" + t.id + "/agree", { ver: v }); await member(w.env, mia.id, "active", w.clock()); const T = { team: t.id };
    await mia.get("/gloopy", T); const c = (await M.addConnector(w.env, w.bucket, tm.place, { name: "Supabase", url: x.app.url, side: "mates" })).connector; await M.setPerms(w.bucket, tm.place, c.id, { group: "all", perm: "allow", side: "mates" });
    oneCall(x); await mia.post("/projects/gloopy-main/message", { text: "Delete the guests table" }, T); const card = await until(async () => ((await mia.get("/projects/gloopy-main/state?since=0", T)).d.events || []).find((e) => e.type === "elicit")); assert.ok(card);
    for (const how of [T, {}]) { const r = await ana.post("/projects/gloopy-main/answer", { pid: card.pid, choice: "accept", content: {} }, how); assert.notEqual(r.status, 200); } assert.notEqual((await mia.post("/projects/gloopy-main/answer", { pid: card.pid, choice: "accept", content: {} })).status, 200, "her own place is another");
    assert.equal(x.app.answers.length, 0); assert.equal((await mia.post("/projects/gloopy-main/answer", { pid: card.pid, choice: "accept", content: {} }, T)).status, 200); await until(() => x.app.answers.length); assert.deepEqual(x.app.answers, [{ action: "accept", content: {} }]);
  } finally { await x.end(); }
});

P("MA12 a Mate on this computer, in the desktop app's page: the card, the row and the notification, the answer goes to the computer's own runner once, and how it ended shows", async () => {
  const { desk, done } = await import("./fixtures/desk-schedule.mjs"), sent = [], T0 = Date.now(); let ends = null;
  const chat = { id: "local-rosa1", name: "Rosa", title: "Rosa", where: "local", computer: "Mac", computerId: "0123456789abcdef0123456789abcdef", mode: "auto", turn: 0, at: T0, status: "idle", gloopy: { name: "Rosa", job: "", look: {}, made: 1 } };
  const evs = [{ type: "bash", id: "s1", tool: "connector", verb: "Using", command: "Supabase: Execute sql", connector: "Supabase", at: T0 }, { type: "elicit", pid: "pask1", at: T0, mate: true, expires: T0 + 29 * 60_000, connector: "Supabase", logo: "supabase.svg", tool: "Supabase: Execute sql", mode: "form", message: RUN_IT.message, requestedSchema: NO_FIELDS, order: [] }];
  const x = await desk({ at: "/", chats: [chat], answer: (k) => (k === "GET /gloopy" ? { ok: true, paused: true } : k === "GET /gloopy/chats" ? { ok: true, chats: [] } : null), runner: (o, q) => {
    if (o.method === "POST") { sent.push([q, o.body]); if (q === "/answer") ends = [{ type: "permanswer", pid: o.body.pid, choice: o.body.choice, at: T0 }, { type: "text", text: "The table is deleted." }, { type: "done", text: "" }]; return { status: 200, body: { ok: true } }; }
    if (o.method !== "GET" || !q.startsWith("/state")) return null; const all = !sent.some((y) => y[0] === "/turn") ? [] : [...evs, ...(ends || [])], since = Number((/since=(\d+)/.exec(o.path) || [])[1]) || 0;
    return { status: 200, body: { running: all.length > 0 && !ends, events: all.slice(since), next: all.length, ...(ends ? { result: { status: "done", messages: [] } } : {}) } }; } });
  try {
    const { p } = x, g = chat.folder = x.folder("Documents/shop");
    const store = (await import("node:module")).createRequire(import.meta.url)("../desktop/chat-store.js").makeChatStore({ home: x.home, owner: () => "a".repeat(24) }); await store.run({ op: "create", id: chat.id, project: { ...chat, kept: "computer" }, gloopy: chat.gloopy }); await p.exposeFunction("__kept", (o) => store.run(o));
    await p.context().addInitScript((f) => { window.gofartherDesktop.local.chats = (o) => window.__kept(o); window.gofartherDesktop.local.gloopy = async () => ({ on: true, offered: true, folder: f, label: "~/Documents/shop", allowed: [], was: [] }); }, g); await p.reload(); await p.waitForSelector("#cdSideNew:not([disabled])", { state: "attached" });
    if (process.env.PICS) { await sleep(3000); await p.screenshot({ path: process.env.PICS + "/ma12a.png" }); }
    await p.click('.gf-tab[data-agent="gloopy"]'); await p.locator(".gls-bot", { hasText: "Rosa" }).click(); await p.fill("#gfGloopyApp #cdIn", "Delete the guests table"); await p.keyboard.press("Enter");
    const c = p.locator("#gfGloopyApp .cd-elicit"); await c.waitFor(); assert.match(line(await c.innerText()), /^Supabase asks This SQL includes destructive operations\. Run it on project shop\? Waits for you until \d+:\d\d [AP]M Decline Allow$/); assert.equal(await c.locator(".gf-askc-h img").count(), 1);
    assert.match(await p.locator(".gls-bot", { hasText: "Rosa" }).innerText(), /Needs your OK/); await p.waitForTimeout(1800); // (redrawn meanwhile: the card stays the same one)
    if (process.env.PICS) await p.screenshot({ path: process.env.PICS + "/ma12.png" });
    await c.locator("[data-el-accept]").click(); await p.waitForFunction(() => /Allowed Supabase: This SQL/.test((document.querySelector("#gfGloopyApp [data-elicit-done]") || {}).innerText)); assert.deepEqual(sent.filter((y) => y[0] === "/answer").map(([, b]) => [b.pid, b.choice, b.content]), [["pask1", "accept", {}]]);
    await p.waitForFunction(() => /The table is deleted/.test(document.body.innerText)); assert.equal(await c.count(), 0); assert.doesNotMatch(await p.locator(".gls-bot", { hasText: "Rosa" }).innerText(), /Needs your OK/); assert.deepEqual(x.errors, []);
  } finally { await x.end(); await done(); }
});
