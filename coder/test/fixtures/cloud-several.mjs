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
  g.made = [];
  const was = g.api, ALL = { "ana/shop": "main", ...more };
  r.g.api = async (path, init) => {
    const m = init.method || "GET", [p, q] = path.split("?"), first = !/(^|&)page=(?!1(&|$))/.test(q || ""), x = /^\/repos\/([^/]+\/[^/]+)(\/.*)?$/.exec(p), repo = x && x[1], rest = (x && x[2]) || "";
    if (p === "/user/installations") return json({ installations: [{ id: 42 }], total_count: 1 });
    if (/^\/user\/installations\/42\/repositories$/.test(p)) return json({ repositories: first ? ["ana/shop", "ana/web", "ana/api"].map((n) => ({ full_name: n, default_branch: ALL[n], permissions: { push: true }, pushed_at: "2026-12-20T00:00:00Z" })) : [], total_count: 3 });
    if (!repo || !ALL[repo]) return repo && !ALL[repo] ? json({ message: "Not Found" }, 404) : was(path, init);
    if (!rest && m === "GET") return json({ id: Object.keys(ALL).indexOf(repo) + 77, full_name: repo, default_branch: ALL[repo], permissions: { push: repo.startsWith("ana/") } });
    if (rest === "/branches") return json(first ? sh(repo, "for-each-ref", "--format=%(refname:short)", "refs/heads").split("\n").map((name) => ({ name })) : []);
    let y;
    if ((y = /^\/branches\/(.+)$/.exec(rest))) return g.has(repo, decodeURIComponent(y[1])) ? json({ name: decodeURIComponent(y[1]), commit: { sha: sh(repo, "rev-parse", decodeURIComponent(y[1])) } }) : json({ message: "Not Found" }, 404);
    if ((y = /^\/compare\/(.+)\.\.\.(.+)$/.exec(rest))) {
      const [a, b] = [decodeURIComponent(y[1]), decodeURIComponent(y[2])]; if (!g.has(repo, b)) return json({ message: "Not Found" }, 404);
      return json({ files: sh(repo, "diff", "--numstat", a + "..." + b).split("\n").filter(Boolean).map((l) => { const [add, del, f] = l.split("\t"); return { filename: f, additions: +add, deletions: +del, patch: sh(repo, "diff", a + "..." + b, "--", f).split("\n").slice(4).join("\n") }; }) });
    }
    if (rest === "/pulls" && m === "POST") { const b = JSON.parse(init.body); if (!g.has(repo, b.head)) return json({ message: "Validation Failed", errors: [{ resource: "PullRequest", field: "head", code: "invalid" }] }, 422); const n = 20 + g.made.length; g.made.push({ repo, n, ...b }); return json({ number: n, state: "open", draft: !!b.draft, html_url: "https://github.com/" + repo + "/pull/" + n }, 201); }
    if (rest === "/pulls") return json(first ? g.made.filter((z) => z.repo === repo).map((z) => ({ number: z.n, state: "open", draft: !!z.draft, html_url: "https://github.com/" + repo + "/pull/" + z.n, head: { ref: z.head, repo: { full_name: repo } }, base: { ref: z.base } })) : []);
    if ((y = /^\/pulls\/(\d+)$/.exec(rest)) && g.made.some((z) => z.n === +y[1] && z.repo === repo)) { const z = g.made.find((w) => w.n === +y[1]); return json({ number: z.n, state: "open", draft: !!z.draft, merged: false, mergeable: true, html_url: "https://github.com/" + repo + "/pull/" + z.n, head: { ref: z.head, sha: sh(repo, "rev-parse", z.head) }, base: { ref: z.base } }); }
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
