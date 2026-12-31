// INVITE LINKS FOR PAGES (2026-12-07; Claude Code's artifact sharing: "Create invite link" with a role, Copy, turn it off;
// the person who opens it accepts it; given an invite link, the read says it is an invitation, never accepts it).
// No model calls: the server's routes run on a fake bucket, the browser's on Playwright with the real scripts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { artifactNow } from "../src/coder-artifacts.mjs";
import { rememberPerson, setPerson, readShare, readInvites, findInvite, acceptInvite, makeInvite, dropShare } from "../src/coder-artifact-share.mjs";
import { pageLiveRoute } from "../src/coder-artifact-live.mjs";
import { inviteRoute, INVITE_GONE } from "../src/coder-artifact-invite.mjs";
import { inviteHtml, INVITE_PATH } from "../src/coder-page.mjs";
import { artifactInviteOf, artifactInputProblem, INVITE_LINK_TEXT } from "../container/coder-resources.mjs";
import { webFetchRun } from "../container/coder-agent.mjs";

function fakeBucket() {
  const m = new Map();
  return {
    m,
    async get(k) { if (!m.has(k)) return null; const v = m.get(k); return { text: async () => String(v) }; },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}
const ANA = { id: "u1", email: "ana@test.dev" }, BO = { id: "u2", email: "bo@test.dev" }, CY = { id: "u3", email: "cy@test.dev" };
const PAGE = "<!doctype html><html><head><title>Plan</title></head><body>one</body></html>";
async function fixture() {
  const bucket = fakeBucket();
  const env = { CODER_ON: "on", CODER_BUCKET: bucket, CODER_TOKEN_KEY: "k".repeat(40), CODER_USERS: "ana@test.dev,bo@test.dev,cy@test.dev", APP_ORIGIN: "https://gofarther.dev" };
  for (const u of [ANA, BO, CY]) { await rememberPerson(bucket, u); await bucket.put("coder/" + u.id + "/profile.json", JSON.stringify({ email: u.email })); }
  const r = await artifactNow(env, bucket, "u1", {}, { html: PAGE, title: "Plan" }, { chat: "chat-one" });
  assert.equal(r.ok, true);
  return { bucket, env, id: r.id, link: String(r.pageLink).split("/page/")[1], pageLink: r.pageLink };
}
async function share(fx, user, method = "GET", body) {
  const url = new URL("https://gofarther.dev/api/coder/page-share/" + fx.link);
  const req = new Request(url, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  const r = await pageLiveRoute(req, fx.env, fx.bucket, ["page-share", fx.link], url, { who: async () => user, coderAs: async () => ({}) });
  return { status: r.status, data: await r.json() };
}
async function invite(fx, user, token, method = "GET") {
  const r = await inviteRoute(new Request("https://gofarther.dev/api/coder/invite/" + token, { method }), fx.env, fx.bucket, token, async () => user);
  return { status: r.status, data: await r.json() };
}

test("I1 the owner creates an invite link with a role; it is listed with its address; only the owner can", async () => {
  const fx = await fixture();
  const r = await share(fx, ANA, "POST", { invite: "commenter" });
  assert.equal(r.status, 200);
  assert.match(r.data.inviteUrl, /^https:\/\/gofarther\.dev\/invite\/[A-Za-z0-9]{22}$/);
  assert.equal(r.data.invites.length, 1);
  assert.equal(r.data.invites[0].role, "commenter");
  assert.equal(r.data.invites[0].url, r.data.inviteUrl);
  assert.equal((await share(fx, ANA, "POST", { invite: "owner" })).status, 400, "only the three roles");
  await setPerson(fx.env, fx.bucket, "u1", fx.id, "bo", "editor");
  assert.equal((await share(fx, BO, "POST", { invite: "viewer" })).status, 403, "an editor cannot make invite links");
  // (Inviting by name keeps the invite links, and the invite links keep the people.)
  assert.equal((await readInvites(fx.bucket, "u1", fx.id)).length, 1);
  assert.equal((await readShare(fx.bucket, "u1", fx.id)).length, 1);
});

test("I2 accepting adds the person with the link's role; the page shows on their Pages list; never lowers a role", async () => {
  const fx = await fixture();
  const token = (await share(fx, ANA, "POST", { invite: "commenter" })).data.inviteUrl.split("/invite/")[1];
  const g = await invite(fx, BO, token);
  assert.deepEqual({ title: g.data.title, owner: g.data.owner, role: g.data.role, has: g.data.has }, { title: "Plan", owner: "ana", role: "commenter", has: undefined });
  assert.equal((await readShare(fx.bucket, "u1", fx.id)).length, 0, "opening it accepts nothing");
  const a = await invite(fx, BO, token, "POST");
  assert.equal(a.status, 200);
  assert.equal(a.data.has, "commenter");
  assert.equal(a.data.link, fx.pageLink);
  const people = await readShare(fx.bucket, "u1", fx.id);
  assert.deepEqual(people.map((p) => [p.uid, p.role]), [["u2", "commenter"]]);
  const mine = JSON.parse(await (await fx.bucket.get("coder/u2/artifacts/shared-with-me.json")).text());
  assert.deepEqual(mine.map((x) => [x.owner, x.id]), [["u1", fx.id]]);
  assert.equal((await invite(fx, BO, token)).data.has, "commenter", "the second look says they have it");
  // An editor who accepts a viewer link stays an editor.
  await setPerson(fx.env, fx.bucket, "u1", fx.id, "cy", "editor");
  const vt = (await makeInvite(fx.bucket, "u1", fx.id, "viewer")).token;
  assert.equal((await acceptInvite(fx.bucket, vt, CY)).role, "editor");
  // The owner opening their own link: nothing changes.
  assert.equal((await acceptInvite(fx.bucket, vt, ANA)).role, "owner");
});

test("I3 a link turned off, or a page deleted, stops working; signed out learns nothing", async () => {
  const fx = await fixture();
  const token = (await share(fx, ANA, "POST", { invite: "viewer" })).data.inviteUrl.split("/invite/")[1];
  assert.equal((await invite(fx, null, token)).status, 401);
  const off = await share(fx, ANA, "POST", { revokeInvite: token });
  assert.equal(off.status, 200);
  assert.deepEqual(off.data.invites, []);
  assert.equal(await findInvite(fx.bucket, token), null);
  const r = await invite(fx, BO, token, "POST");
  assert.equal(r.status, 404);
  assert.equal(r.data.error, INVITE_GONE);
  assert.equal((await readShare(fx.bucket, "u1", fx.id)).length, 0);
  assert.equal((await share(fx, ANA, "POST", { revokeInvite: token })).status, 400);
  assert.equal((await invite(fx, BO, "not-a-token")).status, 404);
  const t2 = (await makeInvite(fx.bucket, "u1", fx.id, "viewer")).token;
  await dropShare(fx.bucket, "u1", fx.id);
  assert.equal(await findInvite(fx.bucket, t2), null);
});

test("I4 the routes and the page: /invite/<token> serves the Accept page; /api/coder/invite needs a CODER_USERS sign-in", () => {
  assert.ok(INVITE_PATH.test("/invite/abcdefghijklmnopqrstuv"));
  assert.ok(!INVITE_PATH.test("/invite/short"));
  assert.match(inviteHtml(), /<script src="\/invite-view\.js"><\/script>/);
  const w = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
  assert.match(w, /INVITE_PATH\.test\(url\.pathname\)/);
  const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  assert.match(routes, /parts\[0\] === "invite"[\s\S]{0,400}coderAllowed\(env, u\)/);
  for (const f of ["../public/invite-view.js", "../public/page-share.js"]) assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), "utf8"), /Claude|Anthropic/);
});

