// LOCAL MODE, PHASE 1 (2026-11-30; docs/local-mode-plan.md): the folders a Local chat may work in, remembered on this
// computer only (userData/local-folders.json). A folder gets here only through the system's own folder dialog, and is
// trusted only after the page's "Trust this folder?" dialog, like Claude Code's workspace trust. No secrets are kept here.
"use strict";

const fs = require("node:fs");
const { writeWhole, readKept } = require("./keep-file.js");
const path = require("node:path");
const { chooseGit, coderGitEnv, missingError, isMissing, gitReason, isRefused, GIT_MISSING } = require("./git-path");

// (50 since 2026-12-02: enough for a month of folders, so the environments made for you see them all.)
const MAX = 50;
// KEPT, NOT ONLY SHOWN (2026-12-22): every new chat with no folder, and every GitHub chat's copy, puts a folder on this list, so 50 of
// them pushed out the folders you chose, and your older chats there said "Only a trusted folder can be used." MAX is what recent()
// shows; what you answered about a folder is kept far longer.
const KEEP = 2000;

function makeFolders({ file, home = "", paths = path, git = runGit, remote = (repo) => "https://github.com/" + repo + ".git", isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } } }) {
  const read = () => (readKept(file, Array.isArray) || []).filter((x) => x && typeof x.path === "string");
  const write = (list) => { try { writeWhole(file, JSON.stringify(list.slice(0, KEEP))); } catch { /* not kept */ } };
  // Shown with ~ for the home folder, in this computer's own separators (~\\projects\\shop on Windows, where C:\\Users\\me
  // and c:\\users\\me are the same folder, so the match ignores case there; 2026-11-30, the Windows build).
  const win = paths.sep === "\\";
  const same = (x) => (win ? x.toLowerCase() : x);
  const show = (p) => (home && (same(p) === same(home) || same(p).startsWith(same(home) + paths.sep)) ? "~" + p.slice(home.length) : p);
  const view = (x) => ({ path: x.path, label: show(x.path), name: paths.basename(x.path) || x.path, trusted: !!x.trusted, ...(x.readOnly === true && !x.trusted ? { readOnly: true } : {}), ...(typeof x.at === "number" ? { at: x.at } : {}) });
  // (The worktrees chats took, beside the folder list: userData/local-worktrees.json.)
  const claimFile = paths.join(paths.dirname(file), "local-worktrees.json");
  const readClaims = () => { const v = readKept(claimFile); return v && !Array.isArray(v) ? v : {}; };
  const writeClaims = (c) => { try { const keys = Object.keys(c); for (const k of keys.slice(0, Math.max(0, keys.length - 2000))) delete c[k]; writeWhole(claimFile, JSON.stringify(c)); } catch { /* not kept */ } };
  // THE REPOSITORIES YOU TRUSTED (the safety audit, 2026-12-13), beside the folder list: userData/local-repos.json. A GitHub
  // repository the app clones used to be trusted with no question, so its own .coder/settings.json hooks ran on the first
  // message. Now a clone is trusted only once its repository is here, which happens when the page's "Trust this folder?"
  // question is answered yes for one of its copies (trust() below); later chats in the same repository don't ask again, as a
  // picked folder doesn't. STARTED FROM WHAT WAS ALREADY IN USE: the first time this file is read, the repositories of the
  // copies on the folder list and of the copies chats took are put in it, so chats from before keep working.
  const repoFile = paths.join(paths.dirname(file), "local-repos.json");
  const repoKey = (r) => String(r || "").toLowerCase();
  const wtRepo = (p) => { const m = /^([A-Za-z0-9-]+)__([A-Za-z0-9_.-]+)$/.exec(paths.basename(paths.dirname(String(p || ""))) || ""); return m && home && paths.dirname(paths.dirname(p)) === paths.join(home, ".coder", "worktrees") ? m[1] + "/" + m[2] : ""; };
  const readRepos = () => {
    try { const v = JSON.parse(fs.readFileSync(repoFile, "utf8")); if (v && typeof v === "object" && !Array.isArray(v)) return v; } catch { /* not there yet, or not readable */ }
    if (fs.existsSync(repoFile)) return {};
    const v = {};
    for (const x of read()) if (x.trusted === true && x.worktree === true && typeof x.repo === "string" && repoName(x.repo)) v[repoKey(x.repo)] = Date.now();
    for (const k of Object.keys(readClaims())) { const r = wtRepo(k); if (r) v[repoKey(r)] = Date.now(); }
    writeRepos(v);
    return v;
  };
  const writeRepos = (v) => { try { writeWhole(repoFile, JSON.stringify(v)); } catch { /* not kept */ } };
  const repoTrusted = (r) => !!r && Object.prototype.hasOwnProperty.call(readRepos(), repoKey(r));
  // The app's GitHub read token for one repository, as git's environment: { env, why }.
  const authEnv = async (name, auth) => {
    let a = null;
    if (typeof auth === "function") { try { a = await auth(name); } catch { a = null; } }
    return { env: a && typeof a.token === "string" && a.token ? githubAuthEnv(a.token) : null, why: a && typeof a.error === "string" && a.error ? a.error.replace(/^error: /, "") : "" };
  };
  // ONE THING AT A TIME IN A REPOSITORY'S COPY (2026-12-22): two chats started together in one repository (split view, Auto-fix) each
  // cloned it, and the one that failed deleted the copy the other had just begun to use; two fetches together got in each other's way
  // and said GitHub could not be reached.
  const lines = new Map();
  const inTurn = (key, f) => {
    const run = (lines.get(key) || Promise.resolve()).then(f, f), tail = run.then(() => {}, () => {});
    lines.set(key, tail); tail.then(() => { if (lines.get(key) === tail) lines.delete(key); });
    return run;
  };
  const hasCommit = async (d) => { try { return !!String(await git(["rev-list", "-n", "1", "--all"], d) || "").trim(); } catch { return false; } };
  // (Windows keeps a folder from being renamed for a moment while a virus scanner looks at it.)
  const moveTo = async (a, b) => { for (let i = 0; ; i++) { try { return fs.renameSync(a, b); } catch (e) { if (i >= 20 || !["EPERM", "EACCES", "EBUSY"].includes(e && e.code)) throw e; await new Promise((ok) => setTimeout(ok, 250)); } } };
  return {
    // The remembered folders, newest first, that still exist.
    recent: () => { const out = []; for (const x of read()) { if (out.length >= MAX) break; if (x.gloopy !== true && isDir(x.path)) out.push(view(x)); } return out; },
    // Every folder trusted, for the runner (local.js): not only the ones shown.
    trusted: () => read().filter((x) => x.trusted === true && x.gloopy !== true && !holdsHome(x.path, home, paths) && isDir(x.path)).map((x) => x.path),
    // A folder the system dialog gave: to the top of the list (kept trusted if it was).
    add(p) {
      if (typeof p !== "string" || !paths.isAbsolute(p) || !isDir(p)) return null;
      // (Kept by its real path, the one the runner works in: /tmp/x on a Mac is /private/tmp/x. 2026-12-03.)
      p = real(p);
      const list = read(), old = list.find((x) => x.path === p);
      const ro = !!(old && old.readOnly === true && !old.trusted);
      write([{ path: p, trusted: !!(old && old.trusted), ...(ro ? { readOnly: true } : {}), at: Date.now() }, ...list.filter((x) => x.path !== p)]);
      return view({ path: p, trusted: !!(old && old.trusted), readOnly: ro });
    },
    // Trust only a folder already in the list (one the person chose in the system dialog), never the home folder itself
    // (Claude Code keeps trust in the home folder for one session only), never a path the page made up.
    trust(p) {
      const list = read(), x = list.find((y) => y.path === p);
      if (!x || folderProblem(p, { home, paths })) return false;
      x.trusted = true; delete x.readOnly; write(list);
      // (A copy of a GitHub repository the app cloned: its repository is trusted from here on. 2026-12-13.)
      const r = wtRepo(p);
      if (r) { const v = readRepos(); v[repoKey(r)] = Date.now(); writeRepos(v); }
      return true;
    },
    // READ ONLY (owner, 2026-12-19; Claude Code's --restricted, 2.1.248): the third answer to "Trust this folder?". The folder
    // is remembered as read only, not trusted: a chat there reads, searches and explains, and nothing of the folder's own runs
    // (its hooks, connectors, plugins). The same checks as trust; trust() later lifts it. Never over a folder already trusted.
    readOnly(p) {
      const list = read(), x = list.find((y) => y.path === p);
      if (!x || folderProblem(p, { home, paths })) return false;
      if (x.trusted === true) return true;
      x.readOnly = true; write(list);
      return true;
    },
    /** A folder on the list kept as read only (and not trusted since). */
    isReadOnly(p) { return typeof p === "string" && isDir(p) && read().some((x) => x.path === p && x.readOnly === true && x.trusted !== true) && !folderProblem(p, { home, paths }); },
    /** Did the person say yes to "Trust this folder?" for a copy of this GitHub repository (owner/repo)? */
    repoTrusted: (r) => repoTrusted(repoName(r)),
    // A CHAT WITH NO FOLDER (2026-12-10; the reference app starts a local session with "Choose folder" left empty): a fresh,
    // empty folder of its own under ~/.coder/chats/, made here (never a path the page gives) and trusted, so the chat works
    // there. A folder can still be added later (Add folder). Not the home folder: that can't be trusted.
    scratch(now = Date.now(), rand = () => require("node:crypto").randomBytes(4).toString("hex")) {
      if (!home) return null;
      const top = paths.join(home, ".coder", "chats");
      let p = "";
      try {
        fs.mkdirSync(top, { recursive: true, mode: 0o700 });
        p = paths.join(top, new Date(now).toISOString().slice(0, 10) + "-" + rand());
        fs.mkdirSync(p, { mode: 0o700 });
      } catch { return null; }
      p = real(p);
      if (folderProblem(p, { home, paths })) return null;
      write([{ path: p, trusted: true, at: now, scratch: true }, ...read().filter((x) => x.path !== p)]);
      return view({ path: p, trusted: true });
    },
    // GLOOPY'S OWN FOLDER (2026-12-24; gloopy-home.js made it): trusted for its panes and its tasks, and never on the lists Coder's chats
    // choose from.
    gloopy(p) {
      if (typeof p !== "string" || !paths.isAbsolute(p) || !isDir(p)) return false;
      const list = read(), x = list.find((y) => y.path === p);
      if (!x || x.gloopy !== true || x.trusted !== true) write([{ path: p, trusted: true, at: Date.now(), gloopy: true }, ...list.filter((y) => y.path !== p)]);
      return true;
    },
    // A GITHUB REPOSITORY, ON THIS COMPUTER (2026-12-10; the owner: "just like we had it, but instead of Cloud, Local").
    // EACH CHAT ITS OWN COPY (owner, 2026-12-11, as the reference app's cloud sessions: "start from a fresh clone of your
    // repository", "Each task gets its own session and its own branch"): ~/.coder/repos/<owner>__<repo> is only a mirror,
    // cloned once and then kept up to date with fetch --prune. No chat works in it, and nothing here changes its files or its
    // branch (no pull: a copy left on a chat's branch with no upstream made the pull fail, and the page said "its own
    // changes"). Each pick makes a git worktree of its own from the mirror, ~/.coder/worktrees/<owner>__<repo>/<id>, at
    // GitHub's `branch` (the branch control under the box; "" = the repository's default branch), detached: the runner puts
    // it on the chat's coder/<chat> branch before its first change (container/local-git.mjs ensureChatBranch). Paths are
    // made here, never given by the page. GitHub unreachable: the worktree starts from the copy already here, and says so.
    // CLONED WITH THE GITHUB CONNECTION MADE IN THE APP (owner, 2026-12-10): `auth(repo)` (main.js: this process asks Coder's
    // server with the app's own credential, local.js gitToken) gives a short-lived read token for this one repository, used
    // through git's environment only (githubAuthEnv): never in the remote address, .git/config, a command line or the page.
    // No GitHub connection in the app (or no answer): the computer's own git, as before; public repositories still clone.
    async clone(repo, branch = "", { auth = null, now = Date.now(), rand = () => require("node:crypto").randomBytes(4).toString("hex") } = {}) {
      const name = repoName(repo);
      const br = branchName(branch);
      if (branch && !br) return { error: "That isn't a branch name." };
      if (!name || !home) return { error: "That isn't a GitHub repository name." };
      const top = paths.join(home, ".coder", "repos");
      const p = paths.join(top, name.replace("/", "__"));
      let note = "";
      try { fs.mkdirSync(top, { recursive: true, mode: 0o700 }); } catch { return { error: "The folder for repositories could not be made." }; }
      return inTurn(p, async () => {
      const env = await authEnv(name, auth);
      const g = (args, cwd) => git(args, cwd, env.env);
      const cloneNow = async () => {
        // (MADE BESIDE, THEN PUT IN PLACE, 2026-12-22: a clone the app was closed in the middle of left half a copy, and the repository
        // could then never be opened.)
        const half = p + ".new-" + rand();
        try { await g(["clone", "--", remote(name), half], top); await moveTo(half, p); return null; }
        catch (e) { try { fs.rmSync(half, { recursive: true, force: true }); } catch { /* nothing made */ } return cloneError(e, env, top); }
      };
      if (fs.existsSync(p)) {
        let link = true; try { link = fs.lstatSync(p).isSymbolicLink(); } catch { /* gone */ }
        if (link || folderProblem(real(p), { home, paths }) || !isDir(paths.join(p, ".git"))) return { error: "~/.coder/repos/" + paths.basename(p) + " is already there and isn't a copy of this repository. Move it away and try again." };
        const fetchNow = () => g(["fetch", "--prune", "origin"], p);
        try { await fetchNow().catch((e) => { if (!isLocked(e) || !oldLocks(paths.join(p, ".git"))) throw e; return fetchNow(); }); }
        catch (e) {
          if (isMissing(e, p)) return { error: GIT_MISSING, gitMissing: true };
          // (Half a copy, from before: nothing was ever in it. Put aside, and cloned again.)
          if (!(await hasCommit(p))) {
            const aside = p + ".old-" + rand();
            try { await moveTo(p, aside); } catch { return cloneError(e, env, p); }
            const bad = await cloneNow();
            if (bad) { try { await moveTo(aside, p); } catch { /* cloned again next time */ } return bad; }
            try { fs.rmSync(aside, { recursive: true, force: true }); } catch { /* left */ }
          } else note = fetchNote(e, name, env);
        }
      } else { const bad = await cloneNow(); if (bad) return bad; }
      if (!(await hasCommit(p))) return { error: emptyText(name), empty: true };
      // (The default branch as GitHub says it, when it can be asked: origin/HEAD is set only by the clone.)
      if (!note && !br) { try { await g(["remote", "set-head", "origin", "--auto"], p); } catch { /* origin/HEAD as it was */ } }
      let def = "";
      try { def = String(await git(["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"], p) || "").trim().replace(/^origin\//, ""); } catch { def = ""; }
      const want = br || def;
      let from = "";
      if (want) { try { await git(["rev-parse", "--verify", "-q", "refs/remotes/origin/" + want + "^{commit}"], p); from = "refs/remotes/origin/" + want; } catch { from = ""; } }
      if (!from && br) return { error: note ? note.replace(/; starting from the copy already on this computer\.$/, "") + ", and the branch " + br + " isn't in the copy on this computer." : "The branch " + br + " isn't on GitHub." };
      if (!from) from = "HEAD";
      const wtTop = paths.join(home, ".coder", "worktrees", name.replace("/", "__"));
      try { fs.mkdirSync(wtTop, { recursive: true, mode: 0o700 }); } catch { return { error: "The folder for this chat's copy could not be made." }; }
      const wt = paths.join(wtTop, new Date(now).toISOString().slice(0, 10) + "-" + rand());
      // (With the token too: a repository that keeps big files with Git LFS fetches them here, and a private one was refused. 2026-12-22.)
      try { await g(["worktree", "add", "--detach", wt, from], p); }
      catch (e) {
        try { fs.rmSync(wt, { recursive: true, force: true }); } catch { /* nothing made */ }
        try { await git(["worktree", "prune"], p); } catch { /* next start */ }
        const why = gitReason(e);
        return { error: "This chat's copy of the repository could not be made" + (/No space left|not enough space|disk quota/i.test(String((e && e.stderr) || "")) ? ": this computer's disk is full." : why ? ": " + why.replace(/\.$/, "") + "." : ".") };
      }
      const rp = real(wt);
      if (folderProblem(rp, { home, paths })) return { error: "The repository's folder can't be used." };
      // (NOT TRUSTED BY BEING CLONED, 2026-12-13: only when its repository was trusted before; otherwise the page asks
      // "Trust this folder?" for it, listing what its settings would run, exactly as for a folder you pick.)
      const ok = repoTrusted(name);
      write([{ path: rp, trusted: ok, at: now, repo: name, worktree: true }, ...read().filter((x) => x.path !== rp)]);
      return { ...view({ path: rp, trusted: ok }), repo: name, branch: want || "", ...(def ? { defaultBranch: def } : {}), worktree: true, ...(note ? { note } : {}) };
      });
    },
    // THE BRANCH CONTROL'S LIST (2026-12-11): GitHub's branches of the repository (git ls-remote with the same read token), the
    // default branch first. → { branches, defaultBranch } or { error }.
    async branches(repo, { auth = null } = {}) {
      const name = repoName(repo);
      if (!name) return { error: "That isn't a GitHub repository name." };
      const env = await authEnv(name, auth);
      let out = "";
      try { out = String(await git(["ls-remote", "--symref", "--", remote(name), "HEAD", "refs/heads/*"], home || undefined, env.env) || ""); }
      catch (e) { return isMissing(e, home || "") ? { error: GIT_MISSING, gitMissing: true } : { error: isRefused(e) ? "GitHub refused access to " + name + ". " + (env.env ? "Check that Coder may still use it on GitHub." : env.why || CONNECT_GITHUB) : "Couldn't reach GitHub to list the branches." }; }
      let def = "";
      const list = [];
      for (const line of out.split("\n")) {
        const s = /^ref: refs\/heads\/(\S+)\s+HEAD$/.exec(line.trim());
        if (s) { def = s[1]; continue; }
        const m = /^[0-9a-f]{40,64}\s+refs\/heads\/(\S+)$/.exec(line.trim());
        if (m && branchName(m[1])) list.push(m[1]);
      }
      const branches = [...new Set(def ? [def, ...list.filter((b) => b !== def).sort()] : list.sort())].slice(0, BRANCHES_MAX);
      if (!branches.length) return { branches, defaultBranch: "", empty: true, error: emptyText(name) };
      return { branches, defaultBranch: def };
    },
    // A worktree under ~/.coder/worktrees: { path, root (the mirror), repo } or null (any other folder).
    worktreeInfo(p) {
      if (!home || typeof p !== "string") return null;
      const m = /^([A-Za-z0-9-]+)__([A-Za-z0-9_.-]+)$/.exec(paths.basename(paths.dirname(p)) || "");
      if (!m || paths.dirname(paths.dirname(p)) !== paths.join(home, ".coder", "worktrees") || !/^[A-Za-z0-9._-]+$/.test(paths.basename(p))) return null;
      return { path: p, root: paths.join(home, ".coder", "repos", m[1] + "__" + m[2]), repo: m[1] + "/" + m[2] };
    },
    // WHAT WOULD BE LOST (the delete window, 2026-12-11): the files changed and not committed, and the commits no branch on
    // GitHub has. → { files, unpushed } or null (not a worktree here).
    async worktreeState(p) {
      const w = this.worktreeInfo(p);
      if (!w || !isDir(p)) return null;
      // (WITH THE WORKTREES A CHAT MADE INSIDE IT, 2026-12-22: enter_worktree puts them in this folder's own .coder/worktrees, which
      // git leaves out of this folder's status, and removing it takes them along: their work is counted and named too.
      // `unknown`: git could not say, so nothing is removed unasked.)
      let files = [], unpushed = 0, unknown = false;
      const inside = [];
      try { for (const l of String(await git(["worktree", "list", "--porcelain"], p) || "").split(/\r?\n/)) if (l.startsWith("worktree ")) { const d = paths.normalize(l.slice(9)); const name = isDir(d) ? innerName(d, p, paths) : ""; if (name) inside.push({ d, name: name + "/" }); } } catch { unknown = true; }
      for (const { d, name } of [{ d: p, name: "" }, ...inside]) {
        try { files.push(...String(await git(["status", "--porcelain"], d) || "").split("\n").filter(Boolean).map((l) => name + plainName(l.slice(3).trim()))); } catch { unknown = true; }
        try { unpushed += Number(String(await git(["rev-list", "--count", "HEAD", "--not", "--remotes"], d) || "0").trim()) || 0; } catch { unknown = true; }
      }
      files = files.slice(0, 50);
      return { files, unpushed, ...(inside.length ? { inside: inside.length } : {}), ...(unknown ? { unknown: true } : {}) };
    },
    // A worktree picked and then left (another branch picked, the chat never started): removed when nothing is in it.
    async drop(p) {
      const w = this.worktreeInfo(p);
      if (!w) return false;
      return inTurn(w.root, async () => {
        const st = await this.worktreeState(p);
        if (!st || st.unknown || st.files.length || st.unpushed) return false;
        try { await git(["worktree", "remove", p], w.root); } catch { return false; }
        write(read().filter((x) => x.path !== p));
        return true;
      });
    },
    // A worktree a chat took (its own, or one more repository added before 2026-12-11 with + Repository): never swept as left.
    claim(p, chat) {
      if (!this.worktreeInfo(p) || !/^[a-z0-9][a-z0-9-]{2,40}$/.test(String(chat || ""))) return false;
      const c = readClaims(); c[p] = { chat: String(chat), at: Date.now() }; writeClaims(c); return true;
    },
    // WORKTREES NO CHAT TOOK (run as the app starts): older than a day, with nothing in them, removed; then git's own records
    // of worktrees already gone pruned. `keep`: the paths chats use (envs.js). → how many were removed.
    async sweepLoose(keep = new Set(), at = Date.now()) {
      if (!home) return 0;
      const top = paths.join(home, ".coder", "worktrees");
      const claims = readClaims();
      let n = 0, repos = [];
      try { repos = fs.readdirSync(top); } catch { return 0; }
      for (const r of repos) {
        let ids = [];
        try { ids = fs.readdirSync(paths.join(top, r)); } catch { continue; }
        for (const id of ids) {
          const p = paths.join(top, r, id);
          if (keep.has(p) || claims[p]) continue;
          let age = 0; try { age = at - fs.statSync(p).mtimeMs; } catch { continue; }
          if (age < DAY_MS) continue;
          if (await this.drop(p)) n++;
        }
        const w = this.worktreeInfo(paths.join(top, r, "x"));
        if (w && isDir(w.root)) await inTurn(w.root, async () => { try { await git(["worktree", "prune"], w.root); } catch { /* next start */ } });
      }
      // (Clones the app was closed in the middle of, a day old: nothing is ever in them.)
      const repoTop = paths.join(home, ".coder", "repos");
      let halves = []; try { halves = fs.readdirSync(repoTop).filter((x) => /\.(new|old)-[0-9a-z]+$/.test(x)); } catch { halves = []; }
      for (const x of halves) { const d = paths.join(repoTop, x); try { if (at - fs.statSync(d).mtimeMs >= DAY_MS && !(await hasCommit(d))) fs.rmSync(d, { recursive: true, force: true }); } catch { /* next start */ } }
      return n;
    },
    forget(p) { write(read().filter((x) => x.path !== p)); return true; },
    // (Phase 2: a Local chat starts only in a folder on the list, trusted, still there, and never the home folder.)
    // (A chat's own worktree of a repository, made by clone above, stays trusted when it has left the list's 50, but only
    // when its repository is one you trusted: being under ~/.coder/worktrees is not enough. 2026-12-13.)
    isTrusted(p) { return typeof p === "string" && !holdsHome(p, home, paths) && isDir(p) && (read().some((x) => x.path === p && x.trusted === true) || (!!this.worktreeInfo(p) && repoTrusted(this.worktreeInfo(p).repo) && real(p) === p && fs.existsSync(paths.join(p, ".git")) && !folderProblem(p, { home, paths }))); },
    // CHECKED WHEN THE FOLDER IS CHOSEN (2026-12-03): why a Local chat can't work in it ("" when it can), the same checks the
    // runner makes (container/server.mjs localDirProblem), so a refusal shows in the trust dialog, not on the first message.
    // No check of the folder's parent: on this computer the folder itself is the project (the cloud's /work check is not
    // for here; /tmp/shop was refused because anyone can write to /tmp).
    problem(p) { return folderProblem(p, { home, paths }); },
    // WHAT THE FOLDER WOULD GRANT (the permissions docs, "Project allow rules and workspace trust": a project's
    // permissions.allow rules and extra directories apply only after the trust dialog, which lists them): read from its
    // .claude/settings.json and .claude/settings.local.json, only for a folder on the list. Nothing is applied here.
    grants(p) { return read().some((x) => x.path === p) ? folderGrants(p, { paths }) : null; },
    show,
  };
}

// A branch name git allows, never an option (no leading "-"), or "". (Git's own rules, `git help check-ref-format`: a name with an accent,
// #, @ or + was left out of the branch list without a word, and refused when asked for. 2026-12-22.)
function branchName(b) {
  const s = String(b || "");
  return s.length <= 244 && s.length > 0 && s !== "@" && !/[\u0000-\u0020\u007f~^:?*[\\]|\.\.|@\{|\/\/|^[-/]|[./]$/.test(s) && !s.split("/").some((x) => x.startsWith(".") || x.endsWith(".lock")) ? s : "";
}
// owner/repo as GitHub allows them, or "" (no "..", no leading "-" or ".", nothing else).
function repoName(r) {
  const m = /^([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9_][A-Za-z0-9._-]{0,99})$/.exec(typeof r === "string" ? r : "");
  if (!m || m[2] === "." || m[2] === ".." || m[2].includes("..")) return "";
  return m[1] + "/" + m[2].replace(/\.git$/i, "");
}

const DAY_MS = 24 * 60 * 60 * 1000;
// Said when GitHub can't be reached as a repository is picked.
const OFFLINE = "Couldn't reach GitHub; starting from the copy already on this computer.";
/** A file's name as git status prints it, with its accents and spaces back ("\303\251t\303\251.txt" in quotes is été.txt). */
function plainName(s) {
  if (!/^".*"$/.test(s)) return s;
  const out = []; const t = [...s.slice(1, -1)], one = { n: 10, t: 9, r: 13, '"': 34, "\\": 92, a: 7, b: 8, f: 12, v: 11 };
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== "\\") { out.push(...Buffer.from(t[i])); continue; }
    const o = /^[0-7]{3}/.exec(t.slice(i + 1, i + 4).join(""));
    if (o) { out.push(parseInt(o[0], 8)); i += 3; } else { i++; out.push(one[t[i]] || 92); }
  }
  return Buffer.from(out).toString("utf8");
}
const HERE = "; starting from the copy already on this computer.";
const BRANCHES_MAX = 20000;
/** Said for a repository with nothing in it: there is no branch to start from. */
const emptyText = (name) => name + " has no commits yet, so there is nothing to start from. Add a first file to it on GitHub (a README is enough), then pick it again.";
const isLocked = (e) => { const s = String((e && e.stderr) || "") + "\n" + String((e && e.message) || ""); return /cannot lock ref|\.lock'|unable to (?:write|create|update)/i.test(s) && !/unable to access/i.test(s); };
/** Git's lock files left by a git that was killed (ten minutes old): removed, or this copy would never be brought up to date again. → any? */
function oldLocks(dir, before = Date.now() - 10 * 60 * 1000) {
  let n = 0;
  const look = (d, deep) => {
    let xs = []; try { xs = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const x of xs) {
      const f = path.join(d, x.name);
      if (x.isDirectory()) { if (deep) look(f, true); continue; }
      if (x.isFile() && x.name.endsWith(".lock")) try { if (fs.statSync(f).mtimeMs < before) { fs.rmSync(f, { force: true }); n++; } } catch { /* in use */ }
    }
  };
  look(dir, false); look(path.join(dir, "refs"), true);
  return n > 0;
}
/** Why the copy here could not be brought up to date (access taken away or a full disk was said as "couldn't reach GitHub"). */
function fetchNote(e, name, env) {
  if (isRefused(e)) return "GitHub refused access to " + name + (env.env || !env.why ? "" : " (" + env.why.replace(/\.$/, "") + ")") + HERE;
  const s = String((e && e.stderr) || "") + "\n" + String((e && e.message) || "");
  if (/No space left|not enough space|disk quota/i.test(s)) return "This computer's disk is full, so GitHub's newest changes could not be fetched" + HERE;
  if (isLocked(e)) return "GitHub's newest changes could not be saved, because another program has Coder's copy open" + HERE;
  return OFFLINE;
}
// Said when a clone fails with no GitHub connection in the app.
const CONNECT_GITHUB = "Connect GitHub in Repositories to open private repositories.";
/**
 * WHAT A FAILED CLONE SAYS (2026-12-14: a Windows computer with no git at all was told "Connect GitHub", though GitHub was
 * connected). No git to run: that, plainly. Git ran and GitHub said no: with no GitHub connection in the app, connect it
 * (or the server's reason the app has no token); with the connection, GitHub's refusal. Anything else: git's own reason.
 */
function cloneError(e, env, cwd) {
  if (isMissing(e, cwd)) return { error: GIT_MISSING, gitMissing: true };
  const why = gitReason(e);
  if (isRefused(e)) {
    if (!env.env) return { error: "The repository could not be cloned. " + (env.why || CONNECT_GITHUB) };
    return { error: "The repository could not be cloned: GitHub refused access" + (why ? " (" + why + ")" : "") + "." };
  }
  return { error: "The repository could not be cloned" + (why ? ": " + why.replace(/\.$/, "") + "." : ".") };
}
/** The environment that gives one git command the app's GitHub token (container/local-git.mjs githubAuthEnv, the same keys):
 * the computer's own credential helpers off, the token as an https header for github.com, ssh addresses over https. */
function githubAuthEnv(token) {
  const basic = Buffer.from("x-access-token:" + String(token)).toString("base64");
  return {
    GIT_CONFIG_COUNT: "4",
    GIT_CONFIG_KEY_0: "credential.helper", GIT_CONFIG_VALUE_0: "",
    GIT_CONFIG_KEY_1: "http.https://github.com/.extraheader", GIT_CONFIG_VALUE_1: "Authorization: Basic " + basic,
    GIT_CONFIG_KEY_2: "url.https://github.com/.insteadOf", GIT_CONFIG_VALUE_2: "git@github.com:",
    GIT_CONFIG_KEY_3: "url.https://github.com/.insteadOf", GIT_CONFIG_VALUE_3: "ssh://git@github.com/",
  };
}

// git with no prompt (a private repository without a sign-in fails instead of waiting), 10 minutes at most. `extra`: the
// app's GitHub token for this one command (githubAuthEnv), or null. WHICH git (2026-12-14, git-path.js): the person's own,
// else the copy the Windows app carries, chosen afresh each time; none at all: an ENOGIT error (said as GIT_MISSING).
// git's own words (stderr) stay on the error, for the message a failed clone gives.
function runGit(args, cwd, extra = null, { choose = chooseGit, exec = (...a) => require("node:child_process").execFile(...a) } = {}) {
  return new Promise((resolve, reject) => {
    const g = choose();
    if (!g || !g.path) { reject(missingError()); return; }
    exec(g.path, args, { cwd, timeout: 10 * 60 * 1000, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", ...coderGitEnv(extra) } }, (err, out, errOut) => {
      if (err) { if (err.stderr == null) err.stderr = String(errOut || ""); reject(err); } else resolve(String(out || ""));
    });
  });
}

function real(p) { try { return fs.realpathSync.native(p); } catch { return p; } }
// Where folder `d` is inside folder `p` ("a/b"), or "" when it isn't. By the folders themselves, not the letters of their paths:
// a Mac's git keeps the letters a folder was opened with (.CODER for .coder), and a worktree with work in it was then missed.
function innerName(d, p, paths = path) {
  for (const top of new Set([p, real(p)])) if (d.startsWith(top + paths.sep)) return d.slice(top.length + 1).split(paths.sep).join("/");
  const id = (x) => { try { const s = fs.statSync(x, { bigint: true }); return s.ino ? s.dev + ":" + s.ino : ""; } catch { return ""; } };
  const want = id(p);
  if (!want) return "";
  for (const from of new Set([d, real(d)])) {
    for (let at = from, up = paths.dirname(at); up !== at; at = up, up = paths.dirname(at)) if (id(up) === want) return paths.relative(up, from).split(paths.sep).join("/");
  }
  return "";
}

/**
 * WHETHER `p` IS THE HOME FOLDER ("home") OR HAS IT INSIDE ("above": the disk itself, /Users, C:\\Users), or "" (2026-12-22). By
 * the folders themselves, not the letters of their paths: a home folder reached through a link, in other letters (Mac, Windows) or
 * by its short Windows name was not known for home and could be trusted, and so could every folder above it, which holds more.
 */
function holdsHome(p, home, paths = path) {
  if (!home || typeof p !== "string" || !p) return "";
  const fold = (x) => { const t = paths.resolve(x); return paths.sep === "\\" || process.platform === "darwin" ? t.toLowerCase() : t; };
  const id = (x) => { try { const s = fs.statSync(x, { bigint: true }); return s.ino ? s.dev + ":" + s.ino : ""; } catch { return ""; } };
  const want = new Set([p, real(p)].map(fold)), wantId = id(p);
  for (const from of new Set([home, real(home)])) {
    for (let at = paths.resolve(from), k = 0; k < 100; k++) {
      if (want.has(fold(at)) || (wantId && id(at) === wantId)) return k ? "above" : "home";
      const up = paths.dirname(at);
      if (up === at) break;
      at = up;
    }
  }
  return "";
}
/** Why a Local chat can't work in `p` ("" when it can). */
function folderProblem(p, { home = "", paths = path } = {}) {
  if (typeof p !== "string" || !paths.isAbsolute(p)) return "This isn't a folder on this computer.";
  let st;
  try { st = fs.lstatSync(p); } catch { return "This folder is missing."; }
  if (st.isSymbolicLink()) return "This is a link to another folder. Choose the folder it leads to.";
  if (!st.isDirectory()) return "This isn't a folder.";
  if (real(p) !== p) return "This folder leads somewhere else. Choose " + real(p) + " instead.";
  const wide = holdsHome(p, home, paths);
  if (wide) return wide === "home" ? "Your home folder can't be trusted. Choose a folder inside it." : "This folder has your whole home folder in it, so it can't be trusted. Choose a folder inside your home folder.";
  try { fs.accessSync(p, fs.constants.R_OK | fs.constants.X_OK); } catch { return "This folder can't be opened by your account."; }
  return "";
}

const LIST_MAX = 50;
/** The folder's own settings' grants: { allow, dirs, mode, hooks, files, bad } (each file read alone; a bad one is said). */
function folderGrants(p, { paths = path } = {}) {
  const out = { allow: [], dirs: [], mode: "", hooks: [], files: [], bad: [] };
  for (const name of ["settings.json", "settings.local.json"]) {
    const f = paths.join(p, ".coder", name);
    let raw;
    try { raw = fs.readFileSync(f, "utf8"); } catch { continue; }
    let j;
    try { j = JSON.parse(raw); } catch { out.bad.push(".coder/" + name); continue; }
    out.files.push(".coder/" + name);
    const perms = j && typeof j.permissions === "object" && j.permissions ? j.permissions : {};
    for (const r of Array.isArray(perms.allow) ? perms.allow : []) if (typeof r === "string" && !out.allow.includes(r)) out.allow.push(r.slice(0, 300));
    for (const d of Array.isArray(perms.additionalDirectories) ? perms.additionalDirectories : []) if (typeof d === "string" && !out.dirs.includes(d)) out.dirs.push(d.slice(0, 300));
    if (typeof perms.defaultMode === "string") out.mode = perms.defaultMode.slice(0, 40);
    if (j && j.hooks && typeof j.hooks === "object") for (const ev of Object.keys(j.hooks)) if (!out.hooks.includes(ev)) out.hooks.push(ev.slice(0, 60));
  }
  out.allow = out.allow.slice(0, LIST_MAX); out.dirs = out.dirs.slice(0, LIST_MAX); out.hooks = out.hooks.slice(0, LIST_MAX);
  return out;
}

module.exports = { holdsHome, makeFolders, repoName, branchName, OFFLINE, MAX, folderProblem, folderGrants, githubAuthEnv, CONNECT_GITHUB, GIT_MISSING, cloneError, runGit };
