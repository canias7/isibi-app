// THE CHANGES AND FILES PANES OF A LOCAL CHAT (owner, 2026-12-11): the chat's folder as a list of files, one file's text,
// and what changed in it against the main branch (git diff). For a trusted folder only, and only files inside it.
// Writing (2026-12-12): fileWrite saves one file the Files pane edits, only an existing text file inside the folder, never
// one of the settings files the pane shows as View only, and only over the text it was opened with unless told to.
// Pictures (2026-12-22): fileRead also gives a picture's bytes, for the pane to show it. Told by its bytes, not only its name.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { chooseGit, coderGitEnv, missingError, gitReason } = require("./git-path");

const SKIP = new Set([".git", "node_modules", ".next", "dist", "build", ".cache", ".venv", "__pycache__", ".DS_Store"]);
const MAX_FILES = 5000;
const MAX_LINES = 5000;
const MAX_BYTES = 4 * 1024 * 1024;
// (Changes: at most this many files, this much of one file's lines, and this much in all.)
const MAX_CHANGED = 2000, PATCH_MAX = 400_000, PATCHES_MAX = 20_000_000;
// (A picture shown in Files: at most this big, and at most this many pixels: a small file can hold a picture that takes gigabytes
//  of memory once it is drawn.)
const PIC_MAX = 20 * 1024 * 1024, PIC_PIXELS = 100_000_000;
const PIC_NAMES = Object.freeze({ png: "png", jpg: "jpeg", jpeg: "jpeg", jpe: "jpeg", jfif: "jpeg", gif: "gif", webp: "webp", avif: "avif", bmp: "bmp", ico: "ico", svg: "svg" });
const PIC_TYPES = Object.freeze({ png: "image/png", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", bmp: "image/bmp", ico: "image/x-icon", svg: "image/svg+xml" });
/** Git's empty tree, what a repository with no commit yet is compared with. */
const EMPTY_TREE = { sha1: "4b825dc642cb6eb9a060e54bf8d69288fbee4904", sha256: "6ef19b41225c5369f1c104d45d8d85efa9b057b53b14b4b9b939dd74decc5321" };

/** `git diff --name-status -z` -> [{ status, path, from }] (a rename or a copy names two files). */
function statusList(out) {
  const t = String(out || "").split("\0"), list = [];
  for (let i = 0; i + 1 < t.length;) {
    const s = t[i++][0];
    if (s === "R" || s === "C") { list.push({ status: s === "C" ? "A" : "R", from: t[i], path: t[i + 1] }); i += 2; } else list.push({ status: s, path: t[i++] });
  }
  return list;
}
/** `git diff --numstat -z` -> [{ path, from, add, del, binary }]. A file with a merge conflict comes twice; it is kept once. */
function numList(out) {
  const t = String(out || "").split("\0"), map = new Map();
  for (let i = 0; i < t.length; i++) {
    const m = /^(\d+|-)\t(\d+|-)\t([\s\S]*)$/.exec(t[i]); if (!m) continue;
    let p = m[3], from = ""; if (!p) { from = t[++i]; p = t[++i]; }
    const had = map.get(p); if (!p || (had && had.add + had.del >= (Number(m[1]) || 0) + (Number(m[2]) || 0))) continue;
    map.set(p, { path: p, ...(from ? { from } : {}), add: Number(m[1]) || 0, del: Number(m[2]) || 0, binary: m[1] === "-" });
  }
  return [...map.values()];
}
/** One `git diff` cut into its files' parts, in the list's order; null when they don't pair one to one. (A line of a file
 *  always starts with " ", "+", "-" or "\\", so "diff --git" at a line's start is a new file.) */
function patchParts(out, list) {
  const parts = String(out || "").split(/^(?=diff --git )/m).filter((x) => x.startsWith("diff --git "));
  if (parts.length !== list.length || list.some((x) => x.status === "T" || x.status === "U")) return null;
  return parts;
}

function makeDeskFiles({ trusted, git = gitRun }) {
  const inside = (folder, file) => {
    const full = path.resolve(folder, String(file || ""));
    const rel = path.relative(folder, full);
    if (!rel || rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel)) throw new Error("Only a file inside the chat's folder can be shown.");
    return { full, rel: rel.split(path.sep).join("/") };
  };

  /** The folder's files, as paths with "/" (hidden build and package folders left out), at most 5000. */
  function filesList({ folder }) {
    folder = trusted(folder);
    const files = [];
    let cut = false;
    const walk = (dir, pre) => {
      let ents = [];
      try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      ents.sort((a, b) => a.name.localeCompare(b.name));
      for (const e of ents) {
        if (cut) return;
        if (SKIP.has(e.name) || e.isSymbolicLink()) continue;
        const rel = pre ? pre + "/" + e.name : e.name;
        if (e.isDirectory()) walk(path.join(dir, e.name), rel);
        else if (e.isFile()) { if (files.length >= MAX_FILES) { cut = true; return; } files.push(rel); } // (cut only when a file is left out)
      }
    };
    walk(folder, "");
    return { files, cut };
  }

  /**
   * One file for the Files pane: its text as fileText gives it, and for a file with a picture's name `picture`: { kind, size, stamp }
   * with `url` (a data: address) to show, or `why` it isn't shown. `binary` stays as it was, for a page from before. `have`: the
   * stamp of the picture the page already has; one that is the same is not read again ({ same: true }).
   */
  function fileRead({ folder, file, have }) {
    const kind = PIC_NAMES[path.extname(String(file || "")).slice(1).toLowerCase()];
    if (!kind) return fileText({ folder, file });
    const root = trusted(folder), { full, rel } = inside(root, file);
    let st; try { st = fs.statSync(full); } catch { throw new Error("There is no file " + rel + "."); }
    if (!st.isFile()) throw new Error("There is no file " + rel + ".");
    const stamp = st.mtimeMs + ":" + st.size;
    if (have && have === stamp) return { ok: true, file: rel, same: true };
    const picture = { kind, size: st.size, stamp, ...pictureOf(root, full, kind, st) };
    return { ...(kind === "svg" && !linksOut(root, full) ? fileText({ folder, file }) : { ok: true, file: rel, binary: true }), picture };
  }
  /** Whether a file leads, through a link on the way, to something outside the chat's folder. */
  function linksOut(folder, full) {
    let rr = ""; try { rr = path.relative(fs.realpathSync(folder), fs.realpathSync(full)); } catch { rr = ""; }
    return !rr || rr === ".." || rr.startsWith(".." + path.sep) || path.isAbsolute(rr);
  }
  /** A picture's address to show it at, or why not. */
  function pictureOf(folder, full, kind, st) {
    // (A link, or a folder on the way that is one, to something outside the chat's folder.)
    if (linksOut(folder, full)) return { why: "This is a link to a file outside the chat’s folder, so it isn’t shown." };
    if (!st.size) return { why: "This file is empty." };
    if (st.size > PIC_MAX) return { why: "This picture is " + Math.ceil(st.size / 1048576) + " MB. Files shows pictures up to " + PIC_MAX / 1048576 + " MB." };
    let buf; try { buf = fs.readFileSync(full); } catch { return { why: "This file couldn’t be read." }; }
    const is = pictureKind(buf);
    if (!is) return { why: kind === "svg" ? "This file isn’t an SVG picture, though its name ends in " + path.extname(full) + "." : "This file isn’t a picture, though its name ends in " + path.extname(full) + "." };
    const { w, h, soft } = is === "svg" ? svgSize(buf) : (([w, h]) => ({ w, h }))(pictureSize(buf, is));
    if (!soft && w * h > PIC_PIXELS) return { why: "This picture is " + w.toLocaleString("en-US") + " × " + h.toLocaleString("en-US") + " pixels. Files shows pictures up to " + PIC_PIXELS / 1e6 + " million pixels." };
    return { url: "data:" + PIC_TYPES[is] + ";base64," + buf.toString("base64"), ...(is !== kind ? { is } : {}), ...(is === "svg" && w && h ? { w, h } : {}) };
  }

  /** One file's text: the first 5000 lines, or { binary: true } for a file that is not text. */
  function fileText({ folder, file }) {
    folder = trusted(folder);
    const { full, rel } = inside(folder, file);
    let st;
    try { st = fs.statSync(full); } catch { throw new Error("There is no file " + rel + "."); }
    if (!st.isFile()) throw new Error("There is no file " + rel + ".");
    // (As a picture is: pictureOf.)
    if (linksOut(folder, full)) throw new Error("This is a link to a file outside the chat’s folder, so it isn’t shown.");
    const fd = fs.openSync(full, "r");
    let buf;
    try { buf = Buffer.alloc(Math.min(st.size, MAX_BYTES)); fs.readSync(fd, buf, 0, buf.length, 0); } finally { fs.closeSync(fd); }
    // (UTF-16 with its mark at the start, as PowerShell 5.1's ">" and Windows' own .reg files are written: text, shown and not edited
    //  here. It has zero bytes, so it was taken for a file that can't be shown. 2026-12-22.)
    const wide = utf16(buf);
    if (wide == null && isBinary(buf)) return { ok: true, file: rel, binary: true };
    // (`other`: text in another encoding, an old Windows one say. Shown, but not edited here: saving would turn its accents into
    //  other characters for good. 2026-12-22.)
    const all = (wide == null ? buf.toString("utf8") : wide).replace(/\r\n/g, "\n").split("\n");
    if (all.length > 1 && all[all.length - 1] === "") all.pop();
    const cut = all.length > MAX_LINES || st.size > MAX_BYTES;
    // (`part`: only the first 4 MB were read, so how many lines the file has is not known.)
    return { ok: true, file: rel, binary: false, text: all.slice(0, MAX_LINES).join("\n"), lines: all.length, cut, ...(st.size > MAX_BYTES ? { part: true } : {}), ...(cut || (wide == null && isUtf8(buf)) ? {} : { other: true }) };
  }

  /**
   * What changed in the folder against its main branch (where this branch started from), files not yet added included.
   * (2026-12-22, docs/features/settings-accounts-updates.md: a renamed file, a name with other letters than plain English, and
   * every file of a chat whose folder is inside a repository came back with no lines or not at all; so did what was added
   * before a first commit. Names are read with -z, as they are; paths are the folder's own (--relative); a rename says what it
   * was; one git call gives every file's lines, so a thousand changed files are not a thousand gits.)
   */
  async function changes({ folder }) {
    folder = trusted(folder);
    const g = (args) => git(folder, ["-c", "core.quotePath=false", "--literal-pathspecs", ...args]);
    const line = async (args) => (await g(args).catch(() => "")).trim();
    if ((await line(["rev-parse", "--is-inside-work-tree"])) !== "true") return { ok: true, git: false, files: [] };
    const born = !!(await line(["rev-parse", "--verify", "--quiet", "HEAD^{commit}"]));
    const branch = born ? await line(["rev-parse", "--abbrev-ref", "HEAD"]) : await line(["symbolic-ref", "--short", "HEAD"]);
    const remote = await line(["config", "--get", "remote.origin.url"]);
    let def = await line(["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]);
    if (!def) for (const b of ["main", "master"]) if (await line(["rev-parse", "--verify", "--quiet", b])) { def = b; break; }
    const baseName = def.replace(/^origin\//, "") || "main";
    const from = !born ? EMPTY_TREE[await line(["rev-parse", "--show-object-format"])] || EMPTY_TREE.sha1 : def ? (await line(["merge-base", def, "HEAD"])) || "HEAD" : "HEAD";
    // (The person's own git settings, colours, another diff program, other prefixes, don't change what is read here.)
    const diff = (args) => g(["diff", "--no-ext-diff", "--no-textconv", "--no-color", "--relative", "-M", "--src-prefix=a/", "--dst-prefix=b/", ...args]);
    let error = "", tracked = [];
    try {
      const kinds = new Map(statusList(await diff(["--name-status", "-z", from])).map((x) => [x.path, x]));
      tracked = numList(await diff(["--numstat", "-z", from])).map((x) => ({ ...x, status: (kinds.get(x.path) || {}).status || "M" }));
    } catch (e) { error = "Git couldn't list the changes: " + (gitReason(e) || "no reason given") + "."; }
    const others = [...new Set((await g(["ls-files", "--others", "--exclude-standard", "-z"]).catch(() => "")).split("\0"))].filter((f) => f && !f.endsWith("/"));
    const more = Math.max(0, tracked.length + others.length - MAX_CHANGED);
    const shown = tracked.slice(0, MAX_CHANGED);
    // Every file's lines from one call; too much for one, or not one part per file, each file by itself.
    let parts = shown.length ? patchParts(await diff([from]).catch(() => ""), tracked) : [];
    if (!parts) { parts = new Array(shown.length).fill(""); let i = 0; const one = async () => { while (i < shown.length) { const n = i++, x = shown[n]; parts[n] = await diff([from, "--", ...(x.from ? [x.from] : []), x.path]).catch(() => null); } }; await Promise.all([one(), one(), one(), one()]); }
    let room = PATCHES_MAX;
    /** A file's lines as they are sent: at most PATCH_MAX of one file, and PATCHES_MAX in all. */
    const fit = (patch) => {
      if (patch == null) return { patch: "", big: true };
      if (patch.length > room) return { patch: "", big: true };
      const cut = patch.length > PATCH_MAX, t = cut ? patch.slice(0, patch.lastIndexOf("\n", PATCH_MAX) > 0 ? patch.lastIndexOf("\n", PATCH_MAX) : PATCH_MAX) : patch;
      room -= t.length;
      return { patch: t, ...(cut ? { cut: true } : {}) };
    };
    const files = shown.map((x, i) => ({ path: x.path, ...(x.from ? { from: x.from } : {}), status: x.status, add: x.add, del: x.del, binary: x.binary, ...(x.binary ? { patch: "" } : fit(parts[i])) }));
    for (const f of others.slice(0, Math.max(0, MAX_CHANGED - shown.length))) {
      let r; try { r = newFile(folder, f); } catch { continue; }
      // (An empty file has no lines: +0, not +1.)
      const lines = r.binary || !r.text ? [] : r.text.split("\n"), all = r.binary || !r.text ? 0 : r.lines;
      const p = r.binary || !lines.length ? { patch: "" } : fit("@@ -0,0 +1," + lines.length + " @@\n" + lines.map((x) => "+" + x).join("\n"));
      files.push({ path: f, status: "A", add: all, del: 0, binary: !!r.binary, ...p, ...(r.cut && !p.big ? { cut: true } : {}) });
    }
    return { ok: true, git: true, branch, base: baseName, repo: repoOf(remote), files, ...(more ? { more } : {}), ...(error ? { error } : {}) };
  }
  /** A new file's text for Changes: a link is its target's name (as git keeps it), never what it points to. */
  function newFile(folder, f) {
    const st = fs.lstatSync(path.join(folder, f));
    if (st.isSymbolicLink()) return { binary: false, text: fs.readlinkSync(path.join(folder, f)), lines: 1, cut: false };
    return fileText({ folder, file: f });
  }
  /** Save one file the Files pane edited. `expect` is the text it was opened with: when the file on disk no longer has
   *  it, nothing is written and { changed: true } comes back, unless `force`. */
  function fileWrite({ folder, file, text, expect, force }) {
    folder = trusted(folder);
    const { full, rel } = inside(folder, file);
    if (isViewOnly(rel)) throw new Error(rel + " is view only.");
    text = String(text == null ? "" : text);
    if (text.includes("\0")) throw new Error("Only text can be saved.");
    if (Buffer.byteLength(text) > MAX_BYTES) throw new Error("This file is too big to save here.");
    let st;
    try { st = fs.lstatSync(full); } catch { throw new Error("There is no file " + rel + "."); }
    if (!st.isFile()) throw new Error("Only a file inside the chat's folder can be saved.");
    // (A folder on the way that links outside the chat's folder: refused.)
    if (linksOut(folder, full)) throw new Error("Only a file inside the chat's folder can be saved.");
    const now = fs.readFileSync(full);
    if (isBinary(now)) throw new Error("Only text can be saved.");
    if (!isUtf8(now)) throw new Error("This file isn't UTF-8 text, so it can't be saved here. Open it in an editor.");
    if (!force && expect != null) {
      // (The text shown is the file's without its last line end, one only: a file ending in an empty line was always "changed on disk".)
      const plain = (t) => String(t).replace(/\r\n?/g, "\n"), shown = plain(now.toString("utf8")).replace(/\n$/, "");
      if (shown !== plain(expect) && shown !== plain(expect).replace(/\n$/, "")) return { ok: false, changed: true, file: rel };
    }
    let out = text;
    // (Its last line end back, which the text shown is without, also when that text ends in an empty line of its own.)
    if (now.length && now[now.length - 1] === 10) out += "\n";
    out = keepEndings(now.toString("utf8"), out);
    // (A full disk in the middle of the write must not leave half a file: what was there goes back.)
    try { fs.writeFileSync(full, out); }
    catch (e) { try { fs.writeFileSync(full, now); } catch { /* it is said below */ } throw new Error(e && e.code === "ENOSPC" ? "It wasn't saved: this computer's disk is full." : "It wasn't saved: " + String((e && e.message) || e)); }
    return { ok: true, file: rel };
  }

  /** The full path of a file or folder of the chat's folder, for Show in Finder. */
  function revealPath({ folder, file }) {
    folder = trusted(folder);
    const { full } = inside(folder, file);
    if (!fs.existsSync(full)) throw new Error("There is no file " + String(file) + ".");
    return full;
  }
  return { filesList, fileRead, changes, fileWrite, revealPath };
}

/** Which picture these bytes are ("png", "svg"…), or "". */
function pictureKind(b) {
  const at = (i, t) => b.length >= i + t.length && b.toString("latin1", i, i + t.length) === t;
  if (at(0, "\x89PNG\r\n\x1a\n")) return "png";
  if (b.length > 2 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (at(0, "GIF87a") || at(0, "GIF89a")) return "gif";
  if (at(0, "RIFF") && at(8, "WEBP")) return "webp";
  if (at(4, "ftyp") && /avi[fs]/.test(b.toString("latin1", 8, Math.min(b.length, b.readUInt32BE(0), 200)))) return "avif";
  if (at(0, "BM") && b.length >= 26) return "bmp";
  if (at(0, "\0\0\x01\0") && b.length >= 22) return "ico";
  // (Text whose first tag is <svg>, after an XML line, comments and a DOCTYPE. Walked, not one pattern: a file made for it could
  //  keep a pattern busy for ever.)
  const head = b.subarray(0, 65536), t = (utf16(head) ?? head.toString("utf8")).replace(/^\ufeff/, "");
  for (let i = 0; ;) {
    while (/\s/.test(t[i] || "")) i++;
    if (t.startsWith("<svg", i) || /^<[\w.-]{1,40}:svg/.test(t.slice(i, i + 50))) return "svg";
    let end = "";
    if (t.startsWith("<?", i)) end = "?>"; else if (t.startsWith("<!--", i)) end = "-->"; else if (/^<!DOCTYPE/i.test(t.slice(i, i + 9))) { const g = t.indexOf(">", i), o = t.indexOf("[", i); end = o > 0 && o < g ? "]" : ">"; } else return "";
    let e = t.indexOf(end, i + 2); if (e < 0) return "";
    if (end === "]") { e = t.indexOf(">", e); if (e < 0) return ""; end = ">"; }
    i = e + end.length;
  }
}
/** An SVG's own width and height, else its viewBox's (`soft`: a shape to draw at any size, not a size). */
function svgSize(b) {
  const head = b.subarray(0, 65536), tag = (/<(?:[\w.-]{1,40}:)?svg[\s/>][^>]*/.exec(utf16(head) ?? head.toString("utf8")) || [""])[0];
  const num = (k) => { const m = new RegExp("\\s" + k + "\\s*=\\s*[\"']\\s*([\\d.]+)(?:px)?\\s*[\"']").exec(tag); return m ? Number(m[1]) || 0 : 0; };
  if (num("width") && num("height")) return { w: num("width"), h: num("height") };
  const v = /\sviewBox\s*=\s*["']\s*[-\d.e]+[\s,]+[-\d.e]+[\s,]+([\d.e]+)[\s,]+([\d.e]+)/.exec(tag);
  return { w: v ? Number(v[1]) || 0 : 0, h: v ? Number(v[2]) || 0 : 0, soft: true };
}
/** Its width and height in pixels as its own header says, or [0, 0] when they aren't there (the pane reads the drawn one's). */
function pictureSize(b, kind) {
  try {
    if (kind === "png") return [b.readUInt32BE(16), b.readUInt32BE(20)];
    if (kind === "gif") return [b.readUInt16LE(6), b.readUInt16LE(8)];
    if (kind === "bmp") return b.readUInt32LE(14) === 12 ? [b.readUInt16LE(18), b.readUInt16LE(20)] : [Math.abs(b.readInt32LE(18)), Math.abs(b.readInt32LE(22))];
    if (kind === "webp") {
      const c = b.toString("latin1", 12, 16);
      if (c === "VP8X") return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
      if (c === "VP8L") { const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >>> 14) & 0x3fff) + 1]; }
      return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    }
    if (kind === "jpeg") for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      if (m === 0xda) break;
      i += m === 0x01 || (m >= 0xd0 && m <= 0xd8) ? 2 : 2 + b.readUInt16BE(i + 2);
    }
    // (AVIF: the largest of its "ispe" boxes, a grid's whole picture among them. ICO: the largest PNG inside; its others are 256 at most.)
    if (kind === "avif" || kind === "ico") {
      const mark = kind === "avif" ? "ispe" : "IHDR", skip = kind === "avif" ? 8 : 4; let best = [0, 0];
      for (let i = b.indexOf(mark), n = 0; i >= 0 && i + skip + 8 <= b.length && n < 500; i = b.indexOf(mark, i + 4), n++) { const w = b.readUInt32BE(i + skip), h = b.readUInt32BE(i + skip + 4); if (w * h > best[0] * best[1]) best = [w, h]; }
      return best;
    }
  } catch { /* cut short */ }
  return [0, 0];
}
/** The settings files the Files pane shows but never saves (the reference app's View only). */
function isViewOnly(rel) {
  rel = String(rel || "").replace(/\\/g, "/").replace(/^\.\//, "");
  return rel === ".mcp.json" || rel === ".claude/settings.json" || /^\.coder\/settings[^/]*\.json$/.test(rel);
}
/** "owner/name" from a GitHub remote address, else "". */
function repoOf(url) {
  const m = /github\.com[:/]+([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(String(url || ""));
  return m ? m[1] + "/" + m[2] : "";
}
/** The text of a UTF-16 file (with its mark), or null for any other. */
function utf16(buf) {
  const le = buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe, be = buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff;
  if (!le && !be) return null;
  let b = Buffer.from(buf.subarray(2, buf.length - (buf.length % 2)));
  if (be) b = b.swap16();
  const t = b.toString("utf16le");
  return t.includes("\0") ? null : t;
}
function isUtf8(buf) { return Buffer.from(buf.toString("utf8"), "utf8").equals(buf); }
/**
 * `text` with the line ends the file had: the lines that didn't change (from the top and from the bottom) keep their own, and
 * new or changed lines take the file's most used one. (2026-12-22: one Windows line end in a file turned every line into one.)
 */
function keepEndings(was, text) {
  const cut = (t) => { const L = [], E = []; let at = 0; for (const m of t.matchAll(/\r\n|\n|\r/g)) { L.push(t.slice(at, m.index)); E.push(m[0]); at = m.index + m[0].length; } L.push(t.slice(at)); E.push(""); return { L, E }; };
  const a = cut(was), b = cut(text), n = {};
  for (const e of a.E) if (e) n[e] = (n[e] || 0) + 1;
  const main = Object.keys(n).sort((x, y) => n[y] - n[x])[0] || "\n";
  if (Object.keys(n).length <= 1) return b.L.join(main);
  let top = 0; while (top < a.L.length && top < b.L.length && a.L[top] === b.L[top]) top++;
  let end = 0; while (end < a.L.length - top && end < b.L.length - top && a.L[a.L.length - 1 - end] === b.L[b.L.length - 1 - end]) end++;
  return b.L.map((l, i) => l + (i === b.L.length - 1 ? "" : (i < top ? a.E[i] : i >= b.L.length - end ? a.E[a.L.length - b.L.length + i] : main) || main)).join("");
}
function isBinary(buf) {
  const n = Math.min(buf.length, 8000);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  return false;
}
// (The git chosen by git-path.js: the person's own, else the copy the Windows app carries. 2026-12-14. GIT_OPTIONAL_LOCKS=0: only
//  reading, it never holds the repository's lock while Coder or the person commits.)
function gitRun(cwd, args, exec = execFile) {
  const g = chooseGit();
  if (!g.path) return Promise.reject(missingError());
  return new Promise((ok, no) => exec(g.path, args, { cwd, maxBuffer: 64 * 1024 * 1024, windowsHide: true, env: { ...process.env, ...coderGitEnv(), GIT_OPTIONAL_LOCKS: "0" } }, (e, out) => (e ? no(e) : ok(String(out)))));
}

module.exports = { makeDeskFiles, keepEndings, statusList, numList, patchParts, MAX_CHANGED, repoOf, isBinary, isViewOnly, pictureKind, pictureSize, PIC_MAX, PIC_PIXELS, MAX_LINES, gitRun };
