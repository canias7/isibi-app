/**
 * WHAT A CHAT'S RUNNER ASKS CODER'S SERVER (POST ENV_PATH, "/api/coder/environment": the address is kept, its name is from
 * the cloud environment tools it first served, which were deleted on 2026-12-05, the owner: "delete the cloud stuff. Delete it.").
 *   handleLocalEnv: a local chat's runner, with the person's sign-in and the desktop app's credential: pages (artifact, page
 *     comments), connector resources, an installed plugin's files, and the plugin, skill and guide lists.
 *   handleEnvApi: a cloud job, with its job's pass (cloud chats are paused): the same, and its pull request calls.
 * Nothing here looks up or changes a cloud environment any more.
 */
import { modelPass } from "./coder-model-gate.mjs";
import { userToken, readPullRequestComments, openPullRequest, prFailNote, postReview, updatePullRequest, editPullRequest, branchNameOk, defaultBranchOf, branchAt, repoAccess, gh, ghTrouble, prFiles, GH_BODY_MAX, GITHUB_UNREACHED } from "./coder-github.mjs";
import { chatLinkFor, madeWith, prStillOpen, noPrNote } from "./coder-routes.mjs";
import { pluginsApi } from "./coder-plugins.mjs";
import { artifactNow } from "./coder-artifacts.mjs";
import { commentsNow } from "./coder-artifact-live.mjs";
import { resourceCall, connectorWait } from "./coder-mcp.mjs";
import { signedIn, desktopOk, DESKTOP_HEADER, privateView } from "./coder-local.mjs";
import { isPrivateChat, privateMeta, PRIVATE_NOT_KEPT } from "../container/coder-private.mjs";
import { appJwt } from "./coder-mentions.mjs";
import { pullRefOf, GH_REVIEW_MAX, GH_TITLE_MAX } from "../container/coder-prref.mjs";
import { setChatAutofix, canPush } from "./coder-ghlocal.mjs";

/**
 * A runner's body as text (2026-12-07): a big one comes gzipped, marked x-coder-body: gzip (container/coder-servercall.mjs
 * packBody), and is unpacked here. Up to 64 MB either way (a 32 MiB asset is about 43 MB as base64 in JSON; a 32 MiB page, Claude
 * Code 2.1.352's limit and Coder's since 2026-12-21 (PG1), a little over 32 MB as JSON, more with many quotes to escape).
 * (Unpacked straight into text, 2026-12-21: no copy of the bytes is held beside the text, so a 32 MiB page fits the Worker's memory.)
 */
export const BODY_TEXT_MAX = 64_000_000;
export async function bodyText(request, max = BODY_TEXT_MAX) {
  if (String(request.headers.get("x-coder-body") || "") !== "gzip") return (await request.text()).slice(0, max);
  let n = 0;
  const count = new TransformStream({ transform(chunk, c) { n += chunk.byteLength; if (n > max) c.error(new Error("too big")); else c.enqueue(chunk); } });
  return new Response(request.body.pipeThrough(new DecompressionStream("gzip")).pipeThrough(count)).text();
}
/**
 * A RUNNER'S BODY AS ITS FIELDS, or null when it can't be read. A big page or asset comes as its own bytes after the fields
 * (container/coder-servercall.mjs frameBody, PG14): read into one block of the size it says, so the Worker holds it once (`html`
 * as text beside `htmlBytes`, or `bytes`), never as base64 in JSON. Anything else is JSON (bodyText).
 */
export async function bodyFields(request) {
  try {
    if (String(request.headers.get("x-coder-body") || "") !== "frame") return JSON.parse(await bodyText(request));
    const size = Number(request.headers.get("x-coder-size"));
    if (!Number.isInteger(size) || size < 4 || size > BODY_TEXT_MAX) return null;
    const all = new Uint8Array(size), reader = request.body.pipeThrough(new DecompressionStream("gzip")).getReader();
    let at = 0;
    for (;;) { const { value, done } = await reader.read(); if (done) break; if (at + value.byteLength > size) { await reader.cancel().catch(() => {}); return null; } all.set(value, at); at += value.byteLength; }
    if (at !== size) return null;
    const n = new DataView(all.buffer).getUint32(0);
    if (4 + n > size) return null;
    const fields = JSON.parse(new TextDecoder().decode(all.subarray(4, 4 + n))), rest = all.subarray(4 + n);
    if (!fields || typeof fields !== "object" || Array.isArray(fields)) return null;
    const kind = fields.frame; delete fields.frame; delete fields.data; delete fields.html;
    // (Out of what is written down or listed: only the page's own code reads them.)
    if (kind === "bytes") Object.defineProperty(fields, "bytes", { value: rest, enumerable: false });
    else if (kind === "html") { fields.html = new TextDecoder("utf-8", { ignoreBOM: true }).decode(rest); Object.defineProperty(fields, "htmlBytes", { value: rest, enumerable: false }); }
    else return null;
    return fields;
  } catch { return null; }
}
export const ENV_PATH = "/api/coder/environment";

const answer = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const same = (a, b) => { a = String(a); b = String(b); if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };
const metaKey = (uid, id) => "coder/" + uid + "/" + id + "/meta.json";
async function getJson(bucket, key, fallback) {
  const o = await bucket.get(key);
  if (!o) return fallback;
  try { return JSON.parse(await o.text()); } catch { return fallback; }
}

