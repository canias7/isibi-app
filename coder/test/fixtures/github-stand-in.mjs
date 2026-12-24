// A STAND-IN FOR GITHUB (2026-12-24): real bare repositories in a folder, GitHub's answers from a small list, and its signed webhooks.
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rig, put } from "./cloud-rig.mjs";
import { seal } from "../../src/coder-github.mjs";
import { handleCoder } from "../../src/coder-routes.mjs";

export const REPO = "ana/shop", HOOK = "webhook-test-secret", RID = 77;
const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json" } });
/** A cloud rig with GitHub: u1 is "ana", u2 "ben", u3 "cal" (whose account the cloud is not open to). `g.push`: who may push. */
export async function ghRig(opts = {}) {
  const home = mkdtempSync(join(tmpdir(), "ghs-")), work = join(home, "work"), bare = join(home, REPO + ".git");
  const git = (...a) => execFileSync("git", ["-C", work, "-c", "user.name=t", "-c", "user.email=t@t", ...a], { encoding: "utf8" }).trim();
  mkdirSync(join(home, "ana"), { recursive: true }); mkdirSync(work);
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", bare]);
  execFileSync("git", ["init", "-q", "-b", "main", work]);
  writeFileSync(join(work, "a.txt"), "one\n"); git("add", "."); git("commit", "-qm", "first"); git("push", "-q", bare, "main");
  git("checkout", "-qb", "feature"); writeFileSync(join(work, "a.txt"), "two\n"); git("commit", "-qam", "second"); git("push", "-q", bare, "feature");
  const g = { git, bare, work, posts: [], asked: [], push: new Set(["ana", "ben"]), checks: [], comments: [], reviews: [], prs: {}, down: false };
  g.sha = (b = "feature") => execFileSync("git", ["-C", bare, "rev-parse", b], { encoding: "utf8" }).trim();
  g.pr = (n, o = {}) => (g.prs[n] = { number: n, state: "open", title: "Two", body: "", mergeable: true, html_url: "https://github.com/" + REPO + "/pull/" + n, user: { login: "ana" }, author_association: "OWNER", draft: false, changed_files: 1, base: { ref: "main", sha: "b0", repo: { id: RID, default_branch: "main" } }, ...o, head: { ref: "feature", sha: g.sha(), repo: { id: RID, default_branch: "main" }, ...o.head } });
  g.pr(5);
  let n = 900;
  g.api = async (path, init) => {
    const m = init.method || "GET", p = path.split("?")[0], first = !/[?&]page=(?!1\b)/.test(path);
    g.asked.push(m + " " + path);
    if (g.down) throw new Error("GitHub away");
    if (m !== "GET") { const b = init.body ? JSON.parse(init.body) : {}; g.posts.push({ m, p, b }); return json({ id: ++n, number: 6, html_url: "https://github.com/" + REPO + "/pull/6" }, m === "POST" ? 201 : 200); }
    let x;
    if ((x = /\/collaborators\/([^/]+)\/permission$/.exec(p))) return json({ permission: g.push.has(x[1]) ? "write" : "read", user: { login: x[1] } });
    if (p === "/repos/" + REPO) return json({ id: RID, full_name: REPO, default_branch: "main", permissions: { push: true } });
    if ((x = /\/pulls\/(\d+)$/.exec(p))) return g.prs[x[1]] ? json(g.prs[x[1]]) : json({ message: "Not Found" }, 404);
    if (/\/pulls\/\d+\/files$/.test(p)) return json(first ? [{ filename: "a.txt", status: "modified", additions: 1, deletions: 1, patch: "@@ -1 +1 @@\n-one\n+two" }] : []);
    if (/\/pulls\/\d+\/comments$/.test(p)) return json(first ? g.comments : []);
    if (/\/pulls\/\d+\/reviews$/.test(p)) return json(first ? g.reviews : []);
    if (/\/check-runs$/.test(p)) return json({ check_runs: first ? g.checks : [] });
    if (/\/pulls$/.test(p)) return json([]);
    if ((x = /\/branches\/(.+)$/.exec(p)) || (x = /\/git\/ref\/heads\/(.+)$/.exec(p))) { try { const sha = g.sha(decodeURIComponent(x[1])); return json({ name: x[1], commit: { sha }, object: { sha } }); } catch { return json({ message: "Not Found" }, 404); } }
    return json({ message: "Not Found" }, 404);
  };
  const r = await rig({ remote: home + "/", github: g.api, ...opts });
  r.env.CODER_GITHUB_WEBHOOK_SECRET = HOOK;
  Object.assign(r.env, { GITHUB_APP_CLIENT_ID: "x", GITHUB_APP_CLIENT_SECRET: "x", CODER_PUBLIC_URL: "https://gofarther.dev" });
  r.deps.installToken = async () => "inst-token";
  for (const [uid, email, login] of [["u1", "me@x.y", "ana"], ["u2", "two@x.y", "ben"], ["u3", "three@x.y", "cal"]]) {
    await put(r, "coder/" + uid + "/profile.json", { email });
    await put(r, "coder/" + uid + "/github.json", { login, at: 1, box: await seal(r.env, { access: login + "-token" }) });
    await put(r, "coder/logins/" + login + ".json", { uid, email });
  }
  let d = 0;
  g.hook = async (event, p, { id = "d" + ++d, secret = HOOK } = {}) => {
    const body = JSON.stringify({ installation: { id: 42 }, repository: { id: RID, full_name: REPO, default_branch: "main" }, sender: { login: "ana" }, ...p });
    const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const s = Buffer.from(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(body))).toString("hex"), jobs = [];
    const res = await handleCoder(new Request("https://gofarther.dev/api/coder/github/webhook", { method: "POST", headers: { "x-github-event": event, "x-github-delivery": id, "x-hub-signature-256": "sha256=" + s }, body }), r.env, { waitUntil: (x) => jobs.push(x) }, r.deps);
    await Promise.all(jobs);
    return res.status;
  };
  g.failed = (o = {}) => ({ action: "completed", check_run: { id: 11, name: "tests", status: "completed", conclusion: "failure", head_sha: g.sha(), output: { summary: "boom" }, check_suite: { head_branch: "feature" }, pull_requests: [{ number: 5, head: { ref: "feature", repo: { id: RID } }, base: { ref: "main", repo: { id: RID } } }], html_url: "https://github.com/x", ...o } });
  g.comment = (login, body, o = {}) => ({ action: "created", pull_request: g.prs[5], comment: { id: 300 + ++d, user: { login, type: "User" }, body, path: "a.txt", line: 1, created_at: new Date().toISOString(), ...o } });
  g.jobs = () => r.keys("coder/github-jobs/").map((k) => r.bucket.read(k));
  r.g = g;
  return r;
}
