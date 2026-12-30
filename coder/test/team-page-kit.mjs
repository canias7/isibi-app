// A page for the teams' tests: the real files, the real sign-in script and the real Worker (team-fakes.mjs' little world) behind them,
// in a real browser. No network, no key, no payment.
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { proofFor } from "../src/coder-auth.mjs";
import { isAppPath } from "../src/coder-page.mjs";
import { team } from "../src/team-ledger.mjs";
import { account } from "../src/plan-ledger.mjs";
import { seatMonthOf } from "../src/plan-config.mjs";
import { world } from "./team-fakes.mjs";
import { headersOf } from "./pay-page-kit.mjs";

let chromium = null;
for (const from of [import.meta.url, "/home/user/isibi-app/coder/desktop/package.json"]) if (!chromium) try { chromium = createRequire(from)("playwright").chromium; } catch { chromium = null; }
export const skip = { skip: !chromium && "playwright not installed", timeout: 150000 };
const PUB = process.env.PAGE_PUBLIC || new URL("../public/", import.meta.url).pathname, SHOTS = process.env.TEAM_SHOTS || "", HOME = "https://gofarther.test";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
let B = null;
export const browser = async () => (B = B || await chromium.launch({ executablePath: existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined, args: ["--no-sandbox"] }));
export const done = async () => { if (B) await B.close(); };
export const shot = async (p, name) => { if (SHOTS) { await p.evaluate(() => { const a = document.activeElement; if (a && !a.closest('.tm-over')) a.blur(); }); await p.waitForTimeout(350); await p.screenshot({ path: path.join(SHOTS, name + ".png") }); } };

/** Sunny Shop (`sees`: people on Premium seats may open Standard ones): Ana owns it, Leo has a Premium seat, Mia and Sam Standard ones; Mia has agreed and written two chats. */
export async function shop({ sees = true, ...o } = {}) {
  const w = world({ mail: true, more: { APP_ORIGIN: HOME }, ...o }), who = {};
  for (const [k, name] of [["ana", "Ana"], ["leo", "Leo"], ["mia", "Mia"], ["sam", "Sam"]]) { who[k] = w.as(k); await who[k].post("/profile", { name }); }
  const { ana, leo, mia, sam } = who, t = await w.team(ana);
  await ana.post("/team/" + t.id + "/set", { more: { on: true }, ...(sees ? { premiumSees: true } : {}) });
  const at = { ana: t, leo: await w.join(t, ana, leo, { kind: "premium" }), mia: await w.join(t, ana, mia), sam: await w.join(t, ana, sam) };
  const agree = async (k) => who[k].post("/team/" + t.id + "/agree", { ver: (await who[k].get("/team")).d.teams[0].askVer });
  const chat = async (k, id, title, words, { where = "cloud", status = "idle", read } = {}) => {
    if (read === undefined) read = (await team(w.env, t.id, "member", { uid: who[k].id })).person.readVer; const key = "coder/" + at[k].place + "/" + id + "/", now = w.clock(), events = words.flatMap(([a, b]) => [{ at: now, type: "user", text: a }, { at: now, type: "text", text: b }]);
    await w.bucket.put(key + "meta.json", JSON.stringify({ id, name: "shop", repo: "sunny/shop", base: "main", branch: "coder/" + id, title, turn: 1, at: now, createdAt: now, status, mode: "default", where, ...(read && where !== "local" ? { teamRead: read } : {}) })); await w.bucket.put(key + "events.json", JSON.stringify(events));
    await team(w.env, t.id, "did", { place: at[k].place, chat: id, kind: "coder", where }, now);
  };
  const spend = async (k, share) => { const a = at[k].place, v = (await account(w.env, a, "view")).view; if (!v.month) throw new Error("no month for " + k); const id = "u" + Math.random(), m = seatMonthOf(k === "leo" || k === "ana" ? "premium" : "standard"); await account(w.env, a, "open", { id, est: 1, who: "coder" }); await account(w.env, a, "close", { id, ticks: Math.round(m * share) }); };
  return { w, ...who, who, t, at, agree, chat, spend };
}

