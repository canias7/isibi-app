// A FOLDER'S MEMORIES, FOR THE MEMORY PAGE (2026-12-04; Coder is local only). What Coder remembers about a project is kept
// on this computer, in ~/.coder/projects/<project>/memory/ (MEMORY.md and its topic files; container/coder-local.mjs
// localDataRoots, "<project>" the folder's real path with every character but a letter or digit a "-"; a Git worktree's is
// its main checkout's, so a chat in its own worktree shares the project's memory: mainCheckout). The Memory page was
// keyed by GitHub repository and read Coder's server, so a local folder's memories never showed there. Here the app reads
// (and saves) them for a folder the person trusted, with no chat or runner needed. Only plain .md files in that one folder,
// never through a link; nothing here reaches the network.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const NAME = /^[A-Za-z0-9_][\w.-]{0,99}\.md$/;
const FILE_MAX = 200_000, FILES_MAX = 100;

/** The runner's own name for a project's lasting folder (container/coder-local.mjs projectKey). */
function projectKey(folder) { return String(folder || "").replace(/[^A-Za-z0-9]/g, "-").slice(0, 200) || "-"; }
/**
 * A GIT WORKTREE'S MAIN CHECKOUT (2026-12-04; the reference app: "all worktrees ... within the same git repository share one
 * auto memory directory"): a worktree's .git is a file naming its own git folder, whose "commondir" names the repository's.
 * Anything else (a plain folder, a repository's own checkout, a submodule) is itself. The same as coder-local.mjs's.
 */
function mainCheckout(folder) {
  try {
    const dot = path.join(folder, ".git");
    if (!fs.lstatSync(dot).isFile()) return folder;
    const m = /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(dot, "utf8").slice(0, 4000));
    if (!m) return folder;
    const gitdir = path.resolve(folder, m[1]);
    const common = path.resolve(gitdir, fs.readFileSync(path.join(gitdir, "commondir"), "utf8").trim());
    if (path.basename(common) !== ".git") return folder;
    return fs.realpathSync(path.dirname(common));
  } catch { return folder; }
}
/**
 * WHICH LASTING FOLDER IS THIS PROJECT'S (2026-12-04): two folders whose paths differ only by punctuation (my-app, my/app)
 * have the same name here and shared one memory. The plain name's folder now says whose it is (project.json); another
 * folder with the same name gets its own, the name with a short hash of its path. `claim`: say so on disk (a save, the
 * runner); a read claims nothing. The same as coder-local.mjs's projectBase.
 */
const MARK = "project.json";
function projectBase(home, real, { claim = false } = {}) {
  const root = path.join(home, ".coder", "projects"), key = projectKey(real), first = path.join(root, key);
  const own = path.join(root, key.slice(0, 180) + "-" + crypto.createHash("sha256").update(String(real)).digest("hex").slice(0, 10));
  let mark = null;
  try { mark = JSON.parse(fs.readFileSync(path.join(first, MARK), "utf8")); } catch { mark = null; }
  if (mark && mark.folder === real) return { base: first };
  // (`names`: the memory files that were there when the other folder took the plain name, the ones both may have written.)
  if (mark && typeof mark.folder === "string") return { base: own, ...(Array.isArray(mark.shared) && mark.shared.length ? { from: first, names: mark.shared.filter((n) => typeof n === "string" && NAME.test(n)) } : {}) };
  if (fs.existsSync(own)) return { base: own };
  if (claim) {
    // (Memories already here are from before folders were told apart: another folder with this name starts from a copy.)
    let shared = [];
    try { shared = fs.readdirSync(path.join(first, "memory")).filter((n) => NAME.test(n)).slice(0, FILES_MAX); } catch { shared = []; }
    try { fs.mkdirSync(first, { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(first, MARK), JSON.stringify({ folder: real, ...(shared.length ? { shared } : {}) })); } catch { /* claimed at the next use */ }
  }
  return { base: first };
}
/** Where a folder's memories are: `dir`, and `only` (names) when it is read from the folder it shared before. */
function memoryPlace(home, folder, opts) {
  let real = folder;
  try { real = fs.realpathSync(folder); } catch { real = folder; }
  const b = projectBase(home, mainCheckout(real), opts);
  const dir = path.join(b.base, "memory");
  if (!b.from || fs.existsSync(dir)) return { dir, only: null };
  // (Its own folder's first use: what the shared one held then is copied in, so no memory is lost.)
  if (!(opts && opts.claim)) return { dir: path.join(b.from, "memory"), only: new Set(b.names) };
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    for (const n of b.names) { const f = path.join(b.from, "memory", n); if (plain(f)) fs.copyFileSync(f, path.join(dir, n)); }
  } catch { /* starts empty */ }
  return { dir, only: null };
}
const memoryDir = (home, folder, opts) => memoryPlace(home, folder, opts).dir;
const plain = (f) => { try { const st = fs.lstatSync(f); return st.isFile() && !st.isSymbolicLink() ? st : null; } catch { return null; } };

