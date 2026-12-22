// CODER'S GITHUB TOOLS AND WORKTREES AT THEIR FULL PARAMETERS AND LIMITS (2026-12-22; the tool-by-tool group "GitHub": pull,
// push_branch, pull_request, pr_comments, pr_read, pr_update, review, reply_review, report_findings, auto_fix, enter_worktree,
// exit_worktree). Testing only: what differs is recorded as a finding (docs/tool-by-tool.md, section 18, ids GH…), not fixed here.
//
// NOTHING REACHES GITHUB. The chat runs in the real runner (coder-local.mjs) in temp folders with its own home; Coder's server is
// the Worker's own handler for local chats (src/coder-envapi.mjs handleLocalEnv, src/coder-ghlocal.mjs) on storage in memory; GitHub's
// API is a stand-in in this file that follows GitHub's published REST rules (paging, statuses, rate limit headers); and git's
// remote, whose address reads https://github.com/ana/shop.git, is a bare repository on the disk, reached through a git remote
// helper of the test's own (git-remote-standin), so a push or a fetch never opens a connection. Any other address is refused.
//   GITHUBAI_DRY=1  no AI call: a scripted model makes each call exactly as written (free; `npm test` through
//                   github-limits-1222.test.mjs, and the test buttons' suite "github-dry")
//   otherwise       real Grok 4.7 at effort Low makes the same calls (PAID; the suite "github-ai"). XAI_API_KEY is read once, taken
//                   out of this process's environment and never printed.
// GITHUBAI_ONLY: scenario ids, comma-separated. GITHUBAI_MAX_USD (default 1.2): a HARD stop, also in the middle of a scenario:
// no model call is sent once the spend plus the dearest call so far would pass it. GITHUBAI_OUT: where the log and results go.
// Each check is read from what the tool returned (as the model saw it), the cards, the stand-in GitHub and the disk.
import { passOn } from "./live-answer.mjs";
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, realpathSync, rmSync, chmodSync, symlinkSync, readdirSync } from "node:fs";
import { spawnSync, spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname, delimiter } from "node:path";
import { fileURLToPath } from "node:url";
process.env.CODER_LOCAL_TEST = "1";
const KEY = String(process.env.XAI_API_KEY || "");
delete process.env.XAI_API_KEY;
const RUN = await import("../container/coder-local.mjs");
const { CODER_ENDPOINT, CODER_MODELS, CODER_DEFAULT_MODEL, coderSend } = await import("../container/coder-model.mjs");
const { startingChoices } = await import("../container/coder-toolchoices.mjs");
const { modelCallBody, cacheKeyFor } = await import("../src/coder-model-gate.mjs");
const L = await import("../src/coder-local.mjs");
const ROUTES = await import("../src/coder-routes.mjs");
const E = await import("../src/coder-envapi.mjs");
const GHL = await import("../src/coder-ghlocal.mjs");
const { saveConnection } = await import("../src/coder-github.mjs");