/** This chat's repositories: its own and the ones added to it. */
export const chatRepos = (meta) => [meta && meta.repo, ...(meta && Array.isArray(meta.repos) ? meta.repos.map((r) => r && r.repo) : [])].filter((r) => typeof r === "string" && r);

/** A CLOUD JOB'S QUESTIONS, with its job's pass (as handleMcp). */
export async function handleEnvApi(request, env, { now = Date.now() } = {}) {
  if (request.method !== "POST") return answer({ error: "method" }, 405);
  const bucket = env && env.CODER_BUCKET;
  if (!bucket) return answer({ error: "storage is not available" }, 503);
  const h = (k) => String(request.headers.get(k) || "");
  const chat = h("x-coder-chat"), turn = h("x-coder-turn"), until = h("x-coder-until");
  const m = /^([\w-]{1,100})\/([a-z0-9][a-z0-9-]{2,40})$/.exec(chat);
  if (!m || !/^\d{1,9}$/.test(turn) || !/^\d{13}$/.test(until)) return answer({ error: "not a job's call" }, 403);
  const want = await modelPass(env, chat, turn, until);
  if (!want || !same(want, h("x-coder-model"))) return answer({ error: "not this job's pass" }, 403);
  if (Number(until) <= now) return answer({ error: "this pass has ended" }, 403);
  const [, uid, id] = m;
  const meta = await getJson(bucket, metaKey(uid, id), null);
  if (!meta || String(meta.turn) !== turn) return answer({ error: "that chat has moved on" }, 403);
  // (Up to 64 MB: an artifact's page, up to 32 MiB as Claude Code's, comes this way.)
  const body = await bodyFields(request);
  if (!body || typeof body !== "object") return answer({ error: "error: Coder's server could not read that" }, 400);
  // CODER'S pr_read (2026-11-16): a pull request's comments, read here with the owner's GitHub token (never sent to the machine).
  if (body.action === "pr_read") return answer(await prRead(env, bucket, uid, meta, body));
  // CODER'S pull_request, NOW (2026-11-16, like Claude Code's cloud session): the machine pushed first; the pull request opens
  // here with the owner's token, and its number goes back to Coder (pr_read can then read it in the same turn).
  if (body.action === "pull_request") return answer(await prOpenNow(env, bucket, uid, id, meta, body));
  // CODER'S pr_update and pr_comments, NOW (2026-11-17, like Claude Code: ready, draft, resolve, reply and comments posted at once).
  if (body.action === "pr_update") return answer(await prUpdateNow(env, bucket, uid, meta, body));
  if (body.action === "pr_review") return answer(await prReviewNow(env, bucket, uid, meta, body));
  // (THE REVIEW OF A PULL REQUEST BY ITS NUMBER, 2026-12-24: its diff, read here as pr_read's comments are.)
  if (body.action === "pr_diff") return answer(await prRead(env, bucket, uid, meta, body, { read: readPullRequestDiff }));
  // CODER'S artifact, list_mcp_resources, read_mcp_resource AND wait_for_mcp_servers (2026-11-23, Claude Code's Artifact,
  // ListMcpResourcesTool, ReadMcpResourceTool and WaitForMcpServers): kept or asked now; never from GitHub.
  if (body.action === "artifact") return answer(await artifactNow(env, bucket, uid, meta, body, { now, chat: id }));
  // (Coder's page_comments tool, group B 2026-11-30: src/coder-artifact-live.mjs.)
  if (body.action === "artifact_comments") return answer(await commentsNow(env, bucket, uid, meta, body, { now, chat: id }));
  if ((body.action === "mcp_resources" || body.action === "mcp_wait") && (meta.jobFromGithub === true || meta.kind === "gloopy")) return answer({ error: "error: connectors are not used in a job started from GitHub" }, 403);
  if (body.action === "mcp_resources") return answer(await resourceCall(env, bucket, uid, meta, body));
  if (body.action === "mcp_wait") return answer(await connectorWait(env, bucket, uid, id, turn, meta, body));
  // (Never in a job started from GitHub, whose text strangers can write: the tools are not offered there either.)
  if (meta.jobFromGithub === true || meta.kind === "gloopy") return answer({ error: "error: that is not available in a job started from GitHub" }, 403);
  // (AN INSTALLED PLUGIN'S FILES, 2026-11-28: the zip Coder kept when it was installed, so the machine can unpack the whole
  // plugin where ${CLAUDE_PLUGIN_ROOT} points. Only this owner's own plugin zips.)
  if (body.action === "plugin_zip") {
    const key = String(body.key || "");
    if (!key.startsWith("coder/" + uid + "/plugin-zips/") || key.includes("..")) return answer({ error: "error: not one of your plugins" }, 403);
    const o = await bucket.get(key);
    if (!o) return answer({ error: "error: that plugin's files are gone; update or reinstall it" }, 404);
    return new Response(o.body, { status: 200, headers: { "content-type": "application/zip", "cache-control": "no-store" } });
  }
  // (Plugins, saved skills and onboarding guides: coder-plugins.mjs, 2026-11-23.)
  { const p = await pluginsApi(env, bucket, uid, meta, body); if (p) return answer(p); }
  return answer({ error: "error: Coder's server has no such action" }, 400);
}

/**
 * A LOCAL CHAT'S CALLS TO CODER'S SERVER (2026-12-04, Coder is local only): the same address, from the desktop app's runner on
 * the person's computer, with their sign-in and the app's credential (as its AI and connector calls: src/coder-local.mjs)
 * instead of a cloud job's pass. Before, every such call was refused ("not a job's call"), so a local chat could not publish
 * a page. Only what needs no Coder machine and no GitHub: pages (artifact, page comments), connector resources, and the
 * plugin, skill and guide lists. Pull requests are the person's own `gh` in a local chat.
 */
