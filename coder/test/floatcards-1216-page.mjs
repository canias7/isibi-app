// The page with the desktop app's runner faked, for floatcards-1216.test.mjs: one local chat; each message typed into it
// ("ask", "plan", "perm", "files", "helper", "helperdone", "workflow", "bg", "cards", "asks", "notes") plays one scenario of chat events, so every kind of card the
// chat draws can be looked at in a real browser. No AI call, no network.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS } from "../container/coder-toolchoices.mjs";

const PUB = process.env.PAGE_PUBLIC || new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
export const FOLDER = "/Users/ana/work/shop";

// Each scenario: the events after the message, and whether the turn still runs (a live card needs a running turn).
export const SCENARIOS = {
  ask: { running: true, ev: [
    { type: "text", text: "Before I build the product page, one question." },
    { type: "question", pid: "pq", questions: [{ header: "Layout", text: "Which layout should the product page use?", options: [{ label: "Grid", description: "Three cards in a row, with a photo on each" }, { label: "List", description: "One row per product, the price on the right" }, { label: "Carousel", description: "One big product at a time, swiped sideways" }] }] },
  ] },
  plan: { running: true, ev: [
    { type: "text", text: "I read cart.js and checkout.js. Here is the plan." },
    { type: "permission", pid: "pp", tool: "plan", id: "c1", plan: "# Fix the cart total\n\nThe total leaves out the tax on discounted items.\n\n1. Add the tax after the discount in `cart.js`\n2. Show the tax line in the checkout summary\n3. Add a test for a discounted item with tax" },
  ] },
  perm: { running: true, ev: [
    { type: "permission", pid: "pw", id: "w1", tool: "write", path: FOLDER + "/notes.txt", change: { kind: "create", lines: ["+# Notes", "+- buy milk"], add: 2, del: 0 }, why: "Do you want to create notes.txt?" },
  ] },
  files: { running: false, ev: [
    { type: "bash", id: "w1", tool: "write", verb: "Write", path: "src/tax.js", command: "src/tax.js" },
    { type: "result", id: "w1", code: 0, output: "Wrote src/tax.js", change: { kind: "create", add: 4, del: 0, lines: ["+export function tax(total, rate) {", "+  return Math.round(total * rate * 100) / 100;", "+}", "+"] } },
    { type: "bash", id: "e1", tool: "edit", verb: "Edit", path: "src/cart.js", command: "src/cart.js" },
    { type: "result", id: "e1", code: 0, output: "Edited src/cart.js", change: { kind: "update", add: 2, del: 1, lines: ["-  return subtotal - discount;", "+  const net = subtotal - discount;", "+  return net + tax(net, rate);"] } },
    { type: "file", name: "receipt.pdf", size: 48213, display: "attach" },
    { type: "done", text: "The cart now adds the tax after the discount. I also saved a sample receipt." },
  ] },
  helper: { running: true, ev: [
    { type: "bash", id: "a1", tool: "agent", verb: "Started an agent", command: "Find calculator files" },
    { type: "agent", id: "a1", agentId: "agent-1", name: "calc", agentType: "Explore", description: "Find calculator files", status: "running", toolUses: 2, startedAt: Date.now() - 6000 },
    { type: "bash", id: "agent-1-c1", parent: "a1", command: "“calc” · ls -la src/" },
    { type: "result", id: "agent-1-c1", parent: "a1", code: 0, output: "calculator.js  main.js  utils.js" },
    { type: "bash", id: "agent-1-c2", parent: "a1", tool: "read", verb: "Read", command: "“calc” · src/calculator.js", path: "src/calculator.js" },
    { type: "result", id: "agent-1-c2", parent: "a1", code: 0, output: "export const add = (a, b) => a + b;" },
  ] },
  helperdone: { running: false, ev: [
    { type: "bash", id: "a1", tool: "agent", verb: "Started an agent", command: "Find calculator files" },
    { type: "agent", id: "a1", agentId: "agent-1", name: "calc", agentType: "Explore", description: "Find calculator files", status: "running", toolUses: 0, startedAt: Date.now() - 13000 },
    { type: "bash", id: "agent-1-c1", parent: "a1", desc: "Listed the files", command: "\u201ccalc\u201d \u00b7 ls -la" },
    { type: "result", id: "agent-1-c1", parent: "a1", code: 0, output: "README.md\nnotes.md" },
    { type: "bash", id: "agent-1-c2", parent: "a1", desc: "Searched for calculator", command: "\u201ccalc\u201d \u00b7 grep -rn calculator ." },
    { type: "result", id: "agent-1-c2", parent: "a1", code: 0, output: "src/calc.js:1: calculator" },
    { type: "agent", id: "a1", agentId: "agent-1", status: "done", toolUses: 2, ms: 13000 },
    { type: "result", id: "a1", code: 0, output: "Found src/calc.js." },
    { type: "done", text: "The helper found src/calc.js." },
  ] },
  workflow: { running: true, ev: [
    { type: "text", text: "I started a workflow to review the repo." },
    { type: "note", text: "", wfView: { runId: "run1", name: "Review the repo", status: "running", at: Date.now() - 9000, phases: [{ title: "Find" }, { title: "Check" }, { title: "Report" }],
      agents: [{ n: 1, label: "find routes", phase: "Find", status: "done", ms: 4000 }, { n: 2, label: "find tests", phase: "Find", status: "done", ms: 3000 }, { n: 3, label: "check auth", phase: "Check", status: "running", at: Date.now() - 2000 }] } },
  ] },
  bg: { running: false, ev: [
    { type: "bash", id: "b1", command: "npm run dev", desc: "Start the dev server", background: true },
    { type: "result", id: "b1", code: -1, background: true, job: "bash-1", output: "Started in the background (bash-1)." },
    { type: "bash", id: "b2", command: "npm test -- --watch", desc: "Watch the tests", background: true },
    { type: "result", id: "b2", code: -1, background: true, job: "bash-2", output: "Started in the background (bash-2)." },
    { type: "done", text: "The dev server and the test watcher run in the background." },
  ] },
  cards: { running: false, ev: [
    { type: "findings", level: "medium", text: "", findings: [
      { file: "src/auth/login.js", line: 14, severity: "important", verdict: "CONFIRMED", category: "correctness", short_summary: "Open redirect through ?next=", summary: "The next parameter is followed without checking it stays on this site.", failure_scenario: "A link with ?next=https://evil.example sends a signed-in person to another site." },
      { file: "src/auth/session.js", line: 52, severity: "nit", category: "security", short_summary: "No SameSite on the cookie", summary: "Add SameSite=Lax.", failure_scenario: "A form on another site posts to /logout." }] },
    { type: "page", id: "pg1", title: "Sales dashboard", artifact: true, version: 2, pageLink: "" },
    { type: "quickstart", suggested: "Dashboard", about: "A page of numbers" },
    { type: "plugins_suggest", id: "ps1", plugins: [{ name: "pdf-tools", description: "Read and fill PDF forms" }] },
    { type: "done", text: "Here is the review and the page." },
  ] },
  asks: { running: false, ev: [
    { type: "writeask", path: ".github/workflows/ci.yml", change: { kind: "create", lines: ["+name: CI", "+on: push"] } },
    { type: "secret", pid: "psec", host: "api.stripe.com", reason: "To list test charges.", name: "Stripe test key", header: "Authorization", prefix: "Bearer", kind: "bearer" },
    { type: "elicit", pid: "pel", connector: "Linear", tool: "Linear: make_issue", mode: "form", message: "Which project should the issue go in?", requestedSchema: { type: "object", properties: { project: { type: "string", title: "Project" } } }, order: ["project"] },
  ] },
  notes: { running: false, ev: [
    { type: "todo", items: [{ text: "Read the cart code", status: "done" }, { text: "Add the tax", status: "in_progress" }, { text: "Test it", status: "pending" }] },
    { type: "schedules", items: [{ id: "s1", name: "Morning report", when: "Every day at 08:00", task: "Sum up yesterday's orders" }, { id: "s2", name: "Weekly backup", when: "Mondays at 02:00", task: "Copy the database" }], log: [] },
    { type: "skills_suggest", id: "ss1", skills: [{ name: "release-notes", description: "Write the release notes from the merged pull requests" }] },
    { type: "github", text: "Opened pull request #12." },
    { type: "error", text: "Grok did not answer in time." },
    { type: "note", text: "Saved to memory: the shop uses pnpm.", saved: { ok: true } },
    { type: "note", text: "", monitor: { desc: "Watch the server log", lines: ["ERROR payment failed", "WARN slow request"] } },
    { type: "goal", state: "met", condition: "the tests pass" },
    { type: "runask", kind: "long", lines: ["echo " + "x".repeat(60)] },
  ] },
};

