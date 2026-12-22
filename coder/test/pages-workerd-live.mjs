// PAGE AND ASSET SIZES THROUGH THE REAL WORKER IN CLOUDFLARE'S OWN RUNTIME (the gap pass, 2026-12-22): coder/worker.js as it is
// deployed, run here by workerd (Cloudflare's open runtime) on its own R2, asked over HTTP as the desktop app's runner asks it
// (coder-servercall.mjs packBody). A 31.5 MiB page, a page over 32 MiB, a 31 MiB asset and one over 32 MiB, each stored and read back
// whole; and how much memory the Worker held at most, beside the 128 MB a deployed one may use (workerd here does not enforce it).
// Not run by npm test: it needs miniflare and esbuild, which Coder doesn't depend on. MF_DIR: a folder where
// `npm install miniflare@4 esbuild` was run.
//   MF_DIR=/tmp/mf node test/pages-workerd-live.mjs
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { packBody, frameBody } from "../container/coder-servercall.mjs";
const need = createRequire(join(String(process.env.MF_DIR || "/tmp/mf"), "x.js")), { Miniflare, Response: MFResponse } = need("miniflare");
const root = fileURLToPath(new URL("../", import.meta.url));
// (Bundled as wrangler does before a deploy.)
const script = need("esbuild").buildSync({ entryPoints: [join(root, "worker.js")], bundle: true, format: "esm", write: false, conditions: ["workerd", "worker"], external: ["node:*", "cloudflare:*"], logLevel: "error" }).outputFiles[0].text;
const UID = "11111111-1111-4111-8111-111111111111", CHAT = "local-size1", MB = 1048576;
const b64 = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
const TOKEN = b64({ alg: "none" }) + "." + b64({ sub: UID, session_id: "s1" }) + ".x", USER = { id: UID, email: "ana@example.com" };
const mf = new Miniflare({
  modules: true, script,
  compatibilityDate: "2026-07-01", r2Buckets: ["CODER_BUCKET"], inspectorPort: 0,
  bindings: { CODER_ON: "on", CODER_USERS: USER.email, CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), SUPABASE_URL: "https://auth.test.invalid", SUPABASE_ANON_KEY: "a", APP_ORIGIN: "https://gofarther.dev" },
  // (The sign-in service, made up; nothing else is reachable.)
  outboundService: async (req) => { const p = new URL(req.url); if (p.hostname !== "auth.test.invalid") return new MFResponse("no", { status: 403 }); return MFResponse.json(p.pathname.endsWith("/user") ? USER : p.pathname.endsWith("/otp") ? {} : { access_token: TOKEN, refresh_token: "r", expires_in: 86400, user: USER }); },
});
let good = 0, all = 0; const check = (what, ok, detail = "") => { all++; if (ok) good++; console.log((ok ? "  PASS  " : "  FAIL  ") + what + (detail ? "  — " + String(detail).slice(0, 260) : "")); };
try {
  const base = (await mf.ready).origin, insp = await mf.getInspectorURL();
  const post = (path, body, headers = {}) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body });
  const j1 = await (await post("/api/auth/signin", JSON.stringify({ email: USER.email }))).json();
  const j2 = await (await post("/api/auth/verify", JSON.stringify({ email: USER.email, code: "123456", type: "email", ticket: j1.ticket }))).json();
  const auth = { authorization: "Bearer " + TOKEN, "x-coder-proof": j2.proof };
  const cred = (await (await post("/api/coder/desktop/register", JSON.stringify({ install: "0123456789abcdef0123456789abcdef", computer: "test" }), { ...auth, "x-coder-desktop-app": "1" })).json()).credential;
  if (!cred) throw new Error("the desktop app could not be registered");
  const bucket = await mf.getR2Bucket("CODER_BUCKET");
  await bucket.put("coder/" + UID + "/" + CHAT + "/meta.json", JSON.stringify({ id: CHAT, where: "local", folder: "/w", title: "Size" }));
  // The Worker's memory, asked of its own inspector while a call runs.
  let ws = null, n = 0; const waiting = new Map();
  const list = await (await fetch("http://" + new URL(insp).host + "/json/list")).json().catch(() => []);
  const at = (list.find((x) => /core:user/.test(x.id || x.title || "")) || list.at(-1) || {}).webSocketDebuggerUrl || String(insp);
  await new Promise((ok) => { ws = new WebSocket(at); ws.onopen = ok; ws.onerror = () => { ws = null; ok(); }; });
  if (ws) ws.onmessage = (m) => { const j = JSON.parse(m.data); if (waiting.has(j.id)) { waiting.get(j.id)(j.result); waiting.delete(j.id); } };
  const heap = () => (!ws ? Promise.resolve(null) : new Promise((ok) => { const id = ++n; waiting.set(id, ok); ws.send(JSON.stringify({ id, method: "Runtime.getHeapUsage" })); setTimeout(() => { waiting.delete(id); ok(null); }, 1500); }));
  /** The most the Worker held from now until the answer's `stop()`. */
  const watching = () => { let most = 0, on = true; const w = (async () => { while (on) { const h = await heap(); if (h) most = Math.max(most, (h.usedSize || 0) + (h.backingStorageSize || 0) + (h.embedderHeapUsedSize || 0)); await new Promise((ok) => setTimeout(ok, 5)); } })(); return async () => { on = false; await w; return most; }; };
  async function call(body, old = false) {
    const sent = (old ? null : await frameBody(body)) || (await packBody(JSON.stringify(body)));
    if (ws) { ws.send(JSON.stringify({ id: ++n, method: "HeapProfiler.collectGarbage" })); await new Promise((ok) => setTimeout(ok, 400)); }
    const stop = watching();
    const t0 = Date.now(), r = await fetch(base + "/api/coder/environment", { method: "POST", headers: { ...auth, "x-coder-desktop": cred, "x-coder-local-chat": CHAT, "content-type": "application/json", ...sent.headers }, body: sent.body });
    const text = await r.text(), most = await stop();
    let j = null; try { j = JSON.parse(text); } catch { j = { raw: text.slice(0, 200) }; }
    console.log("  (" + body.op + ": HTTP " + r.status + ", " + (Date.now() - t0) + " ms, at most " + (most / MB).toFixed(0) + " MB held)");
    return { j, status: r.status, most };
  }
  const page = (mb) => "<!doctype html><title>Big</title><body>" + "<p>0123456789 abcdefghijklmnopqrstuvwxyz</p>\n".repeat(Math.ceil((mb * MB) / 45)).slice(0, Math.floor(mb * MB) - 60) + "</body>";
  const PUB = (html) => ({ action: "artifact", op: "publish", title: "Big", description: "d", icon: "chart", html });
  const small = await call(PUB("<!doctype html><title>Small</title><body>hi</body>"));
  if (process.env.SHOW === "1") console.log(JSON.stringify(small.j).slice(0, 600));
  const big = page(31.5).replace("<p>0123456789 ", "<p>\u{1F600} ä "), r1 = await call(PUB(big)), id = (/(p[a-z0-9]{10})/.exec(JSON.stringify(r1.j)) || [])[1];
  check("a 31.5 MiB page is published", r1.status === 200 && !r1.j.error && id, JSON.stringify(r1.j).slice(0, 200));
  let whole = false; for (const o of (await bucket.list({ prefix: "coder/" + UID + "/artifacts/" })).objects) if (o.size >= 31 * MB) whole = (await (await bucket.get(o.key)).text()).includes(big.slice(1000, 5000)) || whole;
  check("and is stored whole", whole);
  const r2 = await call(PUB(page(32.5)));
  check("a 32.5 MiB page is refused, naming 32 MiB", /32 MiB/.test(String(r2.j.error || r2.j.raw)), r2.j.error || r2.j.raw);
  const bytes = Buffer.alloc(31 * MB); for (let i = 0; i < bytes.length; i += 4) bytes.writeUInt32LE(Math.imul(i + 1, 2654435761) >>> 0, i);
  bytes.write("%PDF-1.7\n", 0, "latin1");
  const r3 = await call({ action: "artifact", op: "asset_upload", id, name: "big.pdf", data: bytes.toString("base64") });
  check("a 31 MiB asset is uploaded", r3.status === 200 && !r3.j.error, JSON.stringify(r3.j).slice(0, 200));
  let same = false; for (const o of (await bucket.list({ prefix: "coder/" + UID + "/artifacts/" })).objects) if (o.size === bytes.length) same = Buffer.compare(Buffer.from(await (await bucket.get(o.key)).arrayBuffer()), bytes) === 0;
  check("byte for byte", same);
  const over = Buffer.concat([bytes, Buffer.alloc(2 * MB)]), r4 = await call({ action: "artifact", op: "asset_upload", id, name: "over.pdf", data: over.toString("base64") });
  check("a 33 MiB asset is refused", !!(r4.j.error || r4.status >= 400), JSON.stringify(r4.j).slice(0, 200));
  // (The page as a viewer opens it, and an app from before the frame: as JSON, still taken.)
  const link = (/\/page\/(\w+)/.exec(r1.j.text || "") || [])[1], t = await call(PUB(page(5)), true);
  check("a 5 MiB page from an older app, sent as JSON, is still taken", t.status === 200 && t.j.ok === true);
  if (ws) { ws.send(JSON.stringify({ id: ++n, method: "HeapProfiler.collectGarbage" })); await new Promise((ok) => setTimeout(ok, 400)); }
  const stopView = watching(), open = await (await post("/api/coder/pages", JSON.stringify({ open: id }), auth)).json(), shown = await fetch(new URL(open.url, base), { headers: { host: "gofarther.dev" } }), got = await shown.text(), viewMost = await stopView();
  check("the 31.5 MiB page opens whole, its first and last words there", shown.status === 200 && got.includes("\u{1F600} ä") && got.length >= big.length, shown.status + " " + got.length + " " + link);
  for (const [what, r] of [["the 31.5 MiB page", r1], ["the 31 MiB asset", r3], ["opening the 31.5 MiB page", { most: viewMost }]]) check("the Worker held under 128 MB for " + what, r.most > 0 && r.most < 128e6, (r.most / 1e6).toFixed(0) + " MB at most, as sampled");
} catch (e) { check("the run went to its end", false, (e && e.stack) || e); }
await mf.dispose();
console.log("checks: " + good + " of " + all + " passed");
process.exit(good === all ? 0 : 1);
