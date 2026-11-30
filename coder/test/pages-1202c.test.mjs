// PAGES, 2026-12-02 (c): the last Artifacts rows of docs/claude-code-vs-coder.xlsx made to match Claude Code.
// - row 60: every change to, or upload into, a public page asks (changelog 2.1.325), not once per job; "don't ask again"
//   (an allow rule) never skips it.
// - rows 96-102 and 50: a read of someone else's page asks first in the cases artifacts.md "Read an artifact shared with you"
//   lists (another account's public page, the network level None, an unconfirmed owner or network, plan mode), on top of the
//   usual prompts, for the artifact tool's read and for web_fetch of a page's link.
// - row 67: the comment delivery down: tried again, then the chat stops watching, "Stopped watching Page: <name> (connection lost)".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { artifactNow } from "../src/coder-artifacts.mjs";
import { rememberPerson, setPerson, watchersOf, takeNotices, watchPage } from "../src/coder-artifact-share.mjs";
import { commentChange, sendToCoder, STOPPED, DELIVERY_TRIES } from "../src/coder-artifact-comments.mjs";
const R = await import("../container/coder-resources.mjs");

const KEY = "k".repeat(40);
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
const PAGE = "<!doctype html><html><head><title>Plan</title></head><body>one</body></html>";
const ENV = { CODER_TOKEN_KEY: KEY, CODER_USERS: "ana@test.dev,bo@test.dev", APP_ORIGIN: "https://gofarther.dev" };

function harness(files = {}, more = {}, bucket = fakeBucket()) {
  const out = [], cards = [];
  const envApi = (b) => artifactNow(ENV, bucket, "u1", { kind: "coder" }, b, { chat: "c1" });
  const h = {
    emit: (e) => out.push(e), reply: () => {}, deps: { envApi }, github: false, scrub: (x) => x, plain: (x) => x,
    readFile: async (_d, p) => (files[p] !== undefined ? { name: p, data: Buffer.from(files[p]).toString("base64") } : { error: "no such file: " + p }),
    ownRules: {}, wholeRule: () => false, canAsk: () => true,
    askOwner: async (cd) => { cards.push(cd); return { choice: "yes" }; }, noOneHooks: async () => null, answerOutcome: () => "go", saidReply: () => "", REJECTED: "no", askedWhy: (t) => "Coder requested permissions to use " + t + ", but you haven't granted it yet.",
    approved: new Set(), seen: new Map(), readsOk: new Set(), netMode: () => "trusted", writeFile: async (p, c) => { files[p] = c; return {}; }, ...more,
  };
  let n = 0;
  const call = async (args) => { const before = out.length; const e = await R.resourceToolCall({ id: "t" + ++n, name: "artifact", args }, h); return out.slice(before).find((x) => x.type === "result") || e; };
  return { call, cards, files, h, bucket };
}
/** Bo's page in the bucket: shared with Ana (`role`), or only public (role ""). -> its link. */
async function bosPage(bucket, { role = "viewer", pub = false, profile = true } = {}) {
  for (const u of [{ id: "u1", email: "ana@test.dev" }, { id: "u2", email: "bo@test.dev" }]) { await rememberPerson(bucket, u); if (profile || u.id === "u1") await bucket.put("coder/" + u.id + "/profile.json", JSON.stringify({ email: u.email })); }
  const r = await artifactNow(ENV, bucket, "u2", {}, { html: PAGE, title: "Bo's plan", ...(pub ? { public: true } : {}) }, { chat: "chat-bo" });
  assert.ok(r.ok, JSON.stringify(r));
  if (role) await setPerson(ENV, bucket, "u2", r.id, "ana", role);
  return String(r.pageLink).split("/page/")[1];
}

test("PC-1 a public page asks before every change, even after a yes in this job and under an allow rule ('don't ask again')", async () => {
  const t = harness({ "a.html": PAGE }, { wholeRule: (_r, kind) => kind === "allow" });
  const first = await t.call({ file_path: "a.html", public: true });
  assert.equal(t.cards.length, 1);
  const id = (/url (p[a-z0-9]{10})/.exec(first.output) || [])[1];
  assert.ok(t.h.approved.has(id), "approved in this job");
  await t.call({ file_path: "a.html", url: id });
  await t.call({ file_path: "a.html", url: id });
  assert.equal(t.cards.length, 3, "each change asks");
  // A private page approved in this job still goes out again without a card.
  const p = harness({ "a.html": PAGE });
  const pr = await p.call({ file_path: "a.html", capabilities: { downloads: {} } });
  const pid = (/url (p[a-z0-9]{10})/.exec(pr.output) || [])[1];
  await p.call({ file_path: "a.html", url: pid });
  assert.equal(p.cards.length, 1);
});