const BRIDGE = (scen) => `(() => { if (window.top !== window) return; window.__calls = [];
  const SC = ${JSON.stringify(scen)};
  let ev = [], running = false, started = 0, asking = '';
  const mk = (x) => Object.assign({ at: Date.now() }, x);
  window.gofartherDesktop = {
    desk: { apps: async () => [], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    scheduled: { list: async () => [], onRun: () => () => {}, ready: async () => true, onChanged: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'shop', trusted: true }],
      choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
      start: async () => ({ ok: true }), stop: async () => ({ ok: true }), onWake: () => () => {},
      call: async (q) => { const path = q.path.split('?')[0]; window.__calls.push([q.method, path, q.body]);
        if (path === '/turn') { const s = SC[String(q.body.text || '').trim()] || { running: false, ev: [{ type: 'done', text: 'OK.' }] };
          started = Date.now(); ev.push(mk({ type: 'user', text: q.body.text }));
          for (const x of s.ev) ev.push(mk(x));
          running = !!s.running; const w = s.ev.find((x) => (x.type === 'permission' || x.type === 'question') && x.pid); asking = running && w ? w.pid : '';
          return { status: 200, body: { ok: true } }; }
        if (path === '/answer') return { status: 200, body: { ok: true } };
        if (path === '/rules') return { status: 200, body: { ok: true, dirs: [] } };
        if (path === '/bgstate') return { status: 200, body: { ok: true, background: ev.some((x) => x.type === 'result' && x.background) ? [{ id: 'h1', helper: 'agent', agentType: 'Explore', agentId: 'a1', desc: 'Find where login redirects', at: started - 72000 }, { id: 'bash-1', desc: 'Start the dev server', command: 'npm run dev', at: started - 370000 }, { id: 'bash-2', desc: 'Watch the tests', command: 'npm test -- --watch', at: started - 30000 }] : [], finished: [], untold: 0, late: [], running: false } };
        if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
        if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
          return { status: 200, body: { running, started, events: ev.slice(since), next: ev.length, ...(asking ? { asking } : {}), ...(!running && started ? { result: { ok: true } } : {}) } }; }
        return { status: 200, body: { ok: true } }; } } }; })();`;

