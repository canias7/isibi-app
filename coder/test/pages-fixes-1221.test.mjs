// PAGES, THE 2026-12-21 FIXES (docs/tool-by-tool.md, section 14, findings PG1 to PG8, PG10 and PG11), each matched to Claude Code:
//  PG1  pages up to 32 MiB (Claude Code 2.1.352), end to end: the local read, the tool's answer, the Worker's body and its limit;
//  PG2  an unexpected parameter on artifact is refused in Claude Code's words;
//  PG3  capabilities { db: { rules: [...] } } is taken (the description's own example);
//  PG4  list searches by title (`query`, Claude Code 2.1.347), a page at a time;
//  PG5  list rows say when the owner last opened each page (`lastOpenedAt`, Claude Code 2.1.336);
//  PG6  `limit`, `label` and `prompt` on calls that don't use them are ignored;
//  PG7  one card for one call: the Permissions page's Ask for Pages, Page comments and Page data is the tool's own card, and a
//       card names Page data and Page comments as the Permissions page does;
//  PG8  reading the owner's own pages and data asks nothing; Plan asks before the first publish of each page only;
//  PG10 in Auto each change to a public page goes to the safety checker;
//  PG11 a local chat's reply to a comment on a public page asks the owner (the server's ask comes back through envCaller).
// The whole run, through the real runner and the Worker's handler: pages-limits-1221.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { artifactNow, saveOnePage, ARTIFACT_MAX } from "../src/coder-artifacts.mjs";
import { FILES_LIMITS } from "../src/coder-artifact-files.mjs";
import { bodyText, BODY_TEXT_MAX } from "../src/coder-envapi.mjs";
import { envCaller, packBody } from "../container/coder-servercall.mjs";
import { FILE_READ_MAX } from "../container/coder-tools.mjs";
import { TOOL_OUTPUT_MAX } from "../container/server.mjs";
import { shownTool } from "../container/coder-perms.mjs";
import { artifactCommentsCall } from "../container/coder-artifact-comments.mjs";
const R = await import("../container/coder-resources.mjs");

