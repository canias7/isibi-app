// EVERYTHING TOGETHER (2026-12-25): the whole Worker (worker.js: the page, sign-in, Coder, Mate, Plans, Teams, Messages) behind a local
// address, with the host's real pool and machine services (cloud-rig.mjs), a stand-in GitHub (github-stand-in.mjs), and pretend sign-in,
// payment and AI (a list of answers). The machines ask the AI through the Worker, so plans count and stop them as in life.
// Nothing leaves this computer.
import http2 from "node:http2";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ghRig } from "./github-stand-in.mjs";
import { talk } from "../messages-fakes.mjs";
import worker from "../../worker.js";
import { SECRET } from "./cloud-rig.mjs";
import { seal } from "../../src/coder-github.mjs";
import { MESSAGES_PATH } from "../../src/messages-routes.mjs";

export const chromium = (() => { for (const from of [import.meta.url, "/opt/node22/lib/node_modules/"]) { try { return createRequire(from)("playwright").chromium; } catch { /* the next one */ } } return null; })();
export const HOME = "https://gofarther.test";
const PUB = new URL("../../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".mp4": "video/mp4", ".jpg": "image/jpeg", ".json": "application/json" };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** An answer with a tool's call: `use("bash", { command })`. */
export const use = (name, args, text = "") => ({ text, calls: [[name, args]] });

/** The AI's address: `A.answer(ask)` → words, or `{ text, calls }`. `ask`: { said, all, tools, uid }. `A.hold(ask)`: waits for `A.open()`. */
function pretendAi() {
  const A = { asked: [], gates: [], hold: null, status: 0, ticks: 2e8, answer: () => "Done.", check: () => '{"decision":"allow","kind":"none","why":""}' };
  A.open = () => { A.hold = null; for (const g of A.gates.splice(0)) g(); };
  A.gate = async (n = 1) => { for (let i = 0; i < 600 && A.gates.length < n; i++) await sleep(20); if (A.gates.length < n) throw new Error("the AI was never asked"); };
  A.fetch = async (url, init) => {
    const b = JSON.parse(typeof init.body === "string" ? init.body : new TextDecoder().decode(await new Response(init.body).arrayBuffer()));
    const words = (c) => (typeof c === "string" ? c : (c || []).map((x) => x.text || "").join("\n")), input = Array.isArray(b.input) ? b.input : [{ role: "user", content: b.input }];
    const ask = { body: b, tools: (b.tools || []).length > 0, said: words((input.filter((x) => x.role === "user").at(-1) || {}).content), all: JSON.stringify(b.input), last: input.at(-1), instructions: String(b.instructions || "") };
    A.asked.push(ask);
    if (A.status) return Response.json({ error: "upstream" }, { status: A.status, headers: { "x-should-retry": "false" } });
    if (/most likely send you next/.test(ask.said)) ask.suggest = true;
    if (!ask.suggest && A.hold && A.hold(ask)) await new Promise((ok) => { A.gates.push(ok); if (init.signal) init.signal.addEventListener("abort", ok); });
    const x = ask.suggest ? "NONE" : !ask.tools ? A.check(ask) : await A.answer(ask), a = typeof x === "string" ? { text: x, calls: [] } : x;
    const output = [...(a.text ? [{ type: "message", content: [{ type: "output_text", text: a.text }] }] : []), ...(a.calls || []).map(([name, args], i) => ({ type: "function_call", call_id: "c" + A.asked.length + "x" + i, name, arguments: JSON.stringify(args) }))];
    const response = { model: b.model, status: "completed", output, usage: { input_tokens: 100, output_tokens: 20, cost_in_usd_ticks: A.ticks } };
    if (!b.stream) return Response.json(response);
    const enc = new TextEncoder(), bits = a.text.match(/[\s\S]{1,24}/g) || [];
    return new Response(new ReadableStream({ async pull(c) { if (bits.length) { c.enqueue(enc.encode("data: " + JSON.stringify({ type: "response.output_text.delta", output_index: 0, delta: bits.shift() }) + "\n\n")); await sleep(5); } else { c.enqueue(enc.encode("data: " + JSON.stringify({ type: "response.completed", response }) + "\n\n")); c.close(); } } }), { headers: { "content-type": "text/event-stream" } });
  };
  return A;
}

/** The world. `plans`, `teams`, `messages`: their switches, off as they are live. */
export async function joined({ plans = false, teams = false, messages = false, cloud = true, more = {}, app = {} } = {}) {
  const real = globalThis.fetch, bare = { fetch: (...a) => real(...a) };
  const R = await ghRig({ real: true, app: { modelVia: true, ...app }, live: () => (u, o) => globalThis.fetch(u, o) });
  const w = talk({ real: true, mail: true, plans, teams: teams ? "on" : "off", messages: messages ? "on" : "off" }), world = globalThis.fetch;
  const J = { w, R, ai: pretendAi(), people: new Map(), asked: [], trouble: null, rooms: [], again: new Map() };
  const url = R.url;
  Object.assign(w.env, { GITHUB_APP_CLIENT_ID: "x", GITHUB_APP_CLIENT_SECRET: "x", CODER_GITHUB_WEBHOOK_SECRET: R.env.CODER_GITHUB_WEBHOOK_SECRET, APP_ORIGIN: HOME, CODER_PUBLIC_URL: HOME,
    GLOOPY_HOST_URL: url, GLOOPY_HOST_SECRET: SECRET, GLOOPY_ON: cloud ? "on" : "off", GLOOPY_USERS: "everyone", CODER_CLOUD_ON: cloud ? "on" : "off", CODER_CLOUD_USERS: "everyone",
    ASSETS: { fetch: async (q) => { const f = path.join(PUB, decodeURIComponent(new URL(q.url || q).pathname)), g = existsSync(f) && !statSync(f).isDirectory() ? f : path.join(PUB, "index.html"); return g.startsWith(PUB) ? new Response(readFileSync(g), { headers: { "content-type": TYPES[path.extname(g)] || "application/octet-stream", etag: '"' + statSync(g).mtimeMs + '"' } }) : new Response("", { status: 404 }); } }, ...more });
  R.env = w.env; R.deps.fetchFn = (u, o) => globalThis.fetch(u, o); delete R.deps.authUser;
  // SIGN-IN: the code is always 123456; an address is always the same person.
  const person = (email) => { if (!J.people.has(email)) { const p = w.as(email.split("@")[0].replace(/[^a-z]/gi, "").slice(0, 6).toLowerCase() + (J.again.get(email) || ""), email); J.people.set(email, p); } return J.people.get(email); };
  const session = (p) => ({ access_token: p.token, refresh_token: "r-" + p.email, expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: p.id, email: p.email } });
  const gh = R.g.api, hub = async (p, init = {}) => {
    const j = (d) => Response.json(d);
    if (p.startsWith("/user/installations?")) return j({ total_count: 1, installations: [{ id: 1 }] });
    if (/^\/user\/installations\/1\/repositories/.test(p)) return j({ total_count: 1, repositories: [{ full_name: "ana/shop", private: true, pushed_at: new Date().toISOString(), default_branch: "main" }] });
    if (/\/branches(\?|$)/.test(p)) return j([{ name: "main" }, { name: "feature" }]);
    if (p === "/user") return j({ login: "ana", id: 1 });
    const cmp = /\/compare\/(.+)\.\.\.([^?]+)/.exec(p);
    if (cmp) { const [a, b] = [cmp[1], cmp[2]].map(decodeURIComponent), git = (...x) => execFileSync("git", ["-C", R.g.bare, ...x], { encoding: "utf8" }); return j({ files: git("diff", "--numstat", a + "..." + b).split("\n").filter(Boolean).map((l) => { const [add, del, f] = l.split("\t"); return { filename: f, status: "modified", additions: +add, deletions: +del, patch: git("diff", a + "..." + b, "--", f).replace(/^[\s\S]*?\n(?=@@)/, "") }; }) }); }
    return gh(p, init);
  };
  globalThis.fetch = async (to, init = {}) => {
    const r = to instanceof Request ? to : null, u = new URL(String(r ? r.url : to)), body = async () => JSON.parse(String(init.body || (r && (await r.text())) || "{}") || "{}");
    if (u.hostname === "127.0.0.1") return bare.fetch(to, init);
    // (Node's Request follows its signal only while the Request itself is still held: held here for as long as the caller's signal is.)
    const rq = u.origin === HOME ? r || new Request(u, { ...init, body: init.body && typeof init.body !== "string" ? await new Response(init.body).arrayBuffer() : init.body }) : null;
    if (rq && init.signal) init.signal.addEventListener("abort", () => void rq.signal, { once: true });
    if (rq) return worker.fetch(rq, w.env, { waitUntil: (p) => { Promise.resolve(p).catch(() => {}); }, passThroughOnException() {} }); // (An answer that streams is handed on before its counting ends.)
    if (u.hostname === "api.x.ai") return J.ai.fetch(u, r ? { ...init, body: await r.text() } : init);
    if (u.hostname === "api.github.com") return hub(u.pathname + u.search, init);
    if (u.pathname === "/auth/v1/otp") { person((await body()).email); return Response.json({}); }
    if (u.pathname === "/auth/v1/verify") { const b = await body(); return b.token === "123456" ? Response.json(session(person(b.email))) : Response.json({ error_code: "otp_expired", msg: "Token has expired or is invalid" }, { status: 403 }); }
    if (u.pathname === "/auth/v1/token") { const b = await body(), p = J.people.get(String(b.refresh_token || "").slice(2)); return p ? Response.json(session(p)) : Response.json({ msg: "no" }, { status: 400 }); }
    // (A sign-in deleted for good: the same address is somebody new from then on.)
    if (u.pathname.startsWith("/auth/v1/admin/users/")) { for (const [e, p] of J.people) if (u.pathname.endsWith(p.id)) { J.people.delete(e); J.again.set(e, (J.again.get(e) || 1) + 1); } return Response.json({}); }
    if (u.pathname === "/auth/v1/logout") return new Response(null, { status: 204 });
    if (u.pathname === "/auth/v1/settings") return Response.json({ external: { google: true, github: true, apple: true, email: true } });
    return world(to, init);
  };
  J.person = person;
  /** GitHub connected for somebody (`place`: their place in a team). */
  J.github = async (p, place = p.id) => { await w.bucket.put("coder/" + place + "/github.json", JSON.stringify({ login: "ana", at: 1, box: await seal(w.env, { access: "ana-token" }) })); await w.bucket.put("coder/" + place + "/profile.json", JSON.stringify({ email: p.email })); await w.bucket.put("coder/logins/ana.json", JSON.stringify({ uid: place })); };
  /** The host's minute, until nothing works any more. */
  J.settle = async (n = 200) => { for (let i = 0; i < n; i++) { await sleep(40); await R.tick(); const k = w.bucket.keys("coder/"); if (!k.some((x) => /\/meta\.json$/.test(x) && (w.bucket.json(x) || {}).status === "running") && !k.some((x) => /^coder\/(gloopy|cloud)-waiting\//.test(x))) return true; } return false; };
  let beat = null; J.beat = () => { let on = false; beat = setInterval(async () => { if (on) return; on = true; await R.tick().catch(() => {}); for (const t of J.rooms) await w.pass(t).catch(() => {}); on = false; }, 1000); }; // (Every second here, every minute in life; and the timers of the teams in `rooms`.)

  // THE ADDRESS: HTTP/2 as in life, so many open lines at once don't wait for each other.
  const dir = mkdtempSync(path.join(tmpdir(), "joined-"));
  execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-keyout", dir + "/k", "-out", dir + "/c", "-days", "2", "-subj", "/CN=gofarther.test"], { stdio: "ignore" });
  const srv = http2.createSecureServer({ key: readFileSync(dir + "/k"), cert: readFileSync(dir + "/c"), allowHTTP1: true });
  const lines = new Set(); srv.on("session", (s) => { lines.add(s); s.on("close", () => lines.delete(s)); s.on("error", () => {}); });
  srv.on("request", async (q, s) => {
    const at = q.url || q.headers[":path"], m = q.method; s.on("error", () => {});
    try {
      const bits = []; for await (const c of q) bits.push(c);
      const h = {}; for (const [k, v] of Object.entries(q.headers)) if (!k.startsWith(":")) h[k] = Array.isArray(v) ? v.join(", ") : v;
      delete h["accept-encoding"]; h["cf-connecting-ip"] = "";
      if (at.startsWith("/api/")) J.asked.push({ m, at, t: Date.now(), body: Buffer.concat(bits).toString().slice(0, 4000), who: h["x-coder-proof"] ? h.authorization : "" });
      const own = J.trouble && (await J.trouble(m, at));
      if (own === "cut") { s.stream ? s.stream.close(http2.constants.NGHTTP2_INTERNAL_ERROR) : s.destroy(); return; }
      const stop = new AbortController(); s.on("close", () => stop.abort());
      const r = own || (await worker.fetch(new Request(HOME + at, { method: m, headers: h, signal: stop.signal, ...(m === "GET" || m === "HEAD" ? {} : { body: Buffer.concat(bits) }) }), w.env, { waitUntil: (p) => { Promise.resolve(p).catch(() => {}); }, passThroughOnException() {} }));
      if (s.destroyed) { if (r.body) r.body.cancel().catch(() => {}); return; }
      const out = Object.fromEntries([...r.headers].filter(([k]) => !/^(connection|transfer-encoding|content-encoding|strict-transport-security)$/.test(k)));
      s.writeHead(r.status, out);
      if (!r.body || m === "HEAD") return void s.end();
      const rd = r.body.getReader(); s.on("close", () => rd.cancel().catch(() => {}));
      for (;;) { const { value, done } = await rd.read(); if (done || s.destroyed) break; s.write(value); }
      s.end();
    } catch (e) { if (!/aborted|closed|destroyed|Premature/i.test(String(e))) console.log("joined: " + m + " " + at + ": " + String((e && e.stack) || e).slice(0, 400)); try { s.writeHead(500); } catch { /* sent */ } s.end(); }
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  J.port = srv.address().port;

  /**
   * A BROWSER'S WINDOW. `size`: [width, height]; `phone`; `dark`; `as`: an email, already signed in (else the first page is shown);
   * `at`: the address; `team`: { id, place } it opens in; `ctx`: another window of the same browser.
   */
  J.open = async (b, { size = [1440, 900], phone = false, app = false, dark = false, as = "", at = "/", team = null, ctx: old = null, scale = 1, before = null } = {}) => {
    const ctx = old || await b.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: scale, ignoreHTTPSErrors: true, serviceWorkers: "block", locale: "en-US", timezoneId: "UTC", ...(phone ? { isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" + (app ? " GoFartherApp/1.1" : "") } : {}), permissions: ["clipboard-read", "clipboard-write"] });
    if (!old) {
      await ctx.route(/^https?:\/\/(?!gofarther\.test)/, (r) => (/(checkout|billing)\.stripe\.com/.test(r.request().url()) ? r.fulfill({ contentType: "text/html", body: "PAY HERE" }) : r.abort()));
      if (dark) await ctx.addInitScript(() => { if (!localStorage.getItem("t_dark")) { localStorage.setItem("t_dark", "1"); localStorage.setItem("gf_theme", "dark"); } });
      if (as) { const p = person(as), { proofFor } = await import("../../src/coder-auth.mjs"); await ctx.addInitScript(([k]) => { if (localStorage.getItem("t_in")) return; localStorage.setItem("t_in", "1"); localStorage.setItem("gf_session_v1", k); }, [JSON.stringify({ ...session(p), proof: await proofFor(w.env, "sid-" + p.name), expires_at: Date.now() + 36e5 })]); }
      if (as && team) await ctx.addInitScript(([v]) => { if (sessionStorage.getItem("t_team")) return; sessionStorage.setItem("t_team", "1"); sessionStorage.setItem("gf_in_team", v); localStorage.setItem("gf_in_team", v); }, [JSON.stringify({ person: person(as).id, id: team.id, uid: team.place })]);
      await wire(ctx);
      if (before) await before(ctx);
    }
    const p = await ctx.newPage(), x = { ctx, p, errors: [], console: [], from: J.asked.length };
    p.setDefaultTimeout(20000);
    p.on("pageerror", (e) => x.errors.push(String((e && e.stack) || e)));
    p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_/.test(m.text())) x.console.push(m.text()); });
    await p.goto(HOME + at, { waitUntil: "domcontentloaded" });
    x.text = async (sel = "body") => (await p.innerText(sel)).replace(/\s+/g, " ");
    x.see = (t, ms = 20000) => p.waitForFunction((s) => !!document.body && document.body.innerText.replace(/\s+/g, " ").includes(s), t, { timeout: ms }).catch(async () => { throw new Error("never saw: " + t + "\n" + (await x.text()).slice(-1500) + "\n" + x.errors.join("\n")); });
    /** What is wider than the window (what scrolls sideways on its own, or is hidden, left out). */
    x.wide = () => p.evaluate(() => { const W = document.documentElement.clientWidth, l = []; for (const e of document.querySelectorAll("body *")) { const r = e.getBoundingClientRect(); if (!r.width || !r.height || (r.left >= -1 && r.right <= W + 1) || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue; let q = e.parentElement, in_ = false; for (; q && q !== document.body; q = q.parentElement) { const o = getComputedStyle(q); if (/auto|scroll|hidden|clip/.test(o.overflowX)) { in_ = true; break; } } if (!in_) l.push((e.id || String(e.className)).slice(0, 40) + ":" + Math.round(r.left) + "-" + Math.round(r.right)); } return l; });
    /** Signed in by hand, as a person. */
    x.signIn = async (email) => { await p.fill("#gfMail", email); await p.click("#gfGo"); await p.waitForSelector("#gfCode", { state: "visible" }); await p.fill("#gfCode", "123456"); if (await p.locator("#gfGo").isVisible().catch(() => false)) await p.click("#gfGo").catch(() => {}); await p.waitForSelector("#gfShell:not([hidden])"); };
    return x;
  };
  // (A WebSocket has no way through a page's stand-in address: the page's class is handed to the room itself, as in messages-page.test.mjs.)
  const wire = async (ctx) => {
    const socks = new Map(); let n = 0;
    await ctx.exposeBinding("__line", async ({ page }, what, id, v) => {
      if (what === "open") {
        const [, team, ticket] = v; if (J.noLines) return null;
        const r = await w.fetch(new Request("https://coder.test" + MESSAGES_PATH + "/" + team + "/live", { headers: { upgrade: "websocket", "sec-websocket-protocol": "gf-messages, " + ticket } }));
        if (r.status !== 101) return null;
        const ws = r.webSocket, k = ++n, room = w.room({ id: team }); socks.set(k, { ws, room });
        ws.onmessage = (d) => { page.evaluate(([i, y]) => window.__lines[i] && window.__lines[i].in(y), [k, d]).catch(() => {}); };
        const gone = ws.gone; ws.gone = (y) => { gone(y); page.evaluate(([i, c]) => window.__lines[i] && window.__lines[i].end(c), [k, ws.code || 1006]).catch(() => {}); };
        ws.drop = () => { ws.open = false; room.it.webSocketClose(ws, 1006); ws.gone(ws); }; return k;
      }
      const l = socks.get(id); if (!l || !l.ws.open) return null;
      if (what === "send") { if (v === "ping") return void page.evaluate((i) => window.__lines[i].in("pong"), id).catch(() => {}); await l.room.it.webSocketMessage(l.ws, v); } else l.ws.drop();
      return null;
    });
    await ctx.addInitScript(() => {
      window.__lines = {}; const Real = window.WebSocket;
      window.WebSocket = class { constructor(u, pr) { if (!/\/messages\/[^/]+\/live/.test(u)) return new Real(u, pr); this.readyState = 0; window.__line("open", 0, [u, /messages\/([^/]+)\/live/.exec(u)[1], pr[1]]).then((k) => { if (!k) { this.readyState = 3; this.onclose && this.onclose({ code: 1006 }); return; } this.k = k; window.__lines[k] = { in: (d) => this.onmessage && this.onmessage({ data: d }), end: (c) => { this.readyState = 3; this.onclose && this.onclose({ code: c }); } }; this.readyState = 1; this.onopen && this.onopen(); }); } send(d) { window.__line("send", this.k, d); } close() { this.readyState = 3; if (this.k) window.__line("close", this.k); } };
    });
  };
  J.browser = () => chromium.launch({ proxy: { server: "http://127.0.0.1:1", bypass: "gofarther.test" }, args: ["--no-sandbox", "--host-resolver-rules=MAP gofarther.test 127.0.0.1:" + J.port] });
  J.end = async () => { clearInterval(beat); J.ai.open(); for (const s of lines) s.destroy(); srv.close(); R.stop(); w.end(); globalThis.fetch = real; };
  return J;
}
