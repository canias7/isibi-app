// THE REAL PAGE OVER THE REAL CLOUD (2026-12-24): Coder's page in a browser, its server's real routes, the host's real pool and machines
// (cloud-rig.mjs) and GitHub's stand-in (github-stand-in.mjs). Only the model and GitHub are stand-ins; no AI, no network.
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { ghRig } from "./github-stand-in.mjs";
import { isAppPath } from "../../src/coder-page.mjs";
import { handleCoder } from "../../src/coder-routes.mjs";

export const chromium = (() => { for (const from of [import.meta.url, "/home/user/isibi-app/coder/desktop/package.json"]) { try { return createRequire(from)("playwright").chromium; } catch { /* the next one */ } } return null; })();
const PUB = new URL("../../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'me@x.y', userId: () => 'u1', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => {} };";

/** A route's body. (A browser test can only hand over a whole answer: a live stream is cut once it has said something, and the page asks again.) */
async function bodyOf(res) {
  if (!res.body || !/event-stream/.test(res.headers.get("content-type") || "")) return Buffer.from(await res.arrayBuffer());
  const rd = res.body.getReader(), out = [], from = Date.now(); let got = false;
  while (Date.now() - from < 4000) {
    const x = await Promise.race([rd.read().catch(() => null), new Promise((r) => setTimeout(() => r(null), got ? 250 : 4000))]);
    if (!x || x.done) break;
    out.push(Buffer.from(x.value)); got = got || /data: /.test(out.at(-1).toString());
  }
  rd.cancel().catch(() => {});
  return Buffer.concat(out);
}

/** A cloud with GitHub connected and one repository, ana/shop. (More: the rig's own, as `app`, the machine's settings.) */
export async function world({ connected = true, ...opts } = {}) {
  const R = await ghRig(opts), api = R.g.api, f0 = R.deps.fetchFn;
  const j = (d) => new Response(JSON.stringify(d), { status: 200, headers: { "content-type": "application/json" } });
  const hub = async (p, init) => {
    if (p.startsWith("/user/installations?")) return j({ total_count: 1, installations: [{ id: 1 }] });
    if (/^\/user\/installations\/1\/repositories/.test(p)) return j({ total_count: 1, repositories: [{ full_name: "ana/shop", private: true, pushed_at: new Date().toISOString(), default_branch: "main" }] });
    if (/\/branches(\?|$)/.test(p)) return j([{ name: "main" }]);
    return api(p, init || {});
  };
  R.deps.fetchFn = async (u, o) => (String(u).startsWith("https://api.github.com") ? hub(String(u).slice(22), o) : f0(u, o));
  if (!connected) R.bucket.m.delete("coder/u1/github.json");
  return R;
}

/** The page, on the website or the phone. `o.over(method, path, body)` may answer a call itself: { status, body }. `session`: the real
 *  auth.js, signed in with this kept session, in place of the stand-in. `init`: a script run before the page's own. */
export async function openPage(b, R, { phone = false, dark = false, at = "/", session = null, init = null, over = null, scale = 1 } = {}) {
  const ctx = await b.newContext({ deviceScaleFactor: scale, viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 820 }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", colorScheme: dark ? "dark" : "light", permissions: ["clipboard-read", "clipboard-write"], ...(phone ? { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 GoFartherMobile/1.0" } : {}) });
  if (dark) await ctx.addInitScript(() => localStorage.setItem("gf_theme", "dark"));
  if (session) await ctx.addInitScript((s) => localStorage.setItem("gf_session_v1", s), JSON.stringify(session));
  if (init) await ctx.addInitScript(init);
  const o = { ctx, errors: [], asked: [], over };
  await ctx.route("**/*", async (route) => {
    const q = route.request(), u = new URL(q.url());
    if (u.host !== "gofarther.test") return /^(data|blob):/.test(q.url()) ? route.continue() : route.abort();
    if (u.pathname === "/auth.js" && !session) return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const p = u.pathname.replace(/^\/api\/coder\//, "") + u.search, body = q.postDataBuffer(), text = body ? body.toString() : "";
      o.asked.push([q.method(), p, text]);
      const x = o.over && (await o.over(q.method(), p, text));
      if (x) return route.fulfill({ status: x.status || 200, contentType: "application/json", body: JSON.stringify(x.body) }).catch(() => {});
      const h = new Headers(q.headers()); h.delete("content-length"); h.set("x-user", "u1");
      const res = await handleCoder(new Request("https://gofarther.dev" + u.pathname + u.search, { method: q.method(), headers: h, ...(body && q.method() !== "GET" ? { body } : {}) }), R.env, { waitUntil: () => {} }, R.deps);
      return route.fulfill({ status: res.status, headers: Object.fromEntries([...res.headers].filter(([k]) => k !== "content-encoding")), body: await bodyOf(res) }).catch(() => {});
    }
    const f = path.join(PUB, isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!existsSync(f) || statSync(f).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(f)] || "application/octet-stream", body: readFileSync(f) }).catch(() => {});
  });
  const p = (o.p = await ctx.newPage()); p.setDefaultTimeout(30000); // (15 s was not enough on a machine running many tests at once, 2026-12-25)
  p.on("pageerror", (e) => o.errors.push(String(e)));
  await p.goto("https://gofarther.test" + at, { waitUntil: "domcontentloaded" });
  o.see = (t, ms = 30000) => p.waitForFunction((x) => document.body.innerText.includes(x), t, { timeout: ms });
  o.send = async (t) => { const l = p.locator("#cdNlIn:visible, #cdIn:visible").first(); await l.fill(t); if (t.startsWith("/")) await p.keyboard.press("Escape"); await l.press("Enter"); };
  o.idle = () => p.waitForFunction(() => !document.querySelector(".cd-stop"), null, { timeout: 30000 });
  o.count = (sel, t) => p.evaluate(([s, x]) => [...document.querySelectorAll(s)].filter((e) => e.getBoundingClientRect().height && e.innerText.includes(x)).length, [sel, t]);
  return o;
}
