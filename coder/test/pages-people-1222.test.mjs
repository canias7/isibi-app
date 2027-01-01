// PAGES AS PEOPLE USE THEM, AT THEIR LIMITS (2026-12-22): Coder's real Worker, app and page wrapper on storage in memory
// (pages-harness-1222.mjs). Made-up accounts, no model call. What each case covers: docs/features/pages.md.
import test from "node:test";
import assert from "node:assert/strict";
import { site, chromium, ORIGIN, WORKER } from "./pages-harness-1222.mjs";

const html = (body, title = "T") => "<!doctype html><html><head><title>" + title + "</title></head><body>" + body + "</body></html>";
const keysOf = (s, id) => [...s.bucket.m.keys()].filter((k) => k.includes(id));
const get = (s, u) => WORKER.fetch(new Request(new URL(u, ORIGIN)), s.env, { waitUntil() {} });
const on = (name, fn) => test(name, { timeout: 120_000 }, async () => { const s = await site(); try { await fn(s); } finally { await s.close(); } });
const web = (name, fn) => test(name, { timeout: 180_000, skip: chromium ? false : "Playwright is not here" }, async () => { const s = await site(); try { await fn(s); } finally { await s.close(); } });
const until = async (what, fn, ms = 20_000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 100)); } throw new Error("never: " + what); };
const text = (page, q) => page.$$eval(q, (l) => l.map((x) => x.textContent));

on("PU1 Delete on the Pages page leaves nothing behind: versions, files, pictures, comments, sharing and shared data go, and their addresses stop working", async (s) => {
  const p = await s.publish("ana", "Plan", html("<p>one</p>"), { capabilities: { state: {}, assets: {} } });
  await s.publish("ana", "Plan", html("<p>two</p>"), { id: p.id, capabilities: { state: {}, assets: {} } });
  const ana = await s.person("ana");
  assert.equal((await ana.api("/page-comments/" + p.linkId, { op: "add", text: "hi" })).status, 200);
  assert.equal((await ana.api("/page-share/" + p.linkId, { who: "bo@example.com", role: "editor" })).status, 200);
  assert.equal((await ana.api("/page-cap/" + p.linkId, { cap: "state", op: "set", args: { key: "a", value: 1 } })).status, 200);
  assert.ok(keysOf(s, p.id).length > 5);
  assert.equal((await ana.api("/pages", { remove: p.id })).status, 200);
  assert.deepEqual(keysOf(s, p.id), []);
  assert.equal((await ana.api("/page-link/" + p.linkId)).status, 404);
  const bo = await s.person("bo");
  assert.deepEqual((await bo.api("/pages")).data.shared || [], []);
});

on("PU2 many changes at the same moment all stay: comments, people, invite links, shared data and the page's database", async (s) => {
  const caps = { state: {}, db: { rules: [{ path: "votes", read: "view", write: "view" }] } };
  const p = await s.publish("ana", "Busy", html("x"), { capabilities: caps });
  const ana = await s.person("ana"), bo = await s.person("bo");
  s.bucket.slow = 3;
  const shares = await Promise.all([ana.api("/page-share/" + p.linkId, { who: "bo@example.com", role: "editor" }), ana.api("/page-share/" + p.linkId, { who: "cy@example.com", role: "viewer" }), ana.api("/page-share/" + p.linkId, { invite: "viewer" })]);
  assert.deepEqual(shares.map((r) => r.status), [200, 200, 200]);
  const sh = (await ana.api("/page-share/" + p.linkId)).data;
  assert.deepEqual([sh.people.length, sh.invites.length], [2, 1]);
  const said = await Promise.all(Array.from({ length: 8 }, (_, i) => (i % 2 ? ana : bo).api("/page-comments/" + p.linkId, { op: "add", text: "c" + i })));
  assert.deepEqual(said.map((r) => r.status), Array(8).fill(200));
  const threads = (await ana.api("/page-comments/" + p.linkId)).data.threads;
  assert.deepEqual(threads.map((t) => t.text).sort(), ["c0", "c1", "c2", "c3", "c4", "c5", "c6", "c7"]);
  await Promise.all(Array.from({ length: 6 }, (_, i) => (i % 2 ? ana : bo).api("/page-comments/" + p.linkId, { op: "reply", thread: threads[0].id, text: "r" + i })));
  assert.equal((await ana.api("/page-comments/" + p.linkId)).data.threads.find((t) => t.id === threads[0].id).replies.length, 6);
  const set = await Promise.all(Array.from({ length: 6 }, (_, i) => (i % 2 ? ana : bo).api("/page-cap/" + p.linkId, { cap: "state", op: "set", args: { key: "k" + i, value: i } })));
  assert.deepEqual(set.map((r) => r.status), Array(6).fill(200));
  assert.equal((await ana.api("/page-cap/" + p.linkId, { cap: "state", op: "list" })).data.value.length, 6);
  const { dbChange } = await import("../src/gloopy-pages.mjs");
  const wrote = await Promise.all(Array.from({ length: 6 }, (_, i) => dbChange(s.bucket, s.people.ana.id, p.id, { op: "set", collection: "votes", doc: "d" + i, data: { i } })));
  assert.deepEqual(wrote.map((r) => !!r.ok), Array(6).fill(true));
  assert.equal((await dbChange(s.bucket, s.people.ana.id, p.id, { op: "list", collection: "votes" })).docs.length, 6);
});