test("PC-2 auto mode's yes covers only that one change to a public page", async () => {
  let reviews = 0;
  const t = harness({ "a.html": PAGE }, { modeNow: () => "auto", autoReview: async () => { reviews++; return { allow: true }; } });
  const first = await t.call({ file_path: "a.html", public: true });
  const id = (/url (p[a-z0-9]{10})/.exec(first.output) || [])[1];
  await t.call({ file_path: "a.html", url: id });
  await t.call({ file_path: "a.html", url: id });
  assert.equal(reviews, 3);
});

test("PC-3 copying assets into a public page asks each time; into a private one it does not", async () => {
  const t = harness({ "a.html": PAGE });
  const r = await t.call({ file_path: "a.html", public: true });
  const id = (/url (p[a-z0-9]{10})/.exec(r.output) || [])[1];
  const before = t.cards.length;
  await t.call({ url: id, asset: true, from_url: "p0000000000", asset_ids: ["a".repeat(32)] });
  await t.call({ url: id, asset: true, from_url: "p0000000000", asset_ids: ["a".repeat(32)] });
  assert.equal(t.cards.length - before, 2);
  assert.match(t.cards.at(-1).what, /into the public page/);
});

test("PC-4 another account's public page: asked first, even in auto mode; yes covers this conversation; no read where Coder can't ask", async () => {
  const bucket = fakeBucket();
  const link = await bosPage(bucket, { role: "", pub: true });
  let reviews = 0;
  const t = harness({}, { modeNow: () => "auto", autoReview: async () => { reviews++; return { allow: true }; } }, bucket);
  const r = await t.call({ action: "read", url: "https://gofarther.dev/page/" + link });
  assert.equal(r.code, 0, r.output);
  assert.equal(t.cards.length, 1); assert.equal(reviews, 0, "the classifier does not decide it");
  assert.match(t.cards[0].what, /another account's public page/);
  await t.call({ action: "read", url: "https://gofarther.dev/page/" + link });
  assert.equal(t.cards.length, 1, "approved in this conversation");
  for (const more of [{ modeNow: () => "bypassPermissions" }, { scheduled: true }, { canAsk: () => false }]) {
    const b = harness({}, more, bucket);
    const x = await b.call({ action: "read", url: "https://gofarther.dev/page/" + link });
    assert.equal(x.code, -1); assert.equal(x.output, R.READ_PUBLIC_REFUSED); assert.equal(b.cards.length, 0);
  }
  // Not shared and not public: still not there.
  const b2 = fakeBucket(); const l2 = await bosPage(b2, { role: "", pub: false });
  const x = await harness({}, {}, b2).call({ action: "read", url: "https://gofarther.dev/page/" + l2 });
  assert.match(x.output, /no artifact has the url/);
  // A public page of another account can only be read, never changed.
  const w = await artifactNow(ENV, bucket, "u1", {}, { op: "publish", link, html: PAGE, title: "x" }, { chat: "c1" });
  assert.match(w.error, /that this account can open/);
});

test("PC-5 a page shared with this account: plan mode asks; network None asks once per page (auto: the checker); unconfirmed owner or network asks each read", async () => {
  const bucket = fakeBucket();
  const link = await bosPage(bucket);
  const url = "https://gofarther.dev/page/" + link;
  const plain = harness({}, {}, bucket);
  assert.equal((await plain.call({ action: "read", url })).code, 0);
  assert.equal(plain.cards.length, 0, "no extra ask otherwise");
  const plan = harness({}, { modeNow: () => "plan" }, bucket);
  await plan.call({ action: "read", url }); await plan.call({ action: "read", url });
  assert.equal(plan.cards.length, 1); assert.match(plan.cards[0].what, /a page bo made/);
  const none = harness({}, { netMode: () => "none" }, bucket);
  await none.call({ action: "read", url }); await none.call({ action: "read", url });
  assert.equal(none.cards.length, 1); assert.match(none.cards[0].what, /network access is None/);
  let reviews = 0;
  const auto = harness({}, { netMode: () => "none", modeNow: () => "auto", autoReview: async () => { reviews++; return { block: "blocked by the checker" }; } }, bucket);
  const blocked = await auto.call({ action: "read", url });
  assert.equal(blocked.output, "blocked by the checker"); assert.equal(auto.cards.length, 0); assert.equal(reviews, 1);
  const unk = harness({}, { netMode: () => "" }, bucket);
  await unk.call({ action: "read", url }); await unk.call({ action: "read", url });
  assert.equal(unk.cards.length, 2, "that one request"); assert.match(unk.cards[0].what, /can't confirm this chat's network setting/);
  const b2 = fakeBucket(); const l2 = await bosPage(b2, { profile: false });
  const who = harness({}, {}, b2);
  await who.call({ action: "read", url: "https://gofarther.dev/page/" + l2 });
  assert.equal(who.cards.length, 1); assert.match(who.cards[0].what, /can't confirm who made it/);
  // The owner's own page by its link never asks.
  const mine = harness({ "a.html": PAGE }, { modeNow: () => "plan", netMode: () => "none" }, bucket);
  const own = await artifactNow(ENV, bucket, "u1", {}, { html: PAGE, title: "Mine" }, { chat: "c1" });
  await mine.call({ action: "read", url: own.pageLink });
  assert.equal(mine.cards.length, 0);
  // A no: nothing read.
  const no = harness({}, { modeNow: () => "plan", answerOutcome: () => "no" }, bucket);
  const e = await no.call({ action: "read", url });
  assert.deepEqual(e, { end: "no" });
});

test("PC-6 web_fetch of a page's link asks the same questions after its own rules; the link is never fetched early", async () => {
  assert.equal(R.pageLinkFetched("https://gofarther.dev/page/" + "A".repeat(22)), "A".repeat(22));
  assert.equal(R.pageLinkFetched("https://test.gofarther.dev/page/" + "A".repeat(22)), "A".repeat(22));
  assert.equal(R.pageLinkFetched("https://example.com/page/" + "A".repeat(22)), "");
  const bucket = fakeBucket();
  const link = await bosPage(bucket, { role: "", pub: true });
  const cards = [];
  const h = { deps: { envApi: (b) => artifactNow(ENV, bucket, "u1", {}, b, { chat: "c1" }) }, canAsk: () => true, askOwner: async (cd) => { cards.push(cd); return {}; }, noOneHooks: async () => null, answerOutcome: () => "go", saidReply: () => "", askedWhy: (t) => "asked " + t, modeNow: () => "auto", readsOk: new Set(), netMode: () => "trusted" };
  assert.equal(await R.pageReadAsks(h, link, { id: "w1", via: "WebFetch" }), null);
  assert.equal(cards[0].hookTool, "WebFetch");
  const src = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.match(src, /if \(pageLinkFetched\(url\)\) return;/);
  assert.match(src, /pageReadAsks\(\{ deps, canAsk, askOwner/);
});

test("PC-7 comment delivery down: tried again, then the chat stops watching the page and is told 'Stopped watching Page: <name> (connection lost)'", async () => {
  const bucket = fakeBucket();
  const page = { id: "pabcdefghij", title: "Plan", chat: "chat-one" };
  await watchPage(bucket, "u1", page.id, "u1", "chat-one");
  const add = await commentChange(bucket, "u1", page.id, { uid: "u1", name: "ana" }, { op: "add", text: "Hi" }, { title: "Plan" });
  await takeNotices(bucket, "u1", "chat-one");
  let tries = 0; const waits = [];
  const r = await sendToCoder(bucket, "u1", page, "x", add.thread.id, "ana", async () => { tries++; return { status: 503 }; }, Date.now(), { wait: async (ms) => { waits.push(ms); } });
  assert.equal(tries, DELIVERY_TRIES); assert.deepEqual(waits, [1000, 2000, 4000]);
  assert.equal(r.stopped, true);
  assert.equal((await watchersOf(bucket, "u1", page.id)).length, 0);
  assert.match(await takeNotices(bucket, "u1", "chat-one"), new RegExp(STOPPED + "“Plan” \\(connection lost\\)"));
  // Back after one failure: delivered, still watching.
  await watchPage(bucket, "u1", page.id, "u1", "chat-one");
  let n = 0;
  const ok = await sendToCoder(bucket, "u1", page, "x", add.thread.id, "ana", async () => (++n === 1 ? null : { status: 202, data: {} }), Date.now() + 1, { wait: async () => {} });
  assert.equal(ok.ok, true); assert.equal((await watchersOf(bucket, "u1", page.id)).length, 1);
});