export const LOCAL_ENV_REFUSED = Object.freeze(["pr_read", "pull_request", "pr_update", "pr_review", "mcp_wait"]);
/** And in a private chat: pages and pull requests (2026-12-19), and a shared guide (2026-12-22), which is kept on the server. */
export const PRIVATE_ENV_REFUSED = Object.freeze(["artifact", "artifact_comments", "pull_request", "pr_read", "pr_update", "pr_review", "guide_share"]);
export async function handleLocalEnv(request, env, deps, { now = Date.now() } = {}) {
  // (`deps.cloudPaused`, the Worker's, always: a page published from a local chat queues no wake for a cloud chat. 2026-12-05.)
  const cloudPaused = !!(deps && deps.cloudPaused === true);
  if (request.method !== "POST") return answer({ error: "method" }, 405);
  let bucket = env && env.CODER_BUCKET;
  if (!bucket) return answer({ error: "storage is not available" }, 503);
  if (request.headers.get("origin") !== null) return answer({ error: "local chats run only in the desktop app" }, 403);
  const who = await signedIn(request, env, deps);
  if (who.res) return who.res;
  const uid = who.user.id;
  if (!(await desktopOk(env, bucket, uid, request.headers.get(DESKTOP_HEADER)))) return answer({ error: "local chats run only in the desktop app" }, 403);
  const id = String(request.headers.get("x-coder-local-chat") || "");
  if (!/^[a-z0-9][a-z0-9-]{2,40}$/.test(id)) return answer({ error: "not a local chat" }, 403);
  // (A PRIVATE CHAT, 2026-12-19, container/coder-private.mjs: no record, and nothing of it is written here (privateView).
  // Pages and pull requests, which would be kept with the chat, are refused in it.)
  const priv = isPrivateChat(id);
  const meta = priv ? privateMeta(id) : await getJson(bucket, metaKey(uid, id), null);
  if (!meta || meta.where !== "local") return answer({ error: "not a local chat" }, 403);
  const body = await bodyFields(request);
  if (!body || typeof body !== "object") return answer({ error: "error: Coder's server could not read that" }, 400);
  const action = String(body.action || "");
  if (priv) {
    if (PRIVATE_ENV_REFUSED.includes(action) || LOCAL_PR_ACTIONS.includes(action)) return answer({ error: "error: that is not available in a private chat. " + PRIVATE_NOT_KEPT }, 400);
    bucket = privateView(bucket, uid, id);
  }
  // (A LOCAL GITHUB CHAT'S PULL REQUEST, a draft when asked, 2026-12-10: opened here with the person's GitHub sign-in; no token leaves.)
  if (action === "pull_request" && typeof body.localRepo === "string") return answer(await localPrOpen(env, bucket, uid, id, meta, body, { fetchFn: (deps && deps.fetchFn) || fetch }));
  // (A LOCAL GITHUB CHAT'S PUSH, PULL AND FETCH, 2026-12-10: a short-lived token for the one repository, for one git command.)
  // (A GITHUB WORKSPACE'S CONNECTOR TOOLS, 2026-12-11: whether GitHub is connected (they are offered only then), and pr_read
  // and pr_update on the workspace's own repository, with the person's GitHub sign-in; no token leaves.)
  if (action === "gh_status") return answer({ connected: !!(await userToken(env, bucket, uid, { fetchFn: (deps && deps.fetchFn) || fetch })) });
  // (And, the same day, the Connectors page's three that were the cloud's only: review reads a pull request's diff (pr_diff),
  // pr_comments posts a review with comments on its lines (pr_review), auto_fix watches it (autofix).)
  if (LOCAL_PR_ACTIONS.includes(action) && typeof body.localRepo === "string") return answer(await localPrCall(env, bucket, uid, meta, body, { fetchFn: (deps && deps.fetchFn) || fetch, chat: id }));
  if (action === "git_token") return answer(await localGitToken(env, bucket, uid, body, { fetchFn: (deps && deps.fetchFn) || fetch, appJwtFn: (deps && deps.appJwtFn) || appJwt }));
  if (!action || LOCAL_ENV_REFUSED.includes(action)) return answer({ error: "error: that is not available in a local chat" }, 400);
  if (action === "artifact") return answer(await artifactNow(env, bucket, uid, meta, body, { now, chat: id, cloudPaused }));
  if (action === "artifact_comments") return answer(await commentsNow(env, bucket, uid, meta, body, { now, chat: id, cloudPaused }));
  if (action === "mcp_resources") return answer(await resourceCall(env, bucket, uid, meta, body));
  if (action === "plugin_zip") {
    const key = String(body.key || "");
    if (!key.startsWith("coder/" + uid + "/plugin-zips/") || key.includes("..")) return answer({ error: "error: not one of your plugins" }, 403);
    const o = await bucket.get(key);
    if (!o) return answer({ error: "error: that plugin's files are gone; update or reinstall it" }, 404);
    return new Response(o.body, { status: 200, headers: { "content-type": "application/zip", "cache-control": "no-store" } });
  }
  const p = await pluginsApi(env, bucket, uid, meta, body);
  return p ? answer(p) : answer({ error: "error: that is not available in a local chat" }, 400);
}


