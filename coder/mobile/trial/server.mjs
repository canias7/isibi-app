// THE SITE FOR A TRIAL RUN OF THE PHONE APP (2026-12-28): this branch's own page (coder/public) on this machine, with a made-up account and
// scripted answers. Lists, chats, skills and Mates are the page tests' stand-ins (coder/test/fixtures); the rest is the Worker's own code over a
// storage in memory. No secret, no AI call, nothing kept, and it listens on this machine only. How it is used: coder/mobile/README.md.
//   node trial/server.mjs [port]     to open the page by hand: http://localhost:8137
import { FILES, VAULT } from "../../test/fixtures/mate-more-open.mjs";
import http from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { handleCoder } from "../../src/coder-routes.mjs";
import { isAppPath, withPageHeaders } from "../../src/coder-page.mjs";
import { listKey, matesKey } from "../../src/coder-mcp.mjs";
import { gloopys, MAIN } from "../../test/fixtures/gloopys-site.mjs";
import { mateSkills } from "../../test/fixtures/mate-skills-fake.mjs";
import { phoneServer } from "../../test/fixtures/phone-tools.mjs";
import { CHATS, SCREEN_JPEG } from "../../test/fixtures/phone-list.mjs";
import { bucketOf, net, rec } from "../../test/fixtures/connectors-page.mjs";

