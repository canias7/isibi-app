// A BRANCH'S NAME, ONE CHECK FOR ALL OF CODER (2026-12-26): git's own rules (git check-ref-format --branch), up to 244 characters.
// Several places had checks of their own that knew only letters, digits and . _ / -, some to 100 characters, so a branch like
// fix#12 or ana@home was missing from the pickers and refused elsewhere. git allows characters a shell reads as its own ($ ; & ' and
// more): a name goes into a command only through branchWord, and into a web address only through encodeURIComponent.

/** The longest branch name (GitHub's own limit). */
export const BRANCH_MAX = 244;
/** A branch name git takes ("main", "feature/x", "fix#12"), without the spaces around it, or "". */
export function branchNameOk(name) {
  const b = typeof name === "string" ? name.trim() : "";
  // (Not well-formed text could not be written in a web address.)
  return b && b !== "@" && b !== "HEAD" && b.length <= BRANCH_MAX && !/[\u0000-\u0020\u007f~^:?*[\\]|\.\.|@\{|\/\/|^[-/]|[./]$/.test(b) && !b.split("/").some((x) => x.startsWith(".") || x.endsWith(".lock")) && !/[\ud800-\udfff]/u.test(b) ? b : "";
}
/** Whether a value is a branch name exactly as it stands. */
export const isBranch = (v) => typeof v === "string" && v !== "" && branchNameOk(v) === v;
/** A branch name (or a ref made with one) as one word of a shell command: as it is when no shell reads anything in it, else in single quotes. */
export const branchWord = (b) => (/^[\w./-][\w./@+#%-]*$/.test(String(b)) ? String(b) : "'" + String(b).replace(/'/g, "'\\''") + "'");
