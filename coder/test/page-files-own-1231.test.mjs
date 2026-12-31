// A PAGE'S FILES ARE FOR THE PAGE (2026-12-31): a published page's own script and style load on the page, in a real browser with the real
// Worker code behind it, and are not given to the app's own pages as a script, a style or a worker of theirs. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createRequire } from "node:module";
import { joined } from "./fixtures/joined.mjs";
import { artifactNow } from "../src/coder-artifacts.mjs";
import { filesAddress } from "../src/coder-artifact-files.mjs";
import { handleCoder } from "../src/coder-routes.mjs";

let chromium = null; try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
if (!chromium && process.env.CODER_TESTS_NEED_BROWSER) throw new Error("playwright is needed");
const b64 = (t) => Buffer.from(t).toString("base64");

test("a published page's files load on the page, and never as the app's own", { skip: !chromium && "playwright not installed", timeout: 60_000 }, async () => {
  const J = await joined({}), ana = J.person("ana@x.example"), { env, bucket } = J.w;
  const srv = http.createServer(async (q, a) => {
    if (q.url === "/app") { a.writeHead(200, { "content-type": "text/html", "content-security-policy": "script-src 'self' 'unsafe-eval'; worker-src 'self'" }); return a.end("<p id=o>app</p>"); }
    const r = await handleCoder(new Request("https://gofarther.test" + q.url, { method: q.method, headers: q.headers }), env, { waitUntil() {} }, {});
    a.writeHead(r.status, Object.fromEntries(r.headers)); a.end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const at = "http://localhost:" + srv.address().port, B = await chromium.launch();
  try {
    const made = await artifactNow(env, bucket, ana.id, { kind: "coder" }, { op: "publish", title: "Shop", html: "<!doctype html><title>Shop</title><link rel=stylesheet href=s.css><p id=o>no</p><script src=x.js></script><script type=module src=m.js></script>", files: { "x.js": { data: b64("document.getElementById('o').textContent = 'ran'; window.ran = 1") }, "m.js": { data: b64("document.body.dataset.m = 'ran'") }, "s.css": { data: b64("#o { color: rgb(1, 2, 3) }") } } }, { chat: "chat-own1" });
    assert.ok(made.ok, JSON.stringify(made));
    const own = await filesAddress(env, ana.id, made.id), file = (n) => at + new URL(own, at).pathname.replace(/index\.html$/, n);
    const p = await B.newPage(), look = () => p.evaluate(() => [document.getElementById("o").textContent, getComputedStyle(document.getElementById("o")).color, document.body.dataset.m || ""]);
    await p.goto(file("index.html")); await p.waitForFunction(() => document.body.dataset.m);
    assert.deepEqual(await look(), ["ran", "rgb(1, 2, 3)", "ran"], "the page itself, opened alone");
    await p.goto(at + "/app"); await p.evaluate((u) => { const f = document.createElement("iframe"); f.src = u; document.body.append(f); }, file("index.html"));
    const inside = await (await p.waitForSelector("iframe")).contentFrame(); await inside.waitForFunction(() => document.body && document.body.dataset.m);
    assert.equal(await inside.evaluate(() => document.getElementById("o").textContent), "ran", "and shown inside the app");
    const tried = await p.evaluate(async ([x, m, s]) => {
      const add = (tag, o) => new Promise((ok) => { const e = Object.assign(document.createElement(tag), o); e.onload = () => ok("loaded"); e.onerror = () => ok("refused"); document.body.append(e); });
      return [await add("script", { src: x }), await add("script", { src: m, type: "module" }), await add("link", { rel: "stylesheet", href: s }), await new Promise((ok) => { const w = new Worker(x); w.onerror = () => ok("refused"); setTimeout(() => ok("started"), 1500); })];
    }, [file("x.js"), file("m.js"), file("s.css")]);
    assert.deepEqual(tried, ["refused", "refused", "refused", "refused"]);
    assert.deepEqual(await look(), ["app", "rgb(0, 0, 0)", ""]); assert.equal(await p.evaluate(() => window.ran), undefined);
  } finally { await B.close(); srv.closeAllConnections(); srv.close(); await J.end(); }
});
