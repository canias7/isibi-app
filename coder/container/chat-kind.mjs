// A CHAT IS A GITHUB CHAT OR A FOLDER CHAT, NEVER BOTH (owner, 2026-12-10). A GitHub chat starts from a repository cloned on
// this computer (~/.coder/repos/<owner>__<repo>) and adds nothing more (one chat, one repository, one branch: owner, 2026-12-11). A
// folder chat (a chosen folder, or none) may add folders, never a repository. Used by the page, the Worker's working-folders
// route and the runner (each job's working folders and a hook's addDirectories), so no one way around it.

export const GITHUB_ONLY = "This chat works with GitHub repositories. Start a new chat to work in a folder.";
export const FOLDER_ONLY = "This chat works with folders on this computer. Start a new chat to work with a GitHub repository.";

/** owner/repo for a copy cloned under ~/.coder/repos/<owner>__<repo>, or a chat's own worktree of it under
 * ~/.coder/worktrees/<owner>__<repo>/<id> (2026-12-11), else "". */
export function clonedRepoOf(path) {
  const m = /[\\/]\.coder[\\/](repos|worktrees)[\\/]([A-Za-z0-9-]+)__([A-Za-z0-9_.-]+)([\\/](?!\.\.?[\\/]*$)[A-Za-z0-9._-]+)?[\\/]*$/.exec(String(path || ""));
  return m && (m[1] === "repos" ? !m[4] : !!m[4]) ? m[2] + "/" + m[3] : "";
}

/** "github" or "folder": the stored kind when there is one, else from the chat's folder. */
export function chatKind(kind, folder) {
  if (kind === "github" || kind === "folder") return kind;
  return clonedRepoOf(folder) ? "github" : "folder";
}

/** "" when `dir` may join a chat of this kind, else the plain message why not. */
export function addProblem(kind, dir) {
  const repo = !!clonedRepoOf(dir);
  if (kind === "github" && !repo) return GITHUB_ONLY;
  if (kind === "folder" && repo) return FOLDER_ONLY;
  return "";
}

// ONE CHAT, ONE REPOSITORY, ONE BRANCH (owner, 2026-12-11): a GitHub chat adds nothing more, no repository and no folder.
// A chat from before that already has more repositories keeps them (splitDirs, above rule).
export const ONE_REPO = "This chat works with one GitHub repository. Start a new chat to work with another.";
/** "" when `dir` may be added now to a chat of this kind, else the plain message why not. */
export function newDirProblem(kind, dir) {
  if (kind === "github") return clonedRepoOf(dir) ? ONE_REPO : GITHUB_ONLY;
  return addProblem(kind, dir);
}

/** The working folders a chat of this kind may have: { ok, refused }. */
export function splitDirs(kind, dirs) {
  const ok = [], refused = [];
  for (const d of Array.isArray(dirs) ? dirs : []) (addProblem(kind, d) ? refused : ok).push(d);
  return { ok, refused };
}
