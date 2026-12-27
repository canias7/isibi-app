// AUTO-FIX FOR EACH PULL REQUEST OF A CHAT (2026-12-24). A cloud chat may work on several repositories, each with a pull request of
// its own, so each has its own Auto-fix: on or off, its own tries in a row, and only its own news. The first repository's stays in
// `meta.autofix` and `meta.autofixTries`, where older chats have it; an added one's is in `meta.fixes["owner/name"]`:
// { on?, tries }. `on` is missing while nobody chose (a repository's own switch may then turn it on).

const low = (r) => String(r || "").toLowerCase();
export const sameRepo = (a, b) => low(a) === low(b);
const extras = (meta) => (Array.isArray(meta && meta.repos) ? meta.repos : []).filter((r) => r && typeof r.repo === "string");
/** One of the chat's added repositories, or null. */
export const extraIn = (meta, repo) => extras(meta).find((r) => sameRepo(r.repo, repo)) || null;
/** The branch the chat works on in one of its repositories: the chat's own, or an existing pull request's it was given there. */
export function branchIn(meta, repo) { const x = extraIn(meta, repo); return (x && x.branch) || (meta && meta.branch) || ""; }
/** The chat's repositories, the first one first. */
export const reposIn = (meta) => [meta && meta.repo, ...extras(meta).map((r) => r.repo)].filter((r) => typeof r === "string" && r);
/** One repository's Auto-fix: { repo, first, on, chosen, tries, pr, readOnly, branch, base }, or null when it is not the chat's. */
export function fixOf(meta, repo) {
  if (!meta) return null;
  const x = extraIn(meta, repo);
  if (x) { const f = (meta.fixes || {})[x.repo] || {}; return { repo: x.repo, first: false, on: f.on === true, chosen: typeof f.on === "boolean", tries: Number(f.tries) || 0, pr: (meta.prs || {})[x.repo] || null, readOnly: !!x.readOnly, branch: x.branch || meta.branch || "", base: x.base }; }
  if (repo && meta.repo && !sameRepo(repo, meta.repo)) return null;
  return { repo: meta.repo, first: true, on: meta.autofix === true, chosen: meta.autofix !== undefined, tries: Number(meta.autofixTries) || 0, pr: meta.pr || null, readOnly: !!meta.readOnly, branch: meta.branch || "", base: meta.base };
}
/** A chat Coder opened for a pull request that wasn't its own, whose Auto-fix the person never turned on in it (REPO_SWITCHES, coder-ghcloud.mjs). */
export const openedByRepo = (meta) => !!meta && meta.auto === "fix" && meta.autofixAsked !== true;
/** What changes on the chat's record: `on` true, false, or null (nobody chose), and the tries counted from 0 again. */
export function fixSet(meta, repo, on) {
  const f = fixOf(meta, repo);
  if (!f) return {};
  const is = on === null ? undefined : on === true;
  // (Turned off, its tries stay as counted; on again, they begin anew.)
  if (f.first) return { autofix: is, ...(is === false ? {} : { autofixTries: 0 }) };
  return { fixes: { ...(meta.fixes || {}), [f.repo]: { ...(is === undefined ? {} : { on: is }), tries: is === false ? f.tries : 0 } } };
}
/** A turn starts: one that Auto-fix started counts a try of its own pull request; one a person started gives every one its tries back. */
export function triesNext(meta, { autofix = false, repo = "" } = {}) {
  const f = autofix ? fixOf(meta, repo) : null;
  if (f && f.first) return { autofixTries: f.tries + 1 };
  if (f) return { fixes: { ...(meta.fixes || {}), [f.repo]: { ...((meta.fixes || {})[f.repo] || {}), tries: f.tries + 1 } } };
  if (autofix) return {};
  return { autofixTries: 0, ...(meta.fixes ? { fixes: Object.fromEntries(Object.entries(meta.fixes).map(([k, v]) => [k, { ...v, tries: 0 }])) } : {}) };
}
