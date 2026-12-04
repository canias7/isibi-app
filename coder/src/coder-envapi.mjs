/**
 * CLAUDE CODE'S ENVIRONMENT TOOLS, CODER'S SERVER SIDE (the owner, 2026-11-14: "Do all the talk to you tools execpt for the
 * notify one"; container/coder-envtools.mjs has the tools, their checks and texts).
 *
 * Claude Code's get_environment, update_environment, create_environment and switch_environment are answered by its server,
 * which knows the environments as they are now. Here too:
 *   POST ENV_PATH (the machine, with its job's pass, like a connector call): { action: "get", environment_id? } for
 *     get_environment's answer, { action: "list", limit? } for list_environments', or { action: "check", tool, args } for a
 *     card's content (or why the call is refused);
 *   approveEnvChange (the page, when the owner approves a card: POST /projects/:id/envchange { tool, args }): the same
 *     checks again on the environment as it is then, and the change made; nothing is changed when a check fails.
 * Values of variables and network secrets never leave here for the machine.
 */
import { modelPass } from "./coder-model-gate.mjs";
import { userToken, readPullRequestComments, openPullRequest, prFailNote, postReview, updatePullRequest, editPullRequest, branchNameOk, defaultBranchOf, branchAt } from "./coder-github.mjs";
import { chatLinkFor, madeWith, prStillOpen, noPrNote } from "./coder-routes.mjs";
import { listEnvs, saveEnvList, readEnvData, writeEnvData, envIdFor, envIdOf, markUsed, envListOut } from "./coder-environments.mjs";
import { egressPass, machineKeyRules, EGRESS_PATH } from "./coder-egress.mjs";
import { pluginsApi } from "./coder-plugins.mjs";
import { artifactNow } from "./coder-artifacts.mjs";
import { commentsNow } from "./coder-artifact-live.mjs";
import { resourceCall, connectorWait } from "./coder-mcp.mjs";
import { signedIn, desktopOk, DESKTOP_HEADER } from "./coder-local.mjs";
import { envAnswer, envCard, sameCard, ENV_INPUT_CHECKS, ENV_CARD_TOOLS, planUpdate, planCreate, planSwitch, approvedText, envResultText } from "../container/coder-envtools.mjs";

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

/**
 * WHAT THE CHECKS READ (coder-envtools.mjs): this chat's environment, the owner's list, the settings of this chat's
 * environment, of those saved for its repositories, and of `also` (an environment asked about), and its repositories.
 */
export async function envState(env, bucket, uid, meta, also = []) {
  const list = await listEnvs(bucket, uid);
  const envId = meta.envId && list.some((e) => e.id === meta.envId) ? meta.envId : await envIdOf(bucket, uid, meta);
  const repos = chatRepos(meta);
  const mine = new Set(repos.map((r) => r.toLowerCase()));
  const ids = new Set([envId, ...also.filter((x) => typeof x === "string" && list.some((e) => e.id === x)), ...list.filter((e) => !e.archived && Array.isArray(e.repos) && e.repos.some((r) => mine.has(String(r).toLowerCase()))).map((e) => e.id)]);
  const data = {};
  for (const id of ids) data[id] = await readEnvData(env, bucket, uid, id);
  return { envId, list, data, repos };
}

