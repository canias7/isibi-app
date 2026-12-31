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
const FILE_MAX = 200_000;
/**
 * A FILE'S BYTES AS TEXT, in the ways editors save it (UTF-8 or UTF-16, with or without a mark at the start), or null when it is not
 * text. The chats read them so too (container/coder-ownfiles.mjs plainTextOf). A file Notepad saved as "Unicode" showed as
 * boxes here, and saving it from the page would have written the boxes. 2026-12-22.
 */
function textOf(buf) {
  let t;
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) t = buf.subarray(2).toString("utf16le");
  else if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) t = Buffer.from(buf.subarray(2, 2 + ((buf.length - 2) & ~1))).swap16().toString("utf16le");
  else t = buf.toString("utf8").replace(/^\uFEFF/, "");
  return t.includes("\0") ? null : t;
}
const NOT_TEXT = "It is not a text file, so chats don't load it.";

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
    if (path.basename(common) !== ".git" || !ownWorktree(folder, gitdir, common)) return folder;
    return fs.realpathSync(path.dirname(common));
  } catch { return folder; }
}
/** Whether that repository knows this worktree as its own (coder-local.mjs's says how). 2026-12-31. */
function ownWorktree(folder, gitdir, common) {
  if (fs.realpathSync(path.dirname(gitdir)) !== path.join(fs.realpathSync(common), "worktrees")) return false;
  let said = ""; try { said = fs.readFileSync(path.join(gitdir, "gitdir"), "utf8").trim(); } catch { said = ""; }
  const at = said ? path.dirname(path.resolve(gitdir, said)) : "";
  return !at || !fs.existsSync(at) || fs.realpathSync(at) === fs.realpathSync(folder);
}
/**
 * WHOSE MEMORY A FOLDER HAS (2026-12-22, FC14; the reference app: "all worktrees and subdirectories within the same repo share
 * one auto memory directory. Outside a git repo, the project root is used instead"): the repository the folder is in, a
 * worktree's main checkout; else the folder itself. The same as coder-local.mjs's.
 */
function memoryProject(folder) {
  for (let at = folder; ; ) {
    const dot = path.join(at, ".git");
    let st = null; try { st = fs.lstatSync(dot); } catch { st = null; }
    if (st && (st.isFile() || fs.existsSync(path.join(dot, "HEAD")))) return mainCheckout(at);
    const up = path.dirname(at);
    if (up === at) return folder;
    at = up;
  }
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
    try { shared = fs.readdirSync(path.join(first, "memory")).filter((n) => NAME.test(n)); } catch { shared = []; }
    try { fs.mkdirSync(first, { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(first, MARK), JSON.stringify({ folder: real, ...(shared.length ? { shared } : {}) })); } catch { /* claimed at the next use */ }
  }
  return { base: first };
}
/**
 * MEMORIES KEPT SOMEWHERE ELSE BEFORE (a worktree's or a sub folder's own), brought into the project's: the same as
 * coder-local.mjs's pendingMemories, adoptMemories, oldMemoryPlaces and adoptOld, which say how.
 */
