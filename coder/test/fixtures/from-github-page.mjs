// FROM GITHUB OVER THE REAL ROUTES, FOR PAGE TESTS (2026-12-27): the Worker's own code, a made-up GitHub (from-github-fakes.mjs) and the page asking
// it. No network. Used by from-github-page-1227.test.mjs.
import { handleCoder } from "../../src/coder-routes.mjs";
import { saveConnection } from "../../src/coder-github.mjs";
import { open, done } from "./mate-skills-open.mjs";
import { hub, plugin, skill, sha, FULL } from "../from-github-fakes.mjs";
export { done, plugin, skill, sha, FULL };
/** What every plugin of our own list holds here: no name of its own, so it goes by the list's. */
export const OURS = { ...FULL, ".claude-plugin/plugin.json": JSON.stringify({ version: "1.0.0", description: "x" }) };
const SITE = "https://gofarther.test";
const j = (v, s = 200) => new Response(JSON.stringify(v), { status: s, headers: { "content-type": "application/json" } });
/** Storage in memory that keeps bytes as they are. */
export function bucketOf() {
  const m = new Map(); let n = 0; const of = (k) => { const x = m.get(k); return { text: async () => (typeof x.v === "string" ? x.v : Buffer.from(x.v).toString()), json: async () => JSON.parse(typeof x.v === "string" ? x.v : Buffer.from(x.v).toString()), arrayBuffer: async () => (typeof x.v === "string" ? new TextEncoder().encode(x.v) : new Uint8Array(x.v)).buffer, etag: x.e, httpEtag: '"' + x.e + '"', size: x.v.length }; };
  return { m, async get(k) { return m.has(k) ? of(k) : null; }, async head(k) { return m.has(k) ? of(k) : null; },
    async put(k, v, o) { const c = o && o.onlyIf, at = c && c.get && c.get("if-match"); if (c && c.get && ((at && at !== '"' + (m.get(k) || {}).e + '"') || (c.get("if-none-match") === "*" && m.has(k)))) return null; m.set(k, { v: typeof v === "string" ? v : new Uint8Array(v), e: "e" + ++n }); return of(k); },
    async delete(k) { for (const x of [].concat(k)) m.delete(x); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
}
/** `have`: links installed before the page opens. `repos`: what the person's GitHub shows; null: not connected. `our`: what is behind every plugin of our own list. */
export async function fromGithub({ repos = null, have = [], bucket = bucketOf(), at = "/plugins", before = null, our = OURS, ...o } = {}) {
  const g = hub(), env = { CODER_ON: "on", CODER_USERS: "ana@test.dev", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: bucket, CODER_PUBLIC_URL: SITE, APP_ORIGIN: SITE, GITHUB_APP_ID: "1", GITHUB_APP_CLIENT_ID: "c", GITHUB_APP_CLIENT_SECRET: "s", GITHUB_APP_SLUG: "go-farther" };
  g.repo("acme/kit", { files: FULL, sha: sha("a") });
  g.repo("acme/three", { files: { ".claude-plugin/marketplace.json": JSON.stringify({ name: "acme", owner: { name: "Acme" }, plugins: [["release-notes", "Write release notes from your commits."], ["api-docs", "Keep your API docs up to date."], ["test-data", "Make fake data for your tests."]].map(([name, description]) => ({ name, description, source: "./" + name })) }), ...Object.fromEntries(["release-notes", "api-docs", "test-data"].flatMap((n) => Object.entries({ ...plugin(n, { description: { "release-notes": "Write release notes from your commits.", "api-docs": "Keep your API docs up to date.", "test-data": "Make fake data for your tests." }[n] }), ["skills/" + n + "/SKILL.md"]: skill(n, "When asked."), ...(n === "api-docs" ? { "hooks/hooks.json": FULL["hooks/hooks.json"], "scripts/check-links.sh": "echo ok" } : {}) }).map(([k, v]) => [n + "/" + k, v]))) }, sha: sha("b") });
  g.repo("ana/one-skill", { files: { "README.md": "hi", "good-writing/SKILL.md": skill("good-writing", "Write well.", "Short words.") }, sha: sha("c"), private: true });
  g.repo("ana/website", { files: { "README.md": "hi" }, sha: sha("d"), private: true });
  const base = g.fetchFn, x = { g, env, bucket, asked: [], slow: 0, answer: null };
  // (Every plugin of our own list reads as `our`, at whatever exact version it names. GitHub's own answers about the person are made up too.)
  g.fetchFn = async (url, init) => {
    const u = new URL(String(url)); if (u.hostname === "api.github.com" && u.pathname === "/user") return j({ login: "ana", id: 1 });
    if (u.hostname === "api.github.com" && u.pathname === "/user/installations") return j({ total_count: 1, installations: [{ id: 5, account: { login: "ana" } }] }); if (u.hostname === "api.github.com" && /^\/user\/installations\/5\/repositories/.test(u.pathname)) return j({ total_count: (repos || []).length, repositories: (repos || []).map(([full_name, p]) => ({ full_name, private: p, default_branch: "main", permissions: { push: true } })) });
    const r = await base(url, init); if (r.status !== 404 || g.down || g.status || !our) return r; const m = /^\/([^/]+\/[^/]+)\/(?:zip|archive)\/([0-9a-f]{40})/.exec(u.pathname); if (!m || /^(acme|ana)\//.test(m[1])) return r;
    const files = (g.ours && g.ours(m[1])) || our; g.repo(m[1], { files: Object.fromEntries(["", ...(g.paths || [])].flatMap((d) => Object.entries(files).map(([k, v]) => [d + k, v]))), sha: m[2] }); return base(url, init);
  };
  // (Whatever folder one of the list is in, its files are there.)
  const { MARKETPLACE } = await import("../../src/gofarther-marketplace.mjs"); g.paths = [...new Set(MARKETPLACE.plugins.map((p) => String((p.source && p.source.path) || "").replace(/^\.\/?/, "").replace(/\/+$/, "")).filter(Boolean))].map((d) => d + "/");
  if (repos) await saveConnection(env, bucket, "u1", { access: g.token, refresh: "", expires: 0, refreshExpires: 0, login: "ana" }, "ana");
  x.raw = (m, p, b) => handleCoder(new Request(SITE + (p.startsWith("/api/") ? p : "/api/coder" + p), { method: m, headers: { Authorization: "Bearer ok", ...(b ? { "content-type": "application/json" } : {}) }, ...(b ? { body: JSON.stringify(b) } : {}) }), env, { waitUntil() {} }, { authUser: async () => ({ id: "u1", email: "ana@test.dev" }), fetchFn: (...a) => g.fetchFn(...a), cloudPaused: true });
  x.get = async (p) => (await x.raw("GET", p)).json(); x.post = async (p, b) => (await x.raw("POST", p, b)).json();
  x.link = async (link, only) => { const r = await x.post("/plugins/from-github/look", { link }); if (!r.plugins) throw new Error("look: " + JSON.stringify(r)); const ids = []; for (const p of r.plugins.filter((q) => !only || only.includes(q.name))) ids.push((await x.post("/plugins/from-github/install", { target: p.target })).id); return ids; };
  x.ours = async (name) => (await x.post("/plugins/from-github/install", { name })).id;
  for (const l of have) await x.link(l); if (before) await before(x);
  const y = await open({ at, wait: false, ...o, answer: (k, b, u) => (/^\/api\/coder\/(plugins|owner-skills|github|connectors)(\/|$)/.test(u.pathname) ? reply(k, b, u) : undefined) });
  async function reply(k, b, u) { x.asked.push(k + u.search); if (x.slow) await new Promise((r) => setTimeout(r, x.slow)); const a = x.answer && (await x.answer(k, b, u)); if (a) return a; const r = await x.raw(k.split(" ")[0], u.pathname + u.search, k.startsWith("GET") ? null : b); return [r.status, await r.json()]; }
  await y.p.waitForSelector(".fg-row, .fg .mcx-none:not(:has-text('Loading')), .fg-m, .fg-w", { timeout: 15000 }).catch(() => {});
  return Object.assign(x, y, { g, row: (n) => y.p.locator('.fg-row:has(b:text-is("' + n + '"))'), tab: (n) => y.p.click('.fg [data-fg-tab="' + n + '"]') });
}
