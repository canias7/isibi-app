/**
 * WHAT A CHAT'S RUNNER ASKS CODER'S SERVER (POST ENV_PATH, "/api/coder/environment": the address is kept, its name is from
 * the cloud environment tools it first served, which were deleted on 2026-12-05, the owner: "delete the cloud stuff. Delete it.").
 *   handleLocalEnv: a local chat's runner, with the person's sign-in and the desktop app's credential: pages (artifact, page
 *     comments), connector resources, an installed plugin's files, and the plugin, skill and guide lists.
 *   handleEnvApi: a cloud job, with its job's pass: the same, and its pull request calls (GitHub is the cloud chats' only).
 * Nothing here looks up or changes a cloud environment any more.
 */
import { coderSkillFile } from "./coder-skills-page.mjs";
import { modelPass } from "./coder-model-gate.mjs";
import { userToken, readPullRequestComments, openPullRequest, prFailNote, postReview, updatePullRequest, editPullRequest, branchNameOk, defaultBranchOf, branchAt, gh, ghTrouble, prFiles, GH_BODY_MAX, GITHUB_UNREACHED } from "./coder-github.mjs";
import { chatLinkFor, madeWith, prStillOpen, noPrNote } from "./coder-routes.mjs";
import { skillFile } from "./mate-skills.mjs";
import { pluginsApi } from "./coder-plugins.mjs";
import { artifactNow } from "./coder-artifacts.mjs";
import { commentsNow } from "./coder-artifact-live.mjs";
import { resourceCall, connectorWait, mateMeta, sideOfChat } from "./coder-mcp.mjs";
import { signedIn, desktopOk, DESKTOP_HEADER, privateView } from "./coder-local.mjs";
import { isPrivateChat, privateMeta, PRIVATE_NOT_KEPT } from "../container/coder-private.mjs";
import { pullRefOf, GH_REVIEW_MAX, GH_TITLE_MAX } from "../container/coder-prref.mjs";
import { canPush } from "./coder-ghcloud.mjs";
import { githubToolNo, ACTION_TOOL } from "./coder-ghgate.mjs";
import { branchIn } from "./coder-prfix.mjs";
import { makeMedia } from "./gloopy-media.mjs";
import { metered } from "./plan-meter.mjs";
import { withoutPlan } from "./plan-lock.mjs";
import { watchAsk } from "./gloopy-watches.mjs";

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
  // (GITHUB OFF, OR THIS TOOL ON NEVER, 2026-12-27: refused here too, whatever the chat's machine was told when its turn began.)
  if (Object.hasOwn(ACTION_TOOL, String(body.action))) { const no = await githubToolNo(bucket, uid, ACTION_TOOL[body.action]); if (no) return answer({ error: "error: " + no }); }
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
  if (body.action === "mcp_resources") return answer(await resourceCall(env, bucket, uid, meta, body, { chat: id }));
  if (body.action === "mcp_wait") return answer(await connectorWait(env, bucket, uid, id, turn, meta, body));
  // (A FILE OF A MATE'S SKILL, 2026-12-26: its bytes, for the machine to put beside the skill's words.)
  if (body.mateSkillFile && meta.kind === "gloopy" && meta.jobFromGithub !== true) return skillFile(bucket, uid, body.mateSkillFile);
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
  // (A file of one of the person's own skills, once it was loaded: coder-skills-page.mjs.)
  if (body.coderSkillFile) return coderSkillFile(bucket, uid, body.coderSkillFile);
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
export const LOCAL_ENV_REFUSED = Object.freeze(["mcp_wait"]);
/** GitHub's actions, a cloud chat's only since 2026-12-24. The runner of an installed app from before may still ask for one in a local
 * chat: it gets a plain answer, and does its git with the computer's own (gh_status and git_token, below). */