function fakeBucket() {
  const m = new Map();
  return {
    m,
    async get(k) { if (!m.has(k)) return null; const v = m.get(k); return { text: async () => (typeof v === "string" ? v : new TextDecoder().decode(v)), arrayBuffer: async () => (typeof v === "string" ? new TextEncoder().encode(v) : v).buffer }; },
    async put(k, v) { m.set(k, typeof v === "string" ? v : v instanceof Uint8Array ? v : String(v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}
const ENV = { CODER_TOKEN_KEY: "k".repeat(40), CODER_USERS: "ana@test.dev", APP_ORIGIN: "https://gofarther.dev" };
const page = (t) => "<!doctype html><html><head><title>" + t + "</title></head><body>one</body></html>";
const pub = (bucket, body) => artifactNow(ENV, bucket, "u1", { kind: "coder" }, { op: "publish", ...body }, { chat: "c1" });

/** The artifact tool through resourceToolCall, the Worker's side on a memory bucket; `mode` the chat's mode, `review` the checker. */
function harness({ files = {}, mode = "default", review = null, bucket = fakeBucket() } = {}) {
  const out = [], cards = [], reviews = [];
  const h = {
    emit: (e) => out.push(e), reply: () => {}, deps: { chatId: "chat-" + Math.random().toString(36).slice(2), envApi: (b) => artifactNow(ENV, bucket, "u1", { kind: "coder" }, b, { chat: "c1" }) }, github: false, scrub: (x) => x, plain: (x) => x,
    readFile: async (_d, p) => (files[p] !== undefined ? { name: p, data: Buffer.from(files[p]).toString("base64") } : { error: "no such file: " + p }),
    ownRules: {}, wholeRule: () => false, canAsk: () => true, modeNow: () => mode,
    askOwner: async (cd) => { cards.push(cd); return { choice: "yes" }; }, noOneHooks: async () => null, answerOutcome: () => "go", saidReply: () => "", REJECTED: "no", askedWhy: (t) => "asked " + t,
    approved: new Set(), seen: new Map(), readsOk: new Set(), netMode: () => "trusted", writeFile: async (p, c) => { files[p] = c; return {}; },
    autoReview: review ? async (what) => { reviews.push(what); return review(what); } : null,
  };
  let n = 0;
  const call = async (args, more = {}) => { const before = out.length; const e = await R.resourceToolCall({ id: "t" + ++n, name: "artifact", args, ...more }, h); return out.slice(before).find((x) => x.type === "result") || e; };
  return { call, cards, reviews, bucket, files };
}
const idOf = (r) => (/url (p[a-z0-9]{10})/.exec(String(r.output || "")) || [])[1];

test("PG1 pages up to 32 MiB: every limit on the way, and the Worker unpacks a big body", async () => {
  assert.equal(R.ARTIFACT_FILE_MAX, 32 * 1024 * 1024);
  assert.equal(FILE_READ_MAX, 32 * 1024 * 1024, "the local read of the page");
  assert.ok(TOOL_OUTPUT_MAX >= Math.ceil((32 * 1024 * 1024 * 4) / 3) + 1024, "the read's answer holds a 32 MiB page as base64");
  assert.equal(ARTIFACT_MAX, 32 * 1024 * 1024, "the Worker's page limit");
  assert.equal(FILES_LIMITS.text, 32 * 1024 * 1024, "the page and each text file");
  assert.ok(BODY_TEXT_MAX > 34 * 1024 * 1024, "a 32 MiB page as JSON fits the Worker's body");
  assert.match(R.ARTIFACT_DESCRIPTION, /32 MiB or smaller/);
  // (A 20 MB page, packed as the runner packs it, unpacked whole by the Worker.)
  const big = JSON.stringify({ action: "artifact", html: "x".repeat(20_000_000) });
  const sent = await packBody(big);
  const req = new Request("https://gofarther.dev/api/coder/environment", { method: "POST", headers: sent.headers, body: sent.body });
  assert.equal((await bodyText(req)).length, big.length);
  // (Past the cap: refused, not cut.)
  const sent2 = await packBody(big);
  await assert.rejects(bodyText(new Request("https://gofarther.dev/x", { method: "POST", headers: sent2.headers, body: sent2.body }), 1_000_000));
  // (The Worker: a 17 MiB page published, one over 32 MiB refused naming 32.)
  const b = fakeBucket();
  const ok = await pub(b, { html: "<!doctype html><title>Big</title><pre>" + "x".repeat(17 * 1048576) + "</pre>", title: "Big" });
  assert.equal(ok.ok, true, String(ok.error));
  const no = await pub(b, { html: "<!doctype html><title>Huge</title><pre>" + "x".repeat(32 * 1048576) + "</pre>", title: "Huge" });
  assert.match(String(no.error), /at most 32 MiB/);
});

test("PG2 an unexpected parameter is refused in Claude Code's words, before anything runs", async () => {
  assert.equal(R.artifactInputProblem({ file_path: "a.html", note: "x" }), "error: InputValidationError: Artifact failed due to the following issue:\nAn unexpected parameter `note` was provided");
  const t = harness({ files: { "a.html": page("A") } });
  const r = await t.call({ file_path: "a.html", icon: "doc", note: "x" });
  assert.equal(r.code, 1);
  assert.match(r.output, /unexpected parameter `note`/);
  assert.equal((await artifactNow(ENV, t.bucket, "u1", { kind: "coder" }, { op: "list" }, { chat: "c1" })).artifacts.length, 0, "nothing published");
  // (Every parameter of the schema is still one it takes.)
  for (const k of Object.keys(R.ARTIFACT_TOOL.function.parameters.properties)) assert.doesNotMatch(R.artifactInputProblem({ [k]: undefined, file_path: "a.html" }), /unexpected/);
});

test("PG3 db with rules (the description's own example) is published and kept", async () => {
  const rules = [{ path: "votes", read: "view", write: "owner" }, { path: "votes/{self}", read: "view", write: "interact" }];
  assert.equal(R.artifactInputProblem({ file_path: "a.html", capabilities: { db: { rules } } }), "");
  assert.match(R.artifactInputProblem({ file_path: "a.html", capabilities: { db: { rules: "x" } } }), /\{\} or \{ rules/);
  assert.match(R.artifactInputProblem({ file_path: "a.html", capabilities: { db: { other: 1 } } }), /\{\} or \{ rules/);
  const t = harness({ files: { "a.html": page("Votes") } });
  const r = await t.call({ file_path: "a.html", icon: "chart", capabilities: { db: { rules } } });
  assert.equal(r.code, 0, r.output);
  assert.match(r.output, /"votes\/\{self\}"|votes/);
});

test("PG4 and PG5: list searches titles (ignoring case, a page at a time) and says when each page was last opened", async () => {
  const b = fakeBucket();
  const ids = [];
  for (const t of ["Sales report", "Garden plan", "sales forecast"]) ids.push((await pub(b, { html: page(t), title: t })).id);
  await saveOnePage(b, "u1", { id: ids[0], opened: Date.UTC(2026, 11, 20, 9, 30) });
  const t = harness({ bucket: b });
  const r = await t.call({ action: "list", query: "SALES" });
  assert.equal(r.code, 0, r.output);
  const j = JSON.parse(r.output);
  assert.deepEqual(j.artifacts.map((a) => a.title), ["sales forecast", "Sales report"]);
  assert.equal(j.query, "SALES");
  assert.equal(j.artifacts.find((a) => a.title === "Sales report").lastOpenedAt, "2026-12-20T09:30:00.000Z");
  assert.equal(j.artifacts.find((a) => a.title === "sales forecast").lastOpenedAt, null);
  // (A page at a time: the token is the search's own.)
  const p1 = JSON.parse((await t.call({ action: "list", query: "sales", limit: 1 })).output);
  assert.equal(p1.artifacts.length, 1);
  assert.ok(p1.next_page_token);
  const p2 = JSON.parse((await t.call({ action: "list", query: "sales", limit: 1, page_token: p1.next_page_token })).output);
  assert.equal(p2.artifacts.length, 1);
  assert.notEqual(p2.artifacts[0].id, p1.artifacts[0].id);
  assert.match((await t.call({ action: "list", page_token: p1.next_page_token })).output, /another listing/, "a search's token is not the whole list's");
  assert.equal(JSON.parse((await t.call({ action: "list", query: "nothing" })).output).artifacts.length, 0);
  assert.match((await t.call({ action: "list", query: " " })).output, /query must be/);
  assert.match((await t.call({ action: "list", scope: "types", query: "x" })).output, /type_query/);
  assert.match(R.ARTIFACT_TOOL.function.parameters.properties.query.description, /title/);
});

test("PG6 limit, label and prompt on calls that don't use them are ignored", async () => {
  const b = fakeBucket();
  const id = (await pub(b, { html: page("One"), title: "One" })).id;
  const t = harness({ bucket: b });
  assert.equal((await t.call({ action: "list", label: "x", prompt: "y" })).code, 0);
  assert.equal((await t.call({ action: "read", url: id, limit: 5, label: "x" })).code, 0);
  assert.equal((await t.call({ action: "pin", url: id, limit: 5, prompt: "p" })).code, 0);
  assert.equal(R.artifactInputProblem({ action: "quickstart", intent: "slides", limit: 3, label: "x", prompt: "p" }), "");
  // (Still checked where they are used.)
  assert.match(R.artifactInputProblem({ action: "list", limit: 0 }), /limit/);
});

test("PG7 and PG8: the Permissions page's Ask for Pages is the tool's own one card: every publish in Manual, the first of each page in Plan, never a read", async () => {
  const files = { "a.html": page("Mine") };
  const m = harness({ files, mode: "default" });
  const rowAsk = { rowAsk: true };
  const r1 = await m.call({ file_path: "a.html", icon: "doc" }, rowAsk);
  assert.equal(r1.code, 0, r1.output);
  assert.equal(m.cards.length, 1, "a new private page: one card");
  const id = idOf(r1);
  await m.call({ file_path: "a.html", url: id }, rowAsk);
  assert.equal(m.cards.length, 2, "its next publish asks too (Manual, Pages on Ask)");
  await m.call({ file_path: "a.html", url: id, capabilities: { downloads: {} } }, rowAsk);
  assert.equal(m.cards.length, 3, "a publish with capabilities: still one card");
  assert.ok(m.cards[2].caps, "and that card lists them");
  for (const a of [{ action: "list" }, { action: "read", url: id }, { action: "open", url: id }, { action: "pin", url: id }]) assert.equal((await m.call(a, rowAsk)).code, 0);
  assert.equal(m.cards.length, 3, "list, read, open and pin ask nothing");
  // (Without the row's Ask, Manual's private republish goes through: Claude Code's own rule.)
  await m.call({ file_path: "a.html", url: id });
  assert.equal(m.cards.length, 3);
  // (Plan: the first publish of each page asks, its next does not.)
  const p = harness({ files: { "b.html": page("Planned") }, mode: "plan" });
  const q1 = await p.call({ file_path: "b.html", icon: "doc" }, rowAsk);
  await p.call({ file_path: "b.html", url: idOf(q1) }, rowAsk);
  assert.equal(p.cards.length, 1);
  // (Auto with the Auto list's Pages on Ask: the owner's card, not the checker.)
  const a = harness({ files: { "c.html": page("Auto") }, mode: "auto", review: () => ({ allow: true }) });
  await a.call({ file_path: "c.html", icon: "doc" }, rowAsk);
  assert.equal(a.cards.length, 1);
  assert.equal(a.reviews.length, 0);
  // (The names on a card are the Permissions page's.)
  assert.equal(shownTool("ArtifactData"), "Page data");
  assert.equal(shownTool("ArtifactComments"), "Page comments");
  assert.equal(shownTool("Artifact"), "Pages");
  // (The chat's loop gives the Pages tools the row's Ask instead of its own "Use …" card.)
  const agent = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.match(agent, /const PAGES_OWN_CARDS = new Set\(\["artifact", ARTIFACT_COMMENTS, ARTIFACT_DATA\]\)/);
  assert.match(agent, /if \(pagesRowAsk\) c\.rowAsk = true;\n\s+const askRule = hookAsksConn \|\| pagesRowAsk \|\| wtRowAsk \|\| gifRowQuiet\(c\.name, c\.args, askRule0, cc\) \? "" : askRule0;/);
});

test("PG10 Auto: each change to a public page goes to the checker; Manual still asks once per conversation", async () => {
  const a = harness({ files: { "p.html": page("Pub") }, mode: "auto", review: () => ({ allow: true }) });
  const id = idOf(await a.call({ file_path: "p.html", icon: "doc" }));
  assert.equal(a.reviews.length, 0, "a new private page: no checker");
  await a.call({ file_path: "p.html", url: id, public: true });
  await a.call({ file_path: "p.html", url: id, description: "Two." });
  await a.call({ file_path: "p.html", url: id, description: "Three." });
  assert.equal(a.reviews.length, 3, "public: true, then each later change");
  const m = harness({ files: { "p.html": page("Pub") }, mode: "default" });
  const id2 = idOf(await m.call({ file_path: "p.html", icon: "doc" }));
  await m.call({ file_path: "p.html", url: id2, public: true });
  await m.call({ file_path: "p.html", url: id2, description: "Two." });
  await m.call({ file_path: "p.html", url: id2, description: "Three." });
  assert.equal(m.cards.length, 1, "Manual: the public link's card covers the conversation");
});

test("PG11 a reply on a public page: envCaller keeps the server's ask, and page_comments shows one card", async () => {
  const via = { url: "https://gofarther.dev/api/coder/model", headers: {} };
  const answer = { error: "error: the page “Pub” is public, so the owner is asked before each reply to a comment on it", ask: true, title: "Pub" };
  const call = envCaller(via, async () => new Response(JSON.stringify(answer)));
  assert.deepEqual(await call({ action: "artifact_comments", op: "reply" }), answer);
  // (Only for page_comments: any other action's error stays a plain error.)
  assert.deepEqual(await call({ action: "artifact" }), { error: answer.error });
  // (The tool: the card, then the reply sent again approved.)
  const sent = [], cards = [];
  // (The runner's real envCaller in between, the server answering ask first and the reply once approved.)
  const server = envCaller(via, async (_u, init) => new Response(JSON.stringify(JSON.parse(init.body).approved === true ? { ok: true, text: "Replied in thread c12345678." } : answer)));
  const deps = { envApi: async (b) => { sent.push(b); return server(b); } };
  const out = [];
  await artifactCommentsCall({ id: "x1", args: { action: "reply", url: "p0123456789", thread: "c12345678", text: "Done" } }, { emit: (e) => out.push(e), reply: () => {}, deps, github: false, canAsk: () => true, askOwner: async (cd) => { cards.push(cd); return { choice: "yes" }; }, answerOutcome: () => "go" });
  assert.equal(cards.length, 1);
  assert.match(cards[0].why, /public/);
  assert.equal(sent.length, 2);
  assert.equal(sent[1].approved, true);
  assert.equal(out.find((e) => e.type === "result").code, 0);
});

test("PG7/PG8 page_comments with the Permissions page's Ask: reads ask nothing; a reply asks on one card, a public one too", async () => {
  const run = async (args, answer) => {
    const sent = [], cards = [], out = [];
    const deps = { envApi: async (b) => { if (b.action === "artifact" && b.op === "get") return { ok: true, title: "Trip: Miami" }; sent.push(b); return b.op === "reply" && !b.approved ? answer : { ok: true, text: "Replied in thread c12345678." }; } };
    await artifactCommentsCall({ id: "x1", args, rowAsk: true }, { emit: (e) => out.push(e), reply: () => {}, deps, github: false, canAsk: () => true, askOwner: async (cd) => { cards.push(cd); return { choice: "yes" }; }, answerOutcome: () => "go" });
    return { sent, cards, res: out.find((e) => e.type === "result") };
  };
  const read = await run({ action: "list", url: "p0123456789" });
  assert.equal(read.cards.length, 0);
  const priv = await run({ action: "reply", url: "p0123456789", thread: "c12345678", text: "Done" }, { ok: true, text: "Replied" });
  assert.equal(priv.cards.length, 1);
  assert.match(priv.cards[0].why, /Page comments/);
  assert.equal(priv.cards[0].what, "Reply to a comment on the page “Trip: Miami”", "the page by its name, never the thread's id");
  const pubR = await run({ action: "reply", url: "p0123456789", thread: "c12345678", text: "Done" }, { error: "error: public", ask: true, title: "Pub" });
  assert.equal(pubR.cards.length, 1, "the row's card covers the public page's ask");
  assert.equal(pubR.sent[0].approved, true);
  assert.equal(pubR.res.code, 0);
});
