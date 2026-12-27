// CODER'S SKILLS PAGE OVER THE WORKER'S OWN ROUTES, FOR PAGE TESTS (2026-12-27): the page in a real browser, the bucket in memory, no network.
import { connectors, bucketOf, done } from "./connectors-page.mjs";
import { handleCoder } from "../../src/coder-routes.mjs";
export { bucketOf, done };
const OURS = /^\/api\/coder\/(coder-skills|owner-skills|plugins)(\/|$)/;
/** `on(key, url)`: awaited first; an answer [status, body] it gives is the server's. `x.log`: what was asked, x.names(): the rows as they stand. */
export async function skillsPage({ on = null, at = "/plugins/skills", ...o } = {}) {
  const x = await connectors({ at, ...o }); x.on = on; x.log = []; const later = [];
  x.api = (m, path, body, type) => handleCoder(new Request("https://gofarther.test" + path, { method: m, headers: { Authorization: "Bearer ok", ...(type ? { "content-type": type } : {}) }, ...(body && body.length && m !== "GET" ? { body } : {}) }), x.env, { waitUntil: (w) => later.push(w) }, { authUser: async () => ({ id: "u1", email: "ana@test.dev" }), fetchFn: x.w.fetchFn, cloudPaused: true });
  await x.ctx.route((u) => OURS.test(u.pathname), async (route) => {
    const q = route.request(), u = new URL(q.url()), k = q.method() + " " + decodeURIComponent(u.pathname.slice("/api/coder".length)); x.log.push(k);
    const a = x.on && (await x.on(k, u)); if (a === "cut") return route.abort().catch(() => {});
    if (a) return route.fulfill({ status: a[0], contentType: "application/json", body: JSON.stringify(a[1]) }).catch(() => {});
    const r = await x.api(q.method(), u.pathname + u.search, q.postDataBuffer(), q.headers()["content-type"]);
    return route.fulfill({ status: r.status, contentType: r.headers.get("content-type") || "application/json", body: Buffer.from(await r.arrayBuffer()) }).catch(() => {});
  });
  x.names = () => x.p.$$eval("[data-row] .mks-t b", (l) => l.map((b) => b.textContent));
  x.row = (n) => x.p.locator('[data-row]:has(.mks-t b:text-is("' + n + '"))');
  x.make = async (name, when = "When asked.", text = "Do it.") => (await x.api("POST", "/api/coder/coder-skills", JSON.stringify({ name, when, text, files: [] }), "application/json")).json();
  x.again = async () => { await x.p.reload(); await x.p.waitForSelector("[data-row], .mks-none, .mks-hd"); };
  await x.again(); x.log.length = 0;
  return x;
}