/**
 * pr_read's answer: `body.pr` (a number, or a pull request's address) or this chat's own pull request, in `body.repo` (one of
 * this chat's repositories) or the chat's own. `read`: what is read of it (its diff, for a review), else its comments. Not in a job started from GitHub. → { text } or { error }.
 */
export async function prRead(env, bucket, uid, meta, body, { fetchFn = fetch, read = null } = {}) {
  if (meta.jobFromGithub === true || meta.kind === "gloopy") return { error: "error: pull requests are read from a chat on gofarther.dev, not in a job started from GitHub" };
  const repos = chatRepos(meta);
  let repo = typeof body.repo === "string" ? body.repo.trim() : "";
  // (One that can't be read is refused, never taken for the chat's own: GH1, 2026-12-22.)
  const ref = pullRefOf(body.pr);
  if (ref.error) return { error: ref.error };
  let n = ref.n || 0;
  if (ref.repo) repo = ref.repo;
  if (!repo) repo = meta.repo || "";
  const known = repos.find((r) => r.toLowerCase() === repo.toLowerCase());
  if (!known) return { error: "error: " + (repo || "that repository") + " is not one of this chat's repositories (" + (repos.join(", ") || "none") + ")" };
  if (ref.none) n = meta.pr && known === meta.repo ? Number(meta.pr.number) : 0;
  if (!(Number.isInteger(n) && n > 0)) return { error: "error: this chat has no pull request yet; give its number" };
  const t = await userToken(env, bucket, uid, { fetchFn });
  if (!t) return { error: "error: the owner's GitHub connection has ended; they sign in to GitHub again on gofarther.dev" };
  try { return read ? await read(t.token, known, n, fetchFn) : await readPullRequestComments(t.token, known, n, { fetchFn }); } catch { return { error: "error: GitHub could not be reached" }; }
}

/** The pull request a pr_* call means, for writing: one of the chat's repositories it may write to, and a number. */
async function prTarget(env, bucket, uid, meta, body, fetchFn) {
  if (meta.jobFromGithub === true || meta.kind === "gloopy") return { error: "error: nothing is posted on GitHub as the owner in a job started from GitHub" };
  const repos = chatRepos(meta);
  const ref = pullRefOf(body.pr);
  if (ref.error) return { error: ref.error };
  let repo = ref.repo || (typeof body.repo === "string" ? body.repo.trim() : ""), n = ref.n || 0;
  if (!repo) repo = meta.repo || "";
  const known = repos.find((r) => r.toLowerCase() === repo.toLowerCase());
  if (!known) return { error: "error: " + (repo || "that repository") + " is not one of this chat's repositories (" + (repos.join(", ") || "none") + ")" };
  const x = (Array.isArray(meta.repos) ? meta.repos : []).find((r) => r && String(r.repo).toLowerCase() === known.toLowerCase());
  if (x ? x.readOnly : known === meta.repo && meta.readOnly) return { error: "error: " + noPrNote(known) };
  if (ref.none) { const own = known === meta.repo ? meta.pr : meta.prs && meta.prs[known]; n = own ? Number(own.number) : 0; }
  if (!(Number.isInteger(n) && n > 0)) return { error: "error: this chat has no pull request yet; give its number" };
  const t = await userToken(env, bucket, uid, { fetchFn });
  if (!t) return { error: "error: the owner's GitHub connection has ended; they sign in to GitHub again on gofarther.dev" };
  return { repo: known, n, token: t.token };
}
export async function prUpdateNow(env, bucket, uid, meta, body, { fetchFn = fetch } = {}) {
  const g = await prTarget(env, bucket, uid, meta, body, fetchFn);
  if (g.error) return g;
  try { return await updatePullRequest(g.token, g.repo, g.n, { op: String(body.op || ""), commentId: body.comment_id, body: body.body }, { fetchFn }); } catch { return { error: "error: GitHub could not be reached" }; }
}
export async function prReviewNow(env, bucket, uid, meta, body, { fetchFn = fetch } = {}) {
  const g = await prTarget(env, bucket, uid, meta, body, fetchFn);
  if (g.error) return g;
  return postedReview(await reviewNow(g.token, g.repo, g.n, body, fetchFn), g.n);
}
/** The findings of a review as they are posted: every one, or an error naming the first that can't be. Nothing is dropped (GH14, 2026-12-22). */
function reviewComments(body) {
  const list = Array.isArray(body.comments) ? body.comments : [];
  if (list.length > GH_REVIEW_MAX) return { error: "error: at most " + GH_REVIEW_MAX + " comments in one review; nothing was posted" };
  const comments = list.map((c) => ({ path: String((c && c.path) || ""), line: Number(c && c.line), body: String((c && c.body) || "") }));
  const bad = comments.findIndex((c) => !c.path || c.path.length > 1000 || !Number.isInteger(c.line) || c.line < 1 || !c.body.trim());
  if (bad >= 0) return { error: "error: comment " + (bad + 1) + " needs a path, a line and a body; nothing was posted" };
  return comments.length ? { comments } : { error: "error: give at least one comment with a path, a line and a body" };
}
async function reviewNow(token, repo, n, body, fetchFn) {
  const c = reviewComments(body);
  if (c.error) return c;
  return postReview(token, repo, n, { summary: String(body.summary || "").slice(0, GH_BODY_MAX - 200), comments: c.comments }, fetchFn).catch(() => ({ ok: false, why: GITHUB_UNREACHED }));
}
const postedReview = (x, n) => (x.error ? { error: x.error } : x.ok ? { ok: true, text: "Review posted on pull request #" + n + (x.inline ? "" : " (as one comment: GitHub took no line comments" + (x.left ? "; the last " + x.left + " findings did not fit and were left out" : "") + ")") + ": " + String(x.url || "") } : { error: "error: GitHub did not post the review on pull request #" + n + ": " + (x.why || "no reason given") });