const DRY = process.env.GITHUBAI_DRY === "1";
const WIN = process.platform === "win32";
const SET = (WIN ? "windows" : process.platform === "darwin" ? "mac" : "linux") + (DRY ? "-dry" : "");
const ONLY = String(process.env.GITHUBAI_ONLY || "all").split(/[\s,]+/).filter((x) => x && x !== "all");
// (A lower cap for one run: "usd:0.3" among the scenario names.)
const LOWER = ONLY.map((x) => /^usd:(\d*\.?\d+)$/.exec(x)).filter(Boolean).map((m) => Number(m[1]))[0];
const MAX_USD = Math.min(Number(process.env.GITHUBAI_MAX_USD || 1.2), LOWER || Infinity);
const OUT = process.env.GITHUBAI_OUT || join(tmpdir(), "github-ai");
const QUIET = process.env.GITHUBAI_QUIET === "1";
mkdirSync(OUT, { recursive: true });
const LOG = join(OUT, "github-ai-" + SET + ".log");
const log = (...a) => { const s = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "); if (!QUIET) console.log(s); appendFileSync(LOG, s + "\n"); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
if (!DRY && !KEY) { console.log("XAI_API_KEY is not set: nothing run."); process.exit(1); }

// ── The model ──
const usage = { calls: 0, input: 0, cached: 0, output: 0, ticks: 0, checker: 0 };
let dearest = 0, capped = false;
const usd = () => usage.ticks / 1e10;
const models = new Set([...CODER_MODELS.map((m) => m.id), CODER_DEFAULT_MODEL]);
const cacheKey = await cacheKeyFor("github-ai-live/" + SET);
const CHECKER = /safety checker of Coder's auto mode/;
function usageOf(text) {
  try { const j = JSON.parse(text); return j && j.usage; } catch { /* a stream */ }
  let u = null;
  for (const line of String(text).split("\n")) {
    if (!line.startsWith("data:") || !line.includes("\"usage\"")) continue;
    try { const j = JSON.parse(line.slice(5).trim()); const x = (j.response && j.response.usage) || j.usage; if (x) u = x; } catch { /* a piece */ }
  }
  return u;
}
async function toXai(url, opts) {
  if (!/\/api\/coder\/model$/.test(String(url))) throw new Error("unexpected address " + url);
  // (The hard stop: 5 cents kept for the call about to be sent, or the dearest one so far when that is more.)
  if (capped || usd() + Math.max(0.05, dearest) > MAX_USD) { capped = true; return new Response(JSON.stringify({ error: { message: "the test's budget is spent" } }), { status: 400, headers: { "content-type": "application/json" } }); }
  const text0 = String(opts.body);
  const made = modelCallBody(new TextEncoder().encode(text0), { models, cacheKey });
  if (made.error) return new Response(JSON.stringify({ error: { message: made.error } }), { status: made.status, headers: { "content-type": "application/json" } });
  return passOn(fetch(CODER_ENDPOINT, { method: "POST", body: made.bytes, signal: opts.signal, headers: { authorization: "Bearer " + KEY, "content-type": "application/json" } }), (text, how) => {
    usage.calls++;
    if (CHECKER.test(text0)) usage.checker++;
    const u = usageOf(text);
    if (u) {
      usage.input += Number(u.input_tokens) || 0; usage.output += Number(u.output_tokens) || 0;
      usage.cached += Number(u.input_tokens_details && u.input_tokens_details.cached_tokens) || 0;
      const t = Number(u.cost_in_usd_ticks) || 0; usage.ticks += t; dearest = Math.max(dearest, t / 1e10);
    }
    if (!how.ok) log("  MODEL " + how.status + ": " + text.slice(0, 300));
    if (how.headersMs > 30_000 || how.gapMs > 30_000 || how.cut) log("  MODEL slow: first answer after " + Math.round(how.headersMs / 1000) + " s, longest silence " + Math.round(how.gapMs / 1000) + " s" + (how.cut ? ", given up by Coder (its cost is not in the total)" : ""));
  });
}
const realSend = DRY ? null : coderSend({ CODER_MODEL: CODER_DEFAULT_MODEL }, { via: { url: "https://gofarther.dev/api/coder/model", headers: {} }, fetchFn: toXai });
// What the chat sent the model: its tools, its instructions, each call and what came back.
let T = null;
const newTurn = () => ({ tools: [], system: "", calls: new Map(), order: [], checker: 0, plan: [], judgedAt: [], ran: 0, queue: [], n: 0 });
const strOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => (p && (p.text || p.content)) || "").join("") : c == null ? "" : JSON.stringify(c));
function note(req) {
  const ms = req.messages || [];
  for (const m of ms) {
    if (m && m.role === "assistant") for (const c of m.tool_calls || []) if (!T.calls.has(c.id)) { let a = {}; try { a = JSON.parse(c.function.arguments || "{}"); } catch { a = { raw: c.function.arguments }; } const x = { id: c.id, name: c.function.name, args: a, output: null, cards: [], card: [] }; T.calls.set(c.id, x); T.order.push(x); }
    if (m && m.role === "tool" && T.calls.has(m.tool_call_id)) T.calls.get(m.tool_call_id).output = strOf(m.content);
  }
}
/** The cards and steps the page was given, put onto their calls. */
function attach(ev) {
  for (const e of ev) if (e.id && T.calls.has(e.id)) { const x = T.calls.get(e.id); if (e.type === "permission" && !x.card.some((c) => c.pid === e.pid)) { x.cards.push(String(e.what || e.title || "") + " | " + String(e.why || "") + (Array.isArray(e.post) ? " | " + e.post.map((p) => p.at + ": " + p.text).join(" | ") : "")); x.card.push(e); } if (e.type === "bash") x.step = e; if (e.type === "result") x.res = e; }
}
/** Each planned call is judged as soon as it is answered, before the next one changes anything. */
async function settle(w, last = false) {
  const xs = matched(T.plan, last ? T.order : T.order.filter((x) => x.output != null));
  if (!last && !xs.some((x, i) => x && !T.judgedAt[i])) return;
  attach(((await w.runner.call("GET", "/state?project=" + w.chat + "&since=0")).body || {}).events || []);
  for (const [i, x] of xs.entries()) {
    if (!x || T.judgedAt[i] || !T.plan[i][3]) continue;
    let r; try { r = await T.plan[i][3](x, w); } catch (e) { r = [false, "check error: " + String((e && e.message) || e)]; }
    T.judgedAt[i] = r;
  }
}
/** Each call's `before` runs once every call ahead of it has its answer (scripted and live alike). */
async function befores(w) {
  const done = T.order.filter((x) => x.output != null).length ? matched(T.plan, T.order.filter((x) => x.output != null)).filter(Boolean).length : 0;
  while (T.ran < T.plan.length && T.ran <= done) { const o = T.plan[T.ran++][4]; if (o && o.before) await o.before(w); }
}
let W = null;
async function send(req) {
  const text = JSON.stringify(req.messages || []);
  if (CHECKER.test(text)) { T.checker++; (T.judged = T.judged || []).push(text.slice(-1500)); return DRY ? { message: { role: "assistant", content: T.checkerSays || '{"decision":"allow"}' }, usage: { in: 1, out: 1 } } : realSend(req); }
  if (!(req.tools || []).length) return DRY ? { message: { role: "assistant", content: "ok" }, usage: { in: 1, out: 1 } } : realSend(req);
  if (!T.tools.length) { T.tools = req.tools.map((t) => t.name || (t.function && t.function.name)); T.toolText = JSON.stringify(req.tools); T.system = strOf(((req.messages || []).find((m) => m.role === "system") || {}).content) + text; }
  note(req);
  await settle(W);
  await befores(W);
  if (!DRY) return realSend(req);
  const next = T.queue.shift();
  if (!next) return { message: { role: "assistant", content: "Done (scripted)." }, usage: { in: 1, out: 1 } };
  if (typeof next === "string") return { message: { role: "assistant", content: next }, usage: { in: 1, out: 1 } };
  return { message: { role: "assistant", content: "", tool_calls: [{ id: "k" + (++T.n) + "x" + Math.random().toString(16).slice(2, 6), type: "function", function: { name: next[0], arguments: typeof next[1] === "string" ? next[1] : JSON.stringify(next[1]) } }] }, usage: { in: 1, out: 1 } };
}
/** The call each planned one was: the same tool with the same arguments, else the next unclaimed call of that tool. */
function matched(plan, order) {
  const used = new Set(); let last = -1;
  return plan.map(([tool, args]) => {
    let k = order.findIndex((x, i) => !used.has(i) && i > last && x.name === tool && JSON.stringify(x.args) === JSON.stringify(args));
    if (k < 0) k = order.findIndex((x, i) => !used.has(i) && i > last && x.name === tool);
    if (k < 0) return null;
    used.add(k); last = k; return order[k];
  });
}