test("I5 the AI side: an invite link given to the read or to web_fetch is named an invitation, never fetched or accepted", async () => {
  const u = "https://gofarther.dev/invite/abcdefghijklmnopqrstuv";
  assert.equal(artifactInviteOf(u), "abcdefghijklmnopqrstuv");
  assert.equal(artifactInviteOf("https://test.gofarther.dev/invite/abcdefghijklmnopqrstuv?x=1"), "abcdefghijklmnopqrstuv");
  assert.equal(artifactInviteOf("https://gofarther.dev/page/abcdefghijklmnopqrstuv"), "");
  assert.equal(artifactInviteOf("https://example.com/invite/abcdefghijklmnopqrstuv"), "");
  assert.equal(artifactInputProblem({ action: "read", url: u }), INVITE_LINK_TEXT);
  assert.match(INVITE_LINK_TEXT, /invitation link/);
  assert.match(INVITE_LINK_TEXT, /Accept invite/);
  assert.match(INVITE_LINK_TEXT, /paste the page's own link/);
  let fetched = false;
  const r = await webFetchRun({ exec: async () => { fetched = true; return { code: 1, out: "" }; }, fetch: async () => { fetched = true; } }, { args: { url: u, prompt: "what is it" }, chat: "c" });
  assert.equal(r.out, INVITE_LINK_TEXT);
  assert.equal(fetched, false);
});

// ── IN THE BROWSER ──
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const SHOTS = process.env.INVITE_1207_SHOTS || "";
const PUB = new URL("../public/", import.meta.url).pathname;

test("I6 the share box: Create invite link, the link with Copy and Turn off (the real server route)", { skip: !chromium }, async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  const fx = await fixture();
  await setPerson(fx.env, fx.bucket, "u1", fx.id, "bo", "viewer");
  const css = ["coder.css", "mate-skills.css", "page-share.css"].map((f) => readFileSync(path.join(PUB, f), "utf8")).join("\n"), js = readFileSync(path.join(PUB, "page-share.js"), "utf8");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 600 }, deviceScaleFactor: 2, colorScheme: "light" });
    await page.exposeFunction("srv", async (body) => share(fx, ANA, body ? "POST" : "GET", body ? JSON.parse(body) : undefined));
    await page.setContent("<!doctype html><html><head><style>body{background:#f7f6f3}" + css + "</style></head><body><div id=gfApp></div><script>" + js + "</script></body></html>");
    await page.evaluate((link) => { window.GFShare.open({ link, focus: false, api: (p, o) => window.srv(o && o.body ? o.body : "") }); }, fx.link);
    await page.waitForSelector("#gfsMakeInvite");
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "invite-1207-button.png") });
    await page.selectOption(".gfs-inv-make select", "commenter");
    await page.click("#gfsMakeInvite");
    await page.waitForSelector(".gfs-inv-url");
    const url = await page.inputValue(".gfs-inv-url");
    assert.match(url, /^https:\/\/gofarther\.dev\/invite\/[A-Za-z0-9]{22}$/);
    assert.match(await page.textContent(".gfs-inv"), /Can comment/);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "invite-1207-link.png") });
    assert.equal((await readInvites(fx.bucket, "u1", fx.id))[0].role, "commenter");
    await page.click(".gfs-inv button:has-text('Turn off')");
    await page.waitForFunction(() => !document.querySelector(".gfs-inv"));
    assert.deepEqual(await readInvites(fx.bucket, "u1", fx.id), []);
  } finally { await browser.close(); }
});