/** THE MACHINE'S QUESTIONS (get_environment, and a card's checks), with its job's pass (as handleMcp). */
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
  let body = null;
  // (Up to 40 MB: an artifact's page, up to 16 MiB as Claude Code's, comes this way as JSON.)
  try { body = JSON.parse((await request.text()).slice(0, 40_000_000)); } catch { body = null; }
  if (!body || typeof body !== "object") return answer({ error: "error: Coder's server could not read that" }, 400);
  // CODER'S pr_read (2026-11-16): a pull request's comments, read here with the owner's GitHub token (never sent to the machine).
  if (body.action === "pr_read") return answer(await prRead(env, bucket, uid, meta, body));
  // CODER'S pull_request, NOW (2026-11-16, like Claude Code's cloud session): the machine pushed first; the pull request opens
  // here with the owner's token, and its number goes back to Coder (pr_read can then read it in the same turn).
  if (body.action === "pull_request") return answer(await prOpenNow(env, bucket, uid, id, meta, body));
  // CODER'S pr_update and pr_comments, NOW (2026-11-17, like Claude Code: ready, draft, resolve, reply and comments posted at once).
  if (body.action === "pr_update") return answer(await prUpdateNow(env, bucket, uid, meta, body));
  if (body.action === "pr_review") return answer(await prReviewNow(env, bucket, uid, meta, body));
  // CODER'S artifact, list_mcp_resources, read_mcp_resource AND wait_for_mcp_servers (2026-11-23, Claude Code's Artifact,
  // ListMcpResourcesTool, ReadMcpResourceTool and WaitForMcpServers): kept or asked now; never from GitHub.
  if (body.action === "artifact") return answer(await artifactNow(env, bucket, uid, meta, body, { now, chat: id }));
  // (Coder's page_comments tool, group B 2026-11-30: src/coder-artifact-live.mjs.)
  if (body.action === "artifact_comments") return answer(await commentsNow(env, bucket, uid, meta, body, { now, chat: id }));
  if ((body.action === "mcp_resources" || body.action === "mcp_wait") && (meta.jobFromGithub === true || meta.kind === "gloopy")) return answer({ error: "error: connectors are not used in a job started from GitHub" }, 403);
  if (body.action === "mcp_resources") return answer(await resourceCall(env, bucket, uid, meta, body));
  if (body.action === "mcp_wait") return answer(await connectorWait(env, bucket, uid, id, turn, meta, body));
  // (Never in a job started from GitHub, whose text strangers can write: the tools are not offered there either.)
  if (meta.jobFromGithub === true || meta.kind === "gloopy") return answer({ error: "error: the environment cannot be looked up or changed in a job started from GitHub" }, 403);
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
  const also = [body.action === "get" ? body.environment_id : body.args && typeof body.args === "object" ? body.args.environment_id : null];
  return answer(envAnswer(await envState(env, bucket, uid, meta, also), body));
}

/**
 * A LOCAL CHAT'S CALLS TO CODER'S SERVER (2026-12-04, Coder is local only): the same address, from the desktop app's runner on
 * the person's computer, with their sign-in and the app's credential (as its AI and connector calls: src/coder-local.mjs)
 * instead of a cloud job's pass. Before, every such call was refused ("not a job's call"), so a local chat could not publish
 * a page. Only what needs no Coder machine and no GitHub: pages (artifact, page comments), connector resources, and the
 * plugin, skill and guide lists. Pull requests are the person's own `gh` in a local chat, and it has no cloud environment.
 */