const LOCALP = { id: "local-fc1", name: "shop", repo: "", title: "Shop", base: "", branch: "", where: "local", kind: "folder", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };

/** A browser page on the chat; `dark` draws it in the dark theme. Returns { ctx, p, errors }. */
export async function chatPage(browser, { W = 1400, H = 900, dark = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: "block", colorScheme: dark ? "dark" : "light", deviceScaleFactor: 1, userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/130 GoFartherDesktop/1.0" });
  // (Verbose since 2026-12-30: in the Normal view a helper is a step of the tool line, tool-line-page.test.mjs; this box is what Verbose shows.)
  await ctx.addInitScript('try { localStorage.setItem("cd.tview", "verbose"); } catch (e) { /* none */ }');
  await ctx.addInitScript(BRIDGE(SCENARIOS));
  await ctx.addInitScript(() => { try { localStorage.removeItem("gf_theme"); } catch (e) { /* none */ } });
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-fc1";
      if (u.pathname === P) return j({ project: LOCALP, events: [], messages: [], queue: [] });
      if (u.pathname === P + "/local-save") return j({ ok: true, project: LOCALP });
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (u.pathname.startsWith(P + "/")) return j({ error: "lives on", local: true }, 409);
      if (u.pathname === "/api/coder/tool-choices") return j({ ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, github: [], choices: {} });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: "local-fc1", title: "Shop", repo: "", where: "local", kind: "folder", folder: FOLDER, computer: "vm", computerId: CID, at: Date.now() }] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
        "GET /api/coder/permissions": { rules: { allow: [], ask: [], deny: [], dirs: [] } },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (pg) => pg.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  await p.waitForFunction(() => { const S = window.CoderView._state; return S.phase === "chat" && S.project && S.project.id === "local-fc1"; }, null, { timeout: 15000 });
  await p.waitForSelector("#cdIn");
  await p.evaluate((d) => window.gfTheme.set(d ? "dark" : "light"), dark);
  return { ctx, p, errors };
}