on("PU3 a page made private while a chat publishes it stays private; of two publishes at once, one is told", async (s) => {
  const p = await s.publish("ana", "Secret", html("<p>1</p>"), { public: true });
  const ana = await s.person("ana");
  let once = false;
  s.bucket.onPut = async (k) => { if (!once && k.includes(p.id) && k.endsWith(".html")) { once = true; assert.equal((await ana.api("/page-share/" + p.linkId, { public: false })).status, 200); } };
  await s.publish("ana", "Secret", html("<p>2</p>"), { id: p.id });
  s.bucket.onPut = null;
  assert.equal(once, true);
  assert.equal((await ana.api("/page-share/" + p.linkId)).data.public, false);
  assert.equal((await (await s.person("")).api("/page-link/" + p.linkId)).status, 404);
  s.bucket.slow = 3;
  const two = await Promise.allSettled([s.publish("ana", "Secret", html("<p>A</p>"), { id: p.id }), s.publish("ana", "Secret", html("<p>B</p>"), { id: p.id })]);
  assert.deepEqual(two.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  assert.match(two.find((r) => r.status === "rejected").reason.message, /published from somewhere else at the same moment/);
  assert.deepEqual((await ana.api("/pages", { versions: p.id })).data.versions.map((v) => v.version), [3, 2, 1]);
});

on("PU4 a comment of 4,000 characters is kept whole; one more is refused in words, never cut", async (s) => {
  const p = await s.publish("ana", "Long", html("x")), ana = await s.person("ana");
  const ok = await ana.api("/page-comments/" + p.linkId, { op: "add", text: "é".repeat(4000) });
  assert.equal(ok.data.threads[0].text.length, 4000);
  const no = await ana.api("/page-comments/" + p.linkId, { op: "add", text: "a".repeat(4001) });
  assert.equal(no.status, 400);
  assert.match(no.data.error, /at most 4,000 characters; this one has 4,001/);
  assert.match((await ana.api("/page-comments/" + p.linkId, { op: "reply", thread: ok.data.threads[0].id, text: "a".repeat(9000) })).data.error, /reply is at most 4,000/);
  assert.equal((await ana.api("/page-comments/" + p.linkId)).data.threads.length, 1);
});

on("PU5 every role does what it says: a viewer reads, a commenter comments, only an editor or the owner sends a comment to Coder; taking access away ends all of it", async (s) => {
  const p = await s.publish("ana", "Roles", html("x")), ana = await s.person("ana"), bo = await s.person("bo"), cy = await s.person("cy"), none = await s.person("");
  const as = (role) => ana.api("/page-share/" + p.linkId, { who: "bo@example.com", role });
  const add = () => bo.api("/page-comments/" + p.linkId, { op: "add", text: "from bo" });
  const send = async (t) => (await bo.api("/page-comments/" + p.linkId, { op: "send", thread: t })).data.code || "sent or tried";
  assert.equal((await bo.api("/page-link/" + p.linkId)).status, 404);
  await as("viewer");
  assert.equal((await bo.api("/page-link/" + p.linkId)).data.role, "viewer");
  assert.equal((await add()).status, 403);
  await as("commenter");
  const t = (await add()).data.threads[0].id;
  assert.equal(await send(t), "not_editor");
  assert.equal((await bo.api("/page-share/" + p.linkId, { public: true })).status >= 400, true);
  await as("editor");
  assert.notEqual(await send(t), "not_editor");
  await as("");
  assert.deepEqual([(await bo.api("/page-link/" + p.linkId)).status, (await add()).status], [404, 404]);
  assert.deepEqual([(await cy.api("/page-link/" + p.linkId)).status, (await none.api("/page-link/" + p.linkId)).status], [404, 404]);
});

on("PU6 an older version opens whole and with its scripts, from an address only its owner can get", async (s) => {
  const long = "<main id=m></main><script>document.getElementById('m').textContent='drawn by script'</script><!--" + "x".repeat(300_000) + "--><p>the end</p>";
  const p = await s.publish("ana", "Old", html(long)), ana = await s.person("ana"), bo = await s.person("bo");
  await s.publish("ana", "Old", html("<p>new</p>"), { id: p.id });
  const v = await ana.api("/pages", { view: p.id, version: 1 });
  assert.equal(v.status, 200, JSON.stringify(v.data));
  const r = await get(s, v.data.url), body = await r.text();
  assert.equal(r.status, 200);
  assert.match(body, /the end/);
  assert.match(r.headers.get("content-security-policy"), /sandbox allow-scripts(;|$)/);
  assert.doesNotMatch(r.headers.get("content-security-policy"), /allow-same-origin/);
  assert.equal((await get(s, v.data.url.replace("/v1-", "/v2-"))).status, 404, "the address is for that version only");
  assert.equal((await bo.api("/pages", { view: p.id, version: 1 })).status, 404);
  assert.equal((await ana.api("/pages", { view: p.id, version: 9 })).status, 400);
});

const many = async (s, n) => {
  const u = s.people.ana.id, list = [], put = (k, v) => s.bucket.m.set(k, { v: new TextEncoder().encode(v), e: "z" + s.bucket.m.size });
  for (let i = 0; i < n; i++) { const id = "p" + String(i).padStart(10, "0"), link = ("L" + i).padEnd(22, "x"); list.push({ id, title: "Page " + i, version: 1, at: 1e12 + i, updated: 1e12 + i, link, size: 10 }); put("coder/page-links/" + link + ".json", JSON.stringify({ uid: u, id })); put("coder/" + u + "/artifacts/pages/" + id + ".html", html("<h1>P" + i + "</h1>")); }
  put("coder/" + u + "/artifacts/pages.json", JSON.stringify(list));
};
on("PU7 1,200 pages are listed with a handful of storage reads, the shared and commented ones still marked", async (s) => {
  await many(s, 1200);
  const ana = await s.person("ana"), link = "L7".padEnd(22, "x");
  await ana.api("/page-share/" + link, { who: "bo@example.com", role: "viewer" });
  await ana.api("/page-comments/" + link, { op: "add", text: "hi" });
  let reads = 0; s.bucket.onGet = () => { reads++; };
  const r = await ana.api("/pages");
  assert.equal(r.data.pages.length, 1200);
  assert.ok(reads < 40, reads + " reads");
  const p = r.data.pages.find((x) => x.title === "Page 7");
  assert.deepEqual([p.comments, p.sharedWith.length], [1, 1]);
});

web("PU8 a page's code can't reach the app: no sign-in, no storage, no account calls, no other site, and it can't leave its frame", async (s) => {
  const probe = `<script>window.out={};const T=(n,f)=>{try{const v=f();out[n]=String(v)}catch(e){out[n]="no"}};
    T("top",()=>top.document.title);T("parentStore",()=>parent.localStorage.length);T("parentAuth",()=>parent.Auth);T("ownStore",()=>localStorage.length);T("cookie",()=>document.cookie);T("go",()=>{top.location.href="https://evil.example/";return "asked"});
    Promise.all([fetch("https://gofarther.dev/api/coder/pages",{credentials:"include"}).then(r=>out.api=r.status===200?"read":"no",()=>out.api="no"),fetch("https://evil.example/").then(()=>out.net="read",()=>out.net="no")]).then(()=>out.done=1)</script>`;
  const p = await s.publish("ana", "Probe", html(probe)), ana = await s.person("ana");
  await ana.open(p.linkId);
  const f = await ana.frame();
  await f.waitForFunction(() => window.out && window.out.done);
  const out = await f.evaluate(() => window.out);
  for (const k of ["top", "parentStore", "parentAuth", "ownStore", "cookie", "api", "net"]) assert.equal(out[k], "no", k + ": " + out[k]);
  assert.equal(ana.page.url(), ORIGIN + "/page/" + p.linkId);
});

web("PU9 the Comments panel: a page can't open it, a draft and a reply outlive every redraw, and a failed or refused save keeps the words", async (s) => {
  const p = await s.publish("ana", "Talk", html("<h1>Hello</h1><script>setInterval(()=>parent.postMessage({gfPicked:{selector:'h1',text:'Hello'}},'*'),50)</script>"));
  const ana = await s.person("ana"), g = ana.page;
  await ana.open(p.linkId); await ana.frame();
  await g.waitForTimeout(500);
  assert.equal(await g.isVisible("#pvSide"), false, "opened by the page itself");
  await g.click("#pvComments"); await g.waitForSelector("#pvNewText");
  await g.fill("#pvNewText", "my first words");
  ana.fault = (u, m) => (m === "POST" && u.pathname.includes("page-comments") ? "offline" : null);
  await g.click("#pvPost");
  await g.waitForSelector(".pv-err");
  assert.match(await g.textContent(".pv-err"), /could not be reached/);
  assert.equal(await g.inputValue("#pvNewText"), "my first words");
  ana.fault = (u, m) => (m === "POST" && u.pathname.includes("page-comments") ? 503 : null);
  await g.click("#pvPost"); await until("the server's words", async () => /having trouble/.test(await g.textContent(".pv-err").catch(() => "")));
  ana.fault = null;
  await g.click("#pvPost"); await g.waitForSelector(".pv-th");
  assert.equal(await g.inputValue("#pvNewText"), "");
  await g.click(".pv-acts >> text=Reply"); await g.fill("#pvReplyText", "half a reply"); await g.fill("#pvNewText", "half a comment");
  await g.click(".pv-acts >> text=Resolve"); await g.waitForSelector(".pv-th.is-done");
  assert.deepEqual([await g.inputValue("#pvReplyText"), await g.inputValue("#pvNewText")], ["half a reply", "half a comment"]);
  await g.fill("#pvReplyText", "z".repeat(4001)); await g.click(".pv-th .pv-go");
  await until("refused", async () => /at most 4,000/.test(await g.textContent(".pv-err").catch(() => "")));
  assert.equal((await g.inputValue("#pvReplyText")).length, 4001);
  assert.deepEqual(ana.errors, []);
});

web("PU10 a page that can't be reached now never reads “private or does not exist”, and Try again opens it; the share box says so too and keeps the address", async (s) => {
  const p = await s.publish("ana", "Later", html("<h1>Here</h1>")), ana = await s.person("ana"), g = ana.page;
  ana.fault = (u) => (u.pathname.includes("page-link") ? 500 : null);
  await ana.open(p.linkId); await g.waitForSelector("#pvNone");
  assert.doesNotMatch(await g.textContent("#pvNone"), /private or does not exist/);
  ana.fault = (u) => (u.pathname.includes("page-link") ? "offline" : null);
  await g.click("#pvAgain"); await until("offline words", async () => /Check your connection/.test(await g.textContent("#pvNone").catch(() => "")));
  ana.fault = (u) => (u.pathname.includes("page-share") ? "offline" : null);
  await g.click("#pvAgain");
  assert.equal(await (await ana.frame()).textContent("h1"), "Here");
  await g.click("#pvShare"); await g.waitForSelector("#gfsAgain");
  assert.match(await g.textContent(".gfs-err"), /could not be reached/);
  ana.fault = null;
  await g.click("#gfsAgain"); await g.waitForSelector(".gfs-invite");
  await g.fill(".gfs-invite .gfs-who", "nobody@example.com"); await g.click(".gfs-invite .gfs-go"); await g.waitForSelector(".gfs-err");
  assert.equal(await g.inputValue(".gfs-invite .gfs-who"), "nobody@example.com");
  await g.fill(".gfs-invite .gfs-who", "bo@example.com"); await g.click(".gfs-invite .gfs-go");
  await until("bo is in", async () => (await text(g, ".gfs-person b")).includes("bo"));
  assert.equal(await g.inputValue(".gfs-invite .gfs-who"), "");
});

web("PU11 every open copy follows the page: a new version shows by itself, not over what someone is typing; access taken away closes it", async (s) => {
  const p = await s.publish("ana", "Live", html("<h1>one</h1>")), ana = await s.person("ana"), bo = await s.person("bo");
  await ana.api("/page-share/" + p.linkId, { who: "bo@example.com", role: "commenter" });
  await bo.open(p.linkId); await bo.frame();
  const h1 = async () => { const f = await bo.page.$("#pvFrame").catch(() => null), c = f && await f.contentFrame().catch(() => null); return c ? c.textContent("h1", { timeout: 2000 }).catch(() => "") : ""; }; // (the frame is replaced by a new version: for a moment there is none)
  await s.publish("ana", "Live", html("<h1>two</h1><input id=i>"), { id: p.id });
  await until("the new version", async () => (await h1()) === "two", 25_000);
  await (await bo.frame()).type("#i", "typing");
  await s.publish("ana", "Live", html("<h1>three</h1>"), { id: p.id });
  await bo.page.waitForTimeout(10_000);
  assert.equal(await h1(), "two", "what was being typed is not thrown away");
  await bo.page.click("#pvComments"); await bo.page.waitForSelector("#pvNewText"); await bo.page.fill("#pvNewText", "draft");
  await ana.api("/page-comments/" + p.linkId, { op: "add", text: "from ana" });
  await until("ana's comment", async () => (await text(bo.page, ".pv-th p")).includes("from ana"), 25_000);
  assert.equal(await bo.page.inputValue("#pvNewText"), "draft");
  await ana.api("/page-share/" + p.linkId, { who: "bo@example.com", role: "" });
  await bo.page.waitForSelector("#pvNone", { timeout: 25_000 });
  assert.equal(await bo.page.isVisible("#pvComments"), false);
});

const menu = async (g, id, item) => { await g.click('[data-pg-more="' + id + '"]'); await g.click('[data-pg-' + item + '="' + id + '"]'); };
web("PU12 Versions: View shows an old version drawn by its script; Compare finds a change far down a long page", async (s) => {
  const rows = Array.from({ length: 6000 }, (_, i) => "<i>" + i + "</i>").join("\n");
  const p = await s.publish("ana", "Vers", html("<b id=b></b><script>b.textContent='by script'</script>\n" + rows + "\n<u>old end</u>"));
  await s.publish("ana", "Vers", html("<b id=b></b><script>b.textContent='by script'</script>\n" + rows + "\n<u>new end</u>"), { id: p.id });
  const ana = await s.person("ana"), g = ana.page;
  await ana.pages(); await menu(g, p.id, "vers");
  await g.click('[data-pg-view="1"]');
  const f = await (await g.waitForSelector(".cd-list-vframe")).contentFrame();
  await f.waitForFunction(() => document.getElementById("b") && document.getElementById("b").textContent === "by script");
  assert.doesNotMatch(await g.getAttribute(".cd-list-vframe", "sandbox"), /same-origin/);
  await g.click("[data-pg-cmp]"); await g.waitForSelector(".cd-list-diff");
  assert.deepEqual([(await text(g, ".cd-list-diff .is-del")).join(), (await text(g, ".cd-list-diff .is-add")).join()].map((x) => x.replace(/<\/?\w+>/g, "")), ["- old end", "+ new end"]);
});

web("PU13 a list of 300 pages: a screenful of previews, none loaded again by a menu or a pin, and those far away let go", async (s) => {
  await many(s, 300);
  const ana = await s.person("ana"), g = ana.page;
  await ana.pages(); await g.waitForSelector(".cd-pgc-frame"); await g.waitForTimeout(1500);
  const loads = () => ana.seen.filter((x) => /page-link\//.test(x)).length, frames = () => g.$$eval(".cd-pgc-frame", (l) => l.length);
  const n = loads();
  assert.ok(n > 5 && n < 40, n + " previews loaded");
  await g.click("[data-pg-more]"); await g.waitForSelector(".cd-pgc-menu:not([hidden])"); await g.keyboard.press("Escape");
  await menu(g, "p0000000295", "pin"); await g.waitForSelector(".cd-pgc.is-pinned"); await g.waitForTimeout(800);
  assert.equal(await g.$eval(".cd-pgc", (c) => c.dataset.pg), "p0000000295");
  // (A row that came into reach as the list scrolled to the menu is loaded for the first time: not counted.)
  const got = ana.seen.filter((x) => /page-link\//.test(x)), again = got.length - new Set(got).size;
  assert.ok(again <= 1, again + " loaded again");
  await g.locator(".cd-pgc").last().scrollIntoViewIfNeeded(); await g.waitForTimeout(1500);
  assert.ok((await frames()) < 60, (await frames()) + " held");
  assert.equal(await g.$eval(".cd-pgc", (c) => c.querySelectorAll("iframe").length), 0, "the first is let go");
});

web("PU14 a preview that never finished is shown without its scripts next time, until the page changes", async (s) => {
  const p = await s.publish("ana", "Loop", html("<h1>words</h1><script>window.ran=1</script>")), ana = await s.person("ana"), g = ana.page;
  await g.goto(ORIGIN + "/page/" + p.linkId); await g.evaluate((l) => localStorage.setItem("gfPagePreview:" + l, "1"), p.linkId);
  const inner = async () => { await ana.pages(); const w = await (await g.waitForSelector(".cd-pgc-frame")).contentFrame(); return (await w.waitForSelector("#pvFrame")).getAttribute("sandbox"); };
  await g.waitForTimeout(100);
  await g.evaluate((l) => localStorage.setItem("gfPagePreview:" + l, "1"), p.linkId);
  assert.doesNotMatch(await inner(), /allow-scripts/);
  await s.publish("ana", "Loop", html("<h1>fixed</h1>"), { id: p.id });
  assert.match(await inner(), /allow-scripts/);
});

web("PU15 a page asking for two devices at once gets one question at a time", async (s) => {
  const p = await s.publish("ana", "Dev", html("<script>claude.use('device').then(d=>{for(const k of ['camera','microphone'])d.request(k).catch(()=>{})})</script>"), { capabilities: { device: { use: ["camera", "microphone"] } } });
  const ana = await s.person("ana"), g = ana.page;
  await ana.open(p.linkId); await g.waitForSelector("#pvAsk"); await g.waitForTimeout(500);
  assert.equal((await g.$$(".pv-ask")).length, 1);
  await g.click(".pv-ask .is-k");
  await until("the second", async () => /microphone/.test((await text(g, ".pv-ask p")).join()));
  await g.click(".pv-ask .mks-b:not(.is-k)");
  assert.equal((await g.$$(".pv-ask")).length, 0);
});

web("PU16 a comment on a part that changed or is gone says so; one on a moved part still finds it", async (s) => {
  const p = await s.publish("ana", "Parts", html("<p>alpha</p><p>beta</p><p>gamma</p>")), ana = await s.person("ana"), g = ana.page;
  for (const [sel, t] of [["p:nth-of-type(1)", "alpha"], ["p:nth-of-type(2)", "beta"], ["p:nth-of-type(3)", "gamma"]]) await ana.api("/page-comments/" + p.linkId, { op: "add", text: "on " + t, anchor: { selector: sel, text: t } });
  await s.publish("ana", "Parts", html("<p>new words</p><p>gamma</p>"), { id: p.id });
  await ana.open(p.linkId); const f = await ana.frame(); await f.waitForSelector("p");
  await g.click("#pvComments"); await g.waitForSelector(".pv-q");
  const press = async (t) => { await g.click('.pv-q >> text="“' + t + '”"'); await g.waitForTimeout(400); return (await text(g, ".pv-th .pv-anchor")).join(); };
  assert.match(await press("alpha"), /has changed since/);
  assert.equal(await press("gamma"), "");
  assert.deepEqual(await f.$$eval("p", (l) => l.map((x) => !!x.style.outline)), [false, true]);
  await s.publish("ana", "Parts", html("<div>all new</div>"), { id: p.id }); await g.reload(); await ana.frame();
  await g.click("#pvComments"); await g.waitForSelector(".pv-q");
  assert.match(await press("beta"), /no longer on the page/);
});

web("PU17 on a phone, light and dark: the list, its menu, Versions, the share box, the page window and the page with its comments all fit", async (s) => {
  const p = await s.publish("ana", "A page with a long name that goes on and on and on for a phone", html("<h1>one</h1>"));
  await s.publish("ana", "Phone", html("<h1>two</h1>"), { id: p.id });
  for (const theme of ["light", "dark"]) {
    const ana = await s.person("ana", { width: 390, height: 844, phone: true, theme }), g = ana.page;
    if (theme === "light") { await ana.api("/page-share/" + p.linkId, { who: "bo@example.com", role: "viewer" }); await ana.api("/page-share/" + p.linkId, { invite: "viewer" }); await ana.api("/page-comments/" + p.linkId, { op: "add", text: "W".repeat(500) }); }
    const fits = async (what, q) => { await g.waitForSelector(q); const r = await g.$eval(q, (x) => { const b = x.getBoundingClientRect(); return [b.left, b.right, document.documentElement.scrollWidth]; }); assert.ok(r[0] >= 0 && r[1] <= 390 && r[2] <= 390, theme + " " + what + ": " + r); };
    await ana.pages(); await fits("list", ".cd-pgc");
    await g.click('[data-pg-more="' + p.id + '"]'); await fits("menu", ".cd-pgc-menu:not([hidden])");
    await g.click('[data-pg-vers="' + p.id + '"]'); await g.click('[data-pg-view="1"]'); await fits("versions", ".cd-list-vframe"); await g.click(".mm-vers [data-x]"); await g.waitForSelector(".mm-vers", { state: "detached" });
    await g.click('.cd-pgc[data-pg="' + p.id + '"] .cd-pgc-name'); await g.waitForSelector("#cdPageWin"); await fits("window", "#cdPageWin");
    await ana.open(p.linkId); await ana.frame(); await g.click("#pvComments"); await g.waitForSelector(".pv-th"); await fits("comments", ".pv-th"); await g.click("#pvComments");
    await g.click("#pvShare"); await g.waitForSelector(".gfs-people"); await fits("share", ".gfs-box");
    assert.deepEqual(await g.$eval(".gfs-box", (x) => { const b = x.getBoundingClientRect(); return [b.left, b.width, Math.round(innerHeight - b.bottom)]; }), [0, 390, 0], "from the bottom, as New skill");
    assert.equal(await g.$eval(".gfs-ver label", (x) => getComputedStyle(x).display), "flex");
    assert.deepEqual(ana.errors, []);
  }
});

on("PU18 the limits, each refused in words: 200 threads, 100 replies, a page over 32 MiB; a label and a name past their length are shortened", async (s) => {
  const p = await s.publish("ana", "N".repeat(300), html("x")), ana = await s.person("ana");
  assert.equal((await ana.api("/pages")).data.pages[0].title.length <= 80, true);
  const k = "coder/" + s.people.ana.id + "/artifacts/comments/" + p.id + ".json", t = (i) => ({ id: "c" + String(i).padStart(8, "0"), anchor: null, by: { uid: "x", name: "ana" }, at: 1, text: "t" + i, resolved: false, replies: [] });
  await s.bucket.put(k, JSON.stringify({ threads: Array.from({ length: 200 }, (_, i) => t(i)) }));
  assert.match((await ana.api("/page-comments/" + p.linkId, { op: "add", text: "one more" })).data.error, /200 comment threads/);
  await s.bucket.put(k, JSON.stringify({ threads: [{ ...t(0), replies: Array.from({ length: 100 }, (_, i) => t(i + 1)) }] }));
  assert.match((await ana.api("/page-comments/" + p.linkId, { op: "reply", thread: "c00000000", text: "one more" })).data.error, /100 replies/);
  await assert.rejects(s.publish("ana", "Huge", html("x".repeat(33 * 1024 * 1024))), /at most 32 MiB/);
  await s.publish("ana", "Near", html("x".repeat(31 * 1024 * 1024)));
});

on("PU19 an invite link works for a signed-in person and nobody else; turned off, or its page deleted, it says so", async (s) => {
  const p = await s.publish("ana", "Inv", html("x")), ana = await s.person("ana"), bo = await s.person("bo"), none = await s.person("");
  const make = async (role) => (await ana.api("/page-share/" + p.linkId, { invite: role })).data.invites.at(-1).token;
  const t = await make("commenter");
  assert.equal((await none.api("/invite/" + t)).status, 401);
  assert.equal((await bo.api("/invite/" + t, {})).data.has, "commenter");
  assert.equal((await bo.api("/page-link/" + p.linkId)).data.role, "commenter");
  const low = await make("viewer");
  await bo.api("/invite/" + low, {});
  assert.equal((await bo.api("/page-link/" + p.linkId)).data.role, "commenter", "a lower invite takes nothing away");
  await ana.api("/page-share/" + p.linkId, { revokeInvite: t });
  assert.equal((await bo.api("/invite/" + t)).status, 404);
  await ana.api("/pages", { remove: p.id });
  assert.equal((await bo.api("/invite/" + low)).status, 404);
});

web("PU20 a page with files beside it: its script and picture load, commenting on one element works, and an older version opens with its own files", async (s) => {
  const file = (path, contentType, t) => ({ [path]: { type: contentType, data: Buffer.from(t).toString("base64") } });
  const page = html('<h1 id="t">x</h1><img id="p" src="pic.svg"><script src="app.js"></script>');
  const pic = file("pic.svg", "image/svg+xml", '<svg xmlns="http://www.w3.org/2000/svg" width="7" height="7"/>');
  const p = await s.publish("ana", "Files", page, { files: { ...file("app.js", "text/javascript", "t.textContent='first'"), ...pic } });
  await s.publish("ana", "Files", page, { id: p.id, files: { ...file("app.js", "text/javascript", "t.textContent='second'"), ...pic } });
  const ana = await s.person("ana"), g = ana.page;
  await ana.open(p.linkId); const f = await ana.frame();
  await f.waitForFunction(() => document.getElementById("t") && document.getElementById("t").textContent === "second" && document.getElementById("p").naturalWidth === 7);
  await g.click("#pvComments"); await g.click("#pvPick"); await f.click("#t");
  await until("picked", async () => /On: “second”/.test((await text(g, ".pv-new .pv-anchor")).join()));
  await ana.pages(); await menu(g, p.id, "vers"); await g.click('[data-pg-view="1"]');
  const old = await (await g.waitForSelector(".cd-list-vframe")).contentFrame();
  await old.waitForFunction(() => document.getElementById("t") && document.getElementById("t").textContent === "first");
});

on("PU21 the newest 50 versions are kept; a page's shared data stops at 256 KB and 100 files added by people, each in words", async (s) => {
  const p = await s.publish("ana", "Many", html("v1"), { capabilities: { state: {}, assets: { upload: "interact" } } }), ana = await s.person("ana");
  const lk = "coder/" + s.people.ana.id + "/artifacts/pages.json", list = JSON.parse(await (await s.bucket.get(lk)).text());
  list[0].version = 50; list[0].versions = Array.from({ length: 50 }, (_, i) => ({ version: i + 1, at: new Date(i * 1000).toISOString(), size: 2 })); await s.bucket.put(lk, JSON.stringify(list));
  for (const v of ["v51", "v52"]) await s.publish("ana", "Many", html(v), { id: p.id });
  const v = (await ana.api("/pages", { versions: p.id })).data.versions;
  assert.deepEqual([v.length, v[0].version, v.at(-1).version], [50, 52, 3]);
  const put = (key, n) => ana.api("/page-cap/" + p.linkId, { cap: "state", op: "set", args: { key, value: "x".repeat(n) } });
  let last; for (let i = 0; i < 40; i++) { last = await put("k" + i, 15_000); if (last.status !== 200) break; }
  assert.equal(last.status, 413); assert.match(last.data.error, /256 KB/);
  const up = async () => { const u = s.people.ana, r = await WORKER.fetch(new Request(ORIGIN + "/api/coder/page-cap/" + p.linkId + "?cap=assets&op=upload&name=a.txt", { method: "POST", headers: { authorization: "Bearer " + u.token, "x-coder-proof": u.proof, "content-type": "text/plain", origin: ORIGIN }, body: "hi" }), s.env, { waitUntil() {} }); return { status: r.status, data: await r.json() }; };
  for (let i = 0; i < 100; i++) { const r = await up(); assert.equal(r.status, 200, i + JSON.stringify(r.data)); }
  const no = await up(); assert.equal(no.status, 413); assert.match(no.data.error, /100 files/);
});

web("PU22 the Pages screen with Coder out of reach: each button says so and the list stays", async (s) => {
  const p = await s.publish("ana", "Stay", html("x")), ana = await s.person("ana"), g = ana.page;
  await ana.pages();
  for (const [how, words] of [["offline", /could not be reached/], [503, /having trouble/]]) for (const b of ["pin", "vers", "pause", "del"]) {
    ana.fault = (u, m) => (m === "POST" && u.pathname === "/api/coder/pages" ? how : null);
    await menu(g, p.id, b);
    if (b === "del") await g.click(".cd-sure-yes");
    await until(b + " " + how, async () => words.test((await text(g, ".cd-list-err")).join()));
    assert.equal((await g.$$(".cd-pgc")).length, 1);
    ana.fault = null; await g.selectOption("#cdPgSort", "name"); await g.selectOption("#cdPgSort", "updated"); // (drawn again, without the error)
  }
  assert.deepEqual(ana.errors, []);
});