export const LOCAL_ENV_REFUSED = Object.freeze(["pr_read", "pull_request", "pr_update", "pr_review", "mcp_wait", "get", "list", "check"]);
export async function handleLocalEnv(request, env, deps, { now = Date.now() } = {}) {
  if (request.method !== "POST") return answer({ error: "method" }, 405);
  const bucket = env && env.CODER_BUCKET;
  if (!bucket) return answer({ error: "storage is not available" }, 503);
  if (request.headers.get("origin") !== null) return answer({ error: "local chats run only in the desktop app" }, 403);
  const who = await signedIn(request, env, deps);
  if (who.res) return who.res;
  const uid = who.user.id;
  if (!(await desktopOk(env, bucket, uid, request.headers.get(DESKTOP_HEADER)))) return answer({ error: "local chats run only in the desktop app" }, 403);
  const id = String(request.headers.get("x-coder-local-chat") || "");
  if (!/^[a-z0-9][a-z0-9-]{2,40}$/.test(id)) return answer({ error: "not a local chat" }, 403);
  const meta = await getJson(bucket, metaKey(uid, id), null);
  if (!meta || meta.where !== "local") return answer({ error: "not a local chat" }, 403);
  let body = null;
  try { body = JSON.parse((await request.text()).slice(0, 40_000_000)); } catch { body = null; }
  if (!body || typeof body !== "object") return answer({ error: "error: Coder's server could not read that" }, 400);
  const action = String(body.action || "");
  if (!action || LOCAL_ENV_REFUSED.includes(action)) return answer({ error: "error: that is not available in a local chat" }, 400);
  if (action === "artifact") return answer(await artifactNow(env, bucket, uid, meta, body, { now, chat: id }));
  if (action === "artifact_comments") return answer(await commentsNow(env, bucket, uid, meta, body, { now, chat: id }));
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
 * A MOVED CHAT'S NETWORK, AT ONCE (Claude Code: "requests through the session's HTTPS proxy follow the new environment's allowed
 * hosts"): its machine, when it runs something. → { taken: true } when the machine took it (or runs nothing now, and takes it
 * when it next does), else { taken: false, why }: what the result tells Coder (E2 of recheck 2, 2026-11-14: "the result says
 * exactly what changed on this machine and what did not").
 */
export async function pushNetwork(env, deps, uid, id, meta, data) {
  const unreached = { taken: false, why: "Coder's machine could not be reached" };
  if (!deps || typeof deps.container !== "function") return unreached;
  try {
    const egress = { url: String(env.CODER_PUBLIC_URL || "https://gofarther.dev").replace(/\/+$/, "") + EGRESS_PATH, chat: uid + "/" + id, turn: meta.turn, pass: await egressPass(env, uid + "/" + id, meta.turn) };
    const r = await deps.container(uid + "-" + id).fetch(new Request("http://coder/network", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ project: id, setup: { network: data.network }, secrets: meta.jobFromGithub ? [] : machineKeyRules(data.secrets), egress }) }));
    if (r.ok) return { taken: true };
    const j = await r.json().catch(() => null);
    const why = j && typeof j.why === "string" ? j.why.replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, 200) : "";
    return { taken: false, why: why ? "Coder's machine could not change its network: " + why : "Coder's machine did not answer (" + r.status + ")" };
  } catch { return unreached; }
}

/**
 * THE OWNER APPROVED A CARD (the page: POST /projects/:id/envchange { tool, args }): the call's checks again, on the
 * environment as it is now (Claude Code: "the call is refused, changing nothing, if it does not match the target as it is
 * when the user approves"), and what the card showed (`body.shown`) must still be what would be made; then the change.
 * `reachRunning(data)`: the route's push to every running chat of this chat's environment. Answers { ok, said, result,
 * envId, name, environments } or { error } (nothing changed): `said` the owner's words for an older card (it ended Coder's
 * turn), `result` what the call that waits on the card is told (A5 of the recheck, 2026-11-14: envResultText).
 * `waiting`: the card is one a step of Coder's waits on (its pid), in a job running now or paused (the route checked it).
 */
