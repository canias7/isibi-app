// /code-review FOLLOWS REVIEW.md (2026-12-15; the reference's code-review-local docs, "What the review reads and edits":
// "Root REVIEW.md: the review follows the root REVIEW.md from your origin remote's default branch, as of your last fetch";
// "Subdirectory REVIEW.md files: when you pass a commit range or omit the target, the review also follows the default branch's
// REVIEW.md files in most subdirectories with committed changes"; code-review-customize, "When a subdirectory REVIEW.md
// doesn't apply": a REVIEW.md in or below a test, example, generated or third-party folder is skipped, "keep the subdirectory
// REVIEW.md files within 150,000 bytes in total, apart from the root file").
//
// Before, Coder's review checklist was only its own built-in words (src/coder-routes.mjs REVIEWS, container REVIEW_TEXT).
// Now a local /code-review (or /review) turn reads, with git and nothing else, the default branch's REVIEW.md files and gives
// them to Coder with the review's ask. Nothing is fetched: what git has of origin now ("as of your last fetch"). The name
// stays REVIEW.md, as in the reference.
import { isBranch } from "./coder-branch.mjs";

/** Folder names (any depth, any case) whose REVIEW.md, or any below them, is skipped. */
export const REVIEW_MD_SKIP = new Set(["test", "tests", "__tests__", "testdata", "fixtures", "__fixtures__", "golden", "corpus", "snapshots", "__snapshots__",
  "example", "examples", "sample", "samples", "demo", "demos", "generated",
  "vendor", "third_party", "third-party", "thirdparty", "node_modules", "bower_components", "external", "extern", "deps", "godeps", "pods", "carthage", "site-packages", "contrib"]);
/** The subdirectory files' limit, apart from the root file; and the root file's own. */
export const REVIEW_MD_SUB_BYTES = 150000;
export const REVIEW_MD_ROOT_BYTES = 150000;

const quote = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
const MARK = "@@CODER-REVIEWMD@@";

/**
 * The first git script: origin's default branch, the REVIEW.md files on it, and (sub) the files changed on the branch against
 * it. Its output: MARK ref <ref> / MARK files / … / MARK changed / … .
 */
export function reviewMdListScript(sub) {
  return [
    "d=$(git symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null)",
    "[ -n \"$d\" ] || { git rev-parse --verify --quiet origin/main >/dev/null 2>&1 && d=origin/main; }",
    "[ -n \"$d\" ] || { git rev-parse --verify --quiet origin/master >/dev/null 2>&1 && d=origin/master; }",
    "[ -n \"$d\" ] || exit 0",
    "echo \"" + MARK + " ref $d\"",
    "echo \"" + MARK + " files\"",
    "git ls-tree -r --name-only \"$d\" 2>/dev/null | grep -E '(^|/)REVIEW\\.md$' | head -n 500",
    ...(sub ? ["echo \"" + MARK + " changed\"", "git diff --name-only \"$d\"...HEAD 2>/dev/null | head -n 5000"] : []),
    "true",
  ].join("\n");
}
/** → { ref, files: [path], changed: [path] } from the first script's output (ref "" when there is no origin default branch). */
export function parseReviewMdList(out) {
  const res = { ref: "", files: [], changed: [] };
  let part = "";
  for (const raw of String(out || "").split("\n")) {
    const l = raw.replace(/\r$/, "");
    if (l.startsWith(MARK + " ")) { const rest = l.slice(MARK.length + 1); if (rest.startsWith("ref ")) res.ref = rest.slice(4).trim(); else part = rest.trim(); continue; }
    if (!l.trim()) continue;
    if (part === "files") res.files.push(l.trim());
    else if (part === "changed") res.changed.push(l.trim());
  }
  return res;
}
/** Whether a subdirectory REVIEW.md is skipped: in or below a folder of REVIEW_MD_SKIP. */
export const reviewMdSkipped = (file) => String(file).split("/").slice(0, -1).some((d) => REVIEW_MD_SKIP.has(d.toLowerCase()));
/**
 * Which REVIEW.md files apply: the root one when there is one, and (sub) each subdirectory one whose folder holds a changed
 * file, skipped folders left out, nearest the root first.
 */
