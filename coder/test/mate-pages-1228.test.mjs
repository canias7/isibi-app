// MATES' PAGES ARE CODER'S PAGES (2026-12-28): src/mate-pages.mjs, container/mate-page.mjs, and the shared code under them. The page in a
// browser: mate-pages-view-1228.test.mjs. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { T0, ENV, fakeBucket, oldPages, keepPages, mate, call, turn, ALLOW } from "./fixtures/mate-pages.mjs";
import { matePages, matePagesReady, keepTurnPages } from "../src/mate-pages.mjs";
import { artifactPages, artifactNow, findLink, pageLinkInfo, servePageContent } from "../src/coder-artifacts.mjs";
import { ARTIFACT_CSP } from "../src/gloopy-pages.mjs";
import { ARTIFACT_TOOL } from "../container/coder-resources.mjs";
import { MATE_PAGE_TOOL, MATE_COMMENTS_TOOL, MATE_DATA_TOOL } from "../container/mate-page.mjs";
import { GLOOPY_TOOLS } from "../container/gloopy-agent.mjs";
import { handleCoder } from "../src/coder-routes.mjs";
import { rig, say } from "./fixtures/mate-rig.mjs";
import { newTeamId, newPlace } from "../src/team-place.mjs";
import { shutKey } from "../src/team-shared.mjs";

const U = "u1", OLD = "pold0000001", LINK = "L".repeat(22), CODER = { id: "c1", kind: "coder" };
const post = async (b, body, side = "mates", uid = U) => { const r = await artifactPages(new Request("https://x/", { method: "POST", body: JSON.stringify(body) }), ENV, b, uid, { side, now: T0 }); return { status: r.status, ...(await r.json()) }; };
const idOf = (link) => link.split("/").pop(), html = (b, id) => b.m.get("coder/u1/artifacts/pages/" + id + ".html").b.toString();
const coderList = async (b) => { const r = await artifactPages(new Request("https://x/"), ENV, b, U, {}); return (await r.json()).pages; };
const page = (a, id) => call("page", a, id), F = { "pages/a.html": "<title>Trip plan</title><h1>One</h1>" };
const view = async (b, link, uid = U) => { const r = await pageLinkInfo(ENV, b, link, async () => (uid ? { id: uid, email: uid + "@x.y" } : null), T0), d = await r.json(); return { status: r.status, ...d }; };
const content = (b, link, at) => servePageContent(ENV, b, link, new URL("https://gofarther.dev" + (at.startsWith("/") ? at : new URL(at).pathname + new URL(at).search)), T0);