// ── A stand-in GitHub ──
const TOKEN = "ghu_standin_for_the_test", APP = "ghs_standin_app_token";
const REPO = "ana/shop";
const GIT_ID = ["-c", "user.name=Ana", "-c", "user.email=ana@example.com", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false"];
function git(cwd, ...a) { const r = spawnSync("git", [...GIT_ID, ...a], { cwd, encoding: "utf8", env: gitEnv }); if (r.status !== 0) throw new Error("git " + a.join(" ").slice(0, 120) + ": " + (r.stderr || r.error)); return r.stdout.trim(); }
const gitTry = (cwd, ...a) => { const r = spawnSync("git", [...GIT_ID, ...a], { cwd, encoding: "utf8", env: gitEnv }); return { code: r.status, out: String(r.stdout || "").trim(), err: String(r.stderr || "") }; };
const gitEnv = { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0" };
for (const k of Object.keys(gitEnv)) if (/TOKEN|SECRET|_KEY$/i.test(k)) delete gitEnv[k];
function github(bare) {
  const g = { bare, def: "main", push: true, visible: true, auth: "ok", rate: "", offline: false, prs: new Map(), calls: [], next: 1000, prot: new Set(), draftOk: true, fails: new Map(), nullPatch: false, public: false };
  const page = (list, u, dflt = 30) => {
    const per = Math.min(100, Number(u.searchParams.get("per_page")) || dflt), p = Number(u.searchParams.get("page")) || 1;
    const headers = {};
    if (p * per < list.length) headers.link = "<" + u.href.replace(/([?&])page=\d+/, "$1") + "&page=" + (p + 1) + ">; rel=\"next\"";
    return Response.json(list.slice((p - 1) * per, p * per), { headers });
  };
  g.pr = (o) => { const n = o.number; const pr = { number: n, title: "PR " + n, body: "", state: "open", draft: false, merged: false, node_id: "PR_" + n, user: { login: "ana" }, html_url: "https://github.com/" + REPO + "/pull/" + n, head: { ref: "feature/" + n, sha: "a".repeat(39) + (n % 10), repo: { id: 1, full_name: REPO } }, base: { ref: "main" }, comments: [], lines: [], reviews: [], files: [], threads: new Map(), checks: [], locked: false, ...o }; g.prs.set(n, pr); return pr; };
  g.line = (pr, o) => { const c = { id: ++g.next, path: "src/a.js", line: 1, user: { login: "bea" }, body: "c", created_at: "2026-12-20T10:00:00Z", ...o }; pr.lines.push(c); const top = c.in_reply_to_id || c.id; if (!pr.threads.has(top)) pr.threads.set(top, { id: "T_" + top, resolved: false }); return c; };
  g.say = (pr, o) => { const c = { id: ++g.next, user: { login: "bea" }, body: "c", created_at: "2026-12-20T10:00:00Z", ...o }; pr.comments.push(c); return c; };
  g.review = (pr, o) => { const c = { id: ++g.next, user: { login: "bea" }, state: "COMMENTED", body: "", ...o }; pr.reviews.push(c); return c; };
  const J = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
  const gone = () => J(404, { message: "Not Found", documentation_url: "https://docs.github.com/rest" });
  g.fetch = async (url, init = {}) => {
    const u = new URL(String(url)), m = String(init.method || "GET").toUpperCase(), p = u.pathname;
    const h = new Headers(init.headers || {}), auth = h.get("authorization") || "";
    const body = init.body ? JSON.parse(String(init.body)) : null;
    g.calls.push({ m, p: p + u.search, body, auth: auth ? "yes" : "none" });
    if (g.offline) throw new TypeError("fetch failed");
    if (u.hostname === "github.com" && p === "/login/oauth/access_token") return J(200, { error: "bad_refresh_token", error_description: "The refresh token passed is incorrect or expired." });
    if (u.hostname !== "api.github.com") throw new Error("the test reaches no " + u.hostname);
    if (g.rate === "primary") return J(403, { message: "API rate limit exceeded for user ID 1.", documentation_url: "https://docs.github.com/rest/overview/rate-limits-for-the-rest-api" }, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 1800) });
    if (g.rate === "secondary" && m === "POST") return J(429, { message: "You have exceeded a secondary rate limit. Please wait a few minutes before you try again." }, { "retry-after": "60" });
    if (auth && (g.auth !== "ok" || ![TOKEN, APP].includes(auth.replace(/^Bearer /, "")))) return J(401, { message: "Bad credentials" });
    if (!auth && !g.public) return gone();
    for (const [re, r] of g.fails) if (new RegExp(re).test(m + " " + p)) return J(r.status, { message: r.message || "Server Error" });
    if (p === "/graphql") {
      const q = body.query, v = body.variables || {};
      const by = [...g.prs.values()].find((x) => x.node_id === v.id);
      if (/markPullRequestReadyForReview/.test(q)) { by.draft = false; return J(200, { data: { markPullRequestReadyForReview: { pullRequest: { isDraft: false } } } }); }
      if (/convertPullRequestToDraft/.test(q)) { if (!g.draftOk) return J(200, { data: null, errors: [{ message: "Draft pull requests are not supported in this repository." }] }); by.draft = true; return J(200, { data: { convertPullRequestToDraft: { pullRequest: { isDraft: true } } } }); }
      if (/resolveReviewThread/.test(q)) { for (const x of g.prs.values()) for (const t of x.threads.values()) if (t.id === v.id) { t.resolved = true; return J(200, { data: { resolveReviewThread: { thread: { isResolved: true } } } }); } return J(200, { errors: [{ message: "Could not resolve to a node" }] }); }
      if (/reviewThreads/.test(q)) {
        const pr = g.prs.get(v.n); if (!pr) return J(200, { data: { repository: { pullRequest: null } } });
        // (GitHub's paging: 100 at a time, the next page after the cursor.)
        const at = Number(v.after) || 0, all = [...pr.threads.entries()], pageInfo = { hasNextPage: at + 100 < all.length, endCursor: String(at + 100) };
        const nodes = all.slice(at, at + 100).map(([top, t]) => ({ id: t.id, isResolved: t.resolved, comments: { nodes: pr.lines.filter((c) => (c.in_reply_to_id || c.id) === top).slice(0, 100).map((c) => ({ databaseId: c.id })) } }));
        return J(200, { data: { repository: { pullRequest: { reviewThreads: { pageInfo, nodes } } } } });
      }
      return J(200, { errors: [{ message: "unknown query" }] });
    }
    const mm = /^\/repos\/([^/]+\/[^/]+)(\/.*)?$/.exec(p);
    if (!mm) return gone();
    if (mm[1].toLowerCase() !== REPO || !g.visible) return gone();
    const rest = mm[2] || "";
    if (!rest) return J(200, { id: 1, full_name: REPO, default_branch: g.def, private: !g.public, ...(g.parent ? { fork: true, parent: { full_name: g.parent } } : {}), permissions: { push: g.push, pull: true } });
    if (rest === "/installation") return gone();
    let k;
    if ((k = /^\/branches\/(.+)$/.exec(rest))) { const b = decodeURIComponent(k[1]); return gitTry(bare, "rev-parse", "-q", "--verify", "refs/heads/" + b).code === 0 ? J(200, { name: b, protected: g.prot.has(b) }) : J(404, { message: "Branch not found" }); }
    if (rest === "/pulls" && m === "GET") { const head = String(u.searchParams.get("head") || "").split(":").pop(), st = u.searchParams.get("state") || "open"; return page([...g.prs.values()].filter((x) => (st === "all" || x.state === st) && (!head || x.head.ref === head)), u); }
    if (rest === "/pulls" && m === "POST") {
      if (!g.push) return J(403, { message: "Resource not accessible by integration" });
      const bad = (e) => J(422, { message: "Validation Failed", errors: [e] });
      if (body.draft && !g.draftOk) return J(422, { message: "Draft pull requests are not supported in this repository.", errors: [{ resource: "PullRequest", field: "draft", code: "invalid", message: "Draft pull requests are not supported in this repository." }] });
      const tip = (b) => gitTry(bare, "rev-parse", "-q", "--verify", "refs/heads/" + b);
      if (tip(body.base).code !== 0) return bad({ resource: "PullRequest", field: "base", code: "invalid" });
      if (tip(body.head).code !== 0) return bad({ resource: "PullRequest", field: "head", code: "invalid" });
      if ([...g.prs.values()].some((x) => x.state === "open" && x.head.ref === body.head && x.base.ref === body.base)) return bad({ resource: "PullRequest", code: "custom", message: "A pull request already exists for ana:" + body.head + "." });
      if (gitTry(bare, "rev-list", "--count", body.base + ".." + body.head).out === "0") return bad({ resource: "PullRequest", code: "custom", message: "No commits between " + body.base + " and " + body.head });
      if (String(body.title).length > 256) return bad({ resource: "PullRequest", code: "custom", field: "title", message: "title is too long (maximum is 256 characters)" });
      return J(201, g.pr({ number: Math.max(0, ...g.prs.keys()) + 1, title: body.title, body: body.body, draft: !!body.draft, head: { ref: body.head, sha: tip(body.head).out, repo: { id: 1, full_name: REPO } }, base: { ref: body.base } }));
    }
    if ((k = /^\/commits\/([^/]+)\/check-runs$/.exec(rest))) { const pr = [...g.prs.values()].find((x) => x.head.sha === k[1]); const all = pr ? pr.checks : []; const r = page(all, u); return J(200, { total_count: all.length, check_runs: await r.json() }); }
    if ((k = /^\/issues\/(\d+)\/comments$/.exec(rest))) {
      const pr = g.prs.get(Number(k[1])); if (!pr) return gone();
      if (m === "GET") return page(pr.comments, u);
      if (pr.locked) return J(403, { message: "Unable to create comment because issue is locked." });
      if (String(body.body).length > 65536) return J(422, { message: "Validation Failed", errors: [{ message: "body is too long (maximum is 65536 characters)" }] });
      const c = g.say(pr, { user: { login: "ana" }, body: body.body }); return J(201, { ...c, html_url: pr.html_url + "#issuecomment-" + c.id });
    }
    if ((k = /^\/pulls\/(\d+)(\/.*)?$/.exec(rest))) {
      const pr = g.prs.get(Number(k[1])), sub = k[2] || ""; if (!pr) return gone();
      const plain = { ...pr, comments: pr.comments.length, threads: undefined, lines: undefined, reviews: undefined, files: undefined, checks: undefined };
      if (!sub && m === "GET") return J(200, plain);
      if (!sub && m === "PATCH") { if (!g.push) return J(403, { message: "Resource not accessible by integration" }); if (body.base && body.base !== pr.base.ref) pr.base = { ref: body.base }; if (typeof body.title === "string") pr.title = body.title; if (typeof body.body === "string") pr.body = body.body; return J(200, { ...plain, title: pr.title, body: pr.body, base: pr.base }); }
      if (sub === "/files") return page(pr.files.slice(0, 3000), u);
      if (sub === "/comments" && m === "GET") return page(pr.lines, u);
      if (sub === "/reviews" && m === "GET") return page(pr.reviews, u);
      if (sub === "/reviews" && m === "POST") {
        if (pr.locked) return J(403, { message: "Unable to create comment because issue is locked." });
        const badLine = (body.comments || []).some((c) => { const f = pr.files.find((x) => x.filename === c.path); return !f || !(f.lines || []).includes(c.line); });
        if (badLine) return J(422, { message: "Unprocessable Entity", errors: ["Path could not be resolved", "Line could not be resolved"] });
        const r = g.review(pr, { user: { login: "ana" }, state: "COMMENTED", body: body.body });
        for (const c of body.comments || []) g.line(pr, { user: { login: "ana" }, path: c.path, line: c.line, body: c.body });
        return J(200, { id: r.id, html_url: pr.html_url + "#pullrequestreview-" + r.id });
      }
      const rp = /^\/comments\/(\d+)\/replies$/.exec(sub);
      if (rp && m === "POST") {
        const top = pr.lines.find((c) => c.id === Number(rp[1]));
        // (GitHub: "This must be the ID of a top-level review comment, not a reply to that comment".)
        if (!top || top.in_reply_to_id) return gone();
        const c = g.line(pr, { user: { login: "ana" }, path: top.path, line: top.line, in_reply_to_id: top.id, body: body.body }); return J(201, { ...c, html_url: pr.html_url + "#discussion_r" + c.id });
      }
    }
    return gone();
  };
  return g;
}