/** The person's GitHub sign-in for a local chat's call: { token }, or { error } saying whether it ended or GitHub is out of reach. */
async function localToken(env, bucket, uid, fetchFn) {
  let kind = "auth";
  const t = await userToken(env, bucket, uid, { fetchFn, onFail: (k) => { kind = k; } });
  return t ? { token: t.token } : { error: "error: " + (kind === "network" ? GITHUB_UNREACHED : "the owner's GitHub connection has ended; they connect GitHub again in Coder") };
}
/** Why a repository can't be used now, by its own name (GH7): GitHub's trouble, else that this account isn't shown it. */
const repoWhy = (acc, repo) => "error: " + (acc.why || "GitHub shows the owner no repository " + repo + "; is Coder's GitHub App installed on it?");

/**
 * A LOCAL GITHUB CHAT'S pull_request (2026-12-10, the cloud's tool brought back): the runner pushed the chat's own branch with
 * the person's git; here, with the person's GitHub sign-in (held encrypted, never sent out), a pull request is opened (`draft` as asked)
 * from it into the repository's default branch (or the base asked for), or the chat's open one updated. Refused: a repository
 * the person may not push to, a head that is the default branch or a protected branch. The number is saved on the chat
 * (meta.pr), so Recents shows it. Never merges. → prOpenNow's answer, or { error }.
 */
export async function localPrOpen(env, bucket, uid, id, meta, body, { fetchFn = fetch } = {}) {
  const repo = String(body.localRepo || "").trim();
  if (!REPO_NAME.test(repo)) return { error: "error: this folder's GitHub repository could not be read" };
  const head = branchNameOk(body.head);
  if (!head) return { error: "error: the chat's branch is not on GitHub yet" };
  const t = await localToken(env, bucket, uid, fetchFn);
  if (t.error) return t;
  const acc = await repoAccess(t.token, repo, { fetchFn, say: true });
  if (!acc.ok) return { error: repoWhy(acc, repo) };
  if (acc.readOnly) return { error: "error: " + noPrNote(repo) };
  const def = String((acc.data && acc.data.default_branch) || "");
  if (head === def) return { error: "error: " + head + " is the default branch; Coder never opens a pull request from it or pushes to it" };
  const b = await gh(t.token, "/repos/" + repo + "/branches/" + encodeURIComponent(head), { fetchFn }).catch(() => null);
  if (b && b.ok && b.data && b.data.protected === true) return { error: "error: " + head + " is a protected branch; Coder never pushes to it or merges into it" };
  const mine = meta.pr && meta.prRepo === repo && meta.prHead === head ? meta.pr : null;
  const r = await prOpenNow(env, bucket, uid, id, { ...meta, repo, branch: head, base: def, repos: [], readOnly: false, pr: mine }, { ...body, repo: "", branch: "", draft: body.draft === true }, { fetchFn, token: t.token });
  if (r && Number.isInteger(r.number) && r.number > 0) {
    const cur = (await getJson(bucket, metaKey(uid, id), null)) || meta;
    await bucket.put(metaKey(uid, id), JSON.stringify({ ...cur, pr: { number: r.number, url: r.url }, prRepo: repo, prHead: head }), { httpMetadata: { contentType: "application/json" } });
  }
  return r;
}
const REPO_NAME = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;
export const LOCAL_PR_ACTIONS = Object.freeze(["pr_read", "pr_update", "pr_diff", "pr_review", "autofix", "pr_own"]);

/**
 * A GITHUB WORKSPACE'S pr_read AND pr_update (2026-12-11): on the workspace's own repository only (`body.localRepo`), a pull
 * request by number or address, else the chat's own (meta.pr, saved by localPrOpen). pr_update's ops are ready, draft,
 * resolve, reply and comment: never a merge, a branch or tag delete. A repository the person can only read is refused for
 * pr_update. → { text } (pr_read), { ok, text } (pr_update) or { error }.
 */