export async function approveEnvChange({ env, bucket, uid, id, meta, deps, body, reachRunning, waiting = false, at = Date.now() }) {
  const tool = body && typeof body.tool === "string" ? body.tool : "";
  if (!ENV_CARD_TOOLS.includes(tool) || !body.args || typeof body.args !== "object" || Array.isArray(body.args)) return { error: "That is not an environment change Coder proposed." };
  if (meta.status === "running" && !waiting) return { error: "Coder is still working on the last message." };
  const v = ENV_INPUT_CHECKS[tool](body.args);
  if (v.error) return { error: v.error.replace(/^error: /, "") };
  const args = v.args;
  const st = await envState(env, bucket, uid, meta, [args.environment_id]);
  // (What the card showed must still be what would be made: `shown`, the card as the page drew it.)
  const now = envCard(st, tool, args);
  if (now.error) return { error: now.error.replace(/^error: /, "") };
  if (!sameCard(body.shown, now.card)) return { error: "what the card shows no longer matches the environment as it is now; nothing was changed" };
  const fresh = async () => (await getJson(bucket, metaKey(uid, id), null)) || meta;
  if (tool === "update_environment") {
    const p = planUpdate(st, args);
    if (p.error) return { error: p.error.replace(/^error: /, "") };
    await writeEnvData(env, bucket, uid, st.envId, p.data);
    let list = st.list;
    // (Its name and its description, Claude Code's new_name and new_description, are the list's.)
    if (p.plan.rename || p.plan.description !== null) {
      const me = list.find((e) => e.id === st.envId);
      if (me) { if (p.plan.rename) me.name = p.plan.rename; if (p.plan.description !== null) { if (p.plan.description) me.description = p.plan.description; else delete me.description; } await saveEnvList(bucket, uid, list); }
    }
    // (Running chats are reached only when the network changed, the one part a running machine takes at once: a new name,
    // description, variables or setup script reach no running machine (variables come with a chat's next message, the
    // script with a fresh machine), and its "The environment changed: network …" note would be wrong. Live test, 2026-11-14.)
    if (typeof reachRunning === "function" && p.plan.network) await reachRunning(p.data).catch(() => 0);
    return { ok: true, said: approvedText({ kind: "update", name: p.name }), result: envResultText(now.card), envId: st.envId, name: p.plan.rename || p.name, environments: envListOut(list) };
  }
  if (tool === "create_environment") {
    const p = planCreate(st, args);
    if (p.error) return { error: p.error.replace(/^error: /, "") };
    const list = st.list;
    const newId = envIdFor(p.entry.name, list);
    // (Its description: Coder's reason, as Claude Code's "Also summarized in the new environment's description".)
    const entry = { id: newId, name: p.entry.name, at, repos: p.entry.repos, ...(p.entry.description ? { description: p.entry.description } : {}) };
    if (entry.repos.length) entry.used = at; // made for these repos: their next chat starts with it (Coder's pick for a repo's new chat)
    await writeEnvData(env, bucket, uid, newId, p.data);
    list.push(entry);
    await saveEnvList(bucket, uid, list);
    let moved = false, push = null;
    if (p.moves) {
      const m2 = await fresh();
      const next = { ...m2, envId: newId, envMoved: true };
      await bucket.put(metaKey(uid, id), JSON.stringify(next), { httpMetadata: { contentType: "application/json" } });
      // (What the push really did is the result's: E2 of recheck 2.)
      push = await pushNetwork(env, deps, uid, id, next, p.data);
      moved = true;
    }
    const from = (st.list.find((e) => e.id === st.envId) || { name: "Default" }).name;
    return { ok: true, said: approvedText({ kind: "create", name: entry.name, args, from }, { moved, stayWhy: p.stayWhy }), result: envResultText(now.card, { moved, stayWhy: p.stayWhy, name: entry.name, from, push }), envId: moved ? newId : st.envId, name: moved ? entry.name : (list.find((e) => e.id === st.envId) || { name: "Default" }).name, created: { id: newId, name: entry.name }, environments: envListOut(list) };
  }
  const p = planSwitch(st, args);
  if (p.error) return { error: p.error.replace(/^error: /, "") };
  const m2 = await fresh();
  const next = { ...m2, envId: p.target.id, envMoved: true };
  await bucket.put(metaKey(uid, id), JSON.stringify(next), { httpMetadata: { contentType: "application/json" } });
  // (A chat of this repo used it: Coder offers it first for the repo's next chat, as when a chat picks it.)
  if (meta.repo) await markUsed(bucket, uid, p.target.id, meta.repo).catch(() => {});
  const push = await pushNetwork(env, deps, uid, id, next, st.data[p.target.id]);
  return { ok: true, said: approvedText({ kind: "switch", name: p.target.name }), result: envResultText(now.card, { name: p.target.name, from: p.from, push }), envId: p.target.id, name: p.target.name, environments: envListOut(await listEnvs(bucket, uid)) };
}


/**
 * pr_read's answer: `body.pr` (a number, or a pull request's address) or this chat's own pull request, in `body.repo` (one of
 * this chat's repositories) or the chat's own. Not in a job started from GitHub. → { text } or { error }.
 */