export const LOCAL_GITHUB_ACTIONS = Object.freeze(["pr_read", "pull_request", "pr_update", "pr_review", "pr_diff", "pr_own", "autofix"]);
export const LOCAL_GITHUB_SAID = "error: Coder's GitHub works in cloud chats only. In a chat on this computer, use the computer's own git and gh.";
/** And in a private chat: pages (2026-12-19), and a shared guide (2026-12-22), which is kept on the server. */
export const PRIVATE_ENV_REFUSED = Object.freeze(["artifact", "artifact_comments", "guide_share"]);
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
  // Pages, which would be kept with the chat, are refused in it.)
  const priv = isPrivateChat(id);
  const meta = mateMeta(priv ? privateMeta(id) : await getJson(bucket, metaKey(uid, id), null), request);
  if (!meta || meta.where !== "local") return answer({ error: "not a local chat" }, 403);
  const body = await bodyFields(request);
  if (!body || typeof body !== "object") return answer({ error: "error: Coder's server could not read that" }, 400);
  const action = String(body.action || "");
  if (priv) {
    if (PRIVATE_ENV_REFUSED.includes(action)) return answer({ error: "error: that is not available in a private chat. " + PRIVATE_NOT_KEPT }, 400);
    bucket = privateView(bucket, uid, id, sideOfChat(meta));
  }
  // (Asked by an app from before 2026-12-24: GitHub is not connected for a local chat, and there is no token for its git, which then
  // goes with the person's own sign-in.)
  if (action === "gh_status") return answer({ connected: false });
  if (action === "git_token") return answer({ none: true });
  if (LOCAL_GITHUB_ACTIONS.includes(action)) return answer({ error: LOCAL_GITHUB_SAID }, 400);
  if (!action || LOCAL_ENV_REFUSED.includes(action)) return answer({ error: "error: that is not available in a local chat" }, 400);
  // (WITHOUT A PLAN, 2026-12-31: nothing of a turn's is done here; a plugin's own files can still be fetched. plan-lock.mjs.)
  if (action !== "plugin_zip") { const no = await withoutPlan(env, uid, who.user.email); if (no) return no; }
  if (action === "artifact") return answer(await artifactNow(env, bucket, uid, meta, body, { now, chat: id, cloudPaused }));
  if (action === "artifact_comments") return answer(await commentsNow(env, bucket, uid, meta, body, { now, chat: id, cloudPaused }));
  if (action === "mcp_resources") return answer(await resourceCall(env, bucket, uid, meta, body, { chat: id }));
  // (MATE ON THIS COMPUTER, 2026-12-25: a picture or a video made for it; the file goes back and nothing of it is kept here.)
  if (action === "mate_media" && !priv) return answer(await makeMedia(env, bucket, { uid, local: true }, body.ask, { now, fetchFn: metered(env, uid, { fetchFn: (deps && deps.fetchFn) || fetch, who: "media", email: who.user.email, ctx: deps && deps.ctx }) }));
  if (action === "mate_watch" && !priv) return answer(await watchAsk(env, bucket, { uid, email: who.user.email, chat: id }, body.ask, { now, fetchFn: (deps && deps.fetchFn) || fetch, ctx: deps && deps.ctx }));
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
  // (IN A TURN AUTO-FIX STARTED, only the comments of those who can push are read: the owner's decision, 2026-12-22.)
  const login = body.pushersOnly === true ? String(((await getJson(bucket, "coder/" + uid + "/github.json", null)) || {}).login || "").toLowerCase() : "";
  const only = body.pushersOnly === true ? async (x) => (!!login && x.toLowerCase() === login) || canPush(t.token, known, x, fetchFn) : null;
  try { return read ? await read(t.token, known, n, fetchFn) : await readPullRequestComments(t.token, known, n, { fetchFn, only }); } catch { return { error: "error: GitHub could not be reached" }; }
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

/**
 * A pull request's title, description and diff (every file GitHub gives, 3,000 at most; its patches bounded), for the review tool. What is left out is said, by name, and a list GitHub failed to give is an error (GH5, 2026-12-22: the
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
 * A TOKEN FOR THE COMPUTER'S GIT: NONE SINCE 2026-12-24. An installed desktop app from before asks for one before it clones a
 * repository or lists its branches (POST DESKTOP_GIT_PATH). It is told there is none, and uses the computer's own git sign-in.
 */
export const DESKTOP_GIT_PATH = "/api/coder/desktop/git-token";
export const handleDesktopGitToken = (request) => (request.method === "POST" ? answer({ none: true }) : answer({ error: "method" }, 405));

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
  const own = branchIn(meta, repo), head = branchNameOk(body.branch) || own;
  if (head === base) return { error: "error: the pull request's branch and base are both " + head + "; name another branch or base" };
  if (head !== own) {
    const b = await branchAt(t.token, repo, own, head, fetchFn);
    if (!b.ok) return { error: "error: " + b.why };
  }
  const had = head === own ? (x ? meta.prs && meta.prs[repo] : meta.pr) : null;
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
  if (head === own) {
    const next = x ? { ...cur, prs: { ...(cur.prs || {}), [repo]: pr } } : { ...cur, pr, pushed: true };
    await bucket.put(metaKey(uid, id), JSON.stringify(next), { httpMetadata: { contentType: "application/json" } });
  }
  return { number: pr.number, url: pr.url, repo, base, head, draft: !existed && !noDraft && body.draft === true, existed, ...(noDraft ? { noDraft: true } : {}) };
}