export function reviewMdPicks({ files, changed }, sub) {
  const all = new Set(files || []);
  const out = all.has("REVIEW.md") ? ["REVIEW.md"] : [];
  if (!sub) return out;
  const dirs = new Set();
  for (const f of changed || []) { const parts = String(f).split("/").slice(0, -1); for (let i = 1; i <= parts.length; i++) dirs.add(parts.slice(0, i).join("/")); }
  const subs = [...dirs].map((d) => d + "/REVIEW.md").filter((f) => all.has(f) && !reviewMdSkipped(f));
  subs.sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));
  return out.concat(subs);
}
/** The second git script: each picked file's text on the default branch, between marks. */
export function reviewMdShowScript(ref, picks) {
  return picks.map((f) => "echo \"" + MARK + " file " + f.replace(/["\\$`]/g, "") + "\"; git show " + quote(ref + ":" + f) + " 2>/dev/null | head -c " + REVIEW_MD_ROOT_BYTES).concat(["true"]).join("\n");
}
/** → [{ file, text }] from the second script's output, the subdirectory files kept within REVIEW_MD_SUB_BYTES in all. */
export function parseReviewMdShow(out) {
  const got = [];
  let cur = null;
  for (const l of String(out || "").split("\n")) {
    if (l.startsWith(MARK + " file ")) { cur = { file: l.slice(MARK.length + 6).trim(), text: "" }; got.push(cur); continue; }
    if (cur) cur.text += (cur.text ? "\n" : "") + l.replace(/\r$/, "");
  }
  let subBytes = 0;
  const kept = [];
  for (const g of got) {
    const text = g.text.replace(/\s+$/, "");
    if (!text.trim()) continue;
    if (g.file !== "REVIEW.md") { const n = new TextEncoder().encode(text).length; if (subBytes + n > REVIEW_MD_SUB_BYTES) continue; subBytes += n; }
    kept.push({ file: g.file, text });
  }
  return kept;
}
/** The note that goes to Coder with the review's ask. */
export function reviewMdNote(ref, files) {
  if (!files.length) return "";
  return "(Note from Coder's app, not the owner: this repository's review rules, REVIEW.md from " + ref + ". Follow them in this review, on top of the review's own instructions: they say what to flag, at what severity and what to skip. A subdirectory's REVIEW.md applies to the changes under that folder.)\n\n" +
    files.map((f) => "=== " + f.file + " ===\n" + f.text).join("\n\n");
}
/**
 * The whole read, with the chat's exec (bash on this computer). `scope`: "all" (no target, or a commit range: the root file
 * and the subdirectory ones) or "root". → the note, or "" (no origin default branch, no REVIEW.md, or git failed).
 */
export async function reviewMdFor(exec, scope) {
  if (typeof exec !== "function" || (scope !== "all" && scope !== "root")) return "";
  const sub = scope === "all";
  let r;
  try { r = await exec({ command: reviewMdListScript(sub), timeoutS: 30, tool: true }); } catch { return ""; }
  const list = parseReviewMdList(r && r.output);
  if (!list.ref || !isBranch(String(list.ref).replace(/^origin\//, ""))) return "";
  const picks = reviewMdPicks(list, sub).slice(0, 50);
  if (!picks.length) return "";
  try { r = await exec({ command: reviewMdShowScript(list.ref, picks), timeoutS: 30, tool: true }); } catch { return ""; }
  return reviewMdNote(list.ref, parseReviewMdShow(r && r.output));
}
/** Which REVIEW.md files a /code-review's target reads: "all" with no target or a commit range, "root" with a pull request,
 * branch or path. */
export const reviewMdScope = (rest) => { const t = String(rest || "").trim(); return !t || /^\S+\.\.\.?\S+$/.test(t) ? "all" : "root"; };