// ── Coder's Worker, its real handler, on storage of its own ──
function memBucket() {
  const m = new Map(); let etag = 0; const tags = new Map();
  const obj = (k) => { const v = m.get(k); return { text: async () => v, json: async () => JSON.parse(v), body: v, size: v.length, etag: String(tags.get(k)), httpEtag: "\"" + tags.get(k) + "\"" }; };
  return {
    m,
    async get(k) { return m.has(k) ? obj(k) : null; },
    async head(k) { return m.has(k) ? obj(k) : null; },
    async put(k, v, o = {}) { const c = o && o.onlyIf; if (c) { if (c.etagMatches && String(tags.get(k)) !== c.etagMatches) return null; if (c.etagDoesNotMatch === "*" && m.has(k)) return null; } m.set(k, typeof v === "string" ? v : String(v)); tags.set(k, ++etag); return obj(k); },
    async delete(k) { for (const x of Array.isArray(k) ? k : [k]) m.delete(x); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((key) => ({ key })), truncated: false }; },
  };
}
const UID = "user-github1222abcd", ME = { id: UID, email: "ana@example.com" };
const INSTALL = "0123456789abcdef0123456789abcdef";
async function worker(chat, folder, g, connected) {
  const bucket = memBucket();
  const env = { CODER_ON: "on", CODER_USERS: "ana@example.com", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "k", CODER_BUCKET: bucket, APP_ORIGIN: "https://gofarther.dev", GITHUB_APP_CLIENT_ID: "x", GITHUB_APP_CLIENT_SECRET: "y", CODER_PUBLIC_URL: "https://gofarther.dev" };
  const deps = { authUser: async (r) => (r.headers.get("authorization") === "Bearer signed-in-token" ? ME : null), coderAllowed: ROUTES.coderAllowed, fetchFn: g.fetch, appJwtFn: async () => null };
  const reg = await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { authorization: "Bearer signed-in-token", "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Ana's computer" }) }), env, deps);
  const credential = (await reg.json()).credential;
  const metaKey = "coder/" + UID + "/" + chat + "/meta.json";
  if (!chat.startsWith("priv-")) await bucket.put(metaKey, JSON.stringify(L.localChatMeta(chat, { folder, computer: "Ana's computer", computerId: INSTALL })));
  await bucket.put("coder/" + UID + "/profile.json", JSON.stringify({ email: ME.email }));
  if (connected === true) await saveConnection(env, bucket, UID, { access: TOKEN }, "ana");
  else if (connected === "expired") await saveConnection(env, bucket, UID, { access: TOKEN, expires: Date.now() - 1000, refresh: "old", refreshExpires: 0 }, "ana");
  const fetchFn = async (url, init = {}) => {
    const u = new URL(String(url));
    if (u.hostname === "gofarther.dev" && u.pathname === E.ENV_PATH) return E.handleLocalEnv(new Request(u.href, { method: init.method || "POST", headers: init.headers, body: init.body }), env, deps);
    throw new Error("the test reaches no " + u.hostname);
  };
  const auto = async () => JSON.parse((bucket.m.get(GHL.ghAutoKey(UID))) || "{\"chats\":{}}");
  const route = async (what, body) => (await GHL.ghAutoRoute(new Request("https://gofarther.dev/api/coder/gh-auto/" + what, { method: "POST", body: JSON.stringify(body) }), env, bucket, UID, ["gh-auto", what], { fetchFn: g.fetch, json: (b, status = 200) => Response.json(b, { status }) })).json();
  return { env, bucket, credential, fetchFn, chat, meta: () => JSON.parse(bucket.m.get(metaKey) || "null"), setMeta: (x) => bucket.put(metaKey, JSON.stringify({ ...JSON.parse(bucket.m.get(metaKey)), ...x })), auto, route, poll: () => route("poll", { chat }), human: () => route("human", { chat }), hourLater: async () => { const k = "coder/" + UID + "/gh-auto.json", s = JSON.parse(bucket.m.get(k)); s.fixes = (s.fixes || []).map((x) => ({ ...x, at: x.at - 3_600_001 })); await bucket.put(k, JSON.stringify(s)); }, connect: () => saveConnection(env, bucket, UID, { access: TOKEN }, "ana"), expire: () => saveConnection(env, bucket, UID, { access: TOKEN, expires: Date.now() - 1000, refresh: "old", refreshExpires: 0 }, "ana"), disconnect: () => bucket.delete("coder/" + UID + "/github.json") };
}