test("PM1 pages from before come over when read: same id, address, version, public state and saved numbers; read twice or at once, once; nothing of the old store is deleted, so it can be undone", async () => {
  const b = fakeBucket(), before = {}; mate(b, U); mate(b, U, "gloopy-chat-0123456789ab", "Travel");
  oldPages(b, U, [{ id: OLD, title: "Old plan", version: 3, link: LINK, public: true, html: '<h1>Old</h1><img src="https://pics.example/a.png">', live: { values: [{ id: "v", name: "V", plugin: "c1", tool: "count", input: {}, pick: "" }], buttons: [], now: { v: { text: "7", at: T0 } } } }, { id: "pold0000002", title: "Two", chat: "gloopy-chat-0123456789ab" }]);
  for (const k of b.keys("coder/u1/gloopy/pages/")) before[k] = b.m.get(k).b.toString();
  await Promise.all([matePagesReady(b, U), matePagesReady(b, U), matePages(b, U)]);
  const l = await matePages(b, U); assert.deepEqual(l.map((p) => [p.id, p.version, p.mate]).sort(), [[OLD, 3, "gloopy-main"], ["pold0000002", 1, "gloopy-chat-0123456789ab"]]);
  for (const [k, v] of Object.entries(before)) assert.equal(b.m.get(k).b.toString(), v, k); assert.equal(b.json("coder/u1/gloopy/pages.json").length, 2); assert.ok(b.json("coder/u1/gloopy/pages.json").every((p) => p.moved));
  assert.equal((await findLink(b, LINK)).page.id, OLD); assert.equal((await post(b, { link: OLD })).link, "https://gofarther.dev/page/" + LINK);
  const seen = await view(b, LINK, ""); assert.deepEqual([seen.status, seen.public, seen.title], [200, true, "Old plan"]); const r = await content(b, LINK, seen.content), body = await r.text(); assert.match(body, /<h1>Old/); assert.match(body, /"7"/, "its saved number");
  assert.equal(await matePagesReady(b, U), 0, "nothing left to do");
  // Undone: the new rows and the marks away, and it is as it was, ready to come over again.
  b.set("coder/u1/artifacts/pages.json", []); b.set("coder/u1/gloopy/pages.json", b.json("coder/u1/gloopy/pages.json").map(({ moved, ...p }) => p)); assert.equal(await matePagesReady(b, U), 2); assert.equal((await matePages(b, U)).length, 2);
});
test("PM2 an old page keeps the pictures it could show; its next version is under Coder's rules; the old version restored shows them again", async () => {
  const b = fakeBucket(), m = mate(b, U); oldPages(b, U, [{ id: OLD, title: "Old plan", link: LINK, html: '<img src="https://pics.example/a.png">' }]);
  const csp = async () => { const v = await view(b, LINK); return (await content(b, LINK, v.content)).headers.get("content-security-policy"); }, rest = (c) => c.replace(/^sandbox [^;]*/, "");
  assert.match(await csp(), /img-src https: data: blob:/); assert.match(await csp(), /connect-src 'none'/);
  const t = await turn(b, U, m, [page({ file_path: "pages/a.html", url: OLD, force: true })], { files: { ...F } }); assert.equal(t.pages[0].version, 2, t.told()); assert.equal(rest(await csp()), rest(ARTIFACT_CSP));
  assert.equal((await post(b, { restore: OLD, version: 1 })).version || (await matePages(b, U))[0].version, 3); assert.match(await csp(), /img-src https: data: blob:/); assert.match(html(b, OLD), /pics\.example/);
});
test("PM3 one feature: a Mate's publish keeps versions, a label, files, saved data and capabilities as Coder's does; the card is Coder's", async () => {
  const b = fakeBucket(), m = mate(b, U), files = { ...F, "pages/style.css": "h1{color:red}" };
  let t = await turn(b, U, m, [page({ file_path: "pages/a.html", label: "First", icon: "map", capabilities: { db: {} }, files: { "style.css": "pages/style.css" } })], { files, permissions: ALLOW }); assert.equal(t.pages.length, 1, t.told()); assert.equal(t.card, undefined, "private: nothing asks");
  const e = t.pages[0]; assert.equal(e.artifact, true); assert.match(e.pageLink, /\/page\/[A-Za-z0-9]{22}$/); assert.equal(e.version, 1); assert.match(t.told(), /^Published the page “Trip plan”/); assert.doesNotMatch(t.told(), /\bCoder\b|artifact/i);
  files["pages/a.html"] = "<title>Trip plan</title><h1>Two</h1>"; t = await turn(b, U, m, [page({ file_path: "pages/a.html", url: e.pageLink, label: "Second" })], { files }); assert.deepEqual([t.pages[0].id, t.pages[0].version], [e.id, 2]);
  const v = await post(b, { versions: e.id }); assert.deepEqual(v.versions.map((x) => [x.version, x.label]).sort(), [[1, "First"], [2, "Second"]]); assert.equal((await matePages(b, U))[0].icon, "map");
  assert.match((await post(b, { source: e.id, version: 1 })).html, /One/); assert.equal((await post(b, { restore: e.id, version: 1 })).status, 200); assert.match(html(b, e.id), /One/); assert.equal((await post(b, { versions: e.id })).version, 3);
  t = await turn(b, U, m, [page({ action: "list" }, "l"), page({ action: "read", url: e.id }, "r"), page({ action: "open", url: e.id }, "o")], { files }); assert.match(t.told("l"), /Trip plan/); assert.match(t.told("r"), /One/); assert.equal(t.pages.length, 1, "shown in the chat again");
  t = await turn(b, U, m, [page({ action: "publish", file_path: "pages/a.html", url: "pnothere000" })], { files }); assert.match(t.told(), /^error: /); assert.doesNotMatch(t.told(), /\bCoder\b|artifact/);
});
test("PM4 what is asked first: a public link, a change to a public page and a delete; the yes is for that very step, once; Never on the row stops all of it", async () => {
  const b = fakeBucket(), m = mate(b, U), files = { ...F }, one = async (a, o) => turn(b, U, m, [page(a)], { files, ...o });
  let t = await one({ file_path: "pages/a.html", public: true }); assert.ok(t.card, t.told()); assert.equal(t.pages.length, 0); assert.match(t.told(), /^waiting for the owner's OK/); assert.deepEqual(t.card.card, { kind: "page", title: "Make this page public?", at: "“Trip plan”", lines: ["Anyone with the link can open it."], no: "Keep it private", yes: "Allow" }); assert.equal(t.card.step, "Make the page “Trip plan” public"); assert.doesNotMatch(JSON.stringify(t.card), /a\.html/, "no file path on it"); assert.doesNotMatch(JSON.stringify(t.card), /\bCoder\b|artifact/); const g = t.out.approvalRequest.tool.grant; assert.match(g, /^tool:t_page:[0-9a-f]{32}$/);
  t = await one({ file_path: "pages/a.html" }, { granted: [g] }); assert.equal(t.card, undefined); const P = t.pages[0].id; assert.notEqual((await matePages(b, U))[0].public, true, "a yes to one thing is not a yes to another");
  t = await one({ file_path: "pages/a.html", url: P, public: true }); assert.ok(t.card); t = await one({ file_path: "pages/a.html", url: P, public: true }, { granted: [t.out.approvalRequest.tool.grant] }); assert.equal(t.card, undefined, t.told()); assert.equal((await matePages(b, U))[0].public, true); assert.match(t.told(), /It is public: anyone with its link can open it\. Its link [^:]+: https:\/\/gofarther\.dev\/page\/[A-Za-z0-9]{22}\./); assert.doesNotMatch(t.told(), /private to the owner|\/api\/coder\/artifact\//, "one link, the short one");
  // (As in Coder's chats: once in a conversation. Another Mate's chat asks again.)
  t = await turn(b, U, mate(b, U, "gloopy-chat-0123456789ab", "Two"), [page({ file_path: "pages/a.html", url: P, force: true })], { files }); assert.ok(t.card, "anyone can open it: a change asks"); assert.deepEqual([t.card.step, t.card.card.title, t.card.card.no], ["Change the public page “Trip plan”", "Change this public page?", "Don’t change it"]); assert.equal((await matePages(b, U))[0].version, 2);
  t = await one({ action: "delete", url: P }); assert.deepEqual([t.card.card.title, t.card.card.yes, t.card.card.no, t.card.step], ["Delete this page?", "Delete", "Don’t delete", "Delete the page “Trip plan”"]); assert.ok(!t.card.step.includes(P)); assert.equal((await matePages(b, U)).length, 1); t = await one({ action: "delete", url: P }, { granted: [t.out.approvalRequest.tool.grant] }); assert.equal((await matePages(b, U)).length, 0, t.told());
  t = await one({ file_path: "pages/a.html" }, { permissions: { ...ALLOW, t_page: "deny" } }); assert.equal(t.pages.length, 0); assert.equal((await matePages(b, U)).length, 0);
  t = await one({ file_path: "pages/a.html", public: true }, { denied: [] , background: true }); assert.ok(t.card, "a scheduled run waits on its card");
});
test("PM5 whose is whose: each lists its own; a link of the other can be read and not changed; every Mate of the account shares the Mates' pages; another account finds nothing", async () => {
  const b = fakeBucket(), m = mate(b, U), two = mate(b, U, "gloopy-chat-0123456789ab", "Travel"), files = { ...F };
  const mine = (await turn(b, U, m, [page({ file_path: "pages/a.html" })], { files })).pages[0], coders = await artifactNow(ENV, b, U, CODER, { op: "publish", html: "<p>c</p>", title: "Coder's page" }, { now: T0, chat: "c1" });
  assert.deepEqual((await coderList(b)).map((p) => p.id), [coders.id]); assert.deepEqual((await matePages(b, U)).map((p) => p.id), [mine.id]);
  let t = await turn(b, U, m, [page({ action: "list" }, "l"), page({ action: "read", url: coders.pageLink || coders.id }, "r"), page({ file_path: "pages/a.html", url: coders.id, force: true }, "w"), page({ action: "delete", url: coders.id }, "d")], { files }); assert.doesNotMatch(t.told("l"), /Coder's page/); assert.match(t.told("r"), /<p>c<\/p>/); assert.match(t.told("w"), /^error|^Not published/); assert.equal((await coderList(b))[0].version, 1);
  const no = await artifactNow(ENV, b, U, CODER, { op: "publish", id: mine.id, html: "x", title: "x", force: true }, { now: T0, chat: "c1" }); assert.ok(no.error); assert.equal((await artifactNow(ENV, b, U, CODER, { op: "delete", id: mine.id }, { now: T0, chat: "c1" })).ok, undefined); assert.equal((await matePages(b, U))[0].version, 1);
  t = await turn(b, U, two, [page({ action: "read", url: mine.id }, "r"), page({ file_path: "pages/a.html", url: mine.id }, "w")], { files }); assert.equal(t.pages[0].version, 2, t.told("w")); assert.equal((await matePages(b, U))[0].mate, "gloopy-main", "it stays the page of the Mate that made it");
  const other = mate(b, "u2"); t = await turn(b, "u2", other, [page({ action: "read", url: mine.pageLink }, "r"), page({ action: "list" }, "l")], { files }); assert.match(t.told("r"), /^error: /); assert.doesNotMatch(t.told("l"), /Trip plan/); assert.equal((await view(b, idOf(mine.pageLink), "u2")).status, 404);
});
test("PM6 the owner's window: whose page it is by name; someone it is shared with gets the page without the Mate's live side; Coder's own page has neither", async () => {
  const b = fakeBucket(); mate(b, U); mate(b, U, "gloopy-chat-0123456789ab", "Travel"); await keepPages(b, U, [{ id: "pabcdefghij", title: "T", html: "<h1>T</h1>", live: { values: [], buttons: [{ id: "go", name: "Go", routine: "s1" }] } }], T0, "", "gloopy-chat-0123456789ab");
  const l = idOf((await post(b, { link: "pabcdefghij" })).link), a = await view(b, l); assert.deepEqual([a.mate, a.role, !!a.livePage], ["Travel", "owner", true]);
  await post(b, { share: "pabcdefghij", public: true }); const x = await view(b, l, "u2"); assert.equal(x.status, 200); assert.equal(x.livePage, undefined); assert.doesNotMatch(JSON.stringify(x), /routine|"s1"/);
  const c = await artifactNow(ENV, b, U, CODER, { op: "publish", html: "<p>c</p>", title: "C" }, { now: T0, chat: "c1" }), y = await view(b, idOf(c.pageLink)); assert.deepEqual([y.mate, y.livePage], [undefined, undefined]);
  b.m.delete("coder/u1/gloopy-chat-0123456789ab/meta.json"); assert.equal((await view(b, l)).mate, "Mate", "its Mate was deleted: the first one answers");
});
test("PM7 told in a Mate's words, from the one description: no Coder, nothing only Coder has; the same input but for live; held back with a hint", () => {
  for (const t of [MATE_PAGE_TOOL, MATE_COMMENTS_TOOL, MATE_DATA_TOOL]) { assert.doesNotMatch(JSON.stringify(t).replace(/sentToCoder/g, ""), /\bCoder\b|\bterminal\b|repository|Pages page|Claude/, t.function.name); assert.ok(GLOOPY_TOOLS.includes(t), t.function.name); }
  assert.deepEqual(Object.keys(MATE_PAGE_TOOL.function.parameters.properties).filter((k) => !(k in ARTIFACT_TOOL.function.parameters.properties)), ["live"]);
  assert.match(MATE_PAGE_TOOL.function.description, /private to them and nothing asks/); assert.match(MATE_PAGE_TOOL.function.description, /under Pages in Storage/);
});
test("PM8 a turn that ended on a computer with the older program still keeps its pages, under the ids its cards have; twice is one more version", async () => {
  const b = fakeBucket(), m = mate(b, U), req = [{ id: "pabcdefghij", title: "From before", html: "<h1>B</h1>", version: 1, note: "Note" }, { id: "../x", title: "x", html: "x" }];
  assert.equal(await keepTurnPages(ENV, b, U, m, req, "gloopy-main", T0), 1); assert.equal(await keepTurnPages(ENV, b, U, m, req, "gloopy-main", T0 + 5000), 1); assert.deepEqual((await matePages(b, U)).map((p) => [p.id, p.version]), [["pabcdefghij", 2]]); assert.equal(await keepTurnPages(ENV, b, U, m, "nonsense", "gloopy-main"), 0);
});

// ── THE WHOLE WAY: the Worker, a cloud Mate's machine and the routes the page calls ──
const go = async (r, path, { method = "GET", body, user = U } = {}) => r.json(path, { method, body, user });
const writes = (r) => go(r, "projects/gloopy-main/permissions", { method: "POST", body: { set: { t_write: "allow" } } });
/** A Mate that writes a page and publishes it. */
const making = (r, args = {}, text = "<title>Trip plan</title><h1>Trip</h1>") => { let n = 0; r.answer = (q) => ((q.tools || []).length ? [say("", [call("write", { path: "pages/t.html", content: text }, "w1")]), say("", [call("page", { file_path: "pages/t.html", ...args }, "p1")]), say("Here it is.")][Math.min(n++, 2)] : say('{"decision":"allow","kind":"none","why":""}')); };
test("PM9 in the cloud: a Mate makes a page; a comment sent to it is a turn of its own and its answer is on the page; the page's saved data; another account gets nothing", { timeout: 100_000 }, async () => {
  const r = await rig(); try {
    await go(r, "gloopy"); await writes(r); making(r, { capabilities: { db: {} } }); await r.send("gloopy-main", "Make a page of my trip"); await r.until("gloopy-main"); await r.settle();
    const e = r.events("gloopy-main").find((x) => x.type === "page"); assert.ok(e && e.artifact && e.pageLink, JSON.stringify(r.events("gloopy-main")).slice(-1500)); const l = idOf(e.pageLink);
    assert.deepEqual((await go(r, "gloopy")).pages.map((p) => [p.id, p.mate]), [[e.id, "gloopy-main"]]); assert.equal((await go(r, "pages")).pages.some((p) => p.id === e.id), false, "not in Coder's list"); assert.equal((await go(r, "projects/gloopy-main/storage?kind=pages")).items[0].chat, "gloopy-main");
    const added = await go(r, "page-comments/" + l, { method: "POST", body: { op: "add", text: "Add the hotel", anchor: { x: 1, y: 1 } } }); assert.equal(added.status, 200, JSON.stringify(added)); const th = (added.threads || (await go(r, "page-comments/" + l)).threads)[0].id;
    let n = 0; r.answer = (q) => ((q.tools || []).length ? [say("", [call("page_comments", { action: "reply", url: e.id, thread: th, comment_id: th, text: "Added it." }, "c1")]), say("Done.")][Math.min(n++, 1)] : say("ok"));
    const sent = await go(r, "page-comments/" + l, { method: "POST", body: { op: "send", id: th, thread: th } }); assert.equal(sent.status, 200, JSON.stringify(sent)); await r.until("gloopy-main"); await r.settle();
    assert.match(r.words().join("\n"), /Page comment sent to you[\s\S]*Add the hotel/); assert.doesNotMatch(r.words().join("\n"), /sent to Coder/);
    const t = (await go(r, "page-comments/" + l)).threads[0]; assert.match(JSON.stringify(t), /Added it\./, JSON.stringify(r.events("gloopy-main")).slice(-1200)); assert.doesNotMatch(JSON.stringify(t), /"Coder"/);
    for (const p of ["page-comments/" + l, "page-link/" + l]) assert.equal((await go(r, p, { user: "u2" })).status, 404, p); assert.equal((await go(r, "projects/gloopy-main/pages", { method: "POST", body: { open: e.id }, user: "u2" })).status, 404);
  } finally { r.stop(); }
});
test("PM10 in the cloud: asked before a page is public; Yes makes it public by the same call, No leaves it; a comment sent while the card waits, waits too", { timeout: 100_000 }, async () => {
  for (const choice of ["once", "deny"]) {
    const r = await rig(); try {
      await go(r, "gloopy"); await writes(r); await keepPages(r.bucket, U, [{ id: "pabcdefghij", title: "Trip plan", html: "<h1>T</h1>" }]); const l = idOf((await go(r, "projects/gloopy-main/pages", { method: "POST", body: { link: "pabcdefghij" } })).link);
      const publish = () => say("", [call("page", { file_path: "pages/t.html", url: "pabcdefghij", public: true, force: true }, "p" + r.seen.length)]); let n = 0;
      r.answer = (q) => { if (!(q.tools || []).length) return say('{"decision":"allow","kind":"none","why":""}'); n++; return n === 1 ? say("", [call("write", { path: "pages/t.html", content: "<title>Trip plan</title>x" }, "w1")]) : n === 2 || (n === 3 && choice === "once") ? publish() : say("Done."); };
      await r.send("gloopy-main", "Make it public"); await r.until("gloopy-main"); const c = r.events("gloopy-main").findLast((x) => x.type === "approval"); assert.ok(c, JSON.stringify(r.events("gloopy-main")).slice(-1500)); assert.notEqual((await matePages(r.bucket, U))[0].public, true);
      const th = (await go(r, "page-comments/" + l, { method: "POST", body: { op: "add", text: "Hello", anchor: { x: 1, y: 1 } } })), id = (th.threads || (await go(r, "page-comments/" + l)).threads)[0].id; assert.equal((await go(r, "page-comments/" + l, { method: "POST", body: { op: "send", id, thread: id } })).status, 200); assert.ok(r.meta("gloopy-main").pending, "the card is still there");
      const a = await r.json("projects/gloopy-main/approve", { method: "POST", body: { id: c.id, decision: choice } }); assert.equal(a.status, 200, JSON.stringify(a)); await r.tick(); await r.send("gloopy-main", a.said, { body: { card: true } }); await r.until("gloopy-main"); await r.settle();
      assert.equal((await matePages(r.bucket, U))[0].public === true, choice === "once", JSON.stringify(r.events("gloopy-main")).slice(-1200));
      assert.deepEqual(r.queue("gloopy-main"), []); assert.match(r.words().join("\n"), /Page comment sent to you[\s\S]*Hello/, "then the comment has its turn");
    } finally { r.stop(); }
  }
});
test("PM11 one code path: the agent and the Worker have no page code of their own for a Mate", () => {
  const src = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8"); assert.doesNotMatch(src("container/coder-agent.mjs"), /pageRequests|PAGES_PER_TURN/); assert.doesNotMatch(src("src/gloopy-pages.mjs"), /export async function (?:keepPages|removePage)/); assert.doesNotMatch(src("src/coder-artifacts.mjs"), /ensureGloopyLink|setGloopyPublic/);
});
test("PM12 a team seat's Mate pages go by the team's rules, as Coder's do: a seat that is shut opens none of them, by link or signed address, a page from before included; open again, they are there", async () => {
  const b = fakeBucket(), at = newPlace(newTeamId()); mate(b, at); oldPages(b, at, [{ id: OLD, title: "Old plan", version: 1, link: LINK, public: true, html: "<h1>Old</h1>" }]); await matePagesReady(b, at);
  await artifactNow(ENV, b, at, { id: "gloopy-main", kind: "gloopy" }, { op: "publish", html: "<h1>New</h1>", title: "New" }, { now: T0, chat: "gloopy-main" }); const p = (await matePages(b, at)).find((x) => x.title === "New"); assert.ok(p && p.link); await post(b, { share: p.id, public: true }, "mates", at);
  const links = (await matePages(b, at)).map((x) => x.link); assert.equal(links.length, 2);
  for (const l of links) assert.equal((await view(b, l, "")).status, 200); const seen = (await view(b, links[0], "")).content;
  b.set(shutKey(at), { at: T0 });
  for (const l of links) { assert.equal(await findLink(b, l), null); assert.equal((await view(b, l, "")).status, 404); assert.equal((await view(b, l, at)).status, 404); } assert.equal((await content(b, links[0], seen)).status, 404, "an address given before it was shut");
  // (The older addresses, of either kind: the route asks placeShut, which is shut with teams off.)
  for (const kind of ["artifact-page", "gloopy-page"]) assert.notEqual((await handleCoder(new Request("https://x/api/coder/" + kind + "/" + at + "/" + OLD + "?t=9999999999999.x"), { ...ENV, CODER_BUCKET: b }, {}, { authUser: async () => null })).status, 200, kind);
  b.m.delete(shutKey(at)); assert.equal((await view(b, links[0], "")).status, 200);
});

test("PM9 a page's saved documents: what the AI is told of their shape is what the page gets (live test 2026-12-29: a page read row.note, and its list stayed empty)", async () => {
  const { runQuery } = await import("../src/coder-artifact-db.mjs"), { readFileSync: read } = await import("node:fs");
  const rows = runQuery({ first: { note: "milk" } }, {}); assert.deepEqual(rows, [{ id: "first", data: { note: "milk" } }]);
  for (const words of [ARTIFACT_TOOL.function.description, MATE_PAGE_TOOL.function.description, read(new URL("../container/coder-page-skills.mjs", import.meta.url), "utf8")]) assert.match(words, /list`? answers an array of \{ id, data, updated_at \}, with the fields inside `?data`?: row\.data\.note, never row\.note/);
});
