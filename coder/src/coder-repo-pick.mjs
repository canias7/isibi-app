// WHICH REPOSITORY A RUN WORKS IN (2026-12-27), for a cloud scheduled task or a Coder alert that has GitHub ticked and no repository picked:
// the one its words name among the person's own; named in full, that needs no reading; else one small reading (mate-judge.mjs). None named, or
// not clear: a chat without one, told which there are, so it can say which it needs.
import { userToken, listRepos, githubOffNow } from "./coder-github.mjs";
import { pickRepo } from "./mate-judge.mjs";

const FULL = /\b([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9_.-]{1,100})/g;
/** The repositories Coder's app was given that this person sees: { list: ["owner/name"], installs? } or { why } in plain words. */
export async function reposOf(env, uid, fetchFn = fetch) {
  const bucket = env.CODER_BUCKET;
  if (await githubOffNow(bucket, uid)) return { why: "GitHub is turned off in Plugins." };
  const t = await userToken(env, bucket, uid, { fetchFn }).catch(() => null); if (!t) return { why: "Connect GitHub in Plugins first." };
  try { const l = await listRepos(t.token, fetchFn); return { list: l.map((x) => x.repo).filter((x) => typeof x === "string"), partial: l.partial === true }; } catch { return { why: "GitHub didn't answer. Try again in a minute." }; }
}
/** Of `list`, the one these words name in full, or "" . */
export function namedIn(words, list) {
  const said = new Set([...String(words || "").matchAll(FULL)].map((m) => (m[1] + "/" + m[2].replace(/(\.git)?[.]*$/, "")).toLowerCase())), hit = list.filter((r) => said.has(r.toLowerCase()));
  return hit.length === 1 ? hit[0] : "";
}
/** → { repo, note }: `note` goes with the run's text when there is none. */
export async function repoForRun(env, { uid, email, side = "coder" }, words, { fetchFn = fetch, ctx, now = Date.now() } = {}) {
  const r = await reposOf(env, uid, fetchFn);
  if (r.why) return { repo: "", note: "GitHub can't be used in this run: " + r.why };
  if (!r.list.length) return { repo: "", note: "Coder's GitHub App has no repository of theirs, so this chat has none." };
  if (r.list.length === 1) return { repo: r.list[0], note: "" };
  let repo = namedIn(words, r.list);
  for (let i = 0; i < 2 && !repo; i++) { const p = await pickRepo(env, uid, { email, fetchFn, ctx, now, side }, { words, repos: r.list }); if (p.repo !== undefined) { repo = p.repo; break; } }
  return repo ? { repo, note: "" } : { repo: "", note: "This chat has no repository open: none was picked, and the words above don't name one. If the work needs one, ask which, and say that it can be picked on the GitHub line of this task or alert. Theirs: " + r.list.slice(0, 60).join(", ") + (r.list.length > 60 ? ", and " + (r.list.length - 60) + " more" : "") + "." };
}
