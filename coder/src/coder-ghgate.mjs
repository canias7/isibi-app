// GITHUB'S SWITCH AND ITS TOOLS' ALLOW, ASK, NEVER, CHECKED ON THE SERVER (2026-12-27). The Connectors page's GitHub has an
// On/Off (kept as `off` in the connection's own record, coder-github.mjs) and a choice for each of Coder's GitHub tools (kept
// with the other tools' choices, tools.json). Coder is not offered a tool that is off (toolsPageFor); this is the second
// check, for everything that reaches GitHub without asking the chat's machine: a job's own calls (coder-envapi.mjs), its git
// and gh (coder-git.mjs, coder-egress.mjs), the end of a turn (coder-routes.mjs) and what GitHub's news starts.
//
// "Ask" is asked in the chat, before the call: here only Never and off are refused.
import { getJson } from "./coder-store.mjs";
import { cleanToolChoices, GITHUB_ROWS } from "../container/coder-toolchoices.mjs";
import { githubOffNow, GITHUB_OFF } from "./coder-github.mjs";

const NAMES = Object.freeze(Object.fromEntries(GITHUB_ROWS.map((r) => [r.tool, r.name])));
/** What a refused tool's answer says. */
export const neverSaid = (tool) => (NAMES[tool] || tool) + " is set to Never. Change it in Plugins, under Connectors, GitHub.";
/** Every GitHub tool on Never: what a turn is sent while GitHub is off. */
export const ALL_NEVER = Object.freeze(Object.fromEntries(GITHUB_ROWS.map((r) => [r.id, "deny"])));

/** → { off, no(tool) }: `no` says why a GitHub tool may not be used now, or "" when it may. */
export async function githubGate(bucket, uid) {
  const [off, saved] = await Promise.all([githubOffNow(bucket, uid), getJson(bucket, "coder/" + uid + "/tools.json", {})]);
  const c = cleanToolChoices(saved);
  return { off, no: (tool) => (off ? GITHUB_OFF : c["github:" + tool] === "deny" ? neverSaid(tool) : "") };
}
/** One tool's answer. */
export const githubToolNo = async (bucket, uid, tool) => (await githubGate(bucket, uid)).no(tool);

/** The tool a job's call to Coder's server is, by its action. */
export const ACTION_TOOL = Object.freeze({ pr_read: "pr_read", pull_request: "pull_request", pr_update: "pull_request", pr_review: "pr_comments", pr_diff: "review" });
/** The tool one of `gh`'s requests is: a change to the pull requests, to what is said on them, or to the code; or a pull request read. */
export function ghRequestTool(method, path) {
  // (As GitHub reads the address: %70ulls is pulls, "//" is "/", and one more "/" at the end is nothing.)
  let at = String(path || ""); try { at = decodeURIComponent(at); } catch { /* as it is */ }
  const rest = at.replace(/\/{2,}/g, "/").replace(/(.)\/$/, "$1").replace(/^\/repos\/[^/]+\/[^/]+/, ""), read = ["GET", "HEAD"].includes(String(method || "").toUpperCase());
  if (read) return /^\/pulls(\/|$)/.test(rest) ? "pr_read" : "";
  if (/^\/pulls\/\d+\/(comments|reviews)(\/|$)/.test(rest) || /^\/pulls\/comments(\/|$)/.test(rest)) return "pr_comments";
  if (/^\/pulls\/\d+\/(merge|update-branch)$/.test(rest)) return "push_branch";
  if (/^\/pulls(\/|$)/.test(rest)) return "pull_request";
  if (/^\/(git|contents|merges|merge-upstream|branches)(\/|$)/.test(rest)) return "push_branch";
  return "";
}