export async function localPrCall(env, bucket, uid, meta, body, { fetchFn = fetch, chat = "" } = {}) {
  const repo = String(body.localRepo || "").trim();
  if (!REPO_NAME.test(repo)) return { error: "error: this workspace's GitHub repository could not be read" };
  // (One that can't be read is refused, never taken for the chat's own: GH1, 2026-12-22.)
  const ref = pullRefOf(body.pr);
  if (ref.error) return { error: ref.error };
  if (ref.repo && ref.repo.toLowerCase() !== repo.toLowerCase()) return { error: "error: " + ref.repo + " is not this workspace's repository (" + repo + ")" };
  if (typeof body.repo === "string" && body.repo.trim() && body.repo.trim().toLowerCase() !== repo.toLowerCase()) return { error: "error: " + body.repo.trim().slice(0, 140) + " is not this workspace's repository (" + repo + ")" };
  const n = ref.none ? (meta.pr && meta.prRepo === repo ? Number(meta.pr.number) : 0) : ref.n;
  if (!(Number.isInteger(n) && n > 0)) return { error: "error: this chat has no pull request yet; give its number" };
  // (WHICH ONE THE CHAT'S OWN IS, for the card that asks before a post: GH25, 2026-12-22. From the chat's record; GitHub isn't asked.)
  if (body.action === "pr_own") return { ok: true, text: String(n) };
  const t = await localToken(env, bucket, uid, fetchFn);
  if (t.error) return t;
  const acc = await repoAccess(t.token, repo, { fetchFn, say: true });
  if (!acc.ok) return { error: repoWhy(acc, repo) };
  try {
    if (body.action === "pr_read") {
      // (IN A TURN AUTO-FIX STARTED, only those who can push are read: the owner's decision, 2026-12-22.)
      const login = body.pushersOnly === true ? String(((await getJson(bucket, "coder/" + uid + "/github.json", null)) || {}).login || "").toLowerCase() : "";
      const only = body.pushersOnly === true ? async (x) => (!!login && x.toLowerCase() === login) || canPush(t.token, repo, x, fetchFn) : null;
      return await readPullRequestComments(t.token, repo, n, { fetchFn, only });
    }
    if (body.action === "pr_diff") return await readPullRequestDiff(t.token, repo, n, fetchFn);
    if (acc.readOnly) return { error: "error: " + noPrNote(repo) };
    if (body.action === "pr_review") return postedReview(await reviewNow(t.token, repo, n, body, fetchFn), n);
    if (body.action === "autofix") {
      if (!/^[a-z0-9][a-z0-9-]{2,40}$/.test(chat)) return { error: "error: not a local chat" };
      const on = body.on !== false;
      const pr = await gh(t.token, "/repos/" + repo + "/pulls/" + n, { fetchFn }).catch(() => null);
      if (!pr || !pr.ok || !pr.data) return { error: "error: " + (ghTrouble(pr) || "GitHub shows no pull request #" + n + " in " + repo) };
      const head = pr.data.head || {}, branch = String(head.ref || "");
      if (on && pr.data.state !== "open") return { error: "error: pull request #" + n + " is " + (pr.data.merged ? "merged" : pr.data.state) + ", so there is nothing to watch" };
      if (on && !(head.repo && String(head.repo.full_name || "").toLowerCase() === repo.toLowerCase())) return { error: "error: pull request #" + n + " comes from a fork; Coder can't push fixes to it" };
      await setChatAutofix(bucket, uid, chat, { repo, branch, pr: n, on });
      return { ok: true, text: on ? "Auto-fix is on for pull request #" + n + " (" + branch + "): while the desktop app is open, Coder looks every 2 minutes at its checks and at review comments by you or by teammates who can push to the repository, and fixes them in this chat, with your Grok (at most 6 fixes an hour, and 3 in a row without you writing here). Comments by anyone else are ignored." : "Auto-fix is off for pull request #" + n + "." };
    }
    const op = String(body.op || "");
    if (!["ready", "draft", "resolve", "reply", "comment"].includes(op)) return { error: "error: op is ready, draft, resolve, reply or comment" };
    return await updatePullRequest(t.token, repo, n, { op, commentId: body.comment_id, body: body.body }, { fetchFn });
  } catch { return { error: "error: " + GITHUB_UNREACHED }; }
}

/**
 * A pull request's title, description and diff (every file GitHub gives, 3,000 at most; its patches bounded), for the review tool
 * in a GitHub workspace. What is left out is said, by name, and a list GitHub failed to give is an error (GH5, 2026-12-22: the
 * first 100 files were read as all of them, and a failed list as "0 file(s) changed").
 */
export const DIFF_MAX = 200_000;
export async function readPullRequestDiff(token, repo, n, fetchFn = fetch) {
  const pr = await gh(token, "/repos/" + repo + "/pulls/" + n, { fetchFn }).catch(() => null);
  if (!pr || !pr.ok || !pr.data) return { error: "error: " + (ghTrouble(pr) || "GitHub shows no pull request #" + n + " in " + repo) };
  const f = await prFiles(token, repo, n, fetchFn);
  if (!f.ok && !f.data.length) return { error: "error: GitHub did not give pull request #" + n + "'s files: " + f.why + ". Nothing was reviewed." };
  let size = 0;
  const left = [], files = [];
  for (const x of f.data) {
    const h = "--- " + x.filename + " (" + x.status + ", +" + (x.additions || 0) + " -" + (x.deletions || 0) + ")\n", patch = String(x.patch || "(no text diff)");
    if (size >= DIFF_MAX) { left.push(x.filename); continue; }
    const room = DIFF_MAX - size;
    files.push(h + (patch.length > room ? patch.slice(0, room) + "\n(cut: " + (patch.length - room) + " more characters of this file's diff left out)" : patch));
    size += h.length + patch.length;
  }
  const d = pr.data, all = Math.max(f.data.length, Number(d.changed_files) || 0);
  const notes = [
    ...(left.length ? ["The diffs of " + left.length + " more files are left out, as this pull request is large. Say so in the review. They are: " + left.slice(0, 200).join(", ") + (left.length > 200 ? " and " + (left.length - 200) + " more" : "") + "."] : []),
    ...(!f.ok ? ["GitHub did not give the rest of the files: " + f.why + ". Say in the review that some are missing."] : all > f.data.length ? ["GitHub gives at most " + f.data.length + " of the " + all + " files; the others are left out. Say so in the review."] : []),
  ];
  const desc = String(d.body || "");
  return { text: "Pull request #" + n + " in " + repo + ": " + String(d.title || "") + " (" + String((d.head && d.head.ref) || "") + " into " + String((d.base && d.base.ref) || "") + ", " + (d.merged ? "merged" : d.state) + (d.draft ? ", draft" : "") + ")\n" + (desc.length > 4000 ? desc.slice(0, 4000) + " [cut: " + (desc.length - 4000) + " more characters]" : desc) + "\n\n" + all + " file(s) changed" + (notes.length ? ". " + notes.join(" ") : "") + ":\n\n" + files.join("\n\n") };
}