export async function prRead(env, bucket, uid, meta, body, { fetchFn = fetch } = {}) {
  if (meta.jobFromGithub === true || meta.kind === "gloopy") return { error: "error: pull requests are read from a chat on gofarther.dev, not in a job started from GitHub" };
  const repos = chatRepos(meta);
  let repo = typeof body.repo === "string" ? body.repo.trim() : "";
  let n = Number(body.pr);
  const url = /^https:\/\/github\.com\/([A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100})\/pull\/(\d{1,9})/.exec(String(body.pr || ""));
  if (url) { repo = url[1]; n = Number(url[2]); }
  if (!repo) repo = meta.repo || "";
  const known = repos.find((r) => r.toLowerCase() === repo.toLowerCase());
  if (!known) return { error: "error: " + (repo || "that repository") + " is not one of this chat's repositories (" + (repos.join(", ") || "none") + ")" };
  if (!(Number.isInteger(n) && n > 0)) n = meta.pr && known === meta.repo ? Number(meta.pr.number) : 0;
  if (!(Number.isInteger(n) && n > 0)) return { error: "error: this chat has no pull request yet; give its number" };
  const t = await userToken(env, bucket, uid, { fetchFn });
  if (!t) return { error: "error: the owner's GitHub connection has ended; they sign in to GitHub again on gofarther.dev" };
  try { return await readPullRequestComments(t.token, known, n, { fetchFn }); } catch { return { error: "error: GitHub could not be reached" }; }
}

/** The pull request a pr_* call means, for writing: one of the chat's repositories it may write to, and a number. */
async function prTarget(env, bucket, uid, meta, body, fetchFn) {
  if (meta.jobFromGithub === true || meta.kind === "gloopy") return { error: "error: nothing is posted on GitHub as the owner in a job started from GitHub" };
  const repos = chatRepos(meta);
  let repo = typeof body.repo === "string" ? body.repo.trim() : "", n = Number(body.pr);
  const url = /^https:\/\/github\.com\/([A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100})\/pull\/(\d{1,9})/.exec(String(body.pr || ""));
  if (url) { repo = url[1]; n = Number(url[2]); }
  if (!repo) repo = meta.repo || "";
  const known = repos.find((r) => r.toLowerCase() === repo.toLowerCase());
  if (!known) return { error: "error: " + (repo || "that repository") + " is not one of this chat's repositories (" + (repos.join(", ") || "none") + ")" };
  const x = (Array.isArray(meta.repos) ? meta.repos : []).find((r) => r && String(r.repo).toLowerCase() === known.toLowerCase());
  if (x ? x.readOnly : known === meta.repo && meta.readOnly) return { error: "error: " + noPrNote(known) };
  if (!(Number.isInteger(n) && n > 0)) { const own = known === meta.repo ? meta.pr : meta.prs && meta.prs[known]; n = own ? Number(own.number) : 0; }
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
  const comments = (Array.isArray(body.comments) ? body.comments : []).slice(0, 30);
  const x = await postReview(g.token, g.repo, g.n, { summary: String(body.summary || "").slice(0, 4000), comments }, fetchFn).catch(() => null);
  return x && x.ok ? { ok: true, text: "Review posted on pull request #" + g.n + (x.inline ? "" : " (as one comment: GitHub took no line comments)") + ": " + String(x.url || "") } : { error: "error: GitHub did not post the review on pull request #" + g.n };
}

/**
 * pull_request's answer, mid-turn (2026-11-16): the chat's pull request in `body.repo` (one of its other repositories) or its
 * own, opened now from the chat's branch (draft when asked), or the open one updated by the push the machine just made. Saved
 * on the chat at once (meta.pr, or meta.prs for another repository), so the turn's end neither opens it again nor forgets it.
 * Never in a job started from GitHub, nor for a read-only repository. → { number, url, draft, existed } or { error }.
 */
export async function prOpenNow(env, bucket, uid, id, meta, body, { fetchFn = fetch, token = "" } = {}) {
  if (meta.jobFromGithub === true || meta.kind === "gloopy") return { error: "error: pull requests are opened from a chat on gofarther.dev, not in a job started from GitHub" };
  const title = String(body.title || "").trim().slice(0, 200);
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
  const text = String(body.body || "").slice(0, 8000) + madeWith(link, meta.attribution);
  if (!pr) {
    pr = await openPullRequest(t.token, repo, { head, base, title, body: text, draft: body.draft === true }, fetchFn).catch(() => null);
    if (pr && pr.existed) existed = true;
  }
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
  return { number: pr.number, url: pr.url, repo, base, head, draft: !existed && body.draft === true, existed };
}