/** A person's browser: `in`: the team's id it opens in. `ctl.map(path)` may answer a call in the server's place. */
export async function open(w, person, { where = "web", dark = false, at = "/", team: into = null, height = 860, ctx: old = null, before = null } = {}) {
  const phone = where === "phone", errors = [], calls = [], ctl = { map: null, down: false };
  const ua = "Mozilla/5.0 " + (phone ? "(iPhone) GoFartherApp/1.0" : "(Macintosh)");
  const ctx = old || await (await browser()).newContext({ viewport: phone || where === "small" ? { width: 390, height: 844 } : { width: 1280, height }, deviceScaleFactor: 2, serviceWorkers: "block", hasTouch: phone, isMobile: phone, userAgent: ua, locale: "en-US" });
  if (dark) await ctx.addInitScript(() => localStorage.setItem("gf_theme", "dark"));
  if (person) {
    const s = { access_token: person.token, refresh_token: "r", proof: await proofFor(w.env, "sid-" + person.name), expires_at: Date.now() + 9e8, user: { id: person.id, email: person.email } };
    await ctx.addInitScript(([k, v, p]) => { if (sessionStorage.getItem("t_in")) return; sessionStorage.setItem("t_in", "1"); localStorage.setItem("gf_session_v1", k); if (v) { sessionStorage.setItem("gf_in_team", v); localStorage.setItem("gf_in_team", v); } }, [JSON.stringify(s), into ? JSON.stringify({ person: person.id, id: into.id, uid: into.place }) : "", 0]);
  }
  await ctx.route(HOME + "/**", async (route) => {
    const q = route.request(), u = new URL(q.url()), m = q.method();
    if (u.pathname.startsWith("/api/")) {
      calls.push([m, u.pathname + u.search, q.headers()["x-coder-proof"] || "", q.postData()]);
      if (ctl.down) return route.abort();
      const own = ctl.map && ctl.map(u.pathname, m); if (own) return route.fulfill({ status: own.status || 200, contentType: "application/json", body: JSON.stringify(own.body) });
      // (GitHub is another service: connected, with one repository.)
      const git = { "/api/coder/github": { ok: true, connected: true, login: "sunny" }, "/api/coder/github/repos": { ok: true, repos: [{ repo: "sunny/shop" }] } }[u.pathname]; if (git) return route.fulfill({ contentType: "application/json", body: JSON.stringify(git) });
      const h = await q.allHeaders(); for (const k of Object.keys(h)) if (k.startsWith(":")) delete h[k];
      const r = await w.fetch(new Request(q.url(), { method: m, headers: h, ...(m === "GET" || m === "HEAD" ? {} : { body: q.postDataBuffer() || "" }) }));
      return route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) });
    }
    const file = path.join(PUB, isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    // (With payment on our own page, the page gets its real safety headers.)
    return route.fulfill({ ...(w.env.STRIPE_PUBLISHABLE_KEY && isAppPath(u.pathname) ? { headers: { ...(await headersOf(w.env, q.url(), ua)), "content-type": "text/html" } } : {}), contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^https:\/\/(checkout|billing)\.stripe\.com\//, (route) => route.fulfill({ contentType: "text/html", body: "PAY HERE" }));
  await ctx.route(/^(?!https:\/\/(gofarther\.test|checkout\.stripe\.com|billing\.stripe\.com)|data:|blob:).*/, (route) => route.abort());
  if (before) await before(ctx);
  const p = await ctx.newPage(); p.on("pageerror", (e) => errors.push(String((e && e.stack) || e)));
  await p.goto(HOME + at, { waitUntil: "domcontentloaded" });
  const see = (t, sel = "body") => p.waitForFunction(([x, s]) => { const e = document.querySelector(s); return e && e.innerText.replace(/\s+/g, " ").includes(x); }, [t, sel], { timeout: 15000 }).catch(async () => { throw new Error("never saw: " + t + "\n" + p.url() + "\n" + (await p.innerText("body")).slice(-1500) + "\n" + errors.join("\n")); });
  const text = async (sel = ".tm-page") => (await p.innerText(sel)).replace(/\s+/g, " ");
  const wide = () => p.evaluate(() => { const W = document.documentElement.clientWidth; return [...document.querySelectorAll(".tm-page *, .tm-win *, .tm-menu *, .pay-page *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > W + 1) && !e.closest(".tm-tabs"); }).map((e) => e.className + ":" + e.textContent.slice(0, 30)); });
  return { ctx, p, errors, calls, ctl, see, text, wide };
}
