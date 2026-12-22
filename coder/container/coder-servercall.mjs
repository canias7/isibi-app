/**
 * THE AGENT'S CALLS TO CODER'S SERVER, AND request_secret'S OTHER NAME (kept from coder-envtools.mjs when the cloud environment
 * tools were deleted, 2026-12-05, the owner: "delete the cloud stuff. Delete it.").
 *
 * envCaller: how a chat's runner asks Coder's server for what only the server holds (a page it publishes, a connector's
 * resources, the plugin, skill and guide lists; a cloud job's pull request calls). A local chat's runner uses it with the
 * person's sign-in (container/coder-local.mjs, src/coder-envapi.mjs handleLocalEnv).
 *
 * REMOTE_TOOL_NAMES: Claude Code's name for request_secret, its claude-code-remote MCP server's request_credential
 * (hooks.md: "MCP tools follow the naming pattern mcp__<server>__<tool>"), so its hooks and permission rules name it so.
 * Coder's hooks see that name (coder-hooks.mjs CC_TOOL); a rule with it, with the whole server (mcp__claude-code-remote) or
 * with a wildcard holds for it, as one with Coder's own name does (coder-perms.mjs). Gloopy uses request_secret, so it stays.
 *
 * No Node modules here.
 */
export const REMOTE_SERVER = "claude-code-remote";
export const REMOTE_TOOL_NAMES = Object.freeze({ request_secret: "mcp__" + REMOTE_SERVER + "__request_credential" });
/**
 * THE SERVER'S OTHER NAMES (D2 of recheck 3, 2026-11-14; self-hosted-environments-configuration.md: "The control plane
 * registers the server under one of three names, depending on how the session was created. Claude Code matches the name in a
 * rule exactly, including case"): a rule, a matcher or an `if` written with any of the three holds, each matched exactly.
 */
export const REMOTE_SERVER_NAMES = Object.freeze([REMOTE_SERVER, "Claude_Code_Remote", "bf7c680d-5fdc-5ef4-b4a0-abadb619bf0a"]);
const REMOTE_BY_NAME = new Set(Object.values(REMOTE_TOOL_NAMES));
/** The other two names of the tool (`mcp__claude-code-remote__x` → `mcp__Claude_Code_Remote__x`, …), else []. */
export function remoteAliases(name) {
  const t = String(name ?? ""), p = "mcp__" + REMOTE_SERVER + "__";
  return REMOTE_BY_NAME.has(t) ? REMOTE_SERVER_NAMES.slice(1).map((s) => "mcp__" + s + "__" + t.slice(p.length)) : [];
}
/** Where the server's definition came from, as Claude Code's hook inputs give it (`mcp_server.source`). */
export const REMOTE_SOURCE = "dynamic";

/** The actions whose whole answer goes back to the tool that asked (coder-resources.mjs, coder-plugins.mjs, coder-projects.mjs). */
export const WHOLE_ANSWER = new Set(["artifact", "mcp_resources", "mcp_wait", "plugins_list", "plugins_search", "plugins_install", "skills_owner", "skills_catalog", "connectors_fit", "guide_share", "feedback_queue", "projects"]);
// (pull_request's base and head, kept: live, 2026-11-26, they were dropped here, so the card under the answer and the step's
// detail named the chat's branch for a pull request opened from the branch the owner named.)
const branchOk = (v) => (typeof v === "string" && /^[A-Za-z0-9._\/-]{1,250}$/.test(v) ? v : "");
export const prBranches = (j) => ({ ...(branchOk(j && j.base) ? { base: j.base } : {}), ...(branchOk(j && j.head) ? { head: j.head } : {}) });
/** Bodies at least this big go gzipped, marked with BODY_HEADER (a header of Coder's own, so nothing on the way unpacks it). */
export const PACK_MIN = 256 * 1024, BODY_HEADER = "x-coder-body";
export async function packBody(text) {
  const raw = new TextEncoder().encode(text);
  if (raw.length < PACK_MIN) return { body: text, headers: {} };
  // (CompressionStream, not node:zlib: the Worker loads this module too, and it runs without Node's modules.)
  const body = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
  return { body, headers: { [BODY_HEADER]: "gzip" } };
}
/**
 * A BIG PAGE OR ASSET SENT AS ITS OWN BYTES (PG14, 2026-12-22): the call's fields as JSON and the page's or file's bytes after
 * them, in one gzipped body: 4 bytes (the JSON's length, big-endian), the JSON, the bytes. BODY_HEADER says "frame", SIZE_HEADER
 * the whole length unpacked. Inside JSON, the server's Worker held a 31 MiB asset at over 800 MB (as base64) and a 31.5 MiB page
 * at 170 MB; a deployed one has 128. → { body, headers } or null (a small call, or another kind: packBody).
 */