function pendingMemories(fromDir, toDir, { once = true, only = null } = {}) {
  if (path.resolve(fromDir) === path.resolve(toDir)) return [];
  let since = 0;
  if (once) try { since = fs.statSync(path.join(fromDir, ".moved")).mtimeMs; } catch { since = 0; }
  let names = [];
  try { if (!fs.lstatSync(fromDir).isDirectory()) return []; names = fs.readdirSync(fromDir); } catch { return []; }
  return names.filter((n) => { if (!NAME.test(n) || (only && !only.includes(n))) return false; try { const st = fs.lstatSync(path.join(fromDir, n)); return st.isFile() && st.size > 0 && st.mtimeMs > since; } catch { return false; } }).sort();
}
function adoptMemories(fromDir, toDir, { once = true, only = null } = {}) {
  const names = pendingMemories(fromDir, toDir, { once, only }), renamed = new Map();
  if (!names.length) return 0;
  let n = 0, all = true;
  try { fs.mkdirSync(toDir, { recursive: true, mode: 0o700 }); } catch { return 0; }
  for (const name of names) {
    if (name === "MEMORY.md") continue;
    try {
      const src = path.join(fromDir, name), buf = fs.readFileSync(src);
      for (let i = 1; ; i++) {
        const to = i === 1 ? name : name.slice(0, -3).slice(0, 90) + "-" + i + ".md", dst = path.join(toDir, to);
        let st = null; try { st = fs.lstatSync(dst); } catch { st = null; }
        if (st && !(st.isFile() && st.size === buf.length && fs.readFileSync(dst).equals(buf))) continue;
        if (!st) { fs.copyFileSync(src, dst, fs.constants.COPYFILE_EXCL); n++; }
        if (i > 1) renamed.set(name, to);
        break;
      }
    } catch { all = false; }
  }
  if (names.includes("MEMORY.md")) try {
    const dst = path.join(toDir, "MEMORY.md");
    let text = fs.readFileSync(path.join(fromDir, "MEMORY.md"), "utf8"), have = "";
    for (const [was, now] of renamed) text = text.split("](" + was + ")").join("](" + now + ")");
    let st = null; try { st = fs.lstatSync(dst); } catch { st = null; }
    if (st && !st.isFile()) throw new Error("not a plain file");
    if (st) have = fs.readFileSync(dst, "utf8");
    if (!have.trim()) { fs.writeFileSync(dst, text); n++; }
    else if (!have.includes(text.trim())) {
      const here = new Set(have.split(/\r?\n/).map((l) => l.trim()));
      const more = text.split(/\r?\n/).filter((l) => !((l.includes("](") || /^\s*#/.test(l)) && here.has(l.trim()))).join("\n").trim();
      if (more) { fs.writeFileSync(dst, have.replace(/\n*$/, "\n") + more + "\n"); n++; }
    }
  } catch { all = false; }
  if (once && all) try { fs.writeFileSync(path.join(fromDir, ".moved"), toDir + "\n"); } catch { /* looked at again the next time: nothing is copied twice */ }
  return n;
}
function oldMemoryPlaces(home, folder) {
  const b = projectBase(home, folder), dir = path.join(b.base, "memory");
  return b.from && !fs.existsSync(dir) ? [{ dir: path.join(b.from, "memory"), only: b.names, own: dir }] : [{ dir, only: null }];
}
function adoptOld(o, toDir) {
  const n = adoptMemories(o.dir, toDir, { only: o.only, once: !o.only });
  if (o.own) try { fs.mkdirSync(o.own, { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(o.own, ".moved"), toDir + "\n"); } catch { /* the next time */ }
  return n;
}
/**
 * Where a folder's memories are: `dir`, and `only` (names) when it is read from the folder it shared before. (Memories still
 * under a sub folder's or a worktree's own name are brought over first, here too: this page showed none of them until a chat
 * ran in that folder.)
 */
function memoryPlace(home, folder, opts) {
  let real = folder;
  try { real = fs.realpathSync(folder); } catch { real = folder; }
  const owner = memoryProject(real), at = (o) => { const b = projectBase(home, owner, o); return { b, dir: path.join(b.base, "memory") }; };
  let { b, dir } = at(opts);
  const old = owner === real ? [] : oldMemoryPlaces(home, real).filter((o) => pendingMemories(o.dir, dir, { only: o.only, once: !o.only }).length);
  const claim = !!(opts && opts.claim) || old.length > 0;
  if (claim) ({ b, dir } = at({ claim: true }));
  if (b.from && !fs.existsSync(dir)) {
    // (Its own folder's first use: what the shared one held then is copied in, so no memory is lost.)
    if (!claim) return { dir: path.join(b.from, "memory"), only: new Set(b.names) };
    adoptMemories(path.join(b.from, "memory"), dir, { once: false, only: b.names });
  }
  for (const o of old) adoptOld(o, dir);
  return { dir, only: null };
}
const memoryDir = (home, folder, opts) => memoryPlace(home, folder, opts).dir;
const plain = (f) => { try { const st = fs.lstatSync(f); return st.isFile() && !st.isSymbolicLink() ? st : null; } catch { return null; } };

/**
 * WRITTEN WHOLE OR NOT AT ALL (2026-12-22): the text goes to a file beside it, which then takes its place, so a full disk or the
 * power going out leaves the old text, not an empty file. Where that can't be done (the file is held open, or the folder takes
 * no new file) it is written in place, as before, but never when the disk is full.
 */
function writeWhole(file, text) {
  const tmp = path.join(path.dirname(file), "." + path.basename(file).slice(0, 60) + ".coder-" + crypto.randomBytes(4).toString("hex") + ".tmp");
  let mode = null; try { mode = fs.statSync(file).mode & 0o777; } catch { mode = null; }
  try { fs.writeFileSync(tmp, text, { flag: "wx" }); if (mode !== null) fs.chmodSync(tmp, mode); fs.renameSync(tmp, file); }
  catch (e) {
    try { fs.rmSync(tmp, { force: true }); } catch { /* none */ }
    if (e && /^(ENOSPC|EDQUOT|EIO)$/.test(e.code)) throw new Error(e.code === "EIO" ? "The disk could not be written, so nothing was saved." : "The disk is full, so nothing was saved.");
    fs.writeFileSync(file, text);
  }
}
const ODD_NAME = "Its name has a space or another character that a memory file's can't have, so it isn't one of Coder's memories. Rename it with letters, digits, - and _.";
const TOO_LONG = "It is too long to show here (over " + FILE_MAX.toLocaleString("en-US") + " characters). Open the file on this computer to see it.";
/** A file's text to show, { why } when it can't be shown, or null when it is not there. (FILE_MAX counts characters, as a save does; a character is 4 bytes at most.) */
function shownText(f) {
  let st = null; try { st = fs.lstatSync(f); } catch { return null; }
  if (st.isSymbolicLink()) return { why: "It is a link, which isn't followed." };
  if (!st.isFile()) return { why: "It is not a plain file." };
  const long = { why: TOO_LONG };
  if (st.size > FILE_MAX * 4) return long;
  try { const t = textOf(fs.readFileSync(f)); return t === null ? { why: NOT_TEXT } : t.length > FILE_MAX ? long : t; } catch { return { why: "It could not be read." }; }
}
/**
 * AUTO MEMORY FORCED ON OR OFF FOR A FOLDER (2026-12-16, the Memory page's switch): the person's switch for a folder is the
 * lowest say, but for `autoMemoryEnabled: true` in their own ~/.coder/settings.json, which is only the usual. That file (a
 * `false` there, or its `env`; `home`, FC13, 2026-12-22) comes next: it turned nothing off here, or in the chats. The folder's .coder/settings.json and .coder/settings.local.json (autoMemoryEnabled, or CODER_DISABLE_AUTO_MEMORY
 * / CODER_DISABLE_CODER_MDS in their `env`, under Claude Code's names too; the local file over the shared one), then the
 * variables the app started with, decide over it, as the runner's memoryOn does (container/server.mjs). → null when the switch
 * decides, else { on, why }.
 */
const VAR_ON = /^(1|true|yes|on)$/i, VAR_OFF = /^(0|false|no|off)$/i;
const MEM_VARS = { CODER_DISABLE_AUTO_MEMORY: "CODER_DISABLE_AUTO_MEMORY", CLAUDE_CODE_DISABLE_AUTO_MEMORY: "CODER_DISABLE_AUTO_MEMORY", CODER_DISABLE_CODER_MDS: "CODER_DISABLE_CODER_MDS", CLAUDE_CODE_DISABLE_CLAUDE_MDS: "CODER_DISABLE_CODER_MDS", CODER_AUTO_MEMORY_ENABLED: "CODER_AUTO_MEMORY_ENABLED" };
function memoryForced(folder, env, home = "") {
  const vars = {}, from = {};
  for (const [file, said, own] of [...(home ? [[path.join(home, ".coder", "settings.json"), "~/.coder/settings.json", true]] : []), ...["settings.json", "settings.local.json"].map((f) => [path.join(folder, ".coder", f), ".coder/" + f, false])]) {
    const st = plain(file);
    if (!st || st.size > 1_000_000) continue;
    let j = null;
    try { j = JSON.parse(fs.readFileSync(file, "utf8")); } catch { j = null; }
    if (!j || typeof j !== "object" || Array.isArray(j)) continue;
    const set = new Set();
    if (j.env && typeof j.env === "object" && !Array.isArray(j.env)) for (const [k, v] of Object.entries(j.env)) if (MEM_VARS[k] && String(v ?? "").trim()) { vars[MEM_VARS[k]] = String(v); from[MEM_VARS[k]] = k + " in " + said; set.add(MEM_VARS[k]); }
    if (typeof j.autoMemoryEnabled === "boolean" && !(own && j.autoMemoryEnabled) && !set.has("CODER_AUTO_MEMORY_ENABLED")) { vars.CODER_AUTO_MEMORY_ENABLED = String(j.autoMemoryEnabled); from.CODER_AUTO_MEMORY_ENABLED = "autoMemoryEnabled in " + said; }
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
    /**
     * { ok, folder, dir, files: { "<name>.md": text }, skipped?, forced? }: MEMORY.md first, then every topic file by name (only
     * the first 100 were, and the rest left out without a word: FC16, 2026-12-22); `skipped`: those not shown, each
     * { name, why }; `forced`: memoryForced.
     */
    list(folder) {
      if (!ok(folder)) return NOT;
      const { dir, only } = memoryPlace(home, folder);
      let names = [];
      try { names = fs.readdirSync(dir).filter((n) => NAME.test(n) && (!only || only.has(n))).sort((a, b) => (a === "MEMORY.md" ? -1 : b === "MEMORY.md" ? 1 : a < b ? -1 : 1)); } catch { names = []; }
      const files = {}, skipped = [];
      for (const n of names) {
        const got = shownText(path.join(dir, n));
        if (typeof got === "string") files[n] = got; else if (got) skipped.push({ name: n, why: got.why });
      }
      // (A file put there by hand under a name that isn't one: said, not left out without a word. 2026-12-22.)
      if (!only) try { for (const n of fs.readdirSync(dir).filter((x) => /^[^.].*\.md$/i.test(x) && !NAME.test(x)).sort().slice(0, 100)) if (plain(path.join(dir, n))) skipped.push({ name: n, why: ODD_NAME }); } catch { /* no folder yet */ }
      const forced = memoryForced(folder, env, home);
      return { ok: true, folder, dir, files, ...(skipped.length ? { skipped } : {}), ...(forced ? { forced } : {}) };
    },
    /**
     * THE INSTRUCTION FILES ON THIS COMPUTER, FOR THE MEMORY PAGE'S INSTRUCTIONS / RULES TAB (owner, 2026-12-16: the cloud
     * copy is gone; Claude Code keeps personal instructions only on the person's computer). Changed with write / remove below. The personal ones,
     * read by the runner for every chat (container/coder-local.mjs userInstructions): ~/.coder/CODER.md and the .md files in
     * ~/.coder/rules and its sub folders. With a trusted `folder`, its own (the runner's memoryFiles and the rule loader):
     * CODER.md, .coder/CODER.md, CODER.local.md and .coder/rules/ (its .md files, in sub folders too).
     * LINKS ARE FOLLOWED AS THE CHATS FOLLOW THEM (2026-12-16; Claude Code's memory docs: "The `.claude/rules/` directory supports
     * symlinks"): a linked file or folder is read through, a folder reached twice (a loop) is passed by, no hidden names, at
     * most 1,000 rule files, 10 folders deep (userInstructions' limits). A file reached through a link is listed in `links`
     * ({ to: where it really is }); the page shows it but does not change it, as write and remove below never go through a
     * link (Claude Code's Edit and Write tools "refuse to write through a symlink", pointing at the link's target instead).
     * A folder's file or rule whose link leads out of the folder is marked `out`: chats load it only while the
     * folder's settings are trusted (the runner's linkedOpen: an outside import). 200 KB each.
     * { ok, home, personal: text | null, rules: { name: text }, folder?, project: { "CODER.md" | ".coder/CODER.md" |
     * "CODER.local.md": text }, projectRules: { "sub/name.md": text }, links: { personal?, rules, project?, projectRules? },
     * skipped?: [{ where, name, why }], those whose text is too long to show (given here as "") }.
     */
    instructions(folder) {
      const real = (f) => { try { return fs.realpathSync(f); } catch { return null; } };
      // (A file's text through its links, or null; with `link`, where it really is when that is not where it was asked for.)
      const read = (f, top) => {
        let st; try { st = fs.statSync(f); } catch { return null; }
        if (!st.isFile()) return null;
        // (One too long to show is said, `skipped`, not passed over as if it weren't there. FC16's kind, 2026-12-22.)
        if (st.size > FILE_MAX * 4) return { text: "", why: TOO_LONG };
        let text, why; try { text = textOf(fs.readFileSync(f)); } catch { return null; }
        if (text === null) { text = ""; why = NOT_TEXT; }
        if (text.length > FILE_MAX) { text = ""; why = TOO_LONG; }
        const to = real(f), asked = path.join(real(path.dirname(f)) || path.dirname(f), path.basename(f));
        const linked = !!to && (to !== asked || isLink(f) || throughLink(f, top));
        return { text, ...(why ? { why } : {}), ...(linked ? { link: { to, ...(top.inside && !insideOf(to, top.inside) ? { out: true } : {}) } } : {}) };
      };
      const skipped = [];
      const rulesIn = (dir, top) => {
        const out = {}, links = {}, been = new Set();
        let count = 0;
        const walk = (d, pre, depth) => {
          const r = real(d); if (!r || been.has(r)) return; been.add(r);
          let names = [];
          try { names = fs.readdirSync(d).filter((n) => RULE_SEG.test(n)).sort(); } catch { return; }
          for (const n of names) {
            if (count >= RULES_MAX) return;
            const f = path.join(d, n);
            let st; try { st = fs.statSync(f); } catch { continue; }
            if (st.isDirectory()) { if (depth < RULES_DEPTH) walk(f, pre + n + "/", depth + 1); }
            else if (st.isFile() && /\.md$/i.test(n)) { const t = read(f, top); if (t) { out[pre + n] = t.text; count++; if (t.why) skipped.push({ where: top.inside ? "prule" : "rule", name: pre + n, why: t.why }); if (t.link) links[pre + n] = t.link; } }
          }
        };
        walk(dir, "", 0);
        return { out, links };
      };
      const homeTop = { base: home };
      const pf = read(path.join(home, ".coder", "CODER.md"), homeTop), pr = rulesIn(path.join(home, ".coder", "rules"), homeTop);
      const out = { ok: true, home, personal: pf ? pf.text : null, rules: pr.out, links: { rules: pr.links, ...(pf && pf.link ? { personal: pf.link } : {}) } };
      if (pf && pf.why) skipped.push({ where: "personal", name: "CODER.md", why: pf.why });
      if (skipped.length) out.skipped = skipped;
      if (folder) {
        if (!ok(folder)) return { ...out, why: NOT.why };
        const top = { base: folder, inside: real(folder) || folder };
        out.folder = folder; out.project = {}; out.links.project = {};
        for (const n of ["CODER.md", ".coder/CODER.md", "CODER.local.md"]) { const t = read(path.join(folder, ...n.split("/")), top); if (t) { out.project[n] = t.text; if (t.why) skipped.push({ where: "project", name: n, why: t.why }); if (t.link) out.links.project[n] = t.link; } }
        const rr = rulesIn(path.join(folder, ".coder", "rules"), top);
        out.projectRules = rr.out; out.links.projectRules = rr.links;
        if (skipped.length) out.skipped = skipped;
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
      try { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); writeWhole(f, text); } catch (e) { return { ok: false, why: String((e && e.message) || e).slice(0, 200) }; }
      return { ok: true };
    },
    /**
     * CHANGE ONE FILE FROM THE MEMORY PAGE (owner, 2026-12-16: "SURE LET IT EDIT TOO"; the reference app's /memory opens
     * any of these files to edit, "selecting one that doesn't exist yet creates it first", and its desktop file pane warns
     * when "the file changed on disk"). `where`, `name`: which file, only these:
     *   personal  ~/.coder/CODER.md                     (name ignored)
     *   rule      ~/.coder/rules/<name>                 (name "sub/x.md", as deep as the chats read them)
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
      if (now === false) return { ok: false, why: "That file is a link or not a plain text file, so it was left as it is." };
      if (o.check !== false && (typeof o.base === "string" ? o.base : null) !== now) return { ok: false, changed: true, now, why: now === null ? "This file was deleted on this computer since you opened it." : "This file changed on this computer since you opened it." };
      try {
        let d = t.root;
        fs.mkdirSync(d, { recursive: true, mode: 0o700 });
        for (const s of t.segs.slice(0, -1)) { d = path.join(d, s); try { fs.mkdirSync(d, { mode: 0o700 }); } catch (e) { if (!e || e.code !== "EEXIST") throw e; } if (!plainDir(d)) return { ok: false, why: "A folder on the way is a link, so nothing was saved." }; }
        // (A file with Windows line endings keeps them: the page's box gives plain ones, so every line of it changed. 2026-12-22.)
        writeWhole(t.file, now && /\r\n/.test(now) && !/[^\r]\n/.test(now) ? text.replace(/\r?\n/g, "\r\n") : text);
      } catch (e) { return { ok: false, why: String((e && e.message) || e).slice(0, 200) }; }
      return { ok: true };
    },
    /** DELETE A RULE OR AN AUTO MEMORY NOTE (memory.md: "plain markdown you can edit or delete at any time"): where rule, prule or auto. `base`: the text the page showed; a file that is not that any more is kept, { changed: true } (2026-12-22). */
    remove(o) {
      if (!o || !["rule", "prule", "auto"].includes(o.where)) return { ok: false, why: "Only a rule or a memory can be deleted here." };
      const t = target(o);
      if (!t.ok) return t;
      const now = readNow(t.file);
      if (now === false) return { ok: false, why: "That file is a link or not a plain file, so it was left as it is." };
      if (now === null) return { ok: true, gone: true };
      if (typeof o.base === "string" && o.base !== now) return { ok: false, changed: true, why: "This file changed on this computer since you opened it, so it was not deleted. This is how it is now." };
      try { fs.unlinkSync(t.file); } catch (e) { return { ok: false, why: String((e && e.message) || e).slice(0, 200) }; }
      return { ok: true };
    },
  };
  // (Where a page's file is: { ok, root, segs, file }, or { ok: false, why }. Every part checked; nothing on the way a link.)
  function target(o) {
    const where = o && o.where, name = String((o && o.name) || ""), folder = o && o.folder;
    const BAD = { ok: false, why: "That is not one of your instruction or memory files." };
    const ruleSegs = (n) => { const s = n.split("/"); return s.length <= RULES_DEPTH + 1 && s.every((x) => RULE_SEG.test(x)) && /\.md$/i.test(s[s.length - 1]) ? s : null; };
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
/** One part of a rule's path, as the chats take it (container/coder-local.mjs PERSONAL_RULE_SEG): spaces and any language's letters, no hidden name. */
const RULE_SEG = /^[^.\\/\u0000-\u001f\u007f][^\\/\u0000-\u001f\u007f]{0,250}$/;
/** The chats' limits for a rules folder (container/coder-local.mjs userInstructions): files, and folders deep. */
const RULES_MAX = 1000, RULES_DEPTH = 10;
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
const readNow = (f) => { let st; try { st = fs.lstatSync(f); } catch { return null; } if (!st.isFile() || st.isSymbolicLink()) return false; try { return textOf(fs.readFileSync(f)) ?? false; } catch { return false; } };

module.exports = { makeMemory, memoryForced, memoryDir, projectKey, projectBase, mainCheckout, memoryProject, adoptMemories, NAME, FILE_MAX };
