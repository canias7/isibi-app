// A CHAT IS A GITHUB CHAT OR A FOLDER CHAT, NEVER BOTH (owner, 2026-12-10). A GitHub chat starts from a repository cloned on
// this computer (~/.coder/repos/<owner>__<repo>) and may add more repositories (+ Repository), never a computer folder. A
// folder chat (a chosen folder, or none) may add folders, never a repository. Used by the page, the Worker's working-folders
// route and the runner (each job's working folders and a hook's addDirectories), so no one way around it.

export const GITHUB_ONLY = "This chat works with GitHub repositories. Start a new chat to work in a folder.";
export const FOLDER_ONLY = "This chat works with folders on this computer. Start a new chat to work with a GitHub repository.";

/** owner/repo for a copy cloned under ~/.coder/repos/<owner>__<repo>, else "". */
export function clonedRepoOf(path) {
  const m = /[\\/]\.coder[\\/]repos[\\/]([A-Za-z0-9-]+)__([A-Za-z0-9_.-]+)[\\/]*$/.exec(String(path || ""));
  return m ? m[1] + "/" + m[2] : "";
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

/** The working folders a chat of this kind may have: { ok, refused }. */
export function splitDirs(kind, dirs) {
  const ok = [], refused = [];
  for (const d of Array.isArray(dirs) ? dirs : []) (addProblem(kind, d) ? refused : ok).push(d);
  return { ok, refused };
}
