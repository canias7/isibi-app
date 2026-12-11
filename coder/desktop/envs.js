// SAVED LOCAL ENVIRONMENTS (2026-12-02; the desktop docs' "Environment configuration"): "A saved environment is an entry in
// the environment selector that records where Claude runs, so you can start later sessions there. A local or SSH environment
// also holds the folders Claude works in." Each one here: a name, its folders (trusted folders from the folder list), its
// environment variables ("one KEY=value per line"; "Only sessions you start from that environment get the variables") and
// its Worktree default. Kept on this computer only (userData/local-envs.json), never on Coder's server; the variables
// encrypted with the system's keychain (see makeEnvs).
//
// "Environments that Desktop creates for you": the first time the list is read, up to eight are made from the local folders
// used most in the last month. Only Local: the Cloud tab is paused and there is no SSH or WSL here.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");

const MAX_ENVS = 50;
const AUTO_MAX = 8;
const MONTH_MS = 30 * 24 * 60 * 60 * 1000;
const USES_MAX = 500;
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
// (Names the app or the runner sets itself: "your sessions get its value for those instead of yours". PATH has its own
// instructions in the docs, so it is not taken from here either.)
const OWN = /^(PATH|HOME|CODER_.*|ELECTRON_.*|XAI_API_KEY)$/;
const ENV_ID = /^env-[a-f0-9]{12}$/;
const CHAT_ID = /^[a-z0-9][a-z0-9-]{2,40}$/;
// "For a local session, Desktop removes both about 30 days after the session is archived or you last open it, whichever is later."
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
// (A branch prefix: letters, digits and / . _ - only, as git allows in a branch name.)
const PREFIX = /^[A-Za-z0-9][A-Za-z0-9/._-]{0,59}$/;

/** "one KEY=value per line": { vars, skipped } (blank lines and # comments are skipped quietly). */
function parseVars(text) {
  const vars = {}, skipped = [];
  for (const raw of String(text || "").split(/\r?\n/).slice(0, 500)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const i = line.indexOf("=");
    const k = i > 0 ? line.slice(0, i).trim() : "";
    if (!ENV_NAME.test(k) || k.length > 200) { skipped.push(line.slice(0, 60)); continue; }
    if (OWN.test(k)) { skipped.push(k); continue; }
    vars[k] = line.slice(i + 1).slice(0, 32_000);
  }
  return { vars, skipped };
}

/**
 * THE VARIABLES ARE KEPT ENCRYPTED (2026-12-05; the desktop docs: "Variables you save here are stored encrypted on your
 * machine"). `safe` is Electron's safeStorage (the system's own keychain: Keychain on macOS, DPAPI on Windows, the desktop's
 * secret store on Linux). In the file an environment has `varsEnc` (base64 of the encrypted text) and no `vars`; they are
 * decrypted only here, in the app's main process: when a chat's runner starts (raw) and when the form opens them to edit
 * (vars). A file written before this is rewritten encrypted the first time it is read. With no keychain the app can use
 * (Linux with no secret store, or its "basic_text" fallback, which is no protection), they stay as plain text, as before, and
 * the form says so. Values are never logged.
 */
