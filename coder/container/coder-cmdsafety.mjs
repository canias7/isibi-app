// TWO OF CLAUDE CODE'S COMMAND SAFETY RULES WITH NO NODE MODULE IN THEM (2026-12-19), so the Worker can load them with the
// permission rules (coder-perms.mjs) and Coder's machine with its checks (coder-bashcheck.mjs, which gives them on).
import { parseShell, unwrapped, basename } from "./coder-shell.mjs";

// ── macOS KERNEL PATHS (Claude Code 2.1.281: "Fixed permission dialogs and attachment checks reading a path under macOS's
// `/.vol`, `/.nofollow` or `/.resolve` (which can reach a network mount) before approval"; 2.1.282: CLAUDE.md "read at startup
// through a repository symlink reaching … a `/.vol`-style kernel path"). /.vol/<device>/<inode> names a file by its number,
// so it can be any file under another name; /.nofollow/… and /.resolve/<flags>/… are another spelling of a path. Coder never
// looks one up before it is approved: Read, Grep and Glob ask first, as for a network path (coder-agent.mjs networkPath), a
// command that names one asks in every mode (coder-perms.mjs bashKernelWhy), and following links stops at one (realPath).
export const MAC_KERNEL_DIRS = Object.freeze([".vol", ".nofollow", ".resolve"]);
/**
 * Whether a full path is under macOS's /.vol, /.nofollow or /.resolve, however it is spelled (//.vol, /./.vol, /../.vol, /Users/../.vol);
 * with `glob`, also when its first folder is a wildcard the shell or a Glob search could match to one of them (`/.v*`).
 */
export function macKernelPath(p, { glob = false } = {}) {
  const s = String(p ?? "").trim();
  if (!s.startsWith("/")) return false;
  // (With its . and .. worked out, as the system reads it: /Users/../.vol is /.vol.)
  const out = [];
  for (const seg of s.split("/")) { if (!seg || seg === ".") continue; if (seg === "..") out.pop(); else out.push(seg); }
  const first = out[0];
  return first !== undefined && (MAC_KERNEL_DIRS.includes(first) || (glob && /[*?[]/.test(first) && kernelGlob(first)));
}
const kernelGlob = (seg) => {
  // (A wildcard: as the shell would match it against those three names. Like the shell's, one matches a name starting with
  // a dot only when it starts with a dot itself: `/*` and `/[.]vol` don't.)
  if (!seg.startsWith(".")) return false;
  let re = "";
  for (let i = 0; i < seg.length; i++) {
    const ch = seg[i];
    if (ch === "*") re += ".*";
    else if (ch === "?") re += ".";
    else if (ch === "[") { const j = seg.indexOf("]", i + 2); if (j < 0) { re += "\\["; continue; } const body = seg.slice(i + 1, j).replace(/^!/, "^").replace(/\\/g, "\\\\"); re += "[" + body + "]"; i = j; }
    else re += ch.replace(/[.+^${}()|\\/]/g, "\\$&");
  }
  try { const r = new RegExp("^" + re + "$"); return MAC_KERNEL_DIRS.some((d) => r.test(d)); } catch { return true; }
};

// ── find WITH BOTH -prune AND -delete IS REFUSED (Claude Code 2.1.353: "Fixed `find` commands in the Bash tool that use both
// `-prune` and `-delete` deleting files in the pruned folder (macOS and Linux); such commands are now refused"). -delete
// turns on -depth, so find visits a folder's contents before the folder and -prune never stops it: the "kept" folder is
// emptied. Refused before any card, rule or checker, in every mode, in Claude Code's own words (its shell's find wrapper,
// 2.1.353, which tests each word for exactly -prune and -delete).
export const FIND_PRUNE_DELETE = "find: -prune does nothing with -delete, because -delete visits each folder's contents first. Nothing was deleted. Use -exec rm {} + in place of -delete.";
/** Claude Code's refusal when one find in the command has both -prune and -delete as words, else "". */
export function findPruneDelete(command) {
  const src = String(command ?? "");
  if (!/-prune/.test(src) || !/-delete/.test(src)) return "";
  const r = parseShell(src);
  // (Read the plain way when the shell parser can't: any `find` with both words, as the runtime wrapper sees them.)
  if (!r.ok) return /(^|[^A-Za-z0-9_.-])find([^A-Za-z0-9_-]|$)/.test(src) && /(^|\s)["']?-prune["']?(\s|$|[;&|)])/.test(src) && /(^|\s)["']?-delete["']?(\s|$|[;&|)])/.test(src) ? FIND_PRUNE_DELETE : "";
  for (const c of r.commands) {
    for (const w of [unwrapped(c.words), unwrapped(c.words, { wide: true })]) {
      if (basename((w[0] && w[0].text) || "") !== "find") continue;
      const t = w.slice(1).map((x) => x.text);
      if (t.includes("-prune") && t.includes("-delete")) return FIND_PRUNE_DELETE;
    }
  }
  return "";
}
