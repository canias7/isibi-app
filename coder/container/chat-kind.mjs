// WHAT A LOCAL CHAT WORKS IN: A FOLDER (2026-12-24). Coder's GitHub belongs to the cloud chats; a chat on the person's computer has
// a folder, and any other trusted folder may join it. Chats from before that were started on a repository's copy
// (~/.coder/repos/<owner>__<repo>, or their own worktree of it) keep their folder, files, history and commits, and are folder
// chats like the rest: the rule of 2026-12-10 that kept repositories and folders apart is gone.

/** owner/repo for a copy cloned under ~/.coder/repos/<owner>__<repo>, or a chat's own worktree of it under
 * ~/.coder/worktrees/<owner>__<repo>/<id> (2026-12-11), else "". */
export function clonedRepoOf(path) {
  const m = /[\\/]\.coder[\\/](repos|worktrees)[\\/]([A-Za-z0-9-]+)__([A-Za-z0-9_.-]+)([\\/](?!\.\.?[\\/]*$)[A-Za-z0-9._-]+)?[\\/]*$/.exec(String(path || ""));
  return m && (m[1] === "repos" ? !m[4] : !!m[4]) ? m[2] + "/" + m[3] : "";
}

/** "github" or "folder": the kind kept with a local chat's record (which kind it was made as). */
export function chatKind(kind, folder) {
  if (kind === "github" || kind === "folder") return kind;
  return clonedRepoOf(folder) ? "github" : "folder";
}