function safeOk(safe) {
  try {
    if (!safe || typeof safe.isEncryptionAvailable !== "function" || !safe.isEncryptionAvailable()) return false;
    if (typeof safe.getSelectedStorageBackend === "function" && safe.getSelectedStorageBackend() === "basic_text") return false;
    return true;
  } catch { return false; }
}
function makeEnvs({ file, folders, now = () => Date.now(), paths = path, run = spawnSync, safe = null }) {
  const canSeal = () => safeOk(safe);
  const seal = (text) => safe.encryptString(String(text)).toString("base64");
  /** An environment's variables as text: { text, ok } (ok false: kept encrypted, and this computer can't open them now). */
  const open = (e) => {
    if (!e || typeof e.varsEnc !== "string" || !e.varsEnc) return { text: e && typeof e.vars === "string" ? e.vars : "", ok: true };
    try { if (!canSeal()) return { text: "", ok: false }; return { text: String(safe.decryptString(Buffer.from(e.varsEnc, "base64"))), ok: true }; } catch { return { text: "", ok: false }; }
  };
  /** Puts the text on the record, encrypted when it can be. Empty: nothing kept at all. */
  const put = (e, text) => {
    delete e.vars; delete e.varsEnc; delete e.varNames;
    const t = String(text || "");
    if (!t) return;
    if (canSeal()) { try { e.varsEnc = seal(t); e.varNames = Object.keys(parseVars(t).vars); return; } catch { /* kept as before, below */ } }
    e.vars = t;
  };
  const namesOf = (e) => (typeof e.varsEnc === "string" && e.varsEnc ? (Array.isArray(e.varNames) ? e.varNames.filter((k) => typeof k === "string" && ENV_NAME.test(k)) : []) : Object.keys(parseVars(e.vars).vars));
  const blank = () => ({ seeded: false, envs: [], uses: [], chats: {}, settings: {} });
  const read = () => {
    try {
      const v = JSON.parse(fs.readFileSync(file, "utf8"));
      if (!v || typeof v !== "object") return blank();
      const s = { seeded: v.seeded === true, envs: Array.isArray(v.envs) ? v.envs.filter((e) => e && ENV_ID.test(e.id)) : [], uses: Array.isArray(v.uses) ? v.uses.filter((u) => u && typeof u.path === "string") : [], chats: v.chats && typeof v.chats === "object" ? v.chats : {}, settings: v.settings && typeof v.settings === "object" ? v.settings : {} };
      // (A file from before 2026-12-05, or one saved while there was no keychain: its plain variables are encrypted now and the
      // file written again, so nothing stays in plain text. Not written: they stay as they are, and nothing is lost.)
      if (canSeal() && s.envs.some((e) => typeof e.vars === "string" && e.vars)) {
        let moved = 0;
        for (const e of s.envs) if (typeof e.vars === "string" && e.vars && !e.varsEnc) { const t = e.vars; put(e, t); if (e.varsEnc) moved++; }
        if (moved) write(s);
      }
      return s;
    } catch { return blank(); }
  };
  // (Written beside the file and moved over it, so a crash mid-write never leaves half a file.)
  const write = (s) => { try { fs.mkdirSync(paths.dirname(file), { recursive: true }); const t = file + ".tmp"; fs.writeFileSync(t, JSON.stringify(s), { mode: 0o600 }); fs.renameSync(t, file); return true; } catch { return false; } };
  const newId = () => "env-" + crypto.randomBytes(6).toString("hex");
  const view = (e) => ({ id: e.id, name: e.name, folders: e.folders.map((p) => ({ path: p, label: folders.show(p), name: paths.basename(p) || p, trusted: folders.isTrusted(p) })), varNames: namesOf(e), worktree: !!e.worktree, auto: !!e.auto });

  // "The first time you open the Code tab … Desktop creates up to eight environments. The environments come from the local …
  // folders you used most in the last month." Counted from the chats started here, and the folder list's own dates.
  function seed(s) {
    const since = now() - MONTH_MS, count = new Map();
    for (const u of s.uses) if (u.at >= since) count.set(u.path, (count.get(u.path) || 0) + 1);
    for (const f of folders.recent()) if (f.trusted && !count.has(f.path) && typeof f.at === "number" && f.at >= since) count.set(f.path, 0);
    const top = [...count.entries()].filter(([p]) => folders.isTrusted(p)).sort((a, b) => b[1] - a[1]).slice(0, AUTO_MAX);
    for (const [p] of top) s.envs.push({ id: newId(), name: (paths.basename(p) || p).slice(0, 80), folders: [p], worktree: false, auto: true });
    s.seeded = true;
  }

  function clean(o) {
    const name = String((o && o.name) || "").trim().slice(0, 80);
    if (!name) throw new Error("Give the environment a name.");
    const list = Array.isArray(o.folders) ? o.folders.map(String) : [];
    const fs2 = [...new Set(list)].slice(0, 20);
    if (!fs2.length) throw new Error("Add a folder for Coder to work in.");
    for (const p of fs2) if (!folders.isTrusted(p)) throw new Error("Only a trusted folder can be used.");
    // (`vars` not a string: the form never opened them, so an edit leaves them exactly as they are.)
    const vars = typeof o.vars === "string" ? o.vars.slice(0, 64_000) : null;
    return { name, folders: fs2, vars, worktree: o.worktree === true };
  }

  const git = (args, cwd) => { try { return run("git", args, { cwd, encoding: "utf8", timeout: 60_000, stdio: ["ignore", "pipe", "pipe"], windowsHide: true }); } catch { return null; } };
  // Changes: anything `git status` lists (gitignored files don't count).
  const dirty = (p) => { const r = git(["status", "--porcelain"], p); return !r || r.status !== 0 || String(r.stdout || "").trim() !== ""; };
  const removeWt = (wt) => {
    if (!wt.root || !fs.existsSync(wt.root)) return false;
    const r = git(["worktree", "remove", "--force", wt.path], wt.root);
    if (!r || r.status !== 0) return !fs.existsSync(wt.path);
    // (A GitHub chat's own coder/<chat> branch goes with it when GitHub has all its commits, or it has none of its own; one
    // with commits GitHub doesn't have stays, so nothing is thrown away. Any other branch stays. 2026-12-11.)
    if (/^coder\//.test(String(wt.branch || ""))) {
      const c = git(["rev-list", "--count", "refs/heads/" + wt.branch, "--not", "--remotes"], wt.root);
      if (c && c.status === 0 && String(c.stdout || "").trim() === "0") git(["branch", "-D", "--", wt.branch], wt.root);
    }
    git(["worktree", "prune"], wt.root);
    return true;
  };
  return {
    list() { const s = read(); if (!s.seeded) { seed(s); write(s); } return s.envs.map(view); },
    get(id) { const e = read().envs.find((x) => x.id === id); return e ? view(e) : null; },
    save(o) {
      const s = read(), c = clean(o || {});
      if (o && o.id) {
        const e = s.envs.find((x) => x.id === o.id);
        if (!e) throw new Error("That environment is gone.");
        const { vars, ...rest } = c;
        Object.assign(e, rest, { auto: false });
        if (vars !== null) put(e, vars);
        write(s); return view(e);
      }
      if (s.envs.length >= MAX_ENVS) throw new Error("You have too many environments. Delete one first.");
      const { vars, ...rest } = c;
      const e = { id: newId(), ...rest, auto: false };
      put(e, vars || "");
      s.envs.push(e); s.seeded = true; write(s); return view(e);
    },
    remove(id) { const s = read(); const n = s.envs.length; s.envs = s.envs.filter((x) => x.id !== id); write(s); return s.envs.length < n; },
    // A chat started in a folder: counted for the environments made for you.
    used(p) { if (typeof p !== "string" || !p) return; const s = read(); s.uses = [{ path: p, at: now() }, ...s.uses].slice(0, USES_MAX); write(s); },
    // The chat's environment and Worktree choice, remembered so its runner starts the same way after the app restarts.
    remember(chat, o) { if (!CHAT_ID.test(String(chat || ""))) return; const s = read(); s.chats[chat] = { env: ENV_ID.test(String(o.env || "")) ? o.env : "", worktree: o.worktree === true }; const keys = Object.keys(s.chats); if (keys.length > 1000) delete s.chats[keys[0]]; write(s); },
    // THE WORKTREE SETTINGS (the desktop docs: "set Worktree location in Settings > Code", "You can also set a Branch prefix …
    // Desktop prepends it to every worktree branch name"). "" = the default (<project>/.coder/worktrees/, no prefix).
    settings() { const st = read().settings; return { worktreeLocation: typeof st.worktreeLocation === "string" ? st.worktreeLocation : "", branchPrefix: typeof st.branchPrefix === "string" ? st.branchPrefix : "" }; },
    setSettings(o) {
      const loc = String((o && o.worktreeLocation) || "").trim(), pre = String((o && o.branchPrefix) || "").trim();
      if (loc && !paths.isAbsolute(loc)) throw new Error("Choose a full folder path for worktrees, or leave it empty.");
      if (pre && (!PREFIX.test(pre) || /\.\.|\/\/|\.lock$/.test(pre))) throw new Error("A branch prefix may use letters, digits and / . _ - only.");
      const s = read(); s.settings = { worktreeLocation: loc.slice(0, 1000), branchPrefix: pre }; write(s); return this.settings();
    },
    // The worktree a chat's runner made (its folder and the project it belongs to), and when the chat was last opened here.
    noteWorktree(chat, wt) { const s = read(), c = s.chats[chat]; if (!c || !wt || typeof wt.path !== "string") return; c.wt = { path: wt.path, root: String(wt.root || ""), branch: String(wt.branch || "") }; write(s); },
    opened(chat) { const s = read(), c = s.chats[String(chat || "")]; if (!c) return; c.openedAt = now(); write(s); },
    // ARCHIVED (the desktop docs' "Keep uncommitted changes when a session is archived"): a worktree with no changes is
    // removed at once ("They don't count as changes, so Desktop can delete the worktree"); one with changes "stays on disk
    // with its changes", removed about 30 days after the archive or the last open, whichever is later. Unarchive keeps it.
    archived(chat, yes) {
      const s = read(), c = s.chats[String(chat || "")];
      if (!c) return { kept: false, removed: false };
      if (!yes) { delete c.archivedAt; write(s); return { kept: !!c.wt, removed: false }; }
      c.archivedAt = now(); write(s);
      // (A GitHub chat's own worktree, coder/<chat>, waits the 30 days even when clean, so an unarchived chat goes on there.)
      if (c.wt && !/^coder\//.test(String(c.wt.branch || "")) && !dirty(c.wt.path)) { const ok = removeWt(c.wt); if (ok) { delete c.wt; write(s); } return { kept: false, removed: ok }; }
      return { kept: !!c.wt, removed: false };
    },
    // Run when the app starts: archived chats' worktrees past their 30 days.
    sweep() {
      const s = read(); let n = 0;
      for (const c of Object.values(s.chats)) {
        if (!c || !c.wt || !c.archivedAt) continue;
        if (now() - Math.max(c.archivedAt, c.openedAt || 0) < KEEP_MS) continue;
        if (removeWt(c.wt)) { delete c.wt; n++; }
      }
      if (n) write(s);
      return n;
    },
    // A CHAT REMOVED (2026-12-11): its worktree goes now, not 30 days later. → whether it is gone.
    removeFor(chat) {
      const s = read(), c = s.chats[String(chat || "")];
      if (!c || !c.wt) return false;
      const ok = removeWt(c.wt);
      if (ok) { delete s.chats[String(chat)]; write(s); }
      return ok;
    },
    // The worktrees chats still use, for folders.js sweepLoose.
    paths() { return new Set(Object.values(read().chats).filter((c) => c && c.wt && typeof c.wt.path === "string").map((c) => c.wt.path)); },
    // (The worktree a chat is in, for the page's remove window, which says it stays on disk: { path, branch } or null. 2026-12-05.)
    worktreeOf(chat) { const c = read().chats[String(chat || "")]; return c && c.wt && typeof c.wt.path === "string" && c.wt.path ? { path: c.wt.path, branch: String(c.wt.branch || "") } : null; },
    chat(chat) { const c = read().chats[String(chat || "")]; return c && typeof c === "object" ? { env: String(c.env || ""), worktree: c.worktree === true } : null; },
    // (For the runner's start, in the main process only: the variables decrypted. `locked`: they could not be opened.)
    raw(id) { const e = read().envs.find((x) => x.id === id); if (!e) return null; const v = open(e); const { varsEnc, varNames, ...rest } = e; void varsEnc; void varNames; return { ...rest, folders: [...e.folders], vars: v.text, ...(v.ok ? {} : { locked: true }) }; },
    // THE FORM'S (the one place the page gets values, as it did before: the edit form's own box): the variables of one
    // environment as text, and how this computer keeps them. `id` "": a new environment, only how they will be kept.
    vars(id) {
      const e = id ? read().envs.find((x) => x.id === id) : null;
      const v = e ? open(e) : { text: "", ok: true };
      return { vars: v.text, encrypted: canSeal(), ...(v.ok ? {} : { locked: true }) };
    },
  };
}

module.exports = { makeEnvs, parseVars, AUTO_MAX, MONTH_MS, ENV_ID, KEEP_MS };