/**
 * AUTO MEMORY FORCED ON OR OFF FOR A FOLDER (2026-12-16, the Memory page's switch): the person's switch for a folder is the
 * lowest say. The folder's .coder/settings.json and .coder/settings.local.json (autoMemoryEnabled, or CODER_DISABLE_AUTO_MEMORY
 * / CODER_DISABLE_CODER_MDS in their `env`, under Claude Code's names too; the local file over the shared one), then the
 * variables the app started with, decide over it, as the runner's memoryOn does (container/server.mjs). → null when the switch
 * decides, else { on, why }.
 */
const VAR_ON = /^(1|true|yes|on)$/i, VAR_OFF = /^(0|false|no|off)$/i;
const MEM_VARS = { CODER_DISABLE_AUTO_MEMORY: "CODER_DISABLE_AUTO_MEMORY", CLAUDE_CODE_DISABLE_AUTO_MEMORY: "CODER_DISABLE_AUTO_MEMORY", CODER_DISABLE_CODER_MDS: "CODER_DISABLE_CODER_MDS", CLAUDE_CODE_DISABLE_CLAUDE_MDS: "CODER_DISABLE_CODER_MDS", CODER_AUTO_MEMORY_ENABLED: "CODER_AUTO_MEMORY_ENABLED" };
function memoryForced(folder, env) {
  const vars = {}, from = {};
  for (const f of ["settings.json", "settings.local.json"]) {
    const file = path.join(folder, ".coder", f), st = plain(file);
    if (!st || st.size > 1_000_000) continue;
    let j = null;
    try { j = JSON.parse(fs.readFileSync(file, "utf8")); } catch { j = null; }
    if (!j || typeof j !== "object" || Array.isArray(j)) continue;
    const set = new Set();
    if (j.env && typeof j.env === "object" && !Array.isArray(j.env)) for (const [k, v] of Object.entries(j.env)) if (MEM_VARS[k] && String(v ?? "").trim()) { vars[MEM_VARS[k]] = String(v); from[MEM_VARS[k]] = k + " in .coder/" + f; set.add(MEM_VARS[k]); }
    if (typeof j.autoMemoryEnabled === "boolean" && !set.has("CODER_AUTO_MEMORY_ENABLED")) { vars.CODER_AUTO_MEMORY_ENABLED = String(j.autoMemoryEnabled); from.CODER_AUTO_MEMORY_ENABLED = "autoMemoryEnabled in .coder/" + f; }
  }
  // (The app's own environment, which the chats start with: Coder's name over Claude Code's.)
  const e = env && typeof env === "object" ? env : {};
  for (const [k, c] of Object.entries(MEM_VARS).sort(([a], [b]) => (a.startsWith("CODER_") ? 1 : 0) - (b.startsWith("CODER_") ? 1 : 0))) if (typeof e[k] === "string" && e[k].trim()) { vars[c] = e[k]; from[c] = k + " on this computer"; }
  const on = (v) => {
    if (VAR_ON.test(String(v.CODER_DISABLE_CODER_MDS ?? "").trim())) return false;
    const d = String(v.CODER_DISABLE_AUTO_MEMORY ?? "").trim();
    if (VAR_ON.test(d)) return false;
    if (VAR_OFF.test(d)) return true;
    return !VAR_OFF.test(String(v.CODER_AUTO_MEMORY_ENABLED ?? "").trim());
  };
  const a = on(vars), b = on({ CODER_AUTO_MEMORY_ENABLED: "false", ...vars });
  if (a !== b) return null;
  const which = VAR_ON.test(String(vars.CODER_DISABLE_CODER_MDS ?? "").trim()) ? "CODER_DISABLE_CODER_MDS" : String(vars.CODER_DISABLE_AUTO_MEMORY ?? "").trim() ? "CODER_DISABLE_AUTO_MEMORY" : "CODER_AUTO_MEMORY_ENABLED";
  return { on: a, why: (a ? "Turned on by " : "Turned off by ") + (from[which] || which) + "." };
}

