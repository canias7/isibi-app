/**
 * WHICH PULL REQUEST IS MEANT (GH1, 2026-12-22): one reading of the `pr` a GitHub tool is given, for the runner (before any
 * card) and for Coder's server. A text that can't be read is refused; it never falls back to the chat's own pull request, as it
 * did before: "#10" or "banana" became this chat's, and a comment meant for #10 was posted there.
 * No Node module: Coder's Worker loads this file too.
 */
import { branchNameOk, branchWord } from "./coder-branch.mjs";
const N = "([1-9]\\d{0,8})";
const NUMBER = new RegExp("^#?" + N + "$");
const NAMED = new RegExp("^([A-Za-z0-9-]{1,39}/[A-Za-z0-9._-]{1,100})#" + N + "$");
const ADDRESS = new RegExp("^(?:https?://)?(?:www\\.)?github\\.com/([A-Za-z0-9-]{1,39}/[A-Za-z0-9._-]{1,100})/pull/" + N + "(?:[/?#]\\S*)?$", "i");
/** 7, "7", "#7", "owner/name#7" or its address → { n, repo? }; left out or empty → { none: true }; anything else → { error }. */
export function pullRefOf(value) {
  if (value === undefined || value === null) return { none: true };
  const t = typeof value === "string" || typeof value === "number" ? String(value).trim() : "?";
  if (!t) return { none: true };
  let m = NUMBER.exec(t);
  if (m) return { n: Number(m[1]) };
  m = NAMED.exec(t) || ADDRESS.exec(t);
  if (m) return { n: Number(m[2]), repo: m[1] };
  return { error: "error: " + JSON.stringify(t.slice(0, 100)) + " is not a pull request: give its number (7 or #7) or its address on github.com. Nothing was read or changed." };
}

/** The most characters one description, comment or finding may have here (GitHub takes 65,536; the rest is for Coder's own mark). */
export const GH_TEXT_MAX = 65_000;
/** The most comments one review may carry, and the most characters in all of it. */
export const GH_REVIEW_MAX = 100, GH_REVIEW_CHARS = 200_000;
export const GH_TITLE_MAX = 256;
/** A review's own text as it is posted: the summary, then the line that says who wrote it (coder-github.mjs adds its unseen mark). */
export const reviewHead = (summary) => (String(summary || "") || "Review by Coder.") + "\n\nReviewed by Coder.";