export const PORT = 8137, CODE = "123456", WHO = "sam@example.com";
const PUB = fileURLToPath(new URL("../../public/", import.meta.url)), HERE = fileURLToPath(new URL("./", import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".json": "application/json", ".txt": "text/plain", ".mp4": "video/mp4", ".webm": "video/webm" };
// (The page's sign-in, without a sign-in service: any address, the code above, kept in the app until Sign out.)
const AUTH = `window.Auth = (() => { const K = "trial_in", on = () => localStorage.getItem(K) === "1"; return { ready: Promise.resolve(), isSignedIn: on, accessToken: async () => "t", proof: () => "p", team: () => "", canTeam: false, email: () => on() ? ${JSON.stringify(WHO)} : "", name: () => on() ? "Sam Rivera" : "", userId: () => "u1", provider: () => "email", end: () => {}, justEnded: () => false, mfaPending: () => false, refresh: async () => "t",
  signOut: async () => { localStorage.removeItem(K); return true; }, cleanEmail: (e) => { const v = String(e || "").trim().toLowerCase(); return /^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(v) ? v : ""; }, sendCode: async () => ({ type: "email" }),
  verifyCode: async (e, c) => { if (c !== ${JSON.stringify(CODE)}) throw new Error("That code is not right."); localStorage.setItem(K, "1"); }, oauthStart: async () => "", oauthClaim: async () => ({}), twoFactor: { status: async () => ({ on: false }) } }; })();`;
const PIC = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 290 160" width="290" height="160"><rect width="290" height="160" fill="#e6ddd0"/><path d="M112 30h66l9 14v84a8 8 0 0 1-8 8h-68a8 8 0 0 1-8-8V44z" fill="#6b4329"/><rect x="103" y="66" width="84" height="44" fill="#f7f1e6"/></svg>';
const later = (ms, f) => { const t = setTimeout(f, ms); if (t.unref) t.unref(); };

/** Everything the account has, as it is at the start of a round. `quick`: answers come at once (tests). */
export function account({ quick = false } = {}) {
  const now = Date.now(), M = 60e3, g = gloopys({ now, schedules: [
    { id: "s1", name: "Morning news", task: "Read the news and send me the five things that matter.", when: "every day at 7:30 AM", next: now + 9 * 36e5, every: "day", time: "07:30", tz: "UTC", chat: "gloopy-chat-inbox0000001" },
    { id: "s2", name: "Check flight prices to Austin", task: "Look at flights to Austin for Thursday and tell me if one is under $200.", when: "every Monday at 9:00 AM", next: now + 3 * 864e5, every: "week", day: 1, time: "09:00", tz: "UTC", chat: "gloopy-chat-travel000001", paused: true }], pic: SCREEN_JPEG });
  const skills = mateSkills({ now }), phone = phoneServer(), bucket = bucketOf(), waits = [], order = { type: "approval", id: "ap1", at: now, step: "Click the button “Place order”", site: "coffee.example", url: "https://coffee.example/checkout", why: "", order: { total: "$31.00", reason: "Two bags of the house blend", items: [{ name: "House blend, 12 oz", quantity: 2, price: "$31.00", link: "https://coffee.example/products/house-blend", pic: "/api/coder/gloopy-pic/sig1/x1" }], shipTo: "12 Main St, Austin", payWith: "Visa ending 4242", delivery: "Thursday, free", cancel: "Not shown" } };
  const code = CHATS(now).map((c) => ({ ...c, status: "idle", mode: "default", kind: "", where: "" })), said = Object.fromEntries(code.map((c) => [c.id, [
    { type: "user", text: c.title + ", please.", at: c.at - 9e4 },
    { type: "bash", id: c.id + "s1", tool: "bash", command: "npm test", description: "Run the tests", at: c.at - 8e4 }, { type: "result", id: c.id + "s1", code: 0, output: "24 passing", at: c.at - 7e4 },
    { type: "text", text: "The page moved because no room was kept for the message. It has its own line now:\n\n```css\n.error { min-height: 20px; visibility: hidden; color: var(--danger-text-color); }\n```\n\n| File | Before | After |\n|---|---|---|\n| `src/components/login/LoginForm.css` | 12 | 14 |\n| `src/login.js` | 3 | 4 |\n\n- The form stays still\n- **All 24 tests pass**", at: c.at - 6e4 }, { type: "done", text: "Fixed. The form no longer moves when the error shows.", at: c.at }]]));
  const wait = (ms, f) => { waits.push(1); later(quick ? 1 : ms, () => { waits.pop(); f(); }); };
  const mate = (id) => g.chats.find((c) => c.id === id), put = (id, ...e) => { const l = g.events[id] = g.events[id] || []; e.forEach((x) => l.push({ at: Date.now(), ...x })); };
  put(MAIN, { type: "user", text: "How is my order?", at: now - 40 * M }, { type: "text", text: "It left the shop this morning and arrives **Friday**, before 6 PM.", at: now - 39 * M });
  Object.assign(mate(MAIN), { turn: 2, last: "It arrives Friday, before 6 PM", at: now - 39 * M });
  /** What a Mate says to a message: an order to approve when asked to buy, else some words. */
  function mateHears(id, b) {
    const c = mate(id), text = String(b.text || ""); put(id, { type: "user", text, mid: b.mid }); const done = (x) => Object.assign(c, { status: "idle", at: Date.now(), ...x });
    Object.assign(c, { status: "running", pending: null, turn: (c.turn || 0) + 1 });
    if (/\bbuy\b/i.test(text)) wait(1200, () => { put(id, { type: "text", text: "I found it. It's still $15.50 a bag." }, { ...order, at: Date.now() }); done({ pending: { id: order.id, step: order.step }, last: "Your OK is needed" }); });
    else if (/^Cancelled/.test(text)) wait(900, () => { put(id, { type: "text", text: "All right, nothing was ordered." }); done({ last: "Nothing was ordered" }); });
    else wait(1500, () => { put(id, { type: "text", text: "Sure. You have two things tomorrow:\n\n1. **Dentist** at 9:00 AM\n2. Lunch with Ana at 12:30 PM, at the place by the river\n\nWant me to set a reminder for the first one?" }); done({ last: "You have two things tomorrow" }); });
    return { ok: true, next: 0, project: { ...c } };
  }
  const state = (c, l, u) => ({ ok: true, running: c.status === "running", events: l.slice(Number(u.searchParams.get("since")) || 0), next: l.length, project: { ...c, now: Date.now() } });
  const safe = VAULT(), files = FILES(); // (made-up things, the page tests' own)
  let at = null; // (the address asked for now: the stand-in calls this before it waits for anything)
  g.answer = (m, p, b) => {
    const u = at;
    const [, , id, act] = p.split("/"), c = p.startsWith("/projects/") && mate(id); if (!c) return null; const say = (body, status = 200) => ({ status, body });
    if (act === "message") return say(mateHears(id, b)); if (act === "state") return say(state(c, g.events[id] || [], u));
    if (act === "stop") { c.status = "idle"; return say({ ok: true, project: c }); }
    if (act === "approve") { c.pending = null; return say({ ok: true, project: c, said: b.allow === false || b.decision === "deny" ? "Cancelled the order on coffee.example" : "Allowed: Place the order" }); }
    if (act === "purchases") return say({ ok: true, purchases: [], month: { total: "$0.00", all: true, left: "" }, limits: { currency: "USD", each: { on: false, amount: "" }, month: { on: true, amount: "200" } }, currencies: ["USD", "EUR"] });
    if (act === "wallets") return say({ ok: true, wallets: [] }); if (act === "signins") return say({ ok: true, sites: [], saved: safe.logins });
    if (act === "storage") return say({ ok: true, items: files, next: 0, changed: false, space: { used: 13314398618, total: 53687091200, at: Date.now() }, chats: { used: 44040192, max: 314572800, near: false } });
    if (/^(logins|cards|contacts)$/.test(act)) return say({ ok: true, [act]: safe[act] }); if (/^(sites|rules)$/.test(act)) return say({ ok: true, [act]: [], modes: [], words: {} }); if (act === "secret") return say({ ok: true, secrets: safe.secrets }); if (act === "options") return say({ ok: true, options: { monitor: true } });
    return null;
  };
  let handler = null; g.route({ route: (_re, f) => { handler = f; } });
  const mates = (m, u, body, raw) => new Promise((ok, no) => { at = u; handler({ request: () => ({ url: () => u.href, method: () => m, postDataJSON: () => body, postData: () => String(raw) }), fulfill: async (r) => ok(r) }).catch(no); });
  /** Coder: a command to allow when asked to run something, else some words. */
  function coder(m, p, b, u) {
    if (p === "/projects" && m === "GET") return { projects: code, cloud: true };
    if (p === "/projects" && m === "POST") { const c = { id: "n" + (code.length + 1), title: "", repo: "", scratch: true, branch: "", base: "", status: "idle", mode: "default", turn: 1, at: Date.now() }; code.unshift(c); said[c.id] = []; return { ok: true, project: c }; }
    const [, , id, act = ""] = p.split("/"), c = code.find((x) => x.id === id), l = said[id]; if (!c) return [404, { error: "not found" }];
    if (!act && m === "GET") return { project: c, events: l, messages: [], queue: [] };
    if (act === "state") return state(c, l, u);
    if (act === "message") {
      l.push({ type: "user", text: b.text, mid: b.mid, at: Date.now() }); Object.assign(c, { status: "running", turn: c.turn + 1, title: c.title || String(b.text).slice(0, 60), at: Date.now() });
      if (/\brun\b/i.test(b.text)) wait(1200, () => l.push({ type: "text", text: "I'll clear the old build first.", at: Date.now() }, { type: "bash", id: "p1", tool: "bash", command: "rm -rf dist && npm run build", description: "Remove the old build and make a new one", at: Date.now() }, { type: "permission", pid: "pid1", id: "p1", tool: "bash", lines: ["rm -rf dist && npm run build"], desc: "Remove the old build and make a new one", at: Date.now() }));
      else wait(1500, () => { l.push({ type: "text", text: "The button is in `src/components/header/MobileNavigationMenu.jsx`. I made it bigger.", at: Date.now() }, { type: "done", text: "Done. The menu button is 44 by 44 now.", at: Date.now() }); c.status = "idle"; });
      return { ok: true, project: { ...c } };
    }
    if (act === "answer") { l.push({ type: "permanswer", pid: b.pid, choice: b.choice, at: Date.now() }, { type: "result", id: "p1", code: b.choice === "no" ? 1 : 0, output: b.choice === "no" ? "" : "Built in 2.1s", ...(b.choice === "no" ? { denied: true } : {}), at: Date.now() }); wait(600, () => { l.push({ type: "done", text: b.choice === "no" ? "All right, I left it as it was." : "Built. The new files are in `dist`.", at: Date.now() }); c.status = "idle"; }); return { ok: true }; }
    if (act === "stop") { c.status = "idle"; return { ok: true, project: c }; }
    return { ok: true };
  }
  // (The rest, the Worker's own code: connectors, Coder's skills, settings, memory, permissions, pages, schedules.)
  const env = { CODER_ON: "on", CODER_USERS: WHO, CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: bucket, CODER_PUBLIC_URL: "https://gofarther.test", APP_ORIGIN: "https://gofarther.test" }, w = net(), asked = [], missed = [];
  const ready = Promise.all([bucket.put(listKey("u1"), JSON.stringify([rec("c1", "Notion"), rec("c2", "Linear")])), bucket.put(matesKey("u1"), JSON.stringify([rec("m1", "Slack")]))]);
  const real = async (m, u, raw, type) => { await ready; const r = await handleCoder(new Request("https://gofarther.test" + u.pathname + u.search, { method: m, redirect: "manual", headers: { Authorization: "Bearer ok", ...(type ? { "content-type": type } : {}) }, ...(raw.length && m !== "GET" ? { body: raw } : {}) }), env, { waitUntil: () => {} }, { authUser: async () => ({ id: "u1", email: WHO }), fetchFn: w.fetchFn, cloudPaused: true }); return { status: r.status, contentType: r.headers.get("content-type") || "application/json", body: Buffer.from(await r.arrayBuffer()) }; };
  const json = (a) => { const [status, body] = Array.isArray(a) ? a : [200, a]; return { status, contentType: "application/json", body: JSON.stringify(body) }; };
  async function answer(m, u, raw, type) {
    let b = {}; try { b = JSON.parse(String(raw) || "{}"); } catch { b = {}; }
    const p = decodeURIComponent(u.pathname.slice("/api/coder".length)), key = m + " " + u.pathname; asked.push(m + " " + p);
    if (p.startsWith("/gloopy-pic/")) return { status: 200, contentType: "image/svg+xml", body: PIC };
    const ph = phone.api(key, b); if (ph !== undefined) return json(ph);
    const sk = await skills.api(key, b, u, raw); if (sk !== undefined) return sk.bytes !== undefined ? { status: 200, contentType: "application/octet-stream", body: sk.bytes } : json(sk);
    if (/^\/(projects\/gloopy-|gloopy(\/|$))/.test(p) && !/^\/gloopy\/(connectors|voice|live)/.test(p)) return mates(m, u, b, raw);
    if (/^\/projects(\/|$)/.test(p)) return json(coder(m, p, b, u));
    if (p === "/environments") return json({ ok: true, environments: [] }); if (p === "/github") return json({ connected: true, login: "sam" }); if (p === "/github/repos") return json({ repos: ["sam/my-shop", "sam/portfolio", "sam/recipes"].map((repo) => ({ repo, full_name: repo })) });
    const r = await real(m, u, raw, type); if (r.status >= 400) missed.push(r.status + " " + m + " " + p); return r;
  }
  return { answer, asked, missed, g, busy: () => waits.length > 0 };
}

/** What the page's part of the remote control (page.js) is told, and what it said. One order at a time. */
export function remote() {
  let n = 0, waiting = null, hello = 0; const orders = new Map(), queue = [];
  const next = () => { if (waiting && queue.length) { const w = waiting; waiting = null; w({ n: queue.shift() }); } };
  return {
    /** `js`: an expression run in the page; its value comes back (as JSON). */
    ask: (js, ms = 20000) => new Promise((ok, no) => { const id = ++n, t = setTimeout(() => { orders.delete(id); const i = queue.indexOf(id); if (i >= 0) queue.splice(i, 1); no(new Error("the page did not answer: " + String(js).slice(0, 120))); }, ms); orders.set(id, { js, ok: (v) => { clearTimeout(t); orders.delete(id); ok(v); }, no: (e) => { clearTimeout(t); orders.delete(id); no(new Error(e)); } }); queue.push(id); next(); }),
    pull: (gone) => new Promise((ok) => { if (waiting) waiting({ n: 0 }); const t = setTimeout(() => { if (waiting === mine) { waiting = null; ok({ n: 0 }); } }, 15000), mine = (v) => { clearTimeout(t); ok(v); }; waiting = mine; gone(() => { clearTimeout(t); if (waiting === mine) waiting = null; }); next(); }),
    order: (id) => { const o = orders.get(id); return o ? "window.__trialDo(" + id + ", async () => (" + o.js + "\n));" : "/* over */"; },
    said: (b) => { const o = orders.get(b.n); if (o) { if (b.error) o.no(b.error); else o.ok(b.value); } },
    /** A page has loaded (each load counts). */
    hello: () => { hello++; }, loads: () => hello,
  };
}

export async function serve({ port = PORT, quick = false } = {}) {
  const x = { site: account({ quick }), remote: remote(), errors: [] }; x.fresh = () => { x.site = account({ quick }); };
  const page = () => readFileSync(path.join(PUB, "index.html"), "utf8").replace("<head>", '<head>\n  <script src="/__trial/page.js"></script>');
  const run = async (q, s) => {
    const u = new URL(q.url, "http://localhost:" + port), parts = []; for await (const c of q) parts.push(c); const raw = Buffer.concat(parts), m = q.method;
    const send = (status, type, body) => { s.writeHead(status, { "content-type": type, "cache-control": "no-store" }); s.end(body); };
    if (u.pathname.startsWith("/__trial/")) {
      const what = u.pathname.slice(9);
      if (what === "page.js" || what === "layout.js") return send(200, TYPES[".js"], readFileSync(path.join(HERE, what)));
      if (what === "hello") { x.remote.hello(); return send(200, "text/plain", "ok"); }
      if (what === "next") return send(200, "application/json", JSON.stringify(await x.remote.pull((f) => s.on("close", f))));
      if (what === "said") { x.remote.said(JSON.parse(String(raw))); return send(200, "text/plain", "ok"); }
      if (what === "error") { x.errors.push(String(raw).slice(0, 400)); return send(200, "text/plain", "ok"); }
      const d = /^do-(\d+)\.js$/.exec(what); if (d) return send(200, TYPES[".js"], x.remote.order(Number(d[1])));
      return send(404, "text/plain", "");
    }
    if (u.pathname === "/auth.js") return send(200, TYPES[".js"], AUTH);
    if (u.pathname === "/api/auth/providers") return send(200, "application/json", JSON.stringify({ providers: { google: true, github: true, apple: true } }));
    if (u.pathname.startsWith("/api/coder")) { const r = await x.site.answer(m, u, raw, q.headers["content-type"]); return send(r.status || 200, r.contentType || "application/json", r.body === undefined ? "" : r.body); }
    if (u.pathname.startsWith("/api/")) return send(200, "application/json", "{}");
    const app = u.pathname === "/" || isAppPath(u.pathname), f = path.join(PUB, u.pathname);
    if (app) { const h = Object.fromEntries(withPageHeaders(new Response("")).headers); delete h["strict-transport-security"]; s.writeHead(200, { ...h, "content-type": TYPES[".html"], "cache-control": "no-store" }); return s.end(page()); }
    if (!f.startsWith(PUB) || !existsSync(f) || statSync(f).isDirectory()) return send(404, "text/plain", "");
    return send(200, TYPES[path.extname(f)] || "application/octet-stream", readFileSync(f));
  };
  const make = (host) => new Promise((ok) => { const srv = http.createServer((q, s) => run(q, s).catch((e) => { x.errors.push("server: " + (e && e.stack || e)); if (!s.headersSent) s.writeHead(500); s.end(); })); srv.once("error", () => ok(null)); srv.listen(port, host, () => { if (!port) port = srv.address().port; ok(srv); }); });
  // (Both of this machine's own names: a phone may take either for "localhost". Nobody else can reach it.)
  const all = [await make("127.0.0.1"), await make("::1")].filter(Boolean); if (!all.length) throw new Error("port " + port + " is taken");
  return Object.assign(x, { url: "http://localhost:" + port, port, addresses: all.map((s) => s.address().address), stop: () => { for (const s of all) { s.closeAllConnections(); s.close(); } } });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) { const x = await serve({ port: Number(process.argv[2]) || PORT }); console.log("Open " + x.url + " (sign in with any address and the code " + CODE + "). Ctrl+C ends it."); }
