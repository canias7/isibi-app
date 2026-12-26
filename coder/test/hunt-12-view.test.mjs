// THE PAGE VIEWER AND WHAT A PAGE GETS FROM IT (2026-12-26): Coder's real Worker and wrapper in a browser.
import test from "node:test";
import assert from "node:assert/strict";
import { site, chromium } from "./pages-harness-1222.mjs";
const on = (name, fn, browser = true) => test(name, { timeout: 120_000, skip: chromium || !browser ? false : "Playwright is not here" }, async () => { const s = await site(); try { await fn(s); } finally { await s.close(); } });
const file = (t) => ({ data: Buffer.from(t).toString("base64") });
const until = async (what, fn, ms = 20_000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn().catch(() => 0); if (v) return v; await new Promise((r) => setTimeout(r, 100)); } throw new Error("never: " + what); };
const shown = async (me) => { const f = await me.frame(); await f.waitForSelector("#ok", { state: "attached" }); return f; };

const BODY = "<title>T</title><script>window.early=!!(window.claude&&window.claude.use)</script><header class=top><p id=ok>hi</p></header>";
for (const [what, html] of [["no head at all", "<!doctype html>" + BODY], ["html but no head", "<!doctype html><html lang=en>" + BODY + "</html>"], ["a head", "<!doctype html><html><head>" + BODY.replace("<header", "</head><body><header") + "</body></html>"]])
  on("VW1 a page with " + what + " opens in standards mode with its live tools ready for its first script, alone or with files beside it", async (s) => {
    const me = await s.person("ana");
    for (const files of [undefined, { "a.txt": file("a") }]) {
      const p = await s.publish("ana", "T", html, { capabilities: { state: {} }, ...(files ? { files } : {}) });
      await me.open(p.linkId);
      const f = await shown(me);
      assert.deepEqual(await f.evaluate(() => [document.compatMode, window.early, document.querySelector("header").firstElementChild.id]), ["CSS1Compat", true, "ok"]);
    }
  });
on("VW2 a diagram's line breaks are kept on a page with files beside it", async (s) => {
  const p = await s.publish("ana", "T", '<!doctype html><html><head></head><body><pre class="mermaid">a[one<br>two]</pre><p id=ok></p></body></html>', { files: { "a.txt": file("a") } });
  const me = await s.person("ana"); await me.open(p.linkId);
  assert.equal(await (await shown(me)).$eval("pre", (n) => n.textContent), "a[one<br>two]");
});
on("VW3 a page that asks for its newest version still cannot save over it from an older copy", async (s) => {
  const html = (t) => "<!doctype html><html><head></head><body><p id=ok>" + t + "</p></body></html>";
  const p = await s.publish("ana", "T", html("one"), { capabilities: { artifact: {} } });
  const me = await s.person("ana"); await me.open(p.linkId);
  const f = await shown(me);
  await f.evaluate(() => window.claude.use("artifact").then((a) => (window.A = a)));
  await s.publish("ana", "T", html("two"), { id: p.id });
  assert.equal(await f.evaluate(() => window.A.version().then((v) => v.version)), 2);
  assert.equal(await f.evaluate(() => window.A.publish("<!doctype html><p id=ok>mine</p>").then(() => "saved", (e) => e.code)), "conflict");
});
on("VW4 a refused shared-data write hands the page the live value to merge with", async (s) => {
  const p = await s.publish("ana", "T", "<!doctype html><html><head></head><body><p id=ok></p></body></html>", { capabilities: { state: {} } });
  const me = await s.person("ana"); await me.open(p.linkId);
  const f = await shown(me);
  const got = await f.evaluate(async () => { const st = await window.claude.use("state"); await st.set("k", 1); await st.set("k", 2); return st.set("k", 3, { version: 1 }).catch((e) => [e.code, e.value]); });
  assert.deepEqual(got, ["conflict", { value: 2, version: 2 }]);
});
on("VW5 a private page is still there after it saves itself while it makes other calls", async (s) => {
  const p = await s.publish("ana", "T", "<!doctype html><html><head></head><body><p id=ok>one</p></body></html>", { capabilities: { state: {}, artifact: {} } });
  const me = await s.person("ana");
  await me.open(p.linkId);
  const f = await shown(me);
  await me.page.evaluate(() => { const was = window.Auth.accessToken; window.Auth.accessToken = async () => { await new Promise((r) => setTimeout(r, 300)); return was(); }; });
  // (A call right after the save: the sign-in is being asked for again just as the page opens its new version.)
  await f.evaluate(async () => { const st = await window.claude.use("state"), a = await window.claude.use("artifact"); await a.publish("<!doctype html><p id=ok>two</p>"); st.get("k").catch(() => {}); await new Promise((r) => setTimeout(r, 200)); }).catch(() => {});
  await until("the new version", async () => /two/.test(await (await me.frame()).textContent("#ok")) || (await me.page.$("#pvNone")));
  assert.equal(await me.page.$("#pvNone"), null);
});
on("VW6 two connector tools asked for at once are two questions, and a yes to one is not a yes to the other", async (s) => {
  const p = await s.publish("ana", "T", "<!doctype html><html><head></head><body><p id=ok></p></body></html>", { capabilities: { mcp: { servers: [{ server: "Shop", tools: ["read", "write"], write: true }] } } });
  const me = await s.person("ana"), ok = {}, approved = [];
  await me.page.route("**/api/coder/page-cap/**", async (r) => {
    const b = r.request().postDataJSON(), t = b.args.tool;
    const say = (status, x) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(x) });
    if (b.op === "approve") { ok[t] = true; approved.push(t); return say(200, { ok: true, value: {} }); }
    return ok[t] ? say(200, { ok: true, value: t }) : say(403, { ok: false, code: "needs_approval", error: "Allow " + t + "?" });
  });
  await me.open(p.linkId);
  const f = await shown(me);
  await f.evaluate(async () => { const m = await window.claude.use("mcp"); window.R = {}; for (const t of ["read", "write"]) m.callTool("Shop", t).then((v) => { R[t] = v; }, (e) => { R[t] = e.code; }); });
  await until("a question", () => me.page.$("#pvAsk"));
  const first = await me.page.textContent("#pvAsk p");
  await me.page.click("#pvAsk .pv-go");
  await until("the other question", async () => { const q = await me.page.$("#pvAsk p"); return q && (await q.textContent()) !== first; });
  await me.page.click("#pvAsk button:not(.pv-go)");
  await until("both answered", () => f.evaluate(() => Object.keys(R).length === 2));
  assert.equal(approved.length, 1); assert.equal(first, "Allow " + approved[0] + "?");
});
on("VW7 on the Pages list, a page's card says Shared as soon as someone is invited, and Private again when they are taken off", async (s) => {
  await s.publish("ana", "Plan", "<!doctype html><p>x</p>");
  const me = await s.person("ana"); await me.pages();
  const says = (t) => until(t, async () => (await me.page.textContent(".cd-pgc-meta")).includes(t), 8000);
  await says("Private");
  await me.page.click("[data-pg-more]"); await me.page.click("[data-pg-share]");
  await me.page.fill("#gfsShare .gfs-who", "bo@example.com"); await me.page.click("#gfsShare .gfs-invite .gfs-go");
  await says("Shared");
  await me.page.click("#gfsShare .gfs-person .gfs-rm"); await says("Private");
});