/** Plays a scenario and waits for its card to be drawn (`sel`). */
export async function play(p, name, sel) {
  await p.fill("#cdIn", name);
  await p.press("#cdIn", "Enter");
  if (sel) await p.waitForSelector(sel, { timeout: 15000 });
  await p.waitForTimeout(500);
}

/** Every box drawn in the chat (the steps and the ask above the message box): an element with a background of its own or a
 *  border round it, other than the controls, code and diffs, pictures and the person's own message. */
export function boxesInChat(p, keep = "") {
  return p.evaluate((keep) => {
    const SKIP = "button, input, textarea, select, pre, code, kbd, img, iframe, svg, a, label, .cd-user, .cd-umsg, .cd-bubble, [class*='-pre'], [class*='diff'], [class*='-dl'], .cd-out, .cd-hl-ran, .cd-hl-ran-c, .cd-hl-ran-o" + (keep ? ", " + keep : "");
    const roots = [...document.querySelectorAll("#cdLog, .cd-permin")];
    const out = [];
    const opaque = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return false; const v = m[1].split(",").map(Number); return v.length < 4 || v[3] > 0.05; };
    for (const r of roots) for (const el of r.querySelectorAll("*")) {
      if (el.closest(SKIP)) continue;
      const s = getComputedStyle(el), b = el.getBoundingClientRect();
      if (!b.width || !b.height || s.display === "none" || s.visibility === "hidden") continue;
      const sides = ["Top", "Right", "Bottom", "Left"].filter((k) => parseFloat(s["border" + k + "Width"]) > 0 && s["border" + k + "Style"] !== "none" && opaque(s["border" + k + "Color"]));
      const bg = opaque(s.backgroundColor) ? s.backgroundColor : "";
      if (sides.length >= 3 || bg || (s.boxShadow && s.boxShadow !== "none")) out.push({ cls: String(el.className || el.tagName), bg, sides: sides.length, shadow: s.boxShadow !== "none", radius: s.borderTopLeftRadius, w: Math.round(b.width), h: Math.round(b.height) });
    }
    return out;
  }, keep);
}

/** Where the floating items start and end (owner 2026-12-16, "make sure it's parallel"): Coder's words' left x (the turn's
 *  column past the logo), the chat's right x, then for each floating item in the turn and the floating ask above the box its
 *  left x, and for each row of controls wholly on an item's right half the right x of its last one. Boxed cards (`boxed`) are left out. */
export function edgesInChat(p, boxed) {
  return p.evaluate((boxed) => {
    const th = [...document.querySelectorAll("#cdLog .cd-thread.cd-av-on")].pop();
    const tr = th.getBoundingClientRect(), cs = getComputedStyle(th);
    const text = tr.left + parseFloat(cs.paddingLeft), right = tr.right - parseFloat(cs.paddingRight);
    const ai = th.querySelector(":scope > .cd-ai");
    const items = [], rights = [];
    const look = (el, name, left) => {
      items.push({ name, left });
      const r = el.getBoundingClientRect(), mid = r.left + r.width / 2, rows = new Map();
      for (const b of el.querySelectorAll("button")) {
        const br = b.getBoundingClientRect();
        if (!br.width || b.closest(".cd-hl-kids")) continue;
        const o = rows.get(b.parentElement) || { l: Infinity, r: 0 };
        rows.set(b.parentElement, { l: Math.min(o.l, br.left), r: Math.max(o.r, br.right) });
      }
      // (A row of controls on the right: all of it past the item's middle. A row that starts at the left is not one.)
      for (const [row, x] of rows) if (x.l > mid) rights.push({ name: name + " " + String(row.className || row.tagName), right: x.r });
    };
    for (const el of th.children) {
      if (el.matches(".cd-user, .cd-aav, .cd-meta, .cd-hl-kids, " + boxed) || !el.offsetWidth) continue;
      look(el, String(el.className), el.getBoundingClientRect().left);
    }
    for (const el of document.querySelectorAll(".cd-permin > .cd-perm, .cd-watchroom")) {
      if (el.matches(boxed)) continue;
      const lefts = [...el.querySelectorAll("*")].map((x) => x.getBoundingClientRect()).filter((r) => r.width && r.height).map((r) => r.left);
      look(el, "above the box " + String(el.className), Math.min(...lefts));
    }
    return { text, right, ai: ai ? ai.getBoundingClientRect().left : null, items, rights };
  }, boxed);
}