/**
 * CLONING A GITHUB REPOSITORY FOR A LOCAL CHAT (owner, 2026-12-10): POST DESKTOP_GIT_PATH from the desktop app's MAIN PROCESS
 * (desktop/local.js gitToken), before any chat exists, so a private repository clones with the GitHub connection made in Coder,
 * not the computer's own git sign-in. The same checks as a local chat's calls except the chat (signed in, in CODER_USERS, the
 * app's credential, no Origin: a web page can never send this), and a READ token only (localGitToken, write never), for the
 * one repository the person's connection can see. → { token, kind } | { none: true } | { error }. Never logged or kept.
 */
export const DESKTOP_GIT_PATH = "/api/coder/desktop/git-token";
export async function handleDesktopGitToken(request, env, deps) {
  if (request.method !== "POST") return answer({ error: "method" }, 405);
  const bucket = env && env.CODER_BUCKET;
  if (!bucket) return answer({ error: "storage is not available" }, 503);
  if (request.headers.get("origin") !== null) return answer({ error: "only the desktop app can do this" }, 403);
  const who = await signedIn(request, env, deps);
  if (who.res) return who.res;
  const uid = who.user.id;
  if (!(await desktopOk(env, bucket, uid, request.headers.get(DESKTOP_HEADER)))) return answer({ error: "only the desktop app can do this" }, 403);
  let body = null;
  try { body = JSON.parse(await bodyText(request)); } catch { body = null; }
  if (!body || typeof body !== "object") return answer({ error: "error: Coder's server could not read that" }, 400);
  return answer(await localGitToken(env, bucket, uid, { repo: body.repo, write: false }, { fetchFn: (deps && deps.fetchFn) || fetch, appJwtFn: (deps && deps.appJwtFn) || appJwt }));
}

/**
 * A LOCAL CHAT'S GIT TOKEN (owner, 2026-12-10: "Yes bro bring it back pls"): a local chat pushes, pulls and fetches with the
 * GitHub connection the person made in Coder, as the old cloud chats did, not the computer's own git sign-in. Asked by the
 * desktop app's runner (handleLocalEnv's checks: signed in, in CODER_USERS, the app's credential, one of their local chats),
 * for ONE repository, only when their GitHub connection can see it (and push to it, for `write`). The token is Coder's GitHub
 * App's installation token limited to that one repository, Contents only (read, or read and write), lasting an hour; where
 * the App can't make one (not installed on it, no App key), the person's own GitHub connection token. The runner uses it for
 * one git command, through git's environment (container/local-git.mjs gitAuth); it is never logged or kept here.
 * → { token, kind, expires? } | { none: true } (no GitHub connection: the computer's own git) | { error }.
 */
export async function localGitToken(env, bucket, uid, body, { fetchFn = fetch, appJwtFn = appJwt } = {}) {
  const repo = String((body && body.repo) || "").trim();
  if (!REPO_NAME.test(repo)) return { error: "error: this folder's GitHub repository could not be read" };
  const write = !!(body && body.write === true);
  let kind = "auth";
  const t = await userToken(env, bucket, uid, { fetchFn, onFail: (k) => { kind = k; } });
  // (GitHub out of reach while the sign-in is renewed: said, not read as "no GitHub connection". GH7, 2026-12-22.)
  if (!t) return kind === "network" ? { error: "error: " + GITHUB_UNREACHED } : { none: true };
  const acc = await repoAccess(t.token, repo, { fetchFn, say: true });
  if (!acc.ok) return { error: "error: " + (acc.why || "your GitHub connection can't reach " + repo + ". Is Coder's GitHub App installed on it? (Repositories)") };
  if (write && acc.readOnly) return { error: "error: your GitHub connection can read " + repo + " but not push to it" };
  const fn = String((acc.data && acc.data.full_name) || "");
  const name = REPO_NAME.test(fn) ? fn : repo;
  const jwt = await Promise.resolve().then(() => appJwtFn(env)).catch(() => null);
  if (jwt) {
    const h = { authorization: "Bearer " + jwt, accept: "application/vnd.github+json", "user-agent": "gofarther-coder" };
    try {
      const i = await fetchFn("https://api.github.com/repos/" + name + "/installation", { headers: h });
      const ij = i.ok ? await i.json().catch(() => null) : null;
      if (ij && Number(ij.id) > 0) {
        const r = await fetchFn("https://api.github.com/app/installations/" + Number(ij.id) + "/access_tokens", { method: "POST", headers: { ...h, "content-type": "application/json" }, body: JSON.stringify({ repositories: [name.split("/")[1]], permissions: { contents: write ? "write" : "read" } }) });
        const j = r.ok ? await r.json().catch(() => null) : null;
        if (j && typeof j.token === "string" && j.token) return { token: j.token, kind: "app", ...(typeof j.expires_at === "string" ? { expires: j.expires_at } : {}) };
      }
    } catch { /* the person's own connection instead */ }
  }
  return { token: t.token, kind: "user" };
}