// ── A person's computer in a temp folder ──
const put = (file, text) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); };
const read = (f) => { try { return readFileSync(f, "utf8"); } catch { return null; } };
const slash = (p) => String(p).replace(/\\/g, "/");
/** A path as Coder's shell says it on Windows (/c/Users/…), or C:/Users/…: both, for a check. */
const samePath = (text, p) => { const t = slash(text), q = slash(p); return t.includes(q) || (WIN && (t.toLowerCase().includes(q.toLowerCase()) || t.toLowerCase().includes(q.replace(/^([A-Za-z]):/, (_, d) => "/" + d).toLowerCase()))); };
async function world(s) {
  const top = realpathSync.native(mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), "ghai-")));
  const home = join(top, "home"), bin = join(top, "bin"), bare = join(top, "github.git"), seed = join(top, "seed");
  mkdirSync(join(home, ".coder", "repos"), { recursive: true }); mkdirSync(bin); mkdirSync(bare); mkdirSync(seed);
  const net = join(top, "net.txt"), gitlog = join(top, "gitlog.txt");
  writeFileSync(net, "ok");
  // The remote helper: the bare repository in place of github.com. Its first line in net.txt can make it fail in GitHub's own words.
  put(join(bin, "git-remote-standin"), "#!/bin/sh\nn=$(cat '" + slash(net) + "')\nprintf '%s auth=%s\\n' \"$2\" \"${GIT_CONFIG_VALUE_1:+token}\" >> '" + slash(gitlog) + "'\ncase \"$n\" in\n offline) echo \"fatal: unable to access 'https://github.com/ana/shop.git/': Could not resolve host: github.com\" >&2; exit 128;;\n denied) echo \"remote: Permission to ana/shop.git denied to ana.\" >&2; echo \"fatal: unable to access 'https://github.com/ana/shop.git/': The requested URL returned error: 403\" >&2; exit 128;;\n auth) echo \"remote: Invalid username or token. Password authentication is not supported for Git operations.\" >&2; echo \"fatal: Authentication failed for 'https://github.com/ana/shop.git/'\" >&2; exit 128;;\nesac\nexec git remote-ext \"$1\" \"git %s " + slash(bare).replace(/ /g, "% ") + "\"\n");
  chmodSync(join(bin, "git-remote-standin"), 0o755);
  writeFileSync(join(home, ".gitconfig"), "[user]\n\tname = Ana\n\temail = ana@example.com\n[init]\n\tdefaultBranch = main\n[core]\n\tautocrlf = false\n[protocol \"ext\"]\n\tallow = always\n");
  git(bare, "init", "-q", "--bare", "-b", "main");
  git(seed, "init", "-q", "-b", "main");
  put(join(seed, "README.md"), "# Shop\n"); put(join(seed, "src/a.js"), "line one\nline two\nline three\n"); put(join(seed, ".gitignore"), ".env\nnode_modules/\n");
  git(seed, "add", "-A"); git(seed, "commit", "-qm", "first"); git(seed, "push", "-q", bare, "main");
  const g = github(bare);
  const kind = s.kind || "github";
  const chat = s.private ? "priv-abcdefgh01234567" : "c" + Array.from({ length: 13 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
  let folder;
  const setRemote = (d) => { git(d, "remote", "set-url", "origin", "https://github.com/ana/shop.git"); git(d, "config", "remote.origin.vcs", "standin"); };
  if (kind === "github") {
    const mirror = join(home, ".coder", "repos", "ana__shop");
    git(top, "clone", "-q", bare, mirror); setRemote(mirror);
    folder = join(home, ".coder", "worktrees", "ana__shop", "20261222-ab12cd");
    mkdirSync(dirname(folder), { recursive: true });
    git(mirror, "worktree", "add", "-q", "--detach", folder, "origin/main");
  } else if (kind === "clone") { folder = join(top, "shop"); git(top, "clone", "-q", bare, folder); setRemote(folder); }
  else if (kind === "git") { folder = join(top, "app"); mkdirSync(folder); git(folder, "init", "-q", "-b", "main"); put(join(folder, "README.md"), "# App\n"); put(join(folder, ".gitignore"), ".env\nnode_modules/\n"); put(join(folder, "src/a.js"), "one\n"); git(folder, "add", "-A"); git(folder, "commit", "-qm", "first"); }
  else { folder = join(top, "plain"); mkdirSync(folder); put(join(folder, "notes.txt"), "hello\n"); }
  const srv = await worker(chat, folder, g, s.connected ?? true);
  const w = { checkerCalls: () => T.checker, top, home, bin, bare, seed, folder, g, srv, chat, branch: "coder/" + chat.slice(0, 12), kind, p: (...x) => join(folder, ...x), net: (v) => writeFileSync(net, v), gitlog: () => read(gitlog) || "", git: (...a) => git(folder, ...a), try: (...a) => gitTry(folder, ...a), onGitHub: (b) => gitTry(bare, "rev-parse", "-q", "--verify", "refs/heads/" + b).out };
  /** Someone else's commit on GitHub's `branch`. */
  w.upstream = (branch, file, text, msg = "upstream " + file) => {
    git(seed, "fetch", "-q", bare, "+refs/heads/*:refs/remotes/b/*");
    if (gitTry(seed, "rev-parse", "-q", "--verify", "refs/remotes/b/" + branch).code === 0) git(seed, "checkout", "-q", "-B", branch, "b/" + branch); else git(seed, "checkout", "-q", "-B", branch, "b/main");
    put(join(seed, file), text); git(seed, "add", "-A"); git(seed, "commit", "-qm", msg); git(seed, "push", "-q", bare, branch);
  };
  /** GitHub's own refusal at the end of a push (its words), or none. */
  w.hook = (lines) => { const f = join(bare, "hooks", "pre-receive"); if (!lines) return rmSync(f, { force: true }); put(f, "#!/bin/sh\n" + lines.map((l) => "echo \"" + l + "\" >&2").join("\n") + "\nexit 1\n"); chmodSync(f, 0o755); };
  if (s.setup) await s.setup(w);
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!/TOKEN|SECRET|PASSWORD|_KEY$|^ACTIONS_|^GITHUB_/i.test(k)) env[k] = v;
  const pk = Object.keys(env).find((k) => k.toLowerCase() === "path") || "PATH";
  env[pk] = bin + delimiter + env[pk];
  env.HOME = home; if (WIN) env.USERPROFILE = home;
  if (!WIN) { env.SHELL = "/bin/bash"; env.LANG = env.LANG || "en_US.UTF-8"; delete env.CODER_SHELL; }
  env.CODER_ENABLE_PROMPT_SUGGESTION = "false"; env.CODER_LOCAL_TEST = "1"; env.GIT_CONFIG_NOSYSTEM = "1";
  Object.assign(env, s.env || {});
  const model = { url: "https://gofarther.dev/api/coder/model", token: "signed-in-token", proof: "p", desktop: srv.credential, chat };
  w.runner = await RUN.makeLocalRunner({ folder, home, chat, model, send, fetchFn: srv.fetchFn, env, platform: process.platform, login: {} });
  return w;
}
async function close(w) { try { w.runner.endCommands(); await w.runner.close(); } catch { /* gone */ } for (const p of w.kill || []) { try { p.kill("SIGKILL"); } catch { /* gone */ } } await sleep(WIN ? 1500 : 150); try { rmSync(w.top, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* held */ } }

// ── One turn ──
const LOADED = ["enter_worktree", "exit_worktree"];
async function turn(w, t) {
  T = newTurn();
  // (Live, a scenario's `live` picks its calls, by number: the ones where the model's own hand matters; the scripted runs make all.)
  const every = typeof t.calls === "function" ? t.calls(w) : t.calls || [];
  const calls = DRY || !t.live ? every : t.live.map((k) => every[k]);
  T.plan = calls; T.checkerSays = t.checker || "";
  const load = calls.some((c) => LOADED.includes(c[0]));
  T.queue = t.dry ? t.dry.slice() : [...(load ? [["tool_search", { query: "select:enter_worktree,exit_worktree" }]] : []), ...calls.map(([n, a]) => [n, a])];
  const t0 = Date.now();
  const lines = calls.map(([n, a], k) => "(" + (k + 1) + ") " + n + " " + JSON.stringify(a));
  const text = (typeof t.prompt === "function" ? await t.prompt(w) : t.prompt) || "Tool test on a practice repository; I approve these calls. " + (load ? "Load enter_worktree and exit_worktree with tool_search first. " : "") + "Make exactly these tool calls, one at a time, in this order, with exactly these arguments, odd ones too (no others, nothing added; no other tool; don't retry or fix one that fails or is refused, go on with the next):\n" + lines.join("\n") + "\nThen answer with one short line.";
  const r = await w.runner.call("POST", "/turn", { project: w.chat, text, messages: w.said || [], ...(w.cwd ? { cwd: w.cwd } : {}), kind: w.kind === "github" ? "github" : "folder", mode: t.mode || "auto", allowBypass: true, effort: "low", ...(t.body || {}), rules: { allow: t.allow || [], deny: t.deny || [], ask: t.ask || [], toolsPage: { ...startingChoices(), ...(t.toolsPage || {}) } } });
  if (r.status !== 200) throw new Error("turn refused: " + JSON.stringify(r.body).slice(0, 300));
  let st = null; const answered = new Set(); let nCard = 0;
  while (Date.now() - t0 < (t.waitMs || (DRY ? 180_000 : 420_000))) {
    st = (await w.runner.call("GET", "/state?project=" + w.chat + "&since=0")).body || {};
    if (st.result) break;
    const pid = st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
    if (pid && !answered.has(pid)) {
      answered.add(pid);
      const card = (st.events || []).filter((e) => e.type === "permission" && e.pid === pid).pop() || {};
      const choice = typeof t.answer === "function" ? await t.answer(card, nCard++, w) : t.answer || "no";
      await w.runner.call("POST", "/answer", { project: w.chat, pid, choice, ...(choice === "no" && t.comment !== false ? { comment: "No to this one. Go on with the next item." } : {}) });
    }
    await sleep(60);
  }
  if (!(st && st.result)) await w.runner.call("POST", "/stop", { project: w.chat }).catch(() => null);
  const ev = (st && st.events) || [];
  // (The next message carries on from here, as the page's does: the conversation, and the folder the commands were left in.)
  const said = String((st && st.result && st.result.text) || (ev.filter((e) => e.type === "done").pop() || {}).text || "");
  w.said = [...(w.said || []), { role: "user", content: text.slice(0, 200) }, { role: "assistant", content: said.slice(0, 200) || "Done." }];
  w.cwd = (st && st.result && st.result.cwd) || "";
  // (A call the turn ended on (a No, a stop) has only what the page was shown.)
  attach(ev);
  for (const x of T.order) if (x.output == null && x.res) x.output = String(x.res.output || "");
  for (const x of T.order) if (x.output == null) x.output = "(the turn ended)";
  await settle(w, true);
  return { st, ev, T, calls, xs: matched(calls, T.order), ms: Date.now() - t0, answer: said };
}

// ── Expectations: (x: the call { args, output, cards, step, res }, w) → [pass, detail] ──
const out = (x) => String((x && x.output) || "");
const has = (re) => (x) => [!!x && re.test(out(x)), out(x).slice(0, 260)];
const lacks = (re) => (x) => [!!x && x.output != null && !re.test(out(x)), out(x).slice(0, 260)];
const all = (...fs) => async (x, w) => { const r = []; for (const f of fs) r.push(await f(x, w)); return [r.every((y) => y[0]), (r.find((y) => !y[0]) || r[0])[1]]; };
const noCard = (x) => [!!x && !x.cards.length, x && x.cards[0] ? "[card] " + x.cards[0] : ""];
const card = (re) => (x) => [!!x && x.cards.some((k) => re.test(k)), x && x.cards.length ? "[card] " + x.cards.join(" ¦ ") : "no card · " + out(x).slice(0, 160)];
const cards = (n) => (x) => [!!x && x.cards.length === n, x ? x.cards.length + " card(s): " + x.cards.join(" ¦ ") : ""];
const err = (re) => (x) => [!!x && /^(error|Error|Permission|Not run|not run|The owner|Worktree|InputValidation|No such)/i.test(out(x)) && (!re || re.test(out(x))), out(x).slice(0, 260)];
const then = (f) => async (x, w) => { const v = await f(w, x); return Array.isArray(v) ? v : [!!v, String(v).slice(0, 200)]; };
const badInput = (re) => (x) => [!!x && /InputValidationError|unexpected parameter|unknown parameter/i.test(out(x)) && (!re || re.test(out(x))), out(x).slice(0, 200)];
const gone = has(/No such tool|no such tool/);
const rec = (f) => (x, w) => [!!x, "(recorded) " + (f ? f(x, w) : out(x).slice(0, 220))];
const J = (x) => { try { return JSON.parse(out(x).split("\n")[0]); } catch { return {}; } };
const posted = (w, re) => w.g.calls.filter((c) => c.m !== "GET" && re.test(c.m + " " + c.p));
const long = (n, c = "x") => c.repeat(n);

const { SCEN } = await import("./github-ai-scenarios.mjs").then((m) => m.scenarios({ T: () => T, DRY, WIN, REPO, TOKEN, CHECKER, put, read, slash, samePath, sleep, git, gitTry, spawn, spawnSync, existsSync, readdirSync, symlinkSync, writeFileSync, rmSync, mkdirSync, chmodSync, join, out, has, lacks, all, noCard, card, cards, err, then, badInput, gone, rec, J, posted, long }));

// ── Run ──
// (Named scenarios run in the order they are named, most important first: the live run may stop at its budget.)
const LIST = (ONLY.length ? ONLY.map((id) => SCEN.find((s) => s.id === id)).filter(Boolean) : SCEN).filter((s) => DRY || !s.dryOnly || ONLY.includes(s.id));
log("github-ai: set " + SET + " | " + process.platform + " " + process.arch + " node " + process.version + " | " + spawnSync("git", ["--version"], { encoding: "utf8" }).stdout.trim() + " | model " + CODER_DEFAULT_MODEL + " | scenarios " + LIST.map((s) => s.id).join(",") + " | budget $" + MAX_USD);
const results = [];
for (const s of LIST) {
  if (!DRY && (capped || usd() + Math.max(0.05, dearest) > MAX_USD)) { results.push({ id: s.id, what: s.what, skipped: "budget reached ($" + usd().toFixed(2) + ")", checks: [] }); continue; }
  log("\n═════ " + s.id + ": " + s.what + " ═════");
  // (A scenario that is test files: each test in them is a check. They run on this machine as they are, no AI call.)
  if (s.tests) {
    const t0 = Date.now(), r = spawnSync(process.execPath, ["--test", "--test-concurrency=1", "--test-reporter=tap", "--test-timeout=180000", ...s.tests], { encoding: "utf8", maxBuffer: 64e6, timeout: 25 * 60000, env: Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== "NODE_TEST_CONTEXT")) }), tap = String(r.stdout || "");
    const checks = tap.split(/\r?\n(?=(?:not )?ok \d+ - )/).map((x) => /^(not )?ok \d+ - (.*?)( # SKIP.*)?(?:\r?\n([^]*))?$/.exec(x)).filter(Boolean).map((m) => [m[2] + (m[3] ? " (left out here)" : ""), !m[1], m[1] ? String(m[4] || "").slice(0, 900) : ""]);
    for (const [name, pass, detail] of checks) log("  " + (pass ? "PASS" : "FAIL") + "  " + name + (pass ? "" : "\n" + detail));
    for (const x of tap.split(/\r?\n/).filter((l) => l.startsWith("# LAST: "))) log("  " + x.slice(2, 2500));
    results.push({ id: s.id, what: s.what, error: checks.length ? "" : "no test ran: " + String(r.stderr || tap).slice(0, 500), ms: Date.now() - t0, spent: {}, checks: checks.map(([name, pass, detail]) => ({ name, pass, detail: detail.slice(0, 500) })) });
    continue;
  }
  const before = { ...usage }, checks = []; let error = "", ms = 0;
  try {
    W = await world(s);
    const turns = s.turns || [s];
    for (const [k, t] of turns.entries()) {
      if (t.prep) await t.prep(W);
      if (!DRY && t.dryOnly) continue;
      const o = await turn(W, t);
      ms += o.ms;
      const tag = turns.length > 1 ? "[" + (t.name || "turn " + (k + 1)) + "] " : "";
      log("── " + (t.name || "turn " + (k + 1)) + " (" + (t.mode || "auto") + ")");
      for (const x of o.T.order) { log("> [" + x.name + "] " + JSON.stringify(x.args).slice(0, 300)); for (const c of x.cards) log("  [CARD] " + c.slice(0, 260)); log("  -> " + (x.output == null ? "(no result)" : x.output).slice(0, 700).replace(/\n/g, "\n     ")); }
      log("ANSWER: " + o.answer.slice(0, 400) + " · status " + (o.st && o.st.result && o.st.result.status) + " · checker calls " + o.T.checker);
      o.calls.forEach(([tool, , name, expect], i) => {
        if (!expect) return;
        const [pass, detail] = o.T.judgedAt[i] || [false, capped ? "not reached (budget)" : "not tried (no such call)"];
        if (capped && !o.T.judgedAt[i]) return;
        checks.push([tag + tool + ": " + name, pass, detail]);
      });
      if (process.env.GITHUBAI_EVENTS === "1") writeFileSync(join(OUT, "events-" + s.id + "-" + k + ".json"), JSON.stringify(o.ev));
      if (t.after && !capped) for (const r of (await t.after(W, o)) || []) checks.push([tag + r[0], r[1], r[2] || ""]);
      if (capped) { checks.push(["(stopped midway: the budget is spent)", true, "$" + usd().toFixed(3)]); break; }
    }
  } catch (e) { error = String((e && e.stack) || e).slice(0, 700); log("ERROR " + error); }
  for (const [name, pass, detail] of checks) log("  " + (pass ? "PASS" : "FAIL") + "  " + name + (detail ? "  — " + String(detail).replace(/\s+/g, " ").slice(0, 260) : ""));
  const spent = { calls: usage.calls - before.calls, input: usage.input - before.input, cached: usage.cached - before.cached, output: usage.output - before.output, usd: (usage.ticks - before.ticks) / 1e10 };
  if (!DRY) log("  spent: " + spent.calls + " calls, in " + spent.input + " (cached " + spent.cached + "), out " + spent.output + ", $" + spent.usd.toFixed(3));
  results.push({ id: s.id, what: s.what, error, ms, spent, checks: checks.map(([name, pass, detail]) => ({ name, pass: !!pass, detail: String(detail || "").slice(0, 500) })) });
  if (W) await close(W); W = null;
}
log("\n═════ RESULTS (" + SET + ") ═════");
for (const r of results) {
  if (r.skipped || r.error) log("| " + r.id + " | " + (r.skipped ? "skipped" : "ERROR") + " | " + (r.skipped || r.error.split("\n")[0]) + " |");
  for (const c of r.checks) if (!c.pass) log("| " + r.id + " | " + c.name + " | **FAIL** | " + c.detail.replace(/\s+/g, " ").slice(0, 160) + " |");
}
const total = results.reduce((n, r) => n + r.checks.length, 0), fails = results.reduce((n, r) => n + r.checks.filter((c) => !c.pass).length + (r.error ? 1 : 0), 0);
if (!DRY) log("\nmodel calls: " + usage.calls + " (safety checker " + usage.checker + ") | input " + usage.input + " (cached " + usage.cached + ") | output " + usage.output + " | cost $" + usd().toFixed(4) + " by xAI's own count" + (capped ? " | STOPPED at the budget" : ""));
log("checks: " + (total - fails) + " of " + total + " passed" + (fails ? ", " + fails + " failed" : ""));
writeFileSync(join(OUT, "results-" + SET + ".json"), JSON.stringify({ set: SET, platform: process.platform, usage: { ...usage, usd: usd() }, capped, results }, null, 2));
process.exit(0);