/** `home`: the person's home; `isTrusted(folder)`: folders.js's; `env`: the variables the app started with. */
function makeMemory({ home, isTrusted = () => false, env = {} }) {
  const ok = (folder) => typeof folder === "string" && path.isAbsolute(folder) && isTrusted(folder);
  const NOT = { ok: false, why: "That folder is not one you trusted on this computer." };
  return {
    /** { ok, folder, dir, files: { "<name>.md": text }, forced? }: MEMORY.md first, then the topic files by name; `forced`: memoryForced. */
    list(folder) {
      if (!ok(folder)) return NOT;
      const { dir, only } = memoryPlace(home, folder);
      let names = [];
      try { names = fs.readdirSync(dir).filter((n) => NAME.test(n) && (!only || only.has(n))).sort((a, b) => (a === "MEMORY.md" ? -1 : b === "MEMORY.md" ? 1 : a < b ? -1 : 1)).slice(0, FILES_MAX); } catch { names = []; }
      const files = {};
      for (const n of names) {
        const st = plain(path.join(dir, n));
        if (!st || st.size > FILE_MAX) continue;
        try { files[n] = fs.readFileSync(path.join(dir, n), "utf8"); } catch { /* skipped */ }
      }
      const forced = memoryForced(folder, env);
      return { ok: true, folder, dir, files, ...(forced ? { forced } : {}) };
    },
    /**
     * THE INSTRUCTION FILES ON THIS COMPUTER, FOR THE MEMORY PAGE'S INSTRUCTIONS / RULES TAB (owner, 2026-12-16: the cloud
     * copy is gone; Claude Code keeps personal instructions only on the person's computer). Changed with write / remove below. The personal ones,
     * read by the runner for every chat (container/coder-local.mjs userInstructions): ~/.coder/CODER.md and the .md files in
     * ~/.coder/rules and its sub folders. With a trusted `folder`, its own (the runner's memoryFiles and the rule loader):
     * CODER.md, .coder/CODER.md, CODER.local.md and .coder/rules/ (its .md files, in sub folders too).
     * LINKS ARE FOLLOWED AS THE CHATS FOLLOW THEM (2026-12-16; Claude Code's memory docs: "The `.claude/rules/` directory supports
     * symlinks"): a linked file or folder is read through, a folder reached twice (a loop) is passed by, no hidden names, at
     * most 200 rule files, 10 folders deep (userInstructions' limits). A file reached through a link is listed in `links`
     * ({ to: where it really is }); the page shows it but does not change it, as write and remove below never go through a
     * link (Claude Code's Edit and Write tools "refuse to write through a symlink", pointing at the link's target instead).
     * A folder's file or rule whose link leads out of the folder is marked `out`: chats don't load it (the runner's
     * linkedOpen: an outside import, which Coder has no approval for). 200 KB each.
     * { ok, home, personal: text | null, rules: { name: text }, folder?, project: { "CODER.md" | ".coder/CODER.md" |
     * "CODER.local.md": text }, projectRules: { "sub/name.md": text }, links: { personal?, rules, project?, projectRules? } }.
     */
    instructions(folder) {
      const real = (f) => { try { return fs.realpathSync(f); } catch { return null; } };
      // (A file's text through its links, or null; with `link`, where it really is when that is not where it was asked for.)
      const read = (f, top) => {
        let st; try { st = fs.statSync(f); } catch { return null; }
        if (!st.isFile() || st.size > FILE_MAX) return null;
        let text; try { text = fs.readFileSync(f, "utf8"); } catch { return null; }
        const to = real(f), asked = path.join(real(path.dirname(f)) || path.dirname(f), path.basename(f));
        const linked = !!to && (to !== asked || isLink(f) || throughLink(f, top));
        return { text, ...(linked ? { link: { to, ...(top.inside && !insideOf(to, top.inside) ? { out: true } : {}) } } : {}) };
      };
      const rulesIn = (dir, top) => {
        const out = {}, links = {}, been = new Set();
        let count = 0;
        const walk = (d, pre, depth) => {
          const r = real(d); if (!r || been.has(r)) return; been.add(r);
          let names = [];
          try { names = fs.readdirSync(d).filter((n) => SEG.test(n)).sort(); } catch { return; }
          for (const n of names) {
            if (count >= RULES_MAX) return;
            const f = path.join(d, n);
            let st; try { st = fs.statSync(f); } catch { continue; }
            if (st.isDirectory()) { if (depth < RULES_DEPTH) walk(f, pre + n + "/", depth + 1); }
            else if (st.isFile() && NAME.test(n)) { const t = read(f, top); if (t) { out[pre + n] = t.text; count++; if (t.link) links[pre + n] = t.link; } }
          }
        };
        walk(dir, "", 0);
        return { out, links };
      };
      const homeTop = { base: home };
      const pf = read(path.join(home, ".coder", "CODER.md"), homeTop), pr = rulesIn(path.join(home, ".coder", "rules"), homeTop);
      const out = { ok: true, home, personal: pf ? pf.text : null, rules: pr.out, links: { rules: pr.links, ...(pf && pf.link ? { personal: pf.link } : {}) } };
      if (folder) {
        if (!ok(folder)) return { ...out, why: NOT.why };
        const top = { base: folder, inside: real(folder) || folder };
        out.folder = folder; out.project = {}; out.links.project = {};
        for (const n of ["CODER.md", ".coder/CODER.md", "CODER.local.md"]) { const t = read(path.join(folder, ...n.split("/")), top); if (t) { out.project[n] = t.text; if (t.link) out.links.project[n] = t.link; } }
        const rr = rulesIn(path.join(folder, ".coder", "rules"), top);
        out.projectRules = rr.out; out.links.projectRules = rr.links;
      }
      return out;
    },
    /** Saves one memory file's text (an existing one, or a new .md name). */
    save(folder, name, text) {
      if (!ok(folder)) return NOT;
      if (!NAME.test(String(name || "")) || typeof text !== "string") return { ok: false, why: "That is not a memory file." };
      if (text.length > FILE_MAX) return { ok: false, why: "That file is too long." };
      const dir = memoryDir(home, folder, { claim: true }), f = path.join(dir, name);
      try { fs.lstatSync(f); if (!plain(f)) return { ok: false, why: "That file is a link or not a plain file, so it was left as it is." }; } catch { /* new */ }
      try { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); fs.writeFileSync(f, text); } catch (e) { return { ok: false, why: String((e && e.message) || e).slice(0, 200) }; }
      return { ok: true };
    },
    /**
     * CHANGE ONE FILE FROM THE MEMORY PAGE (owner, 2026-12-16: "SURE LET IT EDIT TOO"; the reference app's /memory opens
     * any of these files to edit, "selecting one that doesn't exist yet creates it first", and its desktop file pane warns
     * when "the file changed on disk"). `where`, `name`: which file, only these:
     *   personal  ~/.coder/CODER.md                     (name ignored)
     *   rule      ~/.coder/rules/<name>                 (name "sub/x.md", 5 parts at most)
     *   project   <folder>/CODER.md, .coder/CODER.md or CODER.local.md (name is one of those)
     *   prule     <folder>/.coder/rules/<name>
     *   auto      the folder's auto memory folder, <name> one plain .md file there
     * A folder must be a full path the person trusted on this computer. Nothing on the way below ~/.coder or the folder may
     * be a link, and the file itself must be a plain file if it is there. `base`: the text the page started from (null: the
     * file was not there); with `check`, a file that is not that any more is left alone → { ok: false, changed: true, now }.
     */
    write(o) {
      const t = target(o);
      if (!t.ok) return t;
      const text = o && o.text;
      if (typeof text !== "string") return { ok: false, why: "That is not text." };
      if (text.length > FILE_MAX) return { ok: false, why: "That file is too long." };
      const now = readNow(t.file);
      if (now === false) return { ok: false, why: "That file is a link or not a plain file, so it was left as it is." };
      if (o.check !== false && (typeof o.base === "string" ? o.base : null) !== now) return { ok: false, changed: true, now, why: now === null ? "This file was deleted on this computer since you opened it." : "This file changed on this computer since you opened it." };
      try {
        let d = t.root;
        fs.mkdirSync(d, { recursive: true, mode: 0o700 });
        for (const s of t.segs.slice(0, -1)) { d = path.join(d, s); try { fs.mkdirSync(d, { mode: 0o700 }); } catch (e) { if (!e || e.code !== "EEXIST") throw e; } if (!plainDir(d)) return { ok: false, why: "A folder on the way is a link, so nothing was saved." }; }
        fs.writeFileSync(t.file, text);
      } catch (e) { return { ok: false, why: String((e && e.message) || e).slice(0, 200) }; }
      return { ok: true };
    },
    /** DELETE A RULE OR AN AUTO MEMORY NOTE (memory.md: "plain markdown you can edit or delete at any time"): where rule, prule or auto. */
    remove(o) {
      if (!o || !["rule", "prule", "auto"].includes(o.where)) return { ok: false, why: "Only a rule or a memory can be deleted here." };
      const t = target(o);
      if (!t.ok) return t;
      const now = readNow(t.file);
      if (now === false) return { ok: false, why: "That file is a link or not a plain file, so it was left as it is." };
      if (now === null) return { ok: true, gone: true };
      try { fs.unlinkSync(t.file); } catch (e) { return { ok: false, why: String((e && e.message) || e).slice(0, 200) }; }
      return { ok: true };
    },
  };
  // (Where a page's file is: { ok, root, segs, file }, or { ok: false, why }. Every part checked; nothing on the way a link.)
  function target(o) {
    const where = o && o.where, name = String((o && o.name) || ""), folder = o && o.folder;
    const BAD = { ok: false, why: "That is not one of your instruction or memory files." };
    const ruleSegs = (n) => { const s = n.split("/"); return s.length <= 5 && s.slice(0, -1).every((x) => SEG.test(x)) && NAME.test(s[s.length - 1]) ? s : null; };
    let root, segs;
    if (where === "personal") { root = path.join(home, ".coder"); segs = ["CODER.md"]; }
    else if (where === "rule") { const s = ruleSegs(name); if (!s) return BAD; root = path.join(home, ".coder"); segs = ["rules", ...s]; }
    else if (where === "project" || where === "prule" || where === "auto") {
      if (!ok(folder)) return NOT;
      if (where === "project") { if (!PROJECT_FILES.includes(name)) return BAD; root = folder; segs = name.split("/"); }
      else if (where === "prule") { const s = ruleSegs(name); if (!s) return BAD; root = folder; segs = [".coder", "rules", ...s]; }
      else { if (!NAME.test(name)) return BAD; root = memoryDir(home, folder, { claim: true }); segs = [name]; }
    } else return BAD;
    let d = root;
    for (const s of segs.slice(0, -1)) { d = path.join(d, s); if (fs.existsSync(d) || isLink(d)) { if (!plainDir(d)) return { ok: false, why: "A folder on the way is a link, so it was left as it is." }; } }
    const file = path.join(root, ...segs);
    if (!file.startsWith(root + path.sep)) return BAD;
    return { ok: true, root, segs, file };
  }
}
const SEG = /^[A-Za-z0-9_][\w.-]{0,99}$/;
/** The chats' limits for a rules folder (container/coder-local.mjs userInstructions): files, and folders deep. */
const RULES_MAX = 200, RULES_DEPTH = 10;
/** Is `p` `top` or inside it? */
const insideOf = (p, top) => p === top || p.startsWith(top.endsWith(path.sep) ? top : top + path.sep);
/** Is a folder on the way from `top.base` to `f` a link? */
const throughLink = (f, top) => {
  const base = top && top.base; if (!base) return false;
  const rel = path.relative(base, path.dirname(f)); if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) return false;
  let d = base;
  for (const s of rel.split(path.sep)) { d = path.join(d, s); if (isLink(d)) return true; }
  return false;
};
const PROJECT_FILES = ["CODER.md", ".coder/CODER.md", "CODER.local.md"];
const isLink = (f) => { try { return fs.lstatSync(f).isSymbolicLink(); } catch { return false; } };
const plainDir = (d) => { try { const st = fs.lstatSync(d); return st.isDirectory() && !st.isSymbolicLink(); } catch { return false; } };
/** A file's text now: null when it is not there, false when it is a link or not a plain file. */
const readNow = (f) => { let st; try { st = fs.lstatSync(f); } catch { return null; } if (!st.isFile() || st.isSymbolicLink()) return false; try { return fs.readFileSync(f, "utf8"); } catch { return false; } };

module.exports = { makeMemory, memoryForced, memoryDir, projectKey, projectBase, mainCheckout, NAME, FILE_MAX };