test("I7 the Accept page: signed in, it shows Accept invite; clicking it joins the page (the real route and script)", { skip: !chromium }, async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  const fx = await fixture();
  const token = (await makeInvite(fx.bucket, "u1", fx.id, "editor")).token;
  const view = readFileSync(path.join(PUB, "invite-view.js"), "utf8");
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 640, height: 480 }, deviceScaleFactor: 2, colorScheme: "light" });
    const page = await ctx.newPage();
    let signedIn = true;
    await page.route("https://gofarther.dev/**", async (route) => {
      const u = new URL(route.request().url());
      if (u.pathname.startsWith("/invite/")) return route.fulfill({ contentType: "text/html", body: inviteHtml() });
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: "window.Auth={isSignedIn:()=>" + signedIn + ",accessToken:async()=>'t',proof:()=>'p'};" });
      if (u.pathname === "/invite-view.js") return route.fulfill({ contentType: "text/javascript", body: view });
      if (u.pathname.startsWith("/api/coder/invite/")) {
        const r = await invite(fx, route.request().headers()["authorization"] ? BO : null, u.pathname.split("/").pop(), route.request().method());
        return route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.data) });
      }
      return route.fulfill({ status: 404, body: "" });
    });
    await page.goto("https://gofarther.dev/invite/" + token);
    await page.waitForSelector("#ivAccept");
    assert.match(await page.textContent("#ivBox"), /ana invited you to edit this page\./);
    assert.equal((await readShare(fx.bucket, "u1", fx.id)).length, 0, "nothing accepted by opening it");
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "invite-1207-accept.png") });
    await page.click("#ivAccept");
    await page.waitForSelector("text=You joined “Plan”");
    assert.equal(await page.getAttribute("a.iv-go", "href"), fx.pageLink);
    assert.deepEqual((await readShare(fx.bucket, "u1", fx.id)).map((p) => [p.uid, p.role]), [["u2", "editor"]]);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "invite-1207-accepted.png") });
    signedIn = false;
    await page.goto("https://gofarther.dev/invite/" + token);
    await page.waitForSelector("text=Sign in to Coder, then open this link again to accept.");
  } finally { await browser.close(); }
});