/**
 * pull_request's answer, mid-turn (2026-11-16): the chat's pull request in `body.repo` (one of its other repositories) or its
 * own, opened now from the chat's branch (draft when asked), or the open one updated by the push the machine just made. Saved
 * on the chat at once (meta.pr, or meta.prs for another repository), so the turn's end neither opens it again nor forgets it.
 * Never in a job started from GitHub, nor for a read-only repository. → { number, url, draft, existed, noDraft } (`noDraft`: a draft was asked for and the plan has none) or { error }.
 */
export async function prOpenNow(env, bucket, uid, id, meta, body, { fetchFn = fetch, token = "" } = {}) {
  if (meta.jobFromGithub === true || meta.kind === "gloopy") return { error: "error: pull requests are opened from a chat on gofarther.dev, not in a job started from GitHub" };
  const title = String(body.title || "").trim().slice(0, GH_TITLE_MAX);
  if (!title) return { error: "error: the pull request needs a title" };
  const want = String(body.repo || "").trim();
  const x = want ? (Array.isArray(meta.repos) ? meta.repos : []).find((r) => r && String(r.repo).toLowerCase() === want.toLowerCase()) : null;
  if (want && !x && want.toLowerCase() !== String(meta.repo).toLowerCase()) return { error: "error: " + want.slice(0, 100) + " is not one of this chat's repositories" };
  const repo = x ? x.repo : meta.repo, baseWas = x ? x.base : meta.base;
  if (x ? x.readOnly : meta.readOnly) return { error: "error: " + noPrNote(repo) };
  const t = token ? { token } : await userToken(env, bucket, uid, { fetchFn });
  if (!t) return { error: "error: the owner's GitHub connection has ended; they sign in to GitHub again on gofarther.dev" };
  // THE BASE AND BRANCH ASKED FOR (live, 2026-11-25: "a new branch and a pull request into main" used the chat's branch and
  // went into another coder/* branch): an explicit base or branch is honoured; with none, the base is the repository's
  // default branch, as `gh pr create` does, never the branch the chat started from.
  if (body.base != null && body.base !== "" && !branchNameOk(body.base)) return { error: "error: " + String(body.base).slice(0, 100) + " is not a branch name" };
  if (body.branch != null && body.branch !== "" && !branchNameOk(body.branch)) return { error: "error: " + String(body.branch).slice(0, 100) + " is not a branch name" };
  const askedBase = branchNameOk(body.base);
  const base = askedBase || (await defaultBranchOf(t.token, repo, baseWas, fetchFn));
  const head = branchNameOk(body.branch) || meta.branch;
  if (head === base) return { error: "error: the pull request's branch and base are both " + head + "; name another branch or base" };
  if (head !== meta.branch) {
    const b = await branchAt(t.token, repo, meta.branch, head, fetchFn);
    if (!b.ok) return { error: "error: " + b.why };
  }
  const had = head === meta.branch ? (x ? meta.prs && meta.prs[repo] : meta.pr) : null;
  const open = had ? await prStillOpen(t.token, repo, had, fetchFn) : null;
  let pr = open, existed = !!open;
  const link = await chatLinkFor(env, bucket, uid, meta, id).catch(() => "");
  // (Whole, up to GitHub's 65,536 characters with the line below it; it was cut at 8,000 and nothing said. GH14, 2026-12-22.)
  const credit = madeWith(link, meta.attribution);
  const text = String(body.body || "").slice(0, GH_BODY_MAX - credit.length) + credit;
  if (!pr) {
    pr = await openPullRequest(t.token, repo, { head, base, title, body: text, draft: body.draft === true }, fetchFn).catch(() => ({ why: GITHUB_UNREACHED }));
    if (pr && pr.existed) existed = true;
  }
  const noDraft = !!(pr && pr.noDraft === true);
  if (noDraft) { pr = { ...pr }; delete pr.noDraft; }
  if (!pr || !pr.number) return { error: "error: GitHub did not open the pull request: " + prFailNote(repo, base, head, pr, "is there a commit on " + head + " that " + base + " lacks?") };
  // AN OPEN PULL REQUEST IS UPDATED FOR REAL (live, 2026-11-25): its title and description are changed on GitHub and GitHub's
  // answer checked, so "updated" is never said for a change GitHub did not make. (A base asked for moves it too.)
  if (existed) {
    const e = await editPullRequest(t.token, repo, pr.number, { title, body: text, ...(askedBase ? { base: askedBase } : {}) }, fetchFn).catch(() => ({ ok: false, why: "GitHub could not be reached" }));
    if (!e.ok) return { error: "error: GitHub did not update pull request #" + pr.number + "'s title and description: " + String(e.why || "no answer").slice(0, 300) + ". The branch was pushed; tell the owner the title and description are unchanged." };
    if (e.url) pr = { ...pr, url: e.url };
  }
  const cur = (await getJson(bucket, metaKey(uid, id), null)) || meta;
  // (Only the chat's own branch's pull request is the chat's: the one Auto-fix watches.)
  if (head === meta.branch) {
    const next = x ? { ...cur, prs: { ...(cur.prs || {}), [repo]: pr } } : { ...cur, pr, pushed: true };
    await bucket.put(metaKey(uid, id), JSON.stringify(next), { httpMetadata: { contentType: "application/json" } });
  }
  return { number: pr.number, url: pr.url, repo, base, head, draft: !existed && !noDraft && body.draft === true, existed, ...(noDraft ? { noDraft: true } : {}) };
}
