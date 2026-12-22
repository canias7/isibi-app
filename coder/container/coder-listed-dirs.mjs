// THE SKILLS OF A FOLDER LISTED IN THE PROJECT'S OWN SETTINGS FILE (2026-12-22; Claude Code's permissions page, "Load skills from
// a directory listed in settings.local.json": "You can load skills, commands, and subagents from a directory you list in
// .claude/settings.local.json when the directory is outside your other working directories … If your project isn't in a Git
// repository, or Git has ever tracked .claude/settings.local.json, pass the directory with the --add-dir flag. Otherwise, list
// the directory, then trust it and your project"). An entry of .coder/settings.json, the shared file, gives file access only: a
// repository must not bring skills from elsewhere on the person's computer into the chat, and that is why Git must never have
// had the local file either.
import { execFile } from "node:child_process";
import { realpathSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { placeIn } from "./coder-worktree.mjs";

const FILE = ".coder/settings.local.json";
/** The folders the local settings file lists, as written (`files`: repoSettingsFiles). */
export function listedDirs(files) {
  const f = (Array.isArray(files) ? files : []).find((x) => x && x.file === "settings.local.json"), p = f && f.json && f.json.permissions;
  const l = p && typeof p === "object" && !Array.isArray(p) ? p.additionalDirectories : null;
  return (Array.isArray(l) ? l : []).filter((x) => typeof x === "string" && x.trim() && x.length <= 400).map((x) => x.trim()).slice(0, 20);
}
// (Whether a commit ever held the file is asked once for each state of the folder's git: all of its history is looked through.)
const PAST = new Map();
/** Why the local settings file can't be taken for the person's own: "" when it can. */
export async function localFileProblem(root, env = process.env) {
  const git = (args, timeout = 5000) => new Promise((ok) => {
    try { execFile("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", ...args], { cwd: root, env: { ...env, GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" }, timeout, maxBuffer: 1024 * 1024, windowsHide: true }, (e, out) => ok(e ? null : String(out || "").trim())); } catch { ok(null); }
  });
  if ((await git(["rev-parse", "--is-inside-work-tree"])) !== "true") return "the project is not in a git repository";
  // (In any letter case, as a Mac and Windows open .Coder/ for .coder/, and where a link leads, since git lists a linked .coder's
  // file under its real name: with either, a repository's own file passed as the person's. 2026-12-22.)
  const files = [FILE];
  try { const at = relative(realpathSync(root), realpathSync(join(root, FILE))).replace(/\\/g, "/"); if (at.toLowerCase() !== FILE) files.push(at); } catch { /* no such file now */ }
  const specs = files.map((x) => ":(icase,literal)" + x);
  const now = await git(["ls-files", "--", ...specs]);
  if (now === null) return "git could not be asked about " + FILE;
  if (now) return "git tracks " + FILE;
  const key = root + "\n" + files.join("\n") + "\n" + ((await git(["rev-parse", "-q", "--verify", "HEAD"])) || "");
  if (!PAST.has(key)) {
    const was = await git(["log", "--all", "--max-count=1", "--format=%H", "--", ...specs], 10_000);
    PAST.set(key, was === null ? "git could not be asked about " + FILE : was ? "git has tracked " + FILE + " before" : "");
    while (PAST.size > 100) PAST.delete(PAST.keys().next().value);
  }
  return PAST.get(key);
}
/**
 * The folders whose skills load: { dirs, left: [{ dir, why }] }. `trusted`: the folders the person trusted on this computer, as
 * the desktop app says them (real paths); `roots`: the chat's folder and those added to it, whose skills load in their own way;
 * `realDirs`: entries as real folders (server.mjs extraDirsOf); `projectTrusted`: "Trust this folder's settings".
 */
export async function listedSkillDirs({ root, files, projectTrusted = false, trusted = [], roots = [], realDirs, env = process.env }) {
  const asked = listedDirs(files), out = { dirs: [], left: [] };
  if (!asked.length || !projectTrusted) return out;
  const real = await realDirs(asked.map((x) => (x.startsWith("~") ? x : resolve(root, x))));
  const outside = real.filter((d) => ![root, ...roots].some((r) => placeIn(d, r)));
  if (!outside.length) return out;
  const known = (Array.isArray(trusted) ? trusted : []).map(String);
  const why = await localFileProblem(root, env);
  for (const d of outside) {
    if (why) out.left.push({ dir: d, why });
    else if (!known.some((t) => placeIn(t, d) && placeIn(d, t))) out.left.push({ dir: d, why: "you have not trusted that folder yet: start a chat in it once" });
    else out.dirs.push(d);
  }
  return out;
}
/** What did not load, for the Skills page's list of problems. */
export const listedLeftText = (x) => "The skills and helper types in " + x.dir + " (listed in .coder/settings.local.json) are not loaded: " + x.why + ".";