export const SIZE_HEADER = "x-coder-size";
export async function frameBody(body) {
  if (!body || body.action !== "artifact") return null;
  const enc = new TextEncoder();
  let bytes = null, rest = null;
  if (body.op === "asset_upload" && typeof body.data === "string" && body.data.length >= PACK_MIN) {
    const { data, ...r } = body; rest = { ...r, frame: "bytes" };
    bytes = Buffer.from(data, "base64"); // (Only the runner sends: Node's own.)
  } else if (typeof body.html === "string" && body.html.length >= PACK_MIN) { const { html, ...r } = body; rest = { ...r, frame: "html" }; bytes = enc.encode(html); }
  if (!bytes) return null;
  const head = enc.encode(JSON.stringify(rest)), n = new Uint8Array(4);
  new DataView(n.buffer).setUint32(0, head.length);
  const packed = new Uint8Array(await new Response(new Blob([n, head, bytes]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
  return { body: packed, headers: { [BODY_HEADER]: "frame", [SIZE_HEADER]: String(4 + head.length + bytes.length) } };
}
/** How long an answer is waited for: 30 seconds, and for a big upload the time a slow connection (1 Mbit/s) needs. PG15, 2026-12-22. */
export const callMs = (sent) => 30_000 + Math.min(570_000, Math.ceil((sent && sent.byteLength ? sent.byteLength : 0) / 125));
/** The runner's way to Coder's server (its pass or the person's sign-in, in `via.headers`): the answer, or { error }. */
export function envCaller(via, fetchFn = fetch) {
  const url = String(via.url).replace(/\/api\/coder\/model$/, "/api/coder/environment");
  return async (body) => {
    let r;
    // (Big uploads sent compressed, 2026-12-07; Claude Code changelog: "large page uploads are now sent compressed".)
    const sent = (await frameBody(body)) || (await packBody(JSON.stringify(body)));
    try { r = await fetchFn(url, { method: "POST", headers: { ...via.headers, "content-type": "application/json", ...sent.headers }, body: sent.body, signal: AbortSignal.timeout(callMs(sent.body)) }); }
    catch { return { error: "error: Coder's server could not be reached" }; }
    const j = await r.json().catch(() => null);
    if (!j || typeof j !== "object") return { error: "error: Coder's server did not answer (" + r.status + ")" };
    // (A REPLY TO A COMMENT ON A PUBLIC PAGE, 2026-12-21, PG11: the server's "ask the owner first" comes as an error with ask: true
    // and the page's title; both go back with it, so page_comments shows the card. They were dropped here, so a local chat's
    // reply on a public page was refused every time, with no card.)
    if (typeof j.error === "string" && body && body.action === "artifact_comments" && j.ask === true) return { error: j.error.startsWith("error: ") ? j.error : "error: " + j.error, ask: true, ...(typeof j.title === "string" ? { title: j.title.slice(0, 200) } : {}) };
    if (typeof j.error === "string") return { error: j.error.startsWith("error: ") ? j.error : "error: " + j.error };
    // (Artifact and the MCP resource tools take the whole answer: coder-resources.mjs, 2026-11-23.)
    // (And the plugin, skill, guide, feedback and project tools, which read their lists and fields from it: the live test of
    // 2026-11-23 found search_plugins and suggest_plugin_install failing "did not answer", as their { ok, plugins } was dropped.)
    if (body && WHOLE_ANSWER.has(body.action)) return j;
    // (A git command's short-lived GitHub token, 2026-12-10: only for local-git.mjs gitAuth, never for a tool's answer.)
    // (Whether GitHub is connected in Coder, 2026-12-11: a GitHub workspace's connector tools are offered only then.)
    if (body && body.action === "gh_status") return { connected: j.connected === true };
    if (body && body.action === "git_token") return j.none === true ? { none: true } : typeof j.token === "string" && j.token ? { token: j.token } : { error: "error: Coder's server did not answer" };
    // (pull_request's answer, mid-turn: the pull request's number and link. Before 2026-11-16's fix it was dropped here, and
    // Coder was told the server "did not answer", so no pull request opened, then or at the turn's end.)
    if (body && body.action === "pull_request" && Number.isInteger(j.number) && j.number > 0) return { number: j.number, url: String(j.url || ""), repo: String(j.repo || ""), ...prBranches(j), draft: j.draft === true, existed: j.existed === true, ...(j.noDraft === true ? { noDraft: true } : {}) };
    // (`ok`: the server did it. pr_update and pr_comments show ✓ by it: dropped here before 2026-11-17, so ✕ showed on success.)
    return typeof j.text === "string" ? { text: j.text, ...(j.ok === true ? { ok: true } : {}) } : { error: "error: Coder's server did not answer" };
  };
}
