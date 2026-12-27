// CODER'S ALERTS IN A RIG (2026-12-27): the real Worker, host and machine service, GitHub's stand-in with repositories and an installation, the
// alerts' database on a real SQLite, a connector, and an AI that answers from `r.ai`. No network, no paid call.
import { ghRig, REPO } from "./github-stand-in.mjs";
import { handleLive, LIVE_PATH } from "../../src/coder-live.mjs";
import { d1 } from "./d1.mjs";
import { sleep } from "./cloud-rig.mjs";
import { alertsMinute } from "../../worker.js";
import { readNews } from "../../src/coder-push.mjs";
import { CODER_ENDPOINT } from "../../container/coder-model.mjs";
import { alertsClock } from "../../src/alerts-clock.mjs";
import { handleCoder } from "../../src/coder-routes.mjs";
export { REPO };
export const LINEAR = "https://linear.example/mcp";
const T = (name, more = {}) => ({ name, readOnly: true, inputSchema: { type: "object", properties: { limit: { type: "string" } }, required: [] }, ...more });
export const LIN = (more = {}) => ({ id: "c1", name: "Linear", url: LINEAR, at: 1, status: "ok", tools: [T("list_issues"), T("save_issue", { readOnly: false })], ...more });
export async function alertsRig({ repos = [REPO, "ana/site"], db = true, ...o } = {}) {
  const r = await ghRig({ live: (rig) => async (u, q) => (new URL(String(u)).pathname === LIVE_PATH ? handleLive(new Request(String(u), q), rig.env, { fetchFn: rig.deps.fetchFn }) : new Response("{}", { status: 404 })), ...o }); r.env.XAI_API_KEY = "test-only"; r.env.GITHUB_APP_SLUG = "gofarther-coder"; if (db) r.env.ALERTS_DB = r.db = d1();
  const api = r.g.api, json = (d) => new Response(JSON.stringify(d), { headers: { "content-type": "application/json" } });
  r.repos = repos; r.reads = []; r.calls1 = []; r.items = [];
  // (What the AI is asked, by what its first words are: read (an alert's words), event, look (a list), repo, met (a job's end).)
  r.ai = { read: () => ({ connector: "github", events: ["pull_request.opened"], also: [], condition: "", when: "a pull request is opened", repos: [], question: "" }), event: () => ({ so: true, notify: false, what: "It happened" }), look: () => ({ so: false }), repo: () => ({ repo: "" }), met: () => ({ so: true }) };
  const kind = (s) => (/^A person wrote what an alert must do/.test(s) ? "read" : /^You check one alert for a person\. Something just/.test(s) ? "event" : /^You check one alert/.test(s) ? "look" : /^You choose which one of a person's repos/.test(s) ? "repo" : /^A person's alert did its work/.test(s) ? "met" : "other");
  const base = r.deps.fetchFn;
  r.deps.fetchFn = async (u, init = {}) => {
    u = String(u);
    if (u === CODER_ENDPOINT) { const q = JSON.parse(init.body), k = kind(q.input[0].content); r.reads.push({ k, user: q.input[1].content, system: q.input[0].content, tools: q.tools }); const a = await (r.ai[k] || (() => ({})))(q.input[1].content); return a instanceof Response ? a : json({ output: [{ content: [{ type: "output_text", text: JSON.stringify(a) }] }] }); }
    if (u === LINEAR) {
      const m = init.body ? JSON.parse(init.body) : null; if (!m) return new Response(null, { status: 405 }); const out = (result) => json({ jsonrpc: "2.0", id: m.id, result });
      if (m.method === "initialize") return out({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "x", version: "1" } });
      if (m.method === "tools/call") { r.calls1.push(m.params); return out({ content: [{ type: "text", text: JSON.stringify({ issues: r.items }) }] }); }
      return new Response(null, { status: m.id === undefined ? 202 : 404 });
    }
    if (u.startsWith("https://api.github.com/user/installations")) { if (r.g.down) throw new Error("away"); const p = u.slice(22).split("?")[0]; return p === "/user/installations" ? json({ total_count: 1, installations: [{ id: 42 }] }) : json({ total_count: r.repos.length, repositories: r.repos.map((x) => ({ full_name: x, default_branch: "main" })) }); }
    if (u.startsWith("https://api.github.com/repos/ana/site") && !r.g.down) return /\/repos\/ana\/site$/.test(u.split("?")[0]) ? json({ id: 78, full_name: "ana/site", default_branch: "main", permissions: { push: true } }) : new Response("{}", { status: 404 });
    return base(u, init);
  };
  void api;
  r.apps = (l) => r.bucket.put("connectors/u1.json", JSON.stringify(l));
  r.sched = (body, user) => r.json("schedules", body ? { method: "POST", body, user } : { user });
  r.make = (o1 = {}, user) => r.sched({ createAlert: { instructions: "When a pull request is opened, review it.", connectors: "all", ...o1 } }, user);
  r.alerts = async (user) => (await r.sched(null, user)).alerts;
  r.told = async (uid = "u1") => (await readNews(r.bucket, uid)).news.map((n) => ({ title: n.title, body: n.body, chat: n.id }));
  r.minute = (now = Date.now()) => alertsClock(r.env, { coder: (q, who) => handleCoder(q, r.env, {}, { ...r.deps, authUser: async () => who }), fetchFn: r.deps.fetchFn, mates: null, coders: (x) => ["me@x.y", "two@x.y"].includes(x.email) }, now);
  r.due = () => r.db.sql.prepare("UPDATE alerts SET next = 1 WHERE next IS NOT NULL").run();
  r.opened = (o1 = {}) => ({ action: "opened", pull_request: { ...r.g.prs[5], labels: [], ...o1 } });
  r.prompts = () => r.seen.flatMap((q) => q.messages).filter((m) => m.role === "user").map((m) => String(m.content));
  r.chats = () => r.keys("/meta.json").map((k) => r.bucket.read(k)).filter((m) => m && m.auto === "schedule");
  r.starts = () => r.keys("coder/github-jobs/").map((k) => r.bucket.read(k));
  await r.go("schedules");
  return r;
}
export { sleep, alertsMinute };
