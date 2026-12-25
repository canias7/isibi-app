// SEVERAL REPOSITORIES, ARCHIVE AND NOTIFICATIONS, TRIED FOR REAL (2026-12-24): the GitHub stand-in's rig with two more repositories
// (ana/web, ana/api) whose answers (branches, comparisons, pull requests) come from the bare repositories themselves, and machines
// that send their steps to the Worker as they work.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ghRig } from "./github-stand-in.mjs";
import { handleLive, LIVE_PATH } from "../../src/coder-live.mjs";

const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json" } });
export async function several(opts = {}) {
  const r = await ghRig({ live: (rig) => async (u, o) => (new URL(String(u)).pathname === LIVE_PATH ? handleLive(new Request(String(u), o), rig.env, { fetchFn: rig.deps.fetchFn }) : new Response("{}", { status: 404 })), ...opts });
  const g = r.g, home = join(g.bare, "..", ".."), more = { "ana/web": "main", "ana/api": "trunk", "bob/tools": "main" };
  g.bareOf = (repo) => join(home, repo + ".git");
  const sh = (repo, ...a) => execFileSync("git", ["-C", g.bareOf(repo), ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  for (const [repo, def] of Object.entries(more)) {
    const work = mkdtempSync(join(tmpdir(), "ghm-")), git = (...a) => execFileSync("git", ["-C", work, "-c", "user.name=t", "-c", "user.email=t@t", ...a], { stdio: "ignore" });
    execFileSync("mkdir", ["-p", g.bareOf(repo)]); execFileSync("git", ["init", "-q", "--bare", "-b", def, g.bareOf(repo)]);
    git("init", "-q", "-b", def); writeFileSync(join(work, "README.md"), "# " + repo + "\n"); git("add", "."); git("commit", "-qm", "first"); git("push", "-q", g.bareOf(repo), def);
    git("checkout", "-qb", "next"); writeFileSync(join(work, "next.txt"), "next\n"); git("add", "."); git("commit", "-qm", "next"); git("push", "-q", g.bareOf(repo), "next");
  }
  g.has = (repo, branch) => { try { sh(repo, "rev-parse", "--verify", "-q", "refs/heads/" + branch); return true; } catch { return false; } };
  g.show = (repo, branch, file) => sh(repo, "show", branch + ":" + file);
  g.made = []; g.checksOf = {}; g.saidOn = {}; g.replies = [];
  const idOf = (repo) => Object.keys(ALL).indexOf(repo) + 77, pull = (z) => { const at = { id: idOf(z.repo), default_branch: ALL[z.repo], full_name: z.repo }; return { number: z.n, state: z.state || "open", draft: !!z.draft, merged: !!z.merged, mergeable: z.mergeable !== false, html_url: "https://github.com/" + z.repo + "/pull/" + z.n, user: { login: "ana" }, head: { ref: z.head, sha: sh(z.repo, "rev-parse", z.head), repo: z.fork ? { id: 1 } : at }, base: { ref: z.base, sha: "b0", repo: at } }; };
  /** A pull request that is there already, from `head`; GitHub's news about it: a failed check, a comment by `login`, closed. */
  g.pull = (repo, n, head, o = {}) => { const z = { repo, n, head, base: ALL[repo], ...o }; g.made.push(z); return z; };
  g.prOf = (repo, n) => g.made.find((z) => z.repo === repo && z.n === n);
  const at = (repo, p) => ({ ...p, repository: { id: idOf(repo), full_name: repo, default_branch: ALL[repo] } });
  g.fails = (repo, n, name = "tests", id = 500 + n) => { const x = pull(g.prOf(repo, n)); g.checksOf[repo] = [{ id, name, status: "completed", conclusion: "failure", completed_at: new Date().toISOString(), head_sha: x.head.sha, output: { summary: name + " broke in " + repo } }]; return g.hook("check_run", at(repo, { action: "completed", check_run: { ...g.checksOf[repo][0], check_suite: { head_branch: x.head.ref }, pull_requests: [{ number: n, head: x.head, base: x.base }], html_url: "https://github.com/x" } })); };
  let said = 700;
  g.says = (repo, n, login, body) => { const c = { id: ++said, user: { login, type: "User" }, body, path: "README.md", line: 1, created_at: new Date(Date.now() + 1000).toISOString() }; (g.saidOn[repo] = g.saidOn[repo] || []).push(c); return g.hook("pull_request_review_comment", at(repo, { action: "created", sender: { login, type: "User" }, pull_request: pull(g.prOf(repo, n)), comment: c })).then(() => c.id); };
  g.closes = (repo, n) => { Object.assign(g.prOf(repo, n), { state: "closed", merged: true }); return g.hook("pull_request", at(repo, { action: "closed", pull_request: pull(g.prOf(repo, n)) })); };
  const was = g.api, ALL = { "ana/shop": "main", ...more };
  r.g.api = async (path, init) => {
    const m = init.method || "GET", [p, q] = path.split("?"), first = !/(^|&)page=(?!1(&|$))/.test(q || ""), x = /^\/repos\/([^/]+\/[^/]+)(\/.*)?$/.exec(p), repo = x && x[1], rest = (x && x[2]) || "";
    if (p === "/user/installations") return json({ installations: [{ id: 42 }], total_count: 1 });
    if (/^\/user\/installations\/42\/repositories$/.test(p)) return json({ repositories: first ? ["ana/shop", "ana/web", "ana/api"].map((n) => ({ full_name: n, default_branch: ALL[n], permissions: { push: true }, pushed_at: "2026-12-20T00:00:00Z" })) : [], total_count: 3 });
    if (!repo || !ALL[repo]) return repo && !ALL[repo] ? json({ message: "Not Found" }, 404) : was(path, init);
    if (!rest && m === "GET") return json({ id: Object.keys(ALL).indexOf(repo) + 77, full_name: repo, default_branch: ALL[repo], permissions: { push: repo.startsWith("ana/") } });
    if (rest === "/installation") return json({ id: 42 });
    if (rest === "/branches") return json(first ? sh(repo, "for-each-ref", "--format=%(refname:short)", "refs/heads").split("\n").map((name) => ({ name })) : []);
    let y;
    if ((y = /^\/branches\/(.+)$/.exec(rest))) return g.has(repo, decodeURIComponent(y[1])) ? json({ name: decodeURIComponent(y[1]), commit: { sha: sh(repo, "rev-parse", decodeURIComponent(y[1])) } }) : json({ message: "Not Found" }, 404);
    if ((y = /^\/compare\/(.+)\.\.\.(.+)$/.exec(rest))) {
      const [a, b] = [decodeURIComponent(y[1]), decodeURIComponent(y[2])]; if (!g.has(repo, b)) return json({ message: "Not Found" }, 404);
      return json({ files: sh(repo, "diff", "--numstat", a + "..." + b).split("\n").filter(Boolean).map((l) => { const [add, del, f] = l.split("\t"); return { filename: f, additions: +add, deletions: +del, patch: sh(repo, "diff", a + "..." + b, "--", f).split("\n").slice(4).join("\n") }; }) });
    }
    if (rest === "/pulls" && m === "POST") { const b = JSON.parse(init.body); if (!g.has(repo, b.head)) return json({ message: "Validation Failed", errors: [{ resource: "PullRequest", field: "head", code: "invalid" }] }, 422); const n = 20 + g.made.length; g.made.push({ repo, n, ...b }); return json({ number: n, state: "open", draft: !!b.draft, html_url: "https://github.com/" + repo + "/pull/" + n }, 201); }
    if (rest === "/pulls") return json(first ? g.made.filter((z) => z.repo === repo).filter((z) => z.state !== "closed").map((z) => ({ number: z.n, state: "open", draft: !!z.draft, html_url: "https://github.com/" + repo + "/pull/" + z.n, head: { ref: z.head, repo: { full_name: repo } }, base: { ref: z.base } })) : []);
    if ((y = /^\/pulls\/(\d+)$/.exec(rest)) && g.made.some((z) => z.n === +y[1] && z.repo === repo)) { return json(pull(g.prOf(repo, +y[1]))); }
    if (m === "POST" && (y = /^\/pulls\/(\d+)\/comments\/(\d+)\/replies$/.exec(rest))) { g.replies.push({ repo, pr: +y[1], id: +y[2], body: JSON.parse(init.body).body }); return json({ id: 1 }, 201); }
    if (/^\/pulls\/\d+\/comments$/.test(rest) && repo !== "ana/shop") return json(first ? g.saidOn[repo] || [] : []);
    if (/^\/pulls\/\d+\/reviews$/.test(rest) && repo !== "ana/shop") return json([]);
    if (/^\/collaborators\//.test(rest)) return was(path, init);
    if (/\/check-runs$/.test(rest) && g.checksOf[repo]) return json({ total_count: 1, check_runs: first ? g.checksOf[repo] : [] });
    if (/\/check-runs$/.test(rest)) return json({ total_count: 2, check_runs: first ? [1, 2].map((n) => ({ id: n, name: "check " + n, status: "completed", conclusion: "success" })) : [] });
    if (/\/status$/.test(rest)) return json({ statuses: [], total_count: 0 });
    return repo === "ana/shop" ? was(path, init) : json({ message: "Not Found" }, 404);
  };
  const f0 = r.deps.fetchFn;
  // (Pushes to a browser's own push service are caught, never sent.)
  r.pushed = [];
  r.deps.fetchFn = async (u, o) => (String(u).startsWith("https://fcm.googleapis.com/") ? (r.pushed.push(o), new Response("", { status: 201 })) : String(u).startsWith("https://api.github.com") ? r.g.api(String(u).slice(22), o || {}) : f0(u, o));
  return r;
}