/** The pull request as a card or a step names it: "#7", another repository's "a/b#7", or "this chat's pull request". */
export function prShown(pr, repo = "") {
  const r = pullRefOf(pr), at = r.repo || String(repo || "").trim();
  return r.n ? (at ? at : "") + "#" + r.n : "this chat's pull request";
}
const onPr = (a) => { const s = prShown(a && a.pr, a && a.repo); return /#/.test(s) ? "pull request " + s : s; };
/** What each writing GitHub tool would do, as its card says it. */
export const GH_WHAT = Object.freeze({
  pr_update: (a) => { const on = onPr(a), id = a && a.comment_id ? " " + a.comment_id : ""; return ({ ready: "Mark " + on + " ready for review", draft: "Turn " + on + " back into a draft", resolve: "Resolve the thread of review comment" + id + " on " + on, reply: "Reply to review comment" + id + " on " + on, comment: "Comment on " + on })[a && a.op] || "Change " + on; },
  pr_comments: (a) => { const n = Array.isArray(a && a.comments) ? a.comments.length : 0; return "Post a review with " + n + " comment" + (n === 1 ? "" : "s") + " on " + onPr(a); },
  auto_fix: (a) => "Turn auto-fix " + (a && a.on === false ? "off" : "on") + " for " + onPr(a),
});
/**
 * THE WORDS A GITHUB TOOL POSTS, made once for both its card and its call, so the card shows exactly what goes out (GH25,
 * 2026-12-22): keys hidden (`scrub`), trimmed, cut at GitHub's limits. → { args, cut }, `cut` naming what was cut (GH14).
 */
export function ghWords(name, args, scrub = (t) => t) {
  const a = { ...(args || {}) }, cut = [];
  const fit = (v, max, what) => { const t = scrub(String(v ?? "").trim()); if (t.length <= max) return t; cut.push(what + " was cut to " + max.toLocaleString("en-US") + " characters (" + (t.length - max).toLocaleString("en-US") + " left out)"); return t.slice(0, max); };
  if (name === "pull_request") { a.title = fit(a.title, GH_TITLE_MAX, "the title"); a.body = fit(a.body, GH_TEXT_MAX, "the description"); }
  if (name === "pr_update" && typeof a.body === "string") a.body = fit(a.body, GH_TEXT_MAX, "the comment");
  if (name === "pr_comments") {
    a.summary = fit(a.summary, GH_TEXT_MAX, "the summary");
    a.comments = (Array.isArray(a.comments) ? a.comments : []).map((x, i) => ({ path: String((x && x.path) || "").replace(/^\/+/, "").trim(), line: Number(x && x.line), body: fit(x && x.body, GH_TEXT_MAX, "comment " + (i + 1)) }));
  }
  return { args: a, cut };
}
/** The note Coder gets with an answer when something was cut, or "". */
export const cutNote = (cut) => (cut && cut.length ? " Note: " + cut.join("; ") + ", GitHub's limit. Tell the owner." : "");
/**
 * What a card shows of the words to be posted in the owner's name: [{ at, text }], each whole; [] when nothing is written.
 * `args`: ghWords' own.
 */
export function ghPost(name, args) {
  const a = args || {};
  if (name === "pr_update") return (a.op === "comment" || a.op === "reply") && a.body ? [{ at: a.op === "reply" ? "Your reply" : "Your comment", text: a.body }] : [];
  if (name === "pr_comments") return [{ at: "The review", text: reviewHead(a.summary) }, ...a.comments.map((x) => ({ at: x.path + ":" + x.line, text: x.body }))];
  if (name === "pull_request") return [{ at: a.draft === true ? "Title (a draft pull request)" : "Title", text: a.title }, { at: "Description", text: a.body || "(empty)" }];
  return [];
}
/**
 * THE COMMANDS A GITHUB TOOL STANDS FOR (GH12, 2026-12-22): what the same work is in the shell, so a typed rule on that command,
 * Bash(git push *), Bash(gh pr create *) or Bash(git pull *), holds for the tool too: a deny refuses it, an ask asks. A pull request
 * also pushes. Fixed words only: none of the call's own text is read as a command.
 */
export function ghCommands(name, args, { branch = "" } = {}) {
  const a = args || {}, r = pullRefOf(a.pr), n = r.n || 1, b = branchWord(branchNameOk(branch) || "HEAD");
  const push = ["git push", "git push origin " + b, "git push -u origin " + b];
  if (name === "push_branch") return push;
  if (name === "pull_request") return ["gh pr create", "gh pr create --draft --title x --body x", ...push];
  if (name === "pull") return ["git pull", "git pull origin " + (branchNameOk(a.branch) ? branchWord(branchNameOk(a.branch)) : b)];
  if (name === "pr_read") return ["gh pr view " + n, "gh pr view " + n + " --comments"];
  if (name === "review") return r.n ? ["gh pr diff " + n] : [];
  if (name === "pr_comments") return ["gh pr review " + n + " --comment --body x", "gh api repos/o/r/pulls/" + n + "/reviews -X POST"];
  if (name === "pr_update") return { comment: ["gh pr comment " + n + " --body x"], ready: ["gh pr ready " + n], draft: ["gh pr ready " + n + " --undo"], reply: ["gh api repos/o/r/pulls/" + n + "/comments/1/replies -X POST"], resolve: ["gh api graphql -f query=x"] }[a.op] || [];
  return [];
}
/**
 * A COMMIT'S TITLE AND BODY from the message Coder wrote (2026-12-26: a long one was cut at 120 characters, in the middle of a word
 * and without a sign, and the rest was lost): the first line is the title; one over `max` ends at a word with an ellipsis, and the whole message is the body.
 */
export function commitWords(message, max = 120) {
  const all = String(message || "").replace(/\r\n?/g, "\n").trim(), at = all.indexOf("\n");
  const first = (at < 0 ? all : all.slice(0, at)).replace(/\s+/g, " ").trim(), rest = at < 0 ? "" : all.slice(at).trim();
  if (!first) return { title: "Changes by Coder", body: "" };
  if (first.length <= max) return { title: first, body: rest };
  let cut = first.slice(0, max - 1).replace(/[\ud800-\udbff]$/, "");
  const word = first[max - 1] === " " ? cut : cut.replace(/\s+\S*$/, "");
  if (word.length > max / 2) cut = word;
  return { title: cut.replace(/[\s,;:]+$/, "") + "\u2026", body: all };
}
